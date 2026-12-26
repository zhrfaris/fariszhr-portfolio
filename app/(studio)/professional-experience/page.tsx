/* eslint-disable @next/next/no-img-element -- use the exact approved image bytes */
import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Stickers } from "@/components/studio/stickers";
import { jobs } from "@/components/studio/jobs";
import { Showcase } from "@/components/studio/showcase";
export const metadata: Metadata = {
  title: { absolute: "Professional experience — Faris Azhar" },
  alternates: { canonical: "/professional-experience" },
};
export default function Page() {
  return (
    <section
      id="experience"
      className="experience-page"
      aria-labelledby="experience-title"
    >
      <div className="experience-mat">
        <div className="mat-markings" aria-hidden="true">
          <div className="angle-arc"></div>
          <span
            className="angle-line"
            style={{ "--angle": "-30deg" } as CSSProperties}
          ></span>
          <span
            className="angle-line"
            style={{ "--angle": "-45deg" } as CSSProperties}
          ></span>
        </div>
        <div
          className="experience-stickers"
          aria-label="Companies I have worked with"
        >
          <div className="experience-sticker-track">
            <Stickers />
            <Stickers repeat />
          </div>
        </div>

        <div className="experience-hero-copy">
          <p className="experience-identity">
            Muhammad Faris Azhar · Product Designer
          </p>
          <h1 id="experience-title">
            {"Professional "}
            <span className="experience-title-mark">experience</span>
          </h1>
          <p className="experience-hero-desc">
            Every experience brings a different perspective on how design can
            make technology more human.
          </p>
          <nav
            className="experience-nav experience-hero-actions"
            aria-label="Experience navigation"
          >
            <a className="experience-back" href="/studio">
              Back to home
            </a>
            <a
              className="experience-cv"
              href="https://drive.google.com/uc?export=download&amp;id=1JIaVMd-xwIekaMp9sI7065bCV-CLh3-b"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="experience-cv-face">
                <img
                  className="experience-cv-icon"
                  src="/studio-assets/download.svg"
                  alt=""
                  aria-hidden="true"
                />
                Download resume
              </span>
            </a>
          </nav>
        </div>
      </div>
      <div className="experience-paper">
        <div className="experience-shell">
          <div className="experience-list">
            {jobs.map((job) => (
              <article key={job.company}>
                <time>{job.date}</time>
                <div className="experience-job">
                  <h2>{job.company}</h2>
                  <p className="job-role">{job.role}</p>
                  <p className="job-description">{job.description}</p>
                  <Showcase job={job} />
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
