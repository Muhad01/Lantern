import Link from "next/link";

export default function ChatScreen() {
  return (
    <>
      {" "}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "0 32px",
        }}
      >
        <b>HCI Lecture 4 walkthrough</b>
        <span style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button className="ln-iconbtn ln-iconbtn--sm" aria-label="Share or export">
            <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" />
            </svg>
          </button>
          <Link href="/c/demo" style={{ fontSize: "13px", color: "var(--ink-2)" }}>
            Report issue
          </Link>
        </span>
      </div>{" "}
      <div style={{ flex: "1", display: "flex", justifyContent: "center", padding: "24px 24px 0" }}>
        <div
          style={{
            width: "100%",
            maxWidth: "760px",
            display: "flex",
            flexDirection: "column",
            gap: "20px",
          }}
        >
          <div
            style={{
              alignSelf: "flex-end",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: "8px",
            }}
          >
            <div className="ln-file">
              <div className="ln-file__tile ln-file__tile--pdf">PDF</div>
              <div className="ln-file__body">
                <div className="ln-file__name">HCI_Lecture4.pdf</div>
                <div className="ln-file__meta">PDF · 2.4 MB</div>
              </div>
            </div>
            <div className="bubble-user" style={{ maxWidth: "460px" }}>
              Turn this lecture into a whiteboard lesson. I have a test on Thursday.
            </div>
          </div>{" "}
          <div className="ln-steps">
            <div className="ln-step">
              <span className="ok">
                <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              {" Recalling memory"}
            </div>{" "}
            <div className="ln-step__nest">
              {'Retrieved: you marked "Gulf of Evaluation" as shaky last week'}
            </div>{" "}
            <div className="ln-step">
              <span className="ok">
                <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              {" Loading skills "}
              <span className="ln-skillpill">whiteboard-session</span>{" "}
              <span className="ln-skillpill">document-reading</span>
            </div>{" "}
            <div className="ln-step">
              <span className="ok">
                <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              {" Read 1 file"}
            </div>{" "}
            <div className="ln-step">
              <span className="ok">
                <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              {" Thinking"}
            </div>
          </div>{" "}
          <div className="ln-clarify" style={{ maxWidth: "none" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", flexWrap: "wrap" }}>
              <span className="ln-clarify__q">How deep should this lesson go?</span>
              <span style={{ display: "flex", gap: "6px" }}>
                <span className="ln-badge ln-badge--neutral">Single choice</span>
                <button className="ln-badge ln-badge--neutral" style={{ border: "0", cursor: "pointer" }}>
                  Skip
                </button>
              </span>
            </div>{" "}
            <div
              role="radiogroup"
              aria-label="Lesson depth"
              style={{ display: "flex", flexDirection: "column", gap: "8px" }}
            >
              <button className="ln-option" role="radio" aria-checked="false">
                Quick overview, 5 minutes
              </button>{" "}
              <button className="ln-option" role="radio" aria-checked="true">
                {"Page by page, about 10 minutes "}
                <span>
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
              </button>{" "}
              <button className="ln-option" role="radio" aria-checked="false">
                Exam prep with quick checks
              </button>{" "}
              <label>
                <span style={{ position: "absolute", left: "-9999px" }}>Other</span>
                <input className="ln-input" placeholder="Other…" />
              </label>
            </div>{" "}
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button className="ln-btn ln-btn--primary">Submit</button>
            </div>
          </div>{" "}
          <div className="ln-steps">
            <div className="ln-step">
              <span className="ok">
                <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              {" Creating whiteboard session "}
              <span className="ln-muted">31s</span>
            </div>
          </div>{" "}
          <p style={{ margin: "0", fontSize: "15px", lineHeight: "24px" }}>
            {
              "Your lesson is ready. We'll go through the two gulfs page by page, and I'll stop twice to check you've got it before Thursday."
            }
          </p>{" "}
          <div className="ln-session" style={{ flexWrap: "wrap" }}>
            <div className="ln-session__card" style={{ width: "auto", flex: "1 1 380px", maxWidth: "460px" }}>
              <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                <div className="ln-tile">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="13" rx="2" />
                    <path d="M8 21h8M12 17v4" />
                  </svg>
                </div>
                <div>
                  <div style={{ fontWeight: "600", fontSize: "16px" }}>
                    The Gulfs of Execution and Evaluation
                  </div>
                  <span className="ln-badge ln-badge--accent">Whiteboard session</span>
                </div>
              </div>{" "}
              <p className="ln-muted" style={{ margin: "0" }}>
                A 10-minute board lesson built from HCI_Lecture4.pdf, with two quick checks along the way.
              </p>{" "}
              <div style={{ display: "flex", gap: "6px" }}>
                <span className="ln-chip ln-chip--muted" style={{ height: "26px" }}>
                  HCI
                </span>
                <span className="ln-chip ln-chip--muted" style={{ height: "26px" }}>
                  Norman
                </span>
                <span className="ln-chip ln-chip--muted" style={{ height: "26px" }}>
                  10 min
                </span>
              </div>{" "}
              <div>
                <Link className="ln-btn ln-btn--primary" href="/whiteboard/demo">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="m7 4 13 8-13 8z" />
                  </svg>
                  {" Enter session"}
                </Link>
              </div>
            </div>{" "}
            <div className="ln-outline-mini">
              <b>Lesson outline</b>
              <br />
              1. The two gulfs
              <br />
              2. Seven principles
              <br />
              3. Feedback loops
              <br />
              4. Quick check
            </div>
          </div>{" "}
          <div style={{ display: "flex", gap: "2px", color: "var(--ink-2)" }}>
            <button className="ln-btn ln-btn--ghost ln-btn--sm" aria-label="Copy">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="m12 2 10 5-10 5L2 7z" />
                <path d="m2 17 10 5 10-5M2 12l10 5 10-5" />
              </svg>
            </button>
            <button className="ln-btn ln-btn--ghost ln-btn--sm" aria-label="Good response">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M12 19V5M6 11l6-6 6 6" />
              </svg>
            </button>
            <button
              className="ln-btn ln-btn--ghost ln-btn--sm"
              aria-label="Bad response"
              style={{ transform: "rotate(180deg)" }}
            >
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M12 19V5M6 11l6-6 6 6" />
              </svg>
            </button>
            <button className="ln-btn ln-btn--ghost ln-btn--sm" aria-label="Regenerate">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5" />
              </svg>
            </button>
            <button className="ln-btn ln-btn--ghost ln-btn--sm">
              <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <path d="m7 4 13 8-13 8z" />
              </svg>
              {" Listen"}
            </button>
          </div>{" "}
          <div style={{ position: "sticky", bottom: "0", padding: "12px 0 24px", background: "var(--bg)" }}>
            <div className="ln-composer" style={{ minHeight: "0" }}>
              <label style={{ display: "flex" }}>
                <span style={{ position: "absolute", left: "-9999px" }}>Message</span>
                <textarea rows={1} placeholder="Ask a follow-up…" />
              </label>
              <div className="ln-composer__bar">
                <button className="ln-iconbtn ln-iconbtn--sm" aria-label="Add">
                  <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
                <button className="ln-chip ln-chip--muted">
                  {"Tools "}
                  <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <span className="ln-spacer" />
                <button className="ln-chip ln-chip--muted">
                  {"Normal "}
                  <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <button className="ln-send" aria-label="Send" disabled>
                  <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path d="M12 19V5M6 11l6-6 6 6" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
