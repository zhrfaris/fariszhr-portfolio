import { isIP, SocketAddress } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { Conflict, InvalidPostcard, Limited, parseDraft } from "../postcards/domain";
import type { postcards } from "../postcards/service";
import type { CardStore } from "../postcards/store";
import type { releaseMedia } from "./media";
import { feedback } from "./feedback";

type Backend = Pick<ReturnType<typeof postcards>,"ingress"|"read"|"submit"> &
  Pick<CardStore,"status"> & { wake:(id:string)=>Promise<void>; suppress:(address:string)=>Promise<void> };
type Policy = { origin:string; read:boolean; send:boolean; webhook?:string };
type Catalogue = ReturnType<typeof releaseMedia>;

const headers = { "Cache-Control":"private, no-store","X-Robots-Tag":"noindex, nofollow, noarchive",
  "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Cross-Origin-Resource-Policy":"same-origin" };
const empty = (status:number)=>new Response(null,{status,headers});

function ipv6Prefix(ip:string) {
  const [head,tail]=ip.split("::");
  const a=head ? head.split(":") : [], b=tail ? tail.split(":") : [];
  return [...a,...Array(8-a.length-b.length).fill("0"),...b].slice(0,4).join(":")+"/64";
}

async function bounded(req:Request, limit:number) {
  if (!req.body || req.headers.has("content-encoding") || Number(req.headers.get("content-length"))>limit ||
      req.headers.get("content-type")?.split(";")[0].trim()!=="application/json") throw new InvalidPostcard();
  const reader=req.body.getReader();
  const bytes=new Uint8Array(limit);
  let offset=0;
  for (;;) {
    const part=await reader.read();
    if (part.done) return bytes.subarray(0,offset);
    if (part.value.length+offset>limit) {
      await reader.cancel();
      throw new InvalidPostcard();
    }
    bytes.set(part.value,offset);
    offset+=part.value.length;
  }
}

export async function post(req:Request, action:string, policy:Policy, backend:()=>Backend,
  catalogue:()=>Promise<Catalogue | undefined>) {
  const h=req.headers;
  // Next may normalize a loopback or internal request URL. Independently
  // validate the external Host, browser Origin and exact route.
  const url=new URL(req.url);
  if (req.method!=="POST" || url.pathname!=="/api/archive/"+action || url.search ||
      h.get("host")!==new URL(policy.origin).host) return empty(404);
  try {
    if (action==="feedback" && policy.webhook) {
      let address;
      try { address=feedback(await bounded(req,65536),h,policy.webhook); }
      catch { return empty(400); }
      if (address) await backend().suppress(address);
      return empty(204);
    }
    const ip=h.get("x-vercel-forwarded-for");
    if (!policy.read || !(action==="letter" || (action==="send" && policy.send)) ||
        h.get("origin")!==policy.origin || (h.has("sec-fetch-site") && h.get("sec-fetch-site")!=="same-origin") ||
        !ip || !isIP(ip)) return empty(404);
    // Collapse spelling variants and rotate-within-subnet IPv6 addresses into one quota.
    const actor=isIP(ip)===6 ? new SocketAddress({address:ip,family:"ipv6"}).address
      .replace(/::ffff:(\d+\.\d+\.\d+\.\d+)$/, "$1") : ip;
    const client=isIP(actor)===6 ? ipv6Prefix(actor) : actor;
    const service=backend();
    await service.ingress(action==="letter"?"view":"submit",client);
    let body;
    try { body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(await bounded(req,4096))); }
    catch { return empty(400); }
    const release=await catalogue();
    if (!release) return empty(503);
    if (action==="letter") {
      if (typeof body?.token!=="string" || Object.keys(body).length!==1 ||
          !/^[\w-]{43}$/.test(body.token) || Buffer.from(body.token,"base64url").toString("base64url")!==body.token) return empty(404);
      const card=await service.read(body.token);
      const photo=card && release.plate(card.number);
      if (!card || !photo || card.expires<=Date.now()) return empty(404);
      return Response.json({card,photo},{headers});
    }
    const draft=parseDraft(body);
    if (!release.plate(draft.number) || /\.(invalid|test|local|example|localhost)$/i.test(draft.email)) return empty(400);
    const receipt=await service.submit(body,h.get("idempotency-key") || "",client);
    // Only a worker can mark a row sent. Never hold a transaction during a wait.
    let state:typeof receipt.state | undefined=receipt.state;
    if (state==="queued" || state==="leased") {
      // The insert is committed. A timeout or throttled retry is still pending.
      try { await service.wake(receipt.id); } catch { /* Recheck durable status. */ }
    }
    for (const ms of [0,200,400,800,1500]) {
      if (state!=="queued" && state!=="leased") break;
      await delay(ms);
      state=await service.status(receipt.id);
    }
    if (state==="sent") return Response.json({accepted:true},{headers});
    return empty(state==="queued" || state==="leased" ? 202 : 503);
  } catch (e) {
    if (e instanceof InvalidPostcard) return empty(400);
    if (e instanceof Conflict) return empty(409);
    if (e instanceof Limited) return empty(429);
    return empty(503);
  }
}
