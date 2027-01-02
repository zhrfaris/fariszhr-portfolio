import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { postcards } from "../lib/archive/postcards/service";
import type { CardStore } from "../lib/archive/postcards/store";
import type { Email } from "../lib/archive/postcards/domain";
import { mailPhoto } from "../scripts/archive-release/mail-photo";
import { recipient } from "../lib/archive/release/policy";
import { projectionBytes, releaseMedia } from "../lib/archive/release/media";
import projection from "../lib/archive/release/projection.json";
import { digest } from "../lib/archive/postcards/privacy";

test("a stub delivery points to the same public plate and a fragment-only private letter", async () => {
  const bytes = projectionBytes(projection);
  const journal = releaseMedia(bytes, digest(bytes.toString()).toString("hex"));
  assert.throws(() => mailPhoto("019"));
  for (const number of ["001", "007", "016", "018"]) {
    const expires = new Date(Date.now() + 60000);
    let entry: Parameters<CardStore["insert"]>[0];
    let mail: Email | undefined;
    const store: CardStore = {
      async insert(value) { entry = value; return { id: value.id, state: "queued" }; },
      async claim() { return { ...entry, expires, attempts: 1, lease: randomUUID() }; },
      async finish() { return true; },
      async find(key) { return entry.capability.equals(key) ? { ...entry, expires } : undefined; },
      async status() { return "sent"; }, async allow() {}, async cleanup() { throw Error(); },
    };
    const service = postcards(store, randomBytes(32).toString("base64url"),
      { async send(_, value) { mail = value; } }, recipient, mailPhoto);
    const draft = { number, email: "receiver@example.invalid", name: "Faris <QA>", message: "Private text" };
    await service.submit(draft, randomUUID(), "fixture");
    assert.equal(await service.dispatch(), "sent");
    assert.ok(mail);
    const photo = journal.plate(number)!;
    const token = mail.text.split(recipient + "#")[1].slice(0, 43);
    assert.ok(mail.html.includes(recipient + "#" + token));
    assert.ok(mail.html.includes("Faris &lt;QA&gt;"));
    assert.match(mail.html, /<table role="presentation"[^>]+max-width:536px/);
    assert.match(mail.html, /<td style="padding:56px 28px/);
    assert.match(mail.html, /width="183"[^>]*>.*bgcolor="#B02E20"/);
    assert.equal(mail.html.match(/href="/g)?.length, 1);
    for (const body of [mail.html, mail.text]) {
      assert.ok(body.includes("Read the message") && body.includes(number));
      assert.ok(!body.includes(draft.message) && !body.includes(draft.email));
    }
    assert.deepEqual(Array.from(mail.html.matchAll(/src="([^"]+)"/g), m => m[1]),
      [photo.sources!.find(s => s.img_width === 1080)!.img_url, photo.chapter.seal]);
    assert.deepEqual(await service.read(token), { number, from: draft.name, to: "You",
      message: draft.message, expires: expires.getTime() });
  }
});
