import "server-only";
import { lstatSync } from "node:fs";
import postgres from "postgres";
import { target as configured, type Target } from "./config";
import type { Transactions } from "./native";
import { openDirect } from "./direct";
import { postgresRepository } from "./postgres";

const options = {
  username: "studio_notes_runtime", database: "studio_notes", port: 5432,
  max: 2, idle_timeout: 10, max_lifetime: 240, connect_timeout: 5,
  prepare: false, fetch_types: false, debug: false, onnotice: () => {},
};

export function pool(target: Extract<Target, {kind: "local"}>): postgres.Sql;
export function pool(target: Target): Transactions;
export function pool(target: Target) {
  if (target.kind === "local") {
    const dir = lstatSync(target.socket);
    if (!dir.isDirectory() || dir.uid !== process.getuid?.() || (dir.mode & 0o077))
      throw Error("Invalid local Notes socket");
    return postgres({ ...options, host: target.socket, ssl: false });
  }
  const actual = configured();
  if (actual?.kind !== "production" || JSON.stringify(actual) !== JSON.stringify(target))
    throw Error("Unverified Notes target");
  return openDirect("studio_notes_runtime", actual.password);
}

let current: { target: Target; repo: ReturnType<typeof postgresRepository> } | undefined;

export function notesRepository(selected: Target) {
  if (!current) current = {target: selected, repo: postgresRepository(pool(selected), selected)};
  // Rotation or retargeting requires a fresh process.
  if (JSON.stringify(current.target) !== JSON.stringify(selected)) throw Error("Notes settings changed");
  return current.repo;
}
