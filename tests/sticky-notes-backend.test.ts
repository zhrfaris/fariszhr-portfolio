import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { memoryRepository } from "../lib/sticky-notes/memory";
import { reservedHeight } from "../lib/sticky-notes/placement";
import { submission } from "../lib/sticky-notes/repository";
import { lifecycle, scale, stress } from "./notes/contract";

test("server enforces Phase 1 graphemes, breaks and visitor fields", () => {
  for (const note of stress) assert.deepEqual(submission(randomUUID(), note), note);
  assert.deepEqual(submission(randomUUID(), { message: "A\r\nB\rC", name: "   " }),
    { message: "A\nB\nC", name: "" });
  for (const bad of [null, {}, {message: 123}, {message:"\n \t"}, { message: "a\nb\nc\nd" },
    { message: "hi", name: "line\nbreak" }, { message: "x", desktop: [1, 2, 3] },
    { message: "hello", name: "🌇".repeat(21) }, { message: "👨‍👩‍👧‍👦".repeat(81) },
    { message: "x\0" }, {message:"x\ud800"}, { message: "e" + "\u0301".repeat(5000) }]) {
    assert.throws(() => submission(randomUUID(), bad), { code: "invalid" });
  }
  assert.throws(() => submission("bad", stress[0]), { code: "invalid" });
  for (const layout of ["desktop", "mobile"] as const) {
    const min = layout === "mobile" ? 144 : 174;
    assert.equal(reservedHeight(stress[4], layout), min);
    assert.ok(reservedHeight(stress[0], layout) > min);
    assert.ok(reservedHeight(stress[1], layout) > min);
  }
});

test("local allocation, concurrent retries, unhide and tombstones", async () => {
  const repo = memoryRepository();
  await lifecycle(repo, repo);
});

test("stable positions and nonintersecting bounds to 10,000 notes", async () => {
  const repo = memoryRepository();
  await scale(repo, repo);
});

test("Phase 1 ring coordinates remain addressable without replaying earlier notes", async () => {
  const { positionAt } = await import("../components/studio/sticky-notes/layout");
  const { positions } = await import("../components/studio/sticky-notes/positions");
  // Independent sequential walk of the frozen generator. The persistent
  // allocator must also resume directly at a saved slot after a cold start.
  for (const mobile of [false, true]) {
    const [cx, cy, dx, dy] = mobile ? [196, 426, 190, 180] : [795, 409, 270, 246];
    let seed = 1649;
    const jitter = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296 - 0.5;
    };
    let index = positions.length;
    for (let ring = 1; ring <= 50; ring++) {
      for (let i = 0; i < 8 * ring; i++) {
        const side = Math.floor(i / (2 * ring));
        const offset = (i % (2 * ring)) - ring;
        const x = [offset, ring, -offset, -ring][side];
        const y = [-ring, offset, ring, -offset][side];
        assert.deepEqual(positionAt(index++, mobile), [
          Math.round(cx + x * dx + jitter() * dx * 0.13),
          Math.round(cy + y * dy + jitter() * dy * 0.13),
          Math.round((jitter() > 0 ? 1 : -1) * (4 + jitter() * 4) * 10) / 10,
        ]);
      }
    }
  }
});
