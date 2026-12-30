import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { realpathSync, statSync } from "node:fs";
import { operatorTarget } from "../../scripts/notes/operator";
import { isAbsolute } from "node:path";
import { test } from "node:test";
import postgres from "postgres";
import { postgresRepository } from "../../lib/sticky-notes/postgres";
import { limits } from "./limits";
import { lifecycle, scale, testSender } from "./contract";

// Explicit local Unix socket only. No production connection string or default
// PG database is ever used to apply a migration.
test("PostgreSQL reservations across independent pools", async () => {
  assert.equal(operatorTarget("migrate"), "local-qa");
  const host = process.env.NOTES_TEST_SOCKET;
  assert.ok(host && isAbsolute(host) && realpathSync(host) === host && !/[,:]/.test(host));
  const dir = statSync(host);
  assert.ok(dir.isDirectory() && dir.uid === process.getuid?.() && !(dir.mode & 0o077));
  const opts = { host, username: "notes_qa", prepare: false, connect_timeout: 3 };
  const admin = postgres({ ...opts, database: "postgres", max: 1 });
  const database = "notes_test_" + randomUUID().replaceAll("-", "");
  let created = false;
  try {
    const [server] = await admin`SELECT inet_server_addr() AS address, current_user AS role, current_setting('cluster_name') AS cluster`;
    assert.equal(server.cluster, "sticky_notes_qa");
    assert.equal(server.address, null);
    assert.equal(server.role, "notes_qa");
    await admin`CREATE DATABASE ${admin(database)}`;
    created = true;
    const db = postgres({ ...opts, database, max: 1 });
    const other = postgres({ ...opts, database, max: 5 });
    try {
      await db.file("db/sticky-notes/migrations/001_hall.sql").simple();
      await db.file("db/sticky-notes/migrations/002_submission_limits.sql").simple();
      await db.file("db/sticky-notes/migrations/003_network_limits.sql").simple();
      const a = postgresRepository(db), b = postgresRepository(other);
      await limits(db, a, b);
      await lifecycle(a, b);
      const [tombstone] = await db`SELECT message, name FROM sticky_notes.notes WHERE status = 'deleted'`;
      assert.equal(tombstone.message + tombstone.name, "");
      await assert.rejects(db`INSERT INTO sticky_notes.notes
        (request_id, message, desktop_x, desktop_y, desktop_angle, desktop_height,
         mobile_x, mobile_y, mobile_angle, mobile_height)
        SELECT gen_random_uuid(), 'collision', desktop_x, desktop_y, desktop_angle, desktop_height,
               mobile_x, mobile_y, mobile_angle, mobile_height FROM sticky_notes.notes LIMIT 1`,
        { code: "23P01" });
      // Induce a failure after inserting, before committing the cursor.
      const events = await db`SELECT count(*) FROM sticky_notes.recent_submissions`;
      const before = await db`SELECT * FROM sticky_notes.allocator`;
      const key = randomUUID();
      await db`ALTER TABLE sticky_notes.allocator ADD CONSTRAINT simulate_failure CHECK (false) NOT VALID`;
      await assert.rejects(a.attach(key, { message: "Atomic write" }, testSender()), { code: "23514" });
      await db`ALTER TABLE sticky_notes.allocator DROP CONSTRAINT simulate_failure`;
      assert.deepEqual(await db`SELECT * FROM sticky_notes.allocator`, before);
      assert.deepEqual(await db`SELECT count(*) FROM sticky_notes.recent_submissions`, events);
      assert.equal((await db`SELECT 1 FROM sticky_notes.notes WHERE request_id = ${key}`).length, 0);
      assert.equal((await b.attach(key, { message: "Atomic write" }, testSender())).created, true);
      // Exercise the placement workload separately from the default rate policy.
      await db`UPDATE sticky_notes.limits SET global_minute = 12000, global_hour = 12000`;
      await scale(a, b);
    } finally {
      await Promise.all([db.end(), other.end()]);
    }
  } finally {
    if (created) await admin`DROP DATABASE ${admin(database)}`;
    await admin.end();
  }
});
