"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { api } from "@/lib/client/api";
import { updateMe, useMe } from "@/lib/client/me";
import { useModels } from "@/lib/client/models";
import { toast } from "@/lib/client/toast";
import { useUploads } from "@/lib/client/uploads";
import { createActivity } from "@/lib/client/activities";
import { applyCommand, emptyBoard, quizCommand, type BoardState } from "@/lib/client/teach/board";
import { captureBoard, downloadJpgs, downloadPdf, safeName, type BoardShot } from "@/lib/client/teach/exportNotes";
import { LessonPlayer } from "@/lib/client/teach/player";
import { configureKokoro, Narrator, onKokoroState, type VoiceEngine } from "@/lib/client/voice/tts";
import { canWebSpeech, Listener, type ListenEngine, type ListenState } from "@/lib/client/voice/listen";
import { kokoroRuntime, speechLang, voiceTier, whisperRuntime, type VoiceTier } from "@/lib/client/voice/hardware";
import { ACCEPT_ATTR } from "@/lib/shared/composer";
import type { VoicePersona } from "@/lib/shared/settings";
import {
  classifyIntent,
  commandLabel,
  type BoardCommand,
  type Cursor,
  type KeypointStatus,
  type MicMode,
  type SessionSettings,
  DEFAULT_SESSION_SETTINGS,
  lessonEnded,
  type Segment,
  type SessionStatus,
  type TurnAction,
  type TurnLine,
  type TutorSession as Session,
} from "@/lib/shared/teach";
import { Lumi } from "@/components/Brand";
import PdfStage from "./PdfStage";
import SessionSettingsModal from "./SessionSettings";
import { DownloadMenu, ReportButton, ShareMenu, type NotesFormat, type NotesRange } from "./SessionMenus";
import KeypointTracker from "./KeypointTracker";
import WhiteboardStage from "./WhiteboardStage";
import WhiteboardTour from "./WhiteboardTour";
import { I } from "./icons";

type LogEntry = { key: string; kind: "say" | "user" | "cmd" | "check" | "note"; text: string; icon?: string };
type Check = {
  seq: number;
  question: string;
  options: string[];
  chosen: number | null;
  correct: boolean | null;
  answerIndex: number | null;
};
type Status = "loading" | "gate" | "teaching" | "waiting" | "error";

const SAMPLE = "Think of the gulf of evaluation as the question you ask right after clicking: did that work?";
const MAX_AUTO_TURNS = 8;

const ttsEngine = (p?: string, m?: string): VoiceEngine =>
  p === "browser" ? (m === "speechSynthesis" ? "speechSynthesis" : "kokoro") : p ? "provider" : "kokoro";
const sttEngine = (p?: string, m?: string): ListenEngine =>
  p === "browser" || p === "local"
    ? m === "webspeech"
      ? "webspeech"
      : "whisper"
    : p
      ? "provider"
      : "whisper";

/** Rebuilds board, conversation log and last turn from stored events (resume after reload). */
function replay(s: Session) {
  let board = emptyBoard(s.cursor.page ?? 1);
  const log: LogEntry[] = [];
  let lastSays: { seq: number; seg: Segment }[] = [];
  let lastTurn = -1;
  for (const e of s.events) {
    if (e.skipped) continue;
    const p = e.payload as Segment & { text?: string };
    if (e.type === "say" && p.type === "say") {
      log.push({ key: `s${e.seq}`, kind: "say", text: p.text });
      if (e.turn !== lastTurn) {
        lastSays = [];
        lastTurn = e.turn;
      }
      lastSays.push({ seq: e.seq, seg: p });
    } else if (e.type === "user") log.push({ key: `u${e.seq}`, kind: "user", text: String(p.text ?? "") });
    else if (e.type === "cmd" && p.type === "cmd") {
      const { type: _t, ...cmd } = p;
      void _t;
      board = applyCommand(board, e.seq, cmd as BoardCommand);
      const l = commandLabel(cmd as BoardCommand);
      if (l) log.push({ key: `c${e.seq}`, kind: "cmd", text: l.text, icon: l.icon });
    } else if (e.type === "quick_check" && p.type === "quick_check") {
      log.push({ key: `q${e.seq}`, kind: "check", text: p.question, icon: "❓" });
      // Whiteboard quick checks are written on the board too (spec 09).
      if (s.kind === "whiteboard") board = applyCommand(board, e.seq, quizCommand(p.question, p.options));
    }
  }
  if (s.cursor.page) board = { ...board, page: s.cursor.page };
  const last = s.events[s.events.length - 1]?.seq ?? 0;
  return { board, log, lastSays, last };
}

/**
 * A live lesson (spec 07 teaching engine): the tutor talks, draws and checks understanding in
 * sync, and can be interrupted by voice or typing at any time. Shared by PDF and whiteboard
 * sessions; specs 08/09 refine each stage.
 */
export default function TutorSession({ id }: { id: string }) {
  const router = useRouter();
  const me = useMe();
  const { loaded: modelsLoaded, slots } = useModels();
  const uploads = useUploads();

  const [session, setSession] = useState<Session | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [board, setBoard] = useState<BoardState>(emptyBoard());
  const [animateFrom, setAnimateFrom] = useState(0);
  const [viewBoard, setViewBoard] = useState<number | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [caption, setCaption] = useState<{ sentence: string; word: number } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  // Spec 15 hardware ladder for the on-device voice models.
  const [tier, setTier] = useState<VoiceTier | null>(null);
  useEffect(() => {
    void voiceTier().then(setTier);
  }, []);
  const [cursor, setCursor] = useState<Cursor>({ keypoint: 0, page: null });
  const [keypoints, setKeypoints] = useState<Record<string, KeypointStatus>>({});
  const [text, setText] = useState("");
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [micMode, setMicMode] = useState<MicMode>("ptt");
  const [listen, setListen] = useState<ListenState>("off");
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(true);
  const [userZoom, setUserZoom] = useState(1);
  const [prefs, setPrefs] = useState<SessionSettings>(DEFAULT_SESSION_SETTINGS);
  const [speedOverride, setSpeed] = useState<number | null>(null);
  const pageTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  // ---- Spec 09 whiteboard ----
  const [sessionStatus, setSessionStatus] = useState<SessionStatus>("planned");
  const [replayToken, setReplayToken] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const tourChecked = useRef(false);
  const captureEl = useRef<HTMLDivElement | null>(null);
  const setCaptureEl = useCallback((el: HTMLDivElement | null) => {
    captureEl.current = el;
  }, []);

  const narrator = useRef<Narrator | null>(null);
  const player = useRef<LessonPlayer | null>(null);
  const listener = useRef<Listener | null>(null);
  const turnAbort = useRef<AbortController | null>(null);
  const autoTurns = useRef(0);
  const held = useRef(false);
  const heldBusy = useRef(false);
  const lastSays = useRef<{ seq: number; seg: Segment }[]>([]);
  const lastTurnSeen = useRef(-1);
  const checkRef = useRef<Check | null>(null);
  const spokenRecently = useRef<string[]>([]);
  const runTurnRef = useRef<(b: TurnAction) => Promise<void>>(async () => {});
  const pendingAttach = useRef(new Set<string>());
  const logEnd = useRef<HTMLDivElement>(null);
  const kind = session?.kind ?? "whiteboard";

  useEffect(() => {
    checkRef.current = check;
  }, [check]);
  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "end" });
  }, [log, thinking]);

  // ---------- Load ----------
  useEffect(() => {
    let alive = true;
    void api<{ session: Session }>(`/api/sessions/${id}`).then((r) => {
      if (!alive) return;
      if (!r.ok) {
        setLoadError(r.error);
        return;
      }
      const s = r.data.session;
      const rebuilt = replay(s);
      setSession(s);
      setBoard(rebuilt.board);
      setAnimateFrom(rebuilt.last);
      setLog(rebuilt.log);
      lastSays.current = rebuilt.lastSays;
      setCursor(s.cursor);
      setKeypoints(s.keypoints);
      setMicMode(s.settings.micMode);
      setMuted(s.settings.muted);
      setVolume(s.settings.volume);
      setPrefs(s.settings);
      setSessionStatus(s.status);
      setReplayToken(s.replayToken);
      if (s.pendingCheck) {
        const last = [...s.events].reverse().find((e) => e.type === "quick_check");
        setCheck({ seq: last?.seq ?? 0, ...s.pendingCheck, chosen: null, correct: null, answerIndex: null });
      }
    });
    return () => {
      alive = false;
    };
  }, [id]);

  // ---------- Voice engines ----------
  const voiceReady = Boolean(session && me && modelsLoaded && tier);
  useEffect(() => {
    if (!voiceReady || !me || !session || !tier) return;
    let engine = ttsEngine(slots.tts?.provider, slots.tts?.model);
    // Until the learner picks an engine in Settings › Voice, the device decides (spec 15).
    if (!me.modelSlots.tts && engine === "kokoro") {
      const rt = kokoroRuntime(tier);
      if (rt) configureKokoro(rt);
      else engine = "speechSynthesis";
    }
    const n = new Narrator(engine);
    n.persona = me.voice.persona;
    n.speed = me.voice.speed;
    n.activityId = session.id;
    n.muted = session.settings.muted;
    n.volume = session.settings.volume;
    narrator.current = n;
    const p = new LessonPlayer(n, {
      onCommand: (seq, cmd) => {
        setBoard((b) => applyCommand(b, seq, cmd));
        if (cmd.cmd === "new_page") setViewBoard(null);
        const l = commandLabel(cmd);
        if (l) setLog((xs) => [...xs, { key: `c${seq}`, kind: "cmd", text: l.text, icon: l.icon }]);
      },
      onSay: (seq, t) => {
        spokenRecently.current = [...spokenRecently.current.slice(-3), t];
        setLog((xs) =>
          xs.some((x) => x.key === `s${seq}`) ? xs : [...xs, { key: `s${seq}`, kind: "say", text: t }],
        );
      },
      onCaption: (sentence, word) => setCaption(sentence ? { sentence, word } : null),
      onCheck: (seq, question, options) => {
        setCheck({ seq, question, options, chosen: null, correct: null, answerIndex: null });
        setLog((xs) => [...xs, { key: `q${seq}`, kind: "check", text: question, icon: "❓" }]);
        if (session.kind === "whiteboard") setBoard((b) => applyCommand(b, seq, quizCommand(question, options)));
      },
      onTurnEnd: (next) => {
        if (next === "await_user") setStatus("waiting");
      },
      onSpeaking: setSpeaking,
      onBlocked: () => setBlocked(true),
    });
    player.current = p;
    const off = onKokoroState((k) => {
      if (n.engine !== "kokoro") return setVoiceNote(null);
      if (k.status === "loading")
        setVoiceNote(
          `Downloading your on-device voice (${Math.round(k.progress)}%). Using the browser voice meanwhile.`,
        );
      else if (k.status === "failed")
        setVoiceNote("The on-device voice couldn't load here, so the browser voice is speaking.");
      else setVoiceNote(null);
    });
    return () => {
      off();
      p.interrupt();
      player.current = null;
    };
    // Engines are created once per session; voice prefs are applied live below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceReady]);

  // ---------- Turns ----------
  const handleLine = useCallback((line: TurnLine, state: { next: string | null; turn: number }) => {
    switch (line.kind) {
      case "turn":
        state.turn = line.turn;
        break;
      case "seg":
        if (line.seg.type === "say") {
          if (line.turn !== lastTurnSeen.current) {
            lastTurnSeen.current = line.turn;
            lastSays.current = [];
          }
          lastSays.current.push({ seq: line.seq, seg: line.seg });
        }
        if (line.seg.type === "end_turn") state.next = line.seg.next;
        setStatus("teaching");
        player.current?.push(line.seq, line.seg);
        break;
      case "cursor":
        setCursor(line.cursor);
        setKeypoints(line.keypoints);
        if (line.cursor.page) setBoard((b) => ({ ...b, page: line.cursor.page! }));
        break;
      case "check":
        setCheck((c) => (c ? { ...c, correct: line.correct, answerIndex: line.answerIndex } : c));
        break;
      case "error":
        setError(line.error);
        setStatus("error");
        break;
    }
  }, []);

  const runTurn = useCallback(
    async (body: TurnAction) => {
      turnAbort.current?.abort();
      const ac = new AbortController();
      turnAbort.current = ac;
      setThinking(true);
      setError(null);
      if (status === "error" || status === "waiting") setStatus("teaching");
      const state = { next: null as string | null, turn: 0 };
      try {
        const res = await fetch(`/api/sessions/${id}/turn`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ac.signal,
        });
        if (!res.ok || !res.body) {
          const j = (await res.json().catch(() => ({}))) as { error?: string };
          setError(j.error ?? "The tutor couldn't continue. Try again.");
          setStatus("error");
          return;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += value;
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const raw = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!raw) continue;
            try {
              handleLine(JSON.parse(raw) as TurnLine, state);
            } catch {
              /* ignore a malformed line */
            }
          }
        }
      } catch {
        if (!ac.signal.aborted) {
          setError("Lost the connection to your tutor. Try again.");
          setStatus("error");
        }
        return;
      } finally {
        if (turnAbort.current === ac) {
          turnAbort.current = null;
          setThinking(false);
        }
      }
      // Prefetch the next turn while this one is still playing (keeps the lesson flowing).
      if (!ac.signal.aborted && (state.next === "continue" || state.next === "next_page")) {
        if (autoTurns.current < MAX_AUTO_TURNS) {
          autoTurns.current++;
          void runTurnRef.current({ action: "continue" });
        }
      }
    },
    [id, handleLine, status],
  );
  useEffect(() => {
    runTurnRef.current = runTurn;
  }, [runTurn]);

  // Start (or resume) once everything is loaded.
  const started = useRef(false);
  const start = useCallback(() => {
    if (started.current || !session) return;
    started.current = true;
    setStatus("teaching");
    if (!session.events.length) toast("New session started. Your tutor will begin in a moment.", "info");
    if (session.pendingCheck) {
      setStatus("waiting");
      return;
    }
    void runTurnRef.current({ action: "start" });
  }, [session]);

  useEffect(() => {
    if (!session || !player.current || started.current || tourOpen) return;
    // First whiteboard ever: the tour runs first and its last button starts the lesson (spec 09).
    if (session.kind === "whiteboard" && me && !me.whiteboardTourCompleted && !tourChecked.current) {
      tourChecked.current = true;
      setPanelOpen(true);
      setTourOpen(true);
      return;
    }
    const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
    // Audio needs a user gesture: arriving from a click is fine, a fresh reload asks for a tap.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (ua && !ua.hasBeenActive) setStatus("gate");
    else start();
  }, [session, voiceReady, start, tourOpen, me]);

  // ---------- Interruptions & input ----------
  const hold = useCallback(() => {
    if (held.current) return;
    held.current = true;
    heldBusy.current = Boolean(player.current?.busy || turnAbort.current);
    player.current?.hold();
  }, []);

  const release = useCallback(() => {
    if (!held.current) return;
    held.current = false;
    if (!paused) player.current?.resume();
  }, [paused]);

  const send = useCallback(
    (body: TurnAction) => {
      autoTurns.current = 0;
      setStatus("teaching");
      // Talking to the tutor after ending the lesson picks it back up (the server marks it active).
      setSessionStatus((st) => (st === "ended" ? "active" : st));
      void runTurn(body);
    },
    [runTurn],
  );

  const answer = useCallback(
    (optionIndex: number | null, said?: string) => {
      const c = checkRef.current;
      if (!c || c.chosen !== null) return;
      setCheck({ ...c, chosen: optionIndex ?? -1 });
      if (said || optionIndex !== null)
        setLog((xs) => [
          ...xs,
          { key: `a${Date.now()}`, kind: "user", text: said ?? c.options[optionIndex!] },
        ]);
      player.current?.interrupt();
      held.current = false;
      send({ action: "answer", optionIndex, text: said });
    },
    [send],
  );

  const handleUtterance = useCallback(
    (raw: string, fromVoice: boolean) => {
      const t = raw.trim();
      const p = player.current;
      const n = narrator.current;
      if (!t || !p || !n) return release();
      // The microphone heard the tutor itself: ignore.
      if (fromVoice && isEcho(t, spokenRecently.current)) return release();
      const intent = classifyIntent(t);
      switch (intent) {
        case "slower":
        case "faster": {
          n.speed = Math.min(
            3,
            Math.max(0.5, Math.round((n.speed + (intent === "faster" ? 0.25 : -0.25)) * 100) / 100),
          );
          void updateMe({ voice: { speed: Math.min(3, n.speed) } });
          toast(`Speaking at ${n.speed}×`, "info", 1500);
          return release();
        }
        case "pause":
          p.pause();
          held.current = false;
          setPaused(true);
          return;
        case "resume":
          held.current = false;
          p.resume();
          setPaused(false);
          return;
        case "repeat": {
          p.interrupt();
          held.current = false;
          for (const s of lastSays.current) p.push(s.seq, s.seg);
          return;
        }
        case "stop":
          setLeaveOpen(true);
          return;
        case "next":
        case "back":
        case "skip":
          p.interrupt();
          held.current = false;
          setLog((xs) => [...xs, { key: `u${Date.now()}`, kind: "user", text: t }]);
          setCheck(null);
          return send({ action: intent });
      }
      if (checkRef.current && checkRef.current.chosen === null) return answer(null, t);
      const lastSeen = p.interrupt();
      const wasBusy = heldBusy.current;
      held.current = false;
      setLog((xs) => [...xs, { key: `u${Date.now()}`, kind: "user", text: t }]);
      send({ action: "user", text: t, interruptedSeq: wasBusy ? lastSeen : null });
    },
    [release, send, answer],
  );

  // Microphone
  const sttKey = `${slots.stt?.provider}|${slots.stt?.model}`;
  const language = me?.language ?? "en";
  const autoStt = me ? !me.modelSlots.stt : false;
  useEffect(() => {
    if (!session || !tier) return;
    let engine = sttEngine(slots.stt?.provider, slots.stt?.model);
    // Spec 15: other languages use the multilingual Whisper models; the device picks the size.
    let model = slots.stt?.model?.startsWith("whisper") ? slots.stt.model : language === "en" ? "whisper-base.en" : "whisper-base";
    let device: "webgpu" | "wasm" = "wasm";
    if (autoStt && engine === "whisper") {
      const wr = whisperRuntime(tier, language);
      if (wr) ({ model, device } = wr);
      else if (canWebSpeech()) engine = "webspeech";
      else model = language === "en" ? "whisper-tiny.en" : "whisper-tiny";
    } else if (language !== "en") model = model.replace(/\.en$/, "");
    const l = new Listener({
      engine,
      model,
      device,
      lang: speechLang(language),
      activityId: session.id,
      onSpeechStart: () => hold(),
      onText: (t) => handleUtterance(t, true),
      onState: setListen,
      onError: (m) => toast(m, "error"),
    });
    listener.current = l;
    return () => {
      l.destroy();
      listener.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, sttKey, tier, language, autoStt]);

  // Keep handlers fresh inside the listener without recreating it.
  useEffect(() => {
    listener.current?.setCallbacks({ onText: (t) => handleUtterance(t, true), onSpeechStart: () => hold() });
  }, [handleUtterance, hold]);

  const setMic = async (mode: MicMode) => {
    setMicMode(mode);
    void api(`/api/sessions/${id}`, { method: "PATCH", body: { settings: { micMode: mode } } });
    listener.current?.off();
    if (mode === "vad") await listener.current?.enableVad();
  };

  const pressStart = useRef(0);
  const micDown = () => {
    if (micMode === "vad") {
      if (listen === "off") void listener.current?.enableVad();
      else listener.current?.off();
      return;
    }
    if (listen === "hearing") {
      listener.current?.releaseTalk();
      return;
    }
    pressStart.current = performance.now();
    void listener.current?.pressTalk();
  };
  const micUp = () => {
    // Held down = push-to-talk; a quick click keeps listening until the next click.
    if (
      micMode === "ptt" &&
      performance.now() - pressStart.current > 350 &&
      listener.current?.state === "hearing"
    )
      listener.current.releaseTalk();
  };

  // Attachments: send once processed.
  useEffect(() => {
    const ready = uploads.items.filter((it) => it.file && !pendingAttach.current.has(it.file.id));
    if (!ready.length) return;
    // Upload status comes from polling (an external system); react to it after this render.
    queueMicrotask(() => {
      for (const it of ready) {
        const f = it.file;
        if (!f || pendingAttach.current.has(f.id)) continue;
        if (f.status === "ready") {
          pendingAttach.current.add(f.id);
          setLog((xs) => [...xs, { key: `f${f.id}`, kind: "user", text: `📎 ${f.name}` }]);
          player.current?.interrupt();
          send({ action: "user", text: `I attached ${f.name}.`, fileIds: [f.id] });
          uploads.remove(it.key);
        } else if (f.status === "failed") {
          pendingAttach.current.add(f.id);
          toast(f.error ?? `${f.name} couldn't be processed.`, "error");
        }
      }
    });
  }, [uploads, send]);

  // ---------- Controls ----------
  const togglePause = () => {
    const p = player.current;
    if (!p) return;
    if (paused) {
      p.resume();
      setPaused(false);
      void api(`/api/sessions/${id}`, { method: "PATCH", body: { status: "active" } });
    } else {
      p.pause();
      setPaused(true);
    }
  };

  const toggleMute = () => {
    const n = narrator.current;
    if (!n) return;
    n.muted = !muted;
    player.current?.setVolume(n.muted ? 0 : n.volume);
    setMuted(!muted);
    void api(`/api/sessions/${id}`, { method: "PATCH", body: { settings: { muted: !muted } } });
  };

  const leave = async () => {
    player.current?.interrupt();
    turnAbort.current?.abort();
    listener.current?.off();
    if (sessionStatus !== "ended")
      await api(`/api/sessions/${id}`, { method: "PATCH", body: { status: "paused" } });
    router.push(
      session?.courseId
        ? `/courses/${session.courseId}`
        : session?.conversationId
          ? `/c/${session.conversationId}`
          : "/home",
    );
  };

  const setPersona = (p: VoicePersona) => {
    if (narrator.current) narrator.current.persona = p;
    void updateMe({ voice: { persona: p } });
  };

  const preview = async (p: VoicePersona) => {
    const n = narrator.current;
    if (!n || speaking) return;
    const was = n.persona;
    n.persona = p;
    setPreviewing(true);
    try {
      const clip = await n.prepare(SAMPLE);
      await n.play(clip).done;
    } catch {
      /* ignore */
    } finally {
      n.persona = was;
      setPreviewing(false);
    }
  };

  const goto = (i: number) => {
    setOutlineOpen(false);
    player.current?.interrupt();
    setCheck(null);
    send({ action: "goto", keypoint: i });
  };

  /**
   * Manual page turns (spec 08): the page changes right away; once the learner settles on it the
   * tutor is told, and either teaches it (next page) or asks whether to explain a jumped-to page.
   */
  const turnPage = (target: number) => {
    const max = session?.file?.pageCount ?? 1;
    const p = Math.min(Math.max(1, Math.round(target)), max);
    if (p === board.page) return;
    player.current?.interrupt();
    held.current = false;
    setCheck(null);
    setBoard((b) => ({ ...b, page: p, zoom: "fit" }));
    if (pageTimer.current) clearTimeout(pageTimer.current);
    pageTimer.current = setTimeout(() => send({ action: "page", page: p }), 800);
  };

  const updatePrefs = (patch: Partial<SessionSettings>) => {
    setPrefs((cur) => ({ ...cur, ...patch }));
    if (patch.volume !== undefined) {
      setVolume(patch.volume);
      if (narrator.current) narrator.current.volume = patch.volume;
      player.current?.setVolume(muted ? 0 : patch.volume);
    }
    void api(`/api/sessions/${id}`, { method: "PATCH", body: { settings: patch } });
  };

  const changeSpeed = (v: number) => {
    setSpeed(v);
    if (narrator.current) narrator.current.speed = v;
  };

  const submitText = () => {
    const t = text.trim();
    if (!t) return;
    setText("");
    handleUtterance(t, false);
  };

  // ---------- Spec 09: tour, export, end of lesson ----------
  const finishTour = () => {
    setTourOpen(false);
    if (me && !me.whiteboardTourCompleted) void updateMe({ whiteboardTourCompleted: true });
    if (!started.current) start();
    else release();
  };
  const replayTour = () => {
    hold();
    setPanelOpen(true);
    setTourOpen(true);
  };

  /** Waits until a board page has rendered: diagrams drawn, slide images loaded. */
  const settle = async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    await frame();
    await frame();
    for (let i = 0; i < 40; i++) {
      const el = captureEl.current;
      const busy =
        !el ||
        el.querySelector(".ln-skel") ||
        [...el.querySelectorAll("img")].some((img) => !img.complete);
      if (!busy) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    await document.fonts?.ready;
  };

  const exportNotes = async (range: NotesRange, format: NotesFormat) => {
    const count = board.boards.length;
    const pages = range === "page" ? [viewBoard ?? board.board] : board.boards.map((_, i) => i);
    const before = { view: viewBoard, zoom: userZoom };
    setExporting(true);
    setUserZoom(1);
    toast(pages.length > 1 ? `Exporting ${pages.length} pages…` : "Exporting this page…", "info", 2000);
    try {
      const shots: BoardShot[] = [];
      for (const i of pages) {
        setViewBoard(i === count - 1 ? null : i);
        await settle();
        if (!captureEl.current) throw new Error("no board");
        shots.push(await captureBoard(captureEl.current));
      }
      const base = safeName(session?.title ?? "Whiteboard");
      if (format === "pdf") await downloadPdf(shots, base);
      else await downloadJpgs(shots, pages.map((p) => p + 1), base);
    } catch {
      toast("Couldn't export the notes. Try again, or try one page at a time.", "error");
    } finally {
      setViewBoard(before.view);
      setUserZoom(before.zoom);
      setAnimateFrom(board.latest);
      setExporting(false);
    }
  };

  const endLesson = async () => {
    setLeaveOpen(false);
    player.current?.interrupt();
    turnAbort.current?.abort();
    listener.current?.off();
    setCheck(null);
    setStatus("waiting");
    setSessionStatus("ended");
    await api(`/api/sessions/${id}`, { method: "PATCH", body: { status: "ended" } });
    toast("Lesson ended. You can now share a replay of it.", "info");
  };

  const [offerBusy, setOfferBusy] = useState(false);
  const studyFrom = async (tool: "flashcards" | "quiz") => {
    if (!session || offerBusy) return;
    setOfferBusy(true);
    const topics = session.plan.keypoints.map((k) => k.title).join("; ");
    const r = await createActivity({
      prompt:
        tool === "flashcards"
          ? `Make flashcards from my whiteboard lesson "${session.title}". It covered: ${topics}.`
          : `Give me a 5-question quiz on my whiteboard lesson "${session.title}". It covered: ${topics}.`,
      tool,
      fileIds: [],
    });
    setOfferBusy(false);
    if (!r.ok) return toast(r.error, "error");
    player.current?.interrupt();
    router.push(`/c/${r.data.activity.id}`);
  };

  // ---------- Render ----------
  const plan = session?.plan;
  const shownBoard = viewBoard ?? board.board;
  const current = plan?.keypoints[cursor.keypoint];
  const captionWords = useMemo(() => caption?.sentence.split(/\s+/) ?? [], [caption?.sentence]);
  const doneCount = Object.values(keypoints).filter((s) => s === "done").length;
  const ended = Boolean(plan && lessonEnded(sessionStatus, plan, keypoints));
  /** Flip whiteboard pages; earlier pages don't re-animate their writing. */
  const showBoard = (i: number) => {
    const last = board.boards.length - 1;
    const target = Math.min(Math.max(0, i), last);
    setAnimateFrom(board.latest);
    setViewBoard(target === last ? null : target);
  };

  if (loadError)
    return (
      <div className="tb-center">
        <h1 className="h-sec">Session not found</h1>
        <p className="ln-muted">{loadError}</p>
        <Link className="ln-btn ln-btn--primary" href="/home">
          Back to Lantern
        </Link>
      </div>
    );
  if (!session || !plan)
    return (
      <div className="tb-center" aria-busy="true">
        <span className="ln-spin" aria-hidden="true" />
        <p className="ln-muted">Preparing your lesson…</p>
      </div>
    );

  const micOff = listen === "off";
  return (
    <div className="ln-root tb-root">
      <div className={`sess tb-sess${panelOpen ? "" : " tb-sess--nopanel"}`}>
        <section
          className={`stage tb-stage${prefs.dots ? " ln-dots" : ""}`}
          aria-label={kind === "pdf" ? "Slide walkthrough" : "Whiteboard"}
        >
          <header className="tb-top">
            <div className="tb-top__left">
              <button
                type="button"
                className="ln-iconbtn"
                aria-label="Leave session"
                data-tour="close"
                onClick={() => setLeaveOpen(true)}
              >
                {I.close}
              </button>
              <span className="ln-titlepill tb-title" data-tour="title">
                {speaking ? (
                  <span className="ln-audiobars" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : null}
                <span className="tb-title__text">{session.title}</span>
              </span>
            </div>
            <div className="tb-top__right">
              <ThemeToggle variant="toolbar" />
              {kind === "whiteboard" && (
                <>
                  <div className="ln-toolbar" data-tour="zoom">
                    <button
                      type="button"
                      aria-label="Zoom out"
                      onClick={() => setUserZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}
                    >
                      {I.minus}
                    </button>
                    <button
                      type="button"
                      className="tb-zoom tb-zoom--btn"
                      aria-label="Reset zoom to 100%"
                      onClick={() => setUserZoom(1)}
                    >
                      {Math.round(userZoom * 100)}%
                    </button>
                    <button
                      type="button"
                      aria-label="Zoom in"
                      onClick={() => setUserZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
                    >
                      {I.plus}
                    </button>
                  </div>
                  <div className="ln-toolbar" data-tour="pages">
                    <button
                      type="button"
                      aria-label="Previous board page"
                      disabled={shownBoard === 0}
                      onClick={() => showBoard(shownBoard - 1)}
                    >
                      ‹
                    </button>
                    <span className="tb-pages" aria-live="polite">
                      {shownBoard + 1}/{board.boards.length}
                    </span>
                    <button
                      type="button"
                      aria-label="Next board page"
                      disabled={shownBoard >= board.boards.length - 1}
                      onClick={() => showBoard(shownBoard + 1)}
                    >
                      ›
                    </button>
                  </div>
                </>
              )}
              <div className="ln-toolbar">
                {kind === "pdf" && (
                  <>
                    <button
                      type="button"
                      aria-label="Zoom out"
                      onClick={() => setUserZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))}
                    >
                      {I.minus}
                    </button>
                    <span className="tb-zoom">{Math.round(userZoom * 100)}%</span>
                    <button
                      type="button"
                      aria-label="Zoom in"
                      onClick={() => setUserZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))}
                    >
                      {I.plus}
                    </button>
                    <button
                      type="button"
                      aria-label="Fit page"
                      onClick={() => {
                        setUserZoom(1);
                        setBoard((b) => ({ ...b, zoom: "fit" }));
                      }}
                    >
                      {I.recenter}
                    </button>
                    <span className="sep" />
                  </>
                )}
                {kind === "pdf" ? (
                  <DownloadMenu sessionId={session.id} fileId={session.file?.id ?? null} />
                ) : (
                  <ShareMenu
                    sessionId={session.id}
                    ended={ended}
                    token={replayToken}
                    onToken={setReplayToken}
                    onExportNotes={exportNotes}
                  />
                )}
                <button
                  type="button"
                  aria-label="Session settings"
                  aria-haspopup="dialog"
                  data-tour="settings"
                  onClick={() => setSettingsOpen(true)}
                >
                  {I.gear}
                </button>
                <ReportButton sessionId={session.id} page={kind === "pdf" ? board.page : null} />
                {kind === "whiteboard" && (
                  <button
                    type="button"
                    aria-label={panelOpen ? "Hide chat history" : "Show chat history"}
                    aria-pressed={panelOpen}
                    data-tour="panel"
                    onClick={() => setPanelOpen((o) => !o)}
                  >
                    <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <path d="M15 4v16" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          </header>

          <div className="tb-board">
            {kind === "pdf" && session.file ? (
              session.file.status !== "ready" ? (
                <div className="tb-center ln-muted">
                  {session.file.name} is still being processed. The walkthrough starts when it&apos;s ready.
                </div>
              ) : (
                <PdfStage
                  fileId={session.file.id}
                  page={board.page}
                  pageCount={session.file.pageCount}
                  marks={board.marks[board.page] ?? []}
                  zoom={board.zoom}
                  userZoom={userZoom}
                  handwriting={prefs.annotationFont === "hand"}
                  animateFrom={animateFrom}
                />
              )
            ) : (
              <>
                <WhiteboardStage
                  items={board.boards[shownBoard]?.items ?? []}
                  links={board.boards[shownBoard]?.links ?? []}
                  animateFrom={exporting ? Number.MAX_SAFE_INTEGER : animateFrom}
                  zoom={userZoom}
                  font={prefs.annotationFont}
                  captureRef={setCaptureEl}
                />
                <KeypointTracker
                  keypoints={plan.keypoints}
                  status={keypoints}
                  current={cursor.keypoint}
                  onJump={goto}
                />
              </>
            )}
            {status === "teaching" && !log.length && !speaking && (
              <div className="tb-starting" role="status">
                <Lumi width={56} float />
                <p>New session started. Your tutor will begin in a moment.</p>
              </div>
            )}
            {outlineOpen && (
              <div className="ln-menu tb-outline" role="dialog" aria-label="Lesson outline">
                <div className="tb-outline__head">
                  <b>{plan.title}</b>
                  <span className="ln-muted tb-small">
                    {doneCount} of {plan.keypoints.length} done
                  </span>
                </div>
                <ol>
                  {plan.keypoints.map((k, i) => (
                    <li key={k.id}>
                      <button
                        type="button"
                        className={`tb-kp tb-kp--${keypoints[k.id] ?? "pending"}`}
                        onClick={() => goto(i)}
                        aria-current={i === cursor.keypoint ? "step" : undefined}
                      >
                        <span className="tb-kp__dot" aria-hidden="true">
                          {keypoints[k.id] === "done" ? "✓" : i + 1}
                        </span>
                        <span>
                          {k.title}
                          {k.goal && <span className="ln-muted tb-small tb-kp__goal">{k.goal}</span>}
                          {kind === "pdf" && pagesLabel(k.sources) && (
                            <span className="ln-muted tb-small tb-kp__goal">{pagesLabel(k.sources)}</span>
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          <div className="tb-bottom">
            {voiceNote && <p className="tb-voicenote ln-muted">{voiceNote}</p>}
            {prefs.captions && (
              <p className="ln-captions tb-captions" aria-live="off">
                {caption
                  ? captionWords.map((w, i) => (
                      <span key={i} className={i <= caption.word ? "tb-cap--said" : "tb-cap--next"}>
                        {w}{" "}
                      </span>
                    ))
                  : status === "waiting" && !check
                    ? "Your turn: ask a question, or say “next”."
                    : thinking && !speaking
                      ? "…"
                      : " "}
              </p>
            )}
            {kind === "whiteboard" && ended && !check && !thinking && !speaking && (
              <div className="ln-quick tb-quick tb-endcard" role="status">
                <b className="tb-quick__q">Lesson complete. What next?</b>
                <div className="tb-quick__opts">
                  <button
                    type="button"
                    className="ln-chip tb-chip"
                    disabled={offerBusy}
                    onClick={() => void studyFrom("flashcards")}
                  >
                    Make flashcards from this lesson
                  </button>
                  <button
                    type="button"
                    className="ln-chip tb-chip"
                    disabled={offerBusy}
                    onClick={() => void studyFrom("quiz")}
                  >
                    Take a 5-question quiz
                  </button>
                  <button
                    type="button"
                    className="ln-chip tb-chip"
                    disabled={exporting}
                    onClick={() => void exportNotes("all", "pdf")}
                  >
                    Export notes
                  </button>
                </div>
              </div>
            )}
            {check && (
              <div className="ln-quick tb-quick">
                <b className="tb-quick__q">{check.question}</b>
                <div className="tb-quick__opts">
                  {check.options.map((o, i) => {
                    const state =
                      check.answerIndex === i
                        ? "right"
                        : check.chosen === i && check.correct === false
                          ? "wrong"
                          : check.chosen === i
                            ? "chosen"
                            : "";
                    return (
                      <button
                        key={i}
                        type="button"
                        className={`ln-chip tb-chip${state ? ` tb-chip--${state}` : ""}`}
                        disabled={check.chosen !== null}
                        onClick={() => answer(i)}
                      >
                        {o}
                      </button>
                    );
                  })}
                </div>
                {check.chosen === null ? (
                  <span className="ln-muted tb-small">Click an answer, type, or just say it</span>
                ) : (
                  <button
                    type="button"
                    className="ln-btn ln-btn--ghost ln-btn--sm"
                    onClick={() => setCheck(null)}
                  >
                    Dismiss
                  </button>
                )}
              </div>
            )}
            <div className="tb-controls">
              <div className="tb-controls__left">
                <button
                  type="button"
                  className="ln-iconbtn"
                  aria-label="Lesson outline"
                  data-tour="outline"
                  aria-expanded={outlineOpen}
                  onClick={() => setOutlineOpen((o) => !o)}
                >
                  {I.outline}
                </button>
                <button
                  type="button"
                  className="ln-iconbtn"
                  aria-label={muted ? "Unmute tutor" : "Mute tutor"}
                  data-tour="mute"
                  aria-pressed={muted}
                  onClick={toggleMute}
                >
                  {muted ? I.speakerOff : I.speaker}
                </button>
                {current && (
                  <span className="tb-kpnow ln-muted">
                    {cursor.keypoint + 1}/{plan.keypoints.length} · {current.title}
                  </span>
                )}
              </div>
              {kind === "pdf" && session.file && (
                <div className="ln-toolbar">
                  <button
                    type="button"
                    aria-label="Previous page"
                    disabled={board.page <= 1}
                    onClick={() => turnPage(board.page - 1)}
                  >
                    ‹
                  </button>
                  <PageInput page={board.page} total={session.file.pageCount} onGo={turnPage} />
                  <button
                    type="button"
                    aria-label="Next page"
                    disabled={board.page >= session.file.pageCount}
                    onClick={() => turnPage(board.page + 1)}
                  >
                    ›
                  </button>
                </div>
              )}
              {!panelOpen && (
                <button
                  type="button"
                  className="ln-btn ln-btn--secondary ln-btn--sm"
                  onClick={() => setPanelOpen(true)}
                >
                  Conversation
                </button>
              )}
            </div>
          </div>
        </section>

        {panelOpen && (
          <aside className="panel tb-panel" aria-label="Conversation">
            <div className="panel-head">
              <span>{kind === "whiteboard" ? "Chat history" : "Conversation"}</span>
              <button
                type="button"
                className="ln-btn ln-btn--ghost ln-btn--sm"
                aria-label="Close panel"
                onClick={() => setPanelOpen(false)}
              >
                {I.close}
              </button>
            </div>
            <div className="panel-body tb-log" aria-live="polite">
              {log.map((e) =>
                e.kind === "say" ? (
                  <p key={e.key} className="tb-log__say">
                    {e.text}
                  </p>
                ) : e.kind === "user" ? (
                  <div key={e.key} className="bubble-user">
                    {e.text}
                  </div>
                ) : e.kind === "check" ? (
                  <div key={e.key} className="tb-log__check">
                    <div className="log">❓ Quick check</div>
                    <p>{e.text}</p>
                  </div>
                ) : (
                  <div key={e.key} className="log">
                    <span aria-hidden="true">{e.icon}</span> {e.text}
                  </div>
                ),
              )}
              {thinking && !speaking && (
                <div className="log tb-log__thinking">
                  <span aria-hidden="true" className="tb-dots">
                    •••
                  </span>{" "}
                  Tutor is thinking
                </div>
              )}
              {status === "error" && error && (
                <div className="ln-banner ln-banner--warn tb-log__error">
                  <span>{error}</span>
                  <button
                    type="button"
                    className="ln-btn ln-btn--secondary ln-btn--sm"
                    onClick={() => send({ action: "continue" })}
                  >
                    Try again
                  </button>
                </div>
              )}
              <div ref={logEnd} />
            </div>
            {uploads.items.length > 0 && (
              <div className="tb-uploads ln-muted tb-small">
                {uploads.items.map((u) => (
                  <span key={u.key}>
                    📎 {u.name} ·{" "}
                    {u.status === "uploading"
                      ? `${Math.round(u.progress * 100)}%`
                      : (u.file?.stage ?? "Processing")}
                  </span>
                ))}
              </div>
            )}
            <form
              className="panel-foot"
              onSubmit={(e) => {
                e.preventDefault();
                submitText();
              }}
            >
              <label className="ln-iconbtn ln-iconbtn--sm tb-attach" aria-label="Attach a file">
                {I.plus}
                <input
                  type="file"
                  accept={ACCEPT_ATTR}
                  hidden
                  onChange={(e) => {
                    if (e.target.files?.length) uploads.add([...e.target.files]);
                    e.target.value = "";
                  }}
                />
              </label>
              <label style={{ flex: 1 }}>
                <span className="tb-sr">Ask a question</span>
                <input
                  className="ln-input"
                  placeholder={check && check.chosen === null ? "Type your answer…" : "Ask a question…"}
                  value={text}
                  style={{ height: 36 }}
                  onChange={(e) => {
                    setText(e.target.value);
                    if (e.target.value) hold();
                  }}
                  onBlur={() => {
                    if (!text.trim()) release();
                  }}
                />
              </label>
              <button
                type="button"
                className={`ln-iconbtn ln-iconbtn--sm tb-mic${micOff ? " tb-mic--off" : ""}${listen === "hearing" ? " tb-mic--hearing" : ""}`}
                aria-label={
                  micMode === "vad"
                    ? micOff
                      ? "Turn on always-listening"
                      : "Turn microphone off"
                    : listen === "hearing"
                      ? "Stop talking"
                      : "Hold to talk"
                }
                aria-pressed={!micOff}
                data-tour="mic"
                onPointerDown={micDown}
                onPointerUp={micUp}
                onKeyDown={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    micDown();
                  }
                }}
              >
                {listen === "transcribing" ? (
                  <span className="ln-spin" aria-hidden="true" />
                ) : micOff ? (
                  I.micOff
                ) : (
                  I.mic
                )}
              </button>
              <button
                type="button"
                className="ln-iconbtn ln-iconbtn--sm"
                aria-label={paused ? "Resume" : "Pause"}
                aria-pressed={paused}
                onClick={togglePause}
              >
                {paused ? I.play : I.pause}
              </button>
              <button
                type="button"
                className="ln-iconbtn ln-iconbtn--sm ln-iconbtn--stop"
                aria-label="Stop session"
                onClick={() => setLeaveOpen(true)}
              >
                {I.stop}
              </button>
            </form>
          </aside>
        )}
      </div>

      <SessionSettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        kind={kind}
        settings={{ ...prefs, micMode, volume }}
        persona={me?.voice.persona ?? "warm"}
        speed={speedOverride ?? me?.voice.speed ?? 1}
        speaking={speaking}
        previewing={previewing}
        onPersona={setPersona}
        onPreview={preview}
        onSpeed={changeSpeed}
        onSpeedCommit={(v) => void updateMe({ voice: { speed: v } })}
        onChange={updatePrefs}
        onMic={(m) => void setMic(m)}
        onReplayTour={kind === "whiteboard" ? replayTour : undefined}
      />

      <WhiteboardTour open={tourOpen} onFinish={finishTour} finishLabel={log.length ? "Back to the lesson" : "Start the lesson"} />

      {(status === "gate" || blocked) && !tourOpen && (
        <div className="ln-scrim tb-gate">
          <div className="ln-modal">
            <h3>{session.events.length ? "Pick up where you left off" : "Ready when you are"}</h3>
            <p>Your tutor speaks out loud. Turn your sound on.</p>
            <div className="ln-modal__actions">
              <button
                type="button"
                className="ln-btn ln-btn--primary"
                autoFocus
                onClick={() => {
                  if (blocked) {
                    setBlocked(false);
                    player.current?.unblock();
                  } else start();
                }}
              >
                {session.events.length ? "Continue the lesson" : "Start the lesson"}
              </button>
            </div>
          </div>
        </div>
      )}

      {leaveOpen && (
        <div
          className="ln-scrim tb-gate"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setLeaveOpen(false);
              release();
            }
          }}
        >
          <div className="ln-modal" role="dialog" aria-modal="true" aria-labelledby="tb-leave-title">
            <h3 id="tb-leave-title">Leave this session?</h3>
            <p>You can pick up right where you left off from the chat.</p>
            <div className="ln-modal__actions">
              {kind === "whiteboard" && sessionStatus !== "ended" && (
                <button type="button" className="ln-btn ln-btn--ghost" onClick={() => void endLesson()}>
                  End the lesson
                </button>
              )}
              <button
                type="button"
                className="ln-btn ln-btn--secondary"
                autoFocus
                onClick={() => {
                  setLeaveOpen(false);
                  release();
                }}
              >
                Keep learning
              </button>
              <button type="button" className="ln-btn ln-btn--primary" onClick={leave}>
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** True when a transcript is mostly words the tutor just said (the mic picked up the speaker). */
function isEcho(heard: string, recent: string[]) {
  const words = heard.toLowerCase().match(/[a-z0-9']+/g) ?? [];
  if (words.length < 3) return false;
  const said = new Set(
    recent
      .join(" ")
      .toLowerCase()
      .match(/[a-z0-9']+/g) ?? [],
  );
  const hits = words.filter((w) => said.has(w)).length;
  return hits / words.length > 0.8;
}

/** "p. 3–7, 9" for a keypoint's pages. */
function pagesLabel(sources: { pages: number[] }[]): string {
  const pages = [...new Set(sources.flatMap((x) => x.pages))].sort((a, b) => a - b);
  if (!pages.length) return "";
  const parts: string[] = [];
  let start = pages[0];
  let prev = pages[0];
  for (const p of [...pages.slice(1), Infinity]) {
    if (p === prev + 1) {
      prev = p;
      continue;
    }
    parts.push(start === prev ? String(start) : `${start}–${prev}`);
    start = prev = p;
  }
  return `${pages.length === 1 ? "p." : "pp."} ${parts.join(", ")}`;
}

/** "3 / 76" pager whose number can be typed to jump (spec 08 manual navigation). */
function PageInput({ page, total, onGo }: { page: number; total: number; onGo: (p: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <span className="tb-pages">
      <input
        className="tb-pageinput"
        inputMode="numeric"
        aria-label={`Page ${page} of ${total}. Type a page to jump.`}
        value={draft ?? String(page)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && draft) {
            onGo(Number(draft));
            setDraft(null);
            (e.target as HTMLInputElement).blur();
          }
          if (e.key === "Escape") setDraft(null);
        }}
      />{" "}
      / {total}
    </span>
  );
}
