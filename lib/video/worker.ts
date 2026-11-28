import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/server/env";

/** The worker touches .heartbeat every 5 s; older than this means it's down. */
const HEARTBEAT_MAX_AGE_MS = 30_000;

/** True when VIDEO_JOBS_DIR is set and the worker has checked in recently (spec 14 settings). */
export async function workerAvailable(): Promise<boolean> {
  const dir = env.videoJobsDir;
  if (!dir) return false;
  try {
    const s = await stat(path.join(dir, ".heartbeat"));
    return Date.now() - s.mtimeMs < HEARTBEAT_MAX_AGE_MS;
  } catch {
    return false;
  }
}

export type RenderResult = { ok: true; mp4: Buffer } | { ok: false; error: string };

/**
 * Renders one Manim scene through the sandboxed worker (video-worker/worker.py): writes the job
 * into the shared folder, waits for done.json, then removes the job folder.
 */
export async function renderScene(code: string, scene: string, timeoutSec = 120): Promise<RenderResult> {
  const dir = env.videoJobsDir;
  if (!dir) return { ok: false, error: "The video worker isn't configured." };
  const job = path.join(dir, `${Date.now()}-${randomBytes(6).toString("hex")}`);
  await mkdir(job, { recursive: true });
  try {
    await writeFile(path.join(job, "scene.py"), code);
    await writeFile(path.join(job, "job.json"), JSON.stringify({ scene, timeout: timeoutSec, quality: "m" }));
    await writeFile(path.join(job, "ready"), "");

    // Queue wait + render. Give up if the worker stops answering.
    const deadline = Date.now() + (timeoutSec + 600) * 1000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1000));
      const done = await readFile(path.join(job, "done.json"), "utf8").catch(() => null);
      if (done) {
        const r = JSON.parse(done) as { ok: boolean; error?: string };
        if (!r.ok) return { ok: false, error: r.error || "Render failed." };
        return { ok: true, mp4: await readFile(path.join(job, "out.mp4")) };
      }
      if (!(await workerAvailable())) return { ok: false, error: "The video worker stopped responding." };
    }
    return { ok: false, error: "The video worker took too long." };
  } finally {
    await rm(job, { recursive: true, force: true }).catch(() => {});
  }
}
