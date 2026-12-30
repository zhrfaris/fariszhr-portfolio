import "server-only";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { lstatSync, readFileSync } from "node:fs";
import postgres from "postgres";
import { target as configured, type Target } from "./config";
import { nativePool, type Transactions } from "./native";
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
  const roots = join(process.cwd(), "vendor/studio-pq/roots.crt");
  if (!/^[/a-zA-Z0-9._-]+$/.test(roots) ||
      createHash("sha256").update(readFileSync(roots)).digest("hex") !==
      "15783a17671365196e5e4ba6ddea3132df72538fef70be91bbd91f45c85c170f")
    throw Error("Unverified trust store");
  return nativePool([
    "host=" + actual.host, "port=5432", "dbname=studio_notes", "user=studio_notes_runtime",
    "password=" + actual.password, "sslmode=verify-full", "sslrootcert=" + roots,
    "sslcertmode=disable", "channel_binding=require", "require_auth=scram-sha-256",
    "ssl_min_protocol_version=TLSv1.2", "gssencmode=disable", "client_encoding=UTF8",
    "connect_timeout=5", "tcp_user_timeout=6000", "passfile=/dev/null",
  ].join(" "));
}

let current: { target: Target; repo: ReturnType<typeof postgresRepository> } | undefined;

export function notesRepository(selected: Target) {
  if (!current) current = {target: selected, repo: postgresRepository(pool(selected), selected)};
  // Rotation or retargeting requires a fresh process.
  if (JSON.stringify(current.target) !== JSON.stringify(selected)) throw Error("Notes settings changed");
  return current.repo;
}
