import { useLayoutEffect, useRef } from "react";
import r from "./recipient.module.css";

// Mounted only for an authorized, unexpired letter. Neither the model nor the
// animation code is needed by the sender, failure screens or repeat visitors.
export function useMailbox(open: boolean) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(()=>{
    if (!open || document.hidden || !navigator.onLine || !window.WebGL2RenderingContext) return;
    const card = ref.current!;
    const reader = card.parentElement!;
    const controller = new AbortController();
    const { signal } = controller;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches || reader.scrollTop) return;
    function finish() {
      if (signal.aborted) return;
      clearTimeout(timer);
      controller.abort();
      delete card.dataset.opening;
    }
    const events = { signal, capture: true, passive: true };
    for (const event of ["keydown","pointerdown","wheel","touchstart","focusin","pagehide","resize","offline"]) {
      window.addEventListener(event,finish,events);
    }
    reader.addEventListener("scroll",finish,events);
    document.addEventListener("visibilitychange",finish,events);
    reduce.addEventListener("change",finish,events);

    async function start() {
      await Promise.resolve();
      if (signal.aborted) return;
      // Image errors after mount are handled by the capture listener below.
      // Cached images may already have failed before that listener was attached.
      const images = Array.from(card.querySelectorAll("img"));
      if (images.some(image => image.complete && !image.naturalWidth && image.offsetWidth)) return finish();
      const canvas = document.createElement("canvas");
      canvas.className = r.mailbox;
      canvas.setAttribute("aria-hidden","true");
      canvas.addEventListener("webglcontextlost",finish,{signal});
      const gl = canvas.getContext("webgl2",{alpha:true,antialias:true});
      if (!gl) return finish();
      signal.addEventListener("abort",()=>gl.getExtension("WEBGL_lose_context")?.loseContext(),{once:true});
      const model = fetch("/archive/mailbox-rc1.glb", {
        signal, cache: "force-cache", credentials: "omit", referrerPolicy: "no-referrer",
        integrity: "sha256-rS2vOQQkc2/V6wmrWSp+iSYycQoZPkWSCdAu8la1lQA=",
      })
        .then(response=>{
          if (!response.ok) throw Error();
          return response.arrayBuffer();
        });
      const [{play},bytes] = await Promise.all([import("./mailbox"),model]);
      if (signal.aborted) return;
      clearTimeout(timer);
      play(card,gl,bytes,signal,finish);
    }

    card.dataset.opening = "preparing";
    // Bound preparation independently of photo load order. A cached photo
    // should not cancel a first opening while the model is still in flight.
    const timer = window.setTimeout(finish,1800);
    card.addEventListener("error",finish,events);
    void start().catch(finish);
    return finish;
  },[open]);
  return ref;
}
