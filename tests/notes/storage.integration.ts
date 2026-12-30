import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { qa } from "../../lib/sticky-notes/qa-target";
import { connectionOptions } from "../../lib/sticky-notes/connection";
import { GET, POST } from "../../app/api/notes/route";

test("only the dedicated QA role on a pooled TLS endpoint is accepted", () => {
  const pin = { NOTES_QA_BRANCH: qa.branch, NOTES_QA_ENDPOINT: qa.host };
  const url = new URL("postgresql://" + qa.host.replace(".", "-pooler.") + "/sticky_notes_qa");
  url.username = "sticky_notes_qa";
  url.password = randomUUID();
  url.searchParams.set("sslmode", "require");
  const options = connectionOptions("neon", { ...pin, NOTES_DATABASE_URL: url.href });
  assert.equal(options.prepare, false);
  assert.equal(options.max, 3);
  assert.equal(options.host, url.hostname);
  assert.deepEqual(options.ssl, { rejectUnauthorized: true, servername: url.hostname, minVersion: "TLSv1.2" });
  for (const invalid of [
    url.href.replace("-pooler.", "."), url.href.replace("neon.tech", "neon.tech.example.org"),
    url.href.replace("sticky_notes_qa", "owner"), url.href.replace("require", "disable"),
    url.href + "&channel_binding=require", "malformed" + url.password,
  ]) {
    assert.throws(() => connectionOptions("neon", { ...pin, NOTES_DATABASE_URL: invalid }),
      (e: Error) => e.message === "Invalid Neon QA connection settings");
  }
  assert.throws(() => connectionOptions("neon", { DATABASE_URL: url.href }));
  assert.throws(() => connectionOptions("postgres-local", { NOTES_DATABASE_URL: url.href }));
});

test("API is loopback only, refuses hosted use and never falls back to ephemeral storage", async () => {
  const original = process.env;
  const headers = { host: "localhost:3641", origin: "http://localhost:3641",
    "content-type": "application/json", "idempotency-key": randomUUID() };
  const endpoint = headers.origin + "/api/notes";
  const read = () => GET(new Request(endpoint + "?layout=desktop&left=0&top=0&right=1440&bottom=900", { headers }));
  const write = () => POST(new Request(endpoint, {
    method: "POST", headers, body: JSON.stringify({ message: "QA only" }),
  }));
  try {
    process.env = { ...original, NOTES_STORAGE_MODE: "neon", NOTES_DATABASE_URL: randomUUID() };
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    for (const request of [read, write]) {
      const response = await request();
      assert.equal(response.status, 503);
      assert.equal(await response.text(), "null");
      assert.equal(response.headers.get("Cache-Control"), "no-store");
    }
    assert.equal((await GET(new Request(endpoint, { headers: { host: "example.com" } }))).status, 404);
    process.env.NOTES_STORAGE_MODE = "memory";
    assert.deepEqual(await (await read()).json(), []);
    process.env.VERCEL_ENV = "production";
    for (const mode of ["neon", "memory", "postgres-local", "fixtures"]) {
      process.env.NOTES_STORAGE_MODE = mode;
      assert.equal((await read()).status, 404);
      assert.equal((await write()).status, 404);
    }
  } finally {
    process.env = original;
  }
});

test("shared Route Handlers replay lost responses without exposing request keys or duplicating notes", async () => {
  const original = process.env;
  const origin = "http://127.0.0.1:3645";
  const endpoint = origin + "/api/notes";
  const key = randomUUID();
  const headers = { host: new URL(origin).host, origin,
    "content-type": "application/json", "idempotency-key": key };
  const submit = (message: string) => POST(new Request(endpoint, {
    headers, method: "POST", body: JSON.stringify({ message }),
  }));
  try {
    process.env = { ...original, NOTES_STORAGE_MODE: "memory" };
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    const message = "Phase 2C\n🧑🏽‍🎨";
    const first = await submit(message);
    assert.equal(first.status, 201);
    const saved = await first.json();
    assert.equal(saved.message, message);
    assert.equal(saved.name, "");
    assert.ok(saved.desktop && saved.mobile);
    assert.ok(!JSON.stringify(saved).includes(key));
    const retries = await Promise.all(Array.from({ length: 10 }, () => submit(message)));
    for (const response of retries) {
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), saved);
    }
    assert.equal((await submit("Different")).status, 409);
    const results = await GET(new Request(endpoint + "?layout=desktop&left=0&top=0&right=1440&bottom=900", { headers }));
    assert.equal(results.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await results.json(), [saved]);
  } finally {
    process.env = original;
  }
});

test("no anonymous full-board read, malformed, oversized or ambiguous viewport", async () => {
  const original = process.env;
  try {
    process.env = { ...original, NOTES_STORAGE_MODE: "memory" };
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    const area = "layout=desktop&left=-10&top=20&right=1200&bottom=920";
    const read = (params: string) => GET(new Request("http://localhost/api/notes?" + params,
      { headers: { host: "localhost" } }));
    for (const invalid of ["", area + "&left=3", area.replace("-10", "NaN"),
      area.replace("-10", "1200"), area.replace("1200", "17000"), area.replace("920", "21.1"),
      area.replace("20&", "930&"), area.replace("desktop", "wrong")]) {
      assert.equal((await read(invalid)).status, 400);
    }
    assert.equal((await read(area)).status, 200);
  } finally {
    process.env = original;
  }
});
