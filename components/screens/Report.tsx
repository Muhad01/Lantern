import Link from "next/link";

export default function ReportScreen() {
  return (
    <>
      {" "}
      <div
        className="page"
        style={{ display: "flex", flexDirection: "column", gap: "20px", maxWidth: "920px" }}
      >
        <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
          <svg className="ln-lumi " viewBox="0 0 66 72" width="52" height="58" role="img" aria-label="Lumi">
            <circle className="glow" cx="32" cy="38" r="27" />{" "}
            <path className="line" d="M24 15 Q32 3 40 15" />{" "}
            <rect className="line body" x="20" y="14" width="24" height="7" rx="3.5" />{" "}
            <rect className="line body" x="14" y="21" width="36" height="39" rx="12" />{" "}
            <ellipse className="core" cx="32" cy="32" rx="6" ry="7" />{" "}
            <circle className="face" cx="26" cy="45" r="2.2" />
            <circle className="face" cx="38" cy="45" r="2.2" />{" "}
            <path className="line" d="M28 50.5 Q32 54 36 50.5" /> <path className="line" d="M14 44 L7 49" />
            <path className="line" d="M50 44 L57 49" />{" "}
            <rect className="line body" x="23" y="60" width="18" height="5" rx="2.5" />
          </svg>
          <div>
            <span className="ln-label">Blind-spot finder</span>
            <h1 className="h-title">HCI · your notes vs. Lecture 4</h1>
            <p className="ln-muted" style={{ margin: "2px 0 0" }}>
              Compared Notes_Ch3.docx with HCI_Lecture4.pdf (76 pages)
            </p>
          </div>
        </div>{" "}
        <div className="grid3">
          <div className="ln-card" style={{ padding: "16px" }}>
            <span className="ln-label">Missed</span>
            <div style={{ fontSize: "28px", fontWeight: "600", marginTop: "6px" }}>3 topics</div>
          </div>
          <div className="ln-card" style={{ padding: "16px" }}>
            <span className="ln-label">Contradictions</span>
            <div style={{ fontSize: "28px", fontWeight: "600", marginTop: "6px" }}>1</div>
          </div>
          <div className="ln-card" style={{ padding: "16px" }}>
            <span className="ln-label">Shaky</span>
            <div style={{ fontSize: "28px", fontWeight: "600", marginTop: "6px" }}>2 spots</div>
          </div>
        </div>{" "}
        <h2 className="h-sec">Missed topics</h2>{" "}
        <div className="ln-gap" style={{ gridTemplateColumns: "110px minmax(0,1fr) auto" }}>
          <span className="ln-badge ln-badge--danger">Missed</span>
          <div>
            <b>{"Norman's seven stages of action"}</b>
            <div className="ln-muted" style={{ fontSize: "13px" }}>
              In the lecture (p.14–16), not in your notes.
            </div>
          </div>
          <button className="ln-btn ln-btn--secondary ln-btn--sm">Teach me</button>
        </div>{" "}
        <div className="ln-gap" style={{ gridTemplateColumns: "110px minmax(0,1fr) auto" }}>
          <span className="ln-badge ln-badge--danger">Missed</span>
          <div>
            <b>Mappings and constraints</b>
            <div className="ln-muted" style={{ fontSize: "13px" }}>
              Lecture p.22, with the stove-top example.
            </div>
          </div>
          <button className="ln-btn ln-btn--secondary ln-btn--sm">Teach me</button>
        </div>{" "}
        <h2 className="h-sec">Contradictions</h2>{" "}
        <div className="ln-gap" style={{ gridTemplateColumns: "110px minmax(0,1fr) auto" }}>
          <span className="ln-badge ln-badge--accent">Contradiction</span>
          <div>
            <b>Definition of affordance</b>
            <div className="ln-gap__pair">
              <div>
                <span className="ln-label">Your notes</span>
                <br />
                {'"What a button looks like"'}
              </div>
              <div>
                <span className="ln-label">Lecture p.9</span>
                <br />A relationship between an object and what a person can do with it
              </div>
            </div>
          </div>
          <button className="ln-btn ln-btn--secondary ln-btn--sm">Fix note</button>
        </div>{" "}
        <h2 className="h-sec">Shaky spots</h2>{" "}
        <div className="ln-gap" style={{ gridTemplateColumns: "110px minmax(0,1fr) auto" }}>
          <span className="ln-badge ln-badge--neutral">Shaky</span>
          <div>
            <b>Gulf of Evaluation</b>
            <div className="ln-muted" style={{ fontSize: "13px" }}>
              2 of 4 quiz answers wrong this week.
            </div>
          </div>
          <button className="ln-btn ln-btn--secondary ln-btn--sm">Quick check</button>
        </div>{" "}
        <div style={{ display: "flex", gap: "8px" }}>
          <Link className="ln-btn ln-btn--primary" href="/whiteboard/demo">
            Start a review session
          </Link>
          <button className="ln-btn ln-btn--secondary">Export report</button>
        </div>
      </div>
    </>
  );
}
