import ThemeToggle from "@/components/ThemeToggle";
import Link from "next/link";

export default function MobileWhiteboardScreen() {
  return (
    <div
      className="ln-root"
      style={{ width: "390px", height: "844px", overflow: "hidden", background: "var(--bg)" }}
    >
      <div
        style={{
          width: "390px",
          height: "844px",
          position: "relative",
          background: "var(--bg)",
          color: "var(--ink)",
          fontFamily: "var(--font-sans)",
          overflow: "hidden",
        }}
        className="ln-dots"
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            padding: "14px 16px",
          }}
        >
          <Link className="ln-iconbtn ln-iconbtn--sm" href="/whiteboard/demo" aria-label="Leave session">
            <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </Link>
          <span className="ln-titlepill" style={{ height: "34px", fontSize: "13px" }}>
            <span className="ln-audiobars" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            The two gulfs
          </span>
          <span style={{ display: "flex", gap: "6px" }}>
            <ThemeToggle variant="icon" />
            <button className="ln-iconbtn ln-iconbtn--sm" aria-label="More">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <circle cx="5" cy="12" r="1" />
                <circle cx="12" cy="12" r="1" />
                <circle cx="19" cy="12" r="1" />
              </svg>
            </button>
          </span>
        </div>{" "}
        <div className="ln-board" style={{ margin: "0 12px", padding: "18px", minHeight: "340px" }}>
          <div
            className="ln-hand"
            style={{ fontSize: "26px", lineHeight: "30px", fontWeight: "700", color: "var(--pen-green)" }}
          >
            <span className="ln-hl ln-hl--yellow">{"Today's lesson"}</span>
          </div>{" "}
          <div
            className="ln-hand"
            style={{
              fontSize: "23px",
              lineHeight: "28px",
              fontWeight: "600",
              margin: "4px 0 10px",
              color: "var(--pen-ink)",
            }}
          >
            {"The Gulfs of Execution & Evaluation"}
          </div>{" "}
          <div
            className="ln-handbody"
            style={{ fontSize: "17px", lineHeight: "26px", color: "var(--pen-ink)" }}
          >
            {"• "}
            <b>Execution</b>
            {" = goal → actions"}
            <br />
            {"• "}
            <b>Evaluation</b>
            {" = did it work?"}
          </div>{" "}
          <div
            className="ln-handbody"
            style={{
              fontSize: "16px",
              marginTop: "14px",
              color: "var(--pen-ink)",
              display: "flex",
              gap: "8px",
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <span style={{ border: "2px solid var(--pen-ink)", borderRadius: "8px", padding: "0 10px" }}>
              User
            </span>
            <span style={{ color: "var(--pen-red)" }}>→</span>
            <span style={{ border: "2px solid var(--pen-ink)", borderRadius: "8px", padding: "0 10px" }}>
              System
            </span>
            <span style={{ color: "var(--pen-green)" }}>←</span>
          </div>{" "}
          <div
            style={{
              position: "absolute",
              right: "26px",
              top: "76px",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
            }}
            aria-label="Keypoint 2 of 5"
          >
            <span className="ln-dot" style={{ background: "var(--success)" }} />
            <span
              className="ln-dot"
              style={{ background: "var(--primary)", boxShadow: "0 0 0 3px var(--primary-soft)" }}
            />
            <span className="ln-dot" style={{ background: "var(--border-strong)" }} />
            <span className="ln-dot" style={{ background: "var(--border-strong)" }} />
            <span className="ln-dot" style={{ background: "var(--border-strong)" }} />
          </div>
        </div>{" "}
        <p className="ln-captions" style={{ margin: "14px 16px 0", fontSize: "15px" }}>
          {"Think of evaluation as asking: did that "}
          <b>actually</b>
          {" work?"}
        </p>{" "}
        <section
          style={{
            position: "absolute",
            left: "0",
            right: "0",
            bottom: "0",
            height: "330px",
            background: "var(--surface)",
            borderRadius: "20px 20px 0 0",
            boxShadow: "var(--shadow-pop)",
            display: "flex",
            flexDirection: "column",
          }}
          aria-label="Chat history"
        >
          <div
            style={{
              width: "40px",
              height: "4px",
              borderRadius: "4px",
              background: "var(--border-strong)",
              margin: "8px auto",
            }}
          />{" "}
          <div
            style={{
              padding: "4px 18px 0",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <b>Chat history</b>
            <span className="ln-muted" style={{ fontSize: "12px" }}>
              Drag up for more
            </span>
          </div>{" "}
          <div
            style={{
              flex: "1",
              padding: "10px 18px",
              display: "flex",
              flexDirection: "column",
              gap: "10px",
              fontSize: "15px",
              lineHeight: "23px",
              overflow: "hidden",
            }}
          >
            <p style={{ margin: "0" }}>
              The gulf of execution is the distance between what you want and what the system lets you do.
            </p>{" "}
            <div className="log">
              <svg className="ln-icon" viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                <ellipse cx="12" cy="12" rx="9" ry="7" />
              </svg>
              {" Circle · feedback"}
            </div>{" "}
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
              <button className="ln-chip" style={{ height: "30px" }}>
                The user acts
              </button>
              <button className="ln-chip" style={{ height: "30px" }}>
                The system responds
              </button>
            </div>
          </div>{" "}
          <div className="panel-foot" style={{ paddingBottom: "22px" }}>
            <label style={{ flex: "1" }}>
              <span style={{ position: "absolute", left: "-9999px" }}>Ask anything</span>
              <input className="ln-input" placeholder="Ask anything…" style={{ height: "40px" }} />
            </label>
            <button className="ln-iconbtn ln-iconbtn--sm" aria-label="Microphone">
              <svg className="ln-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <rect x="9" y="2" width="6" height="12" rx="3" />
                <path d="M5 10a7 7 0 0 0 14 0M12 17v5" />
              </svg>
            </button>
            <button className="ln-iconbtn ln-iconbtn--sm ln-iconbtn--stop" aria-label="Stop session">
              <svg className="ln-icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
