import "server-only";
import { ObjectId } from "mongodb";
import { collections, type FileDoc, type UserDoc } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { MIME, sniffMatches } from "@/lib/server/files";
import { FILE_KINDS, kindForName, MAX_UPLOAD_MB } from "@/lib/shared/composer";
import { writeGrid } from "./io";
import { enqueue } from "./pipeline";

/**
 * Stores bytes as a new file and queues ingestion: the path for imports (Canvas, …). Browser
 * uploads stream through POST /api/files instead, with the same checks.
 */
export async function storeFile(
  user: UserDoc,
  name: string,
  bytes: Buffer,
  opts: { subjectId?: ObjectId | null; source?: FileDoc["source"] } = {},
): Promise<FileDoc> {
  const clean = name.replace(/[\\/\0]/g, "_").slice(0, 200) || "file";
  const kind = kindForName(clean);
  if (!kind) throw new HttpError(415, `"${clean}" isn't a supported file type.`);
  if (bytes.length > MAX_UPLOAD_MB * 1024 * 1024)
    throw new HttpError(413, `"${clean}" is over the ${MAX_UPLOAD_MB} MB limit.`);
  if (!bytes.length) throw new HttpError(400, `"${clean}" is empty.`);
  const ext = clean.split(".").pop()!.toLowerCase();
  if (!sniffMatches(kind, bytes.subarray(0, 4096), ext)) {
    throw new HttpError(415, `"${clean}" doesn't look like a real ${FILE_KINDS[kind].label} file.`);
  }
  const { files, fileData } = await collections();
  const gridId = await writeGrid(fileData, clean, bytes, { userId: user._id, contentType: MIME[ext] });
  const doc: FileDoc = {
    _id: new ObjectId(),
    userId: user._id,
    name: clean,
    kind,
    mime: MIME[ext],
    sizeBytes: bytes.length,
    gridId,
    status: "uploaded",
    createdAt: new Date(),
    subjectId: opts.subjectId ?? null,
    source: opts.source ?? { kind: "upload" },
  };
  await files.insertOne(doc);
  enqueue(doc._id);
  return doc;
}
