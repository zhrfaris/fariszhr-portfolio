// Keep native modal focus and background inertness until the dissolve ends.
export function dismiss(dialog: HTMLDialogElement, close: () => void, duration: number) {
  if (dialog.dataset.closing) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    close();
    return;
  }
  dialog.dataset.closing = "true";
  const fade = dialog.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration, easing: "ease-out", fill: "forwards",
  });
  fade.onfinish = close;
}
