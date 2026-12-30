import { visualMedia } from "@/scripts/archive-preview/media";
export const dynamic = "force-dynamic";
export async function GET(req:Request,{params}:{params:Promise<{file:string}>}) {
  return visualMedia(req,(await params).file,false);
}
