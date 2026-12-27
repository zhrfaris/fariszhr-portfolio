import Image from "next/image";
import { profile } from "@/content/profile";
import type { StudyEntry } from "@/content/portfolio";
import Header from "@/components/layouts/header";
import LenisProvider from "@/components/utils/providers/lenis-provider";
import PasscodeForm from "./passcode-form";
import {
  COVER_WRAPPER_BASE, COVER_INNER, COVER_HIDDEN_MOBILE, COVER_IMAGE,
  CONTENT_OFFSET_MOBILE, DETAIL_COLUMN, DETAIL_TITLE, FIRST_SECTION,
} from "./portfolio-styles";

// Only the public card fields are accessible in this view.
export default function LockedStudy({ entry }: { entry: StudyEntry }) {
  return (
    <LenisProvider>
      <main>
        <Header />
        <div className="relative">
          <div className={`${COVER_WRAPPER_BASE} flex flex-col justify-end ${COVER_HIDDEN_MOBILE}`}>
            <div className={COVER_INNER}>
              <Image alt={entry.cover.alt} src={entry.cover.src} fill className={COVER_IMAGE} />
            </div>
          </div>
          <div className={`px-6 pb-24 ${CONTENT_OFFSET_MOBILE}`}>
            <div className={DETAIL_COLUMN}>
              <h2 className={DETAIL_TITLE}>{entry.title}</h2>
              {entry.teaser && <p>{entry.teaser}</p>}
              <div className={`relative flex justify-center ${FIRST_SECTION}`}>
                <div className="w-full md:max-w-[440px]">
                  <PasscodeForm slug={entry.slug} email={profile.email} startAtTop />
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </LenisProvider>
  );
}
