import "server-only";
import { timingSafeEqual } from "node:crypto";
import { exactTarget } from "./target";

export function allowed(h:Pick<Headers,"get"|"has">) {
  if (!exactTarget(h)) return false;
  const expected=Buffer.from("Basic "+Buffer.from("archive:"+process.env.ARCHIVE_REVIEW_PASSWORD).toString("base64"));
  const actual=Buffer.from(h.get("authorization") ?? "");
  return expected.length===actual.length && timingSafeEqual(expected,actual);
}
