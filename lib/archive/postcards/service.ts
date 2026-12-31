import { randomUUID } from "node:crypto";
import { type Delivery, type MailPhoto, type PrintedCard, InvalidPostcard, PermanentlyRejected, invitation, parseDraft } from "./domain";
import { digest, protect } from "./privacy";
import type { CardStore } from "./store";

export function postcards(store: CardStore, secret: string, provider: Delivery, recipientPage: string, photoFor?: (number: string) => MailPhoto) {
  const vault = protect(secret);
  const quota = (scope: string, value: string, limit: number, seconds: number) =>
    ({ key: vault.tag("rate/" + scope, value), limit, seconds });

  async function submit(input: unknown, key: string, actor: string) {
    if (!actor || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(key)) throw new InvalidPostcard();
    const draft = parseDraft(input);
    const id = randomUUID();
    const mail = draft.email.toLowerCase();
    const card: PrintedCard = { number: draft.number, to: "You", from: draft.name, message: draft.message };
    return store.insert({
      id, request: vault.tag("request", key),
      fingerprint: vault.tag("payload", JSON.stringify(draft)),
      capability: digest(vault.capability(id)),
      body: vault.seal(id, "body", JSON.stringify(card)),
      destination: vault.seal(id, "address", draft.email),
    }, [
      quota("source", actor, 5, 600),
      quota("recipient", mail, 3, 86400),
      quota("total", "all", 40, 86400),
    ]);
  }

  async function dispatch(id?: string) {
    const job = await store.claim(id);
    if (!job) return "idle";
    let result: "sent" | "failed" | "queued";
    try {
      const card: PrintedCard = JSON.parse(vault.open(job.id, "body", job.body));
      const email = vault.open(job.id, "address", job.destination);
      const photo = photoFor?.(card.number);
      if (!photo || photo.number !== card.number) throw Error("Missing postcard image");
      const letter = invitation(recipientPage, vault.capability(job.id), email, card.from, job.expires, photo);
      await provider.send(job.id, letter, AbortSignal.timeout(10000));
      result = "sent";
    } catch (error) {
      result = error instanceof PermanentlyRejected || job.attempts >= 6 ? "failed" : "queued";
    }
    return await store.finish(job, result) ? result : "stale";
  }

  async function read(token: string) {
    if (!/^[\w-]{43}$/.test(token)) return null;
    const entry = await store.find(digest(token));
    if (!entry) return null;
    const card: PrintedCard = JSON.parse(vault.open(entry.id, "body", entry.body));
    return { ...card, expires: entry.expires.getTime() };
  }

  function ingress(operation: "submit" | "view", client: string) {
    return store.allow(quota(operation, client, operation === "submit" ? 30 : 120, 60));
  }

  return { submit, dispatch, read, ingress, cleanup: store.cleanup };
}
