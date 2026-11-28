# Lantern web app

Next.js (App Router) app for Lantern. The backend is Node.js (Next.js route handlers under `app/api`) with **MongoDB Atlas** as the database. Spec 01 (auth & onboarding) is implemented; the other screens are still static UI from the design.

## Setup

```bash
npm install
cp .env.example .env.local   # already done for you, with KEY_ENCRYPTION_SECRET generated
npm run dev                  # http://localhost:3000
```

Fill in `web/.env.local`:

1. **MongoDB Atlas**: `MONGODB_URI` from Atlas → your cluster → **Connect → Drivers** (`mongodb+srv://…`). Under **Network Access**, allow your IP (or `0.0.0.0/0` for development). The app creates its collections and indexes on first connect, in the database named by `MONGODB_DB` (default `lantern`).
2. **Google sign-in**: `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` from Google Cloud Console → APIs & Services → Credentials → OAuth client (Web). Add the authorised redirect URI **`http://localhost:3000/auth/callback`** (and `https://your-domain/auth/callback` in production). Without these, the Google button shows as unavailable.
3. **Resend**: `RESEND_API_KEY`. Until you verify a domain in Resend, mail only goes to your own Resend account address, sent from `onboarding@resend.dev`. With no key, emails (verification and reset links) are printed in the server terminal.
4. `APP_URL`: the public URL (used in OAuth redirects and email links).

Optional: `AUTH_DISABLED=true` for single-user self-hosting (no sign-in). Provider keys in `.env` (`GEMINI_API_KEY`, …) make onboarding skip "Connect your AI".

**Checks**: `npm test` runs the unit and integration tests in `tests/` (Node's test runner through tsx; no database or network needed). They cover parsing, grading, scheduling, exports, auth helpers and the Canvas client. The ffmpeg test is skipped when `ffmpeg-static` isn't installed. `npm run typecheck` and `npm run lint` run the other CI checks.

## Spec 01 flow

```
/signin → Google (/api/auth/google → Google → /auth/callback) or email/password
  → unverified email → /verify  (link → /api/auth/verify → app)
  → first login     → /onboarding: language → intro → connect your AI
  → /home + guided tour (replay from the profile menu)
```

`proxy.ts` enforces this on every page request: signed out → `/signin`, unverified → `/verify`, onboarding unfinished → `/onboarding` (resumes at the saved step).

## API

| Endpoint | What it does |
|---|---|
| `POST /api/auth/signup` · `signin` · `signout` | Email/password accounts; sets the session cookie |
| `GET /api/auth/google` → `POST /api/auth/google/callback` | Google OAuth (authorization code + PKCE) |
| `GET /api/auth/verify?token=` · `POST /api/auth/verify/resend` | Email verification (24 h links, 60 s resend cooldown) |
| `POST /api/auth/reset` · `GET/POST /api/auth/reset/confirm` | Password reset (1 h single-use links; same reply for unknown emails) |
| `GET/PATCH /api/me` | Profile: language, onboarding step, tour state |
| `GET/POST /api/keys` · `DELETE /api/keys/:provider` | Test + save provider keys (AES-256-GCM, 5 tests/min); only `last4` is ever returned |
| `GET /api/health` | Database, storage and AI checks behind the sign-in status pill |
| `GET /api/auth/config` | Whether Google sign-in is available |
| `GET/POST /api/activities` · `GET/PATCH/DELETE /api/activities/:id` | Conversations/sessions: Recent Activities, rename, pin, delete |
| `GET /api/notifications` · `POST /api/notifications/read` | Header inbox |
| `GET /api/models` · `POST /api/models/test` | Slots, options and live model lists · run a tiny prompt through a slot |
| `POST /api/keys/test` · `PATCH /api/keys/:provider` | Test a typed or saved key · set free/paid plan |
| `GET /api/usage` · `POST /api/usage/client` | Usage meter · browser voice usage |
| `POST /api/avatar/upload` · `GET /api/avatar/:id` | Avatar |
| `GET/POST /api/data/export` · `GET /api/data/export/:id` | Export all data |
| `POST/DELETE /api/account/delete` · `GET/DELETE /api/memory` · `GET /api/cron/purge` | Delete account (grace period) · clear memory · purge job |
| `POST /api/diagnostics` | System-check rows for each provider (latency, rate limit; 5/min) |
| `GET /api/changelog` · `GET /api/updates` | What's new modal · Project updates card |
| `POST /api/feedback` | Forwards feedback to `FEEDBACK_WEBHOOK_URL` (else the browser opens a GitHub issue) |
| `GET/POST /api/feed` · `POST /api/feed/tasks` · `PATCH /api/feed/tasks/:id` · `POST …/start` | Learning Feed (spec 12): today's feed, refresh, own to-dos, done/snooze/dismiss, open a task |
| `GET/POST/PATCH /api/deadlines` · `POST /api/deadlines/scan` | Deadline review table · find dates in a file |
| `GET/POST/DELETE /api/push` · `POST /api/push/test` · `GET /api/cron/feed` | Web push subscriptions · hourly proactive jobs (Bearer `CRON_SECRET`) |
| `GET /api/history` · `POST /api/history/export` | History (spec 13): search/filter/date range over conversations, sessions, courses, materials · export one item or a ZIP |
| `GET/PATCH/DELETE /api/memory` · `PATCH/DELETE /api/memory/:id` | Memory (spec 13): persona + facts, pause, clear all, edit/delete one fact |
| `GET/PATCH/DELETE /api/videos/:id` · `POST …/retry` · `POST …/scenes/:n` · `POST/DELETE …/share` · `GET …/file` · `GET …/captions` · `GET /api/v/:token/file` · `…/captions` | Explainer videos (spec 14): progress, change voice, retry, regenerate a scene, public link, MP4 (Range) and WebVTT |

## Security notes

- Sessions are random 256-bit tokens in an `httpOnly`, `SameSite=Lax` cookie. Only their SHA-256 hash is stored (`sessions`, expired by a TTL index). Signing out deletes the row; a password reset deletes all of the user's sessions.
- Passwords use scrypt. Sign-in does the same work for unknown emails, and sign-in, sign-up, reset and key testing are rate-limited (stored in MongoDB, so limits hold across instances).
- State-changing requests must come from this app's origin.
- Provider keys are encrypted with `KEY_ENCRYPTION_SECRET` and only decrypted server-side. Changing that secret makes saved keys unreadable.
- Every query is scoped to the signed-in user's id (MongoDB has no row-level security; this replaces the spec's RLS).

## Collections

`users` (account, spec 01 profile, spec 02 preferences), `sessions`, `tokens` (verify/reset, hashed), `apiKeys`, `rateLimits`, `activities` (conversations and sessions), `notifications`, `usageEvents`, `exports`, `files`, `discoverItems`, `courseDrafts`, `messages`, `fileTexts`, spec 12's `deadlines`, `feedTasks`, `feedDays`, `pushSubscriptions`, `topicMastery`, spec 13's `learnerProfiles`, `memories`, spec 14's `videos` (+ GridFS `videoFiles`); GridFS buckets `avatars`, `exports` and `files`.

## Spec 02: app shell

- `app/(app)/layout.tsx` wraps every signed-in page (except full-screen sessions) in `components/shell/AppShell.tsx`: sidebar, header, drawer under 1024px, modals and global shortcuts.
- **Sidebar**: Home, Your Courses, Learning Feed, History, Materials, Marketplace, Knowledge base, More (Settings, Docs, GitHub, Report an issue, Keyboard shortcuts). Collapses to a 64px rail; the state is kept per device. **Recent Activities** (last 8, pinned first) come from the `activities` collection with rename / pin / delete, and update live across tabs. "What's new" opens `CHANGELOG.md` with a "New" badge until opened.
- **Header**: model chip (your real providers and live model lists via `/api/models`; red "Add API key" when none), Fast/Normal/Deep mode, notification inbox, Light/Dark, language popover (+ reply-language toggle), feedback form, avatar menu (Settings, AI Providers & Keys, Whiteboard tutorial, Replay tour, Theme, Dot grid, Sign out). Conversation pages add **Share** (Markdown / PDF) and "Have an issue?".
- **Home right rail**: Tip of the day and Project updates (latest GitHub release if `NEXT_PUBLIC_REPO_URL` is set, else the newest changelog entry); dismissals are saved on the profile.
- **Shortcuts**: `?` help, `N` new chat, `/` focus composer, Ctrl/⌘+K history.
- **Errors & offline**: `app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx`, an offline banner and `/offline`.
- **System check**: `/toolbox/diagnostics` (public; linked from the sign-in status pill and error pages) with Copy report.
- **PWA**: `app/manifest.ts`, icons from `app/icons/[file]/route.tsx`, `public/sw.js` (production only). Flashcards, cheatsheets and notes pages are kept for offline use; sign-out clears them.

## Spec 03: settings, keys, models, usage

- **`/settings/<section>`**: general · providers · models · voice · integrations · notifications · usage · data · about (`components/settings/`).
- **Providers & keys**: 11 providers (`lib/shared/providers.ts`). Test (`POST /api/keys/test`, 5/min) lists models without saving; Save (`POST /api/keys`) re-tests and stores AES-256-GCM ciphertext; only `last4`/status reach the browser. Testing a saved key updates it to Connected or Invalid. Server keys in `.env` show as "Configured by server".
- **Task routing**: `lib/ai/router.ts` → `getModel(user, slot, mode)` returns a Vercel AI SDK model with the decrypted key (`lib/ai/providers.ts`). Slots: main, fast, vision, embeddings, tts, stt; Default = free-first (Mistral medium/small). Composer modes: Fast → fast slot, Deep → main + deep flag.
- **Every LLM call goes through `runText()`** (`lib/ai/generate.ts`): routes, spaces free Mistral calls ~1/s per user, maps 401/429/5xx to friendly errors (`ProviderErrorCard`), and records `usageEvents`. Browser TTS/STT report via `POST /api/usage/client`. Prices: `lib/ai/pricing.ts` (free-tier keys and local engines = $0; unlisted models count as "not priced").
- **Usage**: `GET /api/usage` (today/7/30 days, by task, by model, recent). Soft daily budget → a toast, never a block.
- **Data**: export ZIP (background job via `after()`, GridFS bucket `exports`, inbox note, 7-day expiry), clear memory, delete account (7-day grace; purged on next access or by `/api/cron/purge` with `CRON_SECRET`).
- **General**: avatar upload (GridFS bucket `avatars`, ≤1 MB PNG/JPEG/WebP), languages, theme Light/Dark/System, dot grid, default explanation mode, accessibility (applied as `html[data-motion|captions|contrast|font]` before first paint).
- **Not yet**: integrations connect (spec 06), Kokoro/Whisper downloads (spec 07), re-indexing (spec 06), UI translations (next-intl).

## Spec 04: Home & composer

- `components/home/`: `HomeScreen` (mode switch, per-visit greeting, right rail, tour), `Composer`, `CraftComposer`, `SkillChips`, `Discovery`, `FileChips`, `KbPicker`, `MarketplaceRow`. Shared vocabulary: `lib/shared/composer.ts`.
- **Uploads**: `POST /api/files` streams one file into GridFS bucket `files` (busboy; no buffering), enforces `NEXT_PUBLIC_MAX_UPLOAD_MB` (default 100) and checks magic bytes against the extension. Progress via XHR (`lib/client/uploads.ts`). Removing a chip before sending deletes the upload; files used in a conversation are kept. Parsing/indexing is spec 06 (status stays `uploaded`).
- **Send** → `POST /api/activities` with `{prompt, fileIds, tool, mode, explanationMode, kbEnabled}`; a Whiteboard tool chip creates a whiteboard session (`/whiteboard/[id]`), everything else a conversation (`/c/[id]`). The agent that answers is spec 05; teaching-style prompts are ready in `lib/ai/prompts.ts`.
- **Dictation** (`lib/client/dictation.ts`): Web Speech with live transcript; a provider STT slot (Groq/OpenAI Whisper, Mistral Voxtral) records and transcribes via `POST /api/stt` (metered). On-device Whisper is spec 07 and falls back to Web Speech until then.
- **Craft Courses** → `POST /api/courses/drafts` (topic, level, version, hours/week, files); queued drafts show on Your Courses until generation (spec 11).
- **Discovery**: `config/feeds.json` (ScienceDaily, Ars Technica, arXiv cs.AI, Quanta). `GET /api/discover?page=N` serves 5 headlines per page and refreshes in the background when older than 6 h; `/api/cron/discover` (Bearer `CRON_SECRET`) refreshes on a schedule. Clicking a headline starts "Explain this news to me: …". "What's New" lists changelog entries.

## Spec 05: the agent

- **Loop** (`lib/ai/agent.ts`): `streamText` on the main model with tools `recall_memory`, `load_skill`, `read_file`, `search_files`, `web_search` (only with a Tavily/Brave key), `ask_user`, `create_whiteboard_session`, `create_pdf_session`. Steps: 5 (Fast) / 10 (Normal) / 12 (Deep). Teaching style, reply language, tool chip and knowledge-base toggle go into the instructions. Free Mistral keys are spaced ~1 request/s via `prepareStep`. Usage is recorded per turn (task `teaching`).
- **Skills**: `lib/ai/skills/*.md` with `name`/`description` front matter; the model sees the index and loads bodies on demand. Add a file to add a skill.
- **Files**: `read_file` reads PDFs (text layer via unpdf) and TXT/MD now, cached in `fileTexts`; `search_files` is a keyword scan until spec 06's index. Other types say they can't be read yet.
- **Messages** (`messages` collection): parts = text, files, steps, ask_user, session_card, sources, error. A reply runs detached from the request (`lib/server/conversations.ts` `LiveMessage`): snapshots stream over SSE (~25/s), parts are saved every ~0.7 s and at every step, so closing the tab doesn't stop it and reloading re-attaches (`GET …/live`). A reply cut off by a server restart is marked interrupted with Regenerate.
- **ask_user** has no `execute`, so the loop stops; the card's answer becomes the next user message and the agent continues. The composer is locked meanwhile.
- **API**: `GET /api/conversations/:id`, `POST …/messages` (SSE; `initial` for conversations started on Home, `answer` for question cards), `GET …/live`, `POST …/stop`, `POST …/regenerate` (also "Retry step"), `POST/DELETE …/share`, `POST /api/messages/:id/feedback`. Titles come from the fast model after the first exchange unless renamed.
- **UI**: `components/chat/` (ConversationView, ChatHeader, MessageView, StepTimeline, AskUserCard, SessionCard, SourcesStrip, Markdown with KaTeX and `[n]` / `[file · p.N]` citations). Listen and 🎧 voice mode use the browser's speech engines until spec 07.
- **Share**: `/share/[token]` read-only, files shown by name only, step details hidden (they can contain memory). Revoking makes the page 404.
- **Not yet**: `generate_material`, study plans/calendar tools (specs 10/12) — materials are written in the answer for now; the session pages show the plan until the teaching engine (specs 07–09).

## Spec 06: files & knowledge base

- **Pipeline** (`lib/ingest/pipeline.ts`): an in-process queue (one file at a time) runs convert → extract → thumbnails → pages → chunks/embeddings → summary. Each stage updates `files.stage`/`progress`, which the composer chips and the Files page poll. Files stuck mid-run after a restart are re-queued (`recoverStale`, 3 min heartbeat). Errors are stored as readable messages with Retry.
- **Extraction**: PDFs via unpdf (text + word boxes, outline); scanned pages OCR'd with the vision model (`MAX_OCR_PAGES`); PPTX slides + speaker notes and DOCX via XML/mammoth, or converted to PDF with LibreOffice when `soffice` is available (page images then); images read by the vision model; audio/video split by ffmpeg and transcribed by the STT model in 2-minute windows (`[file · 03:00–05:00]` citations).
- **Storage** (MongoDB): originals in GridFS `fileData`, thumbnails in `thumbs`, `pages` (text + normalised word boxes), `chunks` (~800 tokens, 15% overlap, never across pages, vector field `v{dims}`), `subjects`, `integrations`.
- **Embeddings** (`lib/ingest/embed.ts`): the Embeddings slot's provider, or local `bge-small-en-v1.5` via Transformers.js (downloaded once to `.cache/models`). Changing model → Settings › Models › Re-index now.
- **Search** (`lib/ingest/search.ts`): hybrid. Atlas Vector Search (`$vectorSearch`, index `chunks_v{dims}` created automatically; needs an Atlas cluster, M0 works) plus `$text`, fused with RRF. Falls back to in-app cosine if the vector index isn't ready.
- **Agent**: `get_file_overview` (summary, key terms, outline), `read_file` (by page/label), `search_files` (scope by file, page range, or the composer's subject). Citations link to `/files/:id?page=N`.
- **Canvas** (`lib/integrations/lms/`): connect with a personal access token (stored AES-256-GCM, https only). Courses → files grouped by module → import up to 10. Other LMSes plug in by implementing `LmsProvider`.
- **API**: `/api/files` (GET `?subject=` `?ids=`, POST `?subject=`), `/api/files/:id` (GET/PATCH/DELETE), `…/retry`, `…/pages`, `…/pages/:n/thumb`, `…/pages/:n/image`, `…/raw`, `/api/files/reindex`, `/api/files/bulk`, `/api/subjects[/:id]`, `/api/integrations`, `/api/integrations/canvas[/courses[/:id]|/import]`.
- **Not yet**: Google Drive/OneDrive import, video frame sampling, reranking with the fast model.

## Spec 07: teaching engine, voice, captions

- **Plan** (`lib/teach/plan.ts`): when the agent creates a session (and again on first open, if needed) the keypoints become `{id, title, goal, sources}`: pages per keypoint from hybrid search over the file (even split as a fallback), goals and learner context from the fast model. Stored on the activity (`plan.points`, `session` state).
- **Turns** (`lib/teach/turn.ts`, `POST /api/sessions/:id/turn`, NDJSON): the main model gets the plan, current keypoint, page text (PDF) or board contents + sources (whiteboard), recent events and the action, and streams JSON lines (`say` / `cmd` / `quick_check` / `end_turn`). Lines are validated (`segments.ts`), PDF phrases resolved to word boxes by fuzzy matching (`phrase.ts`, tolerant of line breaks, hyphens, typos; unmatched commands are skipped and logged), persisted to `sessionEvents`, and streamed. Quick-check answers stay server-side. A newer turn supersedes an older one.
- **Navigation**: "next / back / skip / jump to keypoint" move the cursor before the tutor speaks; voice/typed shortcuts are matched by regex (`classifyIntent`). Interruptions mark unheard events `skipped` and the tutor resumes with "Back to where we were…".
- **Browser** (`lib/client/teach/player.ts`): the scheduler synthesises each say sentence by sentence (prefetching), fires commands when their say's audio starts, drives word-by-word captions, pauses for quick checks and prefetches the next turn on `continue`. Learner speech/typing fades the voice out (≤150 ms) and holds; a question drops the queue, "slower" just resumes.
- **Voice** (`lib/client/voice/`): Kokoro (`kokoro-js`, q8 WASM in a Web Worker, ~90 MB cached) by default; the browser voice speaks while it downloads and as fallback; provider voices via `POST /api/tts` (OpenAI, Gemini, Mistral, ElevenLabs with word timestamps). Listening: Whisper (Transformers.js worker), Web Speech, or the STT provider; push-to-talk or always-listening with an energy VAD; echo of the tutor's own voice is ignored.
- **UI** (`components/session/`): `TutorSession` (shared shell, captions, quick checks, outline, settings, leave modal, autoplay gate), `PdfStage` (page image + highlights, rough.js underlines/circles, margin notes with connectors, zoom), `WhiteboardStage` (handwritten text/lists, KaTeX, Mermaid or JSON diagrams with full-screen view, inserted slides, arrows). Board and transcript are rebuilt from events on reload.
- **API**: `GET/PATCH /api/sessions/:id` (state + events; pause/leave, mic mode, mute, volume), `POST /api/sessions/:id/turn`, `POST /api/tts`.
- **Not yet**: replay links and stored session audio, Silero VAD (energy VAD for now), exact Kokoro word timestamps (timings are estimated from audio length), and the full PDF/whiteboard session UIs (specs 08, 09).

## Spec 08: PDF walkthrough session

- **Creation**: the `pdfSession` skill asks "How would you like to use this file?" (ask_user) and creates the session for **Page by page**. PDFs and slides/documents converted to PDF (LibreOffice) qualify.
- **Page plan** (`lib/teach/plan.ts` `pdfPagePlan`): each keypoint is anchored at its best-matching page (hybrid search), keypoints follow document order, and each owns the pages up to the next anchor. Pages with < 12 words are "thin" (title, blank, references): left out of the walk, covered in one sentence. Decks over 40 pages: the tutor asks for the scope and narrows the walk with `set_scope`.
- **Teaching** (`lib/teach/turn.ts`): greeting by first name with learner context, a 3-question roadmap, then per page: green definition / yellow clauses / blue terms, one margin-note summary, circle the crucial line, quick check (per the frequency setting), exam tips and real-world examples. Auto-advance on → `next_page` walks on; off → asks first, holding back when a key idea was missed.
- **Manual navigation**: ‹ › or typing a page changes the page immediately; after 0.8 s the `page` action tells the tutor, which teaches a next page or asks about a jumped-to page.
- **Viewer** (`components/session/PdfStage.tsx`): page width = fit × zoom (50–200%); the render resolution follows the displayed size × device pixel ratio (800–2000 px). Marks use normalised page coordinates, so they stay aligned at any zoom.
- **Settings** (⚙, `SessionSettings.tsx`, stored in `session.settings`): voice persona + preview, speed, volume, annotation style, auto-advance, quick-check frequency, captions, dots, mic mode.
- **Export** (`GET /api/sessions/:id/export?format=pdf|md`): `lib/teach/annotate.ts` draws highlights (multiply), underlines, circles and margin notes (page widened by 36% for notes, with connectors) into a copy of the original with pdf-lib; crop box and rotation are respected. Transcript as Markdown grouped by page. "Turn into flashcards" arrives with spec 10.
- **Scanned PDFs**: pages read by the vision model also get word boxes from Tesseract.js (`lib/ingest/ocrwords.ts`, English data cached in `.cache/tesseract`), so highlights work on them.
- **Report** ⚑: sends to the feedback webhook with the session and page, or opens a prefilled GitHub issue.

## Spec 12: Learning Feed & proactive agent

- **Feed** (`/feed`, `components/screens/Feed.tsx`): "Today" + a two-sentence briefing (fast model; a template until it's written), tasks ranked by score with done ✓ / snooze (later today, tomorrow) / dismiss, **Prepared for you**, your own to-dos, Upcoming deadlines, Weak spots (topic mastery bars), and the week. Empty and loading states.
- **Sources** (`lib/feed/build.ts`): confirmed deadlines (syllabus, Canvas, typed in), FSRS due decks, today's plan items (missed ones are moved forward first), quiz weak spots, next course lesson, and "you haven't studied X in N days" (5+ days idle).
- **Ranking** (`lib/feed/score.ts`, weights in `config/feed.json`): `w1·urgency + w2·weakness + w3·plan_adherence + w4·recency_decay + w5·pinned + base[kind]`. Deterministic; reason texts are templates ("Exam in 3 days · HCI · weak topic"). Exams are linked to weak topics by shared words/course codes.
- **Jobs** (`lib/feed/jobs.ts` `runFeedJobs`, idempotent): Canvas sync every 6 h, build at 05:00 local time (browser time zone, saved on the profile), briefing, `prepare_materials` for the top 2 tasks (a 5-question quiz, or a whiteboard review session with its plan built) within the daily cap, deadline reminders 3 days and 1 day ahead. Runs from `GET /api/cron/feed` (call hourly) and in the background whenever the feed opens, so it works without a scheduler too. A task that wasn't prepared is generated when you press its button.
- **Syllabi** (`lib/feed/deadlines.ts`): after ingestion, files named like a syllabus/schedule (or picked in the review page, or uploaded from the empty feed) are read by the main model; dates go to `/feed/deadlines/review` unconfirmed, low-confidence ones amber. Canvas assignments land there too.
- **Notifications** (`lib/feed/notify.ts`): every reminder goes to the inbox; web push (`web-push`, VAPID keys in `.env`, `public/sw.js` push handlers, registered as `/sw.js?dev=1` in development) and Resend email follow Settings › Notifications and wait out quiet hours.
- **Settings › Notifications**: master switch (off = no building, preparing or reminders; the feed is a plain to-do list), per-source toggles, prepare in advance + daily cap, push (explainer before the browser prompt, Send test), email, quiet hours, per-type toggles.
- **Topic mastery**: each graded quiz updates `topicMastery` (half old, half new score per topic).

## Spec 13: History, learner persona & memory

- **History** (`/history`, `components/screens/History.tsx`, `lib/server/history.ts`): conversations, PDF and whiteboard sessions, courses and materials in one list grouped Today / Yesterday / Last 7 days / Older. Search (title, prompt, description), type chips, date range. Rows show file chips, minutes spent, 📌 and 🔗 (public link on). Menu: Open, Rename, Pin, Export (Markdown / material format / course JSON), Revoke link, Delete. Bulk export (ZIP) and delete.
- **Replay**: finished whiteboard lessons open at `/whiteboard/[id]/replay`, the owner's read-only player (no public token needed).
- **Persona** (`learnerProfiles`, `lib/memory/index.ts`): levels per subject, pace, style, goals, weak/strong topics, notes. After each graded quiz and finished lesson the fast model proposes a small delta (additions/removals only) that is merged; weak/strong topics also follow `topicMastery` (< 0.6 weak, ≥ 0.85 strong). Whiteboard checks update mastery Elo-style.
- **Memory** (`memories`): the agent's `remember` tool saves short facts (deduped, embedded, max 300); `recall_memory` returns the persona plus the closest facts (vector ≥ 0.55, else keyword match).
- **Settings › Memory**: pause (no saving, no updates, no recall), clear all, edit the persona, edit or delete each fact. Included in Export all data (`memory.json`) and account deletion.

## Spec 14: explainer videos (optional)

- **Pipeline** (`lib/video/pipeline.ts`, resumable): script (main model, 4/8/12 scenes for 1/3/5 min) → narration per scene (your TTS provider, or Kokoro on the server when your voice engine is on-device; `lib/ai/speech.ts`) → Manim code per scene timed to its narration, rendered by the worker; on an error the traceback goes back to the model (2 retries), then a plain title card stands in so one bad scene never kills the video → ffmpeg (`lib/video/ffmpeg.ts`) holds/trims each clip to its narration, joins them, adds soft captions. Stored in GridFS `videoFiles`; state in `videos`.
- **Worker** (`video-worker/`): `manimcommunity/manim` image + `worker.py`. No HTTP and **no network** (`network_mode: none`): the app and worker share only `VIDEO_JOBS_DIR` (job folder → `done.json` + `out.mp4`, a `.heartbeat` every 5 s). Read-only root, `/tmp` tmpfs, non-root, all capabilities dropped, pids/CPU/memory limits, and per-render rlimits plus a 120 s timeout. Scene code is also checked before rendering (imports limited to manim/numpy/math/random). Setup and troubleshooting: [`video-worker/README.md`](video-worker/README.md).
- **Chat**: the agent's `create_video` tool (with the `explainerVideo` skill: asks the length, reads your file or a web page first) adds a card: Script ✓ → Voice ✓ → Animating 2/5 → Rendering, then the player with captions toggle, Download MP4, Regenerate scene N, change voice, Share / Revoke. The inbox says when it's ready.
- **Sharing**: `/video/[token]`, a public page with Copy link and Download MP4; revoking works like replays.
- **Settings › Voice**: "Enable video generation (requires the video worker)", shown only while the worker is reachable.

## Spec 15: free-first stack additions

- **Rate gate** (`lib/ai/queue.ts`): one queue per API key (hashed), not per user, so a shared server key is respected too. Mistral free keys get ~1 request/s across chat, agent steps, lessons, embeddings and OCR, plus 4 AI SDK retries with backoff on 429s.
- **Voice ladder** (`lib/client/voice/hardware.ts`): WebGPU → Kokoro fp32 + Whisper base on the GPU; no WebGPU → Kokoro q8 + Whisper tiny (WebAssembly); phones and weak devices → browser speech. Applies until the learner picks engines in Settings › Voice, where **Download voice models** pre-fetches both with progress.
- **Silero VAD** (`@ricky0123/vad-web`) for always-listening mode; worklet, model and onnxruntime files are copied to `public/vad/` by `scripts/copy-vad-assets.mjs` (runs before `dev` and `build`). Falls back to the volume detector.
- **Piper** (TTS) and **SearXNG** (web search): self-hosted providers in Settings › AI Providers (server address, no key) or `PIPER_URL` / `SEARXNG_URL`.
- **OCR chain** for scanned pages: Mistral OCR when a Mistral key is connected → vision model → Tesseract (no provider needed).
- **Other languages**: multilingual Whisper (no `.en`) and the matching Web Speech locale; Tesseract adds the language's data (`eng+urd` …); Noto Nastaliq Urdu is the fallback for Arabic-script text on the board and in replies (downloaded only when such text appears); reply paragraphs pick their own direction (RTL for Urdu).
- Not done: translating the UI itself (next-intl locale files, RTL app layout). The UI stays English.

## Where things live

- `lib/server/`: database, sessions, crypto, email, rate limits, provider tests (server-only).
- `lib/shared/`: types and constants shared with the browser (languages, providers, `Me`).
- `lib/client/`: `api()` fetch helper and the shared `useMe()` profile store.
- `app/api/`: route handlers. `proxy.ts`: page access rules.
- `components/screens/`: one component per screen; feature folders (`components/chat`, `study`, `courses`, `session`, `settings`, …) hold the pieces.
- `lib/feed`, `lib/memory`, `lib/video`, `lib/study`, `lib/courses`, `lib/teach`, `lib/ingest`: server logic per feature. `tests/`: `npm test`.
- `video-worker/`: the sandboxed Manim renderer (spec 14).
- `components/shell/`: AppShell, Sidebar, AppHeader, RightRail, ShellModals, OfflineBanner, ServiceWorker. Also `ProductTour.tsx`, `StatusPill.tsx`, `AuthShell.tsx`, `ThemeToggle.tsx`, `Brand.tsx`, `icons.tsx`.
- `app/globals.css`: design tokens + `ln-*` components. `app/auth.css`: spec 01 screens, tour and menu styles. `app/shell.css`: spec 02 shell.

## Routes

| Route | Screen |
|---|---|
| `/` | Landing page (public) |
| `/signin`, `/auth/callback`, `/verify`, `/reset`, `/reset/confirm` | Auth (spec 01) |
| `/onboarding` | Language → intro → connect your AI |
| `/home` | Home: live composer (Send creates a conversation), tour, right rail |
| `/c/[id]` | Conversation (`/c/demo` = design sample) |
| `/feed`, `/feed/deadlines/review` | Learning Feed and deadline review (spec 12) |
| `/history`, `/whiteboard/[id]/replay` | History and owner replay of a finished lesson (spec 13) |
| `/video/[token]` | Public shared explainer video (spec 14) |
| `/courses`, `/courses/[id]`, `/marketplace`, `/marketplace/[id]` | Your courses, course player, marketplace (spec 11) |
| `/files`, `/files/[id]` | Knowledge base and file viewer (spec 06) |
| `/materials`, `/cheatsheet/[id]`, `/flashcards/[deckId]/edit`, `/quiz/[id]`, `/planner/[id]`, `/notes/[id]`, `/gaps/[id]` | Study materials and their editors (spec 10) |
| `/settings/*`, `/report` | Settings sections, issue report |
| `/pdf-session/[id]`, `/whiteboard/[id]`, `/flashcards/[deckId]` | Full-screen sessions (`demo` id = design sample) |
| `/whiteboard/tutorial` | Sample board |
| `/replay/[token]`, `/share/[token]` | Public read-only replay and shared conversation (say "no longer available" once revoked) |
| `/toolbox/diagnostics`, `/offline` | System check, offline fallback (public) |
| `/terms`, `/privacy` | Placeholders |

Old paths redirect: `/chat` → `/c/demo`, `/knowledge-base` → `/files`, `/whiteboard` → `/whiteboard/demo`, `/pdf-session` → `/pdf-session/demo`, `/flashcards` → `/flashcards/demo`.
