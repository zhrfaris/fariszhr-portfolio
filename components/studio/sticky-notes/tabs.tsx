import styles from "./notes.module.css";

type TabsProps = { write: () => void; browse?: () => void };

export function Tabs({ write, browse }: TabsProps) {
  const backing = <span className={styles.backing}>{browse && "View all notes"}</span>;
  return (
    <div className={styles.dock}>
      <div className={styles.tabs}>
        {browse ? (
          <button type="button" className={styles.browse} onClick={browse}>{backing}</button>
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
