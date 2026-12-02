// Parents' planning is off on the live site until it's switched on (src/site.ts hostPlanningOpen):
// every /plan page sends visitors to the waitlist instead.
import { redirect } from "next/navigation";
import { hostPlanningOpen } from "@/site";

export default function PlanLayout({ children }: { children: React.ReactNode }) {
  if (!hostPlanningOpen()) redirect("/");
  return children;
}
