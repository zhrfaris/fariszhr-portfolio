import { credentials } from "./credentials";
import { validWebhookKey } from "./feedback";
import { protect } from "../postcards/privacy";
import { reader, type Settings } from "./policy";
import { signer } from "./wake";

// Both the SSR controls and the POST endpoint require the same prerequisites.
export function availability(e: Settings) {
  let configured = false;
  if (e.ARCHIVE_DB_VERIFIED === "yes") {
    try {
      credentials("archive_api",e);
      protect(e.ARCHIVE_CARD_KEY || "");
      configured = true;
    } catch { /* Closed until the operator completes bootstrap. */ }
  }
  const read = configured && reader(e);
  const webhook = configured && e.ARCHIVE_FEEDBACK === "enabled" && validWebhookKey(e.ARCHIVE_WEBHOOK_KEY)
    ? e.ARCHIVE_WEBHOOK_KEY : undefined;
  let send = false;
  if (read && webhook && e.ARCHIVE_ACCEPT === "enabled" && e.ARCHIVE_ABUSE_GUARD === "verified" &&
      e.ARCHIVE_WORKER_VERIFIED === "yes" && e.ARCHIVE_RECOVERY_VERIFIED === "yes") {
    try { signer(e); send = true; } catch { /* Invalid wake destination or signing key. */ }
  }
  return {read,send,webhook};
}
