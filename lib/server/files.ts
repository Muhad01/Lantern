import "server-only";
import type { FileDoc } from "./db";
import type { FileKind } from "@/lib/shared/composer";
import type { FileSummary } from "@/lib/shared/me";

/** Checks a file's first bytes against its claimed kind, so a renamed file can't pass as a PDF. */
export function sniffMatches(kind: FileKind, head: Buffer, ext: string): boolean {
  const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  switch (kind) {
    case "pdf":
      return starts(0x25, 0x50, 0x44, 0x46); // %PDF
    case "pptx":
    case "docx":
      return starts(0x50, 0x4b, 0x03, 0x04); // ZIP container
    case "image":
      return ext === "png" ? starts(0x89, 0x50, 0x4e, 0x47) : starts(0xff, 0xd8, 0xff);
    case "audio":
      if (ext === "m4a") return head.subarray(4, 8).toString("latin1") === "ftyp";
      if (ext === "wav")
        return (
          head.subarray(0, 4).toString("latin1") === "RIFF" &&
          head.subarray(8, 12).toString("latin1") === "WAVE"
        );
      return starts(0x49, 0x44, 0x33) || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0); // ID3 or frame sync
    case "text":
      return !head.subarray(0, 4096).includes(0); // no NUL bytes: plain text
    case "video":
      if (ext === "webm") return starts(0x1a, 0x45, 0xdf, 0xa3); // EBML
      return head.subarray(4, 8).toString("latin1") === "ftyp"; // MP4 / MOV
  }
  return false;
}

export const MIME: Record<string, string> = {
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
};

export function toFileSummary(f: FileDoc): FileSummary {
  return {
    id: f._id.toHexString(),
    name: f.name,
    kind: f.kind,
    sizeBytes: f.sizeBytes,
    status: f.status,
    createdAt: f.createdAt.toISOString(),
    pageCount: f.pageCount ?? null,
    stage: f.stage ?? null,
    progress: f.progress ?? null,
    error: f.error ?? null,
    subjectId: f.subjectId?.toHexString() ?? null,
    hasThumbs: Boolean(f.hasThumbs),
  };
}
