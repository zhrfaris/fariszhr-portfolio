import { download } from "@/scripts/archive-preview/download";
export const dynamic = "force-dynamic";
export async function GET(request: Request, {params}: {params: Promise<{id: string}>}) {
  return download(request, (await params).id);
}
