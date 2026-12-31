// The paper and the mailbox live in the same scroll container. Measure the
// actual slot so a short window or a smaller mailbox doesn't change the path.
export function postLetter(front: HTMLElement, back: HTMLElement, box: HTMLElement) {
  const reverse = back.getBoundingClientRect();
  const mailbox = box.getBoundingClientRect();
  const center = mailbox.left + mailbox.width / 2;
  const unit = mailbox.width / 600;
  const at = (card: DOMRect, width: number, top: number) => {
    const w = width * unit;
    const x = center - w / 2 - card.left;
    const y = mailbox.top + top * unit - card.top;
    return `translate(${x}px,${y}px) scale(${w / card.width})`;
  };
  const initial = getComputedStyle(front).transform;
  front.style.transform = "none";
  const print = front.getBoundingClientRect();
  front.style.transform = "";
  const merged = at(print, 308, -264);
  const slot = at(print, 184, 10);
  const send = front.animate([
    { transform: initial, offset: 0, easing: "ease-in-out" },
    { transform: merged, offset: 440 / 1150 },
    { transform: merged, offset: 500 / 1150, easing: "ease-in-out" },
    { transform: slot, offset: 840 / 1150 },
    { transform: slot, offset: 900 / 1150, easing: "ease-in" },
    { transform: at(print, 184, 161), offset: 1 },
  ], { duration: 1150, fill: "forwards" });
  const merge = back.animate([
    { opacity: 1, transform: "none" },
    { opacity: 0, transform: at(reverse, 308, -264) + ` scaleY(${(print.height * reverse.width) / (print.width * reverse.height)})` },
  ], { duration: 440, easing: "ease-in-out", fill: "forwards" });
  return () => { send.cancel(); merge.cancel(); };
}

export function tuckPrint(front: HTMLElement, from: DOMRect) {
  const final = getComputedStyle(front).transform;
  front.style.transform = "none";
  const to = front.getBoundingClientRect();
  front.style.transform = "";
  return front.animate([
    { transform: `translate(${from.x - to.x}px,${from.y - to.y}px) scale(${from.width / to.width})` },
    { transform: final },
  ], { duration: 490, easing: "cubic-bezier(.52,0,.19,1)" });
}
