import { packagedTarget } from "./packaged-target";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";

// Fixed windows start on the first accepted attempt. Both counters use the
// same hash slot. Inspect both before any mutation. Never renew on denial.
const reserve = `
local limits = {5, 30}
local counts = {}
local ttls = {}
local delay = 0
for i = 1, 2 do
  local raw = redis.call("GET", KEYS[i])
  local ttl = redis.call("PTTL", KEYS[i])
  if raw then
    local count = tonumber(raw)
    if not count or count < 1 or count > limits[i] or tostring(count) ~= raw or
       count ~= math.floor(count) or ttl < 1 or ttl > 600000 then
      return {-1,0}
    end
    counts[i], ttls[i] = count, ttl
    if count >= limits[i] then delay = math.max(delay, ttl) end
  elseif ttl == -2 then
    counts[i], ttls[i] = 0, 600000
  else
    return {-1,0}
  end
end
if delay > 0 then return {0,delay} end
for i = 1, 2 do
  redis.call("SET", KEYS[i], counts[i]+1, "PX", ttls[i])
end
return {1,0}
`;

export type RedisFailure = "runtime" | "packaged_target" | "redis_config" | "address_missing" |
  "address_invalid" | "slug" | "provider_timeout" | "provider_transport" | "provider_http" |
  "provider_acl" | "provider_auth" | "provider_quota" | "provider_error" | "provider_invalid" |
  "counter_invalid";
type Result = { status: "allowed" } | { status: "limited"; retryAfter: number } |
  { status: "unavailable"; reason: RedisFailure };

function unavailable(reason: RedisFailure): Result {
  return { status: "unavailable", reason };
}

function providerFailure(status: number, error: unknown): RedisFailure {
  // Distinguish an explicit ACL denial from a generic HTTP refusal.
  const message = typeof error === "string" ? error.slice(0, 512) : "";
  if (/\bNOPERM\b/i.test(message)) return "provider_acl";
  if (status === 401 || /\b(NOAUTH|WRONGPASS)\b/i.test(message)) return "provider_auth";
  if (status === 429) return "provider_quota";
  return status === 200 ? "provider_error" : "provider_http";
}

export function redisConfig(env = process.env) {
  // Only accept one complete pair. Never send a token to a host from a different integration.
  const manual = env.STUDIO_LIMIT_REST_URL !== undefined || env.STUDIO_LIMIT_REST_TOKEN !== undefined;
  const managed = env.KV_REST_API_URL !== undefined || env.KV_REST_API_TOKEN !== undefined;
  const scope = packagedTarget(env);
  const production = env.STUDIO_PROD_LIMIT_REST_URL !== undefined || env.STUDIO_PROD_LIMIT_REST_TOKEN !== undefined;
  if (!scope || (scope === "production" ? (!production || manual || managed) : (production || manual === managed))) return;
  const url = production ? env.STUDIO_PROD_LIMIT_REST_URL : managed ? env.KV_REST_API_URL : env.STUDIO_LIMIT_REST_URL;
  const token = production ? env.STUDIO_PROD_LIMIT_REST_TOKEN : managed ? env.KV_REST_API_TOKEN : env.STUDIO_LIMIT_REST_TOKEN;
  const key = env.RATE_LIMIT_SECRET;
  if (!url || !/^https:\/\/[a-z0-9-]+\.upstash\.io$/.test(url) ||
      !token || token.length < 32 || /\s/.test(token) ||
      !key || Buffer.byteLength(key) < 32 ||
      env.VERCEL !== "1" || !env.STUDIO_CASE_PASSWORD || !env.CASE_SESSION_SECRET ||
      new Set([key, token, env.STUDIO_CASE_PASSWORD, env.CASE_SESSION_SECRET]).size !== 4)
    return;
  return { url, token, key, scope };
}

function address(ip: string) {
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6 || ip.includes("%")) return;
  const canonical = new URL("https://[" + ip + "]").hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(canonical);
  if (!mapped) return canonical;
  const [a, b] = mapped.slice(1).map(v => parseInt(v, 16));
  return [a >> 8, a & 255, b >> 8, b & 255].join(".");
}

export async function reserveRedis(slug: string, ip: string | null, send = fetch): Promise<Result> {
  try {
    if (process.env.NODE_ENV !== "production") return unavailable("runtime");
    const config = redisConfig();
    if (!config) return unavailable(packagedTarget() ? "redis_config" : "packaged_target");
    if (!ip) return unavailable("address_missing");
    const client = address(ip);
    if (!client) return unavailable("address_invalid");
    if (!/^[a-z0-9-]{1,120}$/.test(slug)) return unavailable("slug");
    const tag = "{studio:" + config.scope + ":" + slug + "}";
    const id = createHmac("sha256", config.key).update(tag + ":" + client).digest("hex");
    const response = await send(config.url, {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(1800),
      headers: { authorization: "Bearer " + config.token, "content-type": "application/json" },
      body: JSON.stringify(["EVAL", reserve, "2", tag + ":client:" + id, tag + ":study"]),
    });
    const payload = await response.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) return null;
      throw error;
    });
    if (response.status !== 200 || (payload && Object.hasOwn(payload, "error")))
      return unavailable(providerFailure(response.status, payload?.error));
    if (!Array.isArray(payload?.result) || payload.result.length !== 2)
      return unavailable("provider_invalid");
    const [permit, delay] = payload.result;
    if (permit === 1 && delay === 0) return { status: "allowed" };
    if (permit === 0 && Number.isSafeInteger(delay) && delay > 0 && delay <= 600000)
      return { status: "limited", retryAfter: Math.ceil(delay / 1000) };
    if (permit === -1 && delay === 0) return unavailable("counter_invalid");
  } catch (error) {
    // A failed response can follow a successful reservation. Never retry
    // the write, issue a session, or spill into a less restrictive provider.
    return unavailable(error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name)
      ? "provider_timeout" : "provider_transport");
  }
  return unavailable("provider_invalid");
}
