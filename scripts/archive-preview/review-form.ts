// Node route handler only. No password, cookie, request or exception logging.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { CardStore } from "../../lib/archive/postcards/store";
import { Limited } from "../../lib/archive/postcards/domain";
import { privateHeaders, unavailable } from "./guard";
import { challenge } from "./one/policy";
import { operatorPreview } from "./target";
import { cookie, inWindow, lifetime, now, signingInput, type ReviewPins } from "./review-session";

const form = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Archive preview</title><main><h1>Archive preview</h1>
<form method="post" action="/archive-review">
<label>Review password <input type="password" name="password" required maxlength="128"
 autocomplete="current-password" autocapitalize="none" spellcheck="false"></label>
<button>Continue</button></form></main></html>`;
const headers = { ...privateHeaders, "Content-Type":"text/html; charset=utf-8",
  "Referrer-Policy":"same-origin", "Content-Security-Policy":
    "default-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" };

export async function reviewForm(req: Request, pin: ReviewPins, limiter: Pick<CardStore,"allow">) {
  const h = req.headers;
  const url=new URL(req.url);
  if (!inWindow(h,pin) || url.pathname!=="/archive-review" || url.search) return unavailable();
  if (req.method === "GET") return new Response(form,{ headers });
  if (req.method !== "POST" || h.get("origin") !== "https://" + pin.host ||
      (h.has("sec-fetch-site") && h.get("sec-fetch-site") !== "same-origin") ||
      h.get("content-type") !== "application/x-www-form-urlencoded" || h.has("content-encoding")) return unavailable();
  const length = Number(h.get("content-length"));
  if (!Number.isInteger(length) || length < 1 || length > 512) return unavailable();
  const ip = h.get("x-vercel-forwarded-for");
  if (!ip || ip.includes("%") || !isIP(ip) || h.get("x-forwarded-for")!==ip || (h.has("x-real-ip") && h.get("x-real-ip")!==ip)) return unavailable();
  try {
    const secret = process.env.ARCHIVE_REVIEW_PASSWORD!;
    const mac = (s:string) => createHmac("sha256",secret).update(s).digest();
    // Trusted edge IP only. Debit both fixed windows in one shared transaction.
    await limiter.allow(
      { key:mac("archive/login/global"), limit:30, seconds:600 },
      { key:mac("archive/login/ip/" + ip), limit:5, seconds:600 },
    );
    const raw = await req.arrayBuffer();
    if (raw.byteLength !== length) return unavailable();
    const data = new URLSearchParams(new TextDecoder().decode(raw));
    const value = data.get("password");
    if (data.size !== 1 || !value || !timingSafeEqual(mac("archive/password/" + value),mac("archive/password/" + secret))) {
      return new Response("Access denied.", { status:403, headers });
    }
    const start = now();
    const end = Math.min(start + lifetime, pin.until);
    if (!inWindow(h,pin) || end <= start) return unavailable();
    const nonce = randomBytes(16).toString("hex");
    const tag = mac(signingInput(pin,end,nonce)).toString("hex");
    const single=operatorPreview();
    const out=new Headers({...privateHeaders,Location:single?"/":"/archive"});
    const flags="; Max-Age="+(end-start)+"; Path=/; Secure";
    out.append("Set-Cookie",cookie+"="+end+"."+nonce+"."+tag+flags+"; HttpOnly; SameSite=Strict");
    // Public challenge only. Signing it needs the separate offline operator key.
    if(single) out.append("Set-Cookie",challenge+"="+end+"."+nonce+flags+"; SameSite=Strict");
    return new Response(null,{status:303,headers:out});
  } catch (e) {
    if (e instanceof Limited) return new Response(null,{status:429,headers:{...privateHeaders,"Retry-After":"600"}});
    return new Response(null,{status:503,headers:privateHeaders});
  }
}
