import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { SubmissionLimit, type NoteRepository } from "../../lib/sticky-notes/repository";
import { testSender } from "./contract";

// Run only in the disposable database created by postgres.integration.ts.
export async function limits(db: Sql, a: NoteRepository, b: NoteRepository) {
  const visitor = testSender();
  const count = async () => (await db`SELECT count(*)::integer AS n FROM sticky_notes.recent_submissions`)[0].n;
  const batch = async (send: (i: number, repo: NoteRepository) => Promise<unknown>, expected: number) => {
    const results = await Promise.allSettled(Array.from({ length: 16 }, (_, i) => send(i, i % 2 ? a : b)));
    assert.equal(results.filter(r => r.status === "fulfilled").length, expected);
    for (const r of results) if (r.status === "rejected") assert.ok(r.reason instanceof SubmissionLimit);
  };
  const key = randomUUID(), message = { message: "First" };
  const prior = await a.attach(key, message, visitor);
  await batch((i, repo) => repo.attach(randomUUID(), { message: "Race " + i }, visitor), 2);
  assert.equal(await count(), 3);
  assert.deepEqual(await b.attach(key, message, visitor), { note: prior.note, created: false });
  assert.equal(await count(), 3);
  // When both apply, edits must not bypass an active sender limit.
  await assert.rejects(b.attach(randomUUID(), message, visitor), { duplicate: false });
  await assert.rejects(a.attach(randomUUID(), { message: "Fourth" }, visitor),
    err => err instanceof SubmissionLimit && err.retryAfter > 0 && err.retryAfter <= 60);
  const peer = testSender();
  await batch((_, repo) => repo.attach(randomUUID(), message, peer), 1);
  assert.equal(await count(), 4);
  await assert.rejects(b.attach(randomUUID(), message, peer), { duplicate: true });

  // Age events inside this scratch database instead of waiting an hour.
  for (let i = 3; i < 20; i++) {
    await db`UPDATE sticky_notes.recent_submissions SET accepted_at = clock_timestamp() - interval '61 seconds'`;
    await b.attach(randomUUID(), message, visitor);
  }
  await assert.rejects(a.attach(randomUUID(), { message: "Hourly" }, visitor),
    err => err instanceof SubmissionLimit && err.retryAfter > 3400 && err.retryAfter <= 3600);
  await db`UPDATE sticky_notes.recent_submissions SET accepted_at = clock_timestamp() - interval '61 minutes'`;
  await db`UPDATE sticky_notes.limits SET global_minute = 4, global_hour = 5`;
  await batch((_, repo) => repo.attach(randomUUID(), message, testSender()), 4);
  assert.equal(await count(), 4);
  await db`UPDATE sticky_notes.recent_submissions SET accepted_at = clock_timestamp() - interval '2 minutes'`;
  await batch((_, repo) => repo.attach(randomUUID(), message, testSender()), 1);
  assert.equal(await count(), 5);
  // All peers behind the NAT have independent signed browser identities.
  await db`UPDATE sticky_notes.limits SET global_minute = DEFAULT, global_hour = DEFAULT, network_hour = DEFAULT`;
  await db`TRUNCATE sticky_notes.recent_submissions`;
  const shared = testSender().network;
  const fresh = () => ({ ...testSender(), network: shared });
  for (let i = 0; i < 2; i++) {
    await batch((_, repo) => repo.attach(randomUUID(), message, fresh()), 16);
  }
  await batch((_, repo) => repo.attach(randomUUID(), message, fresh()), 4);
  assert.equal(await count(), 36);
  const rotated = testSender();
  rotated.network[1] = shared[0];
  await assert.rejects(b.attach(randomUUID(), message, rotated), SubmissionLimit);
  assert.ok((await b.attach(randomUUID(), message, testSender())).created);
  await db`UPDATE sticky_notes.recent_submissions SET accepted_at = clock_timestamp() - interval '1 minute'`;
  await db`UPDATE sticky_notes.limits SET network_hour = 37`;
  assert.ok((await a.attach(randomUUID(), message, rotated)).created);
  await assert.rejects(a.attach(randomUUID(), message, rotated),
    err => err instanceof SubmissionLimit && err.retryAfter > 3500 && err.retryAfter <= 3540);
  await db`UPDATE sticky_notes.recent_submissions SET accepted_at = clock_timestamp() - interval '1 hour'`;
  assert.ok((await b.attach(randomUUID(), message, rotated)).created);
  assert.equal(await count(), 1);
  await db`TRUNCATE sticky_notes.recent_submissions, sticky_notes.notes`;
  await db`UPDATE sticky_notes.limits SET global_minute = DEFAULT, global_hour = DEFAULT, network_hour = DEFAULT`;
  await db`UPDATE sticky_notes.allocator SET desktop_next = 0, mobile_next = 0`;
  console.log("Verified sender, global, duplicates, retries, expiry, two pools");
}
