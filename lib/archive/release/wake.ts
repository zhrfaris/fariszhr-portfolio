import { createPrivateKey, createPublicKey, randomUUID, sign, verify } from "node:crypto";
import { protect } from "../postcards/privacy";
import type { Settings } from "./policy";

export const path = "/api/wake";
function endpoint(e: Settings) {
  const host = e.ARCHIVE_WORKER_HOST;
  if (!host || !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.vercel\.app$/.test(host)) throw Error("Invalid worker");
  return "https://" + host + path;
}

// Domain separation makes a probe invalid as a normal wake, even on old workers.
export type Probe = boolean | "simulate" | "check";

// Both deployments must explicitly opt into the same short UTC window.
export function simulatorWindow(e: Settings, now: number, send = false) {
  const end = e.ARCHIVE_RESEND_SIMULATORS_UNTIL || "";
  const remaining = Date.parse(end) - now;
  // Three ten-minute arrival windows ending 40, 20 and 0 minutes before expiry.
  // Only the first permits delivery. A duplicate can only check suppression.
  const minutes = remaining / 60_000;
  return !e.ARCHIVE_INSPECT_UNTIL && (
    (minutes > 40 && minutes <= 50) ||
    (!send && ((minutes > 20 && minutes <= 30) || (minutes > 0 && minutes <= 10)))
  ) && new Date(end).toISOString() === end;
}

function context(probe: Probe, e: Settings) {
  if (typeof probe === "string") {
    // Both sides must derive the same suppression IDs. Never transmit or log the tag.
    const window = e.ARCHIVE_RESEND_SIMULATORS_UNTIL || "";
    const binding = protect(e.ARCHIVE_CARD_KEY || "").tag("resend-proof",window).toString("hex");
    return ["archive-resend-v2",probe,window,binding].join("/");
  }
  return probe ? "archive-probe-v1" : "archive-v1";
}

export function signer(e: Settings, probe: Probe = false) {
  const url = endpoint(e);
  const key = createPrivateKey({key:Buffer.from(e.ARCHIVE_WAKE_SIGN || "", "base64"), format:"der", type:"pkcs8"});
  if (key.asymmetricKeyType !== "ed25519") throw Error("Invalid signer");
  return async (request: typeof fetch = fetch) => {
    const at = String(Date.now());
    if (typeof probe === "string" && !simulatorWindow(e,Number(at),probe === "simulate")) throw Error();
    const nonce = randomUUID();
    const signature = sign(null, Buffer.from([context(probe,e),"POST",url,at,nonce].join("\n")),key);
    const res = await request(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",
      headers:{...(probe ? {"x-archive-probe":probe === true ? "1" : probe} : {}),"x-archive-at":at,"x-archive-nonce":nonce,"x-archive-signature":signature.toString("base64url")},
      signal:AbortSignal.timeout(12000)});
    await res.body?.cancel();
    if (res.status !== 204) throw Error("Unconfirmed wake");
  };
}

// Single use is enforced independently in the worker's database transaction.
export function authenticate(h: Headers, e: Settings, now = Date.now()) {
  const url = endpoint(e);
  if (e.ARCHIVE_INSPECT_UNTIL) return;
  const label = h.get("x-archive-probe");
  const probe: Probe = label === "simulate" || label === "check" ? label : label === "1";
  if (typeof probe === "string") {
    if (!simulatorWindow(e,now,probe === "simulate") || e.ARCHIVE_DISPATCH || e.ARCHIVE_PUBLIC || e.ARCHIVE_READ ||
        e.ARCHIVE_FEEDBACK || e.ARCHIVE_RECOVERY || e.ARCHIVE_RECOVERY_PROBE) return;
  } else if (e.ARCHIVE_RESEND_SIMULATORS_UNTIL || (label !== null && (!probe || e.ARCHIVE_DISPATCH))) return;
  const at=h.get("x-archive-at"), nonce=h.get("x-archive-nonce"), signature=h.get("x-archive-signature");
  if (h.get("host") !== e.ARCHIVE_WORKER_HOST || h.get("x-forwarded-proto") !== "https" ||
      h.has("transfer-encoding") || h.has("content-encoding") || (h.get("content-length") ?? "0") !== "0" ||
      !at || !/^\d{13}$/.test(at) || Math.abs(now-Number(at)) > 30000 ||
      !nonce || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(nonce) ||
      !signature || !/^[\w-]{86}$/.test(signature)) return;
  if (typeof probe === "string" && !simulatorWindow(e,Number(at),probe === "simulate")) return;
  const key = createPublicKey({key:Buffer.from(e.ARCHIVE_WAKE_VERIFY || "","base64"),format:"der",type:"spki"});
  const sig = Buffer.from(signature,"base64url");
  if (key.asymmetricKeyType === "ed25519" && sig.toString("base64url") === signature &&
      verify(null,Buffer.from([context(probe,e),"POST",url,at,nonce].join("\n")),key,sig)) return {nonce, at:Number(at), probe};
}
