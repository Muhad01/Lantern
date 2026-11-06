import "server-only";
import type { UserDoc } from "./db";
import { env } from "./env";
import { serverConfiguredProviders, userHasAiKey } from "./providers";
import type { Me } from "@/lib/shared/me";
import { DEFAULT_ACCESSIBILITY, DEFAULT_VOICE } from "@/lib/shared/settings";
import { proactivePrefs } from "@/lib/shared/feed";
import { workerAvailable } from "@/lib/video/worker";

/** Where the browser loads the avatar from: an uploaded file wins over the Google picture. */
export function avatarUrlFor(user: UserDoc): string | null {
  if (user.avatarFileId) return `/api/avatar/${user.avatarFileId.toHexString()}`;
  return user.avatarUrl;
}

/** The only shape of a user that ever reaches the browser. */
export async function toMe(user: UserDoc): Promise<Me> {
  return {
    id: user._id.toHexString(),
    email: user.email,
    fullName: user.fullName,
    avatarUrl: avatarUrlFor(user),
    language: user.language,
    emailVerified: Boolean(user.emailVerifiedAt) || !user.passwordHash,
    hasPassword: Boolean(user.passwordHash),
    onboardingStep: user.onboardingStep,
    onboardingCompleted: Boolean(user.onboardingCompletedAt),
    tourCompleted: Boolean(user.tourCompletedAt),
    whiteboardTourCompleted: Boolean(user.whiteboardTourCompletedAt),
    hasAiKey: await userHasAiKey(user._id),
    serverProviders: serverConfiguredProviders(),
    authDisabled: env.authDisabled,
    replyLanguage: user.replyLanguage ?? "same",
    chatMode: user.chatMode ?? "normal",
    dismissedCards: user.dismissedCards ?? {},
    changelogSeen: user.changelogSeen ?? null,
    modelSlots: user.modelSlots ?? {},
    explanationMode: user.explanationMode ?? "intuitive",
    accessibility: { ...DEFAULT_ACCESSIBILITY, ...user.accessibility },
    voice: { ...DEFAULT_VOICE, ...user.voice },
    dailyBudgetUsd: user.dailyBudgetUsd ?? null,
    deletionScheduledAt: user.deletionScheduledAt?.toISOString() ?? null,
    proactive: proactivePrefs(user.proactive),
    timeZone: user.timeZone ?? null,
    videoEnabled: Boolean(user.videoEnabled),
    videoWorker: await workerAvailable(),
  };
}
