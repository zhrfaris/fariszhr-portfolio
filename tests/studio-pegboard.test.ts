import { test } from "node:test";
import assert from "node:assert/strict";
import { bounds, overlaps } from "../components/studio/sticky-notes/layout";
import { clipAtPose, edge, layouts, panelSlots, placeNotes } from "../components/studio/sticky-notes/pegboard";
import { positions } from "../components/studio/sticky-notes/positions";
import { cameraOrigin, initialCamera } from "../components/studio/sticky-notes/viewport";

for (const layout of ["desktop", "mobile"] as const) {
  const mobile = layout === "mobile";
  const face = layouts[layout];
  const width = mobile ? 158 : 212, height = mobile ? 144 : 174;
  const slots = panelSlots(face);
  const mod = (x: number, period: number) => (x % period + period) % period;
  const notes = positions.map((p, i) => {
    const [x, y, angle] = p[layout];
    return Object.freeze({ id: String(i), x, y, angle, height });
  });

  test(`Pegboard ${layout} panel phase follows the world origin, including negative seams`, () => {
    const frame = mobile ? { width: 393, height: 852 } : { width: 1590, height: 818 };
    assert.deepEqual(cameraOrigin(initialCamera(null, mobile), frame), { x: 0, y: 0 });
    assert.equal(slots.length, mobile ? 50 : 127);
    for (const [x, y] of slots) {
      assert.ok(Math.min(x, face.w - x) > 24 && Math.min(y, face.h - y) > 24);
    }
    for (const angle of [-7, 0, 7]) for (const dx of [-1, 0, 1]) {
      const note = { id: "test", x: face.sx + dx, y: face.sy + height / 2, angle, height };
      const a = placeNotes([note], layout).get(note.id)!;
      const b = placeNotes([{ ...note, x: note.x - face.w, y: note.y - face.h }], layout).get(note.id)!;
      assert.ok(Math.abs(a.clip.ax - b.clip.ax - face.w) < .001 && Math.abs(a.y - b.y - face.h) < .001);
    }
  });

  test(`Pegboard ${layout} gives every rotated paper a direct grip without collisions`, () => {
    for (const batch of [notes, notes.map((note, i) => ({ ...note, height: height + i % 4 * 22 }))]) {
      const result = placeNotes(batch, layout);
      assert.deepEqual(result, placeNotes([...batch].reverse(), layout));
      const anchors = new Set<string>();
      const boxes = batch.map(note => {
        const { pose, clip, y } = result.get(note.id)!;
        assert.equal(pose.r, -note.angle);
        const u = mod(clip.ax - face.sx, face.w), v = mod(clip.ay - face.sy, face.h);
        assert.ok(slots.some(([x, y]) => Math.abs(x - u) < .001 && Math.abs(y - v) < .001));
        assert.ok(clip.y < clip.ay && clip.ay < edge(pose, clip.ax));
        assert.ok(clip.depth >= .33 * clip.h && clip.depth <= .63 * clip.h);
        assert.equal(clipAtPose(pose, pose, clip, 0).opacity, 0);
        assert.equal(clipAtPose(pose, pose, clip, 1).y, clip.y);
        anchors.add([clip.ax, clip.ay].join());
        return { x: note.x, y, ...bounds(width, note.height, note.angle) };
      });
      assert.equal(anchors.size, batch.length);
      for (const [i, box] of boxes.entries()) {
        for (const other of boxes.slice(i + 1)) {
          assert.ok(!overlaps({ ...box, halfHeight: box.halfHeight - .001 }, other));
        }
      }
    }
  });
}

test("the seventh desktop paper grips the central opening directly", () => {
  const note = { id: "7", x: 923, y: 508, height: 174, angle: 3 };
  const { clip } = placeNotes([note], "desktop").get(note.id)!;
  assert.deepEqual([clip.ax, clip.ay], [928, 429]);
  assert.ok(clip.ay - clip.y < 6);
});
