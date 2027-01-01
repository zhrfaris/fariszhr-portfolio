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
    const { transform, opacity, boxShadow } = getComputedStyle(sheet);
    const dim = getComputedStyle(dialog).backgroundColor;
    const ink = getComputedStyle(form).opacity;
    const text = getComputedStyle(label).opacity;
    const current = new DOMMatrix(transform);
    const startX = Math.hypot(current.a, current.b);
    const startY = Math.hypot(current.c, current.d);
    stop();

    const origin = face.getBoundingClientRect();
    const target = sheet.getBoundingClientRect();
    const matrix = new DOMMatrix(getComputedStyle(trigger).transform);
    const angle = Math.atan2(matrix.b, matrix.a);
    // Include the responsive scale of the dock, without counting its tilt twice.
    const ratio = origin.width / (face.offsetWidth * Math.cos(angle) + face.offsetHeight * Math.abs(Math.sin(angle)));
    const dx = origin.left + origin.width / 2 - target.left - target.width / 2;
    const dy = origin.top + origin.height / 2 - target.top - target.height / 2;
    const height = viewport?.height ?? innerHeight;
    const top = viewport?.offsetTop ?? 0;
    const visible = height >= 320 && origin.top < top + height - 8 && origin.bottom > top;
    const x = visible ? ratio * face.offsetWidth / target.width : 1;
    const y = visible ? ratio * face.offsetHeight / target.height : 1;
    const dock = {
      transform: visible
        ? `translate(${dx}px,${dy}px) rotate(${angle}rad) scale(${x},${y})`
        : "translateY(14px)",
      opacity: visible ? 1 : 0,
      boxShadow: getComputedStyle(face).boxShadow,
    };
    const rest = { transform: "none", opacity: 1, boxShadow: getComputedStyle(sheet).boxShadow };
    // Counter-scale the printed label as the portrait sheet unfolds from a narrow tab.
    const counterScale = Array.from({ length: 9 }, (_, i) => {
      const t = i / 8;
      const sx = (first ? x : startX) * (1 - t) + (closing ? x : 1) * t;
      const sy = (first ? y : startY) * (1 - t) + (closing ? y : 1) * t;
      return { transform: `scale(${ratio / sx},${ratio / sy})` };
    });
    const options = { duration: closing ? 260 : 340, easing, fill: "both" as const };
    const flight = sheet.animate([first ? dock : { transform, opacity, boxShadow }, closing ? dock : rest], options);
    running = [
      flight,
      dialog.animate([{ backgroundColor: first ? "transparent" : dim },
        { backgroundColor: closing ? "transparent" : getComputedStyle(dialog).backgroundColor }], options),
      caption.animate(counterScale, options),
      label.animate([
        { opacity: first ? Number(visible) : text },
        { opacity: closing ? text : 0, offset: closing ? .65 : .34 },
        { opacity: closing && visible ? 1 : 0 },
      ], { ...options, easing: "linear" }),
      form.animate([
        { opacity: first ? 0 : ink },
        { opacity: closing || first ? 0 : ink, offset: closing ? .67 : .32 },
        { opacity: closing ? 0 : 1 },
      ], { ...options, easing: "linear" }),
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
