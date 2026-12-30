import { type Delivery, PermanentlyRejected } from "../postcards/domain";

// Imported only by the standalone worker. No client-supplied sender or destination URL.
export function transport(key:string, from:string, debit:(email:string)=>Promise<void>, request:typeof fetch):Delivery {
  if (!/^re_[a-zA-Z0-9_-]{16,}$/.test(key) || !/^[a-z0-9._+-]+@postcards\.farisazhar\.com$/.test(from)) {
    throw Error("Delivery disabled");
  }
  return {
    async send(id,mail,signal) {
      if (!/^[a-f0-9-]{36}$/.test(id) || /[\r\n,;<>]/.test(mail.to)) throw new PermanentlyRejected();
      await debit(mail.to.toLowerCase());
      try {
        const response=await request("https://api.resend.com/emails",{
          method:"POST",signal,redirect:"error",cache:"no-store",credentials:"omit",
          headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"archive/v1/"+id},
          body:JSON.stringify({from:"The Archive <"+from+">",to:[mail.to],subject:mail.subject,
            text:mail.text,html:mail.html}),
        });
        if (response.status !== 200) {
          await response.body?.cancel();
          if (response.status>=400 && response.status<500 && ![408,409,425,429].includes(response.status))
            throw new PermanentlyRejected();
          throw Error();
        }
        const receipt=await response.json();
        if (typeof receipt?.id!=="string" || !receipt.id.trim()) throw Error();
      } catch (e) {
        if (e instanceof PermanentlyRejected) throw e;
        throw Error("Provider acceptance unconfirmed");
      }
    },
  };
}
