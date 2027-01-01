// The dock stays in layout while the top-layer sheet takes over its face.
export function paperMotion(dialog: HTMLDialogElement, trigger: HTMLButtonElement) {
  const face = trigger.firstElementChild as HTMLElement;
  const sheet = dialog.firstElementChild as HTMLElement;
  const label = sheet.firstElementChild as HTMLElement;
  const caption = label.querySelector("button")!;
  const form = dialog.querySelector("form")!;
  const viewport = window.visualViewport;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const easing = "cubic-bezier(.22,.68,.32,1)";
  let running: Animation[] = [];
  let adjustment: Animation | undefined;

  function fit() {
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
    sheet.style.removeProperty("--slot-half");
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
    const style = getComputedStyle(sheet);
    const { transform, opacity, boxShadow } = style;
    const sides = style.getPropertyValue("--studio-tab-sides") || "1";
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
    const available = viewport?.height ?? innerHeight;
    const top = viewport?.offsetTop ?? 0;
    const visible = available >= 320 && origin.top < top + available - 8 && origin.bottom > top;
    const dock = {
      transform: visible ? `translate(${dx}px,${dy}px) rotate(${angle}rad)` : "translateY(14px)",
      opacity: visible ? 1 : 0,
    };
    const rest = { transform: "none", opacity: 1 };
    // The narrower slot only occludes the sides while the sheet touches the
    // dock. Fade that occlusion in place, never interpolate the paper's size.
    sheet.style.setProperty("--slot-half", w / 2 + "px");
    // Match the dock's fixed mobile zoom on the label alone.
    caption.style.transform = `scale(${ratio})`;
    const duration = (closing ? 300 : 400) * (interrupted ? Math.max(.45, Math.sqrt(progress)) : 1);
    const options = { duration, fill: "both" as const };
    const path = closing ? "cubic-bezier(.4,.04,.45,1)" : "cubic-bezier(.32,.06,.28,1)";
    const flight = sheet.animate([first ? dock : { transform, opacity }, closing ? dock : rest], {
      ...options, easing: path,
    });
    const shadow = getComputedStyle(sheet).boxShadow;
    const tuckedShadow = visible ? getComputedStyle(face).boxShadow : shadow;
    const covered = visible ? 0 : 1;
    running = [
      flight,
      sheet.animate([
        { "--studio-tab-sides": first ? covered : sides, boxShadow: first ? tuckedShadow : boxShadow },
        { "--studio-tab-sides": closing ? sides : 1, offset: closing ? .82 : .14 },
        { "--studio-tab-sides": closing ? covered : 1, boxShadow: closing ? tuckedShadow : shadow },
      ], options),
      dialog.animate([{ backgroundColor: first ? "transparent" : dim },
        { backgroundColor: closing ? "transparent" : getComputedStyle(dialog).backgroundColor }],
        { ...options, easing: "ease-in-out" }),
      label.animate([
        { opacity: first ? Number(visible) : text },
        { opacity: closing ? text : 0, offset: closing ? .54 : .44 },
        { opacity: closing && visible ? 1 : 0 },
      ], options),
      form.animate([
        { opacity: first ? 0 : ink },
        { opacity: closing || first ? 0 : ink, offset: closing ? .58 : .40 },
        { opacity: closing ? 0 : 1 },
      ], options),
    ];
    flight.onfinish = () => {
      if (done) done();
      else stop();
    };
  }

  fit();
  dialog.showModal();
  label.style.backgroundColor = getComputedStyle(face).backgroundColor;
  trigger.style.opacity = "0";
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
      adjustment?.cancel();
      stop();
      trigger.style.removeProperty("opacity");
      dialog.close();
      trigger.focus({ preventScroll: true });
    },
  };
}
