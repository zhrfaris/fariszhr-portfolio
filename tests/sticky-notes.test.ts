import assert from "node:assert/strict";
import { test } from "node:test";
import { count, limit } from "../components/studio/sticky-notes/model";
import { arrange, overlaps } from "../components/studio/sticky-notes/layout";
const samples = Array.from({length: 56}, (_,i) => ({name: "", message: String(i)}));

test("count graphemes, whitespace and explicit breaks independently of wrapping", () => {
  const family = "👨‍👩‍👧‍👦";
  assert.equal(count(family + "🇮🇩" + "🧑🏽‍🎨" + "e\u0301"), 4);
  assert.equal(count(" \n "), 3);
  assert.equal(limit("a\r\nb\nc\nd", "message"), "a\nb\ncd");
  assert.equal(limit("a\nb", "name"), "ab");
  assert.equal(limit(family.repeat(81), "message"), family.repeat(80));
  assert.equal(limit(family.repeat(21), "name"), family.repeat(20));
});

for (const mobile of [false, true]) {
  test(`append-only ${mobile ? "mobile" : "desktop"} placement is repeatable, including tall papers`, () => {
    const notes = [...samples, ...Array.from({ length: 1000 - samples.length }, (_, i) =>
      ({ name: i % 3 ? "Faris" : "", message: String(i) }))];
    const heights = notes.map((_, i) => i > samples.length && i % 4 === 0 ? 360 : mobile ? 144 : 174);
    const before = arrange(notes.slice(0, 100), heights, mobile);
    const after = arrange(notes, heights, mobile);
    assert.equal(samples.length, 56);
    assert.deepEqual(after.slice(0, before.length), before);
    assert.deepEqual(arrange(notes, heights, mobile), after);
    for (let i = 0; i < after.length; i++) {
      for (let j = 0; j < i; j++) {
        assert.ok(!overlaps(after[i], after[j]), `collision between ${i} and ${j}`);
      }
    }
  });
}
