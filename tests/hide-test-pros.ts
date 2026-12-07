// After a test run, hide the test pros it made (+1 555 phones, @example.com emails) from the /ops
// New pros board on this computer, so the board only shows the founder's own tries. Same rule and
// same local-only safety check as `pnpm db:clean-test-pros`. Runs after the whole run, never during it,
// so tests that look at the board still see their pros.
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export function hideTestPros(): void {
  try {
    execFileSync(process.execPath, [join(process.cwd(), "scripts", "clean-test-pros.mjs")], { stdio: "inherit" });
  } catch {
    console.warn("Couldn't hide test pros; run pnpm db:clean-test-pros by hand.");
  }
}
