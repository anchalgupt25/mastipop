"use client";
// /ops sign-in: email, then a 6-digit code on each new device. Local test builds show the code.
import { useEffect, useState, useTransition } from "react";
import { sendOpsCode, verifyOpsCode, type SignInView } from "@/app/ops/actions";

export function OpsSignIn() {
  const [view, setView] = useState<SignInView>({ stage: "email" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pending, start] = useTransition();
  // Signed in: a full load of /ops, so nothing from before sign-in is reused.
  useEffect(() => {
    if (view.stage === "done") window.location.replace(new URL("/ops", window.location.origin).href);
  }, [view.stage]);

  if (view.stage === "done") {
    return (
      <p className="plan-loading" role="status">
        Signed in. Opening ops…
      </p>
    );
  }

  return (
    <form
      className="plan-widget stack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const next = view.stage === "email" ? await sendOpsCode(email) : await verifyOpsCode(view.email ?? email, code);
          setView(next);
        });
      }}
    >
      <h1 className="ops-title">Founder sign-in</h1>
      {view.stage === "email" ? (
        <>
          <label htmlFor="ops-email">Email</label>
          <input id="ops-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <button type="submit" className="primary" disabled={pending || !email.trim()}>
            Send me a code
          </button>
        </>
      ) : (
        <>
          <p className="fine">If {view.email} can use ops, a code is on its way.</p>
          {view.devCode && (
            <p className="ops-devcode" role="note">
              Test build: your code is <strong>{view.devCode}</strong>
            </p>
          )}
          <label htmlFor="ops-code">Code</label>
          <input id="ops-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required />
          <button type="submit" className="primary" disabled={pending || !code.trim()}>
            Sign in
          </button>
          <button type="button" className="linkish" onClick={() => setView({ stage: "email" })}>
            Use a different email
          </button>
        </>
      )}
      {view.error && (
        <p className="plan-error" role="alert">
          {view.error}
        </p>
      )}
    </form>
  );
}
