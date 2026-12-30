import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { parseDraft, invitation, InvalidPostcard, Limited, Conflict, PermanentlyRejected,
  type Delivery, type Email } from "../lib/archive/postcards/domain";
import { digest, protect } from "../lib/archive/postcards/privacy";
import { postcards } from "../lib/archive/postcards/service";
import { postgresStore } from "../lib/archive/postcards/store";
import { localDatabase } from "../scripts/archive-preview/db/local";

const draft = { number: "011", email: "viewer@example.invalid", name: "Ayu & Ren", message: "On a quiet morning.\nWith love." };
const page = "https://example.invalid/recipient";

test("strict postcard fields, limits, header and address privacy", () => {
  assert.deepEqual(parseDraft(draft), draft);
  for (const field of [{ number: "019" }, { number: "1" }, { email: "x@a" }, { message: "" },
    { name: " x\r\nBcc" }, { email: "a@b.co\nc@d.co" }, { message: "x＠y" }, { message: draft.email },
    { name: "Ren@example.invalid" }, { name: "a".repeat(49) }, { message: "x".repeat(701) },
    { message: "x\n".repeat(25) }, { email: ["foo"] }, { header: "extra" }, { name: "\u202e" }]) {
    assert.throws(() => parseDraft({ ...draft, ...field }), InvalidPostcard);
  }
});

test("transactional HTML encodes untrusted text and includes no tracking or recipient", () => {
  const token = randomBytes(32).toString("base64url");
  const email = invitation(page, token, draft.email, '<img src=x> & "Ren"', new Date());
  assert.ok(email.html.includes("&lt;img src=x&gt; &amp; &quot;Ren&quot;"));
  assert.doesNotMatch(email.html, /<(?:img|script|iframe)\b|viewer@/i);
  assert.equal(email.html.match(/href="/g)?.length, 1);
  assert.ok(email.text.includes(page + "#" + token));
  assert.throws(() => invitation("http://external.invalid", token, "", "", new Date()));
});

test("encrypted fields use fresh nonces and cannot be swapped across rows", () => {
  const vault = protect(randomBytes(32).toString("base64url"));
  const protectedText = vault.seal("one", "body", "private");
  assert.notDeepEqual(protectedText, vault.seal("one", "body", "private"));
  assert.throws(() => vault.open("two", "body", protectedText));
  assert.throws(() => vault.open("one", "address", protectedText));
  protectedText[29] ^= 1;
  assert.throws(() => vault.open("one", "body", protectedText));
});

test("isolated PostgreSQL outbox", { skip: process.env.ARCHIVE_TEST_PG !== "1" }, async t => {
  const { db, secret } = localDatabase("test");
  const store = postgresStore(db);
  const vault = protect(secret);
  const sent = new Map<string, Email>();
  let calls = 0;
  let fail: "temporary" | "after" | "permanent" | null = null;
  const mock: Delivery = {
    async send(id, email) {
      calls++;
      if (fail === "temporary") throw new Error("retry");
      if (fail === "permanent") throw new PermanentlyRejected();
      if (!sent.has(id)) sent.set(id, email);
      if (fail === "after") throw new Error("lost acknowledgement");
    },
  };
  const app = postcards(store, secret, mock, page);
  async function reset() {
    await db`DELETE FROM archive.cards`;
    await db`DELETE FROM archive.limits`;
    calls = 0;
    sent.clear();
    fail = null;
  }
  try {
    const [info] = await db`SELECT current_database() AS name, inet_server_addr() IS NULL AS local`;
    assert.ok(info.name === "archive_test" && info.local);
    await reset();
    await t.test("parallel submits, stable idempotency, encrypted data and one delivery", async () => {
      const key = randomUUID();
      const results = await Promise.all(Array.from({ length: 10 }, () => app.submit(draft, key, "one")));
      assert.equal(new Set(results.map(r => r.id)).size, 1);
      const id = results[0].id;
      assert.equal((await app.submit(draft,key,"changed-network")).id, id);
      await assert.rejects(app.submit({ ...draft, number: "018" }, key, "one"), Conflict);
      const [row] = await db`SELECT * FROM archive.cards`;
      const token = vault.capability(id);
      assert.deepEqual(row.capability_hash, digest(token));
      assert.equal(await app.read(token), null);
      for (const value of [draft.email,draft.message,draft.name,key,token]) {
        assert.ok(!JSON.stringify(row).includes(value));
        assert.ok(!row.body.includes(value) && !row.destination.includes(value));
      }
      assert.equal(row.expires_at.getTime() - row.created_at.getTime(), 30 * 86400000);
      await Promise.all(Array.from({ length: 8 }, () => app.dispatch(id)));
      assert.equal(calls,1);
      const [delivered] = await db`SELECT destination, state FROM archive.cards`;
      assert.equal(delivered.state,"sent");
      assert.equal(delivered.destination,null);
      assert.equal(sent.get(id)?.to,draft.email);
      assert.ok(sent.get(id)?.text.includes(page + "#" + token));
      assert.equal((await app.submit(draft,key,"one")).state, "sent");
    });
    await t.test("repeat, concurrent forwarded reads, invalid and expired links, cleanup", async () => {
      const token = vault.capability([...sent.keys()][0]);
      const views = await Promise.all(Array.from({length:8},()=>app.read(token)));
      for (const view of views) {
        assert.equal(view?.message,draft.message);
        assert.equal(view?.to, "You");
        assert.ok(!JSON.stringify(view).includes(draft.email));
      }
      assert.equal(await app.read("x".repeat(43)),null);
      assert.equal(await app.read("bad"),null);
      const keep = await app.submit({...draft,number:"018"},randomUUID(),"one");
      await db`UPDATE archive.cards SET expires_at=now() WHERE state='sent'`;
      assert.equal(await app.read(token),null);
      await db`UPDATE archive.limits SET resets=now()`;
      const cleanup = await app.cleanup();
      assert.equal(cleanup.cards,1);
      assert.ok(cleanup.buckets>0);
      assert.equal((await db`SELECT id FROM archive.cards`)[0].id,keep.id);
      assert.equal((await app.cleanup()).cards,0);
    });
    await t.test("concurrent API confirmations agree, including a lost HTTP reply", async () => {
      await reset();
      const key = randomUUID();
      const receipt = await app.submit(draft, key, "preview");
      const replies = await Promise.all(Array.from({ length: 8 }, () => app.confirm(receipt)));
      assert.ok(replies.every(Boolean));
      assert.equal(await app.confirm(await app.submit(draft, key, "preview")), true);
      assert.equal(calls, 1);
      assert.equal(sent.size, 1);
    });
    await t.test("timeout after acceptance, durable retry and stale lease", async () => {
      await reset();
      const {id}=await app.submit(draft,randomUUID(),"one");
      fail="after";
      assert.equal(await app.dispatch(),"queued");
      assert.equal(await app.dispatch(),"idle");
      assert.equal(sent.size,1);
      await db`UPDATE archive.cards SET due_at=now()`;
      const old=await store.claim();
      assert.ok(old);
      await db`UPDATE archive.cards SET due_at=now()`;
      fail=null;
      assert.equal(await app.dispatch(),"sent");
      assert.equal(await store.finish(old,"failed"),false);
      assert.equal(calls,2);
      assert.equal(sent.size,1);
      assert.ok(await app.read(vault.capability(id)));
    });
    await t.test("retry exhaustion, permanent rejection and overdue address erasure",async()=>{
      await reset();
      const {id}=await app.submit(draft,randomUUID(),"one");
      fail="temporary";
      for (let n=1;n<=6;n++) {
        assert.equal(await app.dispatch(id), n===6?"failed":"queued");
        await db`UPDATE archive.cards SET due_at=now()`;
      }
      assert.equal(await app.dispatch(id),"idle");
      fail="permanent";
      await app.submit(draft,randomUUID(),"one");
      assert.equal(await app.dispatch(),"failed");
      await app.submit(draft,randomUUID(),"one");
      await db`UPDATE archive.cards SET created_at=now()-interval '25 hours',
        expires_at=now()+interval '27 days' WHERE state='queued'`;
      assert.equal((await app.cleanup()).abandoned,1);
      assert.equal((await db`SELECT id FROM archive.cards WHERE destination IS NOT NULL`).length,0);
    });
    await t.test("atomic recipient, actor and ingress limits, including rollback and reset",async()=>{
      await reset();
      const attempts=await Promise.allSettled(Array.from({length:8},(_,i)=>app.submit(draft,randomUUID(),String(i))));
      assert.equal(attempts.filter(a=>a.status==="fulfilled").length,3);
      assert.equal((await db`SELECT id FROM archive.cards`).length,3);
      await assert.rejects(app.submit({...draft,email:draft.email.toUpperCase()},randomUUID(),"other"),Limited);
      await reset();
      for (let n=0;n<5;n++) await app.submit({...draft,email:n+draft.email},randomUUID(),"one");
      await assert.rejects(app.submit(draft,randomUUID(),"one"),Limited);
      for(let i=0;i<30;i++) await app.ingress("submit","two");
      await assert.rejects(app.ingress("submit","two"),Limited);
      for (let i = 0; i < 120; i++) await app.ingress("view", "reader");
      await assert.rejects(app.ingress("view", "reader"), Limited);
      await db`UPDATE archive.limits SET resets=now()`;
      await app.ingress("submit","two");
      await db`UPDATE archive.limits SET hits=100,resets=now()+interval '1 hour' WHERE bucket=${vault.tag("rate/total","all")}`;
      await assert.rejects(app.submit(draft,randomUUID(),"new"),Limited);
    });
    await t.test("a daily denial rolls back the per-second debit", async () => {
      await reset();
      const second = {key:vault.tag("provider","second"),limit:1,seconds:1};
      const day = {key:vault.tag("provider","day"),limit:40,seconds:86400};
      await store.allow({...day,cost:40});
      await assert.rejects(store.allow(second,day), Limited);
      const [row] = await db`SELECT hits FROM archive.limits WHERE bucket = ${second.key}`;
      assert.equal(row, undefined);
      await db`UPDATE archive.limits SET resets=now()`;
      await store.allow(second,day);
      const [usage] = await db`SELECT hits FROM archive.limits WHERE bucket = ${day.key}`;
      assert.equal(usage.hits,1);
    });
    await t.test("preserve an in-flight final lease and stop before the provider retry deadline", async () => {
      await reset();
      const {id} = await app.submit(draft,randomUUID(),"one");
      const lease = await store.claim(id);
      assert.ok(lease);
      await db`UPDATE archive.cards SET created_at=now()-interval '23 hours 59 minutes 30 seconds',
        expires_at=now()+interval '28 days' WHERE id=${id}`;
      assert.equal((await app.cleanup()).abandoned,0);
      await db`UPDATE archive.cards SET due_at=now() WHERE id=${id}`;
      assert.equal(await app.dispatch(id),"idle");
      assert.equal((await app.cleanup()).abandoned,1);
      assert.equal(await store.finish(lease,"sent"),false);
      assert.equal(calls,0);
    });
    await t.test("atomic media reservations and 40 global submissions per window", async()=>{
      await reset();
      const key = vault.tag("media","test");
      const results = await Promise.allSettled(Array.from({length:10},()=>store.allow({key,limit:7,seconds:60,cost:2})));
      assert.equal(results.filter(x=>x.status==="fulfilled").length,3);
      await assert.rejects(store.allow({key,limit:7,seconds:60,cost:8}),Limited);
      const submit = (i:number)=>app.submit({...draft,email:i+draft.email},randomUUID(),"source-"+i);
      for(let i=1;i<=40;i++) await submit(i);
      await assert.rejects(submit(41),Limited);
    });
    await reset();
  } finally {
    await db.end();
  }
});
