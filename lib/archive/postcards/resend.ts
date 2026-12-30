import { type Delivery, invitation, PermanentlyRejected } from "./domain";

// Keep the preview sandbox destination fixed even when the submitted draft
// or configuration contains another address. Never pass provider errors on.
export function resendTest(key:string, from:string, request:typeof fetch = fetch): Delivery {
  if (!/^re_[A-Za-z0-9_-]{16,}$/.test(key) ||
      !/^[a-z0-9_-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(from)) throw Error("Invalid mail configuration");
  // Never export a draft name, message, recipient, review host or live capability.
  // An invariant fixture also keeps the request identical on worker retries.
  const fixture = invitation("https://example.invalid/recipient","0".repeat(43),
    "test@example.invalid","Archive Preview",new Date(Date.UTC(2030,0,1)));
  return {
    async send(id,mail,signal) {
      if (!/^[0-9a-f-]{36}$/.test(id) || !mail.to.endsWith(".invalid")) throw new PermanentlyRejected();
      const payload = {
        from:"The Archive <" + from + ">", to:["delivered@resend.dev"],
        subject:fixture.subject, html:fixture.html, text:fixture.text,
      };
      let response:Response;
      try {
        response = await request("https://api.resend.com/emails", {
          method:"POST", redirect:"error", credentials:"omit", cache:"no-store", signal,
          headers:{"Authorization":"Bearer " + key,"Content-Type":"application/json",
            "Idempotency-Key":"archive/" + id},
          body:JSON.stringify(payload),
        });
      } catch { throw Error("Delivery uncertain"); }
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status >= 400 && response.status < 500 && ![408,409,425,429].includes(response.status)) {
          throw new PermanentlyRejected();
        }
        throw Error("Delivery unavailable");
      }
      const result = await response.json().catch(() => null);
      if (!result || typeof result.id !== "string" || !result.id) throw Error("Delivery uncertain");
    },
  };
}
