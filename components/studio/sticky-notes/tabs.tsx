import { useEffect, useState } from "react";
import styles from "./notes.module.css";

type TabsProps = { write: () => void; loading?: boolean; browse?: () => void };

export function Tabs({ write, browse, loading }: TabsProps) {
  const [showLoading, setShowLoading] = useState(false);
  useEffect(() => {
    if (!loading) {
      setShowLoading(false);
      return;
    }
    const timer = window.setTimeout(() => setShowLoading(true), 150);
    return () => window.clearTimeout(timer);
  }, [loading]);
  const backing = <span className={styles.backing}>{browse && (loading && showLoading ? "Loading…" : "View all notes")}</span>;
  return (
    <div className={styles.dock}>
      <div className={styles.tabs}>
        {browse ? (
          <button type="button" className={styles.browse} aria-busy={loading} onClick={browse}>{backing}</button>
        ) : (
          <div className={styles.browse} aria-hidden="true">{backing}</div>
        )}
        <button type="button" className={styles.write} onClick={write}>
          <span>Leave me a note</span>
        </button>
      </div>
    </div>
  );
}
