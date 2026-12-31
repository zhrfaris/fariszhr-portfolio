import "server-only";
import { notFound } from "next/navigation";
import { profile } from "@/content/profile";
import { articleSchema } from "@/lib/cases/manifest";
import CaseStudyTemplate from "../case-study/template";
import { PasscodeForm } from "./locked-gateway";
import "./reading-gate.css";

// Only these independently published excerpts are available before access.
// No full manifest, restricted links or chapter labels reach this path.
export default async function LockedStudy({ directory }: { directory: string }) {
  const excerpt = directory === "mpmd" ? (await import("@/content/intros/mpmd.json")).default
    : directory === "saved-address" ? (await import("@/content/intros/saved-address.json")).default
    : notFound();
  const intro = articleSchema.parse(excerpt);
  if (intro.directory !== directory || intro.chapters.length !== 1 || intro.player) notFound();
  return (
    <CaseStudyTemplate study={intro} mediaRoot={"/case-intro/" + directory}
      gate={<PasscodeForm slug={intro.slug} email={profile.email} />} />
  );
}
