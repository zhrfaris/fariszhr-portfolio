import { backend } from "@/lib/archive/release/backend";
import { recover } from "@/lib/archive/release/recovery";

export const runtime = "nodejs";
export const maxDuration = 30;

// The sole schedule/v1beta trigger in vercel.json makes this function private.
// Do not expose it through an HTTP alias or a rewrite. CloudEvents are metadata.
export async function POST(request: Request) {
  const status = await recover(request.headers, process.env, (...quotas) => backend().reserveRecovery(...quotas));
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
}
