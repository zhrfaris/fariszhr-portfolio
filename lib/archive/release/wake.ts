import { createHash, createPrivateKey, createPublicKey, randomUUID, sign, verify } from "node:crypto";
import { production, type Settings } from "./policy";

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

// Temporary inspection has its own signing domain, window, marker and response.
// Neither a stripped marker nor a normal/probe signature can change the operation.
export const inspectionHost = "fariszhr-archive-worker.vercel.app";
export function inWindow(until: string, at: number) {
  const end = Date.parse(until);
  return Number.isFinite(end) && new Date(end).toISOString() === until && at < end && end-at <= 600_000;
}

// Temporary, independent of wake signing and the scheduled inspection.
let reported = false;
export function fingerprint(role: "web" | "worker", e: Settings, headers?: import("node:http").IncomingHttpHeaders) {
  if (reported || !inWindow(e.ARCHIVE_FINGERPRINT_UNTIL || "",Date.now()) || !production(e) ||
      e.ARCHIVE_INSPECT_UNTIL || e.ARCHIVE_RESEND_SIMULATORS_UNTIL || e.ARCHIVE_ACCEPT ||
      e.ARCHIVE_DISPATCH || e.ARCHIVE_RECOVERY === "enabled" || e.ARCHIVE_RECOVERY_PROBE === "enabled" ||
      (role === "worker" ? e.ARCHIVE_WORKER !== "enabled" : e.ARCHIVE_WORKER || e.VERCEL_TARGET_ENV !== "production")) return;
  reported = true;
  if (role === "worker" && headers) {
    const protectedNames = ["host","x-forwarded-proto","content-length","content-encoding","transfer-encoding",
      "x-archive-probe","x-archive-at","x-archive-nonce","x-archive-signature"];
    let critical = false, other = false;
    for (const [name,value] of Object.entries(headers)) {
      if (!Array.isArray(value)) continue;
      if (protectedNames.includes(name.toLowerCase())) critical = true;
      else other = true;
    }
    console.warn("[archive-adapter]",critical ? (other ? "both-arrays" : "security-array") :
      other ? "other-array" : "no-array", headers.host ? "host-present" : "host-missing",
      headers["x-forwarded-proto"] ? "proto-present" : "proto-missing");
  }
  try {
    const key = role === "worker"
      ? createPublicKey({key:Buffer.from(e.ARCHIVE_WAKE_VERIFY || "","base64"),format:"der",type:"spki"})
      : createPublicKey(createPrivateKey({key:Buffer.from(e.ARCHIVE_WAKE_SIGN || "","base64"),format:"der",type:"pkcs8"}));
    if (key.type !== "public" || key.asymmetricKeyType !== "ed25519") return;
    const digest = createHash("sha256").update(key.export({format:"der",type:"spki"})).digest("hex");
    console.warn("[archive-spki]",digest);
  } catch { /* No error or key material in the log or response. */ }
}

export function signer(e: Settings, probe: boolean | "inspect" = false) {
  const inspect = probe === "inspect";
  const domain = inspect ? "archive-inspect-v1/" + e.ARCHIVE_INSPECT_UNTIL : context(probe);
  const url = endpoint(e);
  const key = createPrivateKey({key:Buffer.from(e.ARCHIVE_WAKE_SIGN || "", "base64"), format:"der", type:"pkcs8"});
  if (key.asymmetricKeyType !== "ed25519") throw Error("Invalid signer");
  return async (request: typeof fetch = fetch) => {
    if (inspect && !inWindow(e.ARCHIVE_INSPECT_UNTIL || "", Date.now())) throw Error();
    const nonce = randomUUID();
    const at = String(Date.now());
    const signature = sign(null, Buffer.from([domain,"POST",url,at,nonce].join("\n")),key);
    const res = await request(url,{method:"POST",redirect:"error",credentials:"omit",cache:"no-store",
      headers:{...(probe ? {"x-archive-probe":inspect ? "inspect" : "1"} : {}),"x-archive-at":at,"x-archive-nonce":nonce,"x-archive-signature":signature.toString("base64url")},
      signal:AbortSignal.timeout(12000)});
    await res.body?.cancel();
    if (res.status !== (inspect ? 200 : 204)) throw Error("Unconfirmed wake");
  };
}

export function envelope(h: Headers, e: Settings) {
  if (h.get("host") !== e.ARCHIVE_WORKER_HOST) return "host";
  if (h.get("x-forwarded-proto") !== "https") return "proto";
  if (h.has("transfer-encoding")) return "transfer";
  if (h.has("content-encoding")) return "encoding";
  if ((h.get("content-length") ?? "0") !== "0") return "length";
}

function verified(h: Headers, e: Settings, now: number, url: string, domain: string) {
  const at=h.get("x-archive-at"), nonce=h.get("x-archive-nonce"), signature=h.get("x-archive-signature");
  if (!at || !/^\d{13}$/.test(at) || Math.abs(now-Number(at)) > 30000 ||
      !nonce || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(nonce) ||
      !signature || !/^[\w-]{86}$/.test(signature)) return;
  const key = createPublicKey({key:Buffer.from(e.ARCHIVE_WAKE_VERIFY || "","base64"),format:"der",type:"spki"});
  const sig = Buffer.from(signature,"base64url");
  if (key.asymmetricKeyType === "ed25519" && sig.toString("base64url") === signature &&
      verify(null,Buffer.from([domain,"POST",url,at,nonce].join("\n")),key,sig)) return {nonce, at:Number(at)};
}

// Only authenticates the diagnostic signature. The worker still checks the wire and role gates.
export function inspection(h: Headers, e: Settings, now = Date.now()) {
  const until = e.ARCHIVE_INSPECT_UNTIL;
  if (!until || !inWindow(until,now) || h.get("x-archive-probe") !== "inspect") return;
  const signed = verified(h,e,now,"https://"+inspectionHost+path,"archive-inspect-v1/"+until);
  if (signed && inWindow(until,signed.at)) return signed;
}

// Single use is enforced independently in the worker's database transaction.
export function authenticate(h: Headers, e: Settings, now = Date.now()) {
  const probe = h.has("x-archive-probe");
  if (e.ARCHIVE_INSPECT_UNTIL || envelope(h,e) ||
      (probe && (h.get("x-archive-probe") !== "1" || e.ARCHIVE_DISPATCH))) return;
  const signed = verified(h,e,now,endpoint(e),context(probe));
  if (signed) return {...signed,probe};
}
