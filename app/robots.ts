import type { MetadataRoute } from "next";
import { metaURL } from "@/content/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/case-art/" },
    sitemap: new URL("/sitemap.xml", metaURL).href,
  };
}
