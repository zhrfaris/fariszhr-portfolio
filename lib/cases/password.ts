import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { StudyEntry } from "@/content/portfolio";

const settings = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };
const prefix = "scrypt-v1";
const format = /^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/;
export const lifetime = 7 * 24 * 60 * 60;

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, Buffer.from(salt, "hex"), 32, settings, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

export async function hashPassword(password: string) {
  if (password.length < 12 || Buffer.byteLength(password) > 256)
    throw new Error("Use 12 or more characters, up to 256 bytes.");
  const salt = randomBytes(16).toString("hex");
  return [prefix, salt, (await derive(password, salt)).toString("hex")].join(":");
}

export async function verifyPassword(password: string, encoded: string) {
  if (!format.test(encoded) || !password || Buffer.byteLength(password) > 256)
    return false;
  const [, salt, digest] = encoded.split(":");
  return timingSafeEqual(await derive(password, salt), Buffer.from(digest, "hex"));
}

export function credentials(entry: StudyEntry) {
  if (entry.access.kind !== "restricted") return;
  const key = process.env.CASE_SESSION_SECRET;
  const hash = process.env[entry.access.passwordEnv];
  if (!key || Buffer.byteLength(key) < 32 || !hash) return;
  // A single server-only setting is authorized for the two Gojek cases.
  // Bind its verifier and every session to the individual article.
  if (entry.access.passwordEnv === "STUDIO_CASE_PASSWORD") {
    if (!["mpmd", "saved-address"].includes(entry.directory) || !hash.trim() || Buffer.byteLength(hash) > 256) return;
    const verifier = (value: string) => createHmac("sha256", key)
      .update(JSON.stringify(["studio-password-v1", entry.slug, value])).digest();
    const expected = verifier(hash);
    return {
      key, hash: expected.toString("hex"),
      matches: (value: string) => Buffer.byteLength(value) <= 256 && timingSafeEqual(verifier(value), expected),
    };
  }
  if (!format.test(hash)) return;
  return { key, hash };
}

type Credentials = NonNullable<ReturnType<typeof credentials>>;
const now = () => Math.floor(Date.now() / 1000);
function signature(slug: string, expires: number, { key, hash }: Credentials) {
  return createHmac("sha256", key)
    .update(JSON.stringify(["case-v1", slug, expires, hash]))
    .digest("base64url");
}

export function signSession(slug: string, secrets: Credentials, clock = now()) {
  const expires = clock + lifetime;
  return `${expires}.${signature(slug, expires, secrets)}`;
}

export function validSession(slug: string, session: string, secrets: Credentials, clock = now()) {
  if (!/^\d{10}\.[A-Za-z0-9_-]{43}$/.test(session)) return false;
  const [expiration, mac] = session.split(".");
  const expires = Number(expiration);
  return expires > clock && expires <= clock + lifetime &&
    timingSafeEqual(Buffer.from(mac), Buffer.from(signature(slug, expires, secrets)));
}
