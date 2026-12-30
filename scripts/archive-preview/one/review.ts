import { exactTarget, operatorPreview } from "../target";
import { NextRequest, NextResponse } from "next/server";
import { privateHeaders } from "../guard";
import { hasReviewSession, reviewPins } from "../review-session";

export async function review(request:NextRequest) {
  const path=request.nextUrl.pathname;
  const studio=path==="/" && process.env.ORIGIN_QA_MODE!==undefined;
  if (!studio && !path.startsWith("/api/notes") && !path.startsWith("/archive") && !path.startsWith("/review-media")) return;
  const deny=()=>new NextResponse(null,{status:404,headers:privateHeaders});
  if (!operatorPreview() || request.nextUrl.search || !exactTarget(request.headers)) return deny();
  const read=["GET","HEAD"].includes(request.method);
  const post=request.method==="POST" && request.headers.get("origin")==="https://"+process.env.VERCEL_URL;
  if (path==="/archive-review") return (request.method==="GET" || post) ? NextResponse.next() : deny();
  const page=studio || path==="/archive-preview/recipient";
  if (!(read && (page || path.startsWith("/review-media/"))) &&
      !(post && (path==="/archive-preview/operator" || path==="/archive-preview/letter"))) return deny();
  if (!await hasReviewSession(request.headers,reviewPins())) {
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
