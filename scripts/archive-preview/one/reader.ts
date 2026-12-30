import "server-only";
import { digest } from "../../../lib/archive/postcards/privacy";
import { privateHeaders, unavailable } from "../guard";
import { allowed } from "../control";
import { reviewForm } from "../review-form";
import { reviewPins, session } from "../review-session";
import { peer } from "./authorize";
import { ledger, limits } from "./ledger";
import { pins } from "./pins";
import { fixture } from "./fixture";

export async function login(req:Request) {
  try {
    const p=pins();
    return await reviewForm(req,reviewPins(),{async allow(...quotas){
      if(!await ledger(p,"login",Buffer.alloc(0),quotas)) throw Error("Closed");
    }});
  } catch { return unavailable(); }
}

export async function read(req:Request) {
  try {
    const ip=peer(req,"/archive-preview/letter");
    const p=pins();
    const h=req.headers;
    if(h.get("content-type")!=="application/json" || h.get("content-length")!=="55") return unavailable();
    const raw=await req.arrayBuffer();
    if(raw.byteLength!==55) return unavailable();
    const m=/^\{"token":"([\w-]{43})"\}$/.exec(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    const token=m?.[1];
    const canonical=!!token && Buffer.from(token,"base64url").toString("base64url")===token;
    const valid=await ledger(p,"read",canonical?digest(token):Buffer.alloc(0),limits("view",ip));
    const auth=session(h,reviewPins());
    if(!canonical || !valid || !auth || !allowed(h)) return unavailable();
    const photo=fixture();
    if(!allowed(h)) return unavailable();
    return Response.json({photo,number:"011",to:"You",from:"Archive QA",message:"A quiet winter morning.",
      expires:Math.min(p.end,auth.end*1000)},{headers:privateHeaders});
  } catch { return unavailable(); }
}
