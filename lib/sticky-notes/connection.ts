import { denyOperatorNotes } from "../../scripts/archive-preview/one/policy";
import "server-only";
import { openSandbox } from "@/scripts/archive-preview/db/sandbox";
import { qaConnection, qaTarget } from "./qa-target";
import { isAbsolute } from "node:path";
import postgres from "postgres";
import { memoryRepository } from "./memory";
import type { sharedMode } from "./mode";
import { postgresRepository } from "./postgres";
import type { NoteRepository } from "./repository";

type Mode = NonNullable<ReturnType<typeof sharedMode>>;
type Database = Exclude<Mode, "memory"|"sandbox">;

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
  denyOperatorNotes(env);
  const username = "sticky_notes_qa";
  if (mode === "postgres-local") {
    const socket = env.NOTES_POSTGRES_SOCKET;
    if (!socket || !isAbsolute(socket) || socket.includes(",")) throw Error("Missing QA socket");
    return { ...pool, host: socket, port: 5432, database: "sticky_notes_qa", username, ssl: false };
  }
  return { ...pool, ...qaConnection(env, "runtime") };
}

// Only invoked from a permitted request. One lazy pool per server process,
// never a connection during a static render or a fallback when Postgres fails.
type Board = Pick<NoteRepository, "visible" | "attach">;
let current: { mode: Mode; pin?: string; board: Board } | undefined;

export function notesRepository(mode: Mode): Board {
  denyOperatorNotes();
  if (mode==="sandbox") {
    if (current?.mode==="sandbox") return current.board;
    const { db, check }=openSandbox("sticky_notes_qa");
    const board=postgresRepository(db,check);
    current={mode,board};
    return board;
  }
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
