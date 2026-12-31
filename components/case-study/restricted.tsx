import { connection } from "next/server";
import { notFound } from "next/navigation";
import type { StudyEntry } from "@/content/portfolio";
import { getPackage } from "@/content/case-studies";
import { canRead } from "@/lib/cases/access";
import LockedStudy from "@/components/portfolio-detail/locked-study";
import AccessTransition from "@/components/portfolio-detail/locked-gateway";
import CaseStudyTemplate from "./template";

export default async function RestrictedStudy({ entry }: { entry: StudyEntry }) {
  await connection();
  const granted = await canRead(entry);
  const data = granted ? await getPackage(entry) : null;
  if (granted && !data) notFound();
  return (
    <AccessTransition locked={!granted}>
      {data ? <CaseStudyTemplate study={data.study} mediaRoot={"/case-art/" + entry.slug} />
        : <LockedStudy directory={entry.directory} />}
    </AccessTransition>
  );
}
