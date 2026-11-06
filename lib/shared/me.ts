import type { Language } from "./languages";
import type { ProviderId } from "./providers";
import type { Accessibility, ExplanationMode, ModelSlots, VoicePrefs } from "./settings";
import type { ProactivePrefs } from "./feed";

/** Response of GET /api/me. */
export interface Me {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  language: Language;
  emailVerified: boolean;
  hasPassword: boolean;
  onboardingStep: "language" | "intro" | "connect";
  onboardingCompleted: boolean;
  tourCompleted: boolean;
  /** Spec 09: the first-run whiteboard tour was finished or skipped. */
  whiteboardTourCompleted: boolean;
  /** True when the user (or the server's .env) has at least one working provider. */
  hasAiKey: boolean;
  /** Providers configured in the server's .env; onboarding step C is hidden when non-empty. */
  serverProviders: ProviderId[];
  authDisabled: boolean;
  // ---- Spec 02 preferences ----
  replyLanguage: "same" | Language;
  chatMode: "fast" | "normal" | "deep";
  // ---- Spec 03 settings ----
  modelSlots: ModelSlots;
  explanationMode: ExplanationMode;
  accessibility: Accessibility;
  voice: VoicePrefs;
  dailyBudgetUsd: number | null;
  deletionScheduledAt: string | null;
  dismissedCards: Record<string, string>;
  changelogSeen: string | null;
  // ---- Spec 12 ----
  proactive: ProactivePrefs;
  timeZone: string | null;
  // ---- Spec 14 ----
  videoEnabled: boolean;
  /** The video worker is configured and checked in recently; the toggle is hidden otherwise. */
  videoWorker: boolean;
}

export interface Activity {
  id: string;
  type: "chat" | "pdf" | "whiteboard";
  title: string;
  prompt: string | null;
  tool: string | null;
  mode: "fast" | "normal" | "deep" | null;
  explanationMode: string | null;
  kbEnabled: boolean;
  files: FileSummary[];
  /** Lesson plan for sessions created by the agent (spec 05). */
  plan: { title: string; description: string; tags: string[]; keypoints: string[] } | null;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FileSummary {
  id: string;
  name: string;
  kind: "pdf" | "pptx" | "docx" | "text" | "image" | "audio" | "video";
  sizeBytes: number;
  status: "uploaded" | "processing" | "ready" | "failed";
  createdAt: string;
  // ---- Spec 06 ----
  pageCount: number | null;
  stage: string | null;
  progress: { done: number; total: number } | null;
  error: string | null;
  subjectId: string | null;
  hasThumbs: boolean;
  /** Conversations/sessions that use this file. */
  usedIn?: number;
}

export interface Subject {
  id: string;
  name: string;
  fileCount: number;
}

export interface FileDetail extends FileSummary {
  summary: {
    doc: string;
    sections: { from: number; to: number; title: string; summary: string }[];
    outline: { title: string; page: number }[];
    keyTerms: string[];
  } | null;
  embeddingModel: string | null;
  pages: { page: number; label: string; hasThumb: boolean }[];
}

export interface InboxItem {
  id: string;
  kind: "reminder" | "material" | "video" | "system";
  title: string;
  body: string | null;
  href: string | null;
  createdAt: string;
  read: boolean;
}

export interface ProviderModels {
  provider: ProviderId;
  source: "user" | "server";
  ok: boolean;
  models: string[];
  allModels: string[];
  message?: string;
}

/** One choice in a Models › slot dropdown. */
export interface SlotOption {
  provider: string;
  model: string;
  label: string;
  badge: string | null;
}

export interface ChangelogEntry {
  version: string;
  date: string | null;
  body: string; // markdown
}

export interface ApiKeySummary {
  provider: ProviderId;
  last4: string | null;
  baseUrl: string | null;
  modelId: string | null;
  plan: "free" | "paid" | null;
  status: "connected" | "invalid";
  lastTestedAt: string;
}

export interface Health {
  status: "ok" | "degraded" | "down";
  checks: Record<"database" | "storage" | "ai", { ok: boolean; detail: string }>;
  checkedAt: string;
}
