import ThemeToggle from "@/components/ThemeToggle";
import Link from "next/link";

export default function WhiteboardScreen() {
  return (
    <div className="ln-root" style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <div className="sess">
        <section className="stage ln-dots" aria-label="Whiteboard">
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
              <Link className="ln-iconbtn" href="/c/demo" aria-label="Leave session" data-tour="close">
                <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </Link>
              <span className="ln-titlepill" data-tour="title">
                <span className="ln-audiobars" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                The two gulfs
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
                <span style={{ fontSize: "13px", padding: "0 4px" }} data-tour="zoom">
                  100%
                </span>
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
                <button aria-label="Share" data-tour="share">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
                  </svg>
                </button>
                <button aria-label="Session settings" data-tour="settings">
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
              <div className="ln-toolbar" data-tour="pages">
                <button aria-label="Previous page">‹</button>
                <span style={{ fontSize: "13px", padding: "0 6px" }}>1 / 3</span>
                <button aria-label="Next page">›</button>
              </div>
            </div>
          </div>{" "}
          <div
            style={{ flex: "1", display: "flex", gap: "24px", alignItems: "flex-start", flexWrap: "wrap" }}
          >
            <article
              className="ln-board"
              style={{ flex: "999 1 560px", minWidth: "0", minHeight: "560px", boxSizing: "border-box" }}
            >
              <div
                className="ln-hand"
                style={{ fontSize: "34px", lineHeight: "40px", fontWeight: "700", color: "var(--pen-green)" }}
              >
                <span className="ln-hl ln-hl--yellow">{"Today's lesson"}</span>
              </div>{" "}
              <div
                className="ln-hand"
                style={{
                  fontSize: "30px",
                  lineHeight: "38px",
                  fontWeight: "600",
                  margin: "4px 0 14px",
                  color: "var(--pen-ink)",
                }}
              >
                {"The Gulfs of Execution & Evaluation"}
              </div>{" "}
              <div className="ln-handbody" style={{ color: "var(--pen-ink)" }}>
                {"• "}
                <b>Execution</b>
                {" = turning a goal into actions the system accepts"}
              </div>{" "}
              <div className="ln-handbody" style={{ color: "var(--pen-ink)" }}>
                {"• "}
                <b>Evaluation</b>
                {" = reading the system's state to see if the goal was met"}
              </div>{" "}
              <div className="ln-handbody" style={{ color: "var(--pen-ink)" }}>
                {"• Good design keeps both gulfs "}
                <span style={{ position: "relative", display: "inline-block", padding: "0 6px" }}>
                  small
                  <svg
                    viewBox="0 0 100 40"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      left: "-8px",
                      top: "-4px",
                      width: "calc(100% + 16px)",
                      height: "calc(100% + 8px)",
                      overflow: "visible",
                    }}
                  >
                    <path
                      d="M8 22 C 6 6, 90 2, 94 18 C 98 34, 20 40, 6 26 C 2 20, 12 10, 26 8"
                      style={{
                        fill: "none",
                        stroke: "var(--pen-red)",
                        strokeWidth: "2.2",
                        strokeLinecap: "round",
                      }}
                    />
                  </svg>
                </span>
              </div>{" "}
              <div
                style={{
                  display: "flex",
                  gap: "40px",
                  marginTop: "28px",
                  alignItems: "flex-start",
                  flexWrap: "wrap",
                }}
              >
                <figure className="ln-snippet" style={{ margin: "0", width: "210px" }}>
                  <div
                    style={{
                      height: "84px",
                      borderRadius: "4px",
                      background: "var(--surface-muted)",
                      display: "grid",
                      placeItems: "center",
                      color: "var(--ink-3)",
                      fontSize: "12px",
                    }}
                  >
                    slide 1 snippet
                  </div>
                  <figcaption
                    className="ln-handbody"
                    style={{ fontSize: "14px", lineHeight: "20px", marginTop: "6px", color: "var(--ink-2)" }}
                  >
                    Source: HCI_Lecture4.pdf · page 1
                  </figcaption>
                </figure>{" "}
                <div className="ln-handbody" style={{ fontSize: "18px", color: "var(--pen-ink)" }}>
                  <div style={{ display: "flex", gap: "14px", alignItems: "center", flexWrap: "wrap" }}>
                    <span
                      style={{ border: "2px solid var(--pen-ink)", borderRadius: "8px", padding: "2px 14px" }}
                    >
                      User
                    </span>
                    <span style={{ color: "var(--pen-red)" }}>Gulf of Execution →</span>
                    <span
                      style={{ border: "2px solid var(--pen-ink)", borderRadius: "8px", padding: "2px 14px" }}
                    >
                      System
                    </span>
                  </div>{" "}
                  <div style={{ color: "var(--pen-green)", paddingLeft: "76px" }}>← Gulf of Evaluation</div>{" "}
                  <div style={{ display: "flex", gap: "12px", paddingLeft: "40px" }}>
                    <span style={{ background: "var(--hl-pink)", borderRadius: "6px", padding: "0 10px" }}>
                      How do I do it?
                    </span>
                    <span style={{ background: "var(--hl-green)", borderRadius: "6px", padding: "0 10px" }}>
                      Did it work?
                    </span>
                  </div>
                </div>
              </div>
            </article>{" "}
            <div className="ln-keypoints" style={{ flex: "0 0 auto", paddingTop: "8px" }}>
              <div className="ln-label" style={{ marginBottom: "4px" }}>
                Class Keypoints 1/5
              </div>{" "}
              <div className="ln-kp ln-kp--done">
                {"What interaction is "}
                <span className="ln-kp__node">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="10" height="10" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
              </div>{" "}
              <div className="ln-kp ln-kp--current">
                {"The two gulfs "}
                <span className="ln-kp__node" />
              </div>{" "}
              <div className="ln-kp">
                {"Seven principles "}
                <span className="ln-kp__node" />
              </div>{" "}
              <div className="ln-kp">
                {"Feedback loops "}
                <span className="ln-kp__node" />
              </div>{" "}
              <div className="ln-kp">
                {"Quick check "}
                <span className="ln-kp__node" />
              </div>
            </div>
          </div>{" "}
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <p className="ln-captions" style={{ margin: "0 auto" }}>
              {"Think of the gulf of "}
              <b>evaluation</b>
              {" as the question you ask right after clicking: did that actually work?"}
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
                <button className="ln-iconbtn" aria-label="Lesson outline" data-tour="outline">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="m12 2 10 5-10 5L2 7z" />
                    <path d="m2 17 10 5 10-5M2 12l10 5 10-5" />
                  </svg>
                </button>
                <button className="ln-iconbtn" aria-label="Speaker on" data-tour="mute">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M3 12h2M7 8v8M11 5v14M15 8v8M19 11v2" />
                  </svg>
                </button>
              </div>
              <span />
            </div>
          </div>
        </section>
        <aside className="panel" aria-label="Chat history">
          <div className="panel-head">
            <span>Chat history</span>
            <button className="ln-btn ln-btn--ghost ln-btn--sm" aria-label="Close panel" data-tour="panel">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="panel-body">
            <div className="log" style={{ color: "var(--ink)" }}>
              <svg className="ln-icon" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
              </svg>
              {" Today's lesson"}
            </div>{" "}
            <p style={{ margin: "0" }}>
              {"Today we're looking at two gaps every interface has to bridge. Norman calls them gulfs."}
            </p>{" "}
            <p style={{ margin: "0" }}>
              {"The "}
              <b>gulf of execution</b>
              {' is the distance between what you want and what the system lets you do. "How do I do it?"'}
            </p>{" "}
            <p style={{ margin: "0" }}>
              {"The "}
              <b>gulf of evaluation</b>
              {' runs the other way: can you tell whether it worked? "Did it work?"'}
            </p>{" "}
            <div className="log">
              <svg className="ln-icon" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                <ellipse cx="12" cy="12" rx="9" ry="7" />
              </svg>
              {" Circle · feedback"}
            </div>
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
            <button className="ln-iconbtn ln-iconbtn--sm" aria-label="Mute microphone" data-tour="mic">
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
