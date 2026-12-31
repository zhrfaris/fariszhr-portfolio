import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { reserveRedis } from "../lib/cases/redis-limit";
import { releaseIssues } from "../lib/cases/release";

const random = () => randomBytes(32).toString("hex");
const fixture = (): NodeJS.ProcessEnv => ({
  NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview", VERCEL_URL: "fixture.vercel.app",
  CASE_STORAGE: "packaged", STUDIO_CASE_PASSWORD: random(),
  CASE_SESSION_SECRET: random(), RATE_LIMIT_SECRET: random(),
  STUDIO_LIMIT_REST_URL: "https://local-only-fixture.upstash.io", STUDIO_LIMIT_REST_TOKEN: random(),
});

test("private preview requires separate credentials and never accepts a production target", t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  process.env = fixture();
  assert.deepEqual(releaseIssues(), []);
  for (const key of Object.keys(process.env).filter(k => k !== "NODE_ENV")) {
    process.env = fixture();
    delete process.env[key];
    assert.ok(releaseIssues().length, key);
  }
  process.env = { ...fixture(), VERCEL_ENV: "production" };
  assert.ok(releaseIssues().length);
  process.env = fixture();
  process.env.STUDIO_LIMIT_REST_TOKEN = process.env.STUDIO_CASE_PASSWORD;
  assert.ok(releaseIssues().length);
});

test("invalid source, missing credentials, quota, abort, invalid payload and provider errors fail closed", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  process.env = fixture();
  let sent = 0;
  const count = async () => { sent++; return Response.json({ result: [1, 0] }); };
  const ip = "192.0.2.45";
  for (const bad of [null, "", "192.0.2.45,192.0.2.46", "unknown", "fe80::1%eth0"])
    assert.equal((await reserveRedis("study", bad, count)).status, "unavailable");
  for (const url of ["", "http://local.upstash.io", "https://local.upstash.io/other", "https://local.upstash.io.example.org"]) {
    process.env.STUDIO_LIMIT_REST_URL = url;
    assert.equal((await reserveRedis("study", ip, count)).status, "unavailable");
  }
  assert.equal(sent, 0);
  process.env = fixture();
  const failed: Array<typeof fetch> = [
    async () => { throw new Error("connection refused"); },
    async () => { throw new DOMException("timeout", "TimeoutError"); },
    ...[401,403,429,500,503].map(status => async () => Response.json({ result: [1, 0] }, { status })),
    async () => new Response("invalid"),
    async () => Response.json({ error: "quota exhausted", result: [1, 0] }),
    ...[[], [1], [1, 1], [1, 0, 0], ["1", 0], [-1, 0], [0, -1], [0, 600001]].map(result =>
      async () => Response.json({ result })),
  ];
  for (const send of failed)
    assert.equal((await reserveRedis("study", ip, send)).status, "unavailable");
});

const socket = process.env.STUDIO_TEST_REDIS_SOCKET;
const exec = promisify(execFile);
test("disposable Redis shared atomic quotas, independent expiry, lost responses and outages", { skip: !socket }, async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  assert.ok(socket && socket.startsWith("/") && socket.endsWith(".sock"));
  const cli = (saved.STUDIO_TEST_REDIS_CLI || "redis-cli");
  const redis = async (...args: string[]) => {
    const result = await exec(cli, ["-s", socket, "--json", ...args], {
      timeout: 4000, env: { NODE_ENV: "test", PATH: saved.PATH, LD_LIBRARY_PATH: saved.LD_LIBRARY_PATH },
    });
    return JSON.parse(result.stdout);
  };
  process.env = fixture();
  const slug = "qa-" + random().slice(0, 10);
  const ip = "192.0.2.45";
  let last: string[] = [];
  const adapter = (): typeof fetch => async (url, init) => {
    assert.equal(url, process.env.STUDIO_LIMIT_REST_URL);
    assert.equal(init?.redirect, "error");
    assert.equal(init?.cache, "no-store");
    assert.ok(init?.signal);
    const args: string[] = JSON.parse(String(init?.body));
    assert.equal(args[0], "EVAL");
    assert.ok(!JSON.stringify(args).includes(ip));
    assert.equal(args.length, 5);
    last = args.slice(3);
    return Response.json({ result: await redis(...args) });
  };
  const instances = [adapter(), adapter(), adapter()];
  const send = (name: string, addr: string, i = 0) => reserveRedis(name, addr, instances[i % 3]);
  const batch = await Promise.all(Array.from({ length: 50 }, (_, i) => send(slug, ip, i)));
  assert.equal(batch.filter(r => r.status === "allowed").length, 5);
  assert.equal(batch.filter(r => r.status === "limited").length, 45);
  const [sender, study] = last;
  assert.equal(await redis("GET", sender), "5");
  assert.equal(await redis("GET", study), "5");
  const ttl = await redis("PTTL", sender);
  assert.ok(ttl > 580000 && ttl <= 600000);
  assert.equal((await send(slug, "::ffff:192.0.2.45")).status, "limited");
  assert.ok(await redis("PTTL", sender) <= ttl);
  const group = await Promise.all(Array.from({ length: 50 }, (_, i) => send(slug, "198.51.100." + (i + 1), i)));
  assert.equal(group.filter(r => r.status === "allowed").length, 25);
  assert.equal(group.filter(r => r.status === "limited").length, 25);
  assert.equal(await redis("GET", study), "30");
  assert.equal((await send(slug + "-other", ip)).status, "allowed");
  await redis("PEXPIRE", study, "50");
  await new Promise(r => setTimeout(r, 90));
  assert.equal((await send(slug, ip)).status, "limited");
  await redis("PEXPIRE", sender, "50");
  await new Promise(r => setTimeout(r, 90));
  assert.equal((await send(slug, ip)).status, "allowed");
  assert.equal(await redis("GET", study), "1");
  await redis("PERSIST", sender);
  assert.equal((await send(slug, ip)).status, "unavailable");
  assert.equal(await redis("GET", study), "1");
  await redis("PEXPIRE", sender, "1000");
  let runs = 0;
  const ambiguous = await reserveRedis(slug + "-lost", ip, async (...args) => {
    runs++; await instances[0](...args); throw new Error("disconnected after write");
  });
  assert.equal(ambiguous.status, "unavailable");
  assert.equal(runs, 1);
  assert.equal(await redis("GET", last[0]), "1");
  const down = await reserveRedis(slug, ip, async () => {
    await exec(cli, ["-s", socket + ".absent", "PING"], { env: { NODE_ENV: "test", PATH: saved.PATH, LD_LIBRARY_PATH: saved.LD_LIBRARY_PATH } });
    return Response.json({ result: [1, 0] });
  });
  assert.equal(down.status, "unavailable");
});

test("Preview accepts the managed KV pair only as a unit, never read-only or mixed", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const { STUDIO_LIMIT_REST_URL: url, STUDIO_LIMIT_REST_TOKEN: token, ...other } = fixture();
  const managed = { ...other, KV_REST_API_URL: url, KV_REST_API_TOKEN: token, KV_REST_API_READ_ONLY_TOKEN: random() };
  let requests = 0;
  const send: typeof fetch = async (endpoint, init) => {
    requests++;
    assert.ok(endpoint === url);
    assert.ok(new Headers(init?.headers).get("authorization") === "Bearer " + token);
    const command = JSON.parse(String(init?.body));
    assert.equal(command[0], "EVAL");
    assert.match(command[3], /^\{studio:preview:demo\}:client:[a-f0-9]{64}$/);
    assert.equal(command[4], "{studio:preview:demo}:study");
    return Response.json({ result: [1, 0] });
  };
  process.env = managed;
  assert.deepEqual(releaseIssues(), []);
  assert.equal((await reserveRedis("demo", "192.0.2.4", send)).status, "allowed");
  for (const changes of [
    { KV_REST_API_TOKEN: undefined }, { KV_REST_API_URL: undefined },
    { STUDIO_LIMIT_REST_URL: url }, { STUDIO_LIMIT_REST_TOKEN: token },
    { STUDIO_LIMIT_REST_TOKEN: token, STUDIO_LIMIT_REST_URL: url },
    { STUDIO_LIMIT_REST_TOKEN: token, KV_REST_API_TOKEN: undefined },
    { KV_REST_API_URL: "https://qa.upstash.io.invalid" },
    { KV_REST_API_TOKEN: other.CASE_SESSION_SECRET }, { VERCEL_ENV: "production" },
  ]) {
    process.env = { ...managed, ...changes };
    assert.ok(releaseIssues().length);
    assert.equal((await reserveRedis("demo", "192.0.2.4", send)).status, "unavailable");
  }
  assert.equal(requests, 1);
});

test("production requires pinned main and a separate namespace and token pair", async t => {
  const saved = process.env;
  t.after(() => { process.env = saved; });
  const sha = random().slice(0, 40);
  const { STUDIO_LIMIT_REST_URL, STUDIO_LIMIT_REST_TOKEN, ...rest } = fixture();
  const ready = {
    ...rest, VERCEL_ENV: "production", VERCEL_TARGET_ENV: "production",
    VERCEL_GIT_REPO_OWNER: "zhrfaris", VERCEL_GIT_REPO_SLUG: "fariszhr-portfolio",
    STUDIO_PROD_LIMIT_MODE: "acl-verified", VERCEL_GIT_COMMIT_REF: "main", STUDIO_APPROVED_SOURCE_SHA: sha, VERCEL_GIT_COMMIT_SHA: sha,
    STUDIO_PROD_LIMIT_REST_URL: STUDIO_LIMIT_REST_URL, STUDIO_PROD_LIMIT_REST_TOKEN: STUDIO_LIMIT_REST_TOKEN,
  };
  process.env = ready;
  assert.deepEqual(releaseIssues(), []);
  let calls = 0;
  const send: typeof fetch = async (_, init) => {
    calls++;
    const command = JSON.parse(String(init?.body));
    assert.match(command[3], /^\{studio:production:demo\}:client:[a-f0-9]{64}$/);
    assert.equal(command[4], "{studio:production:demo}:study");
    return Response.json({ result: [1, 0] });
  };
  assert.equal((await reserveRedis("demo", "192.0.2.4", send)).status, "allowed");
  for (const changed of [
    { VERCEL_GIT_COMMIT_REF: "preview" }, { VERCEL_GIT_REPO_OWNER: "other" }, { VERCEL_GIT_REPO_SLUG: "other" },
    { VERCEL_GIT_COMMIT_SHA: "0".repeat(40) }, { STUDIO_APPROVED_SOURCE_SHA: undefined },
    { VERCEL_TARGET_ENV: "preview" }, { VERCEL_ENV: "preview" }, { KV_REST_API_URL: STUDIO_LIMIT_REST_URL },
    { STUDIO_PROD_LIMIT_REST_TOKEN: undefined }, { STUDIO_PROD_LIMIT_REST_URL: undefined },
  ]) {
    process.env = { ...ready, ...changed };
    assert.ok(releaseIssues().length);
    assert.equal((await reserveRedis("demo", "192.0.2.4", send)).status, "unavailable");
  }
  assert.equal(calls, 1);
});
