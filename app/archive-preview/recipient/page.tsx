import PreviewRecipient from "@/scripts/archive-preview/one/recipient";
import { loadJournal } from "@/app/(public)/archive/journal";
import "@/app/(public)/archive/preview.css";
export const dynamic = "force-dynamic";
export const metadata = { title:"A postcard for you — The Archive.", robots:{index:false,follow:false}, referrer:"no-referrer" };
export default async function Preview() {
  const {artwork}=await loadJournal();
  return <PreviewRecipient artwork={artwork} />;
}
