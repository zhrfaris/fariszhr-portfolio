import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { gateFailure } from "../lib/cases/gate-diagnostic";
import { reserveRedis, type RedisFailure } from "../lib/cases/redis-limit";

const random = () => randomBytes(32).toString("hex");
const host = "fariszhr-portfolio-qa1234567-faris-azhar-s-projects.vercel.app";
function fixture(): NodeJS.ProcessEnv {
  const sha = random().slice(0, 40);
  return {
    NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production", VERCEL_URL: host,
    VERCEL_TARGET_ENV: "production", VERCEL_GIT_COMMIT_REF: "main",
    VERCEL_GIT_REPO_OWNER: "zhrfaris", VERCEL_GIT_REPO_SLUG: "fariszhr-portfolio",
    STUDIO_APPROVED_SOURCE_SHA: sha, VERCEL_GIT_COMMIT_SHA: sha, STUDIO_GATE_DIAGNOSTIC_SHA: sha,
    CASE_STORAGE: "packaged", STUDIO_PROD_LIMIT_MODE: "acl-verified",
    STUDIO_CASE_PASSWORD: random(), CASE_SESSION_SECRET: random(), RATE_LIMIT_SECRET: random(),
    STUDIO_PROD_LIMIT_REST_URL: "https://fixture.upstash.io", STUDIO_PROD_LIMIT_REST_TOKEN: random(),
  };
}

test("only the protected-stage pin and unique same-origin host may receive a category", t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const logs = t.mock.method(console, "warn", () => {});
  const ready = fixture();
  process.env = ready;
  const headers = (name = host) => new Headers({
    host: name, origin: "https://" + name, "x-forwarded-proto": "https", "x-forwarded-host": name,
  });
  const generic = { success: false, error: "unavailable" };
  assert.deepEqual(gateFailure("credentials", headers()), { ...generic, diagnostic: "credentials" });
  for (const key of ["host", "origin", "x-forwarded-proto", "x-forwarded-host"]) {
    const h = headers();
    h.set(key, "www.farisazhar.com");
    assert.deepEqual(gateFailure("credentials", h), generic);
  }
  for (const name of ["www.farisazhar.com", "farisazhar.com", "fariszhr-portfolio.vercel.app",
    "fariszhr-portfolio-git-main-faris-azhar-s-projects.vercel.app", host + ".invalid"]) {
    assert.deepEqual(gateFailure("credentials", headers(name)), generic);
    process.env = { ...ready, VERCEL_URL: name };
    assert.deepEqual(gateFailure("credentials", headers(name)), generic);
    process.env = ready;
  }
  for (const key of ["VERCEL", "VERCEL_ENV", "VERCEL_TARGET_ENV", "VERCEL_GIT_REPO_OWNER",
    "VERCEL_GIT_REPO_SLUG", "VERCEL_GIT_COMMIT_REF", "VERCEL_URL", "STUDIO_GATE_DIAGNOSTIC_SHA",
    "VERCEL_GIT_COMMIT_SHA", "STUDIO_APPROVED_SOURCE_SHA", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"]) {
    process.env = { ...ready, [key]: key === "VERCEL_URL" ? "another.vercel.app" : host };
    assert.deepEqual(gateFailure("credentials", headers()), generic, key);
  }
  assert.deepEqual(logs.mock.calls.map(c => c.arguments), [["[case-gate]", "credentials"]]);
});

test("failures are finite categories only, with no retries or payload echo", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  process.env = fixture();
  const sentinel = random();
  const ip = "192.0.2.1";
  const cases: [RedisFailure, () => Response][] = [
    ["provider_timeout", () => { throw new DOMException(sentinel, "TimeoutError"); }],
    ["provider_transport", () => { throw Error(sentinel); }],
    ["provider_acl", () => Response.json({ error: "NOPERM " + sentinel }, { status: 400 })],
    ["provider_acl", () => Response.json({ error: "NOPERM " + sentinel })],
    ["provider_auth", () => new Response(sentinel, { status: 401 })],
    ["provider_http", () => new Response(sentinel, { status: 403 })],
    ["provider_quota", () => new Response(sentinel, { status: 429 })],
    ["provider_error", () => Response.json({ error: sentinel, result: [1, 0] })],
    ["provider_invalid", () => new Response(sentinel)],
    ["provider_invalid", () => Response.json({ result: [1, 1] })],
    ["counter_invalid", () => Response.json({ result: [-1, 0] })],
  ];
  let calls = 0;
  for (const [reason, response] of cases) {
    const result = await reserveRedis("study", ip, async () => { calls++; return response(); });
    assert.deepEqual(result, { status: "unavailable", reason });
  }
  for (const [reason, client, env] of [
    ["runtime", ip, { NODE_ENV: "test" }], ["packaged_target", ip, { STUDIO_PROD_LIMIT_MODE: "" }],
    ["redis_config", ip, { STUDIO_PROD_LIMIT_REST_TOKEN: "" }],
    ["address_missing", null, {}], ["address_invalid", ip + ", " + ip, {}],
  ] as const) {
    process.env = { ...fixture(), ...env };
    assert.deepEqual(await reserveRedis("study", client, async () => { calls++; throw Error(); }),
      { status: "unavailable", reason });
  }
  assert.equal(calls, cases.length);
});
