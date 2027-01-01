import type { Metadata } from "next";
import { profile } from "./profile";

const metaTitle = profile.name;
const metaDescription =
  "Humanizing technology through design | Embark on transformative journeys with companies I've collaborated with. Uncover challenges and strategic approaches to elevate the product | Portfolio website of Muhammad Faris Azhar, a Product Designer showcasing UX/UI design work and projects.";
const metaImage =
  "https://res.cloudinary.com/dvafoy3bz/image/upload/v1737010262/portfolio-2/ogl1u28yvjcuazduz1at.jpg";
export const metaURL = "https://farisazhar.com";

export const isProduction = process.env.VERCEL_ENV === "production";

export const siteMetadata: Metadata = {
  title: {
    default: metaTitle,
    template: `%s | ${metaTitle}`,
  },
  description: metaDescription,
  keywords:
    "Muhammad Faris Azhar, M Faris Azhar, Faris Azhar, UI Designer, UX Designer, UI/UX, Product Designer, Portfolio, Portfolio Website, Muhammad Faris Azhar Portfolio website",
  alternates: {
    canonical: metaURL,
  },
  robots: isProduction ? { index: true, follow: true } : { index: false, follow: false },
  metadataBase: new URL(metaURL),
  openGraph: {
    title: metaTitle,
    description: metaDescription,
    images: metaImage,
    url: metaURL,
    type: "website",
    siteName: "Muhammad Faris Azhar Portfolio Website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: metaTitle,
    description: metaDescription,
    images: metaImage,
    site: "@Fariszhr",
    creator: "@Fariszhr",
  },
  icons: {
    icon: [
      { url: "/favicon-32x32.png?v=1a-inset", type: "image/png", sizes: "32x32" },
      { url: "/favicon-16x16.png?v=1a-inset", type: "image/png", sizes: "16x16" },
      { url: "/favicon.svg?v=1a-inset", type: "image/svg+xml", sizes: "any" },
    ],
    shortcut: "/favicon.ico?v=1a-inset",
    apple: "/apple-touch-icon.png",
  },
  manifest: "/manifest.json",
};

export function pageMetadata(path: string, title: string, discoverable = true): Metadata {
  return {
    title: { absolute: title },
    alternates: { canonical: path },
    openGraph: { ...siteMetadata.openGraph, title, url: path },
    twitter: { ...siteMetadata.twitter, title },
    ...(!discoverable && { robots: { index: false, follow: false } }),
  };
}

const studio = pageMetadata("/", "The Studio — Faris Azhar");
const socialTitle = "Faris Azhar — Product Designer";
const socialAlt = "Faris Azhar’s product design portfolio on The Studio’s corkboard";
const socialBase = "https://www.farisazhar.com/social";

export const studioMetadata: Metadata = {
  ...studio,
  openGraph: {
    ...studio.openGraph,
    title: socialTitle,
    images: [{ url: `${socialBase}/studio-bento-og-763e056f.png`, width: 1200, height: 630, alt: socialAlt }],
  },
  twitter: {
    ...studio.twitter,
    title: socialTitle,
    card: "summary_large_image",
    images: [{ url: `${socialBase}/studio-bento-x-67cb0117.png`, alt: socialAlt }],
  },
};
