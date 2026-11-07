"use client";

import { openShell } from "@/components/shell/events";
import { APP_VERSION, LINKS } from "@/lib/shared/links";
import { Card, Row, SectionHead } from "./ui";

const COMMIT = process.env.NEXT_PUBLIC_COMMIT_SHA || "";
const LICENSE = process.env.NEXT_PUBLIC_LICENSE || "";

const CREDITS = [
  { name: "Kokoro-82M", what: "on-device voice", license: "Apache-2.0" },
  { name: "Whisper", what: "on-device listening", license: "MIT" },
  { name: "bge-small-en-v1.5", what: "file search embeddings", license: "MIT" },
  { name: "multilingual-e5-small", what: "multilingual embeddings", license: "MIT" },
  { name: "Caveat, Kalam, Inter, Lexend", what: "fonts", license: "SIL OFL" },
];

/** Settings › About (spec 03 v1.1). */
export default function AboutSection() {
  return (
    <>
      <SectionHead title="About">Lantern is free and open source.</SectionHead>
      <Card>
        <Row label="Version">
          <span className="set-about">
            <span className="ln-mono">v{APP_VERSION}</span>
            {COMMIT && <span className="ln-mono ln-muted">{COMMIT.slice(0, 7)}</span>}
            <button type="button" className="link-button ln-link" onClick={() => openShell("changelog")}>
              What&apos;s new
            </button>
          </span>
        </Row>
        <Row label="License">
          <span>{LICENSE || "Not chosen yet"}</span>
        </Row>
        <Row label="Source code">
          {LINKS.repo ? (
            <a className="ln-link" href={LINKS.repo} target="_blank" rel="noreferrer">
              GitHub ↗
            </a>
          ) : (
            <span className="ln-muted">Set NEXT_PUBLIC_REPO_URL to link it here.</span>
          )}
        </Row>
        <Row label="Updates" hint="Self-hosting? See what's new since your version.">
          {LINKS.repo ? (
            <a className="ln-link" href={`${LINKS.repo}/releases`} target="_blank" rel="noreferrer">
              Check for updates ↗
            </a>
          ) : (
            <span className="ln-muted">Needs a repository link.</span>
          )}
        </Row>
      </Card>
      <Card>
        <h3 className="set-subhead">Built with open models</h3>
        <ul className="set-list">
          {CREDITS.map((c) => (
            <li key={c.name}>
              <b>{c.name}</b> · {c.what} <span className="ln-muted">({c.license})</span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
