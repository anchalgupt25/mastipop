// My profile (flow 05 "My profile"): the pro sees and changes their profile any time.
import type { Metadata } from "next";
import { ProHeader } from "@/components/vendor/ProHeader";
import { ProProfile } from "@/components/vendor/ProProfile";
import { config } from "@/config";

export const metadata: Metadata = { title: "My profile · MastiPop Pros" };

export default function MyProfilePage() {
  return (
    <div className="plan-page">
      <ProHeader current="/pro/profile" />
      <ProProfile minPhotos={config.vendor_p0.min_work_photos_alpha} />
    </div>
  );
}
