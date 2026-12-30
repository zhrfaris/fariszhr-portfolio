import "server-only";
import { request } from "node:https";
import { invitation } from "../../../lib/archive/postcards/domain";
import { owner } from "./pins";
import { budget, recipientPath } from "./policy";

export type Result="accepted"|"rejected"|"unknown";

export function classify(status:number,body:string):Result {
  if(status>=400 && status<500 && ![408,409,425,429].includes(status)) return "rejected";
  if(status>=200 && status<300) {
    try {
      const id=JSON.parse(body)?.id;
      if(typeof id==="string" && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return "accepted";
    } catch { /* Ambiguous acceptance. */ }
  }
  return "unknown";
}

export function envelope(host:string, end:number, token:string) {
  const from=process.env.ARCHIVE_RESEND_FROM!;
  const to=owner(process.env.ARCHIVE_OWNER!);
  const expires=new Date(end);
  const {subject,html,text}=invitation("https://"+host+recipientPath,token,to,"Archive QA",expires);
  const replace=(copy:string)=>{
    const note="Anyone with this link can open it until "+expires.toUTCString()+". Please keep it private.";
    if(!copy.includes(note)) throw Error("Unexpected template");
    return copy.replace(note,"Requires sign-in and an active private review session. Expires "+expires.toUTCString()+".");
  };
  const body=JSON.stringify({from:"The Archive <"+from+">",to:[to],subject,html:replace(html),text:replace(text)});
  const list=JSON.parse(body).to;
  if(!Array.isArray(list)||list.length!==1||owner(list[0])!==to) throw Error("Denied");
  return body;
}

// No SDK, redirects, retry loop, connection reuse, response logging or alternate destination.
export function dispatch(body:string,deadline:number):Promise<Result> {
  return new Promise(resolve=>{
    const ms=Math.min(10000,deadline-Date.now());
    if(ms<=0) return resolve("unknown");
    const signal=AbortSignal.timeout(ms);
    const req=request("https://api.resend.com/emails",{
      method:"POST",agent:false,signal,rejectUnauthorized:true,minVersion:"TLSv1.2",
      headers:{"Content-Type":"application/json","Content-Length":Buffer.byteLength(body),
        "Idempotency-Key":budget,Authorization:"Bearer "+process.env.ARCHIVE_ONE_SHOT_RESEND_KEY!},
    },res=>{
      let size=0;
      const chunks:Buffer[]=[];
      res.on("data",(chunk:Buffer)=>{
        if((size+=chunk.length)>4096) { resolve("unknown"); res.destroy(); }
        else chunks.push(chunk);
      });
      res.on("error",()=>resolve("unknown"));
      res.on("end",()=>resolve(res.complete?classify(res.statusCode??0,Buffer.concat(chunks).toString()):"unknown"));
      res.on("close",()=>resolve("unknown"));
    });
    req.on("error",()=>resolve("unknown"));
    req.end(body);
  });
}
