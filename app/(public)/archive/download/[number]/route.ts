import { media, closed } from "@/lib/archive/release/gate";
export async function GET(req:Request,{params}:{params:Promise<{number:string}>}) {
  const {number} = await params;
  const url = new URL(req.url);
  if (url.search || url.pathname !== "/archive/download/"+number) return closed();
  const release = await media(req.headers);
  return release ? release.download(number) : closed();
}
