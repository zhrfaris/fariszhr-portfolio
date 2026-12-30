import PreviewRecipient from "@/scripts/archive-preview/recipient";
import { loadJournal } from "../journal";
import "../preview.css";
export const dynamic = "force-dynamic";
export const metadata = { title:"A postcard for you — The Archive.", robots:{index:false,follow:false}, referrer:"no-referrer" };
export default async function Preview() {
  return <PreviewRecipient journal={await loadJournal()} />;
}
