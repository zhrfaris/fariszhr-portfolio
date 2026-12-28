"use server";

import { cookies, headers } from "next/headers";
import { findStudy } from "@/content/portfolio";
import { cookieName } from "./access";
import { deployed, sharedLimit } from "./firewall";
import { Attempts } from "./attempts";
import { credentials, lifetime, signSession, verifyPassword } from "./password";

const attempts = new Attempts();
type Result = { success: true } | { success: false; error: string };
const limited: Result = { success: false, error: "Too many attempts. Please try again later." };
const unavailable: Result = { success: false, error: "This case study can't be unlocked." };

export async function unlockPost(slug: string, form: FormData): Promise<Result> {
  const entry = findStudy(slug);
  if (!entry || !(form instanceof FormData)) return unavailable;
  const secret = credentials(entry);
  if (!secret) return unavailable;
  const password = form.get("passcode");
  if (typeof password !== "string" || !password)
    return { success: false, error: "Enter the password." };

  // Only trust the hosting platform's overwritten address on that platform.
  const h = await headers();
  const client = deployed() ? h.get("x-vercel-forwarded-for") : null;
  const release = attempts.reserve(slug, client || "local");
  if (!release) return limited;
  let ok = false;
  try {
    if (deployed()) {
      const status = await sharedLimit(slug, client);
      if (status !== "allowed") return status === "limited" ? limited : unavailable;
    }
    ok = await verifyPassword(password, secret.hash);
    if (!ok) return { success: false, error: "That password isn't right. Try again." };
    (await cookies()).set(cookieName(entry), signSession(entry.slug, secret), {
      httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: lifetime,
    });
    return { success: true };
  } catch {
    return unavailable;
  } finally {
    release(ok);
  }
}
