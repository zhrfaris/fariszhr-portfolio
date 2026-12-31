import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { publishedStudies, restrictedStudies, studyAt } from "../content/portfolio";
import { credentials, signSession, validSession } from "../lib/cases/password";
import { Attempts } from "../lib/cases/attempts";

test("Studio shared password grants separate article sessions only", (t) => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const make = () => randomBytes(32).toString("hex");
  const password = make();
  process.env = { NODE_ENV: "test", STUDIO_CASE_PASSWORD: password, CASE_SESSION_SECRET: make() };
  assert.deepEqual(restrictedStudies.map(e => e.directory).sort(), ["mpmd", "saved-address"]);
  assert.equal(studyAt("/atlas")?.access.kind, "public");
  const [one, two] = restrictedStudies;
  const a = credentials(one)!;
  const b = credentials(two)!;
  assert.ok(a.matches?.(password) && b.matches?.(password));
  assert.ok(!a.matches?.(password + "x"));
  assert.notEqual(a.hash, b.hash);
  const session = signSession(one.slug, a);
  assert.ok(validSession(one.slug, session, a));
  assert.ok(!validSession(two.slug, session, b));
  assert.equal(credentials({ ...publishedStudies[2], access: one.access }), undefined);
  process.env.STUDIO_CASE_PASSWORD = make();
  assert.ok(!validSession(one.slug, session, credentials(one)!));
  delete process.env.STUDIO_CASE_PASSWORD;
  assert.equal(credentials(one), undefined);
});

test("the password cooldown reports the actual remaining time", () => {
  const guard = new Attempts();
  for (let i = 0; i < 5; i++) guard.reserve("a", "sender", 1000)!(false);
  assert.equal(guard.reserve("a", "sender", 2000), undefined);
  assert.equal(guard.retryAfter("a", "sender", 2000), 899);
  assert.equal(guard.retryAfter("a", "sender", 873000), 28);
  assert.ok(guard.reserve("a", "sender", 901000));
});
