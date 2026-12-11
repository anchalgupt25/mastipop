// Runs once after all e2e tests: hide the test pros they made from the local New pros board.
import { hideTestPros } from "../hide-test-pros";
import { releaseTestJobs } from "../release-test-jobs";

export default async function globalTeardown() {
  hideTestPros();
  await releaseTestJobs();
}
