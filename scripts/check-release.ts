import { restrictedStudies } from "../content/portfolio";
import { checkPublicMedia } from "./public-media";

async function main() {
  await checkPublicMedia();
  if (!restrictedStudies.length) return;
  const { deployed } = await import("../lib/cases/firewall");
  if (process.argv.includes("--if-hosted") && !deployed()) return;
  const { releaseIssues } = await import("../lib/cases/release");
  const issues = releaseIssues();
  if (issues.length) throw Error("Release configuration incomplete " + issues.join(", "));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
