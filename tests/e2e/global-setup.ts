// Runs once before the e2e tests: free the dates earlier test runs' jobs left on sample pros.
import { releaseTestJobs } from "../release-test-jobs";

export default async function globalSetup() {
  await releaseTestJobs();
}
