// Keep native modal focus and background inertness until the dissolve ends.
export function dismiss(dialog: HTMLDialogElement, close: () => void, duration: number) {
  if (dialog.dataset.closing) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    close();
    return;
  }
  dialog.dataset.closing = "true";
  // A dismissal can interrupt the CSS entrance before its first opaque frame.
  const opacity = Number(getComputedStyle(dialog).opacity);
  if (!opacity) return close();
  const fade = dialog.animate([{ opacity }, { opacity: 0 }], {
    duration: duration * opacity, easing: "ease-out", fill: "forwards",
  });
  fade.onfinish = close;
}

// The attachment's existing 120 ms pickup overlaps the end of the handoff.
export const transferLead = 230;

export function enterHall(hall: HTMLDialogElement, paper: HTMLElement, finish: () => void) {
  const editor = document.querySelector<HTMLDialogElement>('dialog[aria-labelledby="note-title"]');
  const form = editor?.querySelector("form");
  const sheet = form?.parentElement;
  const animations: Animation[] = [];
  const ease = "cubic-bezier(.32,.06,.28,1)";
  const exit = (selector: string, delay: number) => {
    const element = document.querySelector<HTMLElement>(selector);
    if (element) animations.push(element.animate([
      { translate: "0 0", opacity: 1 }, { translate: "0 72px", opacity: 0 },
    ], { duration: 210, delay, easing: "ease-in", fill: "both" }));
  };
  exit(".studio-root .bento", 0);
  exit(".studio-root .studio-footer", 32);

  const stock = sheet?.lastElementChild;
  if (sheet && form && stock) {
    // Match the first held pose of the real, already mounted note.
    const from = sheet.getBoundingClientRect();
    const to = paper.getBoundingClientRect();
    const x = to.left + to.width / 2 - (from.left + from.width / 2);
    const y = to.top + to.height / 2 - (from.top + from.height / 2);
    const pose = new DOMMatrix(getComputedStyle(paper).transform);
    const scale = Math.hypot(pose.a, pose.b);
    const sx = scale * paper.offsetWidth / from.width;
    const sy = scale * paper.offsetHeight / from.height;
    const tilt = Math.atan2(pose.b, pose.a);
    const move = `translate(${x}px, ${y}px) rotate(${tilt}rad)`;
    const travel = { duration: 200, easing: ease, fill: "both" as const };
    animations.push(
      form.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 145, fill: "both" }),
      form.animate([{ transform: "none" }, { transform: `${move} scale(${Math.min(sx, sy)})` }], travel),
      stock.animate([{ transform: "none" }, { transform: `${move} scale(${sx}, ${sy})` }], travel),
    );
  }

  const reveal = hall.animate([{ opacity: 0 }, { opacity: 1 }],
    { delay: 150, duration: transferLead + 120 - 150, easing: "ease-in-out", fill: "both" });
  reveal.onfinish = finish;
  return () => {
    reveal.onfinish = null;
    reveal.cancel();
    for (const animation of animations) animation.cancel();
  };
}
