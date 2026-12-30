import { parseArea } from "@/components/studio/sticky-notes/viewport";
import { diagnosticsEnabled } from "@/lib/sticky-notes/config";
import { ingress } from "@/lib/sticky-notes/ingress";
import { notesRepository } from "@/lib/sticky-notes/connection";
import { identify, senderCookie } from "@/lib/sticky-notes/sender";
import { NoteError, SubmissionLimit } from "@/lib/sticky-notes/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: {
    "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow",
  } });
}

// Establish a pseudonym only when a visitor submits. No homepage query,
// no tracking cookie for readers, and no dependency on client-supplied IDs.
export function HEAD(request: Request) {
  const ctx = ingress(request);
  if (!ctx) return new Response(null, { status: 404 });
  if (!ctx.peer) return reply(null, 403);
  if (request.headers.get("x-notes-session") !== "1" ||
      (request.headers.has("origin") && request.headers.get("origin") !== ctx.origin)) {
    return new Response(null, { status: 403 });
  }
  try {
    return new Response(null, { status: 204, headers: {
      "Set-Cookie": senderCookie(request), "Cache-Control": "no-store",
    } });
  } catch {
    return new Response(null, { status: 503 });
  }
}

export async function GET(request: Request) {
  const ctx = ingress(request);
  if (!ctx) return reply(null, 404);
  if (diagnosticsEnabled()) {
    const query = new URL(request.url).search;
    if (!query) return reply(null, 400);
    if (process.env.STUDIO_NOTES_READ_PROOF !== "runtime" || !ctx.peer ||
        query !== "?layout=desktop&left=0&top=0&right=1440&bottom=900") return reply(null, 404);
    try {
      await notesRepository(ctx.target).proveWindow();
      return reply({ read: true });
    } catch {
      return reply(null, 503);
    }
  }
  const area = parseArea(new URL(request.url).searchParams);
  if (!area) return reply(null, 400);
  try {
    return reply(await notesRepository(ctx.target).visible(area));
  } catch {
    return reply(null, 503);
  }
}

export async function POST(request: Request) {
  if (diagnosticsEnabled()) return reply(null, 404);
  const ctx = ingress(request);
  if (!ctx) return reply(null, 404);
  if (!ctx.peer || request.headers.get("origin") !== ctx.origin) return reply(null, 403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return reply(null, 415);
  if (Number(request.headers.get("content-length")) > 16384) return reply(null, 413);
  const key = request.headers.get("idempotency-key");
  const reader = request.body?.getReader();
  if (!key || !reader) return reply(null, 400);
  let body = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let input: unknown;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.length;
      if (bytes > 16384) {
        await reader.cancel();
        return reply(null, 413);
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    input = JSON.parse(body + decoder.decode());
  } catch {
    return reply(null, 400);
  }
  try {
    const result = await notesRepository(ctx.target).attach(key, input, identify(request, ctx.peer));
    return reply(result.note, result.created ? 201 : 200);
  } catch (error) {
    if (error instanceof SubmissionLimit) {
      const response = reply({ reason: error.duplicate ? "duplicate" : "limit" }, 429);
      response.headers.set("Retry-After", String(error.retryAfter));
      return response;
    }
    if (error instanceof NoteError) return reply(null, error.code === "invalid" ? 400 : 409);
    return reply(null, 503);
  }
}
