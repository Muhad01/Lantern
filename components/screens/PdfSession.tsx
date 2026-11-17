import ThemeToggle from "@/components/ThemeToggle";
import Link from "next/link";

export default function PdfSessionScreen() {
  return (
    <div className="ln-root" style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <div className="sess">
        <section className="stage ln-dots" aria-label="Slide walkthrough">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <Link className="ln-iconbtn" href="/c/demo" aria-label="Leave session">
                <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </Link>
              <span className="ln-titlepill">
                <span className="ln-audiobars" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                HCI Lecture 4 · Interaction
              </span>
            </div>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <ThemeToggle variant="toolbar" />
              <div className="ln-toolbar">
                <button aria-label="Zoom out">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M5 12h14" />
                  </svg>
                </button>
                <span style={{ fontSize: "13px", padding: "0 4px" }}>102%</span>
                <button aria-label="Zoom in">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
                <span className="sep" />
                <button aria-label="Recenter">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <circle cx="12" cy="12" r="8" />
                    <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
                  </svg>
                </button>
                <button aria-label="Download">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M12 3v12M6 11l6 6 6-6M4 21h16" />
                  </svg>
                </button>
                <button aria-label="Share">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
                  </svg>
                </button>
                <button aria-label="Session settings">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
                  </svg>
                </button>
                <button aria-label="Report a problem">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M4 22V4M4 4h13l-2 4 2 4H4" />
                  </svg>
                </button>
              </div>
            </div>
          </div>{" "}
          <div
            style={{
              flex: "1",
              display: "flex",
              gap: "0",
              alignItems: "flex-start",
              justifyContent: "center",
              padding: "8px 0",
            }}
          >
            <article className="slide" style={{ flex: "0 1 640px", minWidth: "0" }}>
              <div className="ln-label" style={{ marginBottom: "8px" }}>
                Lecture 4 · Slide 3
              </div>{" "}
              <h2 style={{ margin: "0 0 16px", fontSize: "28px", lineHeight: "34px" }}>
                What is interaction?
              </h2>{" "}
              <p style={{ margin: "0 0 16px", fontSize: "17px", lineHeight: "28px" }}>
                {"Interaction is "}
                <span className="ln-hl ln-hl--green">a dialogue between a human and a computer</span>, carried
                out through the interface.
              </p>{" "}
              <ul style={{ margin: "0", paddingLeft: "20px", fontSize: "16px", lineHeight: "30px" }}>
                <li>
                  {"The user forms a goal and "}
                  <span className="ln-hl ln-hl--yellow">translates it into actions the system accepts</span>
                </li>{" "}
                <li>The system changes state and presents the result</li>{" "}
                <li style={{ listStyle: "none", marginLeft: "-20px" }}>
                  <span
                    style={{
                      display: "inline-block",
                      padding: "4px 18px",
                      border: "2px solid var(--pen-red)",
                      borderRadius: "50%",
                      transform: "rotate(-1.5deg)",
                    }}
                  >
                    The user evaluates whether the goal was met
                  </span>
                </li>
              </ul>
            </article>{" "}
            <div style={{ flex: "0 1 230px", position: "relative", padding: "84px 0 0 36px" }}>
              <svg
                viewBox="0 0 60 120"
                width="60"
                height="120"
                aria-hidden="true"
                style={{ position: "absolute", left: "-24px", top: "96px" }}
              >
                <path
                  d="M0 8 C 30 8, 20 80, 56 100"
                  style={{ fill: "none", stroke: "var(--accent)", strokeWidth: "2", strokeLinecap: "round" }}
                />
                <circle cx="2" cy="8" r="4" style={{ fill: "var(--accent)" }} />
              </svg>{" "}
              <div
                className="ln-handbody"
                style={{ color: "var(--pen-ink)", fontSize: "19px", lineHeight: "28px" }}
              >
                Interaction = dialogue
                <br />
                {"between human & computer"}
                <br />
                <br />
                Input: user → system
                <br />
                Output: system → user
              </div>
            </div>
          </div>{" "}
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <p className="ln-captions" style={{ margin: "0 auto" }}>
              {"The user forms a goal, then "}
              <b>translates</b>
              {
                " it into something the system understands. That gap is what we'll call the gulf of execution."
              }
            </p>
            <div className="ln-quick">
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "center" }}>
                <button className="ln-chip">The user acts</button>
                <button className="ln-chip">The system responds</button>
                <button className="ln-chip">The user decides next</button>
              </div>
              <span className="ln-muted" style={{ fontSize: "13px" }}>
                Click an answer, type, or just say it
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", gap: "8px" }}>
                <button className="ln-iconbtn" aria-label="Lesson outline">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="m12 2 10 5-10 5L2 7z" />
                    <path d="m2 17 10 5 10-5M2 12l10 5 10-5" />
                  </svg>
                </button>
                <button className="ln-iconbtn" aria-label="Speaker on">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 11v2" />
                  </svg>
                </button>
              </div>
              <div className="ln-toolbar">
                <button aria-label="Previous page">‹</button>
                <span style={{ fontSize: "13px", padding: "0 6px", whiteSpace: "nowrap" }}>3 / 76</span>
                <button aria-label="Next page">›</button>
              </div>
            </div>
          </div>
        </section>
        <aside className="panel" aria-label="Conversation">
          <div className="panel-head">
            <span>Conversation</span>
            <button className="ln-btn ln-btn--ghost ln-btn--sm" aria-label="Close panel">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="panel-body">
            <p style={{ margin: "0" }}>
              {
                "Let's start with the core idea on this slide. Interaction is a dialogue: you say something to the computer, and it answers."
              }
            </p>{" "}
            <div className="log">
              <svg className="ln-icon" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
              </svg>
              {" Highlight · p.3"}
            </div>{" "}
            <p style={{ margin: "0" }}>
              {
                "Look at the definition I've marked in green. Every input you give is half of that dialogue; the output is the other half."
              }
            </p>{" "}
            <div className="bubble-user">next slide</div>{" "}
            <div className="log">
              <svg className="ln-icon" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                <ellipse cx="12" cy="12" rx="9" ry="7" />
              </svg>
              {" Circle · p.3"}
            </div>
            <div className="log">
              <svg className="ln-icon" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" />
              </svg>
              {" Quick check"}
            </div>{" "}
            <p style={{ margin: "0" }}>Before we move on: in a dialogue, what comes right after you act?</p>
            <div className="log" style={{ fontSize: "13px", color: "var(--ink-2)" }}>
              <span aria-hidden="true" style={{ letterSpacing: "2px" }}>
                •••
              </span>
              {" Tutor is explaining"}
            </div>
          </div>
          <div className="panel-foot">
            <button className="ln-iconbtn ln-iconbtn--sm" aria-label="Attach">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </button>
            <label style={{ flex: "1" }}>
              <span style={{ position: "absolute", left: "-9999px" }}>Ask anything</span>
              <input className="ln-input" placeholder="Ask anything…" style={{ height: "36px" }} />
            </label>
            <button className="ln-iconbtn ln-iconbtn--sm" aria-label="Mute microphone">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
              </svg>
            </button>
            <button className="ln-iconbtn ln-iconbtn--sm" aria-label="Pause">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M8 5v14M16 5v14" />
              </svg>
            </button>
            <button className="ln-iconbtn ln-iconbtn--sm ln-iconbtn--stop" aria-label="Stop session">
              <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
