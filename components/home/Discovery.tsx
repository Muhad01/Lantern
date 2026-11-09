"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icons";
import { openShell } from "@/components/shell/events";
import { api } from "@/lib/client/api";
import { createActivity } from "@/lib/client/activities";
import { useMe } from "@/lib/client/me";
import { toast } from "@/lib/client/toast";
import type { ChangelogEntry } from "@/lib/shared/me";

type Headline = { title: string; url: string; source: string; publishedAt: string | null };
type Tab = "latest" | "new";

/** Discovery feed at the bottom of Home (spec 04): RSS headlines and the app changelog. */
export default function Discovery() {
  const router = useRouter();
  const me = useMe();
  const [tab, setTab] = useState<Tab>("latest");
  const [page, setPage] = useState(0);
  const [news, setNews] = useState<{ items: Headline[]; pages: number } | null>(null);
  const [newsError, setNewsError] = useState(false);
  const [changes, setChanges] = useState<string[] | null>(null);
  const [changesPage, setChangesPage] = useState(0);
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void api<{ items: Headline[]; pages: number }>(`/api/discover?page=${page}`).then((r) => {
      if (!alive) return;
      if (r.ok) {
        setNews(r.data);
        setNewsError(false);
      } else setNewsError(true);
    });
    return () => {
      alive = false;
    };
  }, [page]);

  useEffect(() => {
    if (tab !== "new" || changes) return;
    let alive = true;
    void api<{ entries: ChangelogEntry[] }>("/api/changelog").then((r) => {
      if (!alive) return;
      const lines = r.ok
        ? r.data.entries.flatMap((e) =>
            e.body
              .split("\n")
              .filter((l) => l.startsWith("- "))
              .map((l) => `v${e.version} · ${l.slice(2).replace(/`/g, "")}`),
          )
        : [];
      setChanges(lines);
    });
    return () => {
      alive = false;
    };
  }, [tab, changes]);

  async function explain(h: Headline) {
    if (me && !me.hasAiKey) {
      toast("Connect an AI provider first.", "info");
      return;
    }
    setStarting(h.url);
    const r = await createActivity(`Explain this news to me: ${h.title} (${h.url})`);
    if (r.ok) router.push(`/c/${r.data.activity.id}`);
    else {
      toast(r.error, "error");
      setStarting(null);
    }
  }

  const changesPages = changes ? Math.max(1, Math.ceil(changes.length / 5)) : 1;
  const next = () =>
    tab === "latest" ? setPage((p) => p + 1) : setChangesPage((p) => (p + 1) % changesPages);

  return (
    <section className="disc" aria-label="Discover">
      <div className="disc__head">
        <div className="tabs" role="tablist" style={{ border: 0 }}>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "latest"}
            className={`disc__tab ${tab === "latest" ? "on" : ""}`}
            onClick={() => setTab("latest")}
          >
            Latest stuff to learn
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "new"}
            className={`disc__tab ${tab === "new" ? "on" : ""}`}
            onClick={() => setTab("new")}
          >
            What&apos;s New
          </button>
        </div>
        <button
          type="button"
          className="ln-btn ln-btn--ghost ln-btn--sm"
          onClick={next}
          aria-label="Show the next five"
        >
          Next <Icon name="history" size={14} />
        </button>
      </div>
      <div className="hr" />

      {tab === "latest" ? (
        newsError ? (
          <p className="ln-muted disc__empty">Couldn&apos;t load headlines right now.</p>
        ) : !news ? (
          <div className="disc__skel" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="ln-skel" style={{ height: 40 }} />
            ))}
          </div>
        ) : !news.items.length ? (
          <p className="ln-muted disc__empty">No headlines yet. Check back soon.</p>
        ) : (
          <ul className="disc__list">
            {news.items.map((h) => (
              <li key={h.url}>
                <button
                  type="button"
                  className="disc__row"
                  onClick={() => explain(h)}
                  disabled={starting !== null}
                >
                  <span className="disc__arrow" aria-hidden="true">
                    {starting === h.url ? <span className="ln-spin" /> : "↗"}
                  </span>
                  <span className="disc__text">
                    <span className="disc__title">{h.title}</span>
                    <span className="ln-muted disc__meta">
                      {h.source}
                      {h.publishedAt ? ` · ${new Date(h.publishedAt).toLocaleDateString()}` : ""} · Ask Lumi
                      to explain
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : !changes ? (
        <div className="ln-skel" style={{ height: 120 }} aria-busy="true" />
      ) : (
        <ul className="disc__list">
          {changes.slice(changesPage * 5, changesPage * 5 + 5).map((c) => (
            <li key={c}>
              <button type="button" className="disc__row" onClick={() => openShell("changelog")}>
                <span className="disc__arrow" aria-hidden="true">
                  ✦
                </span>
                <span className="disc__text">
                  <span className="disc__title">{c.replace(/^v[^·]+· /, "")}</span>
                  <span className="ln-muted disc__meta">{c.split(" · ")[0]}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
