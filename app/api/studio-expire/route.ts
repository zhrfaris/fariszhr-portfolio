import { handleExpiry } from "@/lib/sticky-notes/expiry";

export const runtime = "nodejs";
export const maxDuration = 30;

export function POST(request: Request) {
  return handleExpiry(request);
}
