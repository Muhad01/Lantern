"use client";

import { AutoplayBlocked, type Clip, type Narrator, type PlayHandle } from "@/lib/client/voice/tts";
import type { BoardCommand, Segment } from "@/lib/shared/teach";

type Item = { seq: number; seg: Segment; sentences?: string[]; clips?: Promise<Clip>[] };

export type PlayerEvents = {
  /** A board command is due (spec 07: when the say before it starts playing). */
  onCommand: (seq: number, cmd: BoardCommand) => void;
  /** A say started playing (for the conversation panel). */
  onSay: (seq: number, text: string) => void;
  /** Caption: current sentence and how many words have been spoken (-1: none yet). */
  onCaption: (sentence: string | null, word: number) => void;
  onCheck: (seq: number, question: string, options: string[]) => void;
  onTurnEnd: (next: "await_user" | "continue" | "next_page") => void;
  onSpeaking: (speaking: boolean) => void;
  /** Audio needs a tap first (autoplay policy). Call `unblock()` from a click. */
  onBlocked: () => void;
};

/** Splits narration into sentences for low-latency TTS and captions. */
export function splitSentences(text: string): string[] {
  return (
    text
      .match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g)
      ?.map((s) => s.trim())
      .filter(Boolean) ?? [text]
  );
}

/**
 * The spec 07 scheduler. Segments stream in; each say is synthesised sentence by sentence (the
 * next sentences prefetch while one plays), commands after a say fire when its audio starts,
 * captions follow word timings, and an interruption fades the voice out and drops the queue
 * while the board keeps its state.
 */
export class LessonPlayer {
  private queue: Item[] = [];
  private running = false;
  private wake: (() => void) | null = null;
  private current: PlayHandle | null = null;
  private speakingSay = false;
  private paused = false;
  private resumeWaiter: (() => void) | null = null;
  private unblockWaiter: (() => void) | null = null;
  private generation = 0;
  private prepChain: Promise<unknown> = Promise.resolve();
  /** Highest seq the learner has seen or started hearing. */
  lastShownSeq: number | null = null;

  constructor(
    private narrator: Narrator,
    private ev: PlayerEvents,
  ) {}

  push(seq: number, seg: Segment) {
    // A command arriving while the say before it is already playing fires right away.
    if (seg.type === "cmd" && this.speakingSay && this.queue.length === 0) {
      this.fire(seq, seg);
      return;
    }
    const item: Item = { seq, seg };
    if (seg.type === "say") {
      item.sentences = splitSentences(seg.text);
      const gen = this.generation;
      item.clips = item.sentences.map((s) => {
        const p = this.prepChain.then(() =>
          gen === this.generation ? this.narrator.prepare(s) : null,
        ) as Promise<Clip>;
        this.prepChain = p.catch(() => {});
        return p;
      });
    }
    this.queue.push(item);
    this.wake?.();
    if (!this.running) void this.run();
  }

  /** Learner started talking/typing: fade out within ~150 ms, drop what's queued. */
  interrupt(): number | null {
    this.generation++;
    this.paused = false;
    this.resumeWaiter?.();
    this.queue = [];
    this.prepChain = Promise.resolve();
    this.current?.stop(150);
    this.current = null;
    this.speakingSay = false;
    this.ev.onCaption(null, -1);
    this.ev.onSpeaking(false);
    this.wake?.();
    return this.lastShownSeq;
  }

  /**
   * The learner started speaking or typing: fade the voice out (≤ 200 ms) and hold the queue
   * until we know what they said. Then `interrupt()` (a question) or `resume()` (e.g. "slower").
   */
  hold() {
    this.paused = true;
    this.current?.duck(150);
    this.ev.onSpeaking(false);
  }

  pause() {
    this.paused = true;
    this.current?.pause();
    this.ev.onSpeaking(false);
  }

  resume() {
    this.paused = false;
    this.current?.resume();
    if (this.current) this.ev.onSpeaking(true);
    this.resumeWaiter?.();
  }

  get isPaused() {
    return this.paused;
  }

  get busy() {
    return this.running && (this.queue.length > 0 || this.current !== null);
  }

  /** Called from a user gesture after `onBlocked`. */
  unblock() {
    this.unblockWaiter?.();
  }

  setVolume(v: number) {
    this.current?.setVolume(v);
  }

  setRate(r: number) {
    this.current?.setRate(r);
  }

  private fire(seq: number, cmd: Segment & { type: "cmd" }) {
    const { type: _t, ...rest } = cmd;
    void _t;
    this.lastShownSeq = Math.max(this.lastShownSeq ?? 0, seq);
    this.ev.onCommand(seq, rest as BoardCommand);
  }

  private async run() {
    this.running = true;
    try {
      for (;;) {
        if (!this.queue.length) {
          await new Promise<void>((r) => (this.wake = r));
          this.wake = null;
          continue;
        }
        if (this.paused) {
          await new Promise<void>((r) => (this.resumeWaiter = r));
          this.resumeWaiter = null;
          continue;
        }
        const gen = this.generation;
        const item = this.queue.shift()!;
        const seg = item.seg;
        if (seg.type === "cmd") this.fire(item.seq, seg);
        else if (seg.type === "quick_check") {
          this.lastShownSeq = Math.max(this.lastShownSeq ?? 0, item.seq);
          this.ev.onCheck(item.seq, seg.question, seg.options);
        } else if (seg.type === "end_turn") {
          this.ev.onTurnEnd(seg.next);
          this.narrator.flushUsage();
        } else if (seg.type === "say") {
          await this.playSay(item, gen);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async playSay(item: Item, gen: number) {
    const sentences = item.sentences!;
    let logged = false;
    for (let i = 0; i < sentences.length; i++) {
      if (gen !== this.generation) return;
      let clip: Clip | null;
      try {
        clip = await item.clips![i];
      } catch {
        clip = null;
      }
      if (gen !== this.generation) return;
      if (!clip) continue;
      if (this.paused) {
        await new Promise<void>((r) => (this.resumeWaiter = r));
        this.resumeWaiter = null;
        if (gen !== this.generation) return;
      }
      const sentence = sentences[i];
      for (;;) {
        const handle = this.narrator.play(clip, {
          onStart: () => {
            if (gen !== this.generation) return;
            this.ev.onSpeaking(true);
            this.ev.onCaption(sentence, -1);
            if (!logged) {
              logged = true;
              this.lastShownSeq = Math.max(this.lastShownSeq ?? 0, item.seq);
              this.ev.onSay(item.seq, (item.seg as { text: string }).text);
              this.speakingSay = true;
              // Commands queued right after this say fire now.
              while (this.queue[0]?.seg.type === "cmd") {
                const c = this.queue.shift()!;
                this.fire(c.seq, c.seg as Segment & { type: "cmd" });
              }
            }
          },
          onWord: (w) => gen === this.generation && this.ev.onCaption(sentence, w),
        });
        this.current = handle;
        try {
          await handle.done;
          break;
        } catch (err) {
          if (err instanceof AutoplayBlocked) {
            this.ev.onBlocked();
            await new Promise<void>((r) => (this.unblockWaiter = r));
            if (gen !== this.generation) return;
            // Re-synthesise: the blob URL was not consumed, the same clip can play.
            continue;
          }
          break;
        }
      }
      this.current = null;
    }
    if (gen !== this.generation) return;
    this.speakingSay = false;
    // Keep the caption bar steady between back-to-back says.
    if (this.queue[0]?.seg.type !== "say") {
      this.ev.onSpeaking(false);
      this.ev.onCaption(null, -1);
    }
  }
}
