"use client";

import ThemeToggle from "@/components/ThemeToggle";
import { useState } from "react";
import Link from "next/link";

export default function FlashcardsScreen() {
  const [back, setBack] = useState(false);
  const front = !back;
  const flip = () => setBack((b) => !b);
  return (
    <div className="ln-root" style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <div
        className="ln-dots"
        style={{
          minHeight: "900px",
          backgroundColor: "var(--bg)",
          color: "var(--ink)",
          fontFamily: "var(--font-sans)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "24px",
          boxSizing: "border-box",
          gap: "20px",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: "640px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Link className="ln-iconbtn" href="/history" aria-label="Close">
            <svg className="ln-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </Link>
          <b>Linear algebra · Deck 2</b>
          <span style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span className="ln-muted">12 / 20</span>
            <ThemeToggle variant="icon" />
          </span>
        </div>{" "}
        <div className="bar" style={{ width: "100%", maxWidth: "640px" }}>
          <i style={{ width: "60%" }} />
        </div>{" "}
        {front && (
          <>
            <div
              className="ln-flash"
              style={{
                width: "100%",
                maxWidth: "640px",
                height: "360px",
                boxSizing: "border-box",
                marginTop: "40px",
              }}
            >
              <span className="ln-label" style={{ position: "absolute", top: "20px", left: "24px" }}>
                Front
              </span>
              What does it mean for two vectors to be orthogonal?
            </div>{" "}
            <button
              className="ln-btn ln-btn--primary"
              style={{ minWidth: "200px", height: "44px" }}
              onClick={flip}
            >
              Show answer
            </button>{" "}
            <span className="ln-muted" style={{ fontSize: "13px" }}>
              Space to flip
            </span>
          </>
        )}{" "}
        {back && (
          <>
            <div
              className="ln-flash"
              style={{
                width: "100%",
                maxWidth: "640px",
                height: "360px",
                boxSizing: "border-box",
                marginTop: "40px",
                flexDirection: "column",
                fontWeight: "500",
                fontSize: "20px",
              }}
            >
              <span className="ln-label" style={{ position: "absolute", top: "20px", left: "24px" }}>
                Back
              </span>
              <span>Their dot product is zero, so they meet at a right angle.</span>
              <span
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: "16px",
                  marginTop: "16px",
                  color: "var(--ink-2)",
                }}
              >
                u · v = 0
              </span>
            </div>{" "}
            <div className="ln-rate" style={{ width: "100%", maxWidth: "640px" }}>
              <button className="again" onClick={flip}>
                Again<small>1 min</small>
              </button>
              <button onClick={flip}>
                Hard<small>6 min</small>
              </button>
              <button onClick={flip}>
                Good<small>1 day</small>
              </button>
              <button className="easy" onClick={flip}>
                Easy<small>4 days</small>
              </button>
            </div>{" "}
            <span className="ln-muted" style={{ fontSize: "13px" }}>
              Keys 1–4 to rate
            </span>
          </>
        )}
      </div>
    </div>
  );
}
