import "server-only";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import type { StudyEntry } from "@/content/portfolio";
import { articleSchema } from "@/lib/cases/manifest";
import CaseStudyTemplate from "./template";

export default async function RestrictedStudy({ entry }: { entry: StudyEntry }) {
  await connection();
  const excerpt = entry.directory === "mpmd" ? (await import("@/content/intros/mpmd.json")).default
    : entry.directory === "saved-address" ? (await import("@/content/intros/saved-address.json")).default
    : notFound();
  const intro = articleSchema.parse(excerpt);
  if (entry.access.kind !== "restricted" || intro.directory !== entry.directory ||
      intro.slug !== entry.slug || intro.chapters.length !== 1 || intro.player) notFound();
  return <CaseStudyTemplate study={intro} mediaRoot={"/case-intro/" + entry.directory} />;
}
