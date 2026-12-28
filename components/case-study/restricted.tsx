import { connection } from "next/server";
import { notFound } from "next/navigation";
import type { StudyEntry } from "@/content/portfolio";
import { getPackage } from "@/content/case-studies";
import { canRead } from "@/lib/cases/access";
import LockedStudy from "@/components/portfolio-detail/locked-gateway";
import CaseStudyTemplate from "./template";

export default async function RestrictedStudy({ entry }: { entry: StudyEntry }) {
  await connection();
  if (!(await canRead(entry))) return <LockedStudy entry={entry} />;
  const data = await getPackage(entry);
  if (!data) notFound();
  return <CaseStudyTemplate study={data.study} mediaRoot={"/case-art/" + entry.slug} />;
}
