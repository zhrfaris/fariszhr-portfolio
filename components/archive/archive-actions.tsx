"use client";

import { createContext, useContext, type ReactNode, type RefObject } from "react";

type Actions = {
  homeLink: RefObject<HTMLAnchorElement>;
  home: (link: HTMLAnchorElement) => void;
  view: (id: string, button: HTMLButtonElement) => void;
  write: (id: string | undefined, button: HTMLButtonElement) => void;
};

export const ArchiveActions = createContext<Actions | null>(null);

export function PostcardButton({ id, children }: { id?: string; children: ReactNode }) {
  const actions = useContext(ArchiveActions);
  return (
    <button type="button" aria-haspopup="dialog"
      onClick={event => actions?.write(id, event.currentTarget)}>
      {children}
    </button>
  );
}
