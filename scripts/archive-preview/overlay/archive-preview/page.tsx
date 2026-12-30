import PhotoJournal from "@/components/archive/photo-journal";
import { loadJournal } from "./journal";
import "./preview.css";
export const dynamic = "force-dynamic";
export const metadata = { title: "The Archive. — Faris Azhar", robots: {index:false,follow:false} };
export default async function Preview() {
  return <><link rel="preload" href="/review-media/inter.woff2" as="font" type="font/woff2" crossOrigin="anonymous" /><PhotoJournal journal={await loadJournal()}/></>;
}
