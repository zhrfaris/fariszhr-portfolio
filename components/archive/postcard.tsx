"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Image from "next/image";
import { useId, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import type { Journal, Plate } from "./photo-journal";
import { Photograph } from "./photograph";
import { Stock, Seal, Print, Letterhead, revealCard } from "./postcard-paper";
import { postcardIssue, qaRecipient, type PostcardField } from "./postcard-validation";
import { postLetter } from "./postcard-motion";
import s from "./postcard.module.css";

type Artwork = Journal["artwork"]["postcard"];
type Screen = "pick" | "change" | "selected" | "edit" | "sending" | "success";
type Props = {
  photos: Plate[];
  initial: number;
  mockDelivery?: Journal["mockDelivery"];
  artwork: Journal["artwork"];
  close: () => void;
  goHome: () => void;
  dismiss: MutableRefObject<((home?: HTMLAnchorElement) => void) | null>;
};

const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function Picker({ art, photos, currentId, cancel, select }: {
  art: Artwork; photos: Plate[]; currentId?: Plate["id"]; cancel: () => void; select: (index: number) => void;
}) {
  const changing = currentId !== undefined;
  const cancelButton = useRef<HTMLButtonElement>(null);
  const currentButton = useRef<HTMLButtonElement>(null);
  const browse = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const current = currentButton.current;
    const list = browse.current;
    if (!current || !list) return;
    cancelButton.current?.focus({ preventScroll: true });
    const reveal = () => {
      const bounds = list.getBoundingClientRect();
      const item = current.getBoundingClientRect();
      if (item.top - 5 < bounds.top || item.bottom > bounds.bottom) {
        current.scrollIntoView({ block: "center", behavior: "instant" });
      }
    };
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(list);
    return () => resize.disconnect();
  }, [currentId]);

  return (
    <div className={s.picker}>
      <div className={s.caption}>
        <span>[Front]</span>
        {changing ? "Choose another photo" : (
          <><span className={s.desktop}>Choose a photo</span><span className={s.mobile}>Choose a photograph</span></>
        )}
        <button ref={cancelButton} type="button" className={changing ? undefined : s.mobile} onClick={cancel}>Cancel</button>
      </div>
      <div ref={browse} className={s.browse} data-lenis-prevent="">
        <div className={s.sheet}>
          <Stock src={art.sheet} />
          <div className={s.sheetEdge}><Stock src={art.sheet} /></div>
          {photos.map((photo, i) => i % 6 === 0 && (
            <section key={photo.id} className={s.contact}>
              <Stock src={art.contact} />
              <h3>{photo.chapter.name}</h3>
              <div className={s.grid}>
                {photos.slice(i, i + 6).map((p, j) => (
                  <button type="button" key={p.id} onClick={() => select(i + j)}
                    ref={p.id === currentId ? currentButton : undefined}
                    aria-current={p.id === currentId ? "true" : undefined}
                    aria-label={`Choose photo ${p.number}, ${p.title}`}>
                    <span className={s.thumbnail}><Photograph photo={p} slot="contact" decorative /></span>
                    <span className={s.number}>[{p.number}]</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

function Confirmation({ photo, paper, keep, discard, opener }: {
  photo: Plate; paper: string; keep: () => void; discard: () => void; opener: HTMLElement;
}) {
  return (
    <Dialog.Root open onOpenChange={next => { if (!next) keep(); }}>
      <Dialog.Content className={s.shade} role="alertdialog"
        onCloseAutoFocus={event => {
          event.preventDefault();
          if (opener.isConnected) opener.focus({ preventScroll: true });
        }}>
        <div className={s.confirm}>
          <Stock src={paper} />
          <Seal photo={photo} />
          <Dialog.Title>Discard this draft?</Dialog.Title>
          <Dialog.Description>You’ll lose your message and the details you’ve entered.</Dialog.Description>
          <div>
            <button type="button" onClick={keep}>Keep writing</button>
            <button type="button" onClick={discard}>Discard draft</button>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

export default function Postcard({ photos, initial, artwork, close, goHome, dismiss, mockDelivery }: Props) {
  const art = artwork.postcard;
  const [screen, setScreen] = useState<Screen>(initial < 0 ? "pick" : "edit");
  const [index, setIndex] = useState(initial);
  const [confirmation, setConfirmation] = useState<{ opener: HTMLElement; discard: () => void } | null>(null);
  const [draft, setDraft] = useState({ email: "", name: "", message: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [problem, setProblem] = useState<{field: PostcardField; focus: boolean}>();
  const invalid = problem?.field;
  const hintId = useId();
  const errorId = useId();
  const fixedQA = mockDelivery === "fixed-qa";
  function fieldProps(field: PostcardField) {
    return {
      name: field,
      "aria-invalid": invalid === field || undefined,
      "aria-describedby": invalid === field ? errorId : field === "email" && fixedQA ? hintId : undefined,
    };
  }
  const attempt = useRef<{ id: string; draft: typeof draft; number: string } | null>(null);
  const busy = useRef(false);
  const retryButton = useRef<HTMLButtonElement>(null);
  const [validEmail, setValidEmail] = useState(false);
  const front = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const mailbox = useRef<HTMLDivElement>(null);
  const change = useRef<HTMLButtonElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const selected = useRef<HTMLDivElement>(null);
  const previous = useRef<DOMRect | null>(null);
  const editorScroll = useRef(0);
  const changing = useRef(false);
  const photo = photos[index];
  const dirty = Object.values(draft).some(value => value.length > 0);
  const ready = validEmail && !!draft.name.trim() && !!draft.message.trim();
  const sending = screen === "sending";
  const success = screen === "success";
  const submitted = sending || success;
  const status = sending ? "Sending…" : success ? "Sent" : "Send the postcard";

  function cancel(home?: HTMLAnchorElement) {
    if (busy.current || sending) return;
    if (!home && screen === "change") {
      setScreen("edit");
      return;
    }
    const leave = home ? goHome : close;
    if (!dirty || success) return leave();
    const active = document.activeElement;
    const opener = home ?? (active instanceof HTMLElement && active.closest('[role="dialog"]') ? active : change.current);
    if (opener) setConfirmation({ opener, discard: leave });
  }

  useLayoutEffect(() => {
    dismiss.current = cancel;
    return () => { dismiss.current = null; };
  });

  // Some keyboards shrink the layout viewport, others only the visible area.
  useLayoutEffect(() => {
    const panel = scroller.current;
    if (screen !== "edit" || !panel) return;
    const viewport = window.visualViewport;
    const resize = () => {
      const hidden = viewport && viewport.scale === 1
        ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0;
      panel.style.setProperty("--keyboard", hidden + "px");
      const field = document.activeElement;
      if (!field?.matches("input, textarea") || !panel.contains(field)) return;
      const rect = field.getBoundingClientRect();
      const area = panel.getBoundingClientRect();
      const bottom = rect.bottom - area.bottom + 8;
      const top = rect.top - Math.max(area.top, viewport?.offsetTop ?? 0) - 8;
      if (bottom > 0 || top < 0) panel.scrollTop += bottom > 0 ? bottom : top;
    };
    resize();
    // Tabbing between fields can leave the viewport unchanged. WebKit may
    // scroll just the caret into view, so check the field after native focus.
    let frame = 0;
    const onFocus = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(resize);
    };
    panel.addEventListener("focusin", onFocus);
    viewport?.addEventListener("resize", resize);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      panel.removeEventListener("focusin", onFocus);
      viewport?.removeEventListener("resize", resize);
      window.removeEventListener("resize", resize);
    };
  }, [screen]);

  useLayoutEffect(() => {
    if (screen === "selected") {
      const timer = window.setTimeout(() => {
        previous.current = selected.current?.getBoundingClientRect() ?? null;
        setScreen("edit");
      }, 265 + 240);
      return () => clearTimeout(timer);
    }
    if (screen === "edit") {
      if (scroller.current) scroller.current.scrollTop = editorScroll.current;
      if (changing.current || previous.current) change.current?.focus({ preventScroll: true });
      changing.current = false;
      if (previous.current && front.current && !reduceMotion()) {
        const stop = revealCard(front.current, back.current, previous.current, mailbox.current);
        previous.current = null;
        return stop;
      }
    }
    if (screen === "sending" && front.current && back.current && mailbox.current) {
      const stop = postLetter(front.current, back.current, mailbox.current);
      const timer = window.setTimeout(() => setScreen("success"), 1150 + 320);
      return () => { clearTimeout(timer); stop(); };
    }
    if (screen === "success") {
      scroller.current?.scrollTo(0, 0);
      scroller.current?.querySelector<HTMLButtonElement>("[data-return]")?.focus({ preventScroll: true });
    }
  }, [screen]);

  function choose(i: number) {
    changing.current = true;
    setError("");
    setProblem(undefined);
    setIndex(i);
    setScreen(reduceMotion() ? "edit" : "selected");
  }

  useLayoutEffect(() => {
    if (!error || pending) return;
    if (!problem) retryButton.current?.focus({ preventScroll: true });
    else if (problem.focus) scroller.current?.querySelector<HTMLElement>(`[name="${problem.field}"]`)?.focus();
  }, [error, problem, pending]);

  async function send() {
    if (!ready || screen !== "edit" || busy.current) return;
    const issue = postcardIssue(draft, mockDelivery);
    if (issue) {
      setProblem({field:issue.field, focus:true});
      setError(issue.text);
      return;
    }
    if (mockDelivery) {
      if (!attempt.current || attempt.current.draft !== draft || attempt.current.number !== photo.number) {
        attempt.current = { id: crypto.randomUUID(), draft, number: photo.number };
      }
      busy.current = true;
      setPending(true);
      setError("");
      try {
        const response = await fetch("/archive-preview/send", {
          method: "POST", redirect: "error", cache: "no-store", referrerPolicy: "same-origin",
          headers: { "Content-Type": "application/json", "Idempotency-Key": attempt.current.id },
          body: JSON.stringify({ ...draft, number: photo.number }), signal: AbortSignal.timeout(15000),
        });
        if (response.status !== 200 || !(await response.json()).sent) {
          setError(response.status === 429 ? "Please try again later. Your draft is still here." :
            response.status === 400 ? "This postcard couldn’t be submitted. Your draft is still here." :
            "Delivery is unconfirmed. Retry this draft to check again.");
          return;
        }
      } catch {
        setError("Delivery is unconfirmed. Retry this draft to check again.");
        return;
      } finally {
        busy.current = false;
        setPending(false);
      }
    }
    setScreen(reduceMotion() ? "success" : "sending");
  }

  return (
    <>
      <Dialog.Description className="sr-only" aria-live="polite">
        {screen === "pick" || screen === "change" ? "Choose a photograph" :
          success ? "Your postcard is on its way." : sending ? "Sending…" : "Write a postcard. " + photo.title}
      </Dialog.Description>
      {screen === "pick" || screen === "change" ? (
        <Picker photos={photos} art={art} currentId={photo?.id} select={choose} cancel={() => cancel()} />
      ) : screen === "selected" ? (
        <div className={s.selection}>
          <div ref={selected} className={s.enlarged}>
            <Stock src={art.paper} />
            <div className={s.sheetEdge}><Stock src={art.sheet} /></div>
            <Photograph className={s.picture} photo={photo} slot="selected" priority="high" />
          </div>
          <div className={s.caption}><span>[Front]</span>{photo.title}</div>
        </div>
      ) : (
        <div className={s.scroll} ref={scroller} data-lenis-prevent=""
          onInput={e => {
            if (error && (!invalid || (e.target as HTMLElement).getAttribute("name") === invalid)) {
              setError("");
              setProblem(undefined);
            }
          }}>
          {error && <p id={errorId} className={s.notice} role="alert">{error}</p>}
          <div className={s.stage} data-screen={screen}>
            {success ? (
              <div className={s.success}>
                <h3>Your postcard <Image unoptimized src={art.inline} alt="" width={61} height={49} /> is on its way.</h3>
                <p>Sent to {draft.email}</p>
                <button type="button" data-return="" onClick={close}>Back to The Archive</button>
              </div>
            ) : (
              <div className={s.cards} aria-hidden={sending}>
                <div className={s.front} ref={front}>
                  <Print art={art} photo={photo} />
                </div>
                <div className={s.frontLabel}>
                  <div className={s.caption}>
                    <span>[Front]</span>{photo.title}
                    <button ref={change} type="button" disabled={sending || pending} onClick={() => {
                      editorScroll.current = scroller.current?.scrollTop ?? 0;
                      changing.current = true;
                      setScreen("change");
                    }}>
                      <Image src={art.change} alt="" unoptimized width={16} height={16} />
                      Change photo
                    </button>
                  </div>
                </div>
                <div className={s.back} ref={back}>
                  <Letterhead art={art} photo={photo} />
                  {fixedQA && <small id={hintId} className={s.qaHint}>QA only · {qaRecipient}</small>}
                  <div className={s.address}>
                    <label><span>To</span>
                      <input {...fieldProps("email")} type="email" maxLength={254} required autoComplete="off" disabled={sending || pending}
                        aria-label="Recipient’s email" placeholder={fixedQA ? "Email address" : mockDelivery ? "name@example.invalid" : "Recipient’s email"}
                        onBlur={e => {
                          if (!e.currentTarget.value || e.currentTarget.validity.valid) return;
                          setProblem({field:"email", focus:false});
                          setError(fixedQA ? "For this preview, enter " + qaRecipient + " in To." : "Enter a valid recipient email address in To.");
                        }} value={draft.email}
                        onChange={e => {
                          setValidEmail(e.currentTarget.validity.valid);
                          setDraft({ ...draft, email: e.currentTarget.value });
                        }} />
                    </label>
                    <label><span>From</span>
                      <input {...fieldProps("name")} required autoComplete="off" disabled={sending || pending} maxLength={48} placeholder="Your name"
                        value={draft.name} onChange={e => setDraft({ ...draft, name: e.currentTarget.value })} />
                    </label>
                  </div>
                  <label className={s.message}><span>The message:</span>
                    <textarea {...fieldProps("message")} maxLength={700} required aria-label="Message" disabled={sending || pending} placeholder="Write your message"
                      value={draft.message} onChange={e => setDraft({ ...draft, message: e.currentTarget.value })} />
                  </label>
                </div>
                <div className={s.backLabel}><div className={s.caption}><span>[Back]</span>The message</div></div>
              </div>
            )}
            <div className={s.mailbox} ref={mailbox}>
              <Image src={art.box} alt="" width={600} height={748} unoptimized loading="eager" />
              <button ref={retryButton} className={s.send} type="button" disabled={!ready || submitted || pending} aria-busy={pending || undefined}
                aria-label={status} onClick={send}>
                {/* Preload the unlettered face separately. Both interactive images
                    contain text and must disappear before showing the status. */}
                <picture className={s.statusFace} hidden={!submitted}>
                  <source media="(max-width: 650px)" srcSet={art.mobileSent} />
                  <Image src={art.sent} alt="" width={220} height={64} unoptimized loading="eager" />
                </picture>
                {submitted ? <span>{status}</span> : (
                  <>
                    <picture>
                      <source media="(max-width: 650px)" srcSet={ready ? art.mobileReady : art.mobileBlank} />
                      <Image src={ready ? art.rest : art.blank} alt="" width={220} height={64} unoptimized loading="eager" />
                    </picture>
                    <Image src={art.press} alt="" width={220} height={64} unoptimized loading="eager" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmation && <Confirmation photo={photo} paper={art.discard} {...confirmation}
        keep={() => setConfirmation(null)} />}
    </>
  );
}
