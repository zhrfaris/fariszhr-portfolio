// Server policy for this single disposable QA sandbox. No URL parsing or ambient credentials.
type Env = Readonly<Record<string,string|undefined>>;
export const cutoff = Date.parse("2026-12-31T04:00:00Z");
export const branch = "br-dark-field-bscvewo4";

// Only the two QA database roles. Format cannot prove provenance.
export function qaRolePassword(value = "") {
  return /^(?:[\w-]{32,128}|npg_[A-Za-z0-9]{12})$/.test(value);
}

export function sandboxSettings(e:Env) {
  if (e.ORIGIN_QA_MODE !== "synthetic" || e.NOTES_QA_BRANCH !== branch ||
      e.NOTES_INGRESS !== "vercel-direct-preview" || e.NOTES_STORAGE_MODE !== "neon" ||
      e.NOTES_PREVIEW_SHA !== e.ARCHIVE_PREVIEW_SHA || e.ARCHIVE_DELIVERY !== "mock" ||
      e.ORIGIN_QA_DIRECT_HOST || e.ORIGIN_QA_POOL_HOST ||
      e.ARCHIVE_PREVIEW_ORIGIN || e.ARCHIVE_PREVIEW_DATABASE_URL || e.ARCHIVE_PROTECTION_READ_TOKEN ||
      e.ARCHIVE_DERIVATIVES || e.NOTES_DATABASE_URL || e.NOTES_QA_ENDPOINT || e.NOTES_BACKUP_DATABASE_URL ||
      // Require both harmless branch overrides. Never accept inherited mail settings.
      e.RESEND_API_KEY !== "qa-mock-no-external-delivery" || e.RESEND_EMAIL_DOMAIN !== "qa-mock.invalid" ||
      e.ARCHIVE_RESEND_FROM || e.ARCHIVE_LOCAL_PG || e.NOTES_POSTGRES_SOCKET ||
      e.PGSSLMODE || e.PGCHANNELBINDING || e.PGTARGETSESSIONATTRS || e.PGOPTIONS ||
      !/^[a-f0-9]{64}$/.test(e.NOTES_SENDER_SECRET ?? "") ||
      !/^[\w-]{42}[AEIMQUYcgkosw048]$/.test(e.ARCHIVE_PREVIEW_KEY ?? "") ||
      !qaRolePassword(e.NOTES_QA_PASSWORD) || !qaRolePassword(e.ARCHIVE_QA_PASSWORD) ||
      new Set([e.NOTES_QA_PASSWORD,e.ARCHIVE_QA_PASSWORD,e.ARCHIVE_REVIEW_PASSWORD,
        e.ARCHIVE_PREVIEW_KEY,e.NOTES_SENDER_SECRET]).size!==5) return false;
  return true;
}
