import type { NextConfig } from "next";
import withPlaiceholder from "@plaiceholder/next";

const nextConfig: NextConfig = {
  sassOptions: {
    silenceDeprecations: ["legacy-js-api"],
  },
  outputFileTracingIncludes: {
    "/case-art/*/*": ["./content/case-studies/**/*.{webp,svg}"],
  },
  images: {
    // Never let the shared image optimizer cache a password-gated response.
    localPatterns: [{ pathname: "!/case-art/**" }],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.pexels.com",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "4500kb",
    },
  },
};

export default withPlaiceholder(nextConfig);
