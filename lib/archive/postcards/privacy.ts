import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

export const digest = (value: string) => createHash("sha256").update(value).digest();

export function protect(secret: string) {
  const root = Buffer.from(secret, "base64url");
  if (root.length !== 32 || root.toString("base64url") !== secret) throw new Error("Invalid Archive key");
  const key = (purpose: string) => createHmac("sha256", root).update("archive/v1/" + purpose).digest();
  function tag(purpose: string, value: string) {
    return createHmac("sha256", key(purpose)).update(value).digest();
  }
  // Reconstruct the same opaque capability for an outbox retry, without
  // persisting the bearer or including a database identifier in the URL.
  const capability = (id: string) => tag("link", id).toString("base64url");
  function seal(id: string, field: "body" | "address", value: string) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key(field), nonce);
    cipher.setAAD(Buffer.from(id));
    const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
  }
  function open(id: string, field: "body" | "address", value: Buffer) {
    const cipher = createDecipheriv("aes-256-gcm", key(field), value.subarray(0, 12));
    cipher.setAAD(Buffer.from(id));
    cipher.setAuthTag(value.subarray(12, 28));
    return Buffer.concat([cipher.update(value.subarray(28)), cipher.final()]).toString("utf8");
  }
  return { tag, seal, open, capability };
}
