import "server-only";
import projection from "./projection.json";
import { projectionBytes, releaseMedia } from "./media";
import { journalPreview, live } from "./policy";

export const privateHeaders = {
  "Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer",
  "X-Robots-Tag":"noindex, nofollow, noarchive", "X-Content-Type-Options":"nosniff",
  "Cross-Origin-Resource-Policy":"same-origin",
};
export const closed = () => new Response(null,{status:404,headers:privateHeaders});

export async function media(h: Pick<Headers,"get">) {
  const pin = process.env.ARCHIVE_PUBLIC_SHA256;
  const enabled = live(h) && process.env.ARCHIVE_PUBLIC === "enabled";
  if ((!enabled && !journalPreview(h, process.env)) || !pin || !/^[a-f0-9]{64}$/.test(pin)) return;
  try { return releaseMedia(projectionBytes(projection),pin); }
  catch { return; }
}
