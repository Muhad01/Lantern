import "server-only";
import { ObjectId } from "mongodb";
import { collections, type UserDoc, type VideoDoc, type VideoScene } from "@/lib/server/db";
import { readGrid, writeGrid } from "@/lib/ingest/io";
import { generateJson } from "@/lib/study/common";
import { runText } from "@/lib/ai/generate";
import { hasProviderVoice, kokoroSpeech, synthesize } from "@/lib/ai/speech";
import { notify } from "@/lib/feed/notify";
import { SCENES_FOR, cuesFor, toSrt, type Cue } from "@/lib/shared/video";
import { renderScene } from "./worker";
import { assembleVideo, toWav } from "./ffmpeg";
import { checkSceneCode, extractCode, fallbackScene, sceneName } from "./manim";

const MAX_FIX_ATTEMPTS = 2;
const SCENE_TIMEOUT_SEC = 120;
/** Pipelines running in this process, so one video never runs twice at once. */
const running = new Set<string>();

export const isRunning = (id: ObjectId) => running.has(id.toHexString());

/**
 * Runs (or resumes) a video's pipeline (spec 14). Each stage only does what's missing, so the same
 * call serves a new video, Retry, "Regenerate scene N" and "Change voice":
 * script → narration per scene → Manim per scene (self-heal, then a fallback card) → assemble.
 */
export async function runVideo(user: UserDoc, id: ObjectId) {
  const key = id.toHexString();
  if (running.has(key)) return;
  running.add(key);
  const { videos } = await collections();
  // Dotted paths ("scenes.2") update one scene without rewriting the others.
  const set = (patch: Record<string, unknown>) =>
    videos.updateOne({ _id: id }, { $set: { ...patch, updatedAt: new Date() } as Partial<VideoDoc> });
  try {
    let v = await videos.findOne({ _id: id, userId: user._id });
    if (!v) return;
    await set({ error: null });

    if (!v.scenes.length) {
      await set({ stage: "script" });
      await set({ scenes: await writeScript(user, v) });
      v = (await videos.findOne({ _id: id }))!;
    }

    // Regenerating a scene keeps its narration, so the card shouldn't jump back to "Voice".
    if (v.scenes.some((s) => !s.audioId)) await set({ stage: "voice" });
    for (let i = 0; i < v.scenes.length; i++) {
      if (v.scenes[i].audioId) continue;
      const voiced = await narrate(user, v, v.scenes[i]);
      v.scenes[i] = { ...v.scenes[i], ...voiced };
      await set({ [`scenes.${i}`]: v.scenes[i] });
    }

    const total = v.scenes.length;
    let done = v.scenes.filter((s) => s.status !== "pending").length;
    await set({ stage: "animating", progress: { done, total } });
    for (let i = 0; i < total; i++) {
      if (v.scenes[i].status !== "pending") continue;
      v.scenes[i] = { ...v.scenes[i], ...(await animate(user, v, i)) };
      done++;
      await set({ [`scenes.${i}`]: v.scenes[i], progress: { done, total } });
    }

    await set({ stage: "rendering" });
    const final = await assemble(v);
    if (v.fileId) await (await collections()).videoFiles.delete(v.fileId).catch(() => {});
    await set({ stage: "ready", fileId: final.fileId, durationSec: final.duration });
    await notify(user, {
      type: "prepared",
      kind: "video",
      title: "Your video is ready",
      body: v.title,
      href: v.activityId ? `/c/${v.activityId.toHexString()}` : null,
    }).catch(() => {});
  } catch (err) {
    console.error("[video] failed", key, err);
    await set({ stage: "failed", error: err instanceof Error ? err.message : "Something went wrong." });
  } finally {
    running.delete(key);
  }
}

// ---------- 1. Script ----------

async function writeScript(user: UserDoc, v: VideoDoc): Promise<VideoScene[]> {
  const n = SCENES_FOR[v.lengthMin];
  const raw = (await generateJson({
    user,
    task: "video_script",
    instructions: [
      "You write scripts for short animated explainer videos in the style of 3Blue1Brown: one idea per scene, built up visually, intuition before formulas.",
      `Write exactly ${n} scenes for a ${v.lengthMin}-minute video. Each narration is 2–4 spoken sentences (35–60 words), plain text with no Markdown or LaTeX (say formulas in words).`,
      "Each visual_description says concretely what appears and moves on screen: shapes, axes, graphs, short labels, equations (as LaTeX), arrows, colour highlights. Only things Manim can draw: no photos, no real people, no external images.",
      'Answer as {"title": string, "scenes": [{"narration": string, "visual_description": string}]}.',
    ].join("\n"),
    prompt: [
      `Topic: ${v.topic}`,
      `Learner level: ${v.level}`,
      v.focus ? `Focus: ${v.focus}` : "",
      v.sourceNotes ? `Ground the video in these notes from the learner's material:\n${v.sourceNotes.slice(0, 12_000)}` : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
    maxOutputTokens: 6000,
  })) as { title?: string; scenes?: { narration?: string; visual_description?: string }[] };
  const scenes = (raw.scenes ?? [])
    .map((s) => ({ narration: String(s.narration ?? "").trim().slice(0, 1000), visual: String(s.visual_description ?? "").trim().slice(0, 1500) }))
    .filter((s) => s.narration)
    .slice(0, n + 2);
  if (!scenes.length) throw new Error("The model didn't write a script. Try again.");
  return scenes.map((s) => ({ ...s, code: null, status: "pending", error: null, audioId: null, clipId: null, duration: 0, cues: [] }));
}

// ---------- 2. Narration ----------

async function narrate(user: UserDoc, v: VideoDoc, s: VideoScene): Promise<Partial<VideoScene>> {
  const speech = (await hasProviderVoice(user))
    ? await synthesize(user, s.narration, v.persona, v.activityId)
    : await kokoroSpeech(s.narration, v.persona);
  const { wav, duration } = await toWav(Buffer.from(speech.audio), speech.mediaType);
  const { videoFiles } = await collections();
  if (s.audioId) await videoFiles.delete(s.audioId).catch(() => {});
  const audioId = await writeGrid(videoFiles, "narration.wav", wav, { userId: user._id, videoId: v._id, contentType: "audio/wav" });
  // Word timings (ElevenLabs) give exact captions; otherwise split by sentence length.
  const cues: Cue[] = speech.words?.length ? wordCues(speech.words) : cuesFor(s.narration, 0, duration);
  return { audioId, duration, cues };
}

function wordCues(words: { w: string; start: number; end: number }[]): Cue[] {
  const out: Cue[] = [];
  let cur: string[] = [];
  let start = words[0].start;
  words.forEach((w, i) => {
    cur.push(w.w);
    const last = i === words.length - 1;
    if (last || cur.length >= 10 || /[.!?]$/.test(w.w)) {
      out.push({ start, end: w.end, text: cur.join(" ") });
      cur = [];
      if (!last) start = words[i + 1].start;
    }
  });
  return out;
}

// ---------- 3. Animation (Manim in the sandboxed worker) ----------

const MANIM_RULES = [
  "You write Manim Community Edition (v0.18+) Python code for one scene of an explainer video.",
  "Rules:",
  "- Start with `from manim import *`. You may also import numpy as np, math and random. Nothing else: no files, no network, no os/sys/subprocess.",
  "- Define exactly one class, named as asked, subclassing Scene (or MovingCameraScene).",
  "- The scene must last the given number of seconds: sum the run_time of every self.play and self.wait to match it (end with self.wait for the remainder).",
  "- 16:9 frame (about 14 × 8 units). Keep everything on screen: Text font_size ≤ 40 for labels, ≤ 48 for titles; use .scale_to_fit_width or .next_to / .to_edge to avoid overflow.",
  "- Default dark background. Use colours like BLUE, YELLOW, GREEN, RED, TEAL, WHITE.",
  "- MathTex works for formulas; keep LaTeX simple. No SVGs or images. Never show narration text in full on screen: short labels only.",
  "Reply with only the Python code in one ```python block.",
].join("\n");

async function animate(user: UserDoc, v: VideoDoc, i: number): Promise<Partial<VideoScene>> {
  const s = v.scenes[i];
  const name = sceneName(i);
  const seconds = Math.round(s.duration * 10) / 10;
  const base = [
    `Video: "${v.title}" (${v.level}). This is scene ${i + 1} of ${v.scenes.length}.`,
    `Class name: ${name}`,
    `Duration: ${seconds} seconds`,
    `Narration (spoken over the animation): ${s.narration}`,
    `What to show: ${s.visual}`,
  ].join("\n");

  let code: string | null = null;
  let error: string | null = null;
  for (let attempt = 0; attempt <= MAX_FIX_ATTEMPTS; attempt++) {
    const prompt = attempt === 0 || !code
      ? base
      : `${base}\n\nYour previous code failed:\n\`\`\`python\n${code}\n\`\`\`\nError (last lines):\n${error?.slice(-2500)}\n\nFix it. Simplify if needed.`;
    const r = await runText({ user, slot: "main", task: "video_animation", instructions: MANIM_RULES, prompt, maxOutputTokens: 4000, activityId: v.activityId });
    code = extractCode(r.text);
    const problem = checkSceneCode(code, name);
    if (problem) {
      error = problem;
      continue;
    }
    const out = await renderScene(code, name, SCENE_TIMEOUT_SEC);
    if (out.ok) return { code, status: "ok", error: null, clipId: await saveClip(user, v, s, out.mp4) };
    error = out.error;
    // The worker itself is down or overloaded: retrying the model won't help.
    if (/stopped responding|isn't configured|took too long/.test(error)) break;
  }

  // A partial failure doesn't kill the video: a plain title card stands in for this scene.
  const fb = await renderScene(fallbackScene(name, s.narration, s.duration), name, SCENE_TIMEOUT_SEC);
  return {
    code,
    status: "fallback",
    error: (error ?? "Render failed.").slice(-1500),
    clipId: fb.ok ? await saveClip(user, v, s, fb.mp4) : null,
  };
}

async function saveClip(user: UserDoc, v: VideoDoc, s: VideoScene, mp4: Buffer) {
  const { videoFiles } = await collections();
  if (s.clipId) await videoFiles.delete(s.clipId).catch(() => {});
  return writeGrid(videoFiles, "scene.mp4", mp4, { userId: user._id, videoId: v._id, contentType: "video/mp4" });
}

// ---------- 4. Assemble (ffmpeg: mux each scene with its narration, concat, soft subtitles) ----------

async function assemble(v: VideoDoc): Promise<{ fileId: ObjectId; duration: number }> {
  const { videoFiles } = await collections();
  const scenes = await Promise.all(
    v.scenes.map(async (s, i) => {
      if (!s.audioId) throw new Error(`Scene ${i + 1} has no narration.`);
      return {
        wav: await readGrid(videoFiles, s.audioId),
        clip: s.clipId ? await readGrid(videoFiles, s.clipId) : null,
        duration: s.duration,
      };
    }),
  );
  const mp4 = await assembleVideo(scenes, toSrt(videoCues(v)));
  const fileId = await writeGrid(videoFiles, `${v.title}.mp4`, mp4, { userId: v.userId, videoId: v._id, contentType: "video/mp4" });
  return { fileId, duration: Math.round(v.scenes.reduce((n, s) => n + s.duration, 0) * 10) / 10 };
}

/** All caption cues of a finished video, on its full timeline. */
export function videoCues(v: VideoDoc): Cue[] {
  let offset = 0;
  return v.scenes.flatMap((s) => {
    const out = s.cues.map((c) => ({ start: c.start + offset, end: Math.min(c.end, s.duration) + offset, text: c.text }));
    offset += s.duration;
    return out;
  });
}

/** Deletes a video's stored audio, clips and final file. */
export async function deleteVideoFiles(v: VideoDoc) {
  const { videoFiles } = await collections();
  const ids = [v.fileId, ...v.scenes.flatMap((s) => [s.audioId, s.clipId])].filter((x): x is ObjectId => Boolean(x));
  await Promise.all(ids.map((id) => videoFiles.delete(id).catch(() => {})));
}
