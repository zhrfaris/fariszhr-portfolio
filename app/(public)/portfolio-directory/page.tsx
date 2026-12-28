import { pageMetadata } from "@/content/seo";
import IndexPage from "@/components/index/index-page";

export const metadata = pageMetadata("/index", "The Index — Faris Azhar");

export default function Index() {
  return <IndexPage />;
}
