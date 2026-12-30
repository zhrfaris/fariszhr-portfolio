import { availability } from "@/lib/archive/release/intake";
import { headers } from "next/headers";
import ComingSoon from "@/components/common/coming-soon";
import PhotoJournal from "@/components/archive/photo-journal";
import { collaboration } from "@/lib/archive/contact";
import { media } from "@/lib/archive/release/gate";
import { profile } from "@/content/profile";
import { pageMetadata } from "@/content/seo";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  return pageMetadata("/archive",await media(await headers()) ? "The Archive" : "Work in progress | Muhammad Faris Azhar",false);
}
export default async function Archive() {
  const release = await media(await headers());
  if (!release) return <ComingSoon/>;
  return <>
    <style>{`@font-face{font-family:"Archive Inter";font-weight:100 900;font-display:swap;src:url("${release.font}") format("woff2")}`}</style>
    <PhotoJournal journal={{...release.journal,delivery:availability(process.env).send ? "public" : undefined,
      contactHref:collaboration(profile.email)}}/>
  </>;
}
