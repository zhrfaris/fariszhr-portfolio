import styles from "./notes.module.css";

export const noteLabel = "Leave me a note";

type TabsProps = { write: (trigger: HTMLButtonElement) => void; loading?: boolean; browse?: () => void };

export function Tabs({ write, browse, loading }: TabsProps) {
  const backing = <span className={styles.backing}>{browse && (loading ? "Loading…" : "View all notes")}</span>;
  return (
    <div className={styles.dock}>
      <div className={styles.tabs}>
        {browse ? (
          <button type="button" className={styles.browse} aria-busy={loading} onClick={browse}>{backing}</button>
        ) : (
          <div className={styles.browse} aria-hidden="true">{backing}</div>
        )}
        <button type="button" className={styles.write}
          onPointerMove={event => { delete event.currentTarget.dataset.resting; }}
          onPointerDown={event => { delete event.currentTarget.dataset.resting; }}
          onClick={event => write(event.currentTarget)}>
          <span>{noteLabel}</span>
        </button>
      </div>
    </div>
  );
}
