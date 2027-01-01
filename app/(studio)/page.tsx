/* eslint-disable @next/next/no-img-element -- use the exact approved image bytes */
import { ProfileClip } from "@/components/studio/profile-clip";
import { Pegboard } from "@/components/studio/pegboard";
import { HomeGhosts } from "@/components/studio/paper-ghosts";
import { ThemePicker } from "@/components/studio/theme";
import StickyNotes from "@/components/studio/sticky-notes";
import type { CSSProperties } from "react";
import { profile } from "@/content/profile";
import { publishedStudies, studyPath } from "@/content/portfolio";
import { routes } from "@/content/routes";
import Link from "next/link";

export { studioMetadata as metadata } from "@/content/seo";

function FooterArrow() {
  return (
    <svg
      className="footer-arrow"
      aria-hidden="true"
      focusable="false"
      width="24"
      height="24"
      viewBox="4 4 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path
        d="M7 17L17 7"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
      <path
        d="M7 7H17V17"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
    </svg>
  );
}

function Workbench() {
  return (
    <div className="studio-preview">
      <div className="mat-markings" aria-hidden="true">
        <div className="angle-arc"></div>
        <span
          className="angle-line"
          style={{ "--angle": "-15deg" } as CSSProperties}
        ></span>
        <span
          className="angle-line"
          style={{ "--angle": "-30deg" } as CSSProperties}
        ></span>
        <span
          className="angle-line"
          style={{ "--angle": "-45deg" } as CSSProperties}
        ></span>
        <span
          className="angle-line"
          style={{ "--angle": "-60deg" } as CSSProperties}
        ></span>
      </div>

      <div className="studio-cork ghost-board" aria-hidden="true"><HomeGhosts /></div>
      <Pegboard />
      <div className="studio-lamp" aria-hidden="true" />
      <div className="workbench">
        <div className="studio-composition">
          <main className="mat-frame">
            <div className="bento">
              <section className="about" aria-labelledby="hi">
                <div className="note">
                  <ProfileClip />
                  <div className="note-top">
                    <div className="profile-identity">
                      <p className="role">
                        {profile.introduction}
                        <img
                          className="gojek-wordmark"
                          src="/studio-assets/wordmark.webp"
                          alt="Gojek"
                        />
                      </p>
                    </div>
                    <div className="profile-statement">
                      <h1 id="hi">{profile.statement}</h1>
                      <p className="bodycopy">{profile.body}</p>
                    </div>
                  </div>
                  <Link
                    className="experience-note"
                    href={routes.experience}
                    aria-label="View my professional experience"
                  >
                    <span>More about my</span>
                    <strong>experience</strong>
                  </Link>
                </div>
              </section>
              <div className="right">
                <a
                  className="folder resume-folder"
                  href={profile.cv_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Faris's résumé in Google Drive"
                >
                  <div className="folder-back" aria-hidden="true"></div>
                  <div className="resume-pages" aria-hidden="true">
                    <div className="resume-sheet rear rear-left"></div>
                    <div className="resume-sheet rear"></div>
                    <div className="resume-sheet primary">
                      <b>{profile.name}</b>
                      <small>{profile.role}</small>
                      <hr />
                      <span>Experience</span>
                      <i></i>
                      <i></i>
                      <i></i>
                      <span>Education</span>
                      <i></i>
                      <i></i>
                    </div>
                  </div>
                  <div className="front">
                    <div>
                      <strong>Résumé</strong>
                      <small>Open CV</small>
                    </div>
                  </div>
                </a>
                {publishedStudies.map((study) => study.studio && (
                  <Link
                    key={study.slug}
                    href={studyPath(study)}
                    prefetch={false}
                    className={`card ${study.studio.card}`}
                    aria-label={study.studio.label}
                  >
                    <div className="case-face">
                      <div className="case-head">
                        <span className="brand">{study.brand}</span>
                        <h2>{study.title}</h2>
                        {study.teaser && <p className="case-description">{study.teaser}</p>}
                      </div>
                      <div className={`art ${study.studio.art}`}>
                        <img src={study.cover.src} alt={study.cover.alt} />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </main>
          <footer className="studio-footer">
            <div className="footer-intro">
              <p>
                {
                  "Also visit my collection of other design, photography and creative experiments at "
                }
                <a
                  href={routes.index}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <strong>The Index</strong> <FooterArrow />
                </a>
              </p>
            </div>
            <nav className="contact-links" aria-label="Contact Faris">
              <a href={`mailto:${profile.email}`}>
                {"Email "}
                <FooterArrow />
              </a>
              <a
                href={profile.linkedin_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {"LinkedIn "}
                <FooterArrow />
              </a>
            </nav>
          </footer>
        </div>
      </div>
      <StickyNotes />
    </div>
  );
}

export default function Page() {
  return (
    <>
      <Workbench />
      <ThemePicker location="home" />
    </>
  );
}
