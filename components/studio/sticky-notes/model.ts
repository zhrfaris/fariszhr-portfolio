export type Note = { message: string; name: string };
export type Position = [x: number, y: number, angle: number];
export type Layout = "desktop" | "mobile";
export type Placement = { x: number; y: number; angle: number; height: number };
export type PlacedNote = Note & Record<Layout, Placement> & { id: string };

export const MESSAGE_LIMIT = 80;
export const NAME_LIMIT = 20;
export const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

// Compare the same text in the editor and in the server-only HMAC.
export function duplicateText(message: string) {
  return message.normalize("NFKC").toLowerCase()
    .replace(/\p{Default_Ignorable_Code_Point}/gu, "").trim().replace(/\s+/gu, " ");
}

export function count(value: string) {
  return Array.from(graphemes.segment(value)).length;
}

// Count user-perceived characters, including spaces, flags and emoji sequences.
// Only explicit newlines use the two-break allowance.
export function limit(value: string, field: keyof Note) {
  const max = field === "message" ? MESSAGE_LIMIT : NAME_LIMIT;
  let breaks = field === "message" ? 2 : 0;
  let result = "";
  let length = 0;
  for (const { segment } of graphemes.segment(value.replace(/\r\n?/g, "\n"))) {
    if (length === max) break;
    if (segment === "\n" && breaks-- <= 0) continue;
    result += segment;
    length++;
  }
  return result;
}
