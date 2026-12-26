/* eslint-disable @next/next/no-img-element -- use the exact approved image bytes */
import type { CSSProperties } from "react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "The Studio — Faris Azhar" },
  alternates: { canonical: "/studio" },
};

function FooterArrow() {
  return (
    <svg
      className="footer-arrow"
      aria-hidden="true"
      focusable="false"
      width="24"
      height="24"
      viewBox="0 0 24 24"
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

export default function Page() {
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

      <div className="workbench">
        <div className="studio-composition">
          <main className="mat-frame">
            <div className="bento">
              <section className="about" aria-labelledby="hi">
                <div className="note">
                  <div className="binder" aria-hidden="true"></div>
                  <div className="note-top">
                    <div className="profile-identity">
                      <p className="role">
                        {"I’m Faris, Product Designer at "}
                        <img
                          className="gojek-wordmark"
                          src="/studio-assets/wordmark.webp"
                          alt="Gojek"
                        />
                      </p>
                    </div>
                    <div className="profile-statement">
                      <h1 id="hi">Humanizing technology through design.</h1>
                      <p className="bodycopy">
                        Design is a tool for Business to address Technological
                        disruption, therefore Design become the catalyst between
                        Business &amp; Technology
                      </p>
                    </div>
                  </div>
                  <a
                    className="experience-note"
                    href="/professional-experience"
                    aria-label="View my professional experience"
                  >
                    <span>More about my</span>
                    <strong>experience</strong>
                  </a>
                </div>
              </section>
              <div className="right">
                <a
                  className="folder resume-folder"
                  href="https://drive.google.com/file/d/1JIaVMd-xwIkeaMp9sI7065bCV-CLh3-b/view"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open Faris's résumé in Google Drive"
                >
                  <div className="folder-back" aria-hidden="true"></div>
                  <div className="resume-pages" aria-hidden="true">
                    <div className="resume-sheet rear rear-left"></div>
                    <div className="resume-sheet rear"></div>
                    <div className="resume-sheet primary">
                      <b>Muhammad Faris Azhar</b>
                      <small>Product Designer</small>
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
                <a
                  className="card card-main"
                  href="https://www.farisazhar.com/portfolios/one-booking-flow-every-delivery"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <div className="case-face">
                    <div className="case-head">
                      <span className="brand">Gojek</span>
                      <h2>One Booking Flow, Every Delivery</h2>
                      <p className="case-description">
                        Building a unified booking foundation across Gojek’s
                        delivery services.
                      </p>
                    </div>
                    <div className="art mpmd-custom">
                      <img
                        src="/studio-assets/booking.webp"
                        alt="Faris’s MPMD cover with delivery and route-map screens"
                      />
                    </div>
                  </div>
                </a>
                <article
                  className="card saved"
                  aria-label="Saved Address Standardization"
                >
                  <div className="case-face">
                    <div className="case-head">
                      <span className="brand">Gojek</span>
                      <h2>One Address, Every Service</h2>
                    </div>
                    <div className="art saved-custom">
                      <img
                        src="/studio-assets/address.webp"
                        alt="Faris’s Saved Address cover showing address details and location selection"
                      />
                    </div>
                  </div>
                </article>
                <a
                  className="card atlas"
                  href="https://www.farisazhar.com/portfolios/real-time-supply-and-demand-balancing-for-on-demand-services"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <div className="case-face">
                    <div className="case-head">
                      <span className="brand">Pinhome</span>
                      <h2>Spatial Operations Tool</h2>
                    </div>
                    <div className="art atlas-custom">
                      <img
                        src="/studio-assets/atlas.webp"
                        alt="Atlas desktop monitor showing service-provider supply and demand across Jakarta"
                      />
                    </div>
                  </div>
                </a>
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
                  href="/index-preview"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <strong>The Index</strong> <FooterArrow />
                </a>
              </p>
            </div>
            <nav className="contact-links" aria-label="Contact Faris">
              <a href="mailto:fariszhr.studio@gmail.com">
                {"Email "}
                <FooterArrow />
              </a>
              <a
                href="https://www.linkedin.com/in/fariszhr/"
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
    </div>
  );
}
