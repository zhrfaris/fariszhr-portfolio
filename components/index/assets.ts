// The original 29% slots are the registration points for both strips.
// Rendered frames retain their transparent margins, including the open PCB.
export const heroDevices = [
  { id: "film", x: 2.2, y: 60.048 },
  { id: "rotary", x: 15.65, y: 46.708 },
  { id: "camera", x: 29.1, y: 33.148 },
  { id: "keypad", x: 42.55, y: 19.477 },
  { id: "waveform", x: 56, y: 7.905 },
  { id: "pcb", x: 69.45, y: -7.202 },
] as const;

export const period = 13.45 * heroDevices.length;
export const artwork = (id: string) => `/index-assets/v1/${id}.webp`;
