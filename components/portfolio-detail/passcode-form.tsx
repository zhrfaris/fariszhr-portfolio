"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { unlockPost } from "@/lib/cases/unlock";

const feedback = {
  incorrect: "Incorrect password. Try again.",
  empty: "Enter your password to continue.",
  unavailable: "Couldn’t check your password. Try again.",
  limited: "Too many attempts.",
};

export default function PasscodeForm({ email, slug }: { email: string; slug: string }) {
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<keyof typeof feedback>();
  const [remaining, setRemaining] = useState(0);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!remaining) return;
    const timer = window.setTimeout(() => {
      setRemaining(remaining - 1);
      if (remaining === 1) setError(undefined);
    }, 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  useEffect(() => {
    const viewport = window.visualViewport;
    const region = panel.current!;
    function fit() {
      const inset = viewport ? Math.max(0, innerHeight - viewport.height - viewport.offsetTop) : 0;
      region.style.setProperty("--keyboard", inset + "px");
      if (inset > 0 && input.current === document.activeElement) {
        region.scrollIntoView({ block: "end", behavior: "instant" });
      }
    }
    function reveal() {
      region.toggleAttribute("data-revealed", window.scrollY > 0 || document.documentElement.scrollHeight <= innerHeight);
    }
    reveal();
    window.addEventListener("scroll", reveal, { passive: true });
    fit();
    viewport?.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("scroll", reveal);
      viewport?.removeEventListener("resize", fit);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || remaining) return;
    if (!input.current?.value) {
      setError("empty");
      input.current?.focus({ preventScroll: true });
      return;
    }
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    try {
      const result = await unlockPost(slug, form);
      if (result.success) return; // Next refreshes server components on cookie writes.
      setError(result.error);
      setRemaining(result.retryAfter ?? 0);
      if (result.error === "incorrect") input.current?.select();
    } catch {
      setError("unavailable");
    }
    setPending(false);
    input.current?.focus({ preventScroll: true });
  }

  return (
    <div className="reading-gate" ref={panel}>
      <form className="reading-card" method="post" onSubmit={submit} aria-busy={pending}>
        {error && <div role="alert" id="passcode-error">
          {feedback[error]}{remaining > 0 && " Try again in " + Math.floor(remaining / 60) + ":" +
            String(remaining % 60).padStart(2, "0") + "."}
        </div>}
        <div className="reading-id">
          <strong>Continue reading</strong>
          <a href={"mailto:" + email}>Request access</a>
        </div>
        <div className="reading-unlock">
          <input ref={input} type="password" name="passcode" id="passcode"
            autoComplete="current-password" placeholder="Enter password" aria-label="Case study password"
            aria-invalid={!!error} aria-describedby={error ? "passcode-error" : undefined}
            readOnly={pending} onChange={() => { if (!remaining) setError(undefined); }} />
          <button type="submit" disabled={pending || remaining > 0}>{pending ? "Checking…" : "Unlock"}</button>
        </div>
      </form>
    </div>
  );
}
