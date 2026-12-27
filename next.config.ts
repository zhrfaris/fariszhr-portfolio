import type { NextConfig } from "next";
import { redirects } from "./content/routes";

const nextConfig: NextConfig = {
  sassOptions: { silenceDeprecations: ["legacy-js-api"] },
  // Match legacy URLs with or without "/" before normalizing canonical pages.
  skipTrailingSlashRedirect: true,
  redirects: async () => redirects,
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
