import "server-only";
import { isIP } from "node:net";
import { Conflict, InvalidPostcard, Limited, parseDraft } from "../../lib/archive/postcards/domain";
import { postcards } from "../../lib/archive/postcards/service";
import { postgresStore, type CardStore } from "../../lib/archive/postcards/store";
import { protect } from "../../lib/archive/postcards/privacy";
import { openSandbox } from "./db/sandbox";
import { allowed } from "./control";
import { privateHeaders, unavailable } from "./guard";
import { reviewForm } from "./review-form";
import { reviewPins } from "./review-session";

const recipient="qa@example.invalid";
const reply=(status:number)=>new Response(null,{status,headers:privateHeaders});
let database:CardStore|undefined;
function store() {
  if (!database) {
    const {db,check}=openSandbox("archive_qa");
    database=postgresStore(db,check);
  }
  return database;
}

// No worker, provider import or network delivery on this branch.
export function login(request:Request) {
  return reviewForm(request,reviewPins(),{
    allow:(...quotas)=>store().allow(...quotas),
  });
}

export function handle(operation:"submit"|"view") {
  return async function post(req:Request) {
    const h=req.headers;
    const path=operation==="submit"?"/archive-preview/send":"/archive-preview/letter";
    const url=new URL(req.url);
    if (!allowed(h) || req.method!=="POST" || url.search || url.pathname!==path ||
        h.get("origin")!=="https://"+process.env.VERCEL_URL) return unavailable();
    const ip=h.get("x-vercel-forwarded-for");
    if (!ip || !isIP(ip) || ip.includes("%") || h.get("x-forwarded-for")!==ip ||
        (h.has("x-real-ip") && h.get("x-real-ip")!==ip)) return unavailable();
    const length=Number(h.get("content-length"));
    if (!Number.isSafeInteger(length) || length<2 || length>4096 ||
        h.get("content-type")!=="application/json" || h.has("content-encoding")) return reply(400);
    try {
      const raw=await req.arrayBuffer();
      if (raw.byteLength!==length) return reply(400);
      let data:unknown;
      try { data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)); }
      catch { return reply(400); }
      if (!allowed(h)) return unavailable();
      const key=process.env.ARCHIVE_PREVIEW_KEY!;
      const app=postcards(store(),key,{ async send(_id,mail) {
        if (mail.to!==recipient) throw new InvalidPostcard();
      } },"https://"+process.env.VERCEL_URL+"/archive-preview/recipient");
      if (operation==="submit") {
        const draft=parseDraft(data);
        if (draft.email!==recipient) return reply(400);
        await app.ingress(operation,ip);
        const receipt=await app.submit(draft,h.get("idempotency-key") ?? "",ip);
        if (!await app.confirm(receipt)) return reply(503);
        // Simulated inbox for this browser. Never return the capability in a URL or JSON.
        const proof=protect(key).capability(receipt.id);
        return Response.json({sent:true},{headers:{...privateHeaders,
          "Set-Cookie":"__Host-archive-mock="+proof+"; Max-Age=600; Path=/; HttpOnly; Secure; SameSite=Strict"}});
      }
      if (!data || typeof data!=="object" || Object.keys(data).length!==1 ||
          !("mock" in data) || data.mock!==true) return unavailable();
      const token=h.get("cookie")?.match(/(?:^|;\s*)__Host-archive-mock=([\w-]{43})(?:;|$)/)?.[1];
      if (!token) return unavailable();
      await app.ingress(operation,ip);
      const card=await app.read(token);
      return card ? Response.json(card,{headers:privateHeaders}) : unavailable();
    } catch (error) {
      if (error instanceof Limited) return new Response(null,{status:429,headers:{...privateHeaders,"Retry-After":"60"}});
      if (error instanceof InvalidPostcard) return reply(400);
      if (error instanceof Conflict) return reply(409);
      return reply(503);
    }
  };
}
