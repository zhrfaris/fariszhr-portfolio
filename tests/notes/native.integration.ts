import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import postgres from "postgres";
import { verify } from "../../lib/sticky-notes/session";
import { nativePool, type Query } from "../../lib/sticky-notes/native";
import { studioHost, studioBranch } from "../../lib/sticky-notes/config";
import { postgresRepository } from "../../lib/sticky-notes/postgres";
import type { NoteRepository } from "../../lib/sticky-notes/repository";
import { lifecycle, scale, testSender } from "./contract";
import { limits } from "./limits";

// Disposable cluster only. No caller-selected host, account or database.
test("Studio database contract, permissions, admission, replay and moderation", async () => {
  const bin = process.env.STUDIO_TEST_PG_BIN;
  assert.ok(!Object.keys(process.env).some(k => /^PG[A-Z_]/.test(k)));
  assert.ok(bin?.startsWith("/") && !process.env.VERCEL);
  const socket = mkdtempSync("/tmp/studio-notes-");
  const dir = socket + "/data";
  const password = randomBytes(24).toString("hex");
  const operatorPassword = randomBytes(24).toString("hex");
  const target = {kind:"production" as const, host:studioHost, branch:studioBranch,
    endpoint:studioHost.split(".")[0],password};
  const port = Number(execFileSync("python3",["-Ic","import socket; s=socket.socket(); s.bind(('127.0.0.1',0)); print(s.getsockname()[1])"]));
  const cert = (file:string) => execFileSync("openssl",["req","-new","-newkey","rsa:2048","-nodes","-x509",
    "-days","1","-subj","/CN=localhost","-addext","subjectAltName=DNS:localhost",
    "-keyout",socket+"/"+file+".key","-out",socket+"/"+file+".crt"],{stdio:"ignore"});
  const params = ["host=localhost hostaddr=127.0.0.1", "port="+port, "dbname=studio_notes user=studio_notes_runtime",
    "password="+password, "sslrootcert="+socket+"/server.crt", "sslmode=verify-full sslcertmode=disable",
    "channel_binding=require require_auth=scram-sha-256 ssl_min_protocol_version=TLSv1.2 gssencmode=disable",
    "client_encoding=UTF8 connect_timeout=5 tcp_user_timeout=6000 passfile=/dev/null"].join(" ");
  const read = "read only", write = "isolation level read committed";
  const run = (name: string, ...args: string[]) => execFileSync(bin + "/" + name, args,
    { stdio: "pipe", env: { NODE_ENV: "test", PATH: process.env.PATH, LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH, LANG: "C" } });
  const client = (username: string, database = "studio_notes") => postgres({
    host: socket, port, database, username, max: 1, ssl: false, prepare: false, onnotice: () => {},
  });
  let started = false;
  const admin = client("local_admin", "postgres"), db = client("local_admin");
  const moderator = client("studio_notes_moderator"), backup = client("studio_notes_backup");
  const first = nativePool(params), second = nativePool(params);
  const blocked = async (ds:string) => {
    const bad = nativePool(ds);
    try { await assert.rejects(bad.begin(read,async () => true), /transport unavailable/); }
    finally { bad.end(); }
  };
  try {
    run("initdb", "-D", dir, "-U", "local_admin", "--no-locale", "-E", "UTF8", "--auth-local=trust", "--auth-host=reject");
    cert("server"); cert("wrong");
    writeFileSync(dir + "/pg_hba.conf", "local all all trust\nhostssl studio_notes studio_notes_runtime,studio_notes_moderator,studio_notes_expiry 127.0.0.1/32 scram-sha-256\nhost all all all reject\n");
    run("pg_ctl", "-D", dir, "-l", socket + "/log", "-o",
      `-k ${socket} -p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_permissions=0700 -c ssl=on -c ssl_cert_file=${socket}/server.crt -c ssl_key_file=${socket}/server.key -c neon.branch_id=${target.branch} -c neon.endpoint_id=${target.endpoint}`, "start");
    started = true;
    assert.equal((await admin`SELECT inet_server_addr() AS address`)[0].address, null);
    await admin`CREATE ROLE studio_notes_owner NOINHERIT NOLOGIN`;
    await admin.unsafe("CREATE ROLE studio_notes_runtime NOINHERIT LOGIN PASSWORD '" + password + "'");
    await admin.unsafe("CREATE ROLE studio_notes_moderator NOINHERIT LOGIN PASSWORD '" + operatorPassword + "'");
    await admin`CREATE ROLE studio_notes_backup NOINHERIT LOGIN`;
    await admin`CREATE DATABASE studio_notes TEMPLATE template0`;
    await db`REVOKE ALL ON DATABASE studio_notes FROM PUBLIC`;
    await db`REVOKE ALL ON SCHEMA public FROM PUBLIC`;
    await db`GRANT CONNECT ON DATABASE studio_notes TO studio_notes_runtime, studio_notes_moderator, studio_notes_backup`;
    await db`GRANT CREATE ON DATABASE studio_notes TO studio_notes_owner`;
    const migrations = "db/sticky-notes/migrations/";
    for (const file of readdirSync(migrations).filter(name => name.endsWith(".sql")).sort())
      await db.file(migrations + file).simple();
    await db`REVOKE CREATE ON DATABASE studio_notes FROM studio_notes_owner`;

    await blocked(params.replace("host=localhost","host=wrong.invalid"));
    await blocked(params.replace("server.crt","wrong.crt"));
    await blocked(params.replace(password, "invalid"));
    console.log("PASS wrong host, root CA, password");
    const [sanity] = await first.begin(read, async tx => await tx`SELECT ${"a' $1 🧩"}::text AS s, ${true}::bool AS ok, ${47}::int AS n`);
    assert.deepEqual(sanity, {s:"a' $1 🧩",ok:true,n:47});
    let stale: Query | undefined;
    await first.begin(read, async tx => { stale = tx; });
    assert.throws(() => stale!`SELECT 1`);
    await assert.rejects(first.begin(read,async tx => {
      await tx`SET LOCAL neon.project_id = 'unrelated'`;
      await verify(tx,target);
    }), /Unverified/);
    const tasks = await Promise.allSettled(Array.from({length:35}, () =>
      first.begin(read, async tx => {
        const [row] = await tx`SELECT pg_backend_pid() AS pid, pg_sleep(0.003), ssl
          FROM pg_stat_ssl WHERE pid = pg_backend_pid()`;
        assert.equal(row.ssl,true);
        return row.pid;
      })));
    const accepted = tasks.flatMap(r => r.status === "fulfilled" ? [r.value] : []);
    assert.equal(accepted.length,34);
    assert.equal(new Set(accepted).size,2);
    console.log("PASS bounded pool: 2 TLS sessions, 32 queued, overflow rejected, project mismatch rejected");
    const denied = { code: "42501" };
    await assert.rejects(first.begin(write,async tx => await tx`SELECT * FROM sticky_notes.notes`), denied);
    await assert.rejects(first.begin(write,async tx => await tx`SELECT * FROM sticky_notes.recent_submissions`), denied);
    await assert.rejects(first.begin(write,async tx => await tx`UPDATE sticky_notes.allocator SET desktop_next=0`), denied);
    await assert.rejects(first.begin(write,async tx => await tx`DELETE FROM sticky_notes.notes`), denied);
    await assert.rejects(first.begin(write,async tx => await tx`SELECT sticky_notes.moderate(gen_random_uuid(),'deleted')`), denied);
    await assert.rejects(first.begin(write,async tx => await tx`SELECT sticky_notes.expire_submissions()`), denied);
    await assert.rejects(first.begin(write,async tx => await tx`SET ROLE studio_notes_owner`), denied);
    await assert.rejects(backup`SELECT * FROM sticky_notes.recent_submissions`, denied);
    await assert.rejects(backup`DELETE FROM sticky_notes.notes`, denied);
    await assert.rejects(moderator`UPDATE sticky_notes.notes SET message='changed'`, denied);
    await assert.rejects(moderator`SELECT request_id FROM sticky_notes.notes`, denied);
    await assert.rejects(db.begin(tx => verify(tx, target)), /Unverified/);
    await assert.rejects(first.begin(read,tx => verify(tx, {kind:"production", branch:"wrong",
      host:"invalid", endpoint:"wrong", password:""})), /Unverified/);
    await db`GRANT SELECT ON sticky_notes.limits TO studio_notes_runtime`;
    await assert.rejects(first.begin(read,tx => verify(tx, target)), /Unverified/);
    await db`REVOKE SELECT ON sticky_notes.limits FROM studio_notes_runtime`;

    await db`REVOKE EXECUTE ON FUNCTION sticky_notes.lock_hall() FROM studio_notes_runtime`;
    await assert.rejects(first.begin(read,tx => verify(tx, target)), /Unverified/);
    await db`GRANT EXECUTE ON FUNCTION sticky_notes.lock_hall() TO studio_notes_runtime`;
    await db`GRANT MAINTAIN ON sticky_notes.notes TO studio_notes_runtime`;
    await assert.rejects(first.begin(read,tx => verify(tx, target)), /Unverified/);
    await db`REVOKE MAINTAIN ON sticky_notes.notes FROM studio_notes_runtime`;
    await db`ALTER ROLE studio_notes_owner LOGIN`;
    await assert.rejects(first.begin(read,tx => verify(tx, target)), /Unverified/);
    await db`ALTER ROLE studio_notes_owner NOLOGIN`;
    await db`GRANT EXECUTE ON FUNCTION sticky_notes.lock_hall() TO studio_notes_runtime WITH GRANT OPTION`;
    await assert.rejects(first.begin(read,tx => verify(tx,target)),/Unverified/);
    await db`REVOKE GRANT OPTION FOR EXECUTE ON FUNCTION sticky_notes.lock_hall() FROM studio_notes_runtime`;
    console.log("PASS missing execution, grant option, MAINTAIN and owner LOGIN drift rejected");

    const runtimeProof = () => postgresRepository(first,target).proveWindow();
    await runtimeProof();
    const expiryPassword = randomBytes(24).toString("hex");
    await db.unsafe("CREATE ROLE studio_notes_expiry NOINHERIT LOGIN PASSWORD '" + expiryPassword + "'");
    await db`GRANT CONNECT ON DATABASE studio_notes TO studio_notes_expiry`;
    await db`GRANT USAGE ON SCHEMA sticky_notes TO studio_notes_expiry`;
    const expiry = nativePool(params.replace("user=studio_notes_runtime","user=studio_notes_expiry")
      .replace(password,expiryPassword));
    try {
      const validate = () => expiry.begin(read, async tx => {
        await verify(tx,target,"studio_notes_expiry");
        const [row] = await tx`SELECT current_setting('transaction_read_only') = 'on' AS locked`;
        assert.equal(row.locked,true);
      });
      await assert.rejects(validate(),/Unverified/);
      await db`GRANT EXECUTE ON FUNCTION sticky_notes.expire_submissions() TO studio_notes_expiry`;
      await validate();
      await assert.rejects(expiry.begin(read,tx => verify(tx,target)), /Unverified/);
      await assert.rejects(expiry.begin(read,async tx => await tx`SELECT * FROM sticky_notes.notes`), denied);
      await db`GRANT EXECUTE ON FUNCTION sticky_notes.lock_hall() TO studio_notes_expiry`;
      await assert.rejects(validate(),/Unverified/);
      await db`REVOKE EXECUTE ON FUNCTION sticky_notes.lock_hall() FROM studio_notes_expiry`;
      await validate();
    } finally { expiry.end(); }

    const operator = nativePool(params.replace("user=studio_notes_runtime","user=studio_notes_moderator")
      .replace(password,operatorPassword));
    try {
      const validate = () => operator.begin(read,tx => verify(tx,target,"studio_notes_moderator"));
      await validate();
      await assert.rejects(operator.begin(read,tx => verify(tx,target)), /Unverified/);
      await db`GRANT SELECT (request_id) ON sticky_notes.notes TO studio_notes_moderator`;
      await assert.rejects(validate(),/Unverified/);
      await db`REVOKE SELECT (request_id) ON sticky_notes.notes FROM studio_notes_moderator`;
      await validate();
      console.log("PASS independent moderator TLS, runtime impersonation and column drift guards");
    } finally { operator.end(); }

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
    await first.begin(read, async tx => verify(tx,target));
    await assert.rejects(first.begin(read,async tx=>{
      const [row]=await tx`SELECT pg_backend_pid() AS pid`;
      const [killed]=await db`SELECT pg_terminate_backend(${Number(row.pid)}) AS ok`;
      assert.equal(killed.ok,true);
      await tx`SELECT pg_sleep(0.2)`;
    }),/transport unavailable/);
    await first.begin(read, async tx => verify(tx,target));
    await assert.rejects(first.begin(read,async tx=>{
      await tx`SET LOCAL statement_timeout = 40`;
      await tx`SELECT pg_sleep(1)`;
    }),{code:"57014"});
    await first.begin(read,async tx=>verify(tx,target));
    console.log("PASS statement timeout rollback");
    console.log("PASS ACL denials, target mismatch, SQL parameter preservation, stale lease refusal, disconnect and reconnect");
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
    await runtimeProof(); // Nonempty Hall still returns no content.
    await moderator`SELECT sticky_notes.expire_submissions()`;
    console.log("PASS limits, concurrent replay, moderation, SQLSTATE 23514 rollback, retry");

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
    first.end(); second.end();
    await Promise.all([admin,db,moderator,backup].map(c => c.end({timeout:1})));
    if (started) run("pg_ctl", "-D", dir, "-m", "fast", "stop");
    rmSync(socket, {recursive:true, force:true});
  }
});
