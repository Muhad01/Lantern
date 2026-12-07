import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { ffmpegPath } from "../lib/ingest/io";
import { assembleVideo, toWav } from "../lib/video/ffmpeg";
import { cuesFor, toSrt } from "../lib/shared/video";

const bin = ffmpegPath();
const dir = mkdtempSync(path.join(tmpdir(), "lantern-ffmpeg-"));
after(() => rmSync(dir, { recursive: true, force: true }));

/** ffmpeg prints stream info for `-i file` and exits non-zero (no output given). */
function probe(file: string): string {
  try {
    execFileSync(bin!, ["-hide_banner", "-i", file], { encoding: "utf8", stdio: "pipe" });
  } catch (e) {
    return String((e as { stderr?: string }).stderr);
  }
  return "";
}

test("assembles scenes into one 720p MP4 with audio and captions", { skip: !bin && "ffmpeg-static isn't installed" }, async () => {
  const clip = path.join(dir, "clip.mp4");
  execFileSync(bin!, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=854x480:r=15:d=1.5", "-pix_fmt", "yuv420p", clip]);
  const tone = path.join(dir, "tone.mp3");
  execFileSync(bin!, ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=f=440:d=2.5", tone]);

  const { wav, duration } = await toWav(readFileSync(tone), "audio/mpeg");
  assert.ok(Math.abs(duration - 2.5) < 0.1, `narration ${duration}s`);

  // Scene 1 has a (too short) clip that must be held; scene 2 has no clip at all.
  const mp4 = await assembleVideo(
    [
      { clip: readFileSync(clip), wav, duration },
      { clip: null, wav, duration },
    ],
    toSrt(cuesFor("Scene one. Scene two.", 0, duration * 2)),
  );
  const out = path.join(dir, "final.mp4");
  writeFileSync(out, mp4);
  const info = probe(out);
  const total = Number(/Duration: 00:00:(\d+\.\d+)/.exec(info)?.[1]);
  assert.ok(Math.abs(total - 5) < 0.3, `final duration ${total}s`);
  assert.match(info, /Video: h264.*1280x720/);
  assert.match(info, /Audio: aac/);
  assert.match(info, /Subtitle: mov_text/);
});
