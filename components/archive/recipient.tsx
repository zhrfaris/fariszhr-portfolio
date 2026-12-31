"use client";

import Image from "next/image";
import { Wordmark } from "./wordmark";
import { useLayoutEffect, useRef, useState } from "react";
import type { Journal, Plate } from "./photo-journal";
import { useArchiveTheme } from "./archive-theme";
import { Print, Stock, Letterhead, revealCard } from "./postcard-paper";
import { Photograph } from "./photograph";
import j from "./journal.module.css";
import v from "./viewer.module.css";
import s from "./postcard.module.css";
import r from "./recipient.module.css";

export type Letter = { number: string; to: string; from: string; message: string };

function ReceivedCard({ art, photo, letter, credit }: {
  credit?: string;
  art: Journal["artwork"]["postcard"]; photo: Plate; letter: Letter;
}) {
  const [opened, setOpened] = useState(false);
  const print = useRef<HTMLDivElement>(null);
  const from = useRef<DOMRect | null>(null);
  const front = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const sheet = back.current;
    if (!opened || !sheet) return;
    const fields = sheet.querySelectorAll<HTMLElement>("dd, p");
    const check = () => fields.forEach(field => {
      if (field.scrollHeight > field.clientHeight + 1 || field.scrollWidth > field.clientWidth + 1) {
        field.tabIndex = 0;
      } else {
        field.removeAttribute("tabindex");
      }
    });
    const observer = new ResizeObserver(check);
    fields.forEach(field => observer.observe(field));
    check();
    return () => observer.disconnect();
  }, [opened]);

  useLayoutEffect(() => {
    if (!opened) return;
    back.current?.focus({ preventScroll: true });
    if (from.current && front.current && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return revealCard(front.current, back.current, from.current);
    }
  }, [opened]);

  if (!opened) {
    return (
      <div className={s.selection + " " + r.closed}>
        <div className={s.enlarged} ref={print}>
          <Stock src={art.paper} />
          <Photograph className={s.picture} slot="selected" photo={photo} priority="high" />
        </div>
        <div className={s.caption}>
          <span>[{photo.number}]</span>{photo.title}
          <button type="button" onClick={() => {
            from.current = print.current?.getBoundingClientRect() ?? null;
            setOpened(true);
          }}>Open postcard</button>
        </div>
      </div>
    );
  }

  return (
    <div className={s.scroll + " " + r.scroller} data-lenis-prevent="">
      <div className={s.stage + " " + r.opened}>
        <div className={s.cards + " " + r.cards}>
          <div className={s.front + " " + r.print} ref={front}><Print art={art} photo={photo} /></div>
          <div className={s.frontLabel + " " + r.label}>
            <div className={s.caption}><span>[Front]</span>{photo.title}</div>
          </div>
          <div className={s.back + " " + r.message} ref={back} tabIndex={-1} role="region"
            aria-label="Postcard">
            <Letterhead art={art} photo={photo} />
            <dl className={s.address}>
              <div className={s.field}><dt>To</dt><dd className={s.value}>{letter.to}</dd></div>
              <div className={s.field}><dt>From</dt><dd className={s.value}>{letter.from}</dd></div>
            </dl>
            <div className={s.message + " " + s.field}>
              <span>The message:</span>
              <p className={s.note}>{letter.message}</p>
            </div>
          </div>
          <div className={s.backLabel + " " + r.label}>
            <div className={s.caption}>
              <span>[Back]</span>The message
            </div>
          </div>
        </div>
      </div>
      {credit && photo.downloadHref && (
        <footer className={r.footer}>
          <a href={photo.downloadHref} download>Download</a>
          <a href="/archive">Visit the Archive</a>
          <p className={r.credit}>{credit}</p>
        </footer>
      )}
    </div>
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

export default function Recipient({ artwork, photos, letter, returnHref, credit, failure = "unavailable", retry }: {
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
      <div className={v.viewer}>
        <header className={j.header}>
          <nav aria-label="Postcard" className={j.nav}>
            <h1 className={j.wordmark}>
              <Wordmark src={artwork.wordmark} href={returnHref} />
              <span className="sr-only">A postcard for you</span>
            </h1>
            {themeSwitch}
            <a className={v.close} href={returnHref} aria-label="Back to The Archive">
              <Image unoptimized src={artwork.close.light} alt="" width={42} height={42} className={j.light} />
              <Image unoptimized src={artwork.close.dark} alt="" width={40} height={40} className={j.dark} />
            </a>
          </nav>
        </header>
        {letter && photo ? <ReceivedCard key={photo.id} credit={credit} art={artwork.postcard} photo={photo} letter={letter} />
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
