import { Download } from "./download";
import Image from "next/image";
import type { Journal, Plate } from "./photo-journal";
import { PostcardButton } from "./archive-actions";
import styles from "./journal.module.css";

export function PhotoTitle({ photo }: { photo: Plate }) {
  return (
    <span className={styles.plate}>
      <span className={styles.number}>[{photo.number}]</span>
      {photo.title}
    </span>
  );
}

export function PhotoActions({ artwork, photo }: { artwork: Journal["artwork"]; photo: Plate }) {
  const download = (
    <>
      <Image unoptimized src={artwork.download} width={10} height={10} alt="" />
      Download
    </>
  );
  return (
    <span className={styles.actions}>
      {photo.downloadHref
        ? <Download key={photo.id} href={photo.downloadHref}>{download}</Download>
        : <button type="button" disabled>{download}</button>}
      <PostcardButton id={photo.id}>
        <Image unoptimized src={artwork.send} width={10} height={10} alt="" />
        Send as postcard
      </PostcardButton>
    </span>
  );
}
