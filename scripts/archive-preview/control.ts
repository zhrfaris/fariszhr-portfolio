import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { reviewPins, session } from "./review-session";

// Repeat verification at the Node boundary, independently of middleware.
export function allowed(h:Pick<Headers,"get"|"has">) {
  const proof=session(h,reviewPins());
  if (!proof) return false;
  const expected=createHmac("sha256",process.env.ARCHIVE_REVIEW_PASSWORD!).update(proof.input).digest();
  return timingSafeEqual(expected,Buffer.from(proof.tag,"hex"));
}
