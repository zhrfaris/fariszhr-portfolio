"use client";

import { useEffect, useState } from "react";
import Recipient, { type Letter } from "../../components/archive/recipient";
import type { Journal } from "../../components/archive/photo-journal";

// Fragments never reach the HTTP request target or referrer. Keep the link
// usable on reload without persisting tokens in cookies or web storage.
export default function PreviewRecipient({ journal, mockInbox=false }: { journal: Journal; mockInbox?:boolean }) {
  const [letter, setLetter] = useState<Letter | null>();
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
      const sample = /^sample-(0(?:0[1-9]|1[0-8]))$/.exec(fragment);
      if (!mockInbox && !sample && !/^[\w-]{43}$/.test(fragment)) return;
      active = new AbortController();
      const { signal } = active;
      setLetter(undefined);
      try {
        const response = await fetch("/archive-preview/letter", {
          method: "POST", cache: "no-store", credentials: "same-origin", redirect: "error", signal,
          referrerPolicy: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(mockInbox ? {mock:true} : sample ? { sample: sample[1] } : { token: fragment }),
        });
        if (!response.ok) throw new Error("Unavailable");
        const card: Letter & { expires: number } = await response.json();
        if (signal.aborted) return;
        expires = card.expires;
        if (!Number.isFinite(expires) || expires <= Date.now()) return hide();
        setLetter(card);
        // A 30-day lifetime exceeds the signed 32-bit browser timer range.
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
  }, [mockInbox]);
  return <Recipient artwork={journal.artwork} photos={journal.chapters.flatMap(c => c.photos)}
    letter={letter} returnHref={mockInbox?"/archive":"/archive-preview"} />;
}
