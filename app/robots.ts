import type { MetadataRoute } from "next";
import { isProduction, metaURL } from "@/content/seo";

export default function robots(): MetadataRoute.Robots {
  if (!isProduction) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/case-art/" },
    sitemap: new URL("/sitemap.xml", metaURL).href,
  };
}
