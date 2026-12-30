// Private overlay only. The existing Studio deployment/SSO gate must run first.
// Pins are trusted, independent server policy, never derived from request headers.
import { exactTarget, integrated, operatorPreview } from "./target";

export type ReviewPins = { host: string; sha: string; until: number }; // Unix seconds
export const cookie = "__Host-archive-review";
export const now = () => Math.floor(Date.now() / 1000);
export const lifetime = 600;
type HeaderSource = Pick<Headers, "get"|"has">;

export function inWindow(h: HeaderSource, pin: ReviewPins) {
  return (integrated() || operatorPreview()) && exactTarget(h) && pin.sha===process.env.ARCHIVE_PREVIEW_SHA &&
    pin.host===process.env.VERCEL_URL && pin.until===Math.floor(Number(process.env.ARCHIVE_REVIEW_END_MS)/1000)
    && pin.until>now();
}

export function reviewPins(): ReviewPins {
  return { host:process.env.VERCEL_URL ?? "", sha:process.env.ARCHIVE_PREVIEW_SHA ?? "",
    until:Math.floor(Number(process.env.ARCHIVE_REVIEW_END_MS)/1000) };
}

export function signingInput(pin: ReviewPins, end: number, nonce: string) {
  return ["archive/review/v1", pin.host, pin.sha, pin.until, end, nonce].join("|");
}

// Edge-compatible. Repeat in Node before loading SSR data, media or API state.
export function session(h: HeaderSource, pin: ReviewPins) {
    if (!inWindow(h, pin)) return null;
    const values = (h.get("cookie") ?? "").split(";").map(s => s.trim())
      .filter(s => s.startsWith(cookie + "="));
    if (values.length !== 1) return null;
    const m = /^(\d{10})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(values[0].slice(cookie.length + 1));
    if (!m) return null;
    const end = Number(m[1]);
    if (end <= now() || end > pin.until || end > now() + lifetime) return null;
    return {end, nonce:m[2], input:signingInput(pin,end,m[2]),tag:m[3]};
}

export async function hasReviewSession(h: HeaderSource, pin: ReviewPins) {
  try {
    const proof=session(h,pin);
    if (!proof) return false;
    const bytes = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", bytes.encode(process.env.ARCHIVE_REVIEW_PASSWORD),
      { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const tag = Uint8Array.from(proof.tag.match(/../g)!, pair => parseInt(pair,16));
    return await crypto.subtle.verify("HMAC", key, tag, bytes.encode(proof.input)) && now() < proof.end;
  } catch { return false; }
}
