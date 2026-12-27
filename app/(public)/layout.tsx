import type { ReactNode } from "react";
import LenisProvider from "@/components/utils/providers/lenis-provider";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <LenisProvider>
      <main>{children}</main>
    </LenisProvider>
  );
}
