// Client guidance only. The server must independently validate the draft and recipient.
export const qaRecipient = "qa@example.invalid";
export type PostcardField = "email" | "name" | "message";
type Issue = { field: PostcardField; text: string };
const controls = /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u;
const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function postcardIssue(draft: Record<PostcardField,string>, mock?: boolean | "fixed-qa"): Issue | undefined {
  const { email } = draft;
  // parseDraft lowercases only the domain before the hosted recipient check.
  const [local, host, ...extra] = email.split("@");
  const valid = email.length <= 254 && !extra.length && !!host && domain.test(host) &&
    /^[a-z0-9_+.'-]{1,64}$/i.test(local) && !/(^\.|\.\.|\.$)/.test(local);
  if (mock === "fixed-qa" && (!valid || local + "@" + host.toLowerCase() !== qaRecipient)) {
    return { field:"email", text:"For this preview, enter " + qaRecipient + " in To." };
  }
  if (!valid) {
    return { field:"email", text:"Enter a valid recipient email address in To." };
  }
  if (mock && !email.toLowerCase().endsWith(".invalid")) {
    return { field:"email", text:"For this preview, use an address ending in .invalid." };
  }
  const name = draft.name.normalize("NFC");
  const message = draft.message.replace(/\r\n/g, "\n").normalize("NFC");
  if (!name.trim() || name.length > 48) return { field:"name", text:"Enter your name in From using up to 48 characters." };
  if (name.normalize("NFKC").includes("@")) return { field:"name", text:"Remove the @ symbol from your name in From." };
  if (controls.test(name)) return { field:"name", text:"Remove unsupported characters from your name in From." };
  if (!message.trim() || message.length > 700) return { field:"message", text:"Write a message of up to 700 characters." };
  if (message.split("\n").length > 24) return { field:"message", text:"Keep your message to 24 lines or fewer." };
  if (message.normalize("NFKC").includes("@")) return { field:"message", text:"Remove the @ symbol from your message." };
  if (controls.test(message.replaceAll("\n",""))) return { field:"message", text:"Remove unsupported characters from your message." };
}
