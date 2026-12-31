/* eslint-disable @next/next/no-img-element -- registered transparent frames with explicit dimensions */
import type { CSSProperties } from "react";
import Link from "next/link";
import { geist } from "./font";
import { routes } from "@/content/routes";
import { artwork, heroDevices, period } from "./assets";
import { IndexMotion } from "./index-motion";
import styles from "./index.module.css";

const destinations = [
  { id: "studio", title: "The Studio", lines: ["Selected product design work", "and detailed case studies."], href: routes.studio },
  { id: "archive", title: "The Archive", lines: ["Film photography and visual", "journals, including photo zines."], href: routes.archive },
  { id: "lab", title: "The Laboratory", lines: ["Hands-on creative experiments", "and interactive prototypes."], href: routes.lab },
] as const;
type Destination = (typeof destinations)[number];
const custom = (values: Record<string, string | number>) => values as CSSProperties;

function HeroArtwork() {
  return (
    <div className={styles.heroVisual} role="group" aria-label="Film module, rotary controller, camera, keypad, oscilloscope and circuit board arranged diagonally on a cutting mat.">
      <div className={styles.heroMat}>
        <div className={styles.matPlane}>
          <div className={styles.matRuler}>
            {Array.from({ length: 20 }, (_, i) => <span key={i}>{String(i * 10).padStart(2, "0")}</span>)}
          </div>
        </div>
      </div>
      <button type="button" className={styles.heroArt} data-hero
        aria-label="Explore devices. Use the arrow keys to select, Enter to pause or resume, Escape to close."
        aria-pressed="false">
        <span className={styles.track} data-track aria-hidden="true">
          {[0, 1].map((strip) => heroDevices.map(({ id, x, y }, i) => (
            <span className={styles.device} data-device={id} key={strip + id}
              style={custom({
                "--x": `${x + strip * period}%`, "--y": `${y - strip * period}%`,
                "--layer": (2 - strip) * heroDevices.length - i,
              })}>
              <span className={styles.frame} data-frame={id}>
                <picture>
                  <source media="(any-hover: hover) and (prefers-reduced-motion: no-preference)"
                    srcSet={`/index-assets/hover/${id}.webp`} />
                  <img src={artwork(id)} width={id === "camera" ? 576 : 608}
                    height={id === "camera" ? 576 : 608} alt="" decoding="async"
                    fetchPriority={id === "camera" || id === "keypad" ? "high" : "auto"} />
                </picture>
              </span>
            </span>
          )))}
        </span>
      </button>
    </div>
  );
}

function DestinationCard({ destination }: { destination: Destination }) {
  const { id, title, lines, href } = destination;
  return (
    <Link prefetch={false} href={href} className={styles.card}>
      <span className={styles.face}>
        <span className={styles.stage} aria-hidden="true">
          <span className={styles.object} data-frame={id}>
            <picture>
              <source media="(width > 740px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)"
                srcSet={`/index-assets/hover/${id}.webp`} />
              <img src={artwork(id)} width={408} height={408} decoding="async" alt="" />
            </picture>
          </span>
        </span>
        <span className={styles.info}>
          <span data-title className={styles.title}>{title}</span>
          <span className={styles.desc}>{lines[0]}{" "}<br />{lines[1]}</span>
          <span className={styles.action}>Visit<i className={styles.arrow} /></span>
        </span>
      </span>
    </Link>
  );
}

export default function IndexPage() {
  return (
    <IndexMotion className={`${styles.root} ${geist.variable}`}>
      {/* Warm the small offline diagram while the directory is reachable. */}
      <img hidden fetchPriority="low" src="/index-assets/v1/waveform-open.webp" alt="" />
      <section className={styles.heroBand} aria-labelledby="index-heading">
        <div className={styles.bandInner}>
          <header className={styles.siteHeader}><span>The Index</span></header>
          <div className={styles.hero}>
            <h1 id="index-heading">Design, photography,<br />and experiments.</h1>
            <p>I’m <strong>Faris Azhar</strong>. This is a small corner of the internet where I keep my work, interests, and ongoing explorations.</p>
          </div>
          <HeroArtwork />
        </div>
      </section>
      <section className={styles.cardBand}>
        <div className={styles.bandInner}>
          <nav className={styles.modules} aria-label="Explore work">
            {destinations.map((destination) => <DestinationCard key={destination.id} destination={destination} />)}
          </nav>
        </div>
      </section>
    </IndexMotion>
  );
}
