import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fail, Usage } from "./local";
import { operatorTransaction, operatorTarget } from "./operator";

const header = Buffer.from("STUDIO-NOTES-1");
const repo = realpathSync(fileURLToPath(new URL("../../", import.meta.url)));

function encrypt(data: Buffer, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(header);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([header, iv, cipher.getAuthTag(), body]);
}

function decrypt(file: Buffer, key: Buffer) {
  const start = header.length;
  if (!file.subarray(0, start).equals(header)) throw new Usage("Unknown backup format.");
  const decipher = createDecipheriv("aes-256-gcm", key, file.subarray(start, start + 12));
  decipher.setAAD(header);
  decipher.setAuthTag(file.subarray(start + 12, start + 28));
  return JSON.parse(Buffer.concat([decipher.update(file.subarray(start + 28)), decipher.final()]).toString());
}

async function backup(path: string, key: Buffer, dry: boolean) {
  const snapshot = await operatorTransaction("backup", dry, async tx => {
    if (dry) {
      await tx`SELECT id FROM sticky_notes.notes LIMIT 0`;
      await tx`SELECT desktop_next, mobile_next FROM sticky_notes.allocator LIMIT 0`;
      return null;
    }
    const [cursor] = await tx`SELECT desktop_next, mobile_next FROM sticky_notes.allocator WHERE singleton`;
    const notes = await tx`SELECT id, request_id,
      to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
      status, message, name, layout_version, desktop_x, desktop_y, desktop_angle, desktop_height,
      mobile_x, mobile_y, mobile_angle, mobile_height FROM sticky_notes.notes ORDER BY created_at, id`;
    return { cursor, notes };
  });
  if (!snapshot) return console.log("Dry run: backup source verified, no file written.");
  const bytes = encrypt(Buffer.from(JSON.stringify(snapshot)), key);
  writeFileSync(path, bytes, { flag: "wx", mode: 0o600, flush: true });
  decrypt(readFileSync(path), key);
  console.log(`Encrypted and verified ${snapshot.notes.length} records.`);
}

async function restore(path: string, key: Buffer, dry: boolean) {
  const file = lstatSync(path);
  if (!file.isFile() || file.uid !== process.getuid?.() || (file.mode & 0o077)) throw new Usage("Use a private backup file.");
  const { notes, cursor } = decrypt(readFileSync(path), key);
  if (!Array.isArray(notes) || !Number.isInteger(cursor?.desktop_next) || !Number.isInteger(cursor?.mobile_next)) {
    throw new Usage("Invalid snapshot.");
  }
  await operatorTransaction("recover", dry, async tx => {
    if (!dry) await tx`SELECT desktop_next FROM sticky_notes.allocator WHERE singleton FOR UPDATE`;
    const [target] = await tx`SELECT current_database() AS db, desktop_next, mobile_next,
      EXISTS (SELECT FROM sticky_notes.notes) AS occupied FROM sticky_notes.allocator WHERE singleton`;
    if (target?.db !== "sticky_notes_restore" || target.occupied || target.desktop_next || target.mobile_next) {
      throw new Usage("Restore requires an empty sticky_notes_restore database.");
    }
    if (dry) return;
    // Fixed columns only. Recompute the geometry and enforce both exclusion constraints.
    for (let i = 0; i < notes.length; i += 500) {
      await tx`INSERT INTO sticky_notes.notes
        (id, request_id, created_at, status, message, name, layout_version,
         desktop_x, desktop_y, desktop_angle, desktop_height, mobile_x, mobile_y, mobile_angle, mobile_height)
        SELECT * FROM jsonb_to_recordset(${JSON.stringify(notes.slice(i, i + 500))}::text::jsonb)
          AS n(id uuid, request_id uuid, created_at timestamptz, status text, message text, name text,
            layout_version smallint, desktop_x float8, desktop_y float8, desktop_angle float8, desktop_height float8,
            mobile_x float8, mobile_y float8, mobile_angle float8, mobile_height float8)`;
    }
    await tx`UPDATE sticky_notes.allocator SET desktop_next = ${cursor.desktop_next},
      mobile_next = ${cursor.mobile_next} WHERE singleton`;
  });
  if (dry) return console.log("Dry run: archive authenticated and empty target verified.");
  console.log(`Restored ${notes.length} records to sticky_notes_restore.`);
}

async function main() {
  const [action, path, flag, confirm, ...extra] = process.argv.slice(2);
  const dry = flag === "--dry-run" && confirm === undefined;
  if (!path || !isAbsolute(path) || extra.length || (action !== "backup" && action !== "restore"))
    throw new Usage("Expected backup or restore and a private path.");
  const target = operatorTarget(action === "backup" ? "backup" : "recover");
  const expected = action === "restore" ? "sticky_notes_restore" :
    target === "local-qa" ? "sticky_notes_qa" : process.env.NOTES_QA_BRANCH;
  if (!dry && (!expected || flag !== "--confirm" || confirm !== expected))
    throw new Usage("Use --dry-run or --confirm with the exact target.");
  const dir = dirname(path);
  const info = lstatSync(dir);
  if (resolve(path) !== path || realpathSync(dir) !== dir || dir === repo || dir.startsWith(repo + "/") ||
      !info.isDirectory() || (info.mode & 0o077) || info.uid !== process.getuid?.()) {
    throw new Usage("Choose a private directory outside the repository.");
  }
  const secret = process.env.NOTES_BACKUP_KEY;
  if (!secret || secret === process.env.NOTES_SENDER_SECRET || !/^[a-f0-9]{64}$/.test(secret)) throw new Usage("A separate backup key is required.");
  const key = Buffer.from(secret, "hex");
  if (action === "backup") return backup(path, key, dry);
  return restore(path, key, dry);
}

main().catch(fail);
