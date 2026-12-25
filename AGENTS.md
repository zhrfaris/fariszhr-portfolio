# Portfolio engineering

- The Index v1 is approved and frozen. Follow [the baseline and validation notes](docs/index-preview.md). Obtain design approval before changing visuals, assets, breakpoints or interaction behavior.
- Keep `app/(public)/index-preview` outside the homepage layout until migration is approved. Preserve existing URLs, CMS, authentication, case study gates and Prisma schema.
- Keep Index server components and scoped CSS in `components/index`. Reuse local Geist and the original WebPs in `public/index-assets`. Avoid new styling and animation dependencies.
- Inspect scripts before running them. Keep `npm run build` free of database writes. Static generation reads MongoDB. Follow the [Preview checklist](docs/vercel-preview.md). Use a verified disposable loopback MongoDB replica set for local work. Never use production data for preview or QA. Do not push schemas, publish branches, merge or deploy without explicit approval.
- After Prisma generation, run `npm run lint` and `npx tsc --noEmit`. Check the widths and input modes in the baseline, including keyboard and reduced motion.
