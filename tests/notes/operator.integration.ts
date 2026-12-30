import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import postgres from "postgres";
import { postgresRepository } from "../../lib/sticky-notes/postgres";
import { testSender } from "./contract";

// No existing socket, URL, credentials, database or fixture directory accepted.
test("offline rehearsal on two disposable Unix socket clusters", async t => {
  const bin = process.env.NOTES_TEST_PG_BIN;
  assert.ok(bin && isAbsolute(bin));
  assert.ok(!process.env.VERCEL && !process.env.VERCEL_ENV && process.env.NODE_ENV !== "production");
  const root = mkdtempSync("/tmp/studio-qa-");
  const key = randomBytes(32).toString("hex");
  const file = join(root, "snapshot.enc");
  const runtimes: Array<() => Promise<void>> = [];
  t.after(async () => {
    for (const stop of runtimes.reverse()) await stop();
    rmSync(root, { recursive: true });
  });

  function cli(env: Record<string, string>, ok: boolean, ...args: string[]) {
    const path = args[0] === "migrate" ? "migrate-qa" : "archive";
    if (path === "migrate-qa") args.shift();
    const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/notes/" + path + ".ts", ...args], {
      encoding: "utf8", timeout: 12000, env: { NODE_ENV: "test", PATH: process.env.PATH, NOTES_BACKUP_KEY: key, ...env },
    });
    assert.ok(!result.error);
    const log = result.stdout + result.stderr;
    assert.ok(!log.includes(key) && !log.includes("Private example"));
    assert.equal(result.status, ok ? 0 : 1, log);
  }

  async function cluster(restore: boolean) {
    const database = restore ? "sticky_notes_restore" : "sticky_notes_qa";
    const host = join(root, database);
    const data = join(host, "db");
    mkdirSync(host, { mode: 0o700 });
    const pg = (binName: string, ...args: string[]) => execFileSync(join(bin!, binName), args, {
      stdio: "pipe", env: { NODE_ENV: "test", PATH: process.env.PATH, LD_LIBRARY_PATH: join(bin!, "../lib"), LANG: "C" },
    });
    pg("initdb", "-U", "test_admin", "-D", data, "--no-locale", "-E", "UTF8", "--auth-local=trust", "--auth-host=reject");
    pg("pg_ctl", "-D", data, "-l", join(host, "log"), "-o",
      "-k " + host + " -c listen_addresses='' -c unix_socket_permissions=0700 -c cluster_name=" + database, "start");
    runtimes.push(async () => { pg("pg_ctl", "-D", data, "-m", "fast", "stop"); });
    const connect = (db: string) => postgres({ host, database: db, username: "test_admin", port: 5432, max: 1, ssl: false });
    const admin = connect("postgres");
    try {
      const [check] = await admin`SELECT inet_server_addr() IS NULL AS local, current_setting('cluster_name') AS cluster`;
      assert.ok(check.local && check.cluster === database);
      await admin`CREATE ROLE sticky_notes_migrator LOGIN`;
      if (restore) await admin`CREATE ROLE sticky_notes_recovery LOGIN`;
      else {
        await admin`CREATE ROLE sticky_notes_backup LOGIN`;
        await admin`CREATE ROLE sticky_notes_moderator LOGIN`;
        await admin`CREATE ROLE sticky_notes_qa LOGIN`;
      }
      await admin`CREATE DATABASE ${admin(database)}`;
      await admin`GRANT CREATE ON DATABASE ${admin(database)} TO sticky_notes_migrator`;
    } finally { await admin.end(); }
    const sql = connect(database);
    runtimes.push(async () => { await sql.end(); });
    const env = {
      NOTES_OPERATOR_ENV: restore ? "local-restore" : "local-qa",
      [restore ? "NOTES_RESTORE_SOCKET" : "NOTES_ADMIN_SOCKET"]: host,
    };
    cli(env, false, "migrate", "--confirm", "production");
    cli(env, true, "migrate", "--dry-run");
    assert.equal((await sql`SELECT FROM pg_namespace WHERE nspname='sticky_notes'`).length, 0);
    cli(env, true, "migrate", "--confirm", database);
    cli(env, false, "migrate", "--confirm", database);
    return { sql, env };
  }

  const source = await cluster(false);
  const dst = await cluster(true);
  const runtime = () => postgres({ host: source.env.NOTES_ADMIN_SOCKET!, database: "sticky_notes_qa",
    username: "sticky_notes_qa", max: 1, port: 5432, ssl: false, prepare: false });
  const unmarked = runtime();
  try {
    await assert.rejects(postgresRepository(unmarked, "br-test").visible(), /Unverified/);
  } finally { await unmarked.end(); }
  await source.sql`ALTER ROLE sticky_notes_qa IN DATABASE sticky_notes_qa SET studio.qa_branch TO 'br-test'`;
  const client = runtime();
  try {
    const other = postgresRepository(client, "br-wrong");
    await assert.rejects(other.attach(randomUUID(), { message: "Rejected" }, testSender()), /Unverified/);
    await assert.rejects(other.visible(), /Unverified/);
    assert.equal((await postgresRepository(client, "br-test").visible()).length, 0);
  } finally { await client.end(); }
  await source.sql`INSERT INTO sticky_notes.notes(request_id, message, status, desktop_x, desktop_y,
    desktop_angle, desktop_height, mobile_x, mobile_y, mobile_angle, mobile_height)
    SELECT gen_random_uuid(), CASE WHEN i=3 THEN '' ELSE 'Private example' END,
    (ARRAY['visible','hidden','deleted'])[i], i*500,0,-2,205,0,i*500,4,215 FROM generate_series(1,3) i`;
  await source.sql`UPDATE sticky_notes.allocator SET desktop_next=4,mobile_next=6`;
  const valid = runtime();
  try {
    const result = await postgresRepository(valid, "br-test").attach(randomUUID(), { message: "QA" }, testSender());
    assert.ok(result.created);
  } finally { await valid.end(); }
  cli(source.env, true, "backup", file, "--dry-run");
  cli(source.env, false, "backup", file, "--confirm", "main");
  assert.equal(existsSync(file), false);
  await source.sql`GRANT DELETE ON sticky_notes.notes TO sticky_notes_backup`;
  cli(source.env, false, "backup", file, "--dry-run");
  await source.sql`REVOKE DELETE ON sticky_notes.notes FROM sticky_notes_backup`;
  cli(source.env, true, "backup", file, "--confirm", "sticky_notes_qa");
  cli(source.env, false, "backup", file, "--confirm", "sticky_notes_qa");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const bytes = readFileSync(file);
  assert.ok(!bytes.includes("Private example"));
  bytes[bytes.length - 1] ^= 1;
  writeFileSync(file + ".bad", bytes, { mode: 0o600 });
  const confirm = ["--confirm", "sticky_notes_restore"];
  cli(source.env, false, "restore", file, ...confirm);
  cli(dst.env, false, "restore", file + ".bad", ...confirm);
  cli(dst.env, true, "restore", file, "--dry-run");
  const empty = async () => assert.equal((await dst.sql`SELECT FROM sticky_notes.notes`).length, 0);
  await empty();
  await dst.sql`ALTER TABLE sticky_notes.allocator ADD CONSTRAINT simulate_rollback CHECK (mobile_next = 0)`;
  cli(dst.env, false, "restore", file, ...confirm);
  await empty();
  await dst.sql`ALTER TABLE sticky_notes.allocator DROP CONSTRAINT simulate_rollback`;
  cli(dst.env, true, "restore", file, ...confirm);
  cli(dst.env, false, "restore", file, ...confirm);
  const snapshot = async (sql: postgres.Sql) => JSON.stringify([
    await sql`SELECT to_jsonb(n)::text AS row FROM sticky_notes.notes n ORDER BY id`,
    await sql`SELECT * FROM sticky_notes.allocator`,
  ]);
  assert.ok(await snapshot(source.sql) === await snapshot(dst.sql));
  assert.equal((await dst.sql`SELECT FROM sticky_notes.recent_submissions`).length, 0);
});
