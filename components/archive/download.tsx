"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./journal.module.css";

export function Download({ href, children }: { href: string; children: ReactNode }) {
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  return <a download href={href} className={styles.download} aria-busy={pending} onClick={async event => {
    if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !/^\/archive\/download\/\d{3}$/.test(href)) return;
    event.preventDefault();
    if (active.current) return;
    const request = active.current = new AbortController();
    const timer = window.setTimeout(() => setPending(true), 200);
    request.signal.addEventListener("abort", () => window.clearTimeout(timer), { once: true });
    try {
      const response = await fetch(href, { signal: request.signal, redirect: "error", cache: "no-store" });
      if (!response.ok || response.headers.get("Content-Type") !== "image/jpeg") throw Error();
      const blob = await response.blob();
      if (!blob.size || request.signal.aborted) throw Error();
      const link = document.createElement("a");
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = "The-Archive-" + href.slice(-3) + "-2160.jpg";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setFailed(false);
    } catch {
      if (!request.signal.aborted) setFailed(true);
    } finally {
      window.clearTimeout(timer);
      if (!request.signal.aborted) setPending(false);
      active.current = null;
    }
  }}>
    <span className={styles.downloadLabel}>
      {failed ? <span role="status" className={styles.downloadFailure}>Download failed. <u>Try again</u></span> : children}
    </span>
    <span className={styles.downloadProgress} aria-hidden="true">Loading…</span>
    <span className="sr-only" role="status">{pending && "Downloading…"}</span>
  </a>;
}
