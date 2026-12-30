import { fingerprint } from "@/lib/archive/release/wake";
import { media, closed } from "@/lib/archive/release/gate";
import { live, origin } from "@/lib/archive/release/policy";
import { availability } from "@/lib/archive/release/intake";
import { backend } from "@/lib/archive/release/backend";
import { post } from "@/lib/archive/release/handlers";

export const maxDuration = 30;

export async function POST(req:Request,{params}:{params:Promise<{action:string}>}) {
  if (!live(req.headers)) return closed();
  return post(req,(await params).action,{origin,...availability(process.env)},backend,()=>media(req.headers));
}

// Mirror Next's default denial, including HEAD and the original POST-only Allow list.
export function GET(req: Request) {
  if (req.method === "GET" && req.headers.get("x-archive-fingerprint") === "spki-v1" &&
      req.headers.get("host") === "www.farisazhar.com") {
    const url = new URL(req.url);
    if (url.pathname === "/api/archive/send" && !url.search) fingerprint("web",process.env);
  }
  return new Response(null,{status:405});
}

export function OPTIONS() {
  return new Response(null,{status:204,headers:{Allow:"OPTIONS, POST"}});
}
