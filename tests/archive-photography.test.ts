import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import sharp from "sharp";

test("offline photo preparation rejects private output in the checkout and invalid sources before writing", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "archive-check-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const journal = join(temp, "journal.json");
  const matches = join(temp, "matches.json");
  const output = join(temp, "output");
  const alias = join(temp, "alias");
  symlinkSync(process.cwd(), alias, "junction");

  const sample = await sharp({ create: { width: 90, height: 60, channels: 3, background: "white" } })
    .jpeg().toBuffer();
  const sha256 = createHash("sha256").update(sample).digest("hex");
  const photos = Array.from({ length: 18 }, (_, index) => {
    const number = String(index + 1).padStart(3, "0");
    return { number, source: { node: number, imageRef: number, embeddedSize: { width: 60, height: 40 } } };
  });
  const records = photos.map(({ number }) => ({
    number, nodeId: number, hash: number, matched: true, sha256, dimensions: { width: 90, height: 60 },
  }));
  writeFileSync(journal, JSON.stringify({ photos }));
  for (const { number } of photos) writeFileSync(join(temp, number + ".jpg"), sample);

  function reject(message: RegExp, dest = output) {
    writeFileSync(matches, JSON.stringify(records));
    const result = spawnSync(process.execPath, [
      "scripts/archive-photography.mjs", journal, matches, temp, dest, String(sample.length * 18),
    ], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
    assert.equal(existsSync(dest), false);
  }

  reject(/outside the checkout/, join(alias, "archive-test-output"));
  records[0].matched = false;
  reject(/Missing source match/);
  records[0].matched = true;
  records[0].sha256 = "invalid";
  reject(/checksum mismatch/);
  records[0].sha256 = sha256;
  records[0].dimensions.width = 91;
  reject(/Review format, dimensions/);
  records[0].dimensions.width = 90;
  reject(/Incomplete original set/); // All sources are identical.
});
