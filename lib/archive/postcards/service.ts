import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { type Delivery, type PrintedCard, InvalidPostcard, PermanentlyRejected, invitation, parseDraft } from "./domain";
import { digest, protect } from "./privacy";
import type { CardStore, Receipt } from "./store";

export function postcards(store: CardStore, secret: string, provider: Delivery, recipientPage: string) {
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
      quota("total", "all", 100, 86400),
    ]);
  }

  async function dispatch(id?: string) {
    const job = await store.claim(id);
    if (!job) return "idle";
    let result: "sent" | "failed" | "queued";
    try {
      const card: PrintedCard = JSON.parse(vault.open(job.id, "body", job.body));
      const email = vault.open(job.id, "address", job.destination);
      const letter = invitation(recipientPage, vault.capability(job.id), email, card.from, job.expires);
      await provider.send(job.id, letter, AbortSignal.timeout(10000));
      result = "sent";
    } catch (error) {
      result = error instanceof PermanentlyRejected || job.attempts >= 6 ? "failed" : "queued";
    }
    return await store.finish(job, result) ? result : "stale";
  }

  // An API retry can reach the outbox while another worker still owns the
  // lease. Only acknowledge an accepted delivery, never enqueue a second copy.
  async function confirm(receipt: Receipt) {
    if (receipt.state === "sent") return true;
    if (receipt.state === "failed") return false;
    const result = await dispatch(receipt.id);
    if (result === "sent") return true;
    if (result !== "idle" && result !== "stale") return false;
    for (const wait of [0, 25, 75, 150, 250]) {
      if (wait) await delay(wait);
      const state = await store.status(receipt.id);
      if (state !== "leased") return state === "sent";
    }
    return false;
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

  return { submit, dispatch, confirm, read, ingress, cleanup: store.cleanup };
}
