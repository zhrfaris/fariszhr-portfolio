import postgres from "postgres";
import { qaTarget } from "../../lib/sticky-notes/qa-target";
import { localDb, Usage } from "./local";

type Job = "backup" | "recover" | "migrate";

export function operatorTarget(job: Job) {
  const e = process.env;
  const target = e.NOTES_OPERATOR_ENV;
  if (e.NODE_ENV === "production" || e.VERCEL !== undefined || e.VERCEL_ENV !== undefined ||
      e.VERCEL_TARGET_ENV !== undefined || e.DATABASE_URL || e.PORTFOLIO_DATABASE_URL ||
      e.PORTFOLIO_DATABASE_URL_UNPOOLED || e.NOTES_DATABASE_URL || e.NOTES_STORAGE_MODE ||
      e.PGHOST || e.PGSERVICE || e.PGDATABASE || e.PGUSER || e.PGPASSWORD) {
    throw new Usage("Use a clean operator environment.");
  }
  if (target === "neon-preview" && job === "backup" && !e.NOTES_ADMIN_SOCKET && !e.NOTES_RESTORE_SOCKET)
    return target;
  if (!e.NOTES_BACKUP_DATABASE_URL && !e.NOTES_NEON_READ_KEY) {
    if (target === "local-qa" && job !== "recover" && !e.NOTES_RESTORE_SOCKET) return target;
    if (target === "local-restore" && job !== "backup" && !e.NOTES_ADMIN_SOCKET) return target;
  }
  throw new Usage("Invalid operator target. Production is prohibited.");
}

// The operator token is never shared with Next.js. Confirm the endpoint's
// current owner before connecting. Never derive a target from a generic URL.
async function previewReader() {
  const { host, branch } = qaTarget(process.env);
  const project = process.env.NOTES_QA_PROJECT;
  const key = process.env.NOTES_NEON_READ_KEY;
  const url = new URL(process.env.NOTES_BACKUP_DATABASE_URL ?? "");
  const endpoint = host.split(".")[0];
  if (!key || !project || !/^[a-z0-9-]+$/.test(project) ||
      !["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== host ||
      (url.port && url.port !== "5432") || url.username !== "sticky_notes_backup" ||
      url.pathname !== "/sticky_notes_qa" || !url.password || url.hash ||
      !["", "?sslmode=require", "?sslmode=verify-full"].includes(url.search)) {
    throw new Usage("Invalid preview reader configuration.");
  }
  async function metadata(path: string) {
    const response = await fetch("https://console.neon.tech/api/v2/projects/" + project + "/" + path, {
      headers: { Authorization: "Bearer " + key }, redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Usage("Cannot verify Neon resource.");
    return response.json();
  }
  const { branch: b } = await metadata("branches/" + branch);
  if (b?.project_id !== project || b.id !== branch || b.default !== false ||
      b.primary === true || b.protected !== false || !b.parent_id || b.name !== process.env.NOTES_QA_BRANCH_NAME ||
      !/^preview[/-]/.test(b.name ?? "")) throw new Usage("Not a verified disposable preview.");
  const { endpoint: ep } = await metadata("endpoints/" + endpoint);
  if (ep?.project_id !== project || ep.id !== endpoint || ep.branch_id !== branch || ep.host !== host)
    throw new Usage("Endpoint does not belong to this preview.");
  return postgres({
    host, database: "sticky_notes_qa", username: "sticky_notes_backup", port: 5432,
    password: decodeURIComponent(url.password), ssl: { rejectUnauthorized: true, servername: host },
    max: 1, prepare: false, fetch_types: false, connect_timeout: 8, onnotice: () => {},
    connection: { default_transaction_read_only: true },
  });
}

export async function operatorTransaction<T>(job: Job, dry: boolean,
  work: (tx: postgres.TransactionSql) => Promise<T>) {
  const target = operatorTarget(job);
  const db = target === "neon-preview" ? await previewReader() : localDb(job);
  const database = target === "local-restore" ? "sticky_notes_restore" : "sticky_notes_qa";
  const username = { backup: "sticky_notes_backup", recover: "sticky_notes_recovery", migrate: "sticky_notes_migrator" }[job];
  try {
    const policy = dry || job === "backup" ? "isolation level repeatable read read only" : "read write";
    return await db.begin(policy, async sql => {
      await sql`SET LOCAL search_path TO pg_catalog, pg_temp`;
      await sql`SET LOCAL lock_timeout TO '5s'`;
      await sql`SET LOCAL statement_timeout TO '30s'`;
      const [row] = await sql`SELECT current_database() AS db, current_user AS role,
        current_setting('cluster_name') AS cluster, inet_server_addr() IS NULL AS local,
        current_setting('studio.qa_branch', true) AS marker,
        NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
          AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid) AS limited
        FROM pg_roles r WHERE rolname = session_user`;
      if (row?.db !== database || row.role !== username || !row.limited ||
          (target === "neon-preview" ? row.local || row.marker !== process.env.NOTES_QA_BRANCH
            : !row.local || row.cluster !== database)) {
        throw new Usage("Unexpected database, cluster or operator role.");
      }
      if (job !== "migrate") {
        const [access] = await sql`SELECT
          has_schema_privilege(current_user,'sticky_notes','CREATE') OR
          has_any_column_privilege(current_user,'sticky_notes.notes','UPDATE') OR
          has_table_privilege(current_user,'sticky_notes.notes','DELETE, TRUNCATE') AS elevated,
          has_any_column_privilege(current_user,'sticky_notes.notes','INSERT') AS can_insert,
          has_any_column_privilege(current_user,'sticky_notes.allocator','UPDATE') AS can_move`;
        if (access.elevated || access.can_insert !== (job === "recover") || access.can_move !== (job === "recover"))
          throw new Usage("Unexpected data privileges.");
      }
      return work(sql);
    });
  } finally {
    await db.end();
  }
}
