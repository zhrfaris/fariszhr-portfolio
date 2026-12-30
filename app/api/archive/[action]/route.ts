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
