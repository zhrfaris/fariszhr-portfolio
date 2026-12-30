// Edge-safe. Never derive bearer destinations from request headers.
export const origin = "https://www.farisazhar.com";
export const recipient = origin + "/archive/recipient";
export type Settings = Record<string, string | undefined>;

export function production(e: Settings) {
  return e.VERCEL === "1" && e.VERCEL_ENV === "production" &&
    !e.ARCHIVE_PRIVATE_QA && !e.ARCHIVE_DELIVERY && !e.ARCHIVE_PREVIEW_ORIGIN &&
    !e.ARCHIVE_PREVIEW_DATABASE_URL && !e.ARCHIVE_REVIEW_PASSWORD && !e.ARCHIVE_PREVIEW_KEY;
}

export function live(h: Pick<Headers,"get">, e: Settings = process.env) {
  return production(e) && !e.ARCHIVE_JOURNAL_PREVIEW && !e.ARCHIVE_WORKER && !e.ARCHIVE_SEND_KEY && !e.ARCHIVE_DISPATCH &&
    !e.ARCHIVE_WAKE_VERIFY && h.get("x-forwarded-proto") === "https" &&
    "https://" + h.get("host") === origin;
}

export function reader(e: Settings) {
  return e.ARCHIVE_PUBLIC === "enabled" && e.ARCHIVE_READ === "enabled" &&
    /^[a-f0-9]{64}$/.test(e.ARCHIVE_PUBLIC_SHA256 || "") && e.ARCHIVE_DB_VERIFIED === "yes";
}

// Vercel Deployment Protection must be verified separately before setting this flag.
// This preview path is for journal assets only. It never authorizes live(), reader or intake.
export function journalPreview(h: Pick<Headers,"get">, e: Settings) {
  const host = e.VERCEL_URL;
  return e.ARCHIVE_JOURNAL_PREVIEW === "protected" &&
    e.VERCEL === "1" && e.VERCEL_ENV === "preview" && e.VERCEL_TARGET_ENV === "preview" &&
    e.VERCEL_GIT_REPO_OWNER === "zhrfaris" && e.VERCEL_GIT_REPO_SLUG === "fariszhr-portfolio" &&
    !!host && /^[a-z0-9][a-z0-9-]*\.vercel\.app$/.test(host) &&
    h.get("host") === host && h.get("x-forwarded-proto") === "https" &&
    Object.keys(e).every(key => !key.startsWith("ARCHIVE_") ||
      key === "ARCHIVE_JOURNAL_PREVIEW" || key === "ARCHIVE_PUBLIC_SHA256" || !e[key]);
}
