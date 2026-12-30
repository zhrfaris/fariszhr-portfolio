import { targetFailure } from "./target";

// Called only after a form GET was denied. Never log any supplied values.
export function reportDenial(layer:"edge"|"node", h:Headers, query:boolean) {
  const host=process.env.VERCEL_URL;
  const target=targetFailure(process.env);
  const site=h.get("sec-fetch-site");
  const reasons=[
    process.env.ORIGIN_QA_MODE!=="synthetic" && "mode",
    target,
    (!host || h.get("host")!==host) && "host",
    h.get("x-forwarded-proto")!=="https" && "proto",
    h.has("forwarded") && "forwarded",
    h.has("x-forwarded-host") && h.get("x-forwarded-host")!==host && "forwarded-host",
    h.has("origin") && h.get("origin")!=="https://"+host && "origin",
    site==="cross-site" ? "cross-site" : site!==null && site!=="none" && site!=="same-origin" && "site",
    query && "query",
  ].filter(Boolean);
  console.warn("qa.form."+layer+"."+(reasons.join("+") || "pin"));
}
