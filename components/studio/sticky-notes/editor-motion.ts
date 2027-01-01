// The dock stays in layout while the top-layer sheet takes over its face.
export function paperMotion(dialog: HTMLDialogElement, trigger: HTMLButtonElement) {
  const face = trigger.firstElementChild as HTMLElement;
  const sheet = dialog.firstElementChild as HTMLElement;
  const label = sheet.firstElementChild as HTMLElement;
  const caption = label.querySelector("button")!;
  const print = caption.firstElementChild as HTMLElement;
  const stock = sheet.lastElementChild as HTMLElement;
  const tint = stock.firstElementChild as HTMLElement;
  const form = dialog.querySelector("form")!;
  const viewport = window.visualViewport;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const easing = "cubic-bezier(.22,.68,.32,1)";
  let running: Animation[] = [];
  let adjustment: Animation | undefined;

  function fit() {
    // Dismissing a virtual keyboard can emit several visual viewport resizes.
    // Keep the paper on its original path until it has landed or reversed.
    if (dialog.dataset.closing) return;
    const top = sheet.offsetTop;
    dialog.style.setProperty("--available", (viewport?.height ?? innerHeight) + "px");
    dialog.style.setProperty("--offset", (viewport?.offsetTop ?? 0) + "px");
    if (!dialog.open || reduced.matches || top === sheet.offsetTop) return;
    // Smooth keyboard insets independently of the flight's transform.
    const shift = top - sheet.offsetTop + (parseFloat(getComputedStyle(sheet).translate.split(" ")[1]) || 0);
    adjustment?.cancel();
    adjustment = sheet.animate([{ translate: "-50% " + shift + "px" }, { translate: "-50% 0px" }],
      { duration: 120, easing });
  }

  function stop() {
    for (const animation of running) {
      animation.onfinish = null;
      animation.cancel();
    }
    running = [];
  }

  function fly(done?: () => void, first = false) {
    const closing = !!done;
    if (closing) dialog.dataset.closing = "true";
    else delete dialog.dataset.closing;
    if (reduced.matches) {
      stop();
      done?.();
      return;
    }

    // Sample the presented frame before cancelling, even midway through a reversal.
    const { transform, opacity, translate } = getComputedStyle(sheet);
    const { clipPath, boxShadow, opacity: stockOpacity } = getComputedStyle(stock);
    const tabShadow = getComputedStyle(print).boxShadow;
    const offset = parseFloat(translate.split(" ")[1]) || 0;
    adjustment?.cancel();
    if (closing) dialog.focus({ preventScroll: true });
    else if (!first) fit();
    const dim = getComputedStyle(dialog).backgroundColor;
    const ink = getComputedStyle(form).opacity;
    const text = getComputedStyle(label).opacity;
    const interrupted = running.length > 0;
    const progress = running[0]?.effect?.getComputedTiming().progress ?? 1;
    stop();

    const origin = face.getBoundingClientRect();
    const target = sheet.getBoundingClientRect();
    const matrix = new DOMMatrix(getComputedStyle(trigger).transform);
    const angle = Math.atan2(matrix.b, matrix.a);
    // Recover the dock's unrotated dimensions, including the narrow-screen scale.
    const ratio = origin.width / (face.offsetWidth * Math.cos(angle) + face.offsetHeight * Math.abs(Math.sin(angle)));
    const w = ratio * face.offsetWidth;
    const h = ratio * face.offsetHeight;
    // Project the middle of the tab's top edge onto the sheet's top pivot.
    // Both papers keep their own dimensions, including on the return trip.
    const dx = origin.left + origin.width / 2 + Math.sin(angle) * h / 2 - (target.left + target.width / 2);
    const dy = origin.top + origin.height / 2 - Math.cos(angle) * h / 2 - target.top;
    const available = closing ? innerHeight : viewport?.height ?? innerHeight;
    const top = closing ? 0 : viewport?.offsetTop ?? 0;
    const visible = available >= 320 && origin.top < top + available - 8 && origin.bottom > top;
    const dock = {
      transform: visible ? `translate(${dx}px,${dy}px) rotate(${angle}rad)` : "translateY(14px)",
      opacity: visible ? 1 : 0,
    };
    const rest = { transform: "none", opacity: 1 };
    // Keep the stock rigid. Only the part inside the dock slot remains
    // visible behind the printed tab as the paper settles into the dock.
    const clear = "inset(-120px)";
    const edge = "inset(-30px 0px)";
    const tucked = visible ? `inset(1px ${(target.width - w) / 2 + 1}px)` : clear;
    caption.style.transform = `scale(${ratio})`;
    const duration = (closing ? 300 : 400) * (interrupted ? Math.max(.45, Math.sqrt(progress)) : 1);
    const options = { duration, fill: "both" as const };
    const path = closing ? "cubic-bezier(.4,.04,.45,1)" : "cubic-bezier(.32,.06,.28,1)";
    const start = offset ? `translateY(${offset}px) ${transform === "none" ? "" : transform}` : transform;
    const flight = sheet.animate([first ? dock : { transform: start, opacity }, closing ? dock : rest], {
      ...options, easing: path,
    });
    const shadow = getComputedStyle(stock).boxShadow;
    const faceShadow = getComputedStyle(face).boxShadow;
    const fromClip = clipPath === "none" ? clear : clipPath;
    const fromText = first ? Number(visible) : text;
    const closedText = Number(visible);
    // The original button stays hidden until the tab is fully printed.
    // Hold the last pose through the handoff, even if React unmounts later.
    const lettering = [
      { opacity: fromText },
      { opacity: fromText, offset: closing ? .39 : .10 },
      { opacity: closing ? closedText : 0, offset: closing ? .82 : .44 },
      { opacity: closing ? closedText : 0 },
    ];
    running = [
      flight,
      stock.animate(closing ? [
        { clipPath: fromClip, boxShadow, opacity: stockOpacity },
        { clipPath: fromClip, offset: .40 },
        { clipPath: fromClip === clear && visible ? edge : fromClip, offset: .59 },
        { clipPath: tucked, boxShadow: "none", offset: .90 },
        { clipPath: tucked, boxShadow: "none", opacity: stockOpacity },
      ] : [
        { clipPath: fromClip, boxShadow: first ? "none" : boxShadow, opacity: first ? 0 : stockOpacity },
        { clipPath: clear, opacity: 1, offset: .14 },
        { clipPath: clear, opacity: 1, boxShadow: shadow },
      ], options),
      print.animate([
        { boxShadow: first ? faceShadow : tabShadow },
        { boxShadow: closing ? tabShadow : "none", offset: closing ? .86 : .14 },
        { boxShadow: closing ? faceShadow : "none", offset: .96 },
        { boxShadow: closing ? faceShadow : "none" },
      ], options),
      tint.animate(lettering, options),
      dialog.animate([{ backgroundColor: first ? "transparent" : dim },
        { backgroundColor: closing ? "transparent" : getComputedStyle(dialog).backgroundColor }],
        { ...options, easing: "ease-in-out" }),
      label.animate(lettering, options),
      form.animate([
        { opacity: first ? 0 : ink },
        { opacity: closing || first ? 0 : ink, offset: closing ? .41 : .40 },
        { opacity: closing ? 0 : 1 },
      ], options),
    ];
    if (closing) {
      // Swap both layers on the same timeline sample. Never hold a rasterized
      // copy of the type while waiting for the portal to unmount.
      const handoff = { ...options, easing: "steps(1, end)" };
      running.push(
        sheet.animate([{ visibility: "visible" }, { visibility: "hidden" }], handoff),
        trigger.animate([{ visibility: "hidden" }, { visibility: "visible" }], handoff),
      );
    }
    flight.onfinish = () => {
      if (done) done();
      else stop();
    };
  }

  fit();
  dialog.showModal();
  tint.style.backgroundColor = getComputedStyle(face).backgroundColor;
  trigger.style.visibility = "hidden";
  fly(undefined, true);
  viewport?.addEventListener("resize", fit);
  viewport?.addEventListener("scroll", fit);
  return {
    close: (done: () => void) => fly(done),
    reopen: () => {
      fly();
      form.querySelector("textarea")?.focus({ preventScroll: true });
    },
    dispose() {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      dialog.close();
      trigger.style.removeProperty("visibility");
      adjustment?.cancel();
      stop();
      trigger.focus({ preventScroll: true });
    },
  };
}
