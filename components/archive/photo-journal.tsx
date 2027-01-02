import Image from "next/image";
import { Wordmark } from "./wordmark";
import { Photograph } from "./photograph";
import type { Photograph as PhotoRecord } from "@/content/collections";
import { routes } from "@/content/routes";
import { PostcardButton } from "./archive-actions";
import { PhotoActions, PhotoTitle } from "./photo-caption";
import { OpenPhoto } from "./photo-viewer";
import ArchiveTheme from "./archive-theme";
import styles from "./journal.module.css";

export type Plate = PhotoRecord & {
  chapter: { name: string; seal: string };
  number: string;
  title: string;
  downloadHref?: string;
  viewerImage?: PhotoRecord["image"];
  sources?: PhotoRecord["image"][];
};
type Chapter = {
  id: string;
  en: string;
  ja: string;
  mark: string;
  range: string;
  paragraphs: [string, string];
  photos: [Plate, Plate, Plate, Plate, Plate, Plate];
};

export type Journal = {
  intro: [string, string, string];
  chapters: Chapter[];
  footer: [string, string, string, string];
  artwork: {
    wordmark: string;
    switches: { light: string; dark: string };
    close: { light: string; dark: string };
    previous: string;
    postcard: Record<"paper" | "stock" | "sheet" | "contact" | "discard" | "letterhead" |
      "mobileBlank" | "mobileReady" | "mobileSent" | "change" | "inline" | "box" | "blank" | "rest" | "press" | "sent", string>;
    download: string;
    send: string;
  };
  contactHref?: string;
  delivery?: "public";
};

function Collaboration({ href, children }: { href?: string; children: string }) {
  return href ? <a href={href}>{children}</a> : <button type="button" disabled>{children}</button>;
}

function PhotoCard({ photo, artwork, first }: {
  photo: Plate; artwork: Journal["artwork"]; first: boolean;
}) {
  return (
    <figure className={styles.card}>
      <OpenPhoto id={photo.id} label={`View photo ${photo.number}, ${photo.title}`} defer={!first}>
        <Photograph photo={photo} slot="journal" className={styles.photo}
          priority={first ? "high" : undefined} />
      </OpenPhoto>
      <figcaption className={styles.caption}>
        <PhotoTitle photo={photo} />
        <PhotoActions artwork={artwork} photo={photo} />
      </figcaption>
    </figure>
  );
}

function JournalChapter({ chapter, artwork, first }: {
  chapter: Chapter; artwork: Journal["artwork"]; first: boolean;
}) {
  const { id, en, ja, range, mark, photos, paragraphs } = chapter;
  function prose(text: string) {
    if (id !== "tokyo") return text;
    return text.replace(/\bI /g, "I\u00a0")
      .replace("Especially the ordinary things.", "Especially\u00a0the\u00a0ordinary\u00a0things.");
  }

  function pair(start: 0 | 2 | 4) {
    return (
      <div className={styles.pair}>
        {photos.slice(start, start + 2).map(photo => (
          <PhotoCard key={photo.id} photo={photo} artwork={artwork} first={first && start === 0} />
        ))}
      </div>
    );
  }

  return (
    <section className={styles.chapter} data-chapter={id} aria-labelledby={id}>
      <h2 className={styles.heading} id={id}>
        <span lang="ja">
          <Image unoptimized src={mark} alt={ja} width={ja.length * 48} height={48} className={styles.mark} />
        </span>
        <span className={styles.chapterName}>{en}<span className={styles.number}>{range}</span></span>
      </h2>
      {pair(0)}
      <p className={styles.note}>{prose(paragraphs[0])}</p>
      {pair(2)}
      <p className={styles.note}>{prose(paragraphs[1])}</p>
      {pair(4)}
    </section>
  );
}

export default function PhotoJournal({ journal }: { journal: Journal }) {
  const { chapters, artwork, contactHref } = journal;
  const [credit, invitation, index, collaborate] = journal.footer;
  const contact = <Collaboration href={contactHref}>{collaborate}</Collaboration>;
  const navigation = (
    <>
      <h1 className={styles.wordmark}>
        <Wordmark src={artwork.wordmark} />
      </h1>
      <PostcardButton>Send a postcard</PostcardButton>
      <span className={styles.contact}>{contact}</span>
    </>
  );

  return (
    <ArchiveTheme delivery={journal.delivery} artwork={artwork} navigation={navigation} photos={chapters.flatMap(c => c.photos)}>
      <div className={styles.content}>
        <div className={styles.intro}>
          <p>Faris Azhar is a photographer drawn to the quiet beauty of everyday life, documenting moments worth remembering.</p>
          <p>I&apos;ve always been drawn to the ordinary things in life. There&apos;s something about them that makes me want to keep a small part for myself.</p>
          <p>What fascinates me about photography is how a photograph can make us feel nostalgic for a moment we&apos;ve never experienced or a place we&apos;ve never been to.</p>
          <p>Much of what I photograph comes from a personal connection to the things around me. I like the thought that my photographs might find a connection with someone else, too.</p>
        </div>
        {chapters.map((chapter, i) => (
          <JournalChapter key={chapter.id} chapter={chapter} artwork={artwork} first={i === 0} />
        ))}
        <footer className={styles.footer}>
          <p className={styles.credit}>{credit}</p>
          <p>{invitation.trimEnd()}</p>
          <a href={routes.index}>{index.trimEnd()}</a>
          {contact}
        </footer>
      </div>
    </ArchiveTheme>
  );
}
