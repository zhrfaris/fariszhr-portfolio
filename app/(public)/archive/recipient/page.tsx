import { availability } from "@/lib/archive/release/intake";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import PublicLetter from "@/components/archive/public-letter";
import { media } from "@/lib/archive/release/gate";

export const dynamic = "force-dynamic";
export const metadata = { title:"A postcard for you",robots:{index:false,follow:false},referrer:"no-referrer" };
export default async function Page() {
  const release = await media(await headers());
  if (!release || !availability(process.env).read) notFound();
  return <>
    <style>{`@font-face{font-family:"Archive Inter";font-weight:100 900;font-display:swap;src:url("${release.font}") format("woff2")}`}</style>
    <PublicLetter artwork={release.journal.artwork}
      credit={release.journal.footer[0]}/>
  </>;
}
