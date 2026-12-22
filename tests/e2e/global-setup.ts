// Runs once before the e2e tests, before any test starts (so nothing races it).
import { clearTestCodes } from "../clear-test-codes";
import { releaseTestJobs } from "../release-test-jobs";

export default async function globalSetup() {
  // Free the dates earlier test runs' jobs left on sample pros.
  await releaseTestJobs();
  // Some tests sign in with fixed test addresses (ops@example.com and friends), whose hourly code
  // limit would otherwise stop a second or third run within the hour.
  await clearTestCodes();
}
