import { Limited } from "../postcards/domain";
import { protect } from "../postcards/privacy";
import type { CardStore } from "../postcards/store";
import { availability } from "./intake";
import { production, type Settings } from "./policy";
import { inWindow, signer } from "./wake";

const expression = "*/20 * * * *";
const interval = 20 * 60_000;
let inspected: string | undefined;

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

  const probe = env.ARCHIVE_RECOVERY_PROBE === "enabled";
  const off = !env.ARCHIVE_RECOVERY || env.ARCHIVE_RECOVERY === "disabled";
  const until = env.ARCHIVE_INSPECT_UNTIL;
  if (off && !probe && !until) return 200;
  if (!production(env) || env.VERCEL_TARGET_ENV !== "production" ||
      env.ARCHIVE_JOURNAL_PREVIEW || env.ARCHIVE_WORKER || env.ARCHIVE_SEND_KEY ||
      env.ARCHIVE_DISPATCH || env.ARCHIVE_WAKE_VERIFY ||
      env.ARCHIVE_WORKER_HOST !== "fariszhr-archive-worker.vercel.app" || !availability(env).read) return 404;

  const id = headers.get("ce-vssscheduleid")!;
  if (probe || until) {
    if (!off || env.ARCHIVE_ACCEPT || env.ARCHIVE_WORKER_VERIFIED || env.ARCHIVE_RECOVERY_VERIFIED ||
        env.VERCEL_GIT_COMMIT_REF !== "main" || env.VERCEL_GIT_REPO_OWNER !== "zhrfaris" ||
        env.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio") return 404;
    if (until) {
      if ((env.ARCHIVE_RECOVERY_PROBE && env.ARCHIVE_RECOVERY_PROBE !== "disabled") ||
          env.ARCHIVE_RECOVERY_PROBE_UNTIL || id !== env.ARCHIVE_RECOVERY_SCHEDULE_ID ||
          !/^(?:sch_)?[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) return 404;
      // No write or quota access. Bound duplicate work per warm process, including failures.
      if (inspected === until || !inWindow(until,now) || !inWindow(until,scheduled)) return 200;
      inspected = until;
      let stage = "signer";
      try {
        await signer(env,"inspect")(async (url, init) => {
          stage = "fetch";
          const response = await request(url,init);
          const status = response.status;
          stage = [401,403,404,429,500,502,503,504].includes(status) ? "http-"+status : "response";
          return response;
        });
        console.warn("[archive-inspect] worker-200");
      } catch { console.warn("[archive-inspect]", stage); }
      return 200; // Never invite a retry for an ambiguous result.
    }
    // Only allow the public schedule identifier shape. Never log arbitrary headers.
    if (!/^(?:sch_)?[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) {
      console.warn("[archive-probe] unexpected-id");
      return 404;
    }
    if (!env.ARCHIVE_RECOVERY_SCHEDULE_ID) {
      console.warn("[archive-probe] schedule", id);
      return 200;
    }
    const deadline = Date.parse(env.ARCHIVE_RECOVERY_PROBE_UNTIL || "");
    if (id !== env.ARCHIVE_RECOVERY_SCHEDULE_ID) return 404;
    if (!Number.isFinite(deadline) || deadline <= now || deadline - now > 3600000) return 200;
  } else if (env.ARCHIVE_RECOVERY !== "enabled" || env.ARCHIVE_WORKER_VERIFIED !== "yes" ||
      id !== env.ARCHIVE_RECOVERY_SCHEDULE_ID) return 404;

  try {
    const wake = signer(env, probe);
    const vault = protect(env.ARCHIVE_CARD_KEY || "");
    // One committed probe attempt across all events, including ambiguous failures.
    // The one-hour window closes before the rolling 24h claim can expire.
    await reserve(
      { key: vault.tag("recovery-run", execution), limit: 1, seconds: 86400 },
      { key: vault.tag("recovery-budget", "day"), limit: 76, seconds: 86400 },
      ...(probe ? [{ key: vault.tag("recovery-probe", "day"), limit: 1, seconds: 86400 }] : [])
    );
    await wake(request);
    if (probe) console.warn("[archive-probe] worker-204");
    return 200;
  } catch (error) {
    if (error instanceof Limited) return 200;
    if (probe) console.warn("[archive-probe] unconfirmed");
    return 503;
  }
}
