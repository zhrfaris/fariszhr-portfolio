"use client";

import { useEffect, useState } from "react";
import Recipient, { type Letter } from "./recipient";
import type { Journal, Plate } from "./photo-journal";

type Opened = { card: Letter & { expires:number }; photo: Plate };

export default function PublicLetter({ artwork, credit }: { artwork: Journal["artwork"]; credit?: string }) {
  const [opened,set] = useState<Opened | null>();
  useEffect(()=>{
    let current:AbortController | undefined;
    let timer:number | undefined;
    function clear() {
      current?.abort();
      clearTimeout(timer);
      set(null);
    }
    async function read() {
      clear();
      if (document.hidden) return;
      const token = location.hash.slice(1);
      if (!/^[\w-]{43}$/.test(token)) return;
      const {signal} = current = new AbortController();
      set(undefined);
      try {
        const response = await fetch("/api/archive/letter",{ method:"POST",cache:"no-store",credentials:"same-origin",
          referrerPolicy:"no-referrer",redirect:"error",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({token}),signal });
        if (!response.ok) throw Error();
        const result:Opened = await response.json();
        if (signal.aborted) return;
        if (result.card.number !== result.photo.number || !Number.isFinite(result.card.expires)) return clear();
        function check() {
          const remaining = result.card.expires - Date.now();
          if (remaining<=0) return clear();
          timer=window.setTimeout(check,Math.min(remaining,86400000));
        }
        set(result);
        check();
      } catch { if (!signal.aborted) clear(); }
    }
    function restore(e:PageTransitionEvent) { if (e.persisted) void read(); }
    void read();
    window.addEventListener("hashchange",read);
    window.addEventListener("pageshow",restore);
    window.addEventListener("pagehide",clear);
    document.addEventListener("visibilitychange",read);
    return ()=>{
      current?.abort();
      clearTimeout(timer);
      window.removeEventListener("hashchange",read);
      window.removeEventListener("pageshow",restore);
      window.removeEventListener("pagehide",clear);
      document.removeEventListener("visibilitychange",read);
    };
  },[]);
  return <Recipient artwork={artwork} photos={opened ? [opened.photo] : []} credit={credit}
    letter={opened ? opened.card : opened} returnHref="/archive"/>;
}
