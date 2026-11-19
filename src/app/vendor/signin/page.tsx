// "Welcome back" sign-in for vendors (flow 06): one field, a code, then the app.
import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import { VendorSignIn } from "@/components/vendor/VendorSignIn";
import { config } from "@/config";

export const metadata = { title: "Sign in · MastiPop for vendors" };

export default function VendorSignInPage() {
  return (
    <div className="plan-page">
      <header className="plan-head">
        <Link href="/vendor">
          <Wordmark className="!text-[22px]" />
        </Link>
      </header>
      <main className="signin">
        <h1>Welcome back</h1>
        <VendorSignIn codeTtlMinutes={config.auth.otp_ttl_minutes} />
      </main>
    </div>
  );
}
