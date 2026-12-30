import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import type { PlacedNote } from "../../components/studio/sticky-notes/model";
import { overlaps } from "../../components/studio/sticky-notes/layout";
import { rectangle } from "../../lib/sticky-notes/placement";
import type { NoteRepository, Sender } from "../../lib/sticky-notes/repository";

export function testSender(): Sender {
  const key = randomBytes(32);
  return {
    tag: randomBytes(32).toString("hex"),
    network: [randomBytes(32).toString("hex"), randomBytes(32).toString("hex")],
    fingerprint: (text: string) => createHmac("sha256", key).update(text).digest("hex"),
  };
}

export const stress = [
  { message: "W".repeat(80), name: "W".repeat(20) },
  { message: "👩🏽‍💻".repeat(80), name: "" },
  { message: "A\nsecond line\n" + "🌇".repeat(66), name: "Z" },
  { message: "漢".repeat(80), name: "旅人" },
  { message: "No signature", name: "" },
  { message: "🇮🇩".repeat(80), name: "👨‍👩‍👧‍👦".repeat(20) },
  { message: "e\u0301".repeat(80), name: "🙏" },
];

// An independent horizontal sweep checks every potentially intersecting pair.
export function checkSpace(notes: PlacedNote[]) {
  assert.equal(new Set(notes.map(n => n.id)).size, notes.length);
  for (const view of ["desktop", "mobile"] as const) {
    const boxes = notes.map(n => rectangle(n[view], view))
      .sort((a,b) => (a.x - a.halfWidth) - (b.x - b.halfWidth));
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      assert.ok(Number.isFinite(a.x + a.y + a.halfHeight + a.halfWidth));
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (b.x - b.halfWidth >= a.x + a.halfWidth + 4) break;
        if (overlaps(a, b)) assert.fail([view, i, j].join(" overlap "));
      }
    }
  }
}

export async function lifecycle(one: NoteRepository, two: NoteRepository) {
  assert.deepEqual(await one.visible(), []);
  const key = randomUUID();
  const retries = await Promise.all(Array.from({ length: 20 }, (_, i) =>
    (i % 2 ? one : two).attach(key, stress[0], testSender())));
  assert.equal(retries.filter(r => r.created).length, 1);
  assert.equal(new Set(retries.map(r => r.note.id)).size, 1);
  await assert.rejects(one.attach(key, stress[2], testSender()), { code: "conflict" });
  await Promise.all(stress.map((note,i) => (i % 2 ? one : two).attach(randomUUID(), note, testSender())));
  const first = await two.visible();
  assert.equal(first.length, stress.length + 1);
  await one.moderate(first[0].id, "hidden");
  assert.deepEqual(await two.visible(), first.slice(1));
  await assert.rejects(two.attach(key, stress[0], testSender()), { code: "unavailable" });
  await two.moderate(first[0].id, "visible");
  assert.deepEqual(await one.visible(), first);
  await two.moderate(first[0].id, "deleted");
  assert.equal(await one.moderate(first[0].id, "visible"), false);
  await assert.rejects(one.attach(key, stress[0], testSender()), { code: "unavailable" });
  const extra = await one.attach(randomUUID(), { message: "No name" }, testSender());
  assert.equal(extra.note.name, "");
  assert.deepEqual(await two.visible(), [...first.slice(1), extra.note]);
  checkSpace([...first, extra.note]);
}

export async function scale(one: NoteRepository, two: NoteRepository) {
  let prefix = await one.visible();
  const started = performance.now();
  for (const size of [100, 500, 1000, 5000, 10000]) {
    for (let start = prefix.length; start < size; start += 24) {
      await Promise.all(Array.from({ length: Math.min(24, size - start) }, (_, offset) => {
        const i = start + offset;
        return (i % 2 ? one : two).attach(randomUUID(), i % 10 === 0 ?
          stress[(i / 10) % stress.length] : { message: "Note " + i, name: i % 3 ? "Test" : "" }, testSender());
      }));
    }
    const rows = await two.visible();
    assert.equal(rows.length, size);
    assert.deepEqual(rows.slice(0, prefix.length), prefix);
    checkSpace(rows);
    console.log(size, "notes verified at", Math.round(performance.now() - started), "ms cumulative");
    prefix = rows;
  }
  // Independently verify rotated edge intersections (including the 2px
  // reservation), negative coordinates and the second layout's own index.
  for (const layout of ["desktop", "mobile"] as const) {
    for (const i of [0, 45, 987, 8770]) {
      const anchor = rectangle(prefix[i][layout], layout);
      const left = Math.ceil(anchor.x + anchor.halfWidth);
      const top = Math.floor(anchor.y);
      const area = { layout, left, top, right: left + 1200, bottom: top + 840 };
      const expected = prefix.filter(item => {
        const box = rectangle(item[layout], layout);
        return box.x + box.halfWidth + 2 >= left && box.x - box.halfWidth - 2 <= area.right &&
          box.y + box.halfHeight + 2 >= top && box.y - box.halfHeight - 2 <= area.bottom;
      });
      assert.ok(expected.includes(prefix[i]) && expected.length < 100);
      assert.deepEqual(await two.visible(area), expected);
    }
  }
  const hidden = prefix[200], removed = prefix[9000];
  await one.moderate(hidden.id, "hidden");
  await two.moderate(removed.id, "deleted");
  for (const note of [hidden, removed]) {
    const { x, y } = note.desktop;
    const rows = await two.visible({ layout: "desktop", left: x - 1, top: y - 1, right: x + 1, bottom: y + 1 });
    assert.deepEqual(rows, []);
  }
  const last = await one.attach(randomUUID(), stress[0], testSender());
  const retained = prefix.filter(row => row.id !== hidden.id && row.id !== removed.id);
  assert.deepEqual(await two.visible(), [...retained, last.note]);
  checkSpace([...prefix, last.note]);
}
