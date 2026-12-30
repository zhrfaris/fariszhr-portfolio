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
  return production(e) && !e.ARCHIVE_WORKER && !e.ARCHIVE_SEND_KEY && !e.ARCHIVE_DISPATCH &&
    !e.ARCHIVE_WAKE_VERIFY && h.get("x-forwarded-proto") === "https" &&
    "https://" + h.get("host") === origin;
}

export function reader(e: Settings) {
  return e.ARCHIVE_PUBLIC === "enabled" && e.ARCHIVE_READ === "enabled" &&
    /^[a-f0-9]{64}$/.test(e.ARCHIVE_PUBLIC_SHA256 || "") && e.ARCHIVE_DB_VERIFIED === "yes";
}
