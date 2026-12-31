// For personal local review only. Never write credentials into the checkout.
import { randomBytes } from "node:crypto";
import { mkdir, realpath, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, sep } from "node:path";
import { hashPassword } from "../lib/cases/password";
import { publishedStudies } from "../content/portfolio";

async function main() {
  const path = process.argv[2];
  if (!path || !isAbsolute(path)) throw Error("Choose a new absolute output directory.");
  const parent = await realpath(dirname(path));
  const checkout = await realpath(process.cwd());
  if (parent === checkout || parent.startsWith(checkout + sep))
    throw Error("Output must be outside the project.");
  await mkdir(path, { mode: 0o700 });
  const settings = ["CASE_SESSION_SECRET=" + randomBytes(48).toString("hex")];
  const review: string[] = [];
  const values = new Map<string, string>();
  for (const study of publishedStudies) {
    if (study.access.kind !== "restricted") continue;
    const name = study.access.passwordEnv;
    const value = values.get(name) ?? randomBytes(18).toString("base64url");
    if (!values.has(name)) {
      settings.push(name + "=" + (name === "STUDIO_CASE_PASSWORD" ? value : await hashPassword(value)));
      values.set(name, value);
    }
    review.push(study.directory + "\t" + value);
  }
  await writeFile(join(path, "local.env"), settings.join("\n") + "\n", { flag: "wx", mode: 0o600 });
  await writeFile(join(path, "review.txt"), review.join("\n") + "\n", { flag: "wx", mode: 0o600 });
}
main().catch(() => {
  console.error("No credentials displayed. Use a new directory outside the checkout.");
  process.exitCode = 1;
});
