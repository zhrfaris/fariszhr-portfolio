"use client";

import { buffered, initialCamera, type Area, type Camera } from "./viewport";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { Editor, type SendFailure } from "./editor";
import { Hall } from "./hall";
import { fetchNotes, postNote, SendLimit } from "./store";
import type { Note, PlacedNote } from "./model";
import { Tabs } from "./tabs";
import styles from "./notes.module.css";

export default function Board() {
  const [visitors, setVisitors] = useState<PlacedNote[] | null>(null);
  const [opening, setOpening] = useState<Area | null>(null);
  const [hall, setHall] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [failure, setFailure] = useState<SendFailure>(null);
  const [editing, setEditing] = useState<HTMLButtonElement | null>(null);
  const draft = useRef<Note>({ message: "", name: "" });
  const [transferring, setTransferring] = useState(false);
  const finishTransfer = useCallback(() => {
    setTransferring(false);
    setEditing(null);
  }, []);
  const [placing, setPlacing] = useState<string | null>(null);
  const camera = useRef<Camera | null>(null);
  const request = useRef<AbortController | null>(null);
  const retry = useRef<{ key: string; payload: string } | null>(null);

  async function browse() {
    if (request.current) return;
    setLoading(true);
    const controller = request.current = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const area = buffered(initialCamera(camera.current, innerWidth < 650),
        { width: innerWidth, height: innerHeight });
      const notes = await fetchNotes(area, controller.signal);
      if (controller.signal.aborted) return;
      setOpening(area);
      setVisitors(notes);
      setReadFailed(false);
      setPlacing(null);
      setHall(true);
    } catch {
      if (request.current === controller) setReadFailed(true);
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    function openHall() {
      if (location.hash === "#hall-of-notes" && !hall && !editing) void browse();
    }
    openHall();
    window.addEventListener("hashchange", openHall);
    return () => window.removeEventListener("hashchange", openHall);
  }, [hall, editing]);

  function returnHome() {
    if (location.hash === "#hall-of-notes") {
      history.replaceState(history.state, "", location.pathname + location.search);
    }
    if (transferring) finishTransfer();
    setVisitors(null);
    setHall(false);
  }

  async function attach(note: Note) {
    if (request.current) return;
    const controller = request.current = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      setSending(true);
      const payload = JSON.stringify(note);
      if (retry.current?.payload !== payload) retry.current = { key: crypto.randomUUID(), payload };
      const key = retry.current.key;
      const saved = await postNote(key, payload, controller.signal);
      if (controller.signal.aborted) return;
      setOpening(null);
      setVisitors(previous => [...(previous ?? []).filter(n => n.id !== saved.id), saved]);
      setPlacing(saved.id);
      retry.current = null;
      setFailure(null);
      draft.current = { message: "", name: "" };
      // Keep the submitted editor in the top layer until the prepared Hall
      // covers it. Submissions made inside the Hall need no scene change.
      if (!hall && !matchMedia("(prefers-reduced-motion: reduce)").matches) setTransferring(true);
      else setEditing(null);
      setHall(true);
    } catch (error) {
      if (request.current === controller) {
        setFailure(error instanceof SendLimit
          ? { until: error.until, duplicate: error.duplicate ? note.message : null }
          : "failed");
      }
      // Keep the editor, text and retry key intact until a confirmed write.
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) {
        request.current = null;
        setSending(false);
      }
    }
  }

  function cancelSend() {
    request.current?.abort();
    request.current = null;
    setSending(false);
  }

  function write(trigger: HTMLButtonElement) {
    // A slow opening read must not cover the editor or block its submit.
    request.current?.abort();
    request.current = null;
    setReadFailed(false);
    setLoading(false);
    setTransferring(false);
    setEditing(trigger);
  }
  return (
    <>
      <div className={styles.entry} aria-hidden={hall || !!editing}>
        <Tabs write={write} browse={browse} loading={loading} />
        {readFailed && !loading && (
          <span className={styles.loadError} role="alert">
            Couldn’t load notes. <button type="button" onClick={browse}>Try again</button>
          </span>
        )}
      </div>
      {hall && visitors && createPortal(
        <Hall opening={opening} onRead={setVisitors}
          visitors={visitors} camera={camera} placing={placing} write={write}
          onEntered={transferring ? finishTransfer : undefined} back={returnHome} />, document.body
      )}
      {editing && createPortal(
        <Editor key={hall && !transferring ? "hall" : "home"} sending={sending || transferring} failure={failure} trigger={editing} draft={draft}
          onAttach={attach} onCancelSend={cancelSend} onClose={() => setEditing(null)} />, document.body
      )}
    </>
  );
}
