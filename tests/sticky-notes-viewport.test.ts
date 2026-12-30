import assert from "node:assert/strict";
import { test } from "node:test";
import { buffered, covers, initialCamera, parseArea, viewport } from "../components/studio/sticky-notes/viewport";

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
