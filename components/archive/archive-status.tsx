"use client";

import Image from "next/image";
import { useArchiveTheme } from "./archive-theme";
import { Wordmark } from "./wordmark";
import { Stock } from "./postcard-paper";
import type { Journal } from "./photo-journal";
import journal from "./journal.module.css";
import postcard from "./postcard.module.css";
import s from "./archive-status.module.css";

const messages = {
  404: ["Page not found", "The link may be broken or out of date."],
  400: ["This link looks incomplete", "Try opening the original link again."],
  403: ["This page is private", "You can still browse the public collection."],
  410: ["This page has been removed", "Browse the photos still in The Archive."],
  429: ["Too many requests", "Wait a moment before trying again."],
  500: ["Something went wrong", "We couldn’t open this page just now."],
  502: ["The page didn’t load", "We couldn’t reach The Archive just now."],
  503: ["The Archive is unavailable", "Please try again in a little while."],
  504: ["This is taking too long", "The Archive didn’t respond in time."],
  offline: ["No internet connection", "Check your connection and try again."],
} as const;

export type ArchiveStatusCode = keyof typeof messages;

export function ArchiveStatus({ code, artwork, retry }: {
  code: ArchiveStatusCode;
  artwork: Journal["artwork"];
  retry?: () => void;
}) {
  const { dark, themeSwitch } = useArchiveTheme(artwork);
  const [title, explanation] = messages[code];
  const recover = code === "offline" || code >= 429;
  const art = artwork.postcard;
  const face = <>
    <picture>
      <source media="(max-width: 650px)" srcSet={art.mobileSent} />
      <Image unoptimized src={art.sent} width={220} height={64} loading="eager" alt="" />
    </picture>
    <span>{recover ? "Try again" : "Back to The Archive"}</span>
  </>;

  return <div className={journal.journal} data-archive-theme={dark ? "dark" : "light"}>
    <section className={s.page} aria-labelledby="archive-status">
      <header className={s.header}>
        <nav className={journal.nav} aria-label="The Archive">
          <div className={journal.wordmark}><Wordmark src={artwork.wordmark} href="/archive" /></div>
          {themeSwitch}
        </nav>
      </header>
      <div className={s.print}>
        <div className={s.paper}>
          <Stock src={art.paper} />
          <strong className={code === "offline" ? s.offline : undefined}>{code}</strong>
        </div>
      </div>
      <div className={s.message}>
        <h1 id="archive-status">{title}</h1>
        <p>{explanation}</p>
      </div>
      <div className={s.mail}>
        <div className={s.box}>
          <Image unoptimized src={art.box} width={600} height={748} loading="eager" alt="" />
          {recover
            ? <button type="button" className={postcard.send} onClick={retry ?? (() => location.reload())}>{face}</button>
            : <a className={postcard.send} href="/archive">{face}</a>}
        </div>
      </div>
    </section>
  </div>;
}
