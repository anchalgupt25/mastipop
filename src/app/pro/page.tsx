// Vendor onboarding with Mia (flow 05). The shell is static; the chat loads from the server.
import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import { VendorChat } from "@/components/vendor/VendorChat";
import { config } from "@/config";

export default function VendorPage() {
  return (
    <div className="plan-page">
      <header className="plan-head">
        <Link href="/pro">
          <Wordmark className="!text-[22px]" />
        </Link>
        <nav aria-label="Pro app" className="pro-nav">
          <Link href="/pro/profile">My profile</Link>
          <Link href="/pro/signin" className="linkish">
            Sign in
          </Link>
        </nav>
      </header>
      <VendorChat
        codeTtlMinutes={config.auth.otp_ttl_minutes}
        minPhotos={config.vendor_p0.min_work_photos_alpha}
        terms={{
          commissionPct: config.commission.vendor_pct,
          firstPayoutPct: config.vendor_payouts.first_pct_of_price,
          finalPayoutPct: config.vendor_payouts.final_pct_of_price,
          firstPayoutHours: config.vendor_payouts.first_due_hours_after_booked,
          founding: config.founding_pros.enabled
            ? { limit: config.founding_pros.limit, months: config.founding_pros.months, pct: config.founding_pros.commission_pct }
            : null,
        }}
      />
    </div>
  );
}
