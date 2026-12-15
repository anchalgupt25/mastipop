// My profile (flow 05 "My profile"): the pro sees and changes their profile any time.
import type { Metadata } from "next";
import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";
import { ProProfile } from "@/components/vendor/ProProfile";
import { config } from "@/config";

export const metadata: Metadata = { title: "My profile · MastiPop Pros" };

export default function MyProfilePage() {
  return (
    <div className="plan-page">
      <header className="plan-head">
        <Link href="/pro">
          <Wordmark className="!text-[22px]" />
        </Link>
        <nav aria-label="Pro app" className="pro-nav">
          <Link href="/pro">Chat with Mia</Link>
          <Link href="/pro/profile" aria-current="page">
            My profile
          </Link>
        </nav>
      </header>
      <ProProfile minPhotos={config.vendor_p0.min_work_photos_alpha} />
    </div>
  );
}
