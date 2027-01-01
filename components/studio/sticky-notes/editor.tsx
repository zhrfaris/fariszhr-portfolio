import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MutableRefObject } from "react";
import { count, duplicateText, limit, MESSAGE_LIMIT, type Note } from "./model";
import { paperMotion } from "./editor-motion";
import { noteLabel } from "./tabs";
import styles from "./notes.module.css";

export type SendFailure = "failed" | { until: number; duplicate: string | null } | null;

function useCountdown(until: number) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!until) return;
    let timer: number;
    function tick() {
      const time = Date.now();
      setNow(time);
      if (time < until) timer = window.setTimeout(tick, Math.min(1000, until - time));
    }
    tick();
    return () => clearTimeout(timer);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

function Feedback({ failure, seconds }: { failure: NonNullable<SendFailure>; seconds: number }) {
  const wait = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const label = failure === "failed" ? "Couldn’t send your note. Try again."
    : seconds <= 0 ? "You can try again now."
    : failure.duplicate ? "You’ve already sent this note." : "Please wait " + wait + " before sending.";
  return <span className={styles.feedback} role="status">{label}</span>;
}

type Props = {
  sending: boolean;
  failure: SendFailure;
  onAttach: (note: Note) => void;
  onClose: () => void;
  onCancelSend: () => void;
  draft: MutableRefObject<Note>;
  trigger: HTMLButtonElement;
};

export function Editor({ sending, failure, onAttach, onClose, onCancelSend, draft, trigger }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const motion = useRef<ReturnType<typeof paperMotion> | null>(null);
  const backdrop = useRef(false);
  const [message, setMessage] = useState(draft.current.message);
  const [name, setName] = useState(draft.current.name);
  const composing = useRef(false);
  const limitError = failure && failure !== "failed" ? failure : null;
  const seconds = useCountdown(limitError?.until ?? 0);
  const stale = limitError?.duplicate && duplicateText(limitError.duplicate) !== duplicateText(message);
  const blocked = seconds > 0 && limitError?.duplicate === null;
  const valid = !!message.trim() && !blocked;

  useLayoutEffect(() => {
    const dialog = modal.current!;
    const paper = motion.current = paperMotion(dialog, trigger);
    dialog.querySelector("textarea")?.focus({ preventScroll: true });
    return () => paper.dispose();
  }, [trigger]);

  function close() {
    if (modal.current?.dataset.closing) return;
    onCancelSend();
    motion.current?.close(onClose);
  }

  function update(field: keyof Note, input: HTMLTextAreaElement | HTMLInputElement) {
    const value = composing.current ? input.value : limit(input.value, field);
    draft.current[field] = value;
    if (field === "message") setMessage(value);
    else setName(value);
    // Composition can end with a value exceeding the limit even if React's
    // last committed value already matched the capped string.
    if (value !== input.value) input.value = value;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending || blocked || composing.current || modal.current?.dataset.closing) return;
    const body = limit(message, "message");
    if (body.trim()) onAttach({ message: body, name: limit(name, "name").trim() });
  }

  return (
    <dialog data-studio="" ref={modal} className={styles.editor} aria-labelledby="note-title"
      onPointerDown={event => { backdrop.current = event.target === event.currentTarget; }}
      onClickCapture={event => {
        if (event.currentTarget.dataset.closing) {
          event.preventDefault();
          event.stopPropagation();
          const dock = trigger.getBoundingClientRect();
          if (event.target !== event.currentTarget ||
              (event.clientX >= dock.left && event.clientX <= dock.right &&
               event.clientY >= dock.top && event.clientY <= dock.bottom)) motion.current?.reopen();
        } else if (backdrop.current && event.target === event.currentTarget) close();
      }}
      onKeyDown={event => {
        // Repeated Escape during a reversal can make native cancel non-cancelable.
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        close();
      }}
      onCancel={event => { event.preventDefault(); close(); }}>
      <div className={styles.sheet}>
        <div className={styles.tabs} aria-hidden="true">
          <button className={styles.write} type="button" disabled tabIndex={-1}><span>{noteLabel}</span></button>
        </div>
        <form onSubmit={submit} onCompositionStart={() => { composing.current = true; }}>
          <header>
            <h2 id="note-title">A note for Faris</h2>
            <button className={styles.close} type="button" aria-label="Close note" onClick={close} />
          </header>
          <div className={styles.writing}>
            <textarea readOnly={sending} aria-label="Message" aria-describedby="note-count" value={message}
              placeholder="Write your message…" rows={4}
              onChange={e => update("message", e.currentTarget)}
              onCompositionEnd={e => { composing.current = false; update("message", e.currentTarget); }} />
            {failure && !sending && !stale && <Feedback failure={failure} seconds={seconds} />}
            <output id="note-count" aria-live="polite">{count(message)} / {MESSAGE_LIMIT}</output>
          </div>
          <footer>
            <label>
              <span aria-hidden="true">—</span>
              <input readOnly={sending} value={name} placeholder="Your name (optional)" aria-label="Your name (optional)"
                autoComplete="off" onChange={e => update("name", e.currentTarget)}
                onCompositionEnd={e => { composing.current = false; update("name", e.currentTarget); }} />
            </label>
            <button className={styles.attach} type="submit" aria-busy={sending} disabled={!valid || sending}>
              {sending ? "Sending…" : "Attach note"}
            </button>
          </footer>
        </form>
        <div className={styles.stock} aria-hidden="true"><div /></div>
      </div>
    </dialog>
  );
}
