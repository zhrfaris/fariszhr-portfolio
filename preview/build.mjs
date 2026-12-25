// Build a separate static site. Never run the portfolio build or copy its route tree.
import { execFileSync } from "node:child_process";
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  renameSync, rmSync, writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const stage = mkdtempSync(resolve(".index-build-"));
const site = join(stage, "out");
const output = resolve("out/index-preview-site");

function include(source, target = source) {
  const file = join(stage, target);
  mkdirSync(dirname(file), { recursive: true });
  copyFileSync(source, file);
}

try {
  include("preview/app/layout.tsx", "app/layout.tsx");
  include("app/(public)/index-preview/page.tsx");
  include("app/(public)/layout.tsx");
  for (const route of ["", "photography", "coming-soon"]) {
    include("preview/app/destination.tsx", join("app/(public)", route, "page.tsx"));
  }
  include("components/utils/providers/lenis-provider.tsx");
  include("app/fonts/GeistVF.woff");
  for (const file of ["assets.ts", "index-page.tsx", "index.module.css"]) {
    include("components/index/" + file);
  }
  for (const name of [
    "camera", "film", "keypad", "pcb", "rotary", "waveform",
    "assembled-sheet", "exploded-sheet", "visit-arrow",
  ]) {
    include("public/index-assets/" + name + ".webp");
  }
  include("tsconfig.json");
  writeFileSync(join(stage, "next.config.mjs"), 'export default { output: "export" };');
  writeFileSync(join(stage, "postcss.config.mjs"), "export default { plugins: {} };");

  // Do not inherit hosting credentials, public env overrides, or the parent app's .env files.
  execFileSync(process.execPath, [next, "build"], {
    cwd: stage,
    stdio: "inherit",
    env: { PATH: process.env.PATH, HOME: stage, NEXT_TELEMETRY_DISABLED: "1" },
  });
  // Directory indexes work on plain static servers. Keep Next's .txt navigation
  // payloads at their original paths so the approved slashless links still work.
  for (const name of ["index-preview", "photography", "coming-soon"]) {
    mkdirSync(join(site, name));
    renameSync(join(site, name + ".html"), join(site, name, "index.html"));
  }

  // Fail the build on unexpected routes or references to portfolio services.
  const allowed = new Set([
    "_next", "index-assets", "index.html", "index.txt", "404.html",
    "index-preview", "index-preview.txt", "photography", "photography.txt",
    "coming-soon", "coming-soon.txt",
  ]);
  for (const entry of readdirSync(site)) {
    if (!allowed.has(entry)) throw new Error("Unexpected preview output: " + entry);
  }
  const forbidden = /mongodb(?:\+srv)?:\/\/|DATABASE_URL|AUTH_SECRET|ENCRYPTION_KEY|cloudinary\.com|farisazhar\.com|fariszhr\.studio|\/api\/auth|\/dashboard|\/portfolios\//i;
  for (const file of readdirSync(site, { recursive: true })) {
    if (/\.(html|txt|js|css)$/.test(file) && forbidden.test(readFileSync(join(site, file), "utf8"))) {
      throw new Error("Unexpected service reference in " + file);
    }
  }

  mkdirSync(dirname(output), { recursive: true });
  rmSync(output, { recursive: true, force: true });
  renameSync(site, output);
} finally {
  rmSync(stage, { recursive: true, force: true });
}
