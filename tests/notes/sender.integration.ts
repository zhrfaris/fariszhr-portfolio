import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { HEAD } from "../../app/api/notes/route";
import { identify, networkTags, senderCookie } from "../../lib/sticky-notes/sender";

test("sender cookies are short-lived, signed and independent of proxy addresses", t => {
  const original = process.env;
  process.env = { ...original, NOTES_STORAGE_MODE: "postgres-local" };
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  delete process.env.NOTES_SENDER_SECRET;
  t.after(() => { process.env = original; });

  const request = (cookie = "", address = "192.0.2.1") => new Request("http://localhost/api/notes", {
    method: "HEAD", headers: { cookie, host: "localhost", "x-notes-session": "1", "x-forwarded-for": address },
  });
  assert.equal(HEAD(request()).status, 503);
  process.env.NOTES_SENDER_SECRET = randomBytes(32).toString("hex");
  const response = HEAD(request());
  assert.equal(response.status, 204);
  const header = response.headers.get("Set-Cookie")!;
  assert.ok(["HttpOnly", "SameSite=Strict", "Max-Age=3600", "Path=/api/notes"]
    .every(field => header.includes(field)));
  assert.ok(!header.includes("192.0.2.1"));
  const cookie = header.split(";")[0];
  const first = identify(request(cookie));
  const anonymous = identify(request());
  const second = identify(request(senderCookie(request()).split(";")[0]));
  assert.ok(first.tag !== second.tag && first.tag !== anonymous.tag);
  assert.ok(identify(request(cookie, "192.0.2.2")).tag === first.tag);
  assert.ok(identify(request(senderCookie(request(cookie)).split(";")[0])).tag === first.tag);
  assert.ok(first.fingerprint("  Ａ  B \u200B") === first.fingerprint("a\nb"));
  assert.ok(first.fingerprint("a") !== second.fingerprint("a"));
  const forged = cookie.slice(0, -1) + (cookie.endsWith("a") ? "b" : "a");
  assert.ok(identify(request(forged)).tag === anonymous.tag);
  assert.deepEqual(identify(request(cookie, "192.0.2.2")).network, first.network);
  const time = 172800000;
  const [before] = networkTags("192.0.2.1", time - 1);
  const [after, prior] = networkTags("192.0.2.1", time);
  assert.ok(before !== after && prior === before);
  assert.ok(networkTags("192.0.2.2", time)[0] !== after);
  assert.ok(networkTags("::ffff:192.0.2.1", time)[0] === after);
  assert.deepEqual(networkTags("2001:db8::1"), networkTags("2001:db8::2"));
  assert.ok(networkTags("2001:db8:1::1", time)[0] !== networkTags("2001:db8::1", time)[0]);
  assert.throws(() => networkTags("unknown"));
  const expired = Date.now() + 3601000;
  t.mock.method(Date, "now", () => expired);
  assert.ok(identify(request(cookie)).tag === anonymous.tag);
});
