import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CaseStudyTemplate from "@/components/case-study/template";
import LockedStudy from "@/components/portfolio-detail/locked-study";
import { studyAt, studyPath } from "@/content/portfolio";
import { getPackage } from "@/content/case-studies";
import { canRead } from "@/lib/cases/access";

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
  if (!(await canRead(entry))) return <LockedStudy entry={entry} />;
  const data = await getPackage(entry);
  if (!data) notFound();
  return <CaseStudyTemplate study={data.study} />;
}
