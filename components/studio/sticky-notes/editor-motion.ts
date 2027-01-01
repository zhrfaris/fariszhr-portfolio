// Only the opening lift borrows the tab artwork. On dismissal the editor
// travels over the real, stationary dock and entirely out of the viewport.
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
    const { boxShadow, opacity: stockOpacity } = getComputedStyle(stock);
    const dockOpacity = getComputedStyle(trigger).opacity;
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
    const available = viewport?.height ?? innerHeight;
    const top = viewport?.offsetTop ?? 0;
    const canLift = available >= 320 && origin.top < top + available - 8 && origin.bottom > top;
    const rest = "translate(0px, 0px) rotate(0rad)";
    let start = offset ? `translateY(${offset}px) ${transform === "none" ? "" : transform}` : transform;
    let startOpacity = opacity;
    if (first) {
      // Match the projected top midpoint, including the narrow Home dock.
      const ratio = origin.width / (face.offsetWidth * Math.cos(angle) + face.offsetHeight * Math.abs(Math.sin(angle)));
      const h = ratio * face.offsetHeight;
      const dx = origin.left + origin.width / 2 + Math.sin(angle) * h / 2 - (target.left + target.width / 2);
      const dy = origin.top + origin.height / 2 - Math.cos(angle) * h / 2 - target.top;
      caption.style.transform = `scale(${ratio})`;
      start = canLift ? `translate(${dx}px,${dy}px) rotate(${angle}rad)` : "translateY(14px)";
      startOpacity = canLift ? "1" : "0";
    }

    // Carry the highest corner and its shadow past the screen edge. The
    // width of the tab has no bearing on the returning paper's silhouette.
    const x = origin.left + origin.width / 2 - (target.left + target.width / 2);
    const y = innerHeight - target.top + target.width / 2 * Math.abs(Math.sin(angle)) + 56;
    const exit = `translate(${x}px,${y}px) rotate(${angle}rad)`;
    const duration = (closing ? 320 : 400) * (interrupted ? Math.max(.45, Math.sqrt(progress)) : 1);
    const options = { duration, fill: "both" as const };
    const flight = sheet.animate([
      { transform: start, opacity: startOpacity },
      { transform: closing ? exit : rest, opacity: 1 },
    ], { ...options, easing: closing ? "cubic-bezier(.40,.05,.48,1)" : "cubic-bezier(.32,.06,.28,1)" });

    const fromText = first ? Number(canLift) : Number(text);
    const lettering = [
      { opacity: fromText },
      { opacity: fromText, offset: first ? .10 : 0 },
      { opacity: 0, offset: closing ? .18 : .44 },
      { opacity: 0 },
    ];

    // Restore the real button under the passing sheet. Its animation ends
    // before it is uncovered, so unmounting the dialog changes no pixels.
    trigger.style.opacity = closing ? "1" : "0";
    running = [
      flight,
      stock.animate([
        { boxShadow: first ? "none" : boxShadow, opacity: first ? 0 : stockOpacity },
        { opacity: 1, offset: .14 },
        { boxShadow: closing ? "none" : getComputedStyle(stock).boxShadow, opacity: 1 },
      ], options),
      print.animate([
        { boxShadow: first ? getComputedStyle(face).boxShadow : tabShadow },
        { boxShadow: "none", offset: .14 },
        { boxShadow: "none" },
      ], options),
      tint.animate(lettering, options),
      dialog.animate([{ backgroundColor: first ? "transparent" : dim },
        { backgroundColor: closing ? "transparent" : getComputedStyle(dialog).backgroundColor }],
        { ...options, duration: closing ? duration * .78 : duration, easing: "ease-in-out" }),
      label.animate(lettering, options),
      form.animate(closing ? [
        { opacity: ink }, { opacity: ink, offset: .16 }, { opacity: 0, offset: .61 }, { opacity: 0 },
      ] : [
        { opacity: first ? 0 : ink }, { opacity: first ? 0 : ink, offset: .40 }, { opacity: 1 },
      ], options),
    ];
    if (!first) {
      running.push(trigger.animate([
        { opacity: dockOpacity },
        { opacity: dockOpacity, offset: closing ? .68 : .12 },
        { opacity: closing ? 1 : 0 },
      ], { duration: duration * .59, fill: "backwards" }));
    }
    flight.onfinish = () => {
      if (done) done();
      else stop();
    };
  }

  fit();
  dialog.showModal();
  tint.style.backgroundColor = getComputedStyle(face).backgroundColor;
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
      // Escape can leave a stationary pointer over the tab. Don't replay
      // its hover lift just because the dialog stopped intercepting hits.
      if (dialog.dataset.closing) trigger.dataset.resting = "";
      dialog.close();
      trigger.style.removeProperty("opacity");
      adjustment?.cancel();
      stop();
      trigger.focus({ preventScroll: true });
    },
  };
}
