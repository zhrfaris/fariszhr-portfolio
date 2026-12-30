import Image from "next/image";
import type { Plate } from "./photo-journal";

const viewerSizes = [
  "(max-width: 650px) and (max-height: 580px) min(100vw - 72px, 150dvh - 327px)",
  "(max-width: 650px) min(100vw - 72px, 150dvh - 480px)",
  "(max-height: 690px) min(1080px, 100vw - 88px, 150dvh - 244.5px)",
  "min(1080px, 100vw - 88px, 150dvh - 339px)",
].join(", ");

const photoSizes = {
  journal: [
    "(max-width: 345px) calc(100vw - 32px)",
    "(max-width: 650px) calc(100vw - 48px)",
    "(max-width: 960px) calc(46vw - 14px)",
    "min(570px, 50vw - clamp(40px, 23vw - 195px, 136px) - 14px)",
  ].join(", "),
  viewer: viewerSizes,
  contact: [
    "(max-width: 650px) min(144.1px, 41.75vw - 20px)",
    "min(159.1px, 11.56vw, (100dvh - clamp(144px, 50dvh - 144px, 240px)) * 159.1 / 784)",
  ].join(", "),
  card: [
    "(max-width: 650px) 251.48px",
    "(max-height: 510px) min(42.22vw - 11.93px, (100dvh - 68px - clamp(0px, 100dvh - 394px, 44px)) * 480 / 709)",
    "min(480px, 42.22vw - 11.93px, (100dvh - clamp(48px, 100dvh - 625px, 88px) - 20px - clamp(44px, 10dvh - 8px, 66px)) * 480 / 709)",
  ].join(", "),
  selected: [
    "(max-width: 650px) min(317px, 91.78vw - 44px)",
    "min(1036px, 75.26vw, (100dvh - clamp(144px, 50dvh - 144px, 240px)) * 1.3206)",
  ].join(", "),
};

type Props = {
  photo: Plate;
  slot: keyof typeof photoSizes;
  priority?: "high" | "low";
  className?: string;
  decorative?: boolean;
};

export function Photograph({ photo, slot, priority, className, decorative }: Props) {
  const { image, viewerImage, sources } = photo;
  const alt = decorative ? "" : photo.alt;
  const large = slot === "viewer" || slot === "card" || slot === "selected";
  const fallback = (large && viewerImage) || image;
  const eager = !!priority;
  const common = {
    className, draggable: false, fetchPriority: priority,
    loading: eager ? "eager" as const : "lazy" as const,
  };

  if (!sources?.length) {
    return <Image unoptimized alt={alt} {...common} src={fallback.img_url}
      width={fallback.img_width} height={fallback.img_height} />;
  }

  // Pre-encoded variants are already cropped. Avoid a second optimizer pass.
  // A detached lazy image with sizes="auto" can resolve to the full viewport.
  // Keep the contact sheet's slot width stable when the picker unmounts.
  const sizes = !eager && slot === "journal" ? "auto, " + photoSizes[slot] : photoSizes[slot];
  const srcSet = sources.map(src => `${src.img_url} ${src.img_width}w`).join(", ");
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img alt={alt} {...common} decoding="async" width={sources[0].img_width} height={sources[0].img_height}
      sizes={sizes} srcSet={srcSet} src={sources[0].img_url} />
  );
}
