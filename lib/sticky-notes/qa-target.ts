import { denyOperatorNotes } from "../../scripts/archive-preview/one/policy";
// Non-secret control-plane identifiers. Changing the disposable target requires
// a new review, not just a different set of environment variables.
export const qa = Object.freeze({
  project: "billowing-sky-69853450",
  branch: "br-steep-moon-bsu0un8s",
  parent: "br-patient-boat-bsa50bc5",
  name: "portfolio-qa-isolated",
  host: "ep-aged-sea-bs38s2ea.c-7.ap-southeast-1.aws.neon.tech",
  database: "sticky_notes_qa",
});

type Env = Readonly<Record<string, string | undefined>>;

export function qaTarget(env: Env) {
  denyOperatorNotes(env);
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === "0" ||
      env.NOTES_QA_ENDPOINT !== qa.host || env.NOTES_QA_BRANCH !== qa.branch ||
      (env.NOTES_QA_PROJECT !== undefined && env.NOTES_QA_PROJECT !== qa.project) ||
      (env.NOTES_QA_BRANCH_NAME !== undefined && env.NOTES_QA_BRANCH_NAME !== qa.name))
    throw Error("Unverified QA target");
  return { branch: qa.branch, host: qa.host, pool: qa.host.replace(".", "-pooler.") };
}

// postgres.js 3.4.12 uses SCRAM-SHA-256, not SCRAM-SHA-256-PLUS. Reject
// channel_binding and every unsupported parameter instead of silently stripping
// options. Never pass the raw URL or an ssl string to the driver.
export function qaConnection(env: Env, purpose: "runtime" | "backup") {
  try {
    const target = qaTarget(env);
    const backup = purpose === "backup";
    const host = backup ? target.host : target.pool;
    const username = backup ? "sticky_notes_backup" : "sticky_notes_qa";
    const raw = backup ? env.NOTES_BACKUP_DATABASE_URL : env.NOTES_DATABASE_URL;
    if (!raw || /[\s\\#\u0000-\u001f\u007f]/u.test(raw)) throw Error();
    // Check raw components before URL normalization can remove a dot segment,
    // an empty fragment, duplicate option, alternate host or empty port.
    const parts = /^postgres(?:ql)?:\/\/([^:]+):([^@/?]+)@([^/?]+)\/sticky_notes_qa(?:\?sslmode=(?:require|verify-full))?$/.exec(raw);
    if (!parts || parts[1] !== username || (parts[3] !== host && parts[3] !== host + ":5432")) throw Error();
    const password = decodeURIComponent(parts[2]);
    if (!password || /[\u0000-\u001f\u007f]/u.test(password)) throw Error();
    return {
      host, database: qa.database, username, password, port: 5432,
      ssl: { rejectUnauthorized: true, servername: host, minVersion: "TLSv1.2" as const },
    };
  } catch {
    // URL/parser exceptions can include the operator's input.
    throw Error("Invalid Neon QA connection settings");
  }
}
