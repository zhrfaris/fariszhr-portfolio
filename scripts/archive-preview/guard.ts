// Imported exclusively by the private, out-of-tree preview overlay.
export function localPreview(req: Request) {
  const host = req.headers.get("host") ?? "";
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  return !process.env.VERCEL_ENV && process.env.ARCHIVE_PRIVATE_QA === "loopback-only" &&
    /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host) &&
    (!origin || origin === "http://" + host) && (!site || site === "none" || site === "same-origin");
}

export const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export const unavailable = () => new Response(null, { status: 404, headers: privateHeaders });

export function hosted() {
  return process.env.ARCHIVE_PRIVATE_QA === "hosted" && process.env.VERCEL_ENV === "preview" &&
    /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(process.env.ARCHIVE_PREVIEW_ORIGIN ?? "") &&
    /^[\w-]{43,128}$/.test(process.env.ARCHIVE_REVIEW_PASSWORD ?? "");
}
