import "server-only";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { ffmpegPath, withTempDir } from "@/lib/ingest/io";

// Spec 14 video assembly with the bundled ffmpeg (ffmpeg-static). No database access here.

const exec = promisify(execFile);

function bin(): string {
  const b = ffmpegPath();
  if (!b) throw new Error("ffmpeg isn't available on this server.");
  return b;
}

const ffmpeg = (args: string[]) =>
  exec(bin(), ["-hide_banner", "-loglevel", "error", "-y", ...args], { maxBuffer: 16 * 1024 * 1024 });

/** Any audio → 24 kHz mono 16-bit WAV, and its exact duration in seconds. */
export function toWav(audio: Buffer, mediaType: string): Promise<{ wav: Buffer; duration: number }> {
  return withTempDir(async (dir) => {
    const ext = /wav/.test(mediaType) ? "wav" : /ogg|opus/.test(mediaType) ? "ogg" : "mp3";
    const input = path.join(dir, `in.${ext}`);
    const output = path.join(dir, "out.wav");
    await writeFile(input, audio);
    await ffmpeg(["-i", input, "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", output]);
    const wav = await readFile(output);
    return { wav, duration: Math.max(0.5, (wav.length - 44) / 48_000) };
  });
}

export type SceneInput = { clip: Buffer | null; wav: Buffer; duration: number };

/**
 * One MP4 from the scenes: each Manim clip (or a plain dark card when there's none) is scaled to
 * 720p, held on its last frame or trimmed to its narration, muxed with it, then all are joined
 * and the captions are added as a soft subtitle track.
 */
export function assembleVideo(scenes: SceneInput[], srt: string): Promise<Buffer> {
  return withTempDir(async (dir) => {
    const parts: string[] = [];
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i];
      const d = s.duration.toFixed(3);
      const audio = path.join(dir, `a${i}.wav`);
      await writeFile(audio, s.wav);
      const video = s.clip
        ? ["-i", path.join(dir, `v${i}.mp4`)]
        : ["-f", "lavfi", "-i", `color=c=0x1c1c1c:s=1280x720:r=30:d=${d}`];
      if (s.clip) await writeFile(path.join(dir, `v${i}.mp4`), s.clip);
      const out = path.join(dir, `s${i}.mp4`);
      await ffmpeg([
        ...video,
        "-i", audio,
        "-filter_complex",
        `[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,fps=30,tpad=stop_mode=clone:stop_duration=${d},format=yuv420p[v]`,
        "-map", "[v]", "-map", "1:a", "-t", d,
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
        out,
      ]);
      parts.push(out);
    }
    const list = path.join(dir, "list.txt");
    await writeFile(list, parts.map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
    const subs = path.join(dir, "subs.srt");
    await writeFile(subs, srt);
    const final = path.join(dir, "final.mp4");
    await ffmpeg([
      "-f", "concat", "-safe", "0", "-i", list, "-i", subs,
      "-map", "0:v", "-map", "0:a", "-map", "1:0",
      "-c:v", "copy", "-c:a", "copy", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng",
      "-movflags", "+faststart",
      final,
    ]);
    return readFile(final);
  });
}
