import { IndexTransitions } from "@/components/index/transition-host";
import "./globals.css";
import { cn } from "@/lib/utils";
import { plusJakartaSans } from "@/lib/fonts";
import { siteMetadata } from "@/content/seo";

export const metadata = siteMetadata;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link
          rel="apple-touch-icon"
          sizes="180x180"
          href="/apple-touch-icon.png"
        ></link>
        <link rel="manifest" href="/manifest.webmanifest"></link>
      </head>
      <body className={cn(plusJakartaSans.className, "antialiased")}>
        <IndexTransitions>{children}</IndexTransitions>
      </body>
    </html>
  );
}
