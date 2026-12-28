import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CaseStudyTemplate from "@/components/case-study/template";
import { studyAt, studyPath, publicMediaPath } from "@/content/portfolio";
import { readArticle } from "@/lib/cases/article";

export function caseMetadata(path: string): Metadata {
  const entry = studyAt(path);
  if (!entry) return { robots: { index: false, follow: false } };
  const url = studyPath(entry);
  const title = entry.title;
  const description = entry.teaser ?? entry.brand;
  return {
    title, description,
    alternates: { canonical: url },
    ...(entry.access.kind === "restricted" && { robots: { index: false, follow: false } }),
    openGraph: { title, description, url, images: [entry.cover.src] },
    twitter: { title, description, images: [entry.cover.src] },
  };
}

export async function CasePage({ path }: { path: string }) {
  const entry = studyAt(path);
  if (!entry) notFound();
  if (entry.access.kind === "public") {
    const study = await readArticle(entry);
    return <CaseStudyTemplate study={study} mediaRoot={publicMediaPath(entry.directory)} />;
  }
  // Only restricted requests need cookies, access UI and private storage.
  const { default: RestrictedStudy } = await import("./restricted");
  return <RestrictedStudy entry={entry} />;
}
