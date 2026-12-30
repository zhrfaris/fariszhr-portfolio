import type { NextConfig } from "next";
import { redirects, routes } from "./content/routes";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/notes": ["./vendor/studio-pq/**/*"],
    "/api/studio-link": ["./vendor/studio-pq/addon.node", "./vendor/studio-pq/link-check.cjs", "./vendor/studio-pq/licenses/*"],
  },
  sassOptions: { silenceDeprecations: ["legacy-js-api"] },
  // Match legacy URLs with or without "/" before normalizing canonical pages.
  skipTrailingSlashRedirect: true,
  // Vercel serves the root document from index.html. Give the directory a
  // distinct build path and expose it only at the public /index address.
  redirects: async () => [
    ...redirects,
    { source: "/portfolio-directory", destination: routes.index, permanent: true },
  ],
  rewrites: async () => ({
    beforeFiles: [{ source: routes.index, destination: "/portfolio-directory" }],
  }),
  images: {
    // Only allow known public sources through the shared optimizer.
    localPatterns: [
      { pathname: "/*" }, { pathname: "/studio-assets/**" },
      { pathname: "/index-assets/**" }, { pathname: "/icons/**" },
      { pathname: "/zine/**" }, { pathname: "/photos/**" },
    ],
    remotePatterns: [{ protocol: "https", hostname: "res.cloudinary.com" }],
  },
  experimental: { serverActions: { bodySizeLimit: "32kb" } },
};
export default nextConfig;
