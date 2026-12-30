import "server-only";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { diagnosticsEnabled, studioHost, target, unsafeTransport } from "./config";
import { nativePool } from "./native";

// No caller-selected DSN, host, role name, TLS settings or auth fallback.
export function openDirect(role: "studio_notes_runtime" | "studio_notes_moderator", password: string) {
  if (unsafeTransport(process.env) || !/^[a-zA-Z0-9_-]{16,128}$/.test(password) ||
      (role !== "studio_notes_runtime" && (role !== "studio_notes_moderator" ||
        process.env.VERCEL || process.env.VERCEL_ENV || process.env.VERCEL_TARGET_ENV ||
        process.env.VERCEL_URL || process.env.STUDIO_NOTES_PASSWORD))) throw Error("Invalid role configuration");
  return connect(role, password);
}

export function openExpiry() {
  const selected = target();
  const password = process.env.STUDIO_EXPIRY_PASSWORD;
  const allowed = diagnosticsEnabled() ? process.env.STUDIO_NOTES_READ_PROOF === "expiry"
    : process.env.STUDIO_EXPIRY_ENABLED === "1";
  if (selected?.kind !== "production" || !allowed ||
      !password || !/^[a-zA-Z0-9_-]{16,128}$/.test(password) ||
      password === selected.password || password === process.env.STUDIO_NOTES_SENDER_SECRET)
    throw Error("Invalid expiry configuration");
  return connect("studio_notes_expiry", password);
}

function connect(role: "studio_notes_runtime" | "studio_notes_moderator" | "studio_notes_expiry", password: string) {
  const roots = join(process.cwd(), "vendor/studio-pq/roots.crt");
  if (!/^[/a-zA-Z0-9._-]+$/.test(roots) ||
      createHash("sha256").update(readFileSync(roots)).digest("hex") !==
      "15783a17671365196e5e4ba6ddea3132df72538fef70be91bbd91f45c85c170f")
    throw Error("Unverified trust store");
  return nativePool([
    "host=" + studioHost, "port=5432", "dbname=studio_notes", "user=" + role,
    "password=" + password, "sslmode=verify-full", "sslrootcert=" + roots,
    "sslcertmode=disable", "channel_binding=require", "require_auth=scram-sha-256",
    "ssl_min_protocol_version=TLSv1.2", "gssencmode=disable", "client_encoding=UTF8",
    "connect_timeout=5", "tcp_user_timeout=6000", "passfile=/dev/null",
  ].join(" "));
}
