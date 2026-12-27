import "server-only";
import { readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { CaseStudy } from "@/components/case-study/types";
import { mpmd } from "./mpmd";

// Only an operator-provisioned, read-only mount may supply editorial packages.
// Neither route parameters nor CMS fields can name a directory or a script.
const directories = new Map([
  ["real-time-supply-and-demand-balancing-for-on-demand-services", "atlas"],
  ["one-address-every-service", "saved-address"],
]);
type Package = { study: CaseStudy; files: Record<string, string> };
const packages = new Map<string, Package>();

function privatePackage(slug: string) {
  const directory = directories.get(slug);
  const root = process.env.CASE_STUDY_ROOT;
  if (!root || !directory) return;
  if (!isAbsolute(root)) throw Error("CASE_STUDY_ROOT must be absolute");
  if (!packages.has(slug)) {
    const path = join(root, directory, "study.json");
    const entry: Package = JSON.parse(readFileSync(path, "utf8"));
    if (entry.study.slug !== slug || entry.study.directory !== directory)
      throw Error("Case study does not match its registered route");
    packages.set(slug, entry);
  }
  return packages.get(slug);
}

export function getCaseStudy(slug: string) {
  return slug === mpmd.slug ? mpmd : privatePackage(slug)?.study;
}

export function caseAsset(slug: string, file: string) {
  if (slug === mpmd.slug && /^[a-z0-9-]+\.(webp|svg)$/.test(file))
    return {
      path: join(process.cwd(), "content/case-studies", mpmd.directory, file),
      digest: null,
    };
  const entry = privatePackage(slug);
  if (!entry || !Object.hasOwn(entry.files, file)) return;
  return {
    path: join(process.env.CASE_STUDY_ROOT!, entry.study.directory, file),
    digest: entry.files[file],
  };
}
