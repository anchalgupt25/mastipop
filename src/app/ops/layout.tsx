// The founder's console (flow 09). Every page and action checks the /ops sign-in.
import type { Metadata } from "next";
import "../plan/plan.css";
import "./ops.css";

export const metadata: Metadata = { title: "Ops · MastiPop", robots: { index: false, follow: false } };

export default function OpsLayout({ children }: { children: React.ReactNode }) {
  return <div className="plan-page ops">{children}</div>;
}
