// My calendar (flow 11): busy days, Google Calendar and the private jobs feed. The shell is static; the
// calendar loads from the server.
import type { Metadata } from "next";
import { ProCalendar } from "@/components/vendor/ProCalendar";
import { ProHeader } from "@/components/vendor/ProHeader";

export const metadata: Metadata = { title: "Calendar · MastiPop Pros" };

export default function CalendarPage() {
  return (
    <div className="plan-page">
      <ProHeader current="/pro/calendar" />
      <ProCalendar />
    </div>
  );
}
