import { photoNumber } from "../photography";

export class InvalidPostcard extends Error {}
export class Limited extends Error {}
export class Conflict extends Error {}
export class PermanentlyRejected extends Error {}

export type Draft = { number: string; email: string; name: string; message: string };
export type PrintedCard = { number: string; to: string; from: string; message: string };

const controls = /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u;
const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
function validAddress(email: string) {
  const [local, host, ...extra] = email.split("@");
  return email.length <= 254 && !extra.length && !!host && domain.test(host) &&
    /^[a-z0-9_+.'-]{1,64}$/i.test(local) && !/(^\.|\.\.|\.$)/.test(local);
}

export function parseDraft(raw: unknown): Draft {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) ||
      Object.keys(raw).sort().join(",") !== "email,message,name,number") throw new InvalidPostcard();
  const { email, name, message, number } = raw as Draft;
  if (![email, name, message, number].every(s => typeof s === "string") || !photoNumber(number)) {
    throw new InvalidPostcard();
  }
  const text = message.replace(/\r\n/g, "\n").normalize("NFC");
  const by = name.normalize("NFC");
  if (controls.test(email + by) || controls.test(text.replaceAll("\n", "")) ||
      !validAddress(email) || by.length > 48 || !by.trim() || !text.trim() || text.length > 700 ||
      text.split("\n").length > 24 || (by + text).normalize("NFKC").includes("@")) {
    throw new InvalidPostcard();
  }
  const [local, host] = email.split("@");
  return { email: local + "@" + host.toLowerCase(), name: by.trim(), number, message: text.trim() };
}

export type Email = { to: string; subject: string; html: string; text: string };
export interface Delivery {
  // Send with a stable provider idempotency key even when the original acknowledgement is lost.
  send(idempotencyKey: string, mail: Email, signal: AbortSignal): Promise<void>;
}

function escape(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export type MailPhoto = { number: string; title: string; chapter: string; image: string; stamp: string };

export function invitation(recipientPage: string, token: string, to: string, from: string, expires: Date, photo: MailPhoto): Email {
  const page = new URL(recipientPage);
  if (page.protocol !== "https:" ||
      page.search || page.username || page.password || page.hash || !/^[\w-]{43}$/.test(token)) {
    throw new Error("Invalid recipient link");
  }
  page.hash = token;
  const subject = "A postcard for you from The Archive";
  const intro = from + " sent you a postcard.";
  const caption = "[" + photo.number + "] " + photo.title + " · " + photo.chapter;
  const note = "Anyone with this link can open it until " + expires.toUTCString() + ". Please keep it private.";
  return {
    to, subject,
    text: [intro, caption, "Read the message", page.href, note, "The Archive."].join("\n\n"),
    html: '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + subject + '</title></head>' +
      '<body style="background:#fafafa;color:#181818;margin:0;font:16px/1.55 Arial,sans-serif">' +
      '<main style="max-width:480px;padding:56px 28px;margin:auto;overflow-wrap:anywhere">' +
      '<b style="font-size:20px;letter-spacing:-1px">The Archive.</b>' +
      '<h1 style="margin:72px 0 28px;font-size:26px;font-weight:400">' + escape(intro) + '</h1>' +
      '<img width="480" style="display:block;width:100%;height:auto" alt="' + escape(photo.title) +
      '" src="' + escape(photo.image) + '">' +
      '<p style="font-size:14px"><img width="72" align="right" alt="' + escape(photo.chapter) +
      '" src="' + escape(photo.stamp) + '">' + escape(caption) + '</p>' +
      '<a referrerpolicy="no-referrer" rel="noreferrer" style="color:#181818;text-underline-offset:3px" href="' +
      escape(page.href) + '">Read the message</a><p style="font-size:14px;color:#505050;margin-top:52px">' +
      escape(note) + '</p></main></body></html>',
  };
}
