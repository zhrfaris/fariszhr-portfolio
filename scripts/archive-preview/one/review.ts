import { route, recipientPath } from "./policy";
import { exactTarget, operatorPreview } from "../target";
import { NextRequest, NextResponse } from "next/server";
import { privateHeaders } from "../guard";
import { hasReviewSession, reviewPins } from "../review-session";

export async function review(request:NextRequest) {
  const path=request.nextUrl.pathname;
  const studio=path==="/" && process.env.ORIGIN_QA_MODE!==undefined;
  if (!studio && !path.startsWith("/api/notes") && !path.startsWith("/archive") && !path.startsWith("/review-media")) return;
  const deny=()=>new NextResponse(null,{status:404,headers:privateHeaders});
  if (!operatorPreview() || request.nextUrl.search) return deny();
  // Never redirect an email fragment. Cross-site navigation or a missing
  // Strict cookie can only display inert instructions, never the card.
  const invitation=path===recipientPath && request.method==="GET" && !request.headers.has("rsc");
  const reopen=()=>new NextResponse("Sign in at /archive-review in this browser, then reopen the original invitation in the same address bar.",{
    status:404,headers:{...privateHeaders,"Content-Type":"text/plain; charset=utf-8","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'"},
  });
  if (!exactTarget(request.headers)) {
    if(invitation && request.headers.get("sec-fetch-site")==="cross-site") {
      const navigation=new Headers(request.headers);
      navigation.delete("sec-fetch-site");
      if(exactTarget(navigation)) return reopen();
    }
    return deny();
  }
  const read=["GET","HEAD"].includes(request.method);
  const post=request.method==="POST" && request.headers.get("origin")==="https://"+process.env.VERCEL_URL;
  if (path==="/archive-review") return (request.method==="GET" || post) ? NextResponse.next() : deny();
  const page=studio || path===recipientPath;
  if (!(read && (page || path===route || path.startsWith("/review-media/"))) &&
      !(post && (path===route || path==="/archive-preview/letter"))) return deny();
  if (!await hasReviewSession(request.headers,reviewPins())) {
    if (invitation) return reopen();
    if (studio && request.method==="GET" && !request.headers.has("rsc"))
      return NextResponse.redirect("https://"+process.env.VERCEL_URL+"/archive-review",{status:303,headers:privateHeaders});
    return deny();
  }
  const response=NextResponse.next();
  for (const [k,v] of Object.entries(privateHeaders)) response.headers.set(k,v);
  if (page && !studio)
    response.headers.set("Content-Security-Policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
  return response;
}
