import type { ISql, Sql, TransactionSql } from "postgres";
import { Conflict, Limited } from "./domain";

export type Quota = { key: Buffer; limit: number; seconds: number; cost?: number };
type Entry = { id: string; request: Buffer; fingerprint: Buffer; capability: Buffer; body: Buffer; destination: Buffer };
export type Receipt = { id: string; state: "queued" | "leased" | "failed" | "sent" };
type Content = { id: string; body: Buffer; expires: Date };
type Job = Content & { destination: Buffer; lease: string; attempts: number };

export interface CardStore {
  allow(quota: Quota, ...additional: Quota[]): Promise<void>;
  insert(entry: Entry, quotas: Quota[]): Promise<Receipt>;
  status(id: string): Promise<Receipt["state"] | undefined>;
  claim(id?: string): Promise<Job | undefined>;
  finish(job: Job, result: "sent" | "failed" | "queued"): Promise<boolean>;
  find(capability: Buffer): Promise<Content | undefined>;
  cleanup(): Promise<{ cards: number; buckets: number; abandoned: number }>;
}

async function debit(sql: ISql, quota: Quota) {
  const cost = quota.cost ?? 1;
  if (!Number.isSafeInteger(cost) || cost <= 0 || cost > quota.limit) throw new Limited();
  const rows = await sql`
    INSERT INTO archive.limits AS l (bucket, hits, resets)
      VALUES (${quota.key}, ${cost}, now() + make_interval(secs => ${quota.seconds}))
    ON CONFLICT (bucket) DO UPDATE SET
      hits = CASE WHEN l.resets <= now() THEN excluded.hits ELSE l.hits + excluded.hits END,
      resets = CASE WHEN l.resets <= now() THEN excluded.resets ELSE l.resets END
    WHERE l.resets <= now() OR l.hits + excluded.hits <= ${quota.limit}
    RETURNING hits`;
  if (!rows.length) throw new Limited();
}

export function postgresStore(db: Sql | TransactionSql, check?: () => Promise<void>): CardStore {
  const atomic = <T>(work:(sql:TransactionSql)=>Promise<T>) =>
    "begin" in db ? db.begin(work) : db.savepoint(work);
  return {
    async allow(quota, ...additional) {
      await check?.();
      if (!additional.length) return debit(db, quota);
      await atomic(async sql => {
        for (const item of [quota, ...additional]) await debit(sql, item);
      });
    },
    async insert(entry, quotas) {
      await check?.();
      // The encrypted payload doubles as the outbox row. A quota failure
      // rolls the row and all preceding debits back in the same transaction.
      return atomic(async sql => {
        const [created] = await sql<Receipt[]>`
          INSERT INTO archive.cards (id, request_hash, payload_hash, capability_hash, body, destination)
          VALUES (${entry.id}, ${entry.request}, ${entry.fingerprint}, ${entry.capability}, ${entry.body}, ${entry.destination})
          ON CONFLICT (request_hash) DO NOTHING RETURNING id, state`;
        if (created) {
          for (const quota of quotas) await debit(sql, quota);
          return created;
        }
        const [previous] = await sql<Receipt[]>`
          SELECT id, state FROM archive.cards
          WHERE request_hash = ${entry.request} AND payload_hash = ${entry.fingerprint} AND expires_at > now()`;
        if (!previous) throw new Conflict();
        return previous;
      });
    },
    async status(id) {
      await check?.();
      const [row] = await db<Receipt[]>`
        SELECT id, state FROM archive.cards WHERE id = ${id} AND expires_at > now()`;
      return row?.state;
    },
    async claim(id) {
      await check?.();
      // No external I/O holds a database lock. A crashed worker loses its
      // lease after 60 seconds. Only the current lease can commit a result.
      const [job] = await db<Job[]>`
        WITH candidate AS (
          SELECT id FROM archive.cards
          WHERE state IN ('queued','leased') AND due_at <= now() AND attempts < 6
            -- Leave a complete lease inside the provider's idempotency window.
            AND created_at > now() - interval '24 hours' + interval '60 seconds'
            AND expires_at > now() + interval '60 seconds'
            ${id ? db`AND id = ${id}` : db``}
          ORDER BY due_at, id FOR UPDATE SKIP LOCKED LIMIT 1
        )
        UPDATE archive.cards c SET state = 'leased', lease = gen_random_uuid(),
          attempts = attempts + 1, due_at = now() + interval '60 seconds'
        FROM candidate WHERE c.id = candidate.id
        RETURNING c.id, body, expires_at AS expires, destination, lease, attempts`;
      return job;
    },
    async finish(job, result) {
      await check?.();
      const retry = result === "queued";
      const delay = Math.min(3600, 30 * 2 ** (job.attempts - 1));
      const rows = await db`
        UPDATE archive.cards SET state = ${result}, lease = NULL,
          destination = CASE WHEN ${retry} THEN destination ELSE NULL END,
          due_at = now() + make_interval(secs => ${delay})
        WHERE id = ${job.id} AND lease = ${job.lease} AND state = 'leased'
        RETURNING id`;
      return rows.length === 1;
    },
    async find(hash) {
      await check?.();
      const [card] = await db<Content[]>`
        SELECT id, body, expires_at AS expires FROM archive.cards
        WHERE capability_hash = ${hash} AND state = 'sent' AND expires_at > now()`;
      return card;
    },
    async cleanup() {
      await check?.();
      // Repeat in bounded batches. Concurrent workers skip locked rows.
      const cards = await db`
        DELETE FROM archive.cards WHERE id IN (SELECT id FROM archive.cards
          WHERE expires_at <= now() ORDER BY expires_at FOR UPDATE SKIP LOCKED LIMIT 250)`;
      const buckets = await db`
        DELETE FROM archive.limits WHERE bucket IN (SELECT bucket FROM archive.limits
          WHERE resets <= now() ORDER BY resets FOR UPDATE SKIP LOCKED LIMIT 250)`;
      const abandoned = await db`
        UPDATE archive.cards SET state = 'failed', destination = NULL, lease = NULL
        WHERE id IN (SELECT id FROM archive.cards WHERE state IN ('queued','leased')
          AND (state <> 'leased' OR due_at <= now())
          AND (created_at <= now() - interval '24 hours' + interval '60 seconds'
            OR (attempts >= 6 AND due_at <= now()))
          FOR UPDATE SKIP LOCKED LIMIT 250)`;
      return { cards: cards.count, buckets: buckets.count, abandoned: abandoned.count };
    },
  };
}
