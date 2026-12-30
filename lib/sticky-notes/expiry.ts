import "server-only";
import { diagnosticsEnabled, target } from "./config";
import { openExpiry } from "./direct";
import { verify } from "./session";
import type { Transactions } from "./native";

// The function-only trigger in vercel.json enforces privacy. CloudEvent fields
// identify the job but are not authentication. Never expose a path target.
function scheduled(request: Request) {
  const h = request.headers;
  return request.method === "POST" && !new URL(request.url).search &&
    h.get("ce-specversion") === "1.0" && h.get("ce-type") === "com.vercel.schedule.v1beta" &&
    h.get("ce-source") === "/schedule/default/studio-expire" &&
    h.get("ce-vssnamespace") === "default" && h.get("ce-vssschedulename") === "studio-expire" &&
    h.get("ce-vssschedulesource") === "static" && !!h.get("ce-id") && !!h.get("ce-vssscheduleid");
}

function response(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store" } });
}

type Lease = Transactions & { end(): void };

export async function handleExpiry(request: Request, acquire: () => Lease = openExpiry) {
  if (!scheduled(request)) return response(404);
  if (diagnosticsEnabled() || process.env.STUDIO_EXPIRY_ENABLED !== "1" || process.env.STUDIO_NOTES_ENABLED !== "1")
    return response(204);
  const selected = target();
  if (selected?.kind !== "production") return response(503);
  try {
    const db = acquire();
    try {
      await db.begin("isolation level read committed", async tx => {
        await tx`SET LOCAL transaction_timeout = 12000`;
        await verify(tx, selected, "studio_notes_expiry");
        // Same transaction-scoped exclusion as the private emergency CLI.
        const [lock] = await tx`SELECT pg_try_advisory_xact_lock(176669, 1) AS acquired`;
        if (lock?.acquired !== true) throw Error("Expiry busy");
        await tx`SELECT sticky_notes.expire_submissions()`;
      });
    } finally {
      db.end();
    }
    return response(200);
  } catch {
    return response(503);
  }
}
