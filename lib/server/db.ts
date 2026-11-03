import "server-only";
import { GridFSBucket, MongoClient, ServerApiVersion, type Db, type ObjectId, type Binary } from "mongodb";
import { env } from "./env";
import type { Language } from "@/lib/shared/languages";
import type { ProviderId } from "@/lib/shared/providers";
import type { Accessibility, ExplanationMode, ModelSlots, VoicePersona, VoicePrefs } from "@/lib/shared/settings";
import type { FileKind, ToolId } from "@/lib/shared/composer";
import type { MessagePart } from "@/lib/shared/chat";
import type {
  Cursor,
  Keypoint,
  KeypointStatus,
  SessionSettings,
  SessionStatus,
} from "@/lib/shared/teach";
import type { MaterialKind, PlanActivity, QuestionResult, ToolConfig } from "@/lib/shared/study";
import type { Cover, CourseStatus, CourseStyle, Goal, Level, SyllabusUnit } from "@/lib/shared/courses";
import type { DeadlineKind, FeedAction, ProactivePrefs, TaskKind, TaskStatus } from "@/lib/shared/feed";
import type { Persona } from "@/lib/shared/memory";
import type { Cue, SceneStatus, VideoLength, VideoStage } from "@/lib/shared/video";

// ---------- Document shapes ----------

export type OnboardingStep = "language" | "intro" | "connect";

/** Account + profile (spec 01 `profiles`). */
export interface UserDoc {
  _id: ObjectId;
  email: string; // lower-cased
  emailVerifiedAt: Date | null;
  passwordHash: string | null;
  googleId: string | null;
  fullName: string;
  avatarUrl: string | null;
  language: Language;
  onboardingStep: OnboardingStep;
  onboardingCompletedAt: Date | null;
  tourCompletedAt: Date | null;
  whiteboardTourCompletedAt: Date | null;
  verifyEmailSentAt: Date | null;
  createdAt: Date;
  // ---- Spec 02 preferences (optional: older accounts simply don't have them yet) ----
  /** Agent reply language; "same" follows `language`. */
  replyLanguage?: "same" | Language;
  chatMode?: ChatMode;
  /** Main model picked in the header model switcher. */
  mainModel?: { provider: ProviderId; model: string } | null;
  /** Dismissed right-rail cards: card id → token (e.g. a version or a date) it was dismissed at. */
  dismissedCards?: Record<string, string>;
  /** Last changelog version opened (drives the "New" badge). */
  changelogSeen?: string | null;
  // ---- Spec 03 settings ----
  /** Model per task slot (main, fast, vision, embeddings, tts, stt). */
  modelSlots?: ModelSlots;
  explanationMode?: ExplanationMode;
  accessibility?: Accessibility;
  voice?: VoicePrefs;
  /** Soft daily budget in USD; a warning toast only, never a block. */
  dailyBudgetUsd?: number | null;
  /** GridFS id of an uploaded avatar. */
  avatarFileId?: ObjectId | null;
  /** Account deletion requested: purge after this date unless cancelled (7-day grace). */
  deletionScheduledAt?: Date | null;
  // ---- Spec 12 ----
  /** Learning Feed & proactive agent settings (merged over DEFAULT_PROACTIVE). */
  proactive?: ProactivePrefs;
  /** IANA time zone reported by the browser; the feed is built at 05:00 local time. */
  timeZone?: string;
  // ---- Spec 13 ----
  /** "Pause memory": nothing new is remembered and recall_memory is off. */
  memoryPaused?: boolean;
  // ---- Spec 14 ----
  /** "Enable video generation" (only offered while the video worker is reachable). */
  videoEnabled?: boolean;
}

export type ChatMode = "fast" | "normal" | "deep";

/** A conversation message (spec 05). Parts are persisted while they stream. */
export interface MessageDoc {
  _id: ObjectId;
  activityId: ObjectId;
  userId: ObjectId;
  role: "user" | "assistant";
  parts: MessagePart[];
  status: "streaming" | "done" | "waiting" | "error" | "cancelled";
  model: { provider: string; model: string } | null;
  meta?: {
    tool?: string | null;
    mode?: string | null;
    explanationMode?: string | null;
    kbEnabled?: boolean;
    kbSubjectId?: string | null;
    /** Spec 10: the tool setup form's choices. */
    toolConfig?: ToolConfig | null;
  } | null;
  /** Message actions 👍 / 👎 (stored for prompt tuning). */
  feedback?: { rating: 1 | -1; reason: string | null; at: Date } | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Extracted text of a file, one entry per page (spec 06 replaces this with full parsing + index). */
export interface FileTextDoc {
  _id: ObjectId; // = file id
  userId: ObjectId;
  pages: string[];
  extractedAt: Date;
}

/** An uploaded file (spec 04 upload; parsing and indexing are spec 06). Bytes live in GridFS `files`. */
export interface FileDoc {
  _id: ObjectId;
  userId: ObjectId;
  name: string;
  kind: FileKind;
  mime: string;
  sizeBytes: number;
  gridId: ObjectId;
  /** uploaded → processing → ready / failed (spec 06 ingestion) */
  status: "uploaded" | "processing" | "ready" | "failed";
  createdAt: Date;
  // ---- Spec 06 ----
  subjectId?: ObjectId | null;
  pageCount?: number | null;
  /** Human progress text while processing, e.g. "Extracting text · 34/120 pages". */
  stage?: string | null;
  progress?: { done: number; total: number } | null;
  error?: string | null;
  /** Rendered PDF (PPTX/DOCX converted with LibreOffice), for thumbnails and the viewer. */
  pdfGridId?: ObjectId | null;
  hasThumbs?: boolean;
  summary?: FileSummaryDoc | null;
  /** Embedding model the chunks were made with ("local:Xenova/bge-small-en-v1.5", "mistral:mistral-embed"…). */
  embeddingModel?: string | null;
  indexedAt?: Date | null;
  /** Set by the ingestion worker; a stale heartbeat means the job died and is re-queued. */
  heartbeatAt?: Date | null;
  source?: { kind: "upload" } | { kind: "canvas"; courseId: string; fileId: string } | null;
  /** Spec 12: look for exam/assignment dates once processing finishes. */
  scanDeadlines?: boolean;
}

export interface FileSummaryDoc {
  doc: string;
  sections: { from: number; to: number; title: string; summary: string }[];
  outline: { title: string; page: number }[];
  keyTerms: string[];
}

/** One page (PDF page, slide, document section, or transcript time window). */
export interface FilePageDoc {
  _id: ObjectId;
  fileId: ObjectId;
  userId: ObjectId;
  page: number; // 1-based
  /** Shown in citations: "12", or "03:00–05:00" for transcripts. */
  label: string;
  text: string;
  /** Word boxes, normalised 0–1 from the top-left (spec 08 highlights exact phrases with these). */
  words: { t: string; x: number; y: number; w: number; h: number }[];
  width: number | null;
  height: number | null;
  thumbId: ObjectId | null;
  /** How the text was obtained. */
  via: "text" | "ocr" | "transcript" | "xml" | "docx";
}

/** A retrieval chunk (~800 tokens, never crossing a page). Vectors live in v<dims> fields. */
export interface ChunkDoc {
  _id: ObjectId;
  fileId: ObjectId;
  userId: ObjectId;
  subjectId: ObjectId | null;
  page: number;
  label: string;
  content: string;
  tokens: number;
  model: string;
  dims: number;
  [vector: `v${number}`]: number[] | unknown;
}

export interface SubjectDoc {
  _id: ObjectId;
  userId: ObjectId;
  name: string;
  createdAt: Date;
}

/** LMS / storage integrations (spec 06). Tokens are encrypted like API keys. */
export interface IntegrationDoc {
  _id: ObjectId;
  userId: ObjectId;
  kind: "canvas";
  baseUrl: string;
  ciphertext: Binary;
  iv: Binary;
  authTag: Binary;
  last4: string;
  accountName: string | null;
  status: "connected" | "invalid";
  lastSyncAt: Date | null;
  createdAt: Date;
}

/** A discovery-feed headline (spec 04), refreshed from RSS every 6 hours. */
export interface DiscoverItemDoc {
  _id: ObjectId;
  url: string;
  title: string;
  source: string;
  publishedAt: Date | null;
  fetchedAt: Date;
  expiresAt: Date; // TTL
}

/** A Craft Courses request, waiting for course generation (spec 11). */
export interface CourseDraftDoc {
  _id: ObjectId;
  userId: ObjectId;
  topic: string;
  level: "beginner" | "intermediate" | "advanced";
  version: "self-study" | "exam-prep" | "semester";
  hoursPerWeek: number;
  fileIds: ObjectId[];
  status: "queued";
  createdAt: Date;
}
export type ActivityType = "chat" | "pdf" | "whiteboard";

/** A conversation or session, listed in the sidebar's Recent Activities and History (spec 02/13). */
export interface ActivityDoc {
  _id: ObjectId;
  userId: ObjectId;
  type: ActivityType;
  title: string;
  /** First message, until conversations get their own messages collection (spec 05). */
  prompt: string | null;
  // ---- Spec 04: what the composer sent (the agent in spec 05 consumes these) ----
  fileIds?: ObjectId[];
  tool?: ToolId | null;
  mode?: ChatMode;
  explanationMode?: ExplanationMode;
  kbEnabled?: boolean;
  kbSubjectId?: string | null;
  /** Spec 10: tool setup form (quiz/planner/cheatsheet/flashcards). */
  toolConfig?: ToolConfig | null;
  // ---- Spec 05 ----
  /** "user" once renamed by hand, so auto-titling never overwrites it. */
  titleSource?: "auto" | "agent" | "user";
  /** Per-conversation reply language (header language toggle); falls back to the profile. */
  replyLanguage?: string | null;
  /** Public read-only link (/share/[token]); null when revoked. */
  shareToken?: string | null;
  /** Spec 09: public read-only lesson replay (/replay/[token]); null when revoked. */
  replayToken?: string | null;
  /** Sessions created by the agent: their plan and where they came from. */
  plan?: {
    title: string;
    description: string;
    tags: string[];
    keypoints: string[];
    fileId?: ObjectId | null;
    // ---- Spec 07: the structured lesson plan, filled in when the session first starts ----
    points?: Keypoint[];
    learnerContext?: string;
    thinPages?: number[];
    scope?: { from: number; to: number } | null;
  } | null;
  parentActivityId?: ObjectId | null;
  /** Spec 11: the course a lesson session belongs to (leaving returns there). */
  courseId?: ObjectId | null;
  /** Spec 07: live state of a PDF/whiteboard session. */
  session?: SessionStateDoc;
  pinned: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface SessionStateDoc {
  status: SessionStatus;
  cursor: Cursor;
  keypoints: Record<string, KeypointStatus>;
  settings: SessionSettings;
  /** Current turn number; a newer turn supersedes (and stops) an older one still streaming. */
  turn: number;
  /** Last allocated event sequence number. */
  seq: number;
  /** The open quick check, answer kept server-side. */
  pendingCheck: { seq: number; question: string; options: string[]; answerIndex: number } | null;
  startedAt: Date | null;
  lastActiveAt: Date | null;
}

/** Every say / command / user message of a session, for resume, replay and export (spec 07). */
export interface SessionEventDoc {
  _id: ObjectId;
  activityId: ObjectId;
  userId: ObjectId;
  seq: number;
  turn: number;
  type: "say" | "cmd" | "quick_check" | "end_turn" | "user" | "system";
  payload: Record<string, unknown>;
  /** Generated but never played because the learner interrupted. */
  skipped?: boolean;
  /** Milliseconds since the session started. */
  tMs: number;
  createdAt: Date;
}

// ---------- Spec 10: study materials ----------

/** A cheatsheet, deck, quiz, plan, note or gap report (spec 10 `materials`). */
export interface MaterialDoc {
  _id: ObjectId;
  userId: ObjectId;
  kind: MaterialKind;
  title: string;
  description: string;
  sourceFileIds: ObjectId[];
  /** Kind-specific: CheatsheetContent, QuizContentDoc, PlanSettings, NotesContent, GapReportContent… */
  content: Record<string, unknown>;
  layout: Record<string, unknown> | null;
  /** The conversation it was made in. */
  activityId: ObjectId | null;
  count: number | null;
  createdAt: Date;
  updatedAt: Date;
}

/** One flashcard with its FSRS state (spec 10 `flashcards`). */
export interface FlashcardDoc {
  _id: ObjectId;
  deckId: ObjectId;
  userId: ObjectId;
  front: string;
  back: string;
  tags: string[];
  difficulty: "easy" | "medium" | "hard";
  source: { fileId: string; page: number } | null;
  /** ts-fsrs Card (dates as Date). */
  fsrs: Record<string, unknown>;
  dueAt: Date;
  position: number;
  createdAt: Date;
}

/** Spec 10 `quiz_attempts`. */
export interface QuizAttemptDoc {
  _id: ObjectId;
  quizId: ObjectId;
  userId: ObjectId;
  answers: Record<string, unknown>;
  results: QuestionResult[];
  score: number;
  maxScore: number;
  weakTopics: string[];
  timedOut: boolean;
  createdAt: Date;
}

/** Spec 10 `plan_items`. */
export interface PlanItemDoc {
  _id: ObjectId;
  planId: ObjectId;
  userId: ObjectId;
  date: string;
  topic: string;
  activity: PlanActivity;
  minutes: number;
  details: string;
  status: "todo" | "done";
  rescheduledFrom: string | null;
  linkedSessionId: ObjectId | null;
  position: number;
}

/** A weak topic (from quiz results and gap reports) that feeds the persona and Weak spots. */
export interface WeakSpotDoc {
  _id: ObjectId;
  userId: ObjectId;
  topic: string;
  detail: string;
  source: { kind: "quiz" | "gap_report"; materialId: ObjectId; itemId?: string };
  createdAt: Date;
  resolvedAt: Date | null;
}

// ---------- Spec 11: courses ----------

/** A learner's course: generated from a topic, or added from a marketplace template. */
export interface CourseDoc {
  _id: ObjectId;
  userId: ObjectId;
  title: string;
  description: string;
  topic: string;
  level: Level;
  /** Craft Courses length: self-study, exam prep or a semester course. */
  version: "self-study" | "exam-prep" | "semester";
  goal: Goal;
  style: CourseStyle;
  hoursPerWeek: number;
  cover: Cover;
  units: SyllabusUnit[];
  fileIds: ObjectId[];
  source: "generated" | "marketplace";
  templateId: string | null;
  status: CourseStatus;
  error: string | null;
  lastOpenedAt: Date | null;
  lastLessonId: string | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Spec 11 `course_lessons`: generated on first open (session, quiz or Markdown) plus progress. */
export interface CourseLessonDoc {
  _id: ObjectId;
  courseId: ObjectId;
  userId: ObjectId;
  /** Syllabus lesson id, or `unitquiz:<unitId>` for an end-of-unit quiz. */
  lessonId: string;
  status: "pending" | "ready" | "failed";
  sessionId: ObjectId | null;
  materialId: ObjectId | null;
  markdown: string | null;
  error: string | null;
  completedAt: Date | null;
  openedAt: Date | null;
  createdAt: Date;
}

/** 1–5 stars from a learner who finished at least one unit of a template course. */
export interface CourseRatingDoc {
  _id: ObjectId;
  templateId: string;
  userId: ObjectId;
  stars: number;
  review: string | null;
  createdAt: Date;
}

/** Spec 11 `study_days`: powers the "This week" strip. */
export interface StudyDayDoc {
  _id: ObjectId;
  userId: ObjectId;
  /** YYYY-MM-DD (UTC day) */
  date: string;
  minutes: number;
  sessions: number;
}

/** Inbox item behind the header bell (spec 12 fills these: reminders, ready materials, videos). */
export interface NotificationDoc {
  _id: ObjectId;
  userId: ObjectId;
  kind: "reminder" | "material" | "video" | "system";
  title: string;
  body: string | null;
  href: string | null;
  createdAt: Date;
  readAt: Date | null;
  /** Spec 12: push/email still to send (held back during quiet hours). */
  pending?: { push: boolean; email: boolean } | null;
}

// ---------- Spec 12: learning feed ----------

/** An exam, assignment or reading date (from a syllabus, Canvas, or typed in). */
export interface DeadlineDoc {
  _id: ObjectId;
  userId: ObjectId;
  title: string;
  kind: DeadlineKind;
  /** All-day items: UTC midnight of the day. */
  dueAt: Date;
  allDay: boolean;
  courseLabel: string | null;
  source: "syllabus" | "canvas" | "manual";
  confirmed: boolean;
  uncertain: boolean;
  rejectedAt: Date | null;
  fileId: ObjectId | null;
  page: number | null;
  url: string | null;
  /** Canvas assignment id (upsert key for the sync). */
  externalId: string | null;
  /** Reminder stages already sent ("3d", "1d"). */
  remindersSent: string[];
  createdAt: Date;
  updatedAt: Date;
}

/** What to pre-generate for a task: a short quiz or a whiteboard review session. */
export interface PrepareSpec {
  kind: "quiz" | "session";
  title: string;
  topics: string[];
  fileIds: ObjectId[];
}

/** One card in a day's feed. `key` identifies the underlying thing across rebuilds. */
export interface FeedTaskDoc {
  _id: ObjectId;
  userId: ObjectId;
  date: string;
  key: string;
  kind: TaskKind;
  title: string;
  reason: string;
  minutes: number;
  score: number;
  action: FeedAction | null;
  status: TaskStatus;
  snoozedUntil: Date | null;
  prepare: PrepareSpec | null;
  preparedRef: ObjectId | null;
  preparedKind: "quiz" | "session" | null;
  /** Plan item ticked off together with the task. */
  planItemId?: ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

/** A day's feed header: the briefing and which jobs already ran. */
export interface FeedDayDoc {
  _id: ObjectId;
  userId: ObjectId;
  date: string;
  briefing: string;
  builtAt: Date;
  preparedAt: Date | null;
  prepareSpentUsd: number;
  briefingNotifiedAt: Date | null;
}

export interface PushSubscriptionDoc {
  _id: ObjectId;
  userId: ObjectId;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: Date;
}

// ---------- Spec 13: persona & memory ----------

/** Spec 13 `learner_profile` (one per user, `_id` = user id). */
export interface LearnerProfileDoc {
  _id: ObjectId;
  persona: Persona;
  updatedAt: Date;
}

/** Spec 13 `memories`: short durable facts the learner stated. */
export interface MemoryDoc {
  _id: ObjectId;
  userId: ObjectId;
  content: string;
  /** Embedding of `content` made with `embedModel` (recall falls back to keywords otherwise). */
  embedding: number[] | null;
  embedModel: string | null;
  sourceConversationId: ObjectId | null;
  createdAt: Date;
}

/** Spec 14 `videos`: an explainer video and the state of its pipeline. */
export interface VideoScene {
  narration: string;
  /** What the scene should show (from the script). */
  visual: string;
  /** Last Manim code tried for this scene. */
  code: string | null;
  status: SceneStatus;
  error: string | null;
  /** Narration audio (WAV) and the silent Manim render, in the `videoFiles` GridFS bucket. */
  audioId: ObjectId | null;
  clipId: ObjectId | null;
  duration: number;
  /** Caption cues relative to the start of the scene. */
  cues: Cue[];
}

export interface VideoDoc {
  _id: ObjectId;
  userId: ObjectId;
  /** The conversation it was made in. */
  activityId: ObjectId | null;
  title: string;
  topic: string;
  level: string;
  focus: string;
  /** Notes from the learner's files or a web page the agent read first. */
  sourceNotes: string;
  lengthMin: VideoLength;
  persona: VoicePersona;
  stage: VideoStage;
  progress: { done: number; total: number };
  scenes: VideoScene[];
  /** Final MP4 (soft subtitles inside) in the `videoFiles` bucket. */
  fileId: ObjectId | null;
  durationSec: number | null;
  error: string | null;
  /** Public link (spec 14 sharing, same rules as replays). */
  shareToken: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Spec 12 `topic_mastery`: running quiz score per topic, 0–1. */
export interface TopicMasteryDoc {
  _id: ObjectId;
  userId: ObjectId;
  topic: string;
  mastery: number;
  lastSeen: Date;
}

export interface SessionDoc {
  _id: ObjectId;
  tokenHash: string; // sha256 of the cookie value; the raw token is never stored
  userId: ObjectId;
  createdAt: Date;
  expiresAt: Date; // TTL index removes expired sessions
}

export interface TokenDoc {
  _id: ObjectId;
  tokenHash: string;
  userId: ObjectId;
  type: "verify" | "reset";
  createdAt: Date;
  expiresAt: Date; // TTL
}

/** Spec 03 `api_keys`: AES-256-GCM ciphertext, never returned to the browser. */
export interface ApiKeyDoc {
  _id: ObjectId;
  userId: ObjectId;
  provider: ProviderId;
  ciphertext: Binary | null;
  iv: Binary | null;
  authTag: Binary | null;
  last4: string | null;
  baseUrl: string | null;
  /** Custom OpenAI-compatible servers: the model id to call. */
  modelId?: string | null;
  /** Free tier keys (e.g. Mistral free mode) cost $0 in the usage meter. */
  plan?: "free" | "paid";
  status: "connected" | "invalid";
  lastTestedAt: Date;
  createdAt: Date;
}

/** One LLM/TTS/STT call (spec 03 usage meter). */
export interface UsageEventDoc {
  _id: ObjectId;
  userId: ObjectId;
  provider: string;
  model: string;
  /** What the call was for: teaching, rag, title, tts, stt, routing-test… */
  task: string;
  slot: string | null;
  activityId: ObjectId | null;
  inputTokens: number;
  outputTokens: number;
  audioSeconds: number;
  /** null when the model isn't in the price table. */
  estCostUsd: number | null;
  createdAt: Date;
}

/** "Export all data" job (spec 03 Data). The ZIP lives in GridFS bucket `exports`. */
export interface ExportDoc {
  _id: ObjectId;
  userId: ObjectId;
  status: "running" | "ready" | "failed";
  fileId: ObjectId | null;
  sizeBytes: number | null;
  createdAt: Date;
  finishedAt: Date | null;
  expiresAt: Date; // TTL: exports are removed after 7 days
}

export interface RateLimitDoc {
  _id: string;
  count: number;
  expiresAt: Date; // TTL
}

// ---------- Connection (MongoDB Atlas) ----------

const globalForMongo = globalThis as unknown as {
  _lanternMongo?: { client: MongoClient; ready: Promise<Db> };
};

function connect() {
  const client = new MongoClient(env.mongoUri, {
    serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
    appName: "lantern",
  });
  const ready = client.connect().then(async (c) => {
    const db = c.db(env.mongoDb);
    await ensureIndexes(db);
    return db;
  });
  // Allow a retry on the next call if the first connection fails.
  ready.catch(() => {
    if (globalForMongo._lanternMongo?.client === client) globalForMongo._lanternMongo = undefined;
  });
  return { client, ready };
}

/** Shared connection, reused across requests and hot reloads. */
export function getDb(): Promise<Db> {
  if (!globalForMongo._lanternMongo) globalForMongo._lanternMongo = connect();
  return globalForMongo._lanternMongo.ready;
}

export async function collections() {
  const db = await getDb();
  return {
    db,
    users: db.collection<UserDoc>("users"),
    sessions: db.collection<SessionDoc>("sessions"),
    tokens: db.collection<TokenDoc>("tokens"),
    apiKeys: db.collection<ApiKeyDoc>("apiKeys"),
    rateLimits: db.collection<RateLimitDoc>("rateLimits"),
    activities: db.collection<ActivityDoc>("activities"),
    notifications: db.collection<NotificationDoc>("notifications"),
    usage: db.collection<UsageEventDoc>("usageEvents"),
    exports: db.collection<ExportDoc>("exports"),
    avatars: new GridFSBucket(db, { bucketName: "avatars" }),
    exportFiles: new GridFSBucket(db, { bucketName: "exports" }),
    files: db.collection<FileDoc>("files"),
    fileData: new GridFSBucket(db, { bucketName: "files" }),
    discover: db.collection<DiscoverItemDoc>("discoverItems"),
    courseDrafts: db.collection<CourseDraftDoc>("courseDrafts"),
    messages: db.collection<MessageDoc>("messages"),
    fileTexts: db.collection<FileTextDoc>("fileTexts"),
    pages: db.collection<FilePageDoc>("filePages"),
    chunks: db.collection<ChunkDoc>("fileChunks"),
    subjects: db.collection<SubjectDoc>("subjects"),
    integrations: db.collection<IntegrationDoc>("integrations"),
    sessionEvents: db.collection<SessionEventDoc>("sessionEvents"),
    thumbs: new GridFSBucket(db, { bucketName: "thumbs" }),
    materials: db.collection<MaterialDoc>("materials"),
    flashcards: db.collection<FlashcardDoc>("flashcards"),
    quizAttempts: db.collection<QuizAttemptDoc>("quizAttempts"),
    planItems: db.collection<PlanItemDoc>("planItems"),
    weakSpots: db.collection<WeakSpotDoc>("weakSpots"),
    courses: db.collection<CourseDoc>("courses"),
    courseLessons: db.collection<CourseLessonDoc>("courseLessons"),
    courseRatings: db.collection<CourseRatingDoc>("courseRatings"),
    studyDays: db.collection<StudyDayDoc>("studyDays"),
    deadlines: db.collection<DeadlineDoc>("deadlines"),
    feedTasks: db.collection<FeedTaskDoc>("feedTasks"),
    feedDays: db.collection<FeedDayDoc>("feedDays"),
    pushSubscriptions: db.collection<PushSubscriptionDoc>("pushSubscriptions"),
    topicMastery: db.collection<TopicMasteryDoc>("topicMastery"),
    learnerProfiles: db.collection<LearnerProfileDoc>("learnerProfiles"),
    memories: db.collection<MemoryDoc>("memories"),
    videos: db.collection<VideoDoc>("videos"),
    videoFiles: new GridFSBucket(db, { bucketName: "videoFiles" }),
  };
}

async function ensureIndexes(db: Db) {
  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db
      .collection("users")
      .createIndex(
        { googleId: 1 },
        { unique: true, partialFilterExpression: { googleId: { $type: "string" } } },
      ),
    db.collection("sessions").createIndex({ tokenHash: 1 }, { unique: true }),
    db.collection("sessions").createIndex({ userId: 1 }),
    db.collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("tokens").createIndex({ tokenHash: 1 }, { unique: true }),
    db.collection("tokens").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("apiKeys").createIndex({ userId: 1, provider: 1 }, { unique: true }),
    db.collection("rateLimits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("activities").createIndex({ userId: 1, pinned: -1, updatedAt: -1 }),
    db.collection("notifications").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("usageEvents").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("exports").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("exports").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("users").createIndex({ deletionScheduledAt: 1 }, { sparse: true }),
    db.collection("files").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("discoverItems").createIndex({ url: 1 }, { unique: true }),
    db.collection("discoverItems").createIndex({ publishedAt: -1 }),
    db.collection("discoverItems").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("courseDrafts").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("messages").createIndex({ activityId: 1, createdAt: 1 }),
    db.collection("filePages").createIndex({ fileId: 1, page: 1 }, { unique: true }),
    db.collection("fileChunks").createIndex({ fileId: 1, page: 1 }),
    db.collection("fileChunks").createIndex({ userId: 1, model: 1 }),
    // Full-text half of hybrid search (spec 06). One text index per collection.
    db.collection("fileChunks").createIndex({ content: "text" }, { name: "chunk_text" }),
    db.collection("subjects").createIndex({ userId: 1, name: 1 }, { unique: true }),
    db.collection("integrations").createIndex({ userId: 1, kind: 1 }, { unique: true }),
    db.collection("sessionEvents").createIndex({ activityId: 1, seq: 1 }, { unique: true }),
    db.collection("files").createIndex({ status: 1, heartbeatAt: 1 }),
    db.collection("materials").createIndex({ userId: 1, updatedAt: -1 }),
    db.collection("flashcards").createIndex({ deckId: 1, position: 1 }),
    db.collection("flashcards").createIndex({ userId: 1, dueAt: 1 }),
    db.collection("quizAttempts").createIndex({ quizId: 1, createdAt: -1 }),
    db.collection("planItems").createIndex({ planId: 1, date: 1, position: 1 }),
    db.collection("planItems").createIndex({ userId: 1, date: 1 }),
    db.collection("weakSpots").createIndex({ userId: 1, resolvedAt: 1, createdAt: -1 }),
    db.collection("courses").createIndex({ userId: 1, updatedAt: -1 }),
    db.collection("courses").createIndex({ templateId: 1 }, { sparse: true }),
    db.collection("courseLessons").createIndex({ courseId: 1, lessonId: 1 }, { unique: true }),
    db.collection("courseRatings").createIndex({ templateId: 1, userId: 1 }, { unique: true }),
    db.collection("studyDays").createIndex({ userId: 1, date: 1 }, { unique: true }),
    db.collection("deadlines").createIndex({ userId: 1, dueAt: 1 }),
    db
      .collection("deadlines")
      .createIndex(
        { userId: 1, source: 1, externalId: 1 },
        { unique: true, partialFilterExpression: { externalId: { $type: "string" } } },
      ),
    db.collection("feedTasks").createIndex({ userId: 1, date: 1, key: 1 }, { unique: true }),
    db.collection("feedDays").createIndex({ userId: 1, date: 1 }, { unique: true }),
    db.collection("pushSubscriptions").createIndex({ endpoint: 1 }, { unique: true }),
    db.collection("pushSubscriptions").createIndex({ userId: 1 }),
    db.collection("topicMastery").createIndex({ userId: 1, topic: 1 }, { unique: true }),
    db.collection("memories").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("videos").createIndex({ userId: 1, createdAt: -1 }),
    db.collection("videos").createIndex({ shareToken: 1 }, { sparse: true }),
    db
      .collection("activities")
      .createIndex(
        { shareToken: 1 },
        { unique: true, partialFilterExpression: { shareToken: { $type: "string" } } },
      ),
  ]);
}
