import { Limited } from "../postcards/domain";
import { protect } from "../postcards/privacy";
import type { CardStore } from "../postcards/store";
import { availability } from "./intake";
import { production, type Settings } from "./policy";
import { signer, simulatorWindow } from "./wake";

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

  const probe = env.ARCHIVE_RECOVERY_PROBE === "enabled";
  const off = !env.ARCHIVE_RECOVERY || env.ARCHIVE_RECOVERY === "disabled";
  const simulate = !!env.ARCHIVE_RESEND_SIMULATORS_UNTIL;
  if (off && !probe && !simulate) return 200;
  if (env.ARCHIVE_INSPECT_UNTIL || !production(env) || env.VERCEL_TARGET_ENV !== "production" ||
      env.ARCHIVE_JOURNAL_PREVIEW || env.ARCHIVE_WORKER || env.ARCHIVE_SEND_KEY ||
      env.ARCHIVE_DISPATCH || env.ARCHIVE_WAKE_VERIFY ||
      env.ARCHIVE_WORKER_HOST !== "fariszhr-archive-worker.vercel.app" || !availability(env).read) return 404;

  const id = headers.get("ce-vssscheduleid")!;
  let sendTick = false;
  if (simulate) {
    if (!off || probe || env.ARCHIVE_RECOVERY_PROBE_UNTIL || env.ARCHIVE_ACCEPT || env.ARCHIVE_WORKER_VERIFIED !== "yes" ||
        env.ARCHIVE_RECOVERY_VERIFIED !== "yes" || !availability(env).webhook ||
        env.VERCEL_GIT_COMMIT_REF !== "main" || env.VERCEL_GIT_REPO_OWNER !== "zhrfaris" ||
        env.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio" || id !== env.ARCHIVE_RECOVERY_SCHEDULE_ID) return 404;
    // T is an exact UTC cron tick. Expiry T+50 selects nominal arrivals, T+55
    // selects Hobby arrivals. T+20 and T+40 can only inspect suppression.
    const minutes = (Date.parse(env.ARCHIVE_RESEND_SIMULATORS_UNTIL || "") - scheduled) / 60_000;
    if (scheduled % interval !== 0 || now < scheduled || now - scheduled >= 15 * 60_000 ||
        ![50,55,30,35,10,15].includes(minutes) || !simulatorWindow(env,now)) return 200;
    sendTick = minutes === 50 || minutes === 55;
  } else if (probe) {
    if (!off || env.ARCHIVE_ACCEPT || env.ARCHIVE_WORKER_VERIFIED || env.ARCHIVE_RECOVERY_VERIFIED ||
        env.VERCEL_GIT_COMMIT_REF !== "main" || env.VERCEL_GIT_REPO_OWNER !== "zhrfaris" ||
        env.VERCEL_GIT_REPO_SLUG !== "fariszhr-portfolio") return 404;
    // Only allow the public schedule identifier shape. Never log arbitrary headers.
    if (!/^(?:sch_)?[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) {
      console.warn("[archive-probe] unexpected-id");
      return 404;
    }
    if (!env.ARCHIVE_RECOVERY_SCHEDULE_ID) {
      console.warn("[archive-probe] schedule", id);
      return 200;
    }
    const until = Date.parse(env.ARCHIVE_RECOVERY_PROBE_UNTIL || "");
    if (id !== env.ARCHIVE_RECOVERY_SCHEDULE_ID) return 404;
    if (!Number.isFinite(until) || until <= now || until - now > 3600000) return 200;
  } else if (env.ARCHIVE_RECOVERY !== "enabled" || env.ARCHIVE_WORKER_VERIFIED !== "yes" ||
      id !== env.ARCHIVE_RECOVERY_SCHEDULE_ID) return 404;

  try {
    const wake = signer(env, simulate ? "simulate" : probe);
    const vault = protect(env.ARCHIVE_CARD_KEY || "");
    // One committed probe attempt across all events, including ambiguous failures.
    // The one-hour window closes before the rolling 24h claim can expire.
    await reserve(
      { key: vault.tag("recovery-run", execution), limit: 1, seconds: 86400 },
      { key: vault.tag("recovery-budget", "day"), limit: 76, seconds: 86400 },
      ...(simulate ? [{ key: vault.tag("resend-checks", "day"), limit: 4, seconds: 86400 }] : []),
      ...(probe ? [{ key: vault.tag("recovery-probe", "day"), limit: 1, seconds: 86400 }] : [])
    );
    if (simulate) {
      if (!sendTick) {
        await signer(env, "check")(request);
        return 200;
      }
      // A committed claim survives timeouts. Later ticks can only inspect suppression.
      try {
        await reserve({key:vault.tag("resend-simulators","once"),limit:1,seconds:86400});
      } catch (error) {
        if (!(error instanceof Limited)) throw error;
        await signer(env, "check")(request);
        return 200;
      }
    }
    await wake(request);
    if (probe) console.warn("[archive-probe] worker-204");
    if (!probe && !simulate && !env.ARCHIVE_RECOVERY_VERIFIED) console.warn("[archive-recovery] worker-204");
    return 200;
  } catch (error) {
    if (error instanceof Limited) return 200;
    if (simulate) console.warn("[archive-sim] unconfirmed");
    if (!probe && !simulate && !env.ARCHIVE_RECOVERY_VERIFIED) console.warn("[archive-recovery] unconfirmed");
    if (probe) console.warn("[archive-probe] unconfirmed");
    return 503;
  }
}
