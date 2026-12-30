import { exactTarget } from "./target";
import { NextRequest, NextResponse } from "next/server";
import { privateHeaders } from "./guard";
export function review(request:NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/notes")) return new NextResponse(null,{status:404,headers:privateHeaders});
  if (!path.startsWith("/archive") && !path.startsWith("/review-media")) return;
  if (!exactTarget(request.headers) || !["HEAD","GET"].includes(request.method) ||
      !(path==="/archive" || path.startsWith("/archive-preview/download/") || path.startsWith("/review-media/")))
    return new NextResponse(null,{status:404,headers:privateHeaders});
  if (!request.headers.has("authorization"))
    return new NextResponse(null,{status:401,headers:{...privateHeaders,"WWW-Authenticate":'Basic realm="Archive review"'}});
  const supplied = request.headers.get("authorization")!;
  const expected = "Basic " + btoa("archive:"+process.env.ARCHIVE_REVIEW_PASSWORD);
  let mismatch = supplied.length ^ expected.length;
  for (let i=0; i<expected.length; i++) mismatch |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  if (mismatch) return new NextResponse(null,{status:404,headers:privateHeaders});
  const response = NextResponse.next();
  for (const [k,v] of Object.entries(privateHeaders)) response.headers.set(k,v);
  response.headers.set("Content-Security-Policy","default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'");
  return response;
}
