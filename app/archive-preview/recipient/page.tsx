import PreviewRecipient from "@/scripts/archive-preview/recipient";
import { loadJournal } from "@/app/(public)/archive/journal";
import "@/app/(public)/archive/preview.css";
export const dynamic = "force-dynamic";
export const metadata = { title:"A postcard for you — The Archive.", robots:{index:false,follow:false}, referrer:"no-referrer" };
export default async function Preview() {
  return <PreviewRecipient mockInbox journal={await loadJournal()} />;
}
