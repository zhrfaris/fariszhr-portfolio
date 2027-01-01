import assert from "node:assert/strict";
import { test } from "node:test";
import { buffered, cameraOrigin, centerOn, covers, initialCamera, parseArea, viewport, zoomAt } from "../components/studio/sticky-notes/viewport";

test("camera frame, overscan and layout boundary use the frozen canvas origin", () => {
  for (const width of [375, 393, 649, 650, 820, 1440]) {
    const mobile = width < 650;
    const frame = { width, height: 851 };
    const origin = initialCamera(null, mobile);
    const camera = { ...origin, x: origin.x - 15000, y: origin.y + 9123.5 };
    assert.equal(initialCamera(camera, mobile), camera);
    assert.deepEqual(initialCamera(camera, !mobile), initialCamera(null, !mobile));
    const view = viewport(camera, frame);
    assert.equal(view.left, -Math.round(width / 2 + camera.x));
    assert.equal(view.top, -Math.round(frame.height / 2 + camera.y));
    const area = buffered(camera, frame);
    assert.deepEqual(parseArea(new URLSearchParams(Object.entries(area).map(([k,v]) => [k, String(v)]))), area);
    assert.ok(covers(area, view, 128));
    assert.ok(covers(area, viewport({ ...camera, x: camera.x + 144 }, frame), 128));
    assert.ok(!covers(area, viewport({ ...camera, x: camera.x + 481 }, frame)));
    assert.ok(!covers(area, viewport({ ...camera, mobile: !mobile }, frame)));
  }
});

test("zoom preserves the world anchor and fetches the complete scaled view", () => {
  const frame = { width: 393, height: 852 };
  const start = { ...initialCamera(null, true), x: -27003.5, y: 13263 };
  const x = 97, y = 712;
  for (const factor of [0.1, 0.8, 1, 1.25, 12]) {
    const camera = zoomAt(start, frame, factor, x, y);
    const scale = Math.min(3, Math.max(0.5, factor));
    assert.equal(camera.scale, scale);
    const wx = x - frame.width / 2 - start.x;
    const wy = y - frame.height / 2 - start.y;
    assert.ok(Math.abs(frame.width / 2 + camera.x + scale * wx - x) < 1e-8);
    assert.ok(Math.abs(frame.height / 2 + camera.y + scale * wy - y) < 1e-8);
    const view = viewport(camera, frame);
    assert.ok(view.right - view.left >= frame.width / scale);
    assert.ok(view.bottom - view.top >= frame.height / scale);
    const area = buffered(camera, frame);
    assert.ok(covers(area, view, 128));
    assert.deepEqual(parseArea(new URLSearchParams(Object.entries(area).map(([k,v]) => [k, String(v)]))), area);
  }
});

test("half-pixel pinch origins survive a long round trip", () => {
  const frame = { width: 375, height: 812 };
  const camera = { x: -400.00000000000006, y: -708, mobile: true, scale: 1.5 };
  const back = { ...camera, x: camera.x - 140035 + 140035, y: camera.y + 180064 - 180064 };
  assert.deepEqual(cameraOrigin(camera, frame), cameraOrigin(back, frame));
  assert.deepEqual(viewport(camera, frame), viewport(back, frame));
});

test("centering follows a note to the viewport centre while restoring 1x zoom", () => {
  for (const mobile of [false, true]) for (const scale of [.5, 1, 3]) {
    const note = Object.freeze({ x: -32000.5, y: 24007.25 });
    const camera = Object.freeze({ x: 120 - note.x * scale, y: -87 - note.y * scale, scale, mobile });
    assert.deepEqual(centerOn(camera, note, 0), camera);
    let distance = Infinity;
    for (const t of [.1, .25, .5, .75, 1]) {
      const point = centerOn(camera, note, t);
      const d = Math.hypot(point.x + note.x * point.scale!, point.y + note.y * point.scale!);
      assert.ok(d < distance);
      distance = d;
    }
    assert.equal(distance, 0);
    assert.deepEqual(centerOn(camera, note, 1), { x: -note.x, y: -note.y, scale: 1, mobile });
  }
});
