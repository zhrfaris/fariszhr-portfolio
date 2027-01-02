"use client";

import { useEffect, useState } from "react";
import Recipient, { type Letter, type LetterFailure } from "./recipient";
import type { Journal, Plate } from "./photo-journal";

type Opened = { card: Letter & { expires:number }; photo: Plate };

// The existing fragment is a high-entropy, single-card capability. Only a
// domain-separated, one-way marker ever leaves this function. No reader data.
async function firstView(token: string) {
  const input = new TextEncoder().encode("archive:mailbox:v1:" + token);
  const digest = await crypto.subtle.digest("SHA-256",input);
  const id = Array.from(new Uint8Array(digest,0,16),n=>n.toString(16).padStart(2,"0")).join("");
  const key = "archive:opened:" + id;
  if (localStorage.getItem(key)) return false;
  localStorage.setItem(key,"1");
  return true;
}

export default function PublicLetter({ artwork, credit }: { artwork: Journal["artwork"]; credit?: string }) {
  const [failure, setFailure] = useState<LetterFailure>("unavailable");
  const [attempt, setAttempt] = useState(0);
  const [opened,set] = useState<(Opened & { opening: boolean }) | null>();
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
      if (!/^[\w-]{43}$/.test(token)) return setFailure("incomplete");
      const {signal} = current = new AbortController();
      set(undefined);
      try {
        const response = await fetch("/api/archive/letter",{ method:"POST",cache:"no-store",credentials:"same-origin",
          referrerPolicy:"no-referrer",redirect:"error",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({token}),signal });
        if (signal.aborted) return;
        // A closed response deliberately conflates expired and unknown links.
        if (!response.ok) {
          setFailure(response.status === 404 ? "unavailable" : "failed");
          return clear();
        }
        const result:Opened = await response.json();
        if (signal.aborted) return;
        setFailure("unavailable");
        if (result.card.number !== result.photo.number || !Number.isFinite(result.card.expires)) return clear();
        function check() {
          const remaining = result.card.expires - Date.now();
          if (remaining<=0) {
            setFailure("expired");
            return clear();
          }
          timer=window.setTimeout(check,Math.min(remaining,86400000));
        }
        if (result.card.expires <= Date.now()) return check();
        const opening = await firstView(token).catch(() => false);
        if (signal.aborted) return;
        set({ ...result, opening });
        check();
      } catch {
        if (!signal.aborted) {
          setFailure(navigator.onLine ? "failed" : "offline");
          clear();
        }
      }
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
  },[attempt]);
  return <Recipient opening={opened?.opening} artwork={artwork} photos={opened ? [opened.photo] : []} credit={credit}
    failure={failure} retry={() => setAttempt(value => value + 1)}
    letter={opened ? opened.card : opened} returnHref="/archive"/>;
}
