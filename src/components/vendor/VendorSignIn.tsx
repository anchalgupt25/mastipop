"use client";
// Flow 06 (vendors): one field, "Phone number or email", then a 6-digit code. The same message shows
// whether or not the number has an account.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { finishSignIn, startSignIn, type SignInView } from "@/app/pro/actions";

export function VendorSignIn({ codeTtlMinutes }: { codeTtlMinutes: number }) {
  const [v, setV] = useState<SignInView>({ stage: "contact" });
  const [contact, setContact] = useState("");
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    if (!v.done) return;
    // A quote link that was already used sends the pro here with ?next=/pro/quote/<id> (flow 10).
    const next = new URLSearchParams(window.location.search).get("next") ?? "";
    router.push(/^\/pro\/quote\/[0-9a-f-]{36}$/.test(next) ? next : "/pro");
  }, [v.done, router]);

  if (v.done) {
    return (
      <p role="status" className="plan-loading">
        Signing you in…
      </p>
    );
  }

  if (v.stage === "contact") {
    return (
      <form
        className="plan-widget stack"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => setV(await startSignIn(contact)));
        }}
      >
        <label htmlFor="contact">Phone number or email</label>
        <input id="contact" value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="username" placeholder="(408) 555-0142" />
        {v.error && (
          <p className="plan-error" role="alert">
            {v.error}
          </p>
        )}
        <button type="submit" className="primary" disabled={pending || !contact.trim()}>
          Send me a code
        </button>
      </form>
    );
  }

  return (
    <form
      className="plan-widget stack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setV(await finishSignIn(v.contact ?? "", code)));
      }}
    >
      <p className="hint">
        {v.channel === "sms" ? "I texted" : "I emailed"} a 6-digit code to {v.shownAs}. It works for {codeTtlMinutes} minutes.
      </p>
      {v.devCode && <p className="fine">Test build only, nothing was sent. Your code is {v.devCode}.</p>}
      <label htmlFor="code">6-digit code</label>
      <input id="code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
      {v.error && (
        <p className="plan-error" role="alert">
          {v.error}
        </p>
      )}
      <button type="submit" className="primary" disabled={pending || code.trim().length !== 6}>
        Sign in
      </button>
      <div className="chips">
        <button type="button" className="linkish" disabled={pending} onClick={() => start(async () => setV(await startSignIn(v.contact ?? "")))}>
          Resend
        </button>
        <button
          type="button"
          className="linkish"
          disabled={pending}
          onClick={() => {
            setCode("");
            setContact("");
            setV({ stage: "contact" });
          }}
        >
          {v.channel === "sms" ? "Use email instead" : "Use my phone instead"}
        </button>
      </div>
    </form>
  );
}
