"use client";

import { useEffect, useState } from "react";
import Recipient, { type Letter } from "../../../components/archive/recipient";
import type { Journal, Plate } from "../../../components/archive/photo-journal";

// The browser keeps the fragment in memory. No sample, mock inbox or cookie fallback.
export default function PreviewRecipient({ artwork }: { artwork:Journal["artwork"] }) {
  const [letter, setLetter] = useState<(Letter & {photo:Plate}) | null>();
  useEffect(() => {
    let active: AbortController | undefined;
    let timer: number | undefined;
    let expires = 0;
    function hide() {
      active?.abort();
      active = undefined;
      expires = 0;
      clearTimeout(timer);
      setLetter(null);
    }
    async function load() {
      hide();
      if (document.hidden) return;
      const fragment = location.hash.slice(1);
      if (fragment) history.replaceState(history.state,"",location.pathname);
      if (!/^[\w-]{43}$/.test(fragment)) return;
      active = new AbortController();
      const { signal } = active;
      setLetter(undefined);
      try {
        const response = await fetch("/archive-preview/letter", {
          method: "POST", cache: "no-store", credentials: "same-origin", redirect: "error", signal,
          referrerPolicy: "no-referrer", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: fragment }),
        });
        if (!response.ok) throw new Error("Unavailable");
        const card: Letter & { expires: number; photo:Plate } = await response.json();
        if (signal.aborted) return;
        expires = card.expires;
        if (!Number.isFinite(expires) || expires <= Date.now()) return hide();
        setLetter(card);
        const check = () => {
          const wait = card.expires - Date.now();
          if (wait <= 0) hide();
          else timer = window.setTimeout(check, Math.min(86400000, wait));
        };
        check();
      } catch {
        if (!signal.aborted) hide();
      }
    }
    function restore(event: PageTransitionEvent) { if (event.persisted) void load(); }
    function visible() {
      if (document.hidden) return;
      if (expires && expires <= Date.now()) hide();
      else if (!active) void load();
    }
    void load();
    window.addEventListener("hashchange", load);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active?.abort();
      clearTimeout(timer);
      window.removeEventListener("hashchange", load);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return <Recipient artwork={artwork} photos={letter?[letter.photo]:[]} letter={letter} returnHref="/" />;
}
