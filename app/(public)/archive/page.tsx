import { availability } from "@/lib/archive/release/intake";
import { headers } from "next/headers";
import ComingSoon from "@/components/common/coming-soon";
import PhotoJournal from "@/components/archive/photo-journal";
import { collaboration } from "@/lib/archive/contact";
import { media } from "@/lib/archive/release/gate";
import { live, origin } from "@/lib/archive/release/policy";
import { profile } from "@/content/profile";
import { pageMetadata } from "@/content/seo";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const request = await headers();
  const journal = await media(request);
  const metadata = pageMetadata("/archive", journal ? "The Archive" : "Work in progress | Muhammad Faris Azhar", false);
  if (!journal || !live(request)) return metadata;

  const alt = "The Archive photography journal and postcard by Faris Azhar";
  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      images: [{ url: `${origin}/social/archive-c-v1-og.png`, type: "image/png", width: 1200, height: 630, alt }],
    },
    twitter: {
      ...metadata.twitter,
      card: "summary_large_image" as const,
      images: [{ url: `${origin}/social/archive-c-v1-x.png`, alt }],
    },
  };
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
