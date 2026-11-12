import { after, connection } from "next/server";
import { Readable, Transform } from "node:stream";
import Busboy from "busboy";
import { ObjectId, type Filter } from "mongodb";
import { collections, type FileDoc } from "@/lib/server/db";
import { enqueue, recoverStale } from "@/lib/ingest/pipeline";
import { assertSameOrigin, handler, HttpError, json, requireUser } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { MIME, sniffMatches, toFileSummary } from "@/lib/server/files";
import { FILE_KINDS, kindForName, MAX_UPLOAD_MB } from "@/lib/shared/composer";

/**
 * GET /api/files?subject=<id|none>&ids=<id,id>: the knowledge base (spec 06), newest first, with
 * how many conversations/sessions use each file. `ids` is used by composer chips to poll status.
 */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const { files, activities } = await collections();
  const filter: Filter<FileDoc> = { userId: user._id };
  const subject = req.nextUrl.searchParams.get("subject");
  if (subject === "none") filter.subjectId = null;
  else if (subject && ObjectId.isValid(subject)) filter.subjectId = new ObjectId(subject);
  const ids = req.nextUrl.searchParams.get("ids");
  if (ids)
    filter._id = {
      $in: ids
        .split(",")
        .filter((i) => ObjectId.isValid(i))
        .slice(0, 50)
        .map((i) => new ObjectId(i)),
    };

  const docs = await files.find(filter).sort({ createdAt: -1 }).limit(500).toArray();
  const used = await activities
    .aggregate<{
      _id: ObjectId;
      n: number;
    }>([{ $match: { userId: user._id, fileIds: { $in: docs.map((d) => d._id) } } }, { $unwind: "$fileIds" }, { $group: { _id: "$fileIds", n: { $sum: 1 } } }])
    .toArray();
  const usedIn = new Map(used.map((u) => [u._id.toHexString(), u.n]));
  // Restart jobs whose worker died (e.g. after a server restart).
  after(() => recoverStale(user._id).catch(() => {}));
  return json({
    files: docs.map((d) => ({ ...toFileSummary(d), usedIn: usedIn.get(d._id.toHexString()) ?? 0 })),
  });
});

/**
 * POST /api/files (multipart, one file per request): streams the upload into GridFS without
 * buffering it, enforcing the per-file limit (spec 04: 100 MB, NEXT_PUBLIC_MAX_UPLOAD_MB) and
 * checking the bytes match the extension.
 */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await rateLimit(
    `upload:${user._id.toHexString()}`,
    60,
    60 * 60,
    "That's a lot of uploads. Try again in a bit.",
  );
  const contentType = req.headers.get("content-type") || "";
  if (!contentType.startsWith("multipart/form-data") || !req.body)
    throw new HttpError(400, "Send the file as form data.");

  const maxBytes = MAX_UPLOAD_MB * 1024 * 1024;
  const subjectParam = req.nextUrl.searchParams.get("subject");
  const subjectId = subjectParam && ObjectId.isValid(subjectParam) ? new ObjectId(subjectParam) : null;
  if (subjectId && !(await (await collections()).subjects.findOne({ _id: subjectId, userId: user._id }))) {
    throw new HttpError(400, "That subject doesn't exist.");
  }
  const { files, fileData } = await collections();

  const saved = await new Promise<{
    name: string;
    kind: keyof typeof FILE_KINDS;
    mime: string;
    size: number;
    gridId: ObjectId;
  }>((resolve, reject) => {
    const bb = Busboy({ headers: { "content-type": contentType }, limits: { files: 1, fileSize: maxBytes } });
    let handled = false;

    bb.on("file", (_field, stream, info) => {
      handled = true;
      const name = (info.filename || "file").replace(/[\\/\0]/g, "_").slice(0, 200);
      const kind = kindForName(name);
      if (!kind) {
        stream.resume();
        return reject(
          new HttpError(
            415,
            "That file type isn't supported. Use PDF, PPTX, DOCX, TXT/MD, PNG/JPG, MP3 or M4A.",
          ),
        );
      }
      const ext = name.split(".").pop()!.toLowerCase();
      const upload = fileData.openUploadStream(name, {
        metadata: { userId: user._id, contentType: MIME[ext] },
      });
      let size = 0;
      let checked = false;
      let failed = false;
      const fail = (err: HttpError) => {
        if (failed) return;
        failed = true;
        stream.unpipe();
        stream.resume();
        upload.abort().catch(() => {});
        reject(err);
      };
      const guard = new Transform({
        transform(chunk: Buffer, _enc, cb) {
          size += chunk.length;
          if (!checked) {
            checked = true;
            if (!sniffMatches(kind, chunk, ext)) {
              fail(new HttpError(415, `"${name}" doesn't look like a real ${FILE_KINDS[kind].label} file.`));
              return cb();
            }
          }
          cb(null, chunk);
        },
      });
      stream.on("limit", () => fail(new HttpError(413, `"${name}" is over the ${MAX_UPLOAD_MB} MB limit.`)));
      stream.pipe(guard).pipe(upload);
      upload.on("error", (e) => !failed && reject(e));
      upload.on("finish", () => {
        if (failed) return;
        if (size === 0) {
          fileData.delete(upload.id).catch(() => {});
          return reject(new HttpError(400, `"${name}" is empty.`));
        }
        resolve({ name, kind, mime: MIME[ext], size, gridId: upload.id });
      });
    });
    bb.on("error", (e) => reject(e));
    bb.on("close", () => {
      if (!handled) reject(new HttpError(400, "No file was attached."));
    });
    Readable.fromWeb(req.body as import("node:stream/web").ReadableStream).pipe(bb);
  });

  const doc = {
    _id: new ObjectId(),
    userId: user._id,
    name: saved.name,
    kind: saved.kind,
    mime: saved.mime,
    sizeBytes: saved.size,
    gridId: saved.gridId,
    status: "uploaded" as const,
    createdAt: new Date(),
    subjectId: subjectId,
    source: { kind: "upload" as const },
  };
  await files.insertOne(doc);
  // Spec 06 ingestion runs in the background; the chip/table poll its progress.
  enqueue(doc._id);
  return json({ file: toFileSummary(doc) }, 201);
});
