import { createHmac, randomBytes } from "node:crypto";
import { cookie, reviewPins, signingInput } from "../scripts/archive-preview/review-session";

export const host="example-qa.vercel.app";
export const instant=Date.parse("2026-12-30T06:00:00Z");
export function preview() {
  const sha="1".repeat(40);
  return {
    VERCEL:"1",VERCEL_URL:host,VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",
    VERCEL_PROJECT_ID:"prj_dpi8T6ENBVqtXMtEDGHqr1glMyn4",VERCEL_GIT_REPO_OWNER:"zhrfaris",
    VERCEL_GIT_REPO_SLUG:"fariszhr-portfolio",VERCEL_GIT_COMMIT_REF:"preview/sticky-notes-qa",
    VERCEL_GIT_COMMIT_SHA:sha,ARCHIVE_PREVIEW_SHA:sha,NOTES_PREVIEW_SHA:sha,
    ARCHIVE_PRIVATE_QA:"hosted",ARCHIVE_REVIEW_START_MS:String(instant-1000),
    ARCHIVE_REVIEW_END_MS:String(instant+900000),
    ARCHIVE_REVIEW_PASSWORD:randomBytes(32).toString("base64url"),
    ORIGIN_QA_MODE:"synthetic",
    RESEND_API_KEY:"qa-mock-no-external-delivery",RESEND_EMAIL_DOMAIN:"qa-mock.invalid",
    NOTES_QA_BRANCH:"br-dark-field-bscvewo4",NOTES_INGRESS:"vercel-direct-preview",
    NOTES_STORAGE_MODE:"neon",NOTES_SENDER_SECRET:randomBytes(32).toString("hex"),
    NOTES_QA_PASSWORD:randomBytes(32).toString("base64url"),ARCHIVE_QA_PASSWORD:randomBytes(32).toString("base64url"),
    ARCHIVE_PREVIEW_KEY:randomBytes(32).toString("base64url"),ARCHIVE_DELIVERY:"mock",
  };
}

export function signed() {
  const end=Math.floor(instant/1000)+600;
  const nonce=randomBytes(16).toString("hex");
  const tag=createHmac("sha256",process.env.ARCHIVE_REVIEW_PASSWORD!)
    .update(signingInput(reviewPins(),end,nonce)).digest("hex");
  return cookie+"="+end+"."+nonce+"."+tag;
}
