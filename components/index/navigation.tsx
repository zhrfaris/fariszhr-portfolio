"use client";

import { useContext, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { routes } from "@/content/routes";
import { TransitionHost } from "./transition-host";
import { IndexResult, type Failure } from "./result";
import { animateLoader, type Device } from "./loader";
import { geist } from "./font";
import styles from "./navigation.module.css";

type Target = { id: Device; name: string };
const easing = "cubic-bezier(.4,0,.2,1)";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function restore() {
  const position = history.state?.indexPosition;
  if (!position || ![routes.studio, routes.archive, routes.lab].includes(position.href)) return;
  const card = document.querySelector<HTMLAnchorElement>(`nav a[href="${position.href}"]`);
  if (!card) return;
  if (position.width === innerWidth) window.scrollTo(0, position.y);
  else card.scrollIntoView({ block: "center" });
  card.focus({ preventScroll: true });
}

export function useIndexNavigation() {
  const show = useContext(TransitionHost);
  useLayoutEffect(() => {
    if (!history.state?.indexPosition) return;
    const frame = requestAnimationFrame(() => {
      restore();
      const page = document.getElementById("index-heading")?.closest("main");
      if (page && !reduced() && !document.querySelector("dialog[open]"))
        page.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 480, easing });
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (event: MouseEvent) => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const card = (event.target as Element).closest<HTMLAnchorElement>("nav a");
    if (!card || card.target || card.hasAttribute("download") || card.origin !== location.origin) return;
    const id = card.querySelector<HTMLElement>("[data-frame]")?.dataset.frame;
    if (id !== "studio" && id !== "archive" && id !== "lab") return;
    if (card.getAttribute("href") !== routes[id]) return;
    event.preventDefault();
    const indexPosition = { href: routes[id], y: scrollY, width: innerWidth };
    history.replaceState({ ...history.state, indexPosition }, "");
    // One cancellable entry, replaced by the real destination once accepted.
    history.pushState({ fromIndex: true }, "", location.href);
    show(<Navigation id={id} name={card.querySelector("[data-title]")!.textContent!} />);
  };
}

function Navigation({ id, name }: Target) {
  const show = useContext(TransitionHost);
  const router = useRouter();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const arrived = useRef(false);
  const [attempt, retry] = useState(0);
  const [error, fail] = useState<Failure>();
  const [revealing, setRevealing] = useState(false);
  const [slow, setSlow] = useState(false);
  const href = routes[id];

  useLayoutEffect(() => {
    if (pathname === href) {
      arrived.current = true;
      history.replaceState({ ...history.state, fromIndex: true }, "");
    }
  }, [href, pathname]);

  useLayoutEffect(() => {
    const layer = dialog.current!;
    layer.showModal();
    const controller = new AbortController();
    let animation: Animation | undefined;
    let timer = 0;
    let stop = () => {};
    function cancel() {
      controller.abort();
      clearTimeout(timer);
      stop();
      animation?.cancel();
    }
    function fade(target: HTMLElement, duration: number, done: () => void) {
      if (reduced()) return done();
      animation = target.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing });
      animation.onfinish = done;
    }
    function close(back: boolean) {
      cancel();
      fade(layer, back ? 480 : 160, () => {
        layer.close();
        show(null);
        if (back) restore();
        else {
          const heading = document.querySelector<HTMLElement>("main h1, article h1, h1");
          if (heading) {
            if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
            heading.focus({ preventScroll: true });
          }
        }
      });
    }
    const back = () => close(true);
    window.addEventListener("popstate", back, { once: true });
    const canvas = layer.querySelector("canvas")!;
    const start = performance.now();
    stop = animateLoader(canvas, id, () => arrived.current, () => setSlow(true), () => close(false));
    function reject(code: Failure) {
      if (controller.signal.aborted) return;
      timer = window.setTimeout(() => {
        stop();
        setRevealing(true);
        fail(code);
        fade(canvas.parentElement!, 160, () => setRevealing(false));
      }, reduced() ? 0 : Math.max(0, 1360 - (performance.now() - start)));
    }
    // App Router does not expose HTTP status. Probe only these public destinations
    // while Next warms the route. The actual route commit gates reassembly.
    router.prefetch(href);
    fetch(href, { method: "HEAD", cache: "no-store", signal: controller.signal })
      .then(({ status, ok }) => {
        if (controller.signal.aborted) return;
        if (ok) router.replace(href);
        else reject(status === 403 || status === 404 || status === 429 || status === 503 ? status : 500);
      }, () => reject("offline"));
    return () => {
      cancel();
      window.removeEventListener("popstate", back);
      layer.close();
    };
  }, [attempt, href, id, router, show]);

  useLayoutEffect(() => {
    if (error && !revealing) dialog.current?.querySelector("button")?.focus();
  }, [error, revealing]);

  return <dialog ref={dialog} className={`${geist.variable} ${styles.dialog}`}
    aria-label={error ? (error === "offline" ? "Offline" : `Error ${error}`) : `Opening ${name}` } data-lenis-prevent
    onCancel={(e) => { e.preventDefault(); router.back(); }}>
    {error && <IndexResult code={error} retry={() => {
      fail(undefined);
      setSlow(false);
      retry(attempt + 1);
    }} />}
    {(!error || revealing) && <div className={styles.assembly}>
      <canvas width="896" height="896" aria-hidden="true" />
      <strong role="status">{slow ? "Still opening" : "Opening"} {name}</strong>
      <div className={styles.meter} aria-hidden="true">{Array.from({ length: 31 }, (_, i) => <i key={i} />)}</div>
      {slow && <button className={styles.abort} onClick={() => router.back()}>Back to The Index</button>}
    </div>}
  </dialog>;
}
