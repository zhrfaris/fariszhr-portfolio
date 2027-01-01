import { test } from "node:test";
import assert from "node:assert/strict";
import { clipAtPose, clipFor, fromCenter, layouts, mounts, panelSlots } from "../components/studio/sticky-notes/pegboard";
import { cameraOrigin, initialCamera } from "../components/studio/sticky-notes/viewport";

for (const layout of ["desktop", "mobile"] as const) {
  const mobile = layout === "mobile";
  const face = layouts[layout];
  const width = mobile ? 158 : 212, height = mobile ? 144 : 174;
  test(`Pegboard ${layout} panel phase follows the world origin, including negative seams`, () => {
    const frame = mobile ? { width: 393, height: 852 } : { width: 1590, height: 818 };
    assert.deepEqual(cameraOrigin(initialCamera(null, mobile), frame), { x: 0, y: 0 });
    const slots = panelSlots(face);
    assert.equal(slots.length, mobile ? 50 : 127);
    for (const [x, y] of slots) {
      assert.ok(Math.min(x, face.w - x) > 24 && Math.min(y, face.h - y) > 24);
    }
    for (const r of [-7, 0, 7]) for (const dx of [-1, 0, 1]) {
      const x = face.sx + dx, y = face.sy + height / 2;
      const a = clipFor(fromCenter(x, y, width, height, r), layout)!;
      const b = clipFor(fromCenter(x - face.w, y - face.h, width, height, r), layout)!;
      assert.ok(Math.abs(a.ax - b.ax - face.w) < .001 && Math.abs(a.ay - b.ay - face.h) < .001);
    }
  });
  test(`Pegboard ${layout} keeps clip ownership stable without moving notes`, () => {
    const pose = Object.freeze(fromCenter(389, 282, width, height, 5));
    const notes = ["b", "a"].map(id => ({ id, pose }));
    const a = mounts(notes, layout);
    assert.deepEqual(a, mounts(notes.reverse(), layout));
    assert.notDeepEqual(a.get("a"), a.get("b"));
    const clip = a.get("a")!;
    assert.equal(clipAtPose(pose, pose, clip, 0).opacity, 0);
    assert.equal(clipAtPose(pose, pose, clip, 1).y, clip.y);
    assert.equal(mounts([{ id: "tiny", pose: fromCenter(1, 2, 1, 1, 0) }], layout).get("tiny")!.mode, "hidden");
  });
}

test("a reachable opening above a concealed mount gets the rear hook without shifting the jaw", () => {
  for (const shift of [0, -2, 3]) {
    const dx = shift * layouts.desktop.w, dy = shift * layouts.desktop.h;
    const pose = fromCenter(923 + dx, 508 + dy, 212, 174, -3);
    const original = clipFor(pose, "desktop")!;
    const clip = mounts([{ id: "note", pose }], "desktop").get("note")!;
    assert.equal(clip.mode, "hook");
    assert.deepEqual([clip.ax, clip.ay], [890 + dx, 391 + dy]);
    assert.deepEqual([clip.x, clip.y], [original.x, original.y]);
    assert.ok(clip.ay < clip.y && clip.y - clip.ay <= .35 * clip.h);
  }
});

test("an exposed hook never reuses a slot reserved for another note", () => {
  const notes = [
    { id: "a", pose: fromCenter(890, 489, 212, 174, 0) },
    { id: "b", pose: fromCenter(923, 508, 212, 174, -3) },
  ];
  const clips = mounts(notes, "desktop");
  assert.equal(clips.get("a")!.ay, 391);
  assert.equal(clips.get("b")!.mode, "hidden");
  assert.deepEqual(clips, mounts(notes.reverse(), "desktop"));
});
