import { createHash, createPublicKey } from "node:crypto";
import { approved } from "../target";
import { configured } from "./policy";

const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
export function owner(s:string) {
  if (!s || hash(s)!=="13a9751d205fbe1087fa87f73bbe20ba382aee82f466aabbf371c1d3ebb144c5") throw Error("Recipient not approved");
  return s;
}
export function pins(e=process.env) {
  if (!configured(e) || !approved(e) || hash(e.ARCHIVE_ONE_SHOT_RESEND_KEY!)!==e.ARCHIVE_KEY_PIN)
    throw Error("Operator disabled");
  owner(e.ARCHIVE_OWNER!);
  const raw=Buffer.from(e.ARCHIVE_OPERATOR_PUBLIC!,"base64url");
  if(raw.toString("base64url")!==e.ARCHIVE_OPERATOR_PUBLIC || raw.every(v=>!v)) throw Error("Invalid operator");
  const key=createPublicKey({format:"jwk",key:{kty:"OKP",crv:"Ed25519",x:e.ARCHIVE_OPERATOR_PUBLIC!}});
  const scope=hash([e.ARCHIVE_OPERATOR_PUBLIC,e.ARCHIVE_KEY_PIN,e.ARCHIVE_RESEND_FROM].join("|"));
  return { key, scope, host:e.VERCEL_URL!, sha:e.ARCHIVE_PREVIEW_SHA!,
    start:Number(e.ARCHIVE_REVIEW_START_MS), end:Number(e.ARCHIVE_REVIEW_END_MS) };
}
