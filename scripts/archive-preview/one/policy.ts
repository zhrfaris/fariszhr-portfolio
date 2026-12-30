// This overlay must never be merged into the ordinary build. Vercel Authentication
// is enforced outside the app. Operator approval binds the exact deployment in SQL.
type Env = Readonly<Record<string,string|undefined>>;
export const mode = "operator-v1";
export const domain = "postcards.farisazhar.com";
export const route = "/archive-preview/operator";
export const recipientPath = "/archive-preview/recipient";
export const challenge = "__Host-archive-challenge";
export const budget = "archive/faris-synthetic-v1";

export function configured(e:Env) {
  return e.ORIGIN_QA_MODE===mode && e.ARCHIVE_DELIVERY==="one-shot" &&
    e.ARCHIVE_PROTECTION==="sso-only" && e.ARCHIVE_PROVIDER_SCOPE==="sending-only-no-tracking" &&
    !!e.VERCEL_URL && /^fariszhr-portfolio-[a-z0-9]{9}-faris-azhar-s-projects\.vercel\.app$/.test(e.VERCEL_URL) &&
    /^\d{13}$/.test(e.ARCHIVE_REVIEW_START_MS??"") && /^\d{13}$/.test(e.ARCHIVE_REVIEW_END_MS??"") &&
    Number(e.ARCHIVE_REVIEW_END_MS)<=Date.parse("2026-12-31T03:45:00Z") &&
    Number(e.ARCHIVE_REVIEW_START_MS)>Date.parse("2026-12-30T07:07:58Z") &&
    e.RESEND_EMAIL_DOMAIN===domain && /^[a-z0-9_-]{1,64}@postcards\.farisazhar\.com$/.test(e.ARCHIVE_RESEND_FROM??"") &&
    /^re_[A-Za-z0-9_-]{20,128}$/.test(e.RESEND_API_KEY??"") &&
    /^[a-f0-9]{64}$/.test(e.ARCHIVE_KEY_PIN??"") &&
    /^[A-Za-z0-9_-]{43}$/.test(e.ARCHIVE_OPERATOR_PUBLIC??"") &&
    !!e.ARCHIVE_OWNER && !!e.ARCHIVE_QA_PASSWORD && /^(?:[\w-]{32,128}|npg_[A-Za-z0-9]{12})$/.test(e.ARCHIVE_QA_PASSWORD) &&
    /^[\w-]{42}[AEIMQUYcgkosw048]$/.test(e.ARCHIVE_PREVIEW_KEY??"") &&
    new Set([e.ARCHIVE_QA_PASSWORD,e.ARCHIVE_PREVIEW_KEY,e.ARCHIVE_REVIEW_PASSWORD,e.ARCHIVE_OPERATOR_PUBLIC,e.RESEND_API_KEY]).size===5 &&
    !["NOTES_QA_PASSWORD","NOTES_STORAGE_MODE","NOTES_INGRESS","NOTES_SENDER_SECRET","NOTES_PREVIEW_SHA",
      "NOTES_QA_BRANCH","NOTES_QA_ENDPOINT","NOTES_DATABASE_URL","NOTES_BACKUP_DATABASE_URL","NOTES_POSTGRES_SOCKET",
      "ARCHIVE_LOCAL_PG","ARCHIVE_DERIVATIVES","ARCHIVE_PREVIEW_DATABASE_URL","ARCHIVE_PREVIEW_ORIGIN",
      "ARCHIVE_PROTECTION_READ_TOKEN","ORIGIN_QA_DIRECT_HOST","ORIGIN_QA_POOL_HOST","PGSSLMODE","PGCHANNELBINDING",
      "PGTARGETSESSIONATTRS","PGOPTIONS","VERCEL_AUTOMATION_BYPASS_SECRET","NODE_USE_ENV_PROXY"].some(k=>!!e[k]);
}

export function blocked(h:Pick<Headers,"has">) {
  return ["x-vercel-protection-bypass","x-vercel-set-bypass-cookie","x-vercel-bypass",
    "x-http-method-override","x-middleware-subrequest","x-nextjs-data","x-original-url"].some(k=>h.has(k));
}
