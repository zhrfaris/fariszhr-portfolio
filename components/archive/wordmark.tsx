"use client";

import Image from "next/image";
import { useContext } from "react";
import { ArchiveActions } from "./archive-actions";
import styles from "./journal.module.css";

type Props = { src: string; href?: string; inDialog?: boolean };

export function Wordmark({ src, href, inDialog }: Props) {
  const actions = useContext(ArchiveActions);
  return (
    <a className={styles.home} href={href ?? "#top"} aria-label="Back to The Archive"
      ref={inDialog ? undefined : actions?.homeLink}
      onClick={event => {
        if (!actions || href || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        actions.home(event.currentTarget);
      }}>
      <Image unoptimized loading="eager" src={src} alt="The Archive." width={98} height={30} />
    </a>
  );
}
