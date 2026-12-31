import { packagedTarget } from "../lib/cases/packaged-target";
import { restrictedStudies } from "../content/portfolio";
import { checkPublicMedia } from "./public-media";

async function main() {
  if ((process.env.VERCEL === "1" || process.env.VERCEL_ENV) && !packagedTarget())
    throw Error("Unapproved private build target");
  await checkPublicMedia();
  if (!restrictedStudies.length) return;
  const { deployed } = await import("../lib/cases/firewall");
  if (process.argv.includes("--if-hosted") && !deployed()) return;
  const { releaseIssues } = await import("../lib/cases/release");
  const issues = releaseIssues();
  if (issues.length) throw Error("Release configuration incomplete " + issues.join(", "));
  if (process.argv.includes("--materialize") && packagedTarget() === "production") {
    const { materialize } = await import("./materialize");
    await materialize().catch(() => { throw Error("Private release unavailable or invalid"); });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
