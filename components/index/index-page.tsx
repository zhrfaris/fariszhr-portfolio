/* eslint-disable @next/next/no-img-element -- local sprite sheets and SVG cutouts have explicit dimensions */
import type { CSSProperties } from "react";
import Link from "next/link";
import localFont from "next/font/local";
import { routes } from "@/content/routes";
import { heroDevices } from "./assets";
import styles from "./index.module.css";

const geist = localFont({
  src: "../../app/fonts/GeistVF.woff",
  variable: "--index-geist",
  weight: "100 900",
  display: "swap",
});

const destinations = [
  { id: "studio", title: "The Studio", lines: ["Selected product design work", "and detailed case studies."], href: routes.studio, sprite: 0 },
  { id: "archive", title: "The Archive", lines: ["Film photography and visual", "journals, including photo zines."], href: routes.archive, sprite: 1 },
  { id: "lab", title: "The Laboratory", lines: ["Hands-on creative experiments", "and interactive prototypes."], href: routes.lab, sprite: 2 },
] as const;
type Destination = (typeof destinations)[number];
const asset = (name: string) => `/index-assets/${name}.webp`;
const custom = (values: Record<string, string | number>) => values as CSSProperties;

function HeroArtwork() {
  return (
    <div className={styles.heroVisual} role="img" aria-label="Film module, rotary controller, camera, keypad, oscilloscope and circuit board arranged diagonally on a cutting mat.">
      <div className={styles.heroMat}>
        <div className={styles.matPlane}>
          <div className={styles.matRuler}>
            {Array.from({ length: 20 }, (_, i) => <span key={i}>{String(i * 10).padStart(2, "0")}</span>)}
          </div>
        </div>
      </div>
      <div className={styles.heroArt}>
        <div className={styles.ground}>
          {heroDevices.map((device, i) => (
            <i className={styles.footprint} key={device.id}
              style={custom({ "--x": `${17.57 + i * 13.45}%`, "--y": `${93.964 - i * 13.45}%` })} />
          ))}
        </div>
        {heroDevices.map((device) => {
          const geometry = custom({ "--x": device.x, "--y": device.y, "--layer": device.layer });
          const clipId = `index-cut-${device.id}`;
          return device.clip ? (
            <svg key={device.id} viewBox="0 0 350 350" className={styles.device} style={geometry}>
              <defs><clipPath id={clipId}><path d={device.clip} /></clipPath></defs>
              <image href={asset(device.id)} width="350" height="350" clipPath={`url(#${clipId})`} />
            </svg>
          ) : (
            <img key={device.id} className={styles.device} style={geometry} src={asset(device.id)}
              alt="" width={700} height={700} decoding="async" />
          );
        })}
      </div>
    </div>
  );
}

function DestinationCard({ destination }: { destination: Destination }) {
  const { id, title, lines, sprite, href } = destination;
  const cutoffs = id === "studio" ? ["75.14%", "41.16%", "20.58%"] :
    id === "archive" ? ["75.41%", "38.67%", "20.17%"] : ["66%", "43.51%", "23.76%"];
  return (
    <Link prefetch={false} href={href} className={styles.card}>
      <span className={styles.face}>
        <span className={styles.stage} aria-hidden="true">
          <span className={styles.object} style={custom({
            "--sprite-offset": `-${sprite * 100}%`, "--sprite-position": `${sprite * 50}%`,
            "--b1": cutoffs[0], "--b2": cutoffs[1], "--b3": cutoffs[2],
          })}>
            <span className={styles.sprite}>
              <img src={asset("assembled-sheet")} className={styles.assembledSheet} width={2172} height={724} alt="" />
            </span>
            <span className={styles.exploded}>
              {[styles.p1, styles.p2, styles.p3, styles.p4].map((part) => (
                <span className={`${styles.part} ${part}`} key={part} />
              ))}
            </span>
          </span>
        </span>
        <span className={styles.info}>
          <span className={styles.title}>{title}</span>
          <span className={styles.desc}>{lines[0]}<br />{lines[1]}</span>
          <span className={styles.action}>Visit<i className={styles.arrow} /></span>
        </span>
      </span>
    </Link>
  );
}

export default function IndexPage() {
  return (
    <div className={`${styles.root} ${geist.variable}`}>
      <section className={styles.heroBand} aria-labelledby="index-heading">
        <div className={styles.bandInner}>
          <header className={styles.siteHeader}>The Index</header>
          <div className={styles.hero}>
            <h1 id="index-heading">Design, photography,<br />and experiments.</h1>
            <p>I’m <strong>Faris Azhar</strong>, a product designer at Gojek. I design mapping experiences, shoot on film, and build experiments.</p>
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
    </div>
  );
}
