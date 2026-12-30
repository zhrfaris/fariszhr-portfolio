import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { buffered, initialCamera } from "../../components/studio/sticky-notes/viewport";
import { syncWindow } from "../../components/studio/sticky-notes/window-sync";

// Exercise the same controller used in the browser. Simulate a transport
// which can deliver stale JSON even after cancellation.
test("window reads are bounded, ordered, coalesced and disposed with the Hall", async t => {
  const tab = Object.assign(new EventTarget(), { hidden: false });
  const events = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  Object.assign(globalThis, { document: tab, window: events });
  t.after(() => {
    reader.dispose();
    Reflect.deleteProperty(globalThis, "document");
    Reflect.deleteProperty(globalThis, "window");
  });
  const requests: { signal?: AbortSignal | null; finish: (id: string) => void }[] = [];
  t.mock.method(globalThis, "fetch", (_url: string, options: RequestInit) =>
    new Promise<Response>(resolve => requests.push({
      signal: options.signal,
      finish: id => resolve(Response.json([{ id }])),
    })));

  const shown: string[] = [];
  const start = initialCamera(null, false);
  const frame = { width: 1440, height: 900 };
  const reader = syncWindow(buffered(start, frame), rows => shown.push(rows[0].id));
  for (let dx = 0; dx < 200; dx++) reader.move({ ...start, x: start.x + dx }, frame);
  assert.equal(requests.length, 0);

  reader.move({ ...start, x: 800 }, frame);
  for (let dx = 0; dx < 100; dx++) reader.move({ ...start, x: 4000 + dx }, frame);
  assert.ok(requests[0].signal?.aborted);
  await delay(165);
  assert.equal(requests.length, 2);
  requests[1].finish("current");
  requests[0].finish("stale");
  await delay(0);
  assert.deepEqual(shown, ["current"]);

  tab.hidden = true;
  tab.dispatchEvent(new Event("visibilitychange"));
  reader.move({ ...start, x: 8000 }, frame);
  assert.equal(requests.length, 2);
  tab.hidden = false;
  tab.dispatchEvent(new Event("visibilitychange"));
  events.dispatchEvent(new Event("focus"));
  events.dispatchEvent(new Event("pageshow"));
  await delay(75);
  assert.equal(requests.length, 3);
  requests[2].finish("resume");
  await delay(0);
  reader.move(initialCamera(null, true), { width: 393, height: 852 });
  await delay(160);
  assert.equal(requests.length, 4);
  reader.dispose();
  assert.ok(requests[3].signal?.aborted);
  requests[3].finish("after close");
  events.dispatchEvent(new Event("focus"));
  await delay(180);
  assert.deepEqual(shown, ["current", "resume"]);
  assert.equal(requests.length, 4);
});
