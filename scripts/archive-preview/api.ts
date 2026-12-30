import { timingSafeEqual } from "node:crypto";
import { photoNumber } from "../../lib/archive/photography";
import { Conflict, InvalidPostcard, Limited, parseDraft } from "../../lib/archive/postcards/domain";
import { service as get, loopback } from "./hosted";
import { permittedRequest, client } from "./access";
import { hosted, localPreview, privateHeaders, unavailable } from "./guard";

const reply = (status: number) => new Response(null, { status, headers: privateHeaders });

async function decode(req: Request) {
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 2 || length > 4096 ||
      req.headers.get("content-type") !== "application/json" || req.headers.has("content-encoding")) {
    throw new InvalidPostcard();
  }
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength !== length) throw new InvalidPostcard();
  try {
    const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
  } catch { /* Report only a generic validation error. */ }
  throw new InvalidPostcard();
}

function previewPost(operation: "view" | "submit", handler: (svc: ReturnType<typeof get>, body: object, req: Request) => Promise<Response>) {
  return async (req: Request) => {
    const origin = hosted() ? process.env.ARCHIVE_PREVIEW_ORIGIN : "http://" + req.headers.get("host");
    if (!permittedRequest(req) || req.method !== "POST" || new URL(req.url).search ||
        req.headers.get("origin") !== origin) return unavailable();
    try {
      const service = get();
      await service.ingress(operation, client(req));
      return await handler(service, await decode(req), req);
    } catch (error) {
      if (error instanceof InvalidPostcard) return reply(400);
      if (error instanceof Conflict) return reply(409);
      if (error instanceof Limited) return new Response(null, { status: 429, headers: {
        ...privateHeaders, "Retry-After": "60",
      } });
      return reply(503);
    }
  };
}

export const sendPreview = previewPost("submit", async (service, body, req) => {
  const draft = parseDraft(body);
  if (!draft.email.endsWith(".invalid")) return reply(400);
  const receipt = await service.submit(draft, req.headers.get("idempotency-key") ?? "", client(req));
  if (!await service.confirm(receipt)) return reply(503);

  if (hosted()) return Response.json({ sent:true },{ headers:privateHeaders });

  // Temporary preview inbox for this browser only, separate from the recipient capability.
  const payload = receipt.id + "." + (Date.now() + 900_000);
  const proof = service.vault.tag("mock-inbox", payload).toString("base64url");
  return Response.json({ sent: true }, { headers: {
    ...privateHeaders,
    "Set-Cookie": "archiveMock=" + payload + "." + proof +
      "; Path=/archive-preview/mail; HttpOnly; SameSite=Strict; Max-Age=900",
  } });
});

export const viewPreview = previewPost("view", async (service, input) => {
  if (Object.keys(input).length !== 1) return unavailable();
  let token: string;
  if (!hosted() && "sample" in input && typeof input.sample === "string" && photoNumber(input.sample)) {
    // A fixed fictional fixture is separate from every submitted draft.
    const number = input.sample;
    const day = new Date().toISOString().slice(0,10);
    const hex = service.vault.tag("fixture", day + "/" + number).toString("hex");
    const key = [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join("-");
    const row = await service.submit({
      name: "Ren", email: "preview-" + number + "@example.invalid", number,
      message: "I saw this and thought of you. Let’s go for a walk together soon.",
    }, key, "fixture/" + number);
    if (!await service.confirm(row)) return reply(503);
    token = service.vault.capability(row.id);
  } else if ("token" in input && typeof input.token === "string") {
    token = input.token;
  } else return unavailable();
  const card = await service.read(token);
  if (!card) return unavailable();
  // The approved sample has a fictional addressee. A user-sent card never
  // identifies the recipient or derives a name from their address.
  return Response.json("sample" in input ? { ...card, to: "Ayu" } : card, { headers: privateHeaders });
});

export async function inbox(req: Request) {
  if (!localPreview(req) || new URL(req.url).search) return unavailable();
  const cookie = req.headers.get("cookie")?.match(/(?:^|;\s*)archiveMock=([0-9a-f-]{36})\.(\d{13})\.([\w-]{43})(?:;|$)/);
  if (!cookie || Number(cookie[2]) <= Date.now()) return unavailable();
  const [, id, expires, signature] = cookie;
  try {
    const service = loopback();
    const expected = service.vault.tag("mock-inbox", id + "." + expires).toString("base64url");
    if (!timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) return unavailable();
    const html = await service.preview(id, "http://" + req.headers.get("host"));
    return html ? new Response(html, { headers: {
      ...privateHeaders, "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    } }) : unavailable();
  } catch { return reply(503); }
}
