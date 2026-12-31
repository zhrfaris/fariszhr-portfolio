// Restrict the packaged gate at build time and in each server instance.
export function packagedTarget(env = process.env) {
  if (env.VERCEL !== "1" || env.CASE_STORAGE !== "packaged") return;
  if (env.VERCEL_ENV === "preview" && (!env.VERCEL_TARGET_ENV || env.VERCEL_TARGET_ENV === "preview")) return "preview";
  // Operator attestation after provider tests. Never reuse Marketplace master credentials.
  if (!["acl-verified", "exclusive-rotated"].includes(env.STUDIO_PROD_LIMIT_MODE ?? "") ||
      ["KV_URL", "REDIS_URL", "KV_REST_API_READ_ONLY_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN",
       "STUDIO_LIMIT_REST_URL", "STUDIO_LIMIT_REST_TOKEN", "BLOB_READ_WRITE_TOKEN"].some(k => env[k] !== undefined))
    return;
  const approved = env.STUDIO_APPROVED_SOURCE_SHA;
  if (env.VERCEL_ENV === "production" && env.VERCEL_TARGET_ENV === "production" &&
      env.VERCEL_GIT_REPO_OWNER === "zhrfaris" && env.VERCEL_GIT_REPO_SLUG === "fariszhr-portfolio" &&
      env.VERCEL_GIT_COMMIT_REF === "main" && approved && /^[a-f0-9]{40}$/.test(approved) &&
      env.VERCEL_GIT_COMMIT_SHA === approved) return "production";
}
