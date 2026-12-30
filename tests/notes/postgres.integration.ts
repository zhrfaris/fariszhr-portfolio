import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { test } from "node:test";
import postgres from "postgres";
import { verify } from "../../lib/sticky-notes/session";
import { pool } from "../../lib/sticky-notes/connection";
import { postgresRepository } from "../../lib/sticky-notes/postgres";
import type { NoteRepository } from "../../lib/sticky-notes/repository";
import { lifecycle, scale, testSender } from "./contract";
import { limits } from "./limits";

// Disposable cluster only. No caller-selected host, account or database.
test("Studio database contract, permissions, admission, replay and moderation", async () => {
  const bin = process.env.STUDIO_TEST_PG_BIN;
  assert.ok(bin?.startsWith("/") && !process.env.VERCEL);
  const socket = mkdtempSync("/tmp/studio-notes-");
  const dir = socket + "/data";
  const target = { kind: "local" as const, socket };
  const run = (name: string, ...args: string[]) => execFileSync(bin + "/" + name, args,
    { stdio: "pipe", env: { NODE_ENV: "test", PATH: process.env.PATH, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH, LANG: "C" } });
  const client = (username: string, database = "studio_notes") => postgres({
    host: socket, port: 5432, database, username, max: 1, ssl: false, prepare: false, onnotice: () => {},
  });
  let started = false;
  const admin = client("local_admin", "postgres"), db = client("local_admin");
  const moderator = client("studio_notes_moderator"), backup = client("studio_notes_backup");
  const first = pool(target), second = pool(target);
  try {
    run("initdb", "-D", dir, "-U", "local_admin", "--no-locale", "-E", "UTF8", "--auth-local=trust", "--auth-host=reject");
    run("pg_ctl", "-D", dir, "-l", socket + "/log", "-o",
      "-k " + socket + " -c listen_addresses='' -c cluster_name=studio_local -c unix_socket_permissions=0700", "start");
    started = true;
    assert.equal((await admin`SELECT inet_server_addr() AS address`)[0].address, null);
    await admin`CREATE ROLE studio_notes_owner NOLOGIN`;
    await admin`CREATE ROLE studio_notes_runtime LOGIN`;
    await admin`CREATE ROLE studio_notes_moderator LOGIN`;
    await admin`CREATE ROLE studio_notes_backup LOGIN`;
    await admin`CREATE DATABASE studio_notes TEMPLATE template0`;
    await db`REVOKE ALL ON DATABASE studio_notes FROM PUBLIC`;
    await db`REVOKE ALL ON SCHEMA public FROM PUBLIC`;
    await db`GRANT CONNECT ON DATABASE studio_notes TO studio_notes_runtime, studio_notes_moderator, studio_notes_backup`;
    await db`GRANT CREATE ON DATABASE studio_notes TO studio_notes_owner`;
    const migrations = "db/sticky-notes/migrations/";
    for (const file of readdirSync(migrations).filter(name => name.endsWith(".sql")).sort())
      await db.file(migrations + file).simple();
    await db`REVOKE CREATE ON DATABASE studio_notes FROM studio_notes_owner`;

    const denied = { code: "42501" };
    await assert.rejects(first`SELECT * FROM sticky_notes.notes`, denied);
    await assert.rejects(first`SELECT * FROM sticky_notes.recent_submissions`, denied);
    await assert.rejects(first`UPDATE sticky_notes.allocator SET desktop_next=0`, denied);
    await assert.rejects(first`DELETE FROM sticky_notes.notes`, denied);
    await assert.rejects(first`SELECT sticky_notes.moderate(gen_random_uuid(),'deleted')`, denied);
    await assert.rejects(first`SELECT sticky_notes.expire_submissions()`, denied);
    await assert.rejects(first`SET ROLE studio_notes_owner`, denied);
    await assert.rejects(backup`SELECT * FROM sticky_notes.recent_submissions`, denied);
    await assert.rejects(backup`DELETE FROM sticky_notes.notes`, denied);
    await assert.rejects(moderator`UPDATE sticky_notes.notes SET message='changed'`, denied);
    await assert.rejects(moderator`SELECT request_id FROM sticky_notes.notes`, denied);
    await assert.rejects(db.begin(tx => verify(tx, target)), /Unverified/);
    await assert.rejects(first.begin(tx => verify(tx, {kind:"production", branch:"wrong",
      host:"invalid", endpoint:"wrong", password:""})), /Unverified/);
    await db`GRANT SELECT ON sticky_notes.limits TO studio_notes_runtime`;
    await assert.rejects(first.begin(tx => verify(tx, target)), /Unverified/);
    await db`REVOKE SELECT ON sticky_notes.limits FROM studio_notes_runtime`;

    // Combine separate operator and application roles in the test harness only.
    function contract(sql: typeof first): NoteRepository {
      const repo = postgresRepository(sql, target);
      return {
        attach: repo.attach,
        visible: area => repo.visible(area ?? {layout:"desktop", left:-8000, right:8000, top:-8000, bottom:8000}),
        async moderate(id, action) {
          const [row] = await moderator`SELECT sticky_notes.moderate(${id},${action}) AS changed`;
          return row.changed;
        },
      };
    }
    const a = contract(first), b = contract(second);
    await limits(db, a, b);
    await lifecycle(a, b);
    const [deleted] = await backup`SELECT message,name FROM sticky_notes.notes WHERE status='deleted'`;
    assert.equal(deleted.message + deleted.name, "");
    const before = await db`SELECT * FROM sticky_notes.allocator`;
    const markers = await db`SELECT count(*) FROM sticky_notes.recent_submissions`;
    const key = randomUUID();
    await db`ALTER TABLE sticky_notes.notes ADD CONSTRAINT simulated CHECK(false) NOT VALID`;
    await assert.rejects(a.attach(key, {message:"Atomic write"}, testSender()), {code:"23514"});
    await db`ALTER TABLE sticky_notes.notes DROP CONSTRAINT simulated`;
    assert.deepEqual(await db`SELECT * FROM sticky_notes.allocator`, before);
    assert.deepEqual(await db`SELECT count(*) FROM sticky_notes.recent_submissions`, markers);
    assert.equal((await b.attach(key, {message:"Atomic write"}, testSender())).created, true);
    const cli = (...args: string[]) => execFileSync(process.execPath, [
      "--conditions=react-server", "--import", "tsx", "scripts/studio-notes/moderate.ts", ...args,
    ], {stdio:"pipe", encoding:"utf8", env:{NODE_ENV:"test",PATH:process.env.PATH, STUDIO_NOTES_SOCKET:socket}});
    const [entry] = JSON.parse(cli("search","--text","Atomic write"));
    assert.equal(entry.message,"Atomic write");
    assert.ok(!("request_id" in entry));
    assert.throws(() => cli("delete",entry.id));
    cli("hide",entry.id);
    assert.ok(!(await a.visible()).some(note => note.id===entry.id));
    cli("restore",entry.id);
    assert.ok((await a.visible()).some(note => note.id===entry.id));
    await db`INSERT INTO sticky_notes.recent_submissions(accepted_at,sender_tag,message_tag)
      VALUES (now()-interval '61 minutes',repeat('b',64),repeat('c',64))`;
    const [expected] = await db`SELECT count(*)::int AS n FROM sticky_notes.recent_submissions
      WHERE accepted_at > now()-interval '1 hour'`;
    assert.ok(expected.n>0);
    cli("expire");
    cli("expire");
    const [after] = await db`SELECT count(*)::int AS n FROM sticky_notes.recent_submissions`;
    assert.equal(after.n,expected.n);
    await db.begin(async tx => {
      await tx`SELECT pg_advisory_xact_lock(176669,1)`;
      assert.throws(() => cli("expire"));
    });
    await db`GRANT SELECT (request_id) ON sticky_notes.notes TO studio_notes_moderator`;
    assert.throws(() => cli("latest"));
    await db`REVOKE SELECT (request_id) ON sticky_notes.notes FROM studio_notes_moderator`;
    cli("delete",entry.id,"--confirm",entry.id);
    assert.throws(() => cli("restore",entry.id));
    console.log("PASS CLI search, hide, restore, delete guard, ACL drift, expiry, duplicate run and overlap guard");

    if (process.env.STUDIO_TEST_SCALE === "1") {
      // The default limits have already been exercised above. Raise only the
      // global ceiling in this disposable cluster to stress real admission.
      await db`UPDATE sticky_notes.limits SET global_minute=12000, global_hour=12000`;
      const large = (repo: NoteRepository): NoteRepository => ({
        ...repo,
        async visible(area) {
          if (area) return repo.visible(area);
          const [row] = await backup`SELECT array_agg(id ORDER BY created_at,id) AS ids
            FROM sticky_notes.notes WHERE status='visible'`;
          const byId = new Map<string, Awaited<ReturnType<typeof repo.visible>>[number]>();
          for (let x = -24000; x < 24000; x += 16000) {
            for (let y = -24000; y < 24000; y += 16000) {
              for (const note of await repo.visible({layout:"desktop", left:x, top:y,
                right:x+16000, bottom:y+16000})) byId.set(note.id, note);
            }
          }
          assert.equal(byId.size, row.ids.length);
          return (row.ids as string[]).map(id => byId.get(id)!);
        },
      });
      await scale(large(a), large(b));
    }
  } finally {
    await Promise.all([admin,db,first,second,moderator,backup].map(c => c.end({timeout:1})));
    if (started) run("pg_ctl", "-D", dir, "-m", "fast", "stop");
    rmSync(socket, {recursive:true, force:true});
  }
});
