export interface Span { start: number; end: number }

export function parseRange(header: string, length: number): Span | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const first = Number(match[1]);
  const last = Number(match[2]);
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return null;
  const start = match[1] ? first : Math.max(0, length - last);
  const end = match[1] && match[2] ? Math.min(last, length - 1) : length - 1;
  return start <= end && start < length ? { start, end } : null;
}
