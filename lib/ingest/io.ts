import "server-only";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import type { GridFSBucket, ObjectId } from "mongodb";

const run = promisify(execFile);

export async function readGrid(bucket: GridFSBucket, id: ObjectId): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of bucket.openDownloadStream(id)) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}

export function writeGrid(
  bucket: GridFSBucket,
  name: string,
  bytes: Buffer,
  metadata: Record<string, unknown>,
) {
  return new Promise<ObjectId>((resolve, reject) => {
    const up = bucket.openUploadStream(name, { metadata });
    Readable.from(bytes)
      .pipe(up)
      .on("error", reject)
      .on("finish", () => resolve(up.id));
  });
}

/** A scratch directory that's always cleaned up. */
export async function withTempDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "lantern-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ---------- LibreOffice (PPTX/DOCX → PDF, spec 06) ----------

let sofficePath: string | null | undefined;
/** LibreOffice's soffice, from SOFFICE_PATH or the usual install locations. Null when not installed. */
export function soffice(): string | null {
  if (sofficePath !== undefined) return sofficePath;
  const candidates = [
    process.env.SOFFICE_PATH,
    "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
    "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
    "/usr/bin/soffice",
    "/usr/local/bin/soffice",
    "/usr/lib/libreoffice/program/soffice",
    "/Applications/LibreOffice.app/Contents/MacOS/soffice",
  ].filter(Boolean) as string[];
  sofficePath = candidates.find((p) => existsSync(p)) ?? null;
  return sofficePath;
}

/** Converts an office document to PDF with headless LibreOffice. */
export async function officeToPdf(bytes: Buffer, ext: string): Promise<Buffer | null> {
  const bin = soffice();
  if (!bin) return null;
  return withTempDir(async (dir) => {
    const input = path.join(dir, `input.${ext}`);
    await writeFile(input, bytes);
    await run(bin, ["--headless", "--norestore", "--convert-to", "pdf", "--outdir", dir, input], {
      timeout: 180_000,
      windowsHide: true,
    });
    const pdf = (await readdir(dir)).find((f) => f.endsWith(".pdf"));
    return pdf ? readFile(path.join(dir, pdf)) : null;
  });
}

// ---------- ffmpeg (audio/video → speech-ready audio) ----------

export function ffmpegPath(): string | null {
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const p = require("ffmpeg-static") as string | null;
    return p && existsSync(p) ? p : null;
  } catch {
    return null;
  }
}

/**
 * Re-encodes any audio/video to mono 16 kHz MP3 and splits it into ~10-minute parts, each well
 * under providers' 25 MB request limit. Returns the parts with their start offsets in seconds.
 */
export async function speechParts(bytes: Buffer, ext: string, segmentSeconds = 600) {
  const bin = ffmpegPath();
  if (!bin) throw new Error("ffmpeg isn't available on this server.");
  return withTempDir(async (dir) => {
    const input = path.join(dir, `input.${ext}`);
    await writeFile(input, bytes);
    await run(
      bin,
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        input,
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        "48k",
        "-f",
        "segment",
        "-segment_time",
        String(segmentSeconds),
        "-reset_timestamps",
        "1",
        path.join(dir, "part%03d.mp3"),
      ],
      { timeout: 30 * 60_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 },
    );
    const parts = (await readdir(dir)).filter((f) => f.startsWith("part")).sort();
    return Promise.all(
      parts.map(async (f, i) => ({ start: i * segmentSeconds, audio: await readFile(path.join(dir, f)) })),
    );
  });
}
