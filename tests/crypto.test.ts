import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  randomToken,
  sha256,
  verifyPassword,
} from "../lib/server/crypto";

process.env.KEY_ENCRYPTION_SECRET ||= "00".repeat(32);

test("hashPassword round-trips through verifyPassword", async () => {
  const stored = await hashPassword("correct horse");
  assert.match(stored, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword("correct horse", stored), true);
  assert.equal(await verifyPassword("wrong horse", stored), false);
});

test("verifyPassword normalises Unicode before hashing", async () => {
  const stored = await hashPassword("café");
  assert.equal(await verifyPassword("café", stored), true);
});

test("verifyPassword rejects malformed hashes without throwing", async () => {
  assert.equal(await verifyPassword("x", ""), false);
  assert.equal(await verifyPassword("x", "bcrypt$abc"), false);
  assert.equal(await verifyPassword("x", "scrypt$16384$8$1"), false);
});

test("randomToken is URL-safe and unique", () => {
  const a = randomToken();
  assert.match(a, /^[\w-]{43}$/);
  assert.notEqual(a, randomToken());
});

test("sha256 matches a known digest", () => {
  assert.equal(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("encryptSecret and decryptSecret round-trip; tampering fails", () => {
  const parts = encryptSecret("sk-test-123");
  assert.equal(decryptSecret(parts), "sk-test-123");
  const bad = { ...parts, ciphertext: Buffer.from(parts.ciphertext) };
  bad.ciphertext[0] ^= 1;
  assert.throws(() => decryptSecret(bad));
});
