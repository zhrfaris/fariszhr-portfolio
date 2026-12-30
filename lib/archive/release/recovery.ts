import { Limited } from "../postcards/domain";
import { protect } from "../postcards/privacy";
import type { CardStore } from "../postcards/store";
import { availability } from "./intake";
import { production, type Settings } from "./policy";
import { signer } from "./wake";

const expression = "*/20 * * * *";
const interval = 20 * 60_000;

// Only the private Vercel trigger authenticates the event. Reject malformed,
// cross-schedule and late events before touching the database or the signer.
export async function recover(headers: Headers, env: Settings, reserve: CardStore["allow"],
    request: typeof fetch = fetch, now = Date.now()) {
  const execution = headers.get("ce-id");
  const scheduled = Date.parse(headers.get("ce-vssscheduledat") ?? "");
  if (headers.get("ce-specversion") !== "1.0" ||
      headers.get("ce-type") !== "com.vercel.schedule.v1beta" ||
      !headers.get("ce-source") || !headers.get("ce-vssnamespace") ||
      !headers.get("ce-vssscheduleid") || !execution || execution.length > 256 ||
      headers.get("ce-vssschedulename") !== "archive-recovery" ||
      headers.get("ce-vssschedulesource") !== "static" ||
      headers.get("ce-vssexpression") !== expression ||
      !Number.isFinite(scheduled) || scheduled > now + 30_000 || now - scheduled >= interval) return 404;

  // A registered but disabled schedule is a no-op, including Preview Run Once.
  if (!env.ARCHIVE_RECOVERY || env.ARCHIVE_RECOVERY === "disabled") return 200;
  if (env.ARCHIVE_RECOVERY !== "enabled" || !production(env) || env.VERCEL_TARGET_ENV !== "production" ||
      env.ARCHIVE_JOURNAL_PREVIEW || env.ARCHIVE_WORKER || env.ARCHIVE_SEND_KEY ||
      env.ARCHIVE_DISPATCH || env.ARCHIVE_WAKE_VERIFY ||
      env.ARCHIVE_WORKER_VERIFIED !== "yes" || env.ARCHIVE_WORKER_HOST !== "fariszhr-archive-worker.vercel.app" ||
      headers.get("ce-vssscheduleid") !== env.ARCHIVE_RECOVERY_SCHEDULE_ID ||
      !availability(env).read) return 404;

  try {
    const wake = signer(env);
    const vault = protect(env.ARCHIVE_CARD_KEY || "");
    // Commit the execution claim before a network call. Ambiguous responses
    // wait for the next tick. This budget is independent of immediate wakes.
    await reserve(
      { key: vault.tag("recovery-run", execution), limit: 1, seconds: 86400 },
      { key: vault.tag("recovery-budget", "day"), limit: 76, seconds: 86400 }
    );
    await wake(request);
    return 200;
  } catch (error) {
    if (error instanceof Limited) return 200;
    return 503;
  }
}
