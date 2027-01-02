"use client";

import Image from "next/image";
import { type SyntheticEvent, useEffect, useRef, useState, type ReactNode } from "react";
import type { Journal, Plate } from "./photo-journal";
import type { storyArtwork } from "./story-image";
import j from "./journal.module.css";
import v from "./viewer.module.css";
import s from "./story.module.css";

type Props = {
  artwork: Journal["artwork"];
  photo: Plate;
  message: string;
  dark: boolean;
  themeSwitch: ReactNode;
  triggerClass: string;
};

function save(file: File) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(file);
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),60000);
}

function hideBrokenArtwork(event: SyntheticEvent<HTMLImageElement>) {
  event.currentTarget.dataset.failed = "true";
}

function Preview({ artwork, photo, message, dark, themeSwitch }: Props) {
  const [show,setShow] = useState(true);
  const [attempt,retry] = useState(0);
  const [ready,setReady] = useState<{ key: string; file: File }>();
  const [failed,setFailed] = useState(false);
  const [notice,setNotice] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const assets = useRef<ReturnType<typeof storyArtwork> | null>(null);
  // Switching either option invalidates the file synchronously, even if
  // an earlier toBlob callback is still outstanding.
  const key = [dark,show,attempt].join("-");
  const file = ready?.key === key ? ready.file : undefined;
  const sharing = useRef(false);

  useEffect(() => {
    let current = true;
    const target = canvas.current!;
    setReady(undefined);
    setNotice("");
    setFailed(false);
    async function render() {
      const {drawStory,storyArtwork} = await import("./story-image");
      if (!current) return;
      assets.current ??= storyArtwork(artwork,photo);
      const image = await drawStory(target,assets.current,dark,show ? message : null);
      if (current) setReady({key,file:image});
    }
    void render().catch(()=>{
      if (!current) return;
      assets.current = null;
      setFailed(true);
    });
    return () => { current = false; };
  },[artwork,photo,message,dark,show,key]);

  async function share() {
    if (!file || sharing.current) return;
    const data = {files:[file]};
    sharing.current = true;
    setNotice("");
    try {
      if (navigator.share && navigator.canShare?.(data)) await navigator.share(data);
      else {
        save(file);
        setNotice("Sharing unavailable. Saving image instead.");
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setNotice("Couldn’t share. Try Save image.");
      }
    } finally { sharing.current = false; }
  }

  return <>
    <div className={s.preview} aria-busy={!file && !failed}>
      <canvas key={key} ref={canvas} width={1080} height={1920} role="img"
        aria-label={show ? "Postcard with message" : "Photograph without message"} />
      {failed && <button onClick={()=>retry(n=>n+1)}>Couldn’t prepare image. <u>Try again</u></button>}
      <div className={s.top}>
        {themeSwitch}
        <button type="button" className={v.close + " " + s.close} aria-label="Close"
          onClick={event=>event.currentTarget.closest("dialog")?.close()}>
          {/* Keep a visible X beneath the opaque center of the themed artwork. */}
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14">
            <path d="M2.5 2.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <Image unoptimized loading="eager" onError={hideBrokenArtwork} src={artwork.close.light} alt="" width={42} height={42} className={j.light} />
          <Image unoptimized loading="eager" onError={hideBrokenArtwork} src={artwork.close.dark} alt="" width={40} height={40} className={j.dark} />
        </button>
      </div>
      <p role="status">{notice}</p>
    </div>
    <div className={s.controls}>
      <button type="button" role="switch" className={s.toggle} aria-checked={show} onClick={()=>setShow(!show)}>
        Show message<span aria-hidden="true"><i /></span>
      </button>
      <button type="button" className={s.save} disabled={!file} onClick={()=>file && save(file)}>
        <Image unoptimized src={artwork.download} alt="" width={13} height={13} />Save image
      </button>
      <button type="button" className={s.primary} onClick={share} disabled={!file}>Share Story</button>
    </div>
  </>;
}

export default function Story(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open,setOpen] = useState(false);
  return <>
    <button type="button" className={props.triggerClass+" "+s.primary} aria-haspopup="dialog"
      onClick={()=>{ setOpen(true); dialog.current?.showModal(); }}>Share to Story</button>
    <dialog className={s.story} ref={dialog} aria-label="Story preview" onClose={()=>setOpen(false)}>
      {open && <Preview {...props} />}
    </dialog>
  </>;
}
