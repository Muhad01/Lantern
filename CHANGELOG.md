# Changelog

All notable changes to Lantern. Newest first. The sidebar's "What's new" modal is rendered from this file.

## [0.15.2] - 2026-12-07

- The Learning Feed now links an exam to your weak topics when only one of them has the course number ("HCI midterm" and "HCI 101: gulfs").
- History's ⋯ menu works from the keyboard: arrow keys to move, Escape to close.
- In Settings › Memory, Escape cancels editing a fact.

## [0.15.1] - 2026-12-07

- When a provider is rate-limiting you, the step in chat now says "Mistral free tier is busy, retrying…" while Lumi waits, instead of looking stuck.
- Regenerating a video scene or pressing Retry no longer jumps the progress back to "Voice".

## [0.15.0] - 2026-12-07

- Free Mistral keys are paced at about one request per second per key, across every feature, with automatic retries when Mistral is busy. Fewer "rate-limited" errors.
- Voice adapts to your device: GPU-accelerated voice and listening where WebGPU is available, lighter models otherwise, and the browser's own voice on phones. Settings › Voice can now download the voice models in advance.
- Hands-free listening uses Silero, a small speech detector that ignores background noise much better.
- New free, self-hosted options: Piper voices and SearXNG web search, in Settings › AI Providers.
- Scanned pages are read with Mistral OCR when you have a Mistral key, and with Tesseract when no AI provider is connected.
- Learning in another language: listening switches to multilingual Whisper, scanned pages are read in your language too, and Urdu text shows in Noto Nastaliq and reads right to left.

## [0.14.0] - 2026-12-07

- Explainer videos (optional). Ask Lumi for a video and it writes a script, narrates it in your voice persona and animates each scene with Manim, 3Blue1Brown style: 1, 3 or 5 minutes, about a topic, one of your files or a web page.
- The video card in chat shows each stage as it happens (Script, Voice, Animating 2/5, Rendering), then plays the video with captions. Download the MP4, regenerate any scene, or switch to another voice.
- Scenes that fail to render are retried automatically with the error; if one still fails, a title card stands in so the rest of the video is kept.
- Share a video with a public link (Copy link, Download MP4) and revoke it at any time.
- Server owners: run the sandboxed video worker from `video-worker/` (no network, read-only, time and memory limits) and set `VIDEO_JOBS_DIR`. Then turn it on in Settings › Voice.

## [0.13.0] - 2026-12-07

- History is rebuilt. Every conversation, PDF session, whiteboard lesson, course and material in one place, grouped by Today, Yesterday, Last 7 days and Older. Search it, filter by type, or pick a date range.
- Each row shows the files it used, how long you spent, and whether it has a public link. Open, rename, pin, export or delete it, or revoke its link, from the ⋯ menu. Select several to export them as a ZIP or delete them together.
- Finished whiteboard lessons open as a replay you can watch again, with a button to reopen the session.
- Lumi now remembers you. A learner profile (your level per subject, pace, learning style, goals, weak and strong topics) updates after quizzes and lessons, and Lumi can save short facts you share ("I'm a 2nd-year CS student").
- Settings › Memory shows everything Lumi knows about you. Edit the profile, edit or delete any fact, pause memory, or clear it all.

## [0.12.0] - 2026-11-28

- The Learning Feed is live. Every morning at 5:00 your time, Lumi builds your day: a two-sentence briefing and a ranked list of tasks, each with the reason ("Exam in 3 days · weak topic"), how long it takes and one button to start.
- Tasks come from your exam and assignment dates, flashcards due, today's study plan, quiz weak spots, the next lesson in your courses, and a nudge when a subject has gone quiet for 5 days. Tick them off, snooze them until later or tomorrow, dismiss them, or add your own.
- Prepared for you: the review session or quiz for your top two tasks is generated in advance, so it opens instantly. You set a daily spending cap (default $0.10).
- Upload a syllabus and Lumi finds the exam, assignment and reading dates. Canvas assignments sync every 6 hours. Check them in the new review table, where dates Lumi wasn't sure about are highlighted, then confirm, edit or reject.
- Reminders 3 days and 1 day before each deadline, a morning briefing and "ready for you" notes, in your inbox and, if you like, as browser push notifications or email. Quiet hours (10 pm to 8 am by default) are respected.
- Settings › Notifications: one switch to turn every proactive feature off (the feed becomes a plain to-do list), plus a toggle for each source and each kind of notification.
- The feed sidebar shows upcoming deadlines, your weakest topics with a mastery bar, and your week at a glance.

## [0.11.0] - 2026-11-26

- Craft Courses builds real courses. Name a topic (and attach files if you like), answer four quick questions (level, goal, time, how you like to learn), and Lumi designs a syllabus of units and lessons: whiteboard lessons, PDF walkthroughs of your files, readings, practice quizzes and projects.
- Review the syllabus before you start: drag to reorder units and lessons, rename, change a lesson's type or length, delete, add, or ask Lumi to regenerate a unit. Then press Create course.
- The course player: units and lessons with completion checks, a progress bar, and an end-of-unit quiz for every unit. Each lesson is prepared the first time you open it, so nothing is generated until you need it. Leaving a lesson brings you back to the course.
- Your Courses: All / In Progress / Completed (and Archived), search, a weekly strip of the days you studied, and "Pick up where you left off".
- Course menu: rename, archive and restore, reset progress, export the template, publish to the community, delete.
- The Marketplace: 14 free official courses (Data Structures & Algorithms, Linear Algebra, Machine Learning, Statistics, Academic Writing and more) with Editor's Pick, categories and search. Preview the syllabus and add a course to your shelf in one click.
- Community courses: publish any course as a template (syllabus only, never your files) and share it by pull request. Server owners can add a community catalog with COURSE_REGISTRY_URL.
- Rate a marketplace course after finishing a unit. Ratings, reviews and learner counts are real ones from your server, never made up.

## [0.10.0] - 2026-11-26

- Study tools are here. Pick Cheatsheet, Flashcards, Quiz or Study Planner in the composer (or just ask), set it up, and Lumi builds it from your files with page citations. It opens in its own editor and lands in Materials.
- Cheatsheets: print-ready on A4 or Letter, with 1–4 columns, 7–12 pt text, highlight colours, drag-to-reorder sections, by-topic or source-order layout, and tiny page citations you can hide for print. Click any text to edit it, or ask Lumi in the side chat ("make the probability section shorter").
- Flashcards: study with a flip, space to flip and 1–4 to rate. Spaced repetition (FSRS) schedules every card, and due cards show up in your Learning Feed. Edit the deck as a table, generate 10 more, import CSV, export to Anki or CSV.
- Quizzes: multiple choice, multi-select, true/false, numeric and short answers graded by AI with partial credit. Optional timer per quiz or per question (warning at 1 minute, auto-submit at 0). Results show explanations with source pages and your weak topics, each with a one-click review lesson.
- Study plans: a day-by-day plan around your exam dates and hours per weekday, in list or week view. Tick tasks off, start them in one click, export to your calendar (.ics); missed tasks move to the next free days automatically.
- Find my blind spots: compare your notes with slides, textbooks or past papers to get missed topics, contradictions and shaky spots, with Review, Add to flashcards and Mark known on every row.
- Save any answer as a summary, study notes or practice questions; practice questions turn into a quiz in one click.
- Diagrams and function plots now render right in chat, with "Open on whiteboard".
- PDF walkthroughs: "Turn into flashcards" works now. Data export includes your materials and flashcards.

## [0.9.0] - 2026-11-26

- Whiteboard lessons follow a clear flow for every keypoint: a heading, a few handwritten lines with highlights and underlines, a slide from your files with its source page, a diagram when it helps, then a quick check written right on the board.
- The lesson opens by restating where you are (first time, test coming up) and the questions it will answer, and ends with a recap and one-click flashcards, a 5-question quiz or your notes.
- A keypoint tracker beside the board shows what's done and what's next. Click a keypoint to skip ahead or go back.
- The board follows the tutor as it writes. Scroll back any time and tap "Follow tutor" to catch up. Zoom from 50% to 200% and flip between board pages.
- Share and export: save your notes as JPG or PDF (this page or all pages), download the transcript as Markdown or text, and once the lesson ends, share a read-only replay link you can revoke at any time.
- Replays play the board back with captions, a scrubber with keypoint markers and speed control.
- Choose a handwriting or standard board font, and open diagrams full screen with zoom and a replay of the drawing.
- First time on the whiteboard? A 30-second tour shows you the controls. Replay it from session settings, or try it on the sample lesson.

## [0.8.0] - 2026-11-25

- PDF walkthroughs go page by page: Lumi greets you, gives a roadmap, then explains each page with colour-coded highlights, a handwritten summary note in the margin, the key line circled, and a quick check.
- Turn pages yourself (arrows or type a page number) and Lumi follows: it explains the next page, or asks if you want it to cover the page you jumped to.
- Long decks: Lumi asks which pages your exam covers and focuses there. Title and blank pages get a quick mention instead of a full explanation.
- Session settings: voice, speed, handwriting or standard notes, auto-advance, how often to quiz you, captions and background dots.
- Download the original file, an annotated PDF with all the highlights and notes, or the transcript.
- Zoom from 50% to 200% with sharp pages and the annotations staying in place.
- Scanned PDFs can now be highlighted too.
- Report a problem straight from the session.

## [0.7.0] - 2026-11-25

- Lessons come alive: enter a session and Lumi talks you through it, highlighting, circling and writing notes on your slides, or writing, drawing diagrams and equations on the whiteboard, all in sync with the voice.
- Live captions follow every word, and the conversation panel logs what was said and drawn.
- Interrupt any time by talking or typing: Lumi stops within a moment, answers you, then picks up where it left off. Say "next", "go back", "skip", "slower" or "repeat that" to steer.
- Quick checks appear under the captions. Click, type or say your answer.
- A free, private voice runs right in your browser (Kokoro), with six personas and 0.5× to 3× speed. Listening runs in your browser too (Whisper), with push-to-talk or always-listening.
- Leave and come back: the board, transcript and your place in the lesson are saved.

## [0.6.0] - 2026-11-25

- Your files now become a real knowledge base: PDFs, slides, Word docs, notes, images, audio and video are read page by page, summarised and indexed in the background, with live progress on each file.
- Scanned PDFs and photos of notes are read with your vision model; lectures (audio and video) are transcribed with timestamps.
- Lumi can find the exact page across all your files and cites it; click a citation to open the file at that page.
- New Files page: subjects (folders), search, bulk move/delete, retry, and a file viewer with page thumbnails, the summary and the outline.
- Choose what Lumi searches from the composer: off, all files, or one subject.
- Connect Canvas in Settings › Integrations and import course files straight from the composer.
- "Re-index now" in Settings › Models rebuilds your search index after changing the embedding model.

## [0.5.0] - 2026-11-25

- Lumi answers! Replies stream in with live steps: recalling memory, loading skills, reading your files, searching, thinking.
- Lumi reads your PDFs and text notes and cites pages, and can search the web (with a Tavily or Brave key), showing sources you can click.
- When the right approach depends on you, Lumi asks a quick question first, and continues once you answer.
- Lumi can plan a whiteboard lesson or a PDF walkthrough and hand you a session card.
- Every reply has Copy, Listen, 👍 / 👎 and Regenerate. Turn on 🎧 voice mode to hear answers and reply by voice.
- Conversations get a title automatically, a language switch, Markdown/PDF export, and public read-only links you can revoke.
- Stop a reply at any time; reloading the page keeps the full timeline.

## [0.4.0] - 2026-11-25

- A new Home: the greeting changes each visit and the composer suggests example prompts as you go.
- Attach files (PDF, PPTX, DOCX, TXT/MD, PNG/JPG, MP3/M4A, up to 100 MB) with upload progress, or pick from files you've uploaded before.
- Tools menu: start a whiteboard session, cheatsheet, study planner, flashcards or quiz. Your choice shows as a chip.
- Dictate with your voice, choose Fast, Normal or Deep, and pick a teaching style: Intuitive, Step-by-step, Rigorous, ELI5 or Exam-focused.
- Skill chips for one-click starts, including "Find my blind spots".
- Craft Courses: name a topic, level, course type and hours per week to queue a course.
- "Latest stuff to learn": fresh science and tech headlines; click one and Lumi explains it.

## [0.3.0] - 2026-11-25

- Settings, rebuilt: General, AI Providers & Keys, Models, Voice, Integrations, Notifications, Usage, Data and About.
- Connect Mistral, Gemini, Groq, OpenAI, Anthropic, OpenRouter, Ollama, any OpenAI-compatible server, ElevenLabs, Tavily or Brave. Test a key, see its models, then save it encrypted.
- Pick a model for each task (main, fast, vision, embeddings, voice, listening). Anything left on Default uses the free Mistral setup.
- A usage meter instead of credits: calls, tokens and estimated cost for today, 7 and 30 days, by task and by model, with an optional daily budget warning.
- Theme can follow your system. New accessibility options: reduce motion, caption size, high-contrast highlights and a dyslexia-friendly font.
- Upload an avatar, export all your data as a ZIP, clear memory, or delete your account with a 7-day grace period.

## [0.2.0] - 2026-11-25

- New app shell: a collapsible sidebar (remembers its state), Recent Activities with rename, pin and delete, and a "More" menu.
- The header model chip now shows your real provider and key status, with a quick model switcher (Fast, Normal or Deep mode).
- Language popover, notification inbox, feedback form and a fuller profile menu (theme, dot grid, whiteboard tutorial, replay tour).
- Home's right rail: tip of the day and project updates, each dismissible.
- Keyboard shortcuts: press `?` to see them.
- System check at Toolbox › Diagnostics, plus friendlier 404, error and offline pages.
- Lantern can be installed as an app (PWA) and keeps flashcards available offline.

## [0.1.0] - 2026-11-19

- Sign in with Google or email, with email verification and password reset.
- Onboarding: pick a language, a short intro, then connect your own AI provider (keys are encrypted on the server).
- A guided tour of Home, replayable from the profile menu.
- Live service status on the sign-in page.
