import "server-only";
import { Readable } from "node:stream";
import type { NextRequest } from "next/server";
import type { ObjectId } from "mongodb";
import { collections, type UserDoc, type VideoDoc } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { env } from "@/lib/server/env";
import { toVtt, type VideoView } from "@/lib/shared/video";
import { isRunning, videoCues } from "./pipeline";

export async function ownedVideo(user: UserDoc, id: ObjectId): Promise<VideoDoc> {
  const { videos } = await collections();
  const v = await videos.findOne({ _id: id, userId: user._id });
  if (!v) throw new HttpError(404, "This video doesn't exist or was deleted.");
  return v;
}

/** Refuses to start another run while one is in progress. */
export function assertIdle(v: VideoDoc) {
  if (isRunning(v._id)) throw new HttpError(409, "This video is still being made. Wait for it to finish.");
}

/** An unfinished video nobody is working on (the server restarted): show it as failed with Retry. */
export const interrupted = (v: VideoDoc) => v.stage !== "ready" && v.stage !== "failed" && !isRunning(v._id);

export function toVideoView(v: VideoDoc): VideoView {
  const stuck = interrupted(v);
  return {
    id: v._id.toHexString(),
    title: v.title,
    stage: stuck ? "failed" : v.stage,
    progress: v.progress,
    scenes: v.scenes.map((s, i) => ({ n: i + 1, narration: s.narration, status: s.status, error: s.error })),
    persona: v.persona,
    durationSec: v.durationSec,
    error: stuck ? "This video was interrupted. Press Retry to continue where it stopped." : v.error,
    shareUrl: v.shareToken ? `${env.appUrl}/video/${v.shareToken}` : null,
    createdAt: v.createdAt.toISOString(),
    updatedAt: v.updatedAt.toISOString(),
  };
}

/** The final MP4 with HTTP Range support (the player needs it to seek). */
export async function serveVideo(req: NextRequest, v: VideoDoc, download: boolean): Promise<Response> {
  if (!v.fileId) return new Response("Not ready", { status: 404 });
  const { videoFiles } = await collections();
  const file = await videoFiles.find({ _id: v.fileId }).next();
  if (!file) return new Response("Not found", { status: 404 });
  const size = file.length;
  const headers: Record<string, string> = {
    "Content-Type": "video/mp4",
    "Accept-Ranges": "bytes",
    "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${encodeURIComponent(v.title.replace(/[\\/:*?"<>|]+/g, "") || "video")}.mp4"`,
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && !download) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end)
      return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
    const stream = videoFiles.openDownloadStream(v.fileId, { start, end: end + 1 });
    return new Response(Readable.toWeb(stream) as ReadableStream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  const stream = videoFiles.openDownloadStream(v.fileId);
  return new Response(Readable.toWeb(stream) as ReadableStream, { headers: { ...headers, "Content-Length": String(size) } });
}

export function serveCaptions(v: VideoDoc): Response {
  return new Response(toVtt(videoCues(v)), {
    headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, max-age=60" },
  });
}
