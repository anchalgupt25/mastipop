import { OpsHeader } from "@/components/ops/OpsHeader";
import { OpsSignIn } from "@/components/ops/OpsSignIn";

export default function OpsSignInPage() {
  return (
    <>
      <OpsHeader title="Sign in" />
      <main className="plan-main">
        <OpsSignIn />
      </main>
    </>
  );
}
