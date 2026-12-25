import type { Metadata } from "next";
import IndexPage from "@/components/index/index-page";

export const metadata: Metadata = {
  title: "The Index — preview",
  robots: { index: false, follow: false },
};

export default function IndexPreview() {
  return <IndexPage />;
}
