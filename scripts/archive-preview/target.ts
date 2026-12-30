import { blocked, configured, mode, operatorOnly } from "./one/policy";
import { cutoff, sandboxSettings } from "./sandbox";
// QA branch only. Vercel Deployment Protection is checked by the operator.
// VERCEL_URL is the immutable deployment hostname, never a branch alias.
type Env = Readonly<Record<string,string|undefined>>;
type HeadersIn = Pick<Headers,"get"|"has">;

// Fixed labels only. The HTTP guard continues to return just a boolean.
export function targetFailure(e:Env, now = Date.now()) {
  const start = Number(e.ARCHIVE_REVIEW_START_MS);
  const end = Number(e.ARCHIVE_REVIEW_END_MS);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      end <= start || end - start > 30*60*1000) return "window.invalid";
  if (!(start <= now)) return "window.early";
  if (!(now < end)) return "window.expired";
  if (e.ARCHIVE_PRIVATE_QA !== "hosted") return "ARCHIVE_PRIVATE_QA";
  if (!e.ARCHIVE_REVIEW_PASSWORD) return "ARCHIVE_REVIEW_PASSWORD.missing";
  if (!/^[\w-]{43,128}$/.test(e.ARCHIVE_REVIEW_PASSWORD)) return "ARCHIVE_REVIEW_PASSWORD.format";
  if (e.VERCEL !== "1") return "VERCEL";
  if (e.VERCEL_ENV !== "preview") return "VERCEL_ENV";
  if (e.VERCEL_TARGET_ENV !== "preview") return "VERCEL_TARGET_ENV";
  if (e.VERCEL_PROJECT_ID !== "prj_dpi8T6ENBVqtXMtEDGHqr1glMyn4") return "VERCEL_PROJECT_ID";
  if (e.VERCEL_GIT_COMMIT_REF !== "preview/sticky-notes-qa") return "VERCEL_GIT_COMMIT_REF";
  if (e.VERCEL_GIT_REPO_OWNER !== "zhrfaris") return "VERCEL_GIT_REPO_OWNER";
  if (e.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio") return "VERCEL_GIT_REPO_SLUG";
  if (!/^[0-9a-f]{40}$/.test(e.ARCHIVE_PREVIEW_SHA ?? "")) return "ARCHIVE_PREVIEW_SHA";
  if (e.ARCHIVE_PREVIEW_SHA !== e.VERCEL_GIT_COMMIT_SHA) return "VERCEL_GIT_COMMIT_SHA";
  if (!/^[a-z0-9-]+\.vercel\.app$/.test(e.VERCEL_URL ?? "")) return "VERCEL_URL";
  if (e.NODE_TLS_REJECT_UNAUTHORIZED === "0") return "tls.disabled";
  if (e.ORIGIN_QA_MODE===mode)
    return end<=cutoff && configured(e) ? null : "one.invalid";
  if (e.ORIGIN_QA_MODE !== undefined) {
    if (end > cutoff || !sandboxSettings(e)) return "sandbox.invalid";
    return null;
  }
  if (e.NOTES_QA_PASSWORD || e.ARCHIVE_QA_PASSWORD || e.ARCHIVE_PROTECTION_READ_TOKEN || e.ARCHIVE_PREVIEW_DATABASE_URL || e.ARCHIVE_PREVIEW_KEY ||
      e.NOTES_INGRESS || e.NOTES_STORAGE_MODE || e.ARCHIVE_DELIVERY || e.ARCHIVE_DERIVATIVES)
    return "services.enabled";
  return null;
}

export function approved(e:Env, now = Date.now()) {
  return targetFailure(e,now) === null;
}

export function exactTarget(h:HeadersIn) {
  const host = process.env.VERCEL_URL;
  return approved(process.env) && !!host && h.get("host") === host &&
    h.get("x-forwarded-proto") === "https" &&
    // Vercel supplies Forwarded. In the pinned sandbox it has no authority
    // over the host, protocol, peer or redirects. Keep legacy policy intact.
    (process.env.ORIGIN_QA_MODE===mode ? !blocked(h) : process.env.ORIGIN_QA_MODE === "synthetic" || !h.has("forwarded")) &&
    (!h.has("x-forwarded-host") || h.get("x-forwarded-host") === host) &&
    (!h.has("origin") || h.get("origin") === "https://"+host) &&
    (!h.has("sec-fetch-site") || ["none","same-origin"].includes(h.get("sec-fetch-site")!));
}

export function integrated(e:Env=process.env) {
  return !operatorOnly(e) && e.ORIGIN_QA_MODE==="synthetic" && approved(e);
}

export function operatorPreview(e:Readonly<Record<string,string|undefined>>=process.env) {
  return e.ORIGIN_QA_MODE===mode && approved(e);
}
