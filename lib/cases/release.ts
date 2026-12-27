import type { StudyEntry } from "../../content/portfolio";
import { restrictedStudies } from "../../content/portfolio";
import { credentials } from "./password";
import { firewallHost } from "./firewall";
import { digest } from "./manifest";
import { r2Storage } from "./storage";

// Only report variable names. Do not contact any service during a build.
export function releaseIssues(entries: readonly StudyEntry[] = restrictedStudies) {
  const protectedEntries = entries.filter((e) => e.status === "published" && e.access.kind === "restricted");
  if (!protectedEntries.length) return [];
  const env = process.env;
  const issues: string[] = [];
  if (env.VERCEL !== "1") issues.push("VERCEL");
  if (!["preview", "production"].includes(env.VERCEL_ENV ?? "")) issues.push("VERCEL_ENV");
  if (!firewallHost()) issues.push("VERCEL_URL");
  if (env.CASE_STORAGE !== "r2") issues.push("CASE_STORAGE");
  if (env.CASE_STUDY_ROOT) issues.push("Remove CASE_STUDY_ROOT");
  for (const name of ["R2_ACCOUNT_ID", "R2_BUCKET", "R2_RELEASE", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]) {
    if (!env[name]?.trim()) issues.push(name);
  }
  try { r2Storage(); } catch { issues.push("Invalid R2 configuration"); }
  for (const name of ["CASE_SESSION_SECRET", "RATE_LIMIT_SECRET"]) {
    if (Buffer.byteLength(env[name] ?? "") < 32) issues.push(name);
  }
  if (env.CASE_SESSION_SECRET && env.RATE_LIMIT_SECRET === env.CASE_SESSION_SECRET)
    issues.push("Separate the rate and session secrets");
  const seen = new Set<string>();
  for (const entry of protectedEntries) {
    const name = entry.directory.toUpperCase().replaceAll("-", "_") + "_MANIFEST_SHA256";
    if (!digest.safeParse(env[name]).success) issues.push(name);
    if (entry.access.kind !== "restricted") continue;
    const value = credentials(entry);
    if (!value || seen.has(value.hash)) issues.push(entry.access.passwordEnv);
    else seen.add(value.hash);
  }
  return issues;
}
