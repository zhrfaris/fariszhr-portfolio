import type { Metadata } from "next";
import { pageMetadata } from "@/content/seo";
import IndexPage from "@/components/index/index-page";

const index = pageMetadata("/index", "The Index — Faris Azhar");
const image = {
  url: "https://www.farisazhar.com/social/index-c-49900439.jpg",
  alt: "The Index by Faris Azhar — a computer, camera and electronic instrument representing design, photography and experiments.",
};

export const metadata: Metadata = {
  ...index,
  openGraph: {
    ...index.openGraph,
    images: [{ ...image, type: "image/jpeg", width: 1200, height: 630 }],
  },
  twitter: {
    ...index.twitter,
    card: "summary_large_image",
    images: [image],
  },
};

export default function Index() {
  return <IndexPage />;
}
