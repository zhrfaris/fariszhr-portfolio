import assert from "node:assert/strict";
import test from "node:test";
import { journalPreview, live, reader } from "../lib/archive/release/policy";
import { availability } from "../lib/archive/release/intake";

test("journal preview requires explicit isolated settings and an exact deployment host", () => {
  const env = {
    VERCEL: "1", VERCEL_ENV: "preview", VERCEL_TARGET_ENV: "preview",
    VERCEL_GIT_REPO_OWNER: "zhrfaris", VERCEL_GIT_REPO_SLUG: "fariszhr-portfolio",
    VERCEL_URL: "unit-journal.vercel.app", ARCHIVE_JOURNAL_PREVIEW: "protected",
  };
  const headers = new Headers({host: env.VERCEL_URL, "x-forwarded-proto": "https"});
  assert.ok(journalPreview(headers, env));
  assert.ok(!reader(env) && !live(headers, env) && !availability(env).send);
  for (const key of Object.keys(env)) assert.ok(!journalPreview(headers, {...env, [key]: ""}));
  for (const key of ["ARCHIVE_PUBLIC", "ARCHIVE_ACCEPT", "ARCHIVE_READ", "ARCHIVE_WORKER",
    "ARCHIVE_DATABASE_URL", "ARCHIVE_DISPATCH", "ARCHIVE_SEND_KEY", "ARCHIVE_FEEDBACK"]) {
    assert.ok(!journalPreview(headers, {...env, [key]: "enabled"}));
  }
  headers.set("x-forwarded-proto", "http");
  assert.ok(!journalPreview(headers, env));
  headers.set("x-forwarded-proto", "https");
  headers.set("host", "www.farisazhar.com");
  assert.ok(!journalPreview(headers, env));
  assert.ok(!live(headers, {...env, VERCEL_ENV: "production"}));
});
