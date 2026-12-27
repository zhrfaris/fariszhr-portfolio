import { checkRateLimit } from "@vercel/firewall";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";

export const clientRule = "case-unlock-client";
export const studyRule = "case-unlock-study";

export function deployed() {
  return process.env.VERCEL === "1" || !!process.env.VERCEL_ENV || process.env.CASE_STORAGE === "r2";
}

// Never choose the outbound firewall URL from request headers. Use the same
// deployment endpoint across instances, including requests via custom domains.
export function firewallHost() {
  const host = process.env.VERCEL_URL ?? "";
  return /^[a-z0-9-]+\.vercel\.app$/.test(host) ? host : undefined;
}

export async function sharedLimit(
  slug: string, ip: string | null, check = checkRateLimit,
): Promise<"allowed" | "limited" | "unavailable"> {
  const host = firewallHost();
  const key = process.env.RATE_LIMIT_SECRET;
  if (!host || !key || Buffer.byteLength(key) < 32 || !ip || !isIP(ip) ||
      process.env.NODE_ENV !== "production") return "unavailable";
  // The SDK forwards supplied headers. Never send session cookies, request
  // bodies or arbitrary client headers to the rate-limit endpoint.
  const client = createHmac("sha256", key).update(slug + "/" + ip).digest("hex");
  try {
    for (const [rule, rateLimitKey] of [[clientRule, client], [studyRule, slug]]) {
      const result = await check(rule, { rateLimitKey, headers: { host }, timeout: 1800 });
      if (result.error) return "unavailable";
      if (result.rateLimited) return "limited";
    }
    return "allowed";
  } catch {
    return "unavailable";
  }
}
