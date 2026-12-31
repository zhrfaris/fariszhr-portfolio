"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useLenis } from "lenis/react";
import Image from "next/image";
import { Wordmark } from "./wordmark";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Photograph } from "./photograph";
import { ArchiveActions } from "./archive-actions";
import Postcard from "./postcard";
import { PhotoActions, PhotoTitle } from "./photo-caption";
import type { Journal, Plate } from "./photo-journal";
import { offsets, usePhotoNavigation } from "./use-photo-navigation";
import journal from "./journal.module.css";
import styles from "./viewer.module.css";

type ViewerProps = {
  photos: Plate[];
  artwork: Journal["artwork"];
  themeSwitch: ReactNode;
  delivery?: Journal["delivery"];
};

export function OpenPhoto({ id, label, children, defer }: {
  id: string; label: string; children: ReactNode; defer: boolean;
}) {
  const actions = useContext(ArchiveActions);
  const trigger = useRef<HTMLButtonElement>(null);
  const [failed, setFailed] = useState(false);
  const [load, setLoad] = useState(!defer);

  useEffect(() => {
    const image = trigger.current?.querySelector("img");
    if (image?.complete && !image.naturalWidth) setFailed(true);
  }, [load]);

  // Native lazy loading can fetch an entire chapter before the first scroll.
  // Keep the first pair in the initial markup and prepare the rest as they approach.
  useEffect(() => {
    if (load || !trigger.current) return;
    if (!window.IntersectionObserver) {
      setLoad(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setLoad(true);
    }, { rootMargin: "500px 0px" });
    observer.observe(trigger.current);
    return () => observer.disconnect();
  }, [load]);

  return (
    <button ref={trigger} type="button" aria-label={failed ? "This photo didn’t load. Try again" : label}
      aria-haspopup={failed ? undefined : "dialog"} className={styles.trigger}
      onErrorCapture={() => setFailed(true)}
      onClick={event => failed ? setFailed(false) : actions?.view(id, event.currentTarget)}>
      {failed ? <PhotoFailure /> : load ? children : <noscript>{children}</noscript>}
    </button>
  );
}

function PhotoFailure() {
  return <span role="status" className={styles.failure}>This photo didn’t load.<span>Try again</span></span>;
}

function Print({ photo, offset }: { photo: Plate; offset: number }) {
  const [failed, setFailed] = useState(false);
  const { viewerImage, sources, alt } = photo;
  const image = sources?.[0] ?? photo.image;
  const large = Math.abs(offset) <= 1 && (sources?.length || viewerImage);

  return (
    <div className={styles.print} data-offset={offset} aria-hidden={offset !== 0}>
      {failed ? offset === 0 && <button type="button" className={styles.retry}
        onPointerDown={e => e.stopPropagation()} onClick={() => setFailed(false)}><PhotoFailure /></button>
        : <span onErrorCapture={event => {
          if (!large || event.target === event.currentTarget.lastElementChild) setFailed(true);
        }}>
      <Image unoptimized draggable={false} src={image.img_url} alt={alt}
        loading="eager" fetchPriority="low"
        width={image.img_width} height={image.img_height} />
      {large && (
        <Photograph photo={photo} slot="viewer" decorative priority={offset === 0 ? "high" : "low"} />
      )}
      </span>}
    </div>
  );
}

function ScrollLock() {
  const lenis = useLenis();

  useEffect(() => {
    if (!lenis || lenis.isStopped) return;
    lenis.stop();
    return () => lenis.start();
  }, [lenis]);
  return null;
}

function ViewerPanel({ photos, artwork, initial }: Omit<ViewerProps, "themeSwitch"> & { initial: number }) {
  const { index, track, move, wrap, gestures } = usePhotoNavigation(initial, photos.length);
  const active = photos[index];

  return (
    <div className={styles.panel}>
      <div className={styles.stage}>
        <Dialog.Description asChild>
          <div className={styles.title} aria-live="polite" aria-atomic="true">
            <PhotoTitle key={active.id} photo={active} />
          </div>
        </Dialog.Description>
        <div className={styles.strip} {...gestures}>
          <div className={styles.track} ref={track}>
            {offsets.map(offset => {
              const photo = photos[wrap(index + offset)];
              return <Print key={photo.id} photo={photo} offset={offset} />;
            })}
          </div>
        </div>
        <div className={styles.links}>
          <PhotoActions artwork={artwork} photo={active} />
        </div>
        <div className={styles.arrows}>
          {([-1, 1] as const).map(direction => (
            <button key={direction} type="button" aria-label={direction < 0 ? "Previous photo" : "Next photo"}
              onClick={() => move(direction)}>
              <Image unoptimized src={artwork.previous} width={44} height={44} alt="" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function PhotoViewer({ children, ...props }: ViewerProps & { children: ReactNode }) {
  const lenis = useLenis();
  const homeLink = useRef<HTMLAnchorElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const origin = useRef<{ button: HTMLButtonElement; scroll: number } | null>(null);
  const [initial, setInitial] = useState(0);

  const [writing, setWriting] = useState(false);
  const dismiss = useRef<((home?: HTMLAnchorElement) => void) | null>(null);

  function close() {
    setOpen(false);
  }

  function goHome() {
    if (open) {
      // A logo click overrides the usual return to the triggering photograph.
      origin.current = null;
      close();
      return;
    }
    scrollHome();
  }

  function scrollHome() {
    homeLink.current?.focus({ preventScroll: true });
    if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
    else window.scrollTo({ top: 0, behavior: "instant" });
  }

  function requestClose() {
    if (writing && dismiss.current) dismiss.current();
    else close();
  }

  function show(id: string | undefined, button: HTMLButtonElement, postcard: boolean) {
    setWriting(postcard);
    setInitial(props.photos.findIndex(p => p.id === id));
    if (open) {
      // The viewer's postcard trigger unmounts. Keep the original journal return target.
      closeRef.current?.focus({ preventScroll: true });
      return;
    }
    origin.current = { button, scroll: window.scrollY };
    setOpen(true);
  }

  return (
    <ArchiveActions.Provider value={{
      canSend: props.delivery === "public",
      homeLink,
      home: link => {
        if (open && writing && dismiss.current) dismiss.current(link);
        else goHome();
      },
      view: (id, button) => show(id, button, false),
      write: (id, button) => { if (props.delivery === "public") show(id, button, true); },
    }}>
      {children}
      <Dialog.Root open={open} onOpenChange={next => { if (!next) requestClose(); }}>
        <Dialog.Overlay className={styles.lock} />
        <Dialog.Content className={styles.viewer}
          onOpenAutoFocus={event => {
            event.preventDefault();
            closeRef.current?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={event => {
            event.preventDefault();
            if (!origin.current) return scrollHome();
            const { button, scroll } = origin.current;
            button.focus({ preventScroll: true });
            window.scrollTo({ top: scroll, behavior: "instant" });
          }}>
          <ScrollLock />
          <Dialog.Title className="sr-only">{writing ? "Postcard" : "Photo viewer"}</Dialog.Title>
          <header className={journal.header}>
            <nav aria-label={writing ? "Postcard" : "Photo viewer"} className={journal.nav}>
              <span className={journal.wordmark}>
                <Wordmark src={props.artwork.wordmark} inDialog />
              </span>
              {props.themeSwitch}
              <button type="button" ref={closeRef} className={styles.close}
                  aria-label={writing ? "Close postcard" : "Close photo viewer"} onClick={requestClose}>
                <Image unoptimized src={props.artwork.close.light} alt="" width={42} height={42} className={journal.light} />
                <Image unoptimized src={props.artwork.close.dark} alt="" width={40} height={40} className={journal.dark} />
              </button>
            </nav>
          </header>
          {writing
            ? <Postcard {...props} initial={initial} close={close} goHome={goHome} dismiss={dismiss} />
            : <ViewerPanel {...props} initial={initial} />}
        </Dialog.Content>
      </Dialog.Root>
    </ArchiveActions.Provider>
  );
}
