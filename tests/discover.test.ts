import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFeed } from "../lib/server/discover";

test("parseFeed reads RSS 2.0 items and decodes titles", () => {
  const xml = `<?xml version="1.0"?><rss version="2.0"><channel>
    <item><title>Why &lt;b&gt;caches&lt;/b&gt; &amp;#039;work&amp;#039;</title><link>https://a.test/1</link><pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate></item>
    <item><title>No link</title></item>
    <item><title>Bad date</title><link>https://a.test/2</link><pubDate>someday</pubDate></item>
  </channel></rss>`;
  const items = parseFeed(xml, "A");
  assert.equal(items.length, 1);
  assert.equal(items[0].title, "Why caches 'work'");
  assert.equal(items[0].url, "https://a.test/1");
  assert.equal(items[0].publishedAt?.toISOString(), "2026-11-02T10:00:00.000Z");
});

test("parseFeed reads RDF (arXiv) and Atom feeds", () => {
  const rdf = `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/">
    <item><title>Paper  one</title><link>https://arxiv.test/1</link><dc:date>2026-11-01</dc:date></item>
  </rdf:RDF>`;
  assert.deepEqual(
    parseFeed(rdf, "arXiv").map((i) => [i.title, i.url]),
    [["Paper one", "https://arxiv.test/1"]],
  );
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry>
    <title type="html">Atom &amp;amp; friends</title>
    <link rel="replies" href="https://b.test/comments"/><link rel="alternate" href="https://b.test/post"/>
    <updated>2026-11-03T00:00:00Z</updated></entry></feed>`;
  const [e] = parseFeed(atom, "B");
  assert.equal(e.title, "Atom & friends");
  assert.equal(e.url, "https://b.test/post");
});

test("parseFeed skips non-http links and survives bad entities", () => {
  const xml = `<rss><channel>
    <item><title>JS link</title><link>javascript:alert(1)</link></item>
    <item><title>Odd &amp;#99999999; entity</title><link>https://a.test/3</link></item>
  </channel></rss>`;
  const items = parseFeed(xml, "A");
  assert.deepEqual(
    items.map((i) => i.url),
    ["https://a.test/3"],
  );
});
