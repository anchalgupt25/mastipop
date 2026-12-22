"use client";
// Flow 06 (vendors): one field, then a 6-digit code. Email only while texts are off
// (auth.vendor_signin_by_text). The same message shows whether or not the email has an account.
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { finishSignIn, startSignIn, type SignInView } from "@/app/pro/actions";
import { CONTACT_EMAIL } from "@/site";

/** Where to look for an emailed code: it often lands in spam or Promotions. */
export function SpamHint() {
  return <p className="fine">Check your spam or Promotions folder for &ldquo;Your MastiPop code&rdquo;.</p>;
}

function NeedHelp() {
  return (
    <p className="fine">
      Need help? <a href={`mailto:${CONTACT_EMAIL}`}>Email the MastiPop team</a>.
    </p>
  );
}

export function VendorSignIn({ codeTtlMinutes, resendCooldownSeconds, byText }: { codeTtlMinutes: number; resendCooldownSeconds: number; byText: boolean }) {
  const [v, setV] = useState<SignInView>({ stage: "contact" });
  const [contact, setContact] = useState("");
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  // Resend waits a moment after each code goes out, so pros don't tap again before it arrives.
  const [now, setNow] = useState(0);
  const [readyAt, setReadyAt] = useState(0);
  const left = Math.max(0, Math.ceil((readyAt - now) / 1000));
  useEffect(() => {
    if (readyAt <= Date.now()) return;
    const t = setInterval(() => {
      const at = Date.now();
      setNow(at);
      if (at >= readyAt) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [readyAt]);
  const send = (to: string) =>
    start(async () => {
      const next = await startSignIn(to);
      if (next.stage === "code") {
        setNow(Date.now());
        setReadyAt(Date.now() + resendCooldownSeconds * 1000);
      }
      // A Resend that can't go out keeps the code screen: the code already sent still works.
      setV((prev) => (prev.stage === "code" && next.stage !== "code" ? { ...prev, error: next.error, help: next.help } : next));
    });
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

  if (v.stage === "no_profile") {
    return (
      <div className="plan-widget stack">
        <p className="hint">
          I couldn&rsquo;t find a MastiPop profile with {v.shownAs}. If you signed up with a different email, please try that one.
        </p>
        <button
          type="button"
          className="primary"
          onClick={() => {
            setCode("");
            setContact("");
            setV({ stage: "contact" });
          }}
        >
          Try another email
        </button>
        <p className="fine">
          New to MastiPop? <a href="/pro">Start your profile</a>.
        </p>
        <NeedHelp />
      </div>
    );
  }

  if (v.stage === "contact") {
    return (
      <form
        className="plan-widget stack"
        onSubmit={(e) => {
          e.preventDefault();
          send(contact);
        }}
      >
        <label htmlFor="contact">{byText ? "Phone number or email" : "Email"}</label>
        {byText ? (
          <input id="contact" value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="username" placeholder="(408) 555-0142" />
        ) : (
          <input id="contact" type="email" inputMode="email" value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="email" placeholder="you@example.com" />
        )}
        {!byText && <p className="fine">Use the email you gave when you signed up.</p>}
        {v.error && (
          <p className="plan-error" role="alert">
            {v.error}
          </p>
        )}
        {v.help && <NeedHelp />}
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
      {v.channel === "email" && <SpamHint />}
      {v.devCode && <p className="fine">Test build only, nothing was sent. Your code is {v.devCode}.</p>}
      <label htmlFor="code">6-digit code</label>
      <input id="code" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
      {v.error && (
        <p className="plan-error" role="alert">
          {v.error}
        </p>
      )}
      {v.help && <NeedHelp />}
      <button type="submit" className="primary" disabled={pending || code.trim().length !== 6}>
        Sign in
      </button>
      <div className="chips">
        <button type="button" className="linkish" disabled={pending || left > 0} onClick={() => send(v.contact ?? "")}>
          {left > 0 ? `Resend in ${left}s` : "Resend"}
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
          {!byText ? "Use a different email" : v.channel === "sms" ? "Use email instead" : "Use my phone instead"}
        </button>
      </div>
    </form>
  );
}
