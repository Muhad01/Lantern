import "server-only";
import type { UserDoc } from "./db";
import { credentialsFor, normaliseBaseUrl } from "./providers";

export type WebResult = { title: string; url: string; snippet: string };

/** Web search through the user's Tavily or Brave key, or a SearXNG server (spec 05/15 `web_search`). Null when none is set up. */
export async function webSearch(user: UserDoc, query: string, count = 5): Promise<WebResult[] | null> {
  const tavily = await credentialsFor(user, "tavily");
  if (tavily) {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${tavily.key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query, max_results: count, search_depth: "basic" }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Tavily search failed (${res.status})`);
    const data = (await res.json()) as { results?: { title: string; url: string; content: string }[] };
    return (data.results ?? []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.content?.slice(0, 400) ?? "",
    }));
  }
  const brave = await credentialsFor(user, "brave");
  if (brave) {
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`;
    const res = await fetch(url, {
      headers: { Accept: "application/json", "X-Subscription-Token": brave.key },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`Brave search failed (${res.status})`);
    const data = (await res.json()) as {
      web?: { results?: { title: string; url: string; description: string }[] };
    };
    return (data.web?.results ?? []).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.description?.replace(/<[^>]+>/g, "").slice(0, 400) ?? "",
    }));
  }
  const searx = await credentialsFor(user, "searxng");
  if (searx) {
    const url = `${normaliseBaseUrl(searx.baseUrl)}/search?q=${encodeURIComponent(query)}&format=json&safesearch=1`;
    const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`SearXNG search failed (${res.status})`);
    const data = (await res.json()) as { results?: { title: string; url: string; content?: string }[] };
    return (data.results ?? []).slice(0, count).map((r) => ({
      title: r.title,
      url: r.url,
      snippet: r.content?.slice(0, 400) ?? "",
    }));
  }
  return null;
}
