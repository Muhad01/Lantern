import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { z } from "zod";
import { assertSameOrigin, clientIp, handler, HttpError, readJson } from "../lib/server/http";

process.env.APP_URL = "https://lantern.test";
const req = (headers: Record<string, string> = {}, body?: string) =>
  new NextRequest("https://lantern.test/api/x", { method: "POST", headers, body });

test("clientIp prefers the first forwarded address", () => {
  assert.equal(clientIp(req({ "x-forwarded-for": " 1.2.3.4 , 10.0.0.1" })), "1.2.3.4");
  assert.equal(clientIp(req({ "x-real-ip": "5.6.7.8" })), "5.6.7.8");
  assert.equal(clientIp(req()), "unknown");
});

test("assertSameOrigin blocks cross-site requests", () => {
  assert.doesNotThrow(() => assertSameOrigin(req()));
  assert.doesNotThrow(() => assertSameOrigin(req({ origin: "https://lantern.test" })));
  assert.throws(
    () => assertSameOrigin(req({ origin: "https://evil.test" })),
    (e) => e instanceof HttpError && e.status === 403,
  );
});

test("readJson validates the body against a schema", async () => {
  const schema = z.object({ name: z.string().min(1, "Name is required.") });
  assert.deepEqual(await readJson(req({}, '{"name":"Ada"}'), schema), { name: "Ada" });
  await assert.rejects(readJson(req({}, "not json"), schema), { status: 400, message: "Invalid request body." });
  await assert.rejects(readJson(req({}, '{"name":""}'), schema), { status: 400, message: "Name is required." });
});

test("handler turns errors into JSON responses", async () => {
  const ok = handler(async () => {
    throw new HttpError(429, "Slow down.", { retryAfter: 5 });
  });
  const r1 = await ok(req(), {});
  assert.equal(r1.status, 429);
  assert.deepEqual(await r1.json(), { error: "Slow down.", retryAfter: 5 });

  const quiet = console.error;
  console.error = () => {};
  try {
    const r2 = await handler(async () => {
      throw new Error("secret stack detail");
    })(req(), {});
    assert.equal(r2.status, 500);
    assert.doesNotMatch(JSON.stringify(await r2.json()), /secret/);
  } finally {
    console.error = quiet;
  }
});
