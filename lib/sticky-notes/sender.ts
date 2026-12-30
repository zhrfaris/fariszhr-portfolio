import { denyOperatorNotes } from "../../scripts/archive-preview/one/policy";
import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { duplicateText } from "@/components/studio/sticky-notes/model";
import type { Sender } from "./repository";

// Only the in-process fixture harness can work without a configured key.
const fixtureKey = randomBytes(32).toString("hex");
const cookie = "studio_note_sender";
const lifetime = 3600;

function sign(data: string) {
  denyOperatorNotes();
  const key = process.env.NOTES_STORAGE_MODE === "memory" ? fixtureKey : process.env.NOTES_SENDER_SECRET;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) throw Error("Missing sender key");
  return createHmac("sha256", Buffer.from(key, "hex")).update(data).digest("hex");
}

// Never use proxy headers or a raw address. Separate browser profiles behind
// the same NAT receive independent, signed, short-lived random identifiers.
function verified(request: Request) {
  const value = request.headers.get("cookie")?.split(";").map(s => s.trim())
    .find(s => s.startsWith(cookie + "="))?.slice(cookie.length + 1);
  if (!value || !/^[a-f0-9]{32}\.\d{10}\.[a-f0-9]{64}$/.test(value)) return;
  const [id, until, mac] = value.split(".");
  const now = Math.floor(Date.now() / 1000);
  if (+until <= now || +until > now + lifetime) return;
  const expected = sign("cookie:" + id + "." + until);
  if (timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return id;
}

export function senderCookie(request: Request) {
  const id = verified(request) ?? randomBytes(16).toString("hex");
  const value = id + "." + (Math.floor(Date.now() / 1000) + lifetime);
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return cookie + "=" + value + "." + sign("cookie:" + value) +
    "; HttpOnly; SameSite=Strict; Path=/api/notes; Max-Age=" + lifetime + secure;
}

// Only the loopback listener is enabled. Never use visitor-controlled IP
// headers. A future trusted ingress must supply its verified peer address.
export function networkTags(peer: string, time = Date.now()): [string, string] {
  let scope: string;
  switch (isIP(peer)) {
    case 4: scope = peer; break;
    case 6: {
      // Group temporary IPv6 addresses by /64. URL canonicalizes the input.
      const host = new URL("http://[" + peer + "]").hostname.slice(1, -1);
      const [head, tail] = host.split("::");
      const left = head ? head.split(":") : [];
      const right = tail ? tail.split(":") : [];
      const words = [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
      if (words.slice(0, 6).join(":") === "0:0:0:0:0:ffff") {
        scope = words.slice(6).flatMap(word => {
          const pair = parseInt(word, 16);
          return [pair >> 8, pair & 255];
        }).join(".");
      } else scope = words.slice(0, 4).join(":");
      break;
    }
    default: throw Error("Invalid peer address");
  }
  // Only the current tag is written. Include the preceding epoch on reads
  // so the sliding hour cannot be reset at the top of the hour.
  const hour = Math.floor(time / 3600000);
  const tagFor = (epoch: number) => sign("network:" + epoch + ":" + scope);
  return [tagFor(hour), tagFor(hour - 1)];
}

export function identify(request: Request, trustedPeer = "127.0.0.1"): Sender {
  const tag = sign("sender:" + (verified(request) ?? "anonymous"));
  return {
    tag,
    network: networkTags(trustedPeer),
    fingerprint: message => sign("message:" + tag + ":" + duplicateText(message)),
  };
}
