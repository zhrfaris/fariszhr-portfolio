"use client";

import { buffered, initialCamera, type Area, type Camera } from "./viewport";
import { createPortal } from "react-dom";
import { useRef, useState } from "react";
import { Editor, type SendFailure } from "./editor";
import { Hall } from "./hall";
import { readNotes, saveNotes, fetchNotes, postNote, SendLimit } from "./store";
import type { Note } from "./model";
import { Tabs } from "./tabs";
import styles from "./notes.module.css";

export default function Board({ samples, shared }: { samples: Note[]; shared: boolean }) {
  const [visitors, setVisitors] = useState<Note[] | null>(null);
  const [opening, setOpening] = useState<Area | null>(null);
  const [hall, setHall] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [failure, setFailure] = useState<SendFailure>(null);
  const [editing, setEditing] = useState(false);
  const [placing, setPlacing] = useState<string | null>(null);
  const camera = useRef<Camera | null>(null);
  const request = useRef<AbortController | null>(null);
  const retry = useRef<{ key: string; payload: string } | null>(null);

  async function browse() {
    if (request.current) return;
    const controller = request.current = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      if (shared) {
        const area = buffered(initialCamera(camera.current, innerWidth < 650),
          { width: innerWidth, height: innerHeight });
        const notes = await fetchNotes(area, controller.signal);
        if (controller.signal.aborted) return;
        setOpening(area);
        setVisitors(notes);
      } else {
        setVisitors(visitors ?? readNotes(samples.length > 0));
      }
      setReadFailed(false);
      setPlacing(null);
      setHall(true);
    } catch {
      if (shared && request.current === controller) setReadFailed(true);
    } finally {
      window.clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }

  async function attach(note: Note) {
    if (request.current) return;
    const controller = request.current = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      if (shared) {
        const payload = JSON.stringify(note);
        if (retry.current?.payload !== payload) retry.current = { key: crypto.randomUUID(), payload };
        const key = retry.current.key;
        const saved = await postNote(key, payload, controller.signal);
        if (controller.signal.aborted) return;
        setOpening(null);
        setVisitors(previous => [...(previous ?? []).filter(n => !("id" in n) || n.id !== saved.id), saved]);
        setPlacing(saved.id);
        retry.current = null;
      } else {
        const next = [...(visitors ?? readNotes(samples.length > 0)), note];
        saveNotes(next, samples.length > 0);
        setVisitors(next);
        setPlacing(String(samples.length + next.length - 1));
      }
      setFailure(null);
      setEditing(false);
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
      if (request.current === controller) request.current = null;
    }
  }

  function close() {
    request.current?.abort();
    request.current = null;
    retry.current = null;
    setFailure(current => current && current !== "failed" && !current.duplicate &&
      current.until > Date.now() ? current : null);
    setEditing(false);
  }

  function write() {
    // A slow opening read must not cover the editor or block its submit.
    request.current?.abort();
    request.current = null;
    setReadFailed(false);
    setEditing(true);
  }
  return (
    <>
      <div className={styles.entry} aria-hidden={hall || editing}>
        <Tabs write={write} browse={browse} />
        {readFailed && <span className={styles.loadError} role="alert">Couldn’t load notes. Try again.</span>}
      </div>
      {hall && visitors && createPortal(
        <Hall opening={opening} onRead={shared ? setVisitors : undefined}
          visitors={visitors} samples={samples} camera={camera} placing={placing} write={write}
          back={() => { if (shared) setVisitors(null); setHall(false); }} />, document.body
      )}
      {editing && createPortal(
        <Editor failure={failure} fromHall={hall} onAttach={attach} onClose={close} />, document.body
      )}
    </>
  );
}
