import type { MetadataRoute } from "next";
import { publishedStudies, studyPath } from "@/content/portfolio";
import { metaURL } from "@/content/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    "/", "/studio", "/professional-experience", "/photography",
    ...publishedStudies.filter((item) => item.access.kind === "public").map(studyPath),
  ].map((path) => ({ url: new URL(path, metaURL).href }));
}
