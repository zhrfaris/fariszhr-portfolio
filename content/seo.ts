import type { Metadata } from "next";
import { profile } from "./profile";

const metaTitle = profile.name;
const metaDescription =
  "Humanizing technology through design | Embark on transformative journeys with companies I've collaborated with. Uncover challenges and strategic approaches to elevate the product | Portfolio website of Muhammad Faris Azhar, a Product Designer showcasing UX/UI design work and projects.";
const metaImage =
  "https://res.cloudinary.com/dvafoy3bz/image/upload/v1737010262/portfolio-2/ogl1u28yvjcuazduz1at.jpg";
export const metaURL = process.env.SITE_ORIGIN || "https://www.fariszhr.studio/";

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
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
    },
  },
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
    icon: "/favicon.ico",
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
  manifest: "/manifest.json",
};
