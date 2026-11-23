import "server-only";
import { XMLParser } from "fast-xml-parser";
import { ObjectId } from "mongodb";
import config from "@/config/feeds.json";
import { collections } from "./db";

type Item = { title: string; url: string; source: string; publishedAt: Date | null };

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });
const text = (v: unknown): string =>
  typeof v === "string"
    ? v
    : typeof v === "object" && v && "#text" in v
      ? String((v as { "#text": unknown })["#text"])
      : "";
const arr = <T>(v: T | T[] | undefined): T[] => (Array.isArray(v) ? v : v ? [v] : []);
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
/** A numeric entity's character; out-of-range code points are dropped instead of throwing. */
const codePoint = (n: number) => (n <= 0x10ffff ? String.fromCodePoint(n) : "");
/** Strips tags and decodes HTML entities (feeds often double-encode titles, e.g. "&#039;"). */
const clean = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => codePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .replace(/\s+/g, " ")
    .trim();

/** Parses RSS 2.0, RSS 1.0 (RDF, e.g. arXiv) and Atom into plain items. */
export function parseFeed(xml: string, source: string): Item[] {
  const doc = parser.parse(xml) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rssItems = arr(doc?.rss?.channel?.item);
  const rdfItems = arr(doc?.["rdf:RDF"]?.item);
  const atomEntries = arr(doc?.feed?.entry);
  const items: Item[] = [];
  for (const it of [...rssItems, ...rdfItems]) {
    const url = text(it.link) || text(it.guid);
    const date = it.pubDate || it["dc:date"];
    items.push({ title: clean(text(it.title)), url, source, publishedAt: date ? new Date(date) : null });
  }
  for (const e of atomEntries) {
    const links = arr(e.link) as Record<string, string>[];
    const url = (links.find((l) => !l["@rel"] || l["@rel"] === "alternate") ?? links[0])?.["@href"] ?? "";
    const date = e.published || e.updated;
    items.push({ title: clean(text(e.title)), url, source, publishedAt: date ? new Date(date) : null });
  }
  return items.filter(
    (i) =>
      i.title && /^https?:\/\//.test(i.url) && (!i.publishedAt || !Number.isNaN(i.publishedAt.getTime())),
  );
}

/** Fetches every configured feed and upserts its items into `discoverItems`. */
export async function refreshDiscover(): Promise<{ added: number; failed: string[] }> {
  const { discover } = await collections();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + config.keepDays * 24 * 60 * 60 * 1000);
  const failed: string[] = [];
  let added = 0;
  await Promise.all(
    config.feeds.map(async (feed) => {
      try {
        const res = await fetch(feed.url, {
          headers: {
            "User-Agent": "Lantern/1.0 (open-source study app; RSS reader)",
            Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
          },
          signal: AbortSignal.timeout(10_000),
          cache: "no-store",
        });
        if (!res.ok) throw new Error(String(res.status));
        const items = parseFeed(await res.text(), feed.name).slice(0, 30);
        for (const i of items) {
          const r = await discover.updateOne(
            { url: i.url },
            {
              $set: {
                title: i.title,
                source: i.source,
                publishedAt: i.publishedAt ?? now,
                fetchedAt: now,
                expiresAt,
              },
              $setOnInsert: { _id: new ObjectId(), url: i.url },
            },
            { upsert: true },
          );
          added += r.upsertedCount;
        }
      } catch (err) {
        console.warn(`[discover] ${feed.name} failed`, err instanceof Error ? err.message : err);
        failed.push(feed.name);
      }
    }),
  );
  return { added, failed };
}

/** True when the newest item is older than the refresh window (or there are none). */
export async function discoverIsStale(): Promise<boolean> {
  const { discover } = await collections();
  const newest = await discover
    .find({}, { projection: { fetchedAt: 1 } })
    .sort({ fetchedAt: -1 })
    .limit(1)
    .next();
  return !newest || Date.now() - newest.fetchedAt.getTime() > config.refreshHours * 60 * 60 * 1000;
}
