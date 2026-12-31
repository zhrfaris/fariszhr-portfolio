"use client";

/* eslint-disable @next/next/no-img-element -- original transparent open states */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { routes } from "@/content/routes";
import { cuts } from "./hover-parts";
import { geist } from "./font";
import styles from "./navigation.module.css";

const messages = {
  lab: ["Assembling", "The Laboratory.", "I’m putting together a collection of hands-on experiments and interactive prototypes."],
  offline: ["You’re", "offline.", "Check your internet connection,\nthen try loading this page again."],
  403: ["Access", "denied.", "You don’t have permission to open this page.\nYou can still explore my public work."],
  404: ["This page", "is missing.", "The link may be out of date,\nor the page may have moved."],
  429: ["Too many", "requests.", "Too many requests arrived at once.\nPlease wait a moment before trying again."],
  500: ["Something", "went wrong.", "A server error stopped this page from loading.\nPlease try again in a moment."],
  503: ["Temporarily", "unavailable.", "The site can’t load this page right now.\nPlease try again in a few minutes."],
};
export type Failure = Exclude<keyof typeof messages, "lab">;
const devices = {
  lab: "lab", offline: "waveform", 403: "keypad", 404: "film",
  429: "rotary", 500: "pcb", 503: "studio",
} as const;
const labels = {
  film: ["Film gate", "Amber display", "Control board", "Base plate"],
  keypad: ["Rear cover", "Key assembly", "Switch matrix", "Contact tray"],
  rotary: ["Smoked cover", "Dial assembly", "Encoder board", "Ground tray"],
  pcb: ["Shield cap", "Circuit board", "Front housing", "Terminal base"],
  studio: ["Hood", "CRT display", "Logic board", "Keyboard"],
  waveform: ["Control deck", "Scope display", "Signal board", "Base plate"],
  lab: ["Display", "Controls", "Circuit board", "Base plate"],
};

export function IndexResult({ code = "lab", retry }: { code?: keyof typeof messages; retry?: () => void }) {
  const router = useRouter();
  const visual = devices[code];
  const canRetry = code === "offline" || code === 500 || code === 503;
  const [first, second, description] = messages[code];
  function back() {
    if (retry || history.state?.fromIndex) router.back();
    else router.push(routes.index);
  }
  return <article className={`${geist.variable} ${styles.result}`}>
    <header><button onClick={back}>The Index</button>
      <span>{code === "lab" ? "Work in progress" : code === "offline" ? "Offline" : `Error ${code}`}</span>
    </header>
    <div>
      <h1>{first}<br />{second}</h1>
      <p>{description}</p>
      {canRetry && <button onClick={retry}>Try again</button>}
      {!canRetry ? <Link href={routes.index} onNavigate={(e) => {
        if (retry || history.state?.fromIndex) {
          e.preventDefault();
          back();
        }
      }}>←　Back to The Index</Link> : code !== "offline" &&
        <button className={styles.quiet} onClick={back}>Back to The Index</button>}
    </div>
    <div className={styles.figure} aria-hidden="true">
      <img src={`/index-assets/results/${visual}.webp`} width="1080" height="1080" alt="" />
      {labels[visual].map((label, i) => {
        // PCB drawing order differs from its top-to-bottom label order.
        const [, y, height] = cuts[visual][visual === "pcb" ? [0, 2, 1, 3][i] : i];
        return <span key={label} style={{ top: `${(y + height / 2) / 4.48}%` }}>
          <small>0{i + 1}</small>{label}
        </span>;
      })}
    </div>
  </article>;
}
