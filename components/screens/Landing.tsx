import Link from "next/link";
import type { ReactNode } from "react";
import ThemeToggle from "@/components/ThemeToggle";
import { LanternMark, Lumi } from "@/components/Brand";
import { LINKS as PROJECT } from "@/lib/shared/links";

// Set NEXT_PUBLIC_REPO_URL / NEXT_PUBLIC_DOCS_URL in .env.local; "#" until then.
const LINKS = { github: PROJECT.repo ?? "#", docs: PROJECT.docs ?? "#", issues: PROJECT.issues ?? "#" };

const Icon = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg className="ln-icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    {children}
  </svg>
);
const Arrow = () => (
  <Icon size={16}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Icon>
);
const Check = () => (
  <Icon size={16}>
    <path d="M20 6 9 17l-5-5" />
  </Icon>
);

const FEATURES = [
  {
    href: "/pdf-session",
    title: "PDF walkthroughs",
    body: "Lumi goes through your slides page by page, out loud, highlighting and circling as it explains.",
    icon: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </>
    ),
  },
  {
    href: "/whiteboard",
    title: "Whiteboard lessons",
    body: "Any topic becomes a handwritten lesson with keypoints, diagrams and quick checks you can answer by voice.",
    icon: (
      <>
        <rect x="3" y="4" width="18" height="13" rx="2" />
        <path d="M8 21h8M12 17v4" />
      </>
    ),
  },
  {
    href: "/flashcards",
    title: "Study tools",
    body: "Cheatsheets, flashcards with spaced repetition, quizzes and a study planner, all made from your own files.",
    icon: (
      <>
        <rect x="3" y="5" width="14" height="14" rx="2" />
        <path d="M7 3h12a2 2 0 0 1 2 2v12" />
      </>
    ),
  },
  {
    href: "/courses",
    title: "Courses",
    body: "Craft a full course for anything you want to master, or pick one up from the community marketplace.",
    icon: (
      <>
        <path d="m12 2 10 5-10 5L2 7z" />
        <path d="m2 17 10 5 10-5M2 12l10 5 10-5" />
      </>
    ),
  },
  {
    href: "/feed",
    title: "A proactive feed",
    body: "Lantern plans ahead: it tracks deadlines, reminds you and prepares review material before you ask.",
    icon: (
      <>
        <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" />
        <circle cx="5" cy="19" r="1" />
      </>
    ),
  },
  {
    href: "/report",
    title: "Blind-spot reports",
    body: "See which topics you keep missing and jump straight into a lesson that fills the gap.",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1" />
      </>
    ),
  },
];

const PROVIDERS = ["Mistral", "Gemini", "Groq", "OpenRouter", "Ollama", "OpenAI", "Anthropic"];

const STEPS = [
  {
    n: "1",
    title: "Add your files",
    body: "Upload lecture PDFs, slides and notes. Lantern reads them and cites the page for everything it says.",
  },
  {
    n: "2",
    title: "Pick how to learn",
    body: "Ask a question, start a slide walkthrough, open a whiteboard lesson or build a course.",
  },
  {
    n: "3",
    title: "Check and review",
    body: "Answer quick checks, review flashcards on schedule and let the feed line up what comes next.",
  },
];

const PRINCIPLES = [
  {
    title: "Teach, don't just answer",
    body: "Explain, check, adapt. Guided learning is the default, not answer dumping.",
  },
  {
    title: "Your files are the curriculum",
    body: "Every lesson is grounded in your uploads, with page citations.",
  },
  {
    title: "A transparent agent",
    body: "You see each step Lumi takes: reading a file, loading a skill, thinking.",
  },
  { title: "Open and free", body: "No paid plans, no credits. Bring your own key or run models locally." },
];

const MODES = [
  {
    title: "Self-host",
    body: "Run it for yourself. Keys live in .env and Supabase runs locally with docker compose up.",
    code: "docker compose up",
  },
  {
    title: "Fully local",
    body: "Ollama for the model, Whisper for speech-to-text and on-device voices. Nothing leaves your machine.",
    code: "ollama + whisper",
  },
  {
    title: "Hosted instance",
    body: "Share one instance with classmates. Each person stores their own encrypted keys in Settings.",
    code: "Settings → AI Providers",
  },
];

export default function LandingScreen() {
  return (
    <div className="ln-root lp">
      <header className="lp-nav">
        <Link className="plain lp-brand" href="/">
          <LanternMark size={26} />
          <b>Lantern</b>
        </Link>
        <nav className="lp-links" aria-label="Sections">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href="#open-source">Open source</a>
        </nav>
        <div className="lp-nav-actions">
          <ThemeToggle />
          <Link className="ln-btn ln-btn--ghost ln-btn--sm" href="/signin">
            Sign in
          </Link>
          <Link className="ln-btn ln-btn--primary ln-btn--sm" href="/signin">
            Get started
          </Link>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="lp-hero ln-dots">
          <div className="lp-hero-copy">
            <span className="ln-badge ln-badge--accent">Free and open source</span>
            <h1 className="lp-display">
              Learn anything from <span className="lp-mark">your own notes</span>, out loud and on the board.
            </h1>
            <p className="lp-lead">
              Lantern is an AI study companion that teaches from your lecture files. It walks through your
              slides with voice and highlights, runs whiteboard lessons and makes study materials. Bring your
              own API key, or run it fully local.
            </p>
            <div className="ln-row">
              <Link className="ln-btn ln-btn--primary" href="/signin" style={{ height: 44 }}>
                Get started <Arrow />
              </Link>
              <a className="ln-btn ln-btn--secondary" href={LINKS.github} style={{ height: 44 }}>
                <Icon size={18}>
                  <path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" />
                </Icon>
                Self-host from GitHub
              </a>
            </div>
            <ul className="lp-ticks">
              <li>
                <Check /> No paid plans or credits
              </li>
              <li>
                <Check /> Works with a free Mistral key
              </li>
              <li>
                <Check /> Voice runs in your browser
              </li>
            </ul>
          </div>

          <div className="lp-hero-visual" aria-label="Preview of a whiteboard lesson" role="img">
            <div className="ln-titlepill lp-float-pill">
              <span className="ln-audiobars" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              The two gulfs
            </div>
            <div className="ln-board lp-board">
              <div className="ln-hand lp-board-title">
                <span className="ln-hl ln-hl--green ln-pen-green">Today&apos;s lesson</span>
              </div>
              <div className="ln-hand lp-board-sub">The Gulfs of Execution &amp; Evaluation</div>
              <div className="ln-handbody">
                · <b>Execution</b> = turning a goal into <span className="ln-hl ln-hl--yellow">actions</span>
                <br />· <b>Evaluation</b> = reading the system&apos;s state
                <br />· Good design keeps both gulfs <span className="lp-circle ln-pen-red">small</span>
              </div>
              <div className="lp-board-diagram ln-hand">
                <span className="lp-box">User</span>
                <span className="ln-pen-red">execution →</span>
                <span className="lp-box">System</span>
              </div>
            </div>
            <p className="ln-captions lp-captions">
              Every action you take is one half of a <b>dialogue</b>.
            </p>
            <div className="lp-lumi">
              <Lumi width={64} float wave />
            </div>
          </div>
        </section>

        {/* Providers */}
        <section className="lp-providers" aria-label="Supported AI providers">
          <span className="ln-label">Bring your own AI</span>
          <div className="ln-row" style={{ justifyContent: "center" }}>
            {PROVIDERS.map((p) => (
              <span key={p} className="ln-chip ln-chip--muted" style={{ cursor: "default" }}>
                {p}
                {p === "Mistral" && <span className="ln-badge ln-badge--accent">Default</span>}
                {p === "Ollama" && <span className="ln-badge ln-badge--neutral">Local</span>}
              </span>
            ))}
          </div>
        </section>

        {/* Features */}
        <section id="features" className="lp-section">
          <div className="lp-head">
            <span className="ln-label">Features</span>
            <h2 className="lp-title">A tutor, a whiteboard and a study desk in one</h2>
            <p className="lp-sub">Everything is unlocked. Everything is grounded in what you upload.</p>
          </div>
          <div className="lp-grid3">
            {FEATURES.map((f) => (
              <Link key={f.title} href={f.href} className="plain ln-card lp-feature">
                <span className="ln-tile">
                  <Icon size={22}>{f.icon}</Icon>
                </span>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <span className="lp-more">
                  See it <Arrow />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="lp-section lp-band">
          <div className="lp-head">
            <span className="ln-label">How it works</span>
            <h2 className="lp-title">From lecture file to lesson in three steps</h2>
          </div>
          <ol className="lp-steps">
            {STEPS.map((s) => (
              <li key={s.n}>
                <span className="lp-step-n ln-hand">{s.n}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Principles */}
        <section className="lp-section">
          <div className="lp-head">
            <span className="ln-label">Principles</span>
            <h2 className="lp-title">Built to teach, not to upsell</h2>
          </div>
          <div className="lp-grid4">
            {PRINCIPLES.map((p) => (
              <div key={p.title} className="lp-principle">
                <span className="ln-dot ln-dot--accent" />
                <h3>{p.title}</h3>
                <p>{p.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Open source */}
        <section id="open-source" className="lp-section">
          <div className="lp-head">
            <span className="ln-label">Open source</span>
            <h2 className="lp-title">Run it your way</h2>
            <p className="lp-sub">Next.js, Supabase and the Vercel AI SDK. Fork it, host it, change it.</p>
          </div>
          <div className="lp-grid3">
            {MODES.map((m) => (
              <div key={m.title} className="ln-card lp-mode">
                <h3>{m.title}</h3>
                <p>{m.body}</p>
                <code className="ln-skillpill">{m.code}</code>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="lp-section">
          <div className="lp-cta">
            <Lumi width={56} float />
            <h2>Bring your slides. Lantern brings the lesson.</h2>
            <p>Sign in, connect a provider and drop in your first lecture file.</p>
            <div className="ln-row" style={{ justifyContent: "center" }}>
              <Link className="ln-btn ln-btn--primary" href="/signin" style={{ height: 44 }}>
                Get started <Arrow />
              </Link>
              <Link className="ln-btn lp-btn-onink" href="/home" style={{ height: 44 }}>
                Explore the app
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span className="lp-brand">
          <LanternMark size={20} />
          <b>Lantern</b>
          <span className="ln-muted">· free and open source</span>
        </span>
        <nav className="ln-row" aria-label="Project links">
          <a href={LINKS.github}>GitHub</a>
          <a href={LINKS.docs}>Docs</a>
          <a href={LINKS.issues}>Report an issue</a>
        </nav>
      </footer>
    </div>
  );
}
