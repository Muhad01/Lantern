import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { canvas, LmsError, normaliseCanvasUrl } from "../lib/integrations/lms/canvas";

const conn = { baseUrl: "https://school.instructure.com", token: "t0ken" };
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Serves canned responses by URL and records every URL fetched. */
function fakeFetch(routes: Record<string, { status?: number; body: unknown; link?: string }>) {
  const seen: string[] = [];
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    seen.push(url);
    assert.equal((init?.headers as Record<string, string>).Authorization, "Bearer t0ken");
    const r = routes[url];
    if (!r) return new Response("not found", { status: 404 });
    return new Response(JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: r.link ? { link: r.link } : {},
    });
  }) as typeof fetch;
  return seen;
}

test("normaliseCanvasUrl adds https and refuses plain http", () => {
  assert.equal(normaliseCanvasUrl("school.instructure.com/courses/1"), "https://school.instructure.com");
  assert.equal(normaliseCanvasUrl("HTTPS://School.Instructure.com/"), "https://school.instructure.com");
  assert.throws(() => normaliseCanvasUrl("http://school.instructure.com"), /https/);
  assert.throws(() => normaliseCanvasUrl("not a url at all"), LmsError);
});

test("courses follow pagination on the same host only", async () => {
  const base = `${conn.baseUrl}/api/v1/courses?enrollment_state=active&per_page=100`;
  const seen = fakeFetch({
    [base]: {
      body: [{ id: 1, name: "HCI", course_code: "HCI101" }, { id: 2 }],
      link: `<${conn.baseUrl}/api/v1/courses?page=2>; rel="next"`,
    },
    [`${conn.baseUrl}/api/v1/courses?page=2`]: {
      body: [{ id: 3, name: "Old", access_restricted_by_date: true }, { id: 4, name: "OS" }],
      link: `<https://evil.test/steal>; rel="next"`,
    },
  });
  const courses = await canvas.courses(conn);
  assert.deepEqual(courses, [
    { id: "1", name: "HCI", code: "HCI101" },
    { id: "4", name: "OS", code: null },
  ]);
  assert.ok(!seen.some((u) => u.includes("evil")));
});

test("Canvas errors become friendly LMS errors", async () => {
  fakeFetch({ [`${conn.baseUrl}/api/v1/users/self`]: { status: 401, body: {} } });
  await assert.rejects(canvas.verify(conn), { status: 401, message: /rejected the access token/ });
  fakeFetch({ [`${conn.baseUrl}/api/v1/courses/9/assignments?bucket=upcoming&per_page=100`]: { status: 403, body: {} } });
  await assert.rejects(canvas.assignments(conn, "9"), { status: 403 });
});

test("files merge module items with the Files area and survive a hidden Files tab", async () => {
  fakeFetch({
    [`${conn.baseUrl}/api/v1/courses/7/modules?include[]=items&per_page=100`]: {
      body: [{ name: "Week 1", items: [{ type: "File", content_id: 11, title: "slides" }, { type: "Page", title: "x" }] }],
    },
    [`${conn.baseUrl}/api/v1/courses/7/files?per_page=100`]: { status: 403, body: {} },
  });
  assert.deepEqual(await canvas.files(conn, "7"), [
    { id: "11", name: "slides", size: null, contentType: null, group: "Week 1" },
  ]);
});
