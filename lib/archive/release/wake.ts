import { createPrivateKey, createPublicKey, randomUUID, sign, verify } from "node:crypto";
import type { Settings } from "./policy";

export const path = "/api/wake";
function endpoint(e: Settings) {
  const host = e.ARCHIVE_WORKER_HOST;
  if (!host || !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.vercel\.app$/.test(host)) throw Error("Invalid worker");
  return "https://" + host + path;
}

// Domain separation makes a probe invalid as a normal wake, even on old workers.
function context(probe: boolean) {
  return probe ? "archive-probe-v1" : "archive-v1";
}

export function signer(e: Settings, probe = false) {
  const url = endpoint(e);
  const key = createPrivateKey({key:Buffer.from(e.ARCHIVE_WAKE_SIGN || "", "base64"), format:"der", type:"pkcs8"});
  if (key.asymmetricKeyType !== "ed25519") throw Error("Invalid signer");
  return async (request: typeof fetch = fetch) => {
    const nonce = randomUUID();
    const at = String(Date.now());
    const signature = sign(null, Buffer.from([context(probe),"POST",url,at,nonce].join("\n")),key);
    const res = await request(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",
      headers:{...(probe ? {"x-archive-probe":"1"} : {}),"x-archive-at":at,"x-archive-nonce":nonce,"x-archive-signature":signature.toString("base64url")},
      signal:AbortSignal.timeout(12000)});
    await res.body?.cancel();
    if (res.status !== 204) throw Error("Unconfirmed wake");
  };
}

// Single use is enforced independently in the worker's database transaction.
export function authenticate(h: Headers, e: Settings, now = Date.now()) {
  const url = endpoint(e);
  const probe = h.has("x-archive-probe");
  if (probe && (h.get("x-archive-probe") !== "1" || e.ARCHIVE_DISPATCH)) return;
  const at=h.get("x-archive-at"), nonce=h.get("x-archive-nonce"), signature=h.get("x-archive-signature");
  if (h.get("host") !== e.ARCHIVE_WORKER_HOST || h.get("x-forwarded-proto") !== "https" ||
      h.has("transfer-encoding") || h.has("content-encoding") || (h.get("content-length") ?? "0") !== "0" ||
      !at || !/^\d{13}$/.test(at) || Math.abs(now-Number(at)) > 30000 ||
      !nonce || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(nonce) ||
      !signature || !/^[\w-]{86}$/.test(signature)) return;
  const key = createPublicKey({key:Buffer.from(e.ARCHIVE_WAKE_VERIFY || "","base64"),format:"der",type:"spki"});
  const sig = Buffer.from(signature,"base64url");
  if (key.asymmetricKeyType === "ed25519" && sig.toString("base64url") === signature &&
      verify(null,Buffer.from([context(probe),"POST",url,at,nonce].join("\n")),key,sig)) return {nonce, at:Number(at), probe};
}
