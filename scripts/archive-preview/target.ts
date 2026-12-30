// QA branch only. Vercel Deployment Protection is checked by the operator.
// VERCEL_URL is the immutable deployment hostname, never a branch alias.
type Env = Readonly<Record<string,string|undefined>>;
type HeadersIn = Pick<Headers,"get"|"has">;

export function approved(e:Env, now = Date.now()) {
  const start = Number(e.ARCHIVE_REVIEW_START_MS);
  const end = Number(e.ARCHIVE_REVIEW_END_MS);
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
    start <= now && now < end && end - start <= 30*60*1000 &&
    e.ARCHIVE_PRIVATE_QA === "hosted" && /^[\w-]{43,128}$/.test(e.ARCHIVE_REVIEW_PASSWORD ?? "") &&
    e.VERCEL === "1" && e.VERCEL_ENV === "preview" && e.VERCEL_TARGET_ENV === "preview" &&
    e.VERCEL_PROJECT_ID === "prj_dpi8T6ENBVqtXMtEDGHqr1glMyn4" &&
    e.VERCEL_GIT_COMMIT_REF === "preview/sticky-notes-qa" &&
    e.VERCEL_GIT_REPO_OWNER === "zhrfaris" && e.VERCEL_GIT_REPO_SLUG === "fariszhr-portfolio" &&
    /^[0-9a-f]{40}$/.test(e.ARCHIVE_PREVIEW_SHA ?? "") && e.ARCHIVE_PREVIEW_SHA === e.VERCEL_GIT_COMMIT_SHA &&
    /^[a-z0-9-]+\.vercel\.app$/.test(e.VERCEL_URL ?? "") &&
    !e.ARCHIVE_PROTECTION_READ_TOKEN && !e.ARCHIVE_PREVIEW_DATABASE_URL && !e.ARCHIVE_PREVIEW_KEY &&
    !e.NOTES_INGRESS && !e.NOTES_STORAGE_MODE && !e.ARCHIVE_DELIVERY && !e.ARCHIVE_DERIVATIVES &&
    e.NODE_TLS_REJECT_UNAUTHORIZED !== "0";
}

export function exactTarget(h:HeadersIn) {
  const host = process.env.VERCEL_URL;
  return approved(process.env) && !!host && h.get("host") === host &&
    h.get("x-forwarded-proto") === "https" && !h.has("forwarded") &&
    (!h.has("x-forwarded-host") || h.get("x-forwarded-host") === host) &&
    (!h.has("origin") || h.get("origin") === "https://"+host) &&
    (!h.has("sec-fetch-site") || ["none","same-origin"].includes(h.get("sec-fetch-site")!));
}
