import "server-only";
import { randomBytes } from "node:crypto";
import { digest } from "../../../lib/archive/postcards/privacy";
import { privateHeaders, unavailable } from "../guard";
import { authorize } from "./authorize";
import { dispatch, envelope, type Result } from "./dispatch";
import { ledger, limits } from "./ledger";

// Deliberately no public CTA. A lost response is never an invitation to retry.
export async function operate(req:Request) {
  try {
    const {ip,p,until}=authorize(req);
    if(req.body && !(await req.body.getReader().read()).done) return unavailable();
    const token=randomBytes(32).toString("base64url");
    const hash=digest(token);
    const body=envelope(p.host,p.end,token);
    if(!await ledger(p,"reserve",hash,limits("submit",ip))) return unavailable();
    // postgres.js resolves begin() only after COMMIT. If COMMIT acknowledgement
    // was lost, control cannot reach this point. No retry path for spent rows.
    const again=authorize(req);
    if(again.p.scope!==p.scope || again.ip!==ip || again.until!==until ||
       p.end-Date.now()<=11000 || req.signal.aborted) return unavailable();
    let outcome:Result="unknown";
    try { outcome=await dispatch(body,Math.min(until,p.end)-1000); } catch { /* spent */ }
    if(!await ledger(p,outcome,hash)) return unavailable();
    return Response.json({outcome},{headers:privateHeaders});
  } catch { return unavailable(); }
}
