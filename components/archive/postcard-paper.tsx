import Image from "next/image";
import type { Journal, Plate } from "./photo-journal";
import { Photograph } from "./photograph";
import { tuckPrint } from "./postcard-motion";
import s from "./postcard.module.css";

type Paper = { art: Journal["artwork"]["postcard"]; photo: Plate };

export function Stock({ src }: { src: string }) {
  return <Image className={s.stock} unoptimized loading="eager" src={src} alt="" width={1} height={1} />;
}

export function Seal({ photo }: { photo: Plate }) {
  return (
    <Image className={s.seal} unoptimized loading="eager" width={254} height={222}
      src={photo.chapter.seal} alt={photo.chapter.name} />
  );
}

export function Print({ art, photo }: Paper) {
  return (
    <>
      <Stock src={art.paper} />
      <Photograph className={s.picture} photo={photo} slot="card" priority="high" />
    </>
  );
}

export function Letterhead({ art, photo }: Paper) {
  return (
    <>
      <Stock src={art.paper} />
      <Stock src={art.stock} />
      <Image className={s.letterhead} unoptimized src={art.letterhead} width={110} height={12} alt="POST CARD" />
      <Seal photo={photo} />
    </>
  );
}

export function revealCard(front: HTMLElement, back: HTMLElement | null, from: DOMRect, mailbox?: HTMLElement | null) {
  const animation = front.offsetWidth ? tuckPrint(front, from) : undefined;
  const mobile = matchMedia("(max-width: 650px)").matches;
  const enter = { duration: 490, easing: "cubic-bezier(.52,0,.19,1)" };
  const unfold = back?.animate([
    { transform: mobile ? "translateY(100vh)" : "translateX(50vw) scale(2.16)" },
    { transform: "none" },
  ], enter);
  const rise = mailbox?.animate([
    { translate: "0 65%" }, { translate: "0 0" },
  ], enter);
  return () => { animation?.cancel(); unfold?.cancel(); rise?.cancel(); };
}
