import "server-only";
import { isIP } from "node:net";
import { verify } from "node:crypto";
import { allowed } from "../control";
import { reviewPins, session } from "../review-session";
import { budget, route } from "./policy";
import { pins } from "./pins";

export function peer(req:Request,path:string) {
  const h=req.headers;
  const ip=h.get("x-vercel-forwarded-for");
  const url=new URL(req.url);
  // Next may reconstruct localhost behind its proxy. In both cases require
  // the external TLS host and the signed deployment session independently.
  const internal=url.protocol==="https:" && url.hostname==="localhost" &&
    h.get("x-forwarded-host")===process.env.VERCEL_URL;
  if(!ip || !isIP(ip) || ip.includes("%") || h.get("x-forwarded-for")!==ip ||
     (h.has("x-real-ip") && h.get("x-real-ip")!==ip) ||
     req.method!=="POST" || (!internal && url.origin!=="https://"+process.env.VERCEL_URL) || !allowed(h) || url.pathname!==path || url.search || url.hash ||
     h.get("origin")!=="https://"+process.env.VERCEL_URL || h.get("sec-fetch-site")!=="same-origin" ||
     h.get("sec-fetch-mode")!=="cors" || h.get("sec-fetch-dest")!=="empty" ||
     ["idempotency-key","x-idempotency-key","content-encoding","transfer-encoding","x-recipient","x-to","x-cc","x-bcc","x-reply-to","purpose",
      "sec-purpose","next-router-prefetch","rsc"].some(key=>h.has(key))) throw Error("Denied");
  return ip;
}

export function authorize(req:Request) {
  const ip=peer(req,route);
  const h=req.headers;
  if(h.has("content-type") || (h.has("content-length") && h.get("content-length")!=="0")) throw Error("Unexpected body");
  const p=pins();
  const auth=session(h,reviewPins());
  const proof=/^(\d{10})\.([\w-]{86})$/.exec(h.get("x-archive-proof")??"");
  if(!auth || !proof) throw Error("Missing proof");
  const until=Number(proof[1])*1000;
  const signature=Buffer.from(proof[2],"base64url");
  const message=[budget,"POST",route,p.scope,p.start,auth.input,proof[1]].join("|");
  if(until>Date.now()+90000 || until>auth.end*1000 || until<=Date.now()+11000 ||
    signature.toString("base64url")!==proof[2] || !verify(null,Buffer.from(message),p.key,signature))
    throw Error("Invalid proof");
  return {ip,p,until};
}
