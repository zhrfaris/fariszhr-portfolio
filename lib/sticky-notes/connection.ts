import "server-only";
import { qaTarget } from "./qa-target";
import { isAbsolute } from "node:path";
import postgres from "postgres";
import { memoryRepository } from "./memory";
import type { sharedMode } from "./mode";
import { postgresRepository } from "./postgres";
import type { NoteRepository } from "./repository";

type Mode = NonNullable<ReturnType<typeof sharedMode>>;
type Database = Exclude<Mode, "memory">;

const pool = {
  max: 3,
  connect_timeout: 8,
  idle_timeout: 20,
  max_lifetime: 300,
  prepare: false, // Neon uses transaction pooling.
  fetch_types: false,
  debug: false,
  onnotice: () => {},
  connection: { application_name: "studio-notes-qa" },
};

// Parse only the fields we use. Do not forward connection string parameters
// that could redirect the driver or override TLS, pool or logging settings.
export function connectionOptions(mode: Database, env: Readonly<Record<string, string | undefined>>): postgres.Options<Record<string, never>> {
  const username = "sticky_notes_qa";
  if (mode === "postgres-local") {
    const socket = env.NOTES_POSTGRES_SOCKET;
    if (!socket || !isAbsolute(socket) || socket.includes(",")) throw Error("Missing QA socket");
    return { ...pool, host: socket, port: 5432, database: "sticky_notes_qa", username, ssl: false };
  }
  try {
    const url = new URL(env.NOTES_DATABASE_URL ?? "");
    const database = decodeURIComponent(url.pathname.slice(1));
    const sslMode = url.searchParams.get("sslmode");
    if (!["postgres:", "postgresql:"].includes(url.protocol) ||
        !/^ep-[a-z0-9-]+-pooler\.(?:[a-z0-9-]+\.)+neon\.tech$/.test(url.hostname) ||
        (url.port && url.port !== "5432") || url.username !== username ||
        !url.password || !database || database.includes("/") ||
        (sslMode && !["require", "verify-full"].includes(sslMode)) ||
        url.searchParams.get("channel_binding") === "require") {
      throw Error();
    }
    return {
      ...pool, username, database, host: url.hostname, port: 5432,
      password: decodeURIComponent(url.password),
      ssl: { rejectUnauthorized: true, servername: url.hostname },
    };
  } catch {
    // URL parsing errors can contain the original connection string.
    throw Error("Invalid Neon QA connection settings");
  }
}

// Only invoked from a permitted request. One lazy pool per server process,
// never a connection during a static render or a fallback when Postgres fails.
type Board = Pick<NoteRepository, "visible" | "attach">;
let current: { mode: Mode; pin?: string; board: Board } | undefined;

export function notesRepository(mode: Mode): Board {
  const target = mode === "neon" ? qaTarget(process.env) : undefined;
  const pin = target && target.branch + ":" + target.pool;
  if (current?.mode === mode) {
    if (current.pin !== pin) throw Error("QA target changed. Restart required.");
    return current.board;
  }
  const options = mode === "memory" ? null : connectionOptions(mode, process.env);
  if (target && (options?.host !== target.pool || options.database !== "sticky_notes_qa"))
    throw Error("QA endpoint mismatch");
  const board = options ? postgresRepository(postgres(options), target?.branch) : memoryRepository();
  current = { mode, pin, board };
  return board;
}
