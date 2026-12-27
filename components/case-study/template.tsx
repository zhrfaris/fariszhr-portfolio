/* eslint-disable @next/next/no-img-element -- serve the original protected bytes */
import { Fragment } from "react";
import DOMPurify from "isomorphic-dompurify";
import type { PostSection } from "@prisma/client";
import type { Artwork, CaseStudy, Copy, Demo } from "./types";
import { DashboardMotion, Walkthrough } from "./motion";
import Progression from "./progression";
import "./case-study.css";
import "./variants.css";

interface Props {
  study: CaseStudy;
  sections: PostSection[];
  editor?: boolean;
}

export default function CaseStudyTemplate({ study, sections, editor }: Props) {
  const asset = (file: string) =>
    "/case-art/" + study.slug + (editor ? "/editor/" : "/") + file;

  // Explicit section titles opt in to a copy slot. Existing CMS sections
  // keep their legacy meaning (including the locked page's teaser).
  function copy({ slot, html }: Copy) {
    const section = sections.find((s) => s.title.trim() === "Case: " + slot);
    const override = section?.contents
      .map((c) => c.content)
      .join("")
      .trim();
    return {
      __html: override
        ? DOMPurify.sanitize(override, {
            ALLOWED_TAGS: ["p", "ul", "li", "strong", "em", "br"],
            ALLOWED_ATTR: [],
            ALLOW_DATA_ATTR: false,
            ALLOW_ARIA_ATTR: false,
          })
        : html,
    };
  }

  function imageTag(image: Artwork, hidden = false) {
    return (
      <img
        width={image.width}
        height={image.height}
        src={asset(image.file)}
        loading="lazy"
        decoding="async"
        alt={hidden ? "" : image.alt}
      />
    );
  }

  function figure(image: Artwork, variant: string) {
    return (
      <figure className={("visual " + variant).trim()}>
        <div className="image-frame">
          {variant === "split-comparison" ? (
            <>
              <picture>{imageTag(image)}</picture>
              <picture>{imageTag(image, true)}</picture>
            </>
          ) : (
            imageTag(image)
          )}
        </div>
      </figure>
    );
  }

  function demo({ image, id, label }: Demo, embedded = false) {
    return (
      <figure
        className={embedded ? "atlas-flow" : "visual atlas-flow"}
        id={"demo-" + id}
        data-atlas-demo={id}
        aria-label={label}
      >
        <img
          className="atlas-fallback"
          width={image.width}
          height={image.height}
          loading="lazy"
          decoding="async"
          src={asset(image.file)}
          alt={image.alt}
        />
        <div className="atlas-mount" />
        <dialog aria-label={label} />
      </figure>
    );
  }

  function blocks(
    items: CaseStudy["chapters"][number]["blocks"],
  ): React.ReactNode {
    return items.map((item, i) => {
      switch (item.kind) {
        case "split":
          return (
            <div key={i} className="split">
              {blocks(item.blocks)}
            </div>
          );
        case "video":
          return (
            <figure key={i} className="visual walkthrough">
              <div className="image-frame motion-stage">
                <Walkthrough
                  width={item.width}
                  height={item.height}
                  alt={item.alt}
                  poster={asset(item.poster)}
                  src={asset(item.file)}
                />
                <div className="motion-stills">
                  <picture>{imageTag(item.storyboard)}</picture>
                </div>
              </div>
              <figcaption>{item.caption}</figcaption>
            </figure>
          );
        case "demo":
          return <Fragment key={i}>{demo(item)}</Fragment>;
        case "story":
        case "findings":
          if (item.features?.length)
            return (
              <div key={i} className="story">
                <div
                  className="case-copy"
                  dangerouslySetInnerHTML={copy(item)}
                />
                {item.features.map((feature) => (
                  <div key={feature.slot} className="feature">
                    <div
                      className="case-copy"
                      dangerouslySetInnerHTML={copy(feature)}
                    />
                    {demo(feature.demo, true)}
                  </div>
                ))}
              </div>
            );
          return (
            <div
              key={i}
              className={item.kind === "story" ? "story" : "finding-list"}
              dangerouslySetInnerHTML={copy(item)}
            />
          );
        case "figure":
          return (
            <Fragment key={i}>{figure(item.image, item.variant)}</Fragment>
          );
        case "principle":
          return (
            <div
              key={i}
              className="principle"
              id={item.number ? "principle-" + item.number : undefined}
            >
              <div className="principle-copy">
                <h3>
                  {item.number ? (
                    <>
                      <span>{item.number + "."}</span>
                      {" " + item.title}
                    </>
                  ) : (
                    item.title
                  )}
                </h3>
                <div
                  className="principle-text"
                  dangerouslySetInnerHTML={copy(item.copy)}
                />
              </div>
              {item.image && figure(item.image, item.variant)}
              {item.decision && (
                <div
                  className="decision"
                  dangerouslySetInnerHTML={copy(item.decision)}
                />
              )}
            </div>
          );
        case "closing":
          return (
            <blockquote key={i} className="closing-statement">
              <p className="closing-intro">{item.intro}</p>
              <p className="closing-key">{item.key}</p>
              <p className="closing-support">{item.support}</p>
            </blockquote>
          );
      }
    });
  }
  return (
    <div className="case-study" data-study={study.directory}>
      {study.player && (
        <>
          <link
            rel="stylesheet"
            href={asset(study.player.style)}
            precedence="motion"
          />
          <DashboardMotion src={asset(study.player.module)} />
        </>
      )}
      <header className="site-head" id="live-style-header">
        <nav className="header-back" aria-label="Studio">
          <a className="back" href="/studio">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m12 19-7-7 7-7M5 12h14" />
            </svg>
            <span>Back to home</span>
          </a>
        </nav>
      </header>
      <main className="body-wrap" id="top">
        <div className="hero-art case-banner">
          <img
            width={study.banner.width}
            height={study.banner.height}
            src={asset(study.banner.file)}
            alt={study.banner.alt}
          />
        </div>
        <div className="case-surface">
          <section className="hero" aria-labelledby="case-title">
            <div className="hero-summary">
              <div className="hero-copy">
                <div className="provenance">
                  <img
                    className="logo"
                    src={asset(study.logo.file)}
                    alt={study.logo.alt}
                  />
                  <span>{study.category}</span>
                </div>
                <h1 id="case-title">
                  {study.title.map((line, i) => (
                    <Fragment key={i}>
                      {i > 0 && <br />}
                      {line}
                    </Fragment>
                  ))}
                </h1>
                <p className="subtitle">{study.subtitle}</p>
              </div>
              <dl className="metadata">
                {study.metadata.map(({ label, value }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
          <div className="layout">
            <Progression
              links={study.chapters.map(({ id, label }) => ({ id, label }))}
            />
            <article className="article">
              {study.chapters.map((c) => (
                <section
                  key={c.id}
                  className={("chapter " + c.variant).trim()}
                  id={c.id}
                  data-nav-label={c.label}
                >
                  <header className="chapter-head">
                    <h2>{c.heading}</h2>
                  </header>
                  {blocks(c.blocks)}
                </section>
              ))}
            </article>
          </div>
        </div>
      </main>
    </div>
  );
}
