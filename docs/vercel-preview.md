# Vercel Preview checklist

Complete these checks before pushing a branch connected to automatic deployments. No Vercel settings were changed during local validation.

## Build and access

1. Confirm `feature/the-index-v1` targets Preview and the production branch remains unchanged. Review Git deployment triggers before publishing.
2. Use the Next.js preset, repository root, locked dependencies (`npm ci`) and `npm run build`. The script runs `prisma generate && next build`. Inspect any [build overrides](https://vercel.com/docs/builds/configure-a-build), install hooks and CI steps for database pushes, migrations or seeds. Keep schema work separate and explicitly approved.
3. Resolve the existing Next.js 15.0.5 App Router security exposure before hosting. Select a currently patched release, review compatibility and rerun regression checks. See the [Next.js advisory](https://nextjs.org/blog/security-update-2025-12-11).
4. Restrict access with [Deployment Protection](https://vercel.com/docs/deployment-protection). The route's noindex directive does not control access.

## Preview variables

Use [Preview scope](https://vercel.com/docs/environment-variables#preview-environment-variables). Check branch overrides, shared values and integration-provided variables. Keep production credentials out of Preview. Make settings available before building.

| Name | Preview value and purpose |
| --- | --- |
| `DATABASE_URL` | Dedicated hosted MongoDB replica set reachable during build and runtime. Use a preview-only account limited to the preview database. Use existing compatible indexes and synthetic content. Static generation reads posts and sitemap data. Local loopback URLs cannot reach the development Mac from Vercel. |
| `AUTH_SECRET` | Independent, high-entropy secret stable across preview builds and runtime for sessions and signed case-study access. |
| `ENCRYPTION_KEY` | Independent secret of exactly 32 UTF-8 bytes for app encryption. Use only preview data encrypted with this key. |
| `BASE_URL` | Absolute HTTPS origin of the preview alias, without a trailing slash, for sitemap URLs. |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Public identifiers for a separate test cloud and restricted preset when exercising media features. |
| `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Server-only test credentials for Cloudinary operations. Leave unset for an Index-only check. |

Never expose secrets through public variables or logs. Verify the database target without printing its URI. If isolation cannot be confirmed, stop before building. The Preview database must already be provisioned separately.

## After explicit preview approval

Verify the resolved build command, preview origin and access restrictions. Test the Index, homepage, photography, sitemap, login, dashboard authorization and locked case studies with synthetic fixtures. Verify that redirects stay in Preview and media operations use the test cloud. Keep the existing homepage and production configuration unchanged.

## Local production build results

Validated the frozen v1 source at `4cd29dd` with only the package build script changed. A clean export kept the running development preview separate. Node 24.11.0, npm 11.6.1, Prisma 6.0.1 and Next.js 15.0.5 were used.

- Ran a locked install and `npm run build` with a cleared environment, isolated home, no project env files, random local secrets and loopback URLs. No production credentials or Cloudinary keys were supplied. Prisma verified the single local replica-set primary. The temporary database contained zero collections before the build, after the build and after runtime checks.
- Prisma generation, compilation, lint, type checking and static generation completed (27/27). The existing auth import chain through `app/(private)/api/utils.ts` triggered a warning about Node crypto in the Edge runtime. Review the runtime boundary and test authenticated flows before release.
- Served the production output on loopback. Verified Index destinations and noindex, the homepage, photography, coming-soon page, login, session endpoint and local sitemap origin. Next emitted the expected redirects from the signed-out dashboard to login and from the portfolio list to the homepage, plus a not-found response in the rendered stream for a missing case study.
- Empty database testing did not cover populated content, authenticated CMS operations, unlocking a real case study or uploads. Hosted settings remain unverified.
