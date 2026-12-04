// "Welcome back" sign-in for vendors (flow 06): one field, a code, then the app.
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { signedInPro } from "@/app/pro/actions";
import { Wordmark } from "@/components/Wordmark";
import { VendorSignIn } from "@/components/vendor/VendorSignIn";
import { config } from "@/config";

export const metadata = { title: "Sign in · MastiPop Pros" };

/** Links in our messages come here. Already signed in on this phone: straight to their profile. */
async function ToProfileIfSignedIn() {
  await connection(); // per request: it reads the session and the clock
  if (await signedInPro()) redirect("/pro");
  return null;
}

export default function VendorSignInPage() {
  return (
    <div className="plan-page">
      <header className="plan-head">
        <Link href="/pro">
          <Wordmark className="!text-[22px]" />
        </Link>
      </header>
      <Suspense fallback={null}>
        <ToProfileIfSignedIn />
      </Suspense>
      <main className="signin">
        <h1>Welcome back</h1>
        <VendorSignIn codeTtlMinutes={config.auth.otp_ttl_minutes} />
      </main>
    </div>
  );
}
