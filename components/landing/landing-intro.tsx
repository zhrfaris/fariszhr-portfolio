import styles from "./landing.module.css";

/** The mode's intro paragraph. Preserve line breaks from the profile. */
const LandingIntro = ({ text }: { text?: string | null }) =>
  text?.trim() ? <p className={styles.intro}>{text.trim()}</p> : null;

export const LandingContent = ({ children }: { children: React.ReactNode }) => (
  <div className={styles.content}>{children}</div>
);

export default LandingIntro;
