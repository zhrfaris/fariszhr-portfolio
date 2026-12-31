"use client";

import { createContext, type ReactNode } from "react";
import type { Journal } from "./photo-journal";

type Assets = { artwork: Journal["artwork"]; font: string };
export const ArchiveAssets = createContext<Assets | null>(null);

export function ArchiveStatusAssets({ value, children }: { value: Assets; children: ReactNode }) {
  return <ArchiveAssets.Provider value={value}>{children}</ArchiveAssets.Provider>;
}
