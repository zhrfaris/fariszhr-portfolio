import postgres from "postgres";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { invitation, type Delivery } from "../../../lib/archive/postcards/domain";
import { postgresStore } from "../../../lib/archive/postcards/store";
import { postcards } from "../../../lib/archive/postcards/service";
import { protect } from "../../../lib/archive/postcards/privacy";

export function localDatabase(target: "test" | "preview") {
  const root = process.env.ARCHIVE_LOCAL_PG;
  if (!root || !root.startsWith("/") || !process.env.ARCHIVE_PRIVATE_QA ||
      process.env.ARCHIVE_PRIVATE_QA !== "loopback-only") throw new Error("Private database unavailable");
  const socket = realpathSync(join(root, "socket"));
  if (!socket.startsWith("/") || socket.includes(",")) throw new Error("Expected a local socket");
  const db = postgres({
    host: socket, port: 55437, username: "archive_preview", database: "archive_" + target,
    ssl: false, max: 4, connect_timeout: 4, idle_timeout: 10,
    connection: { statement_timeout: 5000, lock_timeout: 3000 },
  });
  const secret = readFileSync(join(root, target === "test" ? "test.key" : "live.key"), "utf8").trim();
  return { db, secret };
}

export function localService() {
  const { db, secret } = localDatabase("preview");
  const store = postgresStore(db);
  const vault = protect(secret);
  const page = "/archive-preview/recipient";
  const provider: Delivery = {
    async send(id, mail, signal) {
      signal.throwIfAborted();
      if (!mail.to.endsWith(".invalid") || !mail.html.includes("Open your postcard")) throw new Error("Mock only");
      await db`INSERT INTO archive.mock_receipts (job) VALUES (${id}) ON CONFLICT DO NOTHING`;
    },
  };
  // The mock renders against the viewer's validated loopback host when opened.
  const service = postcards(store, secret, provider, "http://localhost" + page);
  async function preview(id: string, origin: string) {
    const token = vault.capability(id);
    const card = await service.read(token);
    if (!card) return null;
    return invitation(origin + page, token, "", card.from, new Date(card.expires)).html;
  }
  return { ...service, preview, db, vault };
}
