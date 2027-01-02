"use client";

import Image from "next/image";
import Story from "./story";
import { useEffect, useRef, type ReactNode } from "react";
import { useMailbox } from "./use-mailbox";
import { Wordmark } from "./wordmark";
import { Download } from "./download";
import type { Journal, Plate } from "./photo-journal";
import { useArchiveTheme } from "./archive-theme";
import { Seal, Stock } from "./postcard-paper";
import { Photograph } from "./photograph";
import j from "./journal.module.css";
import v from "./viewer.module.css";
import r from "./recipient.module.css";

export type Letter = { number: string; to: string; from: string; message: string };

function ReceivedCard({ artwork, photo, letter, dark, credit, opening, themeSwitch }: {
  artwork: Journal["artwork"]; photo: Plate; letter: Letter; dark: boolean; themeSwitch: ReactNode; opening: boolean; credit?: string;
}) {
  const art = artwork.postcard;
  const card = useMailbox(opening);
  const fields = useRef<HTMLDivElement>(null);
  // Only add tab stops when a desktop column actually needs scrolling.
  useEffect(() => {
    const observer = new ResizeObserver(entries => {
      for (const {target} of entries) {
        if (target.scrollHeight > target.clientHeight) target.setAttribute("tabindex","0");
        else target.removeAttribute("tabindex");
      }
    });
    for (const field of fields.current!.children) observer.observe(field);
    return () => observer.disconnect();
  },[letter]);
  return (
    <article ref={card} className={r.card} aria-label="Postcard">
      <div className={r.print}><Stock src={art.paper} /></div>
      <div className={r.sheet}><Stock src={art.paper} /></div>
      <div className={r.vertical}><Stock src="/archive/recipient-stock.svg" /></div>
      <div className={r.head}>
        <Image unoptimized src={art.letterhead} width={110} height={12} alt="POST CARD" />
        <Seal photo={photo} />
      </div>
      <Photograph className={r.photo} slot="card" photo={photo} priority="high" />
      <div className={r.fields} ref={fields}>
        <dl>
          <div><dt>To</dt><dd>{letter.to}</dd></div>
          <div><dt>From</dt><dd>{letter.from}</dd></div>
        </dl>
        <div role="region" aria-label="Message"><span>The message:</span><p>{letter.message}</p></div>
      </div>
      <footer className={r.footer}>
        {photo.downloadHref && <Download href={photo.downloadHref}>
          <Image unoptimized src={artwork.download} alt="" width={13} height={13} />Download
        </Download>}
        <a href={dark ? "/archive#dark" : "/archive"} target="_blank" rel="noopener noreferrer">
          <u>Visit The Archive</u><Image unoptimized src="/archive/open-journal.svg" width={16} height={16} alt="" />
        </a>
      </footer>
      <Story triggerClass={r.share} artwork={artwork} photo={photo} message={letter.message}
        dark={dark} themeSwitch={themeSwitch} />
      <p className={r.credit}>{credit ?? "Photographs © 2026 Faris Azhar"}</p>
    </article>
  );
}

const recovery = {
  incomplete: ["INCOMPLETE", "This link is incomplete", "Open the full link in the original email."],
  expired: ["EXPIRED", "This link has expired", "Ask the sender for a new postcard."],
  unavailable: ["UNAVAILABLE", "Postcard unavailable", "Ask the sender to check the link."],
  failed: ["ON HOLD", "The postcard didn’t load", "Please try again in a moment."],
  offline: ["OFFLINE", "You’re offline", "Reconnect to open your postcard."],
};
export type LetterFailure = keyof typeof recovery;

export default function Recipient({ artwork, photos, letter, returnHref, credit, opening = false, failure = "unavailable", retry }: {
  opening?: boolean;
  failure?: LetterFailure;
  retry?: () => void;
  credit?: string;
  artwork: Journal["artwork"]; photos: Plate[]; letter: Letter | null | undefined; returnHref: string;
}) {
  const { dark, themeSwitch } = useArchiveTheme(artwork);
  const [seal, title, explanation] = recovery[failure];
  const photo = photos.find(p => p.number === letter?.number);
  return (
    <div className={j.journal} data-archive-theme={dark ? "dark" : "light"}>
      <div className={v.viewer + " " + r.reader} data-lenis-prevent="">
        <header className={j.header}>
          <nav aria-label="Postcard" className={j.nav}>
            <h1 className={j.wordmark}>
              <Wordmark src={artwork.wordmark} href={returnHref} />
              <span className="sr-only">A postcard for you</span>
            </h1>
            {themeSwitch}
          </nav>
        </header>
        {letter && photo ? <ReceivedCard themeSwitch={themeSwitch} opening={opening} key={photo.id} credit={credit} dark={dark} artwork={artwork} photo={photo} letter={letter} />
          : <div className={r.status} role="status">
            {letter === undefined ? "Opening your postcard…" : <>
              <div className={r.paper} aria-hidden="true">
                <Stock src={artwork.postcard.paper} />
                <Image unoptimized src={artwork.postcard.letterhead} width={110} height={12} alt="" />
                <strong>{seal}</strong>
              </div>
              <h2>{title}</h2>
              <p>{explanation}</p>
              {retry && (failure === "offline" || failure === "failed")
                ? <button onClick={retry}>Try again</button>
                : <a href={returnHref}>Visit The Archive</a>}
            </>}
          </div>}
      </div>
    </div>
  );
}
