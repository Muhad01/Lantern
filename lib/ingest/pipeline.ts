import "server-only";
import { ObjectId } from "mongodb";
import { collections, type FileDoc, type FilePageDoc, type UserDoc } from "@/lib/server/db";
import { chunkPage, estimateTokens } from "./chunk";
import { embedderFor, ensureVectorIndex } from "./embed";
import { readGrid, speechParts, writeGrid, officeToPdf } from "./io";
import { ocrPage, sttModel, transcribePart, visionRead } from "./models";
import { ocrWordBoxes, tesseractLang } from "./ocrwords";
import { docxPages, pptxSlides } from "./office";
import { extractPdf, IngestError, renderPage } from "./pdf";
import { summarizeFile } from "./summarize";

export const MAX_PAGES = Number(process.env.MAX_PAGES) || 2000;
const MAX_OCR_PAGES = Number(process.env.MAX_OCR_PAGES) || 40;
const THUMB_WIDTH = 220;
const HEARTBEAT_MS = 15_000;
const STALE_MS = 3 * 60_000;
const WINDOW_SECONDS = 120; // transcript "page" length

type PageIn = Omit<FilePageDoc, "_id" | "fileId" | "userId" | "thumbId">;

// ---------- Queue (in process, one file at a time) ----------

const g = globalThis as unknown as { _lanternIngest?: { queue: string[]; running: boolean } };
const state = (g._lanternIngest ??= { queue: [], running: false });
// Queue entries are "<id>" (full processing) or "reindex:<id>" (re-embed only).

export function enqueue(fileId: ObjectId) {
  const id = fileId.toHexString();
  if (!state.queue.includes(id)) state.queue.push(id);
  void drain();
}

/** Queues a re-embed with the current embedding model (spec 06 re-index). */
export function enqueueReindex(fileId: ObjectId) {
  const id = `reindex:${fileId.toHexString()}`;
  if (!state.queue.includes(id)) state.queue.push(id);
  void drain();
}

async function drain() {
  if (state.running) return;
  state.running = true;
  try {
    while (state.queue.length) {
      const item = state.queue.shift()!;
      const job = item.startsWith("reindex:")
        ? reindexFile(new ObjectId(item.slice(8)))
        : processFile(new ObjectId(item));
      await job.catch((err) => console.error("[ingest] crashed", item, err));
    }
  } finally {
    state.running = false;
  }
}

/** Re-queues files whose worker died (stale heartbeat) or that never started. */
export async function recoverStale(userId?: ObjectId) {
  const { files } = await collections();
  const cutoff = new Date(Date.now() - STALE_MS);
  const stuck = await files
    .find({
      ...(userId ? { userId } : {}),
      $or: [
        { status: "processing", $or: [{ heartbeatAt: { $lt: cutoff } }, { heartbeatAt: null }] },
        { status: "uploaded", createdAt: { $lt: new Date(Date.now() - 30_000) } },
      ],
    })
    .project({ _id: 1 })
    .limit(50)
    .toArray();
  for (const f of stuck) if (!state.queue.includes(f._id.toHexString())) enqueue(f._id);
  return stuck.length;
}

// ---------- One file ----------

async function processFile(fileId: ObjectId) {
  const c = await collections();
  const file = await c.files.findOne({ _id: fileId });
  if (!file) return;
  const user = await c.users.findOne({ _id: file.userId });
  if (!user) return;

  const progress = async (stage: string, done?: number, total?: number) => {
    await c.files.updateOne(
      { _id: fileId },
      {
        $set: {
          status: "processing",
          stage,
          progress: total ? { done: done ?? 0, total } : null,
          heartbeatAt: new Date(),
          error: null,
        },
      },
    );
  };
  const beat = setInterval(
    () => void c.files.updateOne({ _id: fileId }, { $set: { heartbeatAt: new Date() } }),
    HEARTBEAT_MS,
  );

  try {
    await progress("Starting");
    await clearDerived(fileId);
    const bytes = await readGrid(c.fileData, file.gridId);
    const ext = file.name.split(".").pop()!.toLowerCase();

    // 1–2. detect type + extract pages
    let pdfBytes: Buffer | null = null;
    let outline: { title: string; page: number }[] = [];
    let pages: PageIn[] = [];

    if (file.kind === "pptx" || file.kind === "docx") {
      await progress("Converting to PDF");
      pdfBytes = await officeToPdf(bytes, ext).catch((e) => {
        console.warn("[ingest] LibreOffice conversion failed", e instanceof Error ? e.message : e);
        return null;
      });
      if (pdfBytes) {
        const gridId = await writeGrid(c.fileData, `${file.name}.pdf`, pdfBytes, {
          userId: file.userId,
          contentType: "application/pdf",
          derivedFrom: fileId,
        });
        await c.files.updateOne({ _id: fileId }, { $set: { pdfGridId: gridId } });
      } else if (file.kind === "pptx") {
        pages = pptxSlides(bytes).map((text, i) => ({
          page: i + 1,
          label: String(i + 1),
          text,
          words: [],
          width: null,
          height: null,
          via: "xml",
        }));
      } else {
        pages = (await docxPages(bytes)).map((text, i) => ({
          page: i + 1,
          label: String(i + 1),
          text,
          words: [],
          width: null,
          height: null,
          via: "docx",
        }));
      }
    } else if (file.kind === "pdf") {
      pdfBytes = bytes;
    }

    if (pdfBytes) {
      const res = await extractPdf(pdfBytes, MAX_PAGES, (done, total) =>
        done % 5 === 0 || done === total
          ? progress(`Extracting text · ${done}/${total} pages`, done, total)
          : undefined,
      );
      outline = res.outline;
      pages = res.pages.map((p, i) => ({
        page: i + 1,
        label: String(i + 1),
        text: p.text,
        words: p.words,
        width: p.width,
        height: p.height,
        via: "text",
      }));
      // Scanned pages (no text layer) → vision OCR, capped to keep cost predictable.
      const scanned = pages.filter((p) => p.text.length < 25);
      if (scanned.length) {
        const toOcr = scanned.slice(0, MAX_OCR_PAGES);
        for (let i = 0; i < toOcr.length; i++) {
          await progress(`Reading scanned pages · ${i + 1}/${toOcr.length}`, i, toOcr.length);
          try {
            const png = await renderPage(pdfBytes, toOcr[i].page, 1400);
            toOcr[i].text = await ocrPage(user, png);
            toOcr[i].via = "ocr";
            // Spec 08: approximate word boxes so the tutor can highlight scanned pages too.
            toOcr[i].words = await ocrWordBoxes(png, tesseractLang(user.language));
          } catch (err) {
            if (scanned.length === pages.length)
              throw err instanceof IngestError
                ? err
                : new IngestError("OCR failed: this PDF is scanned and its pages couldn't be read.");
            break; // a few unreadable pages shouldn't fail the whole file
          }
        }
      }
    } else if (file.kind === "text") {
      const text = bytes.toString("utf8");
      for (let i = 0, n = 1; i < Math.max(text.length, 1); i += 4000, n++) {
        pages.push({
          page: n,
          label: String(n),
          text: text.slice(i, i + 4000),
          words: [],
          width: null,
          height: null,
          via: "text",
        });
      }
    } else if (file.kind === "image") {
      await progress("Describing the image");
      const mediaType = ext === "png" ? "image/png" : "image/jpeg";
      pages = [
        {
          page: 1,
          label: "1",
          text: await visionRead(user, bytes, "describe", mediaType),
          words: [],
          width: null,
          height: null,
          via: "ocr",
        },
      ];
    } else if (file.kind === "audio" || file.kind === "video") {
      pages = await transcribeMedia(user, bytes, ext, progress);
    } else {
      throw new IngestError("Unsupported file type.");
    }

    if (pages.length > MAX_PAGES)
      throw new IngestError(`Over the page limit: ${pages.length} pages (the limit is ${MAX_PAGES}).`);
    if (!pages.some((p) => p.text.trim())) throw new IngestError("No readable text was found in this file.");

    // Save pages (+ 3. thumbnails for PDF-backed files)
    const pageDocs: FilePageDoc[] = pages.map((p) => ({
      ...p,
      _id: new ObjectId(),
      fileId,
      userId: file.userId,
      thumbId: null,
    }));
    if (pdfBytes) {
      for (let i = 0; i < pageDocs.length; i++) {
        if (i % 5 === 0) await progress(`Rendering thumbnails · ${i}/${pageDocs.length}`, i, pageDocs.length);
        try {
          const png = await renderPage(pdfBytes, pageDocs[i].page, THUMB_WIDTH);
          pageDocs[i].thumbId = await writeGrid(
            c.thumbs,
            `${fileId.toHexString()}-${pageDocs[i].page}.png`,
            png,
            { userId: file.userId, fileId },
          );
        } catch {
          // A page that won't render still has its text.
        }
      }
    }
    for (let i = 0; i < pageDocs.length; i += 500) await c.pages.insertMany(pageDocs.slice(i, i + 500));
    await c.files.updateOne(
      { _id: fileId },
      { $set: { pageCount: pageDocs.length, hasThumbs: Boolean(pdfBytes) } },
    );

    // 4–5. chunk + embed
    await indexChunks(user, { ...file, subjectId: file.subjectId ?? null }, pageDocs, progress);

    // 6–7. hierarchical summary, outline, key terms
    await progress("Summarising");
    const summary = await summarizeFile(user, file.name, pageDocs, outline, (d, t) =>
      progress(`Summarising · ${d}/${t}`, d, t),
    );

    await c.files.updateOne(
      { _id: fileId },
      { $set: { status: "ready", stage: null, progress: null, error: null, summary, heartbeatAt: null } },
    );
    // Spec 12: syllabi (or files the learner asked about) get their dates extracted.
    void import("@/lib/feed/deadlines").then((m) => m.maybeScanFile(fileId));
  } catch (err) {
    const message = describe(err);
    console.warn(`[ingest] ${file.name} failed: ${message}`);
    await c.files.updateOne(
      { _id: fileId },
      { $set: { status: "failed", stage: null, progress: null, error: message, heartbeatAt: null } },
    );
  } finally {
    clearInterval(beat);
  }
}

function describe(err: unknown): string {
  if (err instanceof IngestError) return err.message;
  const msg = err instanceof Error ? err.message : String(err);
  if (/Invalid PDF|InvalidPDFException|bad XRef|startxref|Missing PDF/i.test(msg))
    return "Corrupt PDF: this file couldn't be opened.";
  if (/password/i.test(msg)) return "This PDF is password-protected.";
  return `Processing failed: ${msg.slice(0, 200)}`;
}

async function transcribeMedia(
  user: UserDoc,
  bytes: Buffer,
  ext: string,
  progress: (s: string, d?: number, t?: number) => Promise<void>,
): Promise<PageIn[]> {
  const stt = await sttModel(user);
  await progress(
    ext === "mp4" || ext === "mov" || ext === "webm" ? "Extracting audio from the video" : "Preparing audio",
  );
  const parts = await speechParts(bytes, ext);
  const segments: { start: number; end: number; text: string }[] = [];
  for (let i = 0; i < parts.length; i++) {
    await progress(`Transcribing · part ${i + 1}/${parts.length}`, i, parts.length);
    const r = await transcribePart(user, stt, parts[i].audio, 600);
    if (r.segments.length)
      segments.push(
        ...r.segments.map((s) => ({
          start: s.start + parts[i].start,
          end: s.end + parts[i].start,
          text: s.text,
        })),
      );
    else segments.push({ start: parts[i].start, end: parts[i].start + r.duration, text: r.text });
  }
  // Group into fixed time windows that act as "pages" (spec 06: timestamps act as pages).
  const pages: PageIn[] = [];
  for (const s of segments) {
    const n = Math.floor(s.start / WINDOW_SECONDS);
    let p = pages[n];
    if (!p) {
      for (let k = pages.length; k <= n; k++) {
        pages[k] = {
          page: k + 1,
          label: `${clock(k * WINDOW_SECONDS)}–${clock((k + 1) * WINDOW_SECONDS)}`,
          text: "",
          words: [],
          width: null,
          height: null,
          via: "transcript",
        };
      }
      p = pages[n];
    }
    p.text += (p.text ? " " : "") + s.text.trim();
  }
  return pages.filter(Boolean);
}

const clock = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(sec).padStart(2, "0")}`;
};

/** Deletes pages, chunks, thumbnails and converted PDFs (before re-processing or deleting). */
export async function clearDerived(fileId: ObjectId) {
  const c = await collections();
  const thumbs = await c.thumbs.find({ "metadata.fileId": fileId }).toArray();
  await Promise.all(thumbs.map((t) => c.thumbs.delete(t._id).catch(() => {})));
  const derived = await c.fileData.find({ "metadata.derivedFrom": fileId }).toArray();
  await Promise.all(derived.map((d) => c.fileData.delete(d._id).catch(() => {})));
  await c.pages.deleteMany({ fileId });
  await c.chunks.deleteMany({ fileId });
  await c.files.updateOne({ _id: fileId }, { $set: { pdfGridId: null, hasThumbs: false } });
}

/** Chunk pages and embed them with the user's current embedding model (also used by re-index). */
export async function indexChunks(
  user: UserDoc,
  file: Pick<FileDoc, "_id" | "userId" | "subjectId">,
  pages: Pick<FilePageDoc, "page" | "label" | "text">[],
  progress: (s: string, d?: number, t?: number) => Promise<void>,
) {
  const c = await collections();
  const embedder = await embedderFor(user);
  const pieces = pages.flatMap((p) =>
    chunkPage(p.text).map((content) => ({ page: p.page, label: p.label, content })),
  );
  await c.chunks.deleteMany({ fileId: file._id });
  const BATCH = 32;
  for (let i = 0; i < pieces.length; i += BATCH) {
    await progress(
      `Indexing · ${Math.min(i + BATCH, pieces.length)}/${pieces.length} chunks`,
      i,
      pieces.length,
    );
    const batch = pieces.slice(i, i + BATCH);
    const vectors = await embedder.docs(batch.map((b) => b.content));
    const dims = vectors[0]?.length ?? 0;
    await c.chunks.insertMany(
      batch.map((b, k) => ({
        _id: new ObjectId(),
        fileId: file._id,
        userId: file.userId,
        subjectId: file.subjectId ?? null,
        page: b.page,
        label: b.label,
        content: b.content,
        tokens: estimateTokens(b.content),
        model: embedder.key,
        dims,
        [`v${dims}`]: vectors[k],
      })),
    );
    if (i === 0) await ensureVectorIndex(dims);
  }
  await c.files.updateOne(
    { _id: file._id },
    { $set: { embeddingModel: embedder.key, indexedAt: new Date() } },
  );
}

/** Re-embeds a ready file's pages with the current embedding model (spec 06 re-index). */
async function reindexFile(fileId: ObjectId) {
  const c = await collections();
  const file = await c.files.findOne({ _id: fileId });
  if (!file || file.status !== "ready") return false;
  const user = await c.users.findOne({ _id: file.userId });
  if (!user) return false;
  const pages = await c.pages
    .find({ fileId }, { projection: { page: 1, label: 1, text: 1 } })
    .sort({ page: 1 })
    .toArray();
  await c.files.updateOne(
    { _id: fileId },
    { $set: { status: "processing", stage: "Re-indexing", heartbeatAt: new Date() } },
  );
  try {
    await indexChunks(user, file, pages, async (stage, done, total) => {
      await c.files.updateOne(
        { _id: fileId },
        { $set: { stage, progress: total ? { done: done ?? 0, total } : null, heartbeatAt: new Date() } },
      );
    });
    await c.files.updateOne(
      { _id: fileId },
      { $set: { status: "ready", stage: null, progress: null, heartbeatAt: null } },
    );
  } catch (err) {
    await c.files.updateOne(
      { _id: fileId },
      { $set: { status: "failed", stage: null, progress: null, error: describe(err), heartbeatAt: null } },
    );
  }
  return true;
}
