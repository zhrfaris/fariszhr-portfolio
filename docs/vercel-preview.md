# Vercel Preview checklist

For **Index-only review**, use the [isolated static build](index-preview.md#isolated-static-review). The database and authentication requirements below apply only to the full application.

Complete these checks before pushing a branch connected to automatic deployments. No Vercel settings were changed during local validation.

## Build and access

1. Confirm `feature/the-index-v1` targets Preview and the production branch remains unchanged. Review Git deployment triggers before publishing.
2. Use the Next.js preset, repository root, locked dependencies (`npm ci`) and `npm run build`. The script runs `prisma generate && next build`. Inspect any [build overrides](https://vercel.com/docs/builds/configure-a-build), install hooks and CI steps for database pushes, migrations or seeds. Keep schema work separate and explicitly approved.
3. Select Node.js 24.x to match local validation. Confirm the locked Next.js and sharp versions install together. Recheck [upstream advisories](https://github.com/vercel/next.js/security/advisories) before release.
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

## Framework and runtime

Next.js 15.5.31 keeps the installed React and NextAuth versions. The previous 15.0.5 version was in the affected ranges for [middleware authorization](https://github.com/vercel/next.js/security/advisories/GHSA-f82v-jwr5-mffw), [App Router server components](https://nextjs.org/blog/security-update-2025-12-11) and [image optimization](https://github.com/vercel/next.js/security/advisories/GHSA-2464-fhr4-w9xw). The selected release also includes the [15.5 middleware fix](https://github.com/vercel/next.js/security/advisories/GHSA-v3w4-h9c5-whmh). Next.js and Plaiceholder now share sharp 0.35.6 to avoid loading conflicting native image libraries.

The credentials handler imports Prisma and a utility that uses Node crypto. Middleware now uses the [stable Node.js runtime](https://nextjs.org/blog/next-15-5) with the existing auth export and route coverage. Keep authorization checks in server layouts and actions. Keep post decryption and unlock checks on the server.

## Local validation

- Used a clean locked install with Node 24.11.0 and a cleared environment. All 750 installed dependency versions matched the lockfile. Prisma verified a separate, empty loopback MongoDB replica set database before seeding one synthetic account and three test posts. No production credentials, schema push or external media credentials were used.
- The production build generated 29/29 pages. The middleware manifest confirmed Node.js. The Edge crypto and duplicate native-library warnings were absent. TypeScript and lint passed. The existing `next lint` command emits a deprecation notice for Next.js 16.
- Chromium verified signed-out denial for dashboard, categories and draft preview, rejected and successful login, authenticated draft preview, category creation and persistence, logout and renewed denial. The rejected login intentionally generated an Auth.js callback error in the test log.
- Public posts rendered. Draft content stayed out of the public page and sitemap. Restricted content stayed out of the initial response. A wrong passcode failed, the correct one set a secure HttpOnly cookie, and clearing it restored the lock.
- The Index matched the frozen screenshots exactly at 390, 768, 897, 1024 and 1440px. Keyboard, touch emulation, hover, reduced motion, destination links and public route checks passed.
- Hosted environment settings, external uploads and physical-device behavior remain unverified.
