import { createHmac, timingSafeEqual } from "node:crypto";

export function validWebhookKey(key?:string):key is string {
  if (!key || !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(key)) return false;
  const bytes=Buffer.from(key.slice(6),"base64");
  return bytes.length>=24 && bytes.toString("base64").replace(/=+$/,"")===key.slice(6).replace(/=+$/,"");
}

// Verify the exact raw Svix envelope before parsing. Suppression is idempotent.
export function feedback(raw:Uint8Array, h:Headers, key:string, now=Date.now()) {
  const id=h.get("svix-id"), time=h.get("svix-timestamp"), signatures=h.get("svix-signature");
  if (!id || !/^[\w-]{1,128}$/.test(id) || !time || !/^\d{10}$/.test(time) ||
      Math.abs(Number(time)*1000-now)>300000 || !signatures || !validWebhookKey(key)) throw Error();
  const bytes=Buffer.from(key.slice(6),"base64");
  const expected=createHmac("sha256",bytes).update(id+"."+time+".").update(raw).digest();
  if (!signatures.split(" ").some(s=>{
    if (!/^v1,[A-Za-z0-9+/]{43}=$/.test(s)) return false;
    const b=Buffer.from(s.slice(3),"base64");
    return b.length===expected.length && timingSafeEqual(b,expected);
  })) throw Error();
  const event=JSON.parse(Buffer.from(raw).toString("utf8"));
  if (!["email.bounced","email.complained"].includes(event?.type)) return;
  const to=event.data?.to;
  if (!Array.isArray(to) || to.length!==1 || typeof to[0]!=="string" ||
      to[0].length>254 || !/^[^\s@]+@[^\s@]+$/.test(to[0])) throw Error();
  return to[0].toLowerCase();
}
