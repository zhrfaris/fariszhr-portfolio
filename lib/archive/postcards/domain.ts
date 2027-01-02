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
      '<body style="background:#fafafa;color:#181818;margin:0;padding:0;font-family:Arial,sans-serif">' +
      '<table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0" ' +
      'style="max-width:536px;margin:auto;table-layout:fixed;border-collapse:collapse"><tr>' +
      '<td style="padding:56px 28px;font-family:Arial,sans-serif;overflow-wrap:anywhere;word-break:break-word">' +
      '<b style="font-size:20px;line-height:31px;letter-spacing:-1px">The Archive.</b>' +
      '<h1 style="margin:72px 0 28px;font-size:26px;line-height:41px;font-weight:400">' + escape(intro) + '</h1>' +
      '<img width="480" style="display:block;width:100%;height:auto" alt="' + escape(photo.title) +
      '" src="' + escape(photo.image) + '">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed">' +
      '<tr><td valign="top" style="padding:14px 0 0;font:14px/22px Arial,sans-serif">' + escape(caption) +
      '</td><td rowspan="2" width="76" align="right" valign="top" style="padding-top:14px">' +
      '<img width="72" style="display:block" alt="' + escape(photo.chapter) + '" src="' + escape(photo.stamp) +
      '"></td></tr><tr><td style="padding:14px 0 0">' +
      '<table role="presentation" width="183" cellpadding="0" cellspacing="0" border="0"><tr>' +
      '<td align="center" bgcolor="#B02E20" style="border-radius:12px;padding:0;background-color:#B02E20;' +
      'background-image:linear-gradient(#c0584d,#b02e20 35%,#922618);box-shadow:0 1px 3px #0002">' +
      '<a referrerpolicy="no-referrer" rel="noreferrer" style="display:block;border:4px solid #B02E20;' +
      'border-radius:12px;background-color:#B02E20;background-image:linear-gradient(#bc4336,#b02e20 38%,#a62b1e);' +
      'box-shadow:inset 0 0 0 1px #741f15,inset 0 2px 1px #e48070,0 1px 0 #dc7663;color:#ffffff;text-align:center;' +
      'font:16px/38px Arial,sans-serif;text-decoration:none;white-space:nowrap" href="' +
      escape(page.href) + '">Read the message</a></td></tr></table></td></tr></table>' +
      '<p style="font:14px/22px Arial,sans-serif;color:#505050;margin:52px 0 0">' +
      escape(note) + '</p></td></tr></table></body></html>',
  };
}
