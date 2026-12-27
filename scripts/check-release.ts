import { releaseIssues } from "../lib/cases/release";
import { deployed } from "../lib/cases/firewall";

if (!process.argv.includes("--if-hosted") || deployed()) {
  const issues = releaseIssues();
  if (issues.length) {
    console.error("Release configuration incomplete", issues.join(", "));
    process.exitCode = 1;
  } else {
    console.log("Release configuration present. Verify live storage and firewall rules separately.");
  }
}
