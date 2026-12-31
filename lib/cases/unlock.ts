"use server";

import { cookies, headers } from "next/headers";
import { findStudy } from "@/content/portfolio";
import { cookieName } from "./access";
import { deployed, sharedLimit } from "./firewall";
import { reserveRedis } from "./redis-limit";
import { gateFailure, type GateFailure } from "./gate-diagnostic";
import { Attempts } from "./attempts";
import { credentials, lifetime, signSession, verifyPassword } from "./password";

const attempts = new Attempts();
type Result = { success: true } | { success: false; retryAfter?: number; diagnostic?: GateFailure; error: "limited" | "unavailable" | "empty" | "incorrect" };
const limited: Result = { success: false, error: "limited" };

export async function unlockPost(slug: string, form: FormData): Promise<Result> {
  let h;
  try { h = await headers(); } catch { return gateFailure("headers"); }
  const entry = findStudy(slug);
  if (!entry || !(form instanceof FormData)) return gateFailure("request", h);
  const secret = credentials(entry);
  if (!secret) return gateFailure("credentials", h);
  const password = form.get("passcode");
  if (typeof password !== "string" || !password)
    return { success: false, error: "empty" };

  // Only trust the hosting platform's overwritten address on that platform.
  const client = deployed() ? h.get("x-vercel-forwarded-for") : null;
  const release = attempts.reserve(slug, client || "local");
  if (!release) return { success: false, error: "limited", retryAfter: attempts.retryAfter(slug, client || "local") };
  let ok = false;
  let phase: GateFailure = "limiter";
  try {
    if (process.env.CASE_STORAGE === "packaged" && deployed()) {
      const result = await reserveRedis(slug, client);
      if (result.status === "limited") return { success: false, error: "limited", retryAfter: result.retryAfter };
      if (result.status !== "allowed") return gateFailure(result.reason, h);
    } else if (deployed()) {
      const status = await sharedLimit(slug, client);
      if (status !== "allowed") return status === "limited" ? limited : gateFailure("storage_mode", h);
    }
    phase = "verification";
    ok = secret.matches ? secret.matches(password) : await verifyPassword(password, secret.hash);
    if (!ok) return { success: false, error: "incorrect" };
    phase = "session";
    (await cookies()).set(cookieName(entry), signSession(entry.slug, secret), {
      httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: lifetime,
    });
    return { success: true };
  } catch {
    return gateFailure(phase, h);
  } finally {
    release(ok);
  }
}
