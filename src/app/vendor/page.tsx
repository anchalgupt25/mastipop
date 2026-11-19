// Vendor onboarding with Mia (flow 05). The shell is static; the chat loads from the server.
import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import { VendorChat } from "@/components/vendor/VendorChat";
import { config } from "@/config";

export default function VendorPage() {
  return (
    <div className="plan-page">
      <header className="plan-head">
        <Link href="/vendor">
          <Wordmark className="!text-[22px]" />
        </Link>
        <Link href="/vendor/signin" className="linkish">
          Sign in
        </Link>
      </header>
      <VendorChat codeTtlMinutes={config.auth.otp_ttl_minutes} minPhotos={config.vendor_p0.min_work_photos_alpha} />
    </div>
  );
}
