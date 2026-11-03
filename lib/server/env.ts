import "server-only";

// All server configuration comes from environment variables (.env.local in development).
// See .env.example for descriptions.

function required(name: string): string {
  const v = process.env[name];
  if (!v)
    throw new Error(`Missing environment variable ${name}. Add it to web/.env.local (see .env.example).`);
  return v;
}

export const env = {
  get mongoUri() {
    return required("MONGODB_URI");
  },
  /**
   * Spec 11: optional community course registry, a URL serving a JSON array of course
   * templates (e.g. the raw index of a `lantern-courses` GitHub repo).
   */
  get courseRegistryUrl() {
    return process.env.COURSE_REGISTRY_URL || "";
  },
  get mongoDb() {
    return process.env.MONGODB_DB || "lantern";
  },
  /** Public base URL of the app, used for OAuth redirects and email links. No trailing slash. */
  get appUrl() {
    return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  },
  get googleClientId() {
    return process.env.GOOGLE_CLIENT_ID || "";
  },
  get googleClientSecret() {
    return process.env.GOOGLE_CLIENT_SECRET || "";
  },
  get googleEnabled() {
    return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY || "";
  },
  get emailFrom() {
    return process.env.EMAIL_FROM || "Lantern <onboarding@resend.dev>";
  },
  /** 32-byte key (base64 or hex) for AES-256-GCM encryption of provider API keys. */
  get keyEncryptionSecret() {
    return required("KEY_ENCRYPTION_SECRET");
  },
  /** Self-host single-user mode: no sign-in at all. */
  get authDisabled() {
    return process.env.AUTH_DISABLED === "true";
  },
  /** Spec 12 web push (VAPID). Generate with: npx web-push generate-vapid-keys */
  get vapidPublicKey() {
    return process.env.VAPID_PUBLIC_KEY || "";
  },
  get vapidPrivateKey() {
    return process.env.VAPID_PRIVATE_KEY || "";
  },
  get vapidSubject() {
    // Must be an https: URL or a mailto: address.
    return process.env.VAPID_SUBJECT || (this.appUrl.startsWith("https:") ? this.appUrl : "mailto:lantern@example.com");
  },
  /** Spec 14: folder shared with the video worker (video-worker/docker-compose.yml). Empty = no videos. */
  get videoJobsDir() {
    return process.env.VIDEO_JOBS_DIR || "";
  },
  get isProd() {
    return process.env.NODE_ENV === "production";
  },
  /**
   * Whether users may point Lantern at a custom base URL (Ollama). The server fetches that URL,
   * so on a shared hosted instance this is off unless explicitly allowed.
   */
  get allowCustomBaseUrls() {
    if (process.env.ALLOW_CUSTOM_BASE_URLS) return process.env.ALLOW_CUSTOM_BASE_URLS === "true";
    return !this.isProd || this.authDisabled;
  },
};
