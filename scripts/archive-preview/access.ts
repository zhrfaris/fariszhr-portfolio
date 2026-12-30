import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { hosted, localPreview } from "./guard";

type HeaderSource = Pick<Headers, "get">;
export function permit(headers:HeaderSource) {
  const host = headers.get("host") ?? "";
  if (!hosted()) {
    return !process.env.VERCEL_ENV && process.env.ARCHIVE_PRIVATE_QA === "loopback-only" &&
      /^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/.test(host);
  }
  if ("https://" + host !== process.env.ARCHIVE_PREVIEW_ORIGIN) return false;
  const expected = Buffer.from("Basic " + Buffer.from("archive:" + process.env.ARCHIVE_REVIEW_PASSWORD).toString("base64"));
  const actual = Buffer.from(headers.get("authorization") ?? "");
  return actual.length === expected.length && timingSafeEqual(actual,expected);
}

export function permittedRequest(req:Request) {
  if (!hosted()) return localPreview(req);
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  return permit(req.headers) && (!origin || origin === process.env.ARCHIVE_PREVIEW_ORIGIN) &&
    (!site || site === "none" || site === "same-origin");
}

export function client(req:Request) {
  if (!hosted()) return "loopback";
  const address = req.headers.get("x-vercel-forwarded-for");
  if (!address || !isIP(address)) throw Error("Missing edge identity");
  return address;
}
