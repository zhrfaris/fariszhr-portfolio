import "server-only";
import { createHash } from "node:crypto";
import { allowed } from "../control";
import { privateHeaders, unavailable } from "../guard";
import { reviewPins, session } from "../review-session";
import { pins } from "./pins";
import { route } from "./policy";

// An isolated document, without the portfolio runtime, analytics, form navigation
// or browser persistence. Only a deliberate trusted click can start a request.
const script=String.raw`
"use strict";
const input=document.querySelector("input");
const button=document.querySelector("button");
const statusLine=document.querySelector("output");
const end=Number(document.getElementById("end").textContent);
let locked=false;
function clear() {
  locked=true;
  button.disabled=true;
  input.value="";
  input.disabled=true;
}
function update() {
  if(locked) return;
  const match=/^(\d{10})\.[\w-]{86}$/.exec(input.value);
  const until=match && Number(match[1]);
  const now=Date.now()/1000;
  button.disabled=!until || until>now+90 || until<=now+11 || until>end;
  statusLine.textContent=input.value && button.disabled ? "Check the proof and its expiry." : "";
}
input.value="";
input.addEventListener("input",update);
window.addEventListener("pagehide",clear);
setTimeout(clear,Math.max(0,end*1000-Date.now()));
button.addEventListener("click",async event=>{
  if(!event.isTrusted || locked) return;
  update();
  if(button.disabled) return;
  let proof=input.value;
  clear();
  statusLine.textContent="Submitting once…";
  let result="Unconfirmed. Do not retry. Check the ledger.";
  try {
    const task=fetch(location.pathname,{
      method:"POST",mode:"cors",cache:"no-store",credentials:"same-origin",
      redirect:"error",referrerPolicy:"no-referrer",headers:{"x-archive-proof":proof},
      signal:AbortSignal.timeout(35000)
    });
    proof="";
    const response=await task;
    if(response.status===200) {
      const data=await response.json();
      if(data.outcome==="accepted") result="Accepted by provider. Check the inbox.";
      if(data.outcome==="rejected") result="Rejected. Do not retry.";
    }
  } catch { /* Never log or echo request or response data. */ }
  finally { proof=""; statusLine.textContent=result; }
});
`;
const policy="default-src 'none'; script-src 'sha256-"+createHash("sha256").update(script).digest("base64")+
  "'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const headers={...privateHeaders,"Content-Security-Policy":policy,"Content-Type":"text/html; charset=utf-8"};

export function panel(req:Request) {
  try {
    const h=req.headers;
    const url=new URL(req.url);
    if(!["GET","HEAD"].includes(req.method) || url.pathname!==route || url.search || url.hash ||
       h.has("x-archive-proof") || h.has("rsc") || !allowed(h)) return unavailable();
    const p=pins();
    const auth=session(h,reviewPins());
    if(!auth) return unavailable();
    // All interpolated values are strictly validated ASCII pins or nonce.
    const html=`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Archive operator</title><main><h1>Archive operator</h1>
<dl>
<dt>Challenge</dt><dd id="challenge">${auth.nonce}</dd>
<dt>Session end</dt><dd id="end">${auth.end}</dd>
<dt>Host</dt><dd>${p.host}</dd>
<dt>SHA</dt><dd>${p.sha}</dd>
<dt>Scope</dt><dd>${p.scope}</dd>
</dl>
<label>Signed proof <input type="text" autocomplete="off" autocapitalize="none" spellcheck="false"
  maxlength="97" translate="no" aria-describedby="help"></label>
<p id="help">Use the short-lived proof from the offline signer. Never enter a private key.</p>
<button type="button" disabled>Send test</button>
<output aria-live="polite"></output></main><script>${script}</script></html>`;
    return new Response(req.method==="HEAD"?null:html,{headers});
  } catch { return unavailable(); }
}
