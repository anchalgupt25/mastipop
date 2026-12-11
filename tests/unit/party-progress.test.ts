// The bunting progress flags (host prototype garland), one case per booking stage.
import { describe, expect, it } from "vitest";
import { config } from "@/config";
import { partyProgress, progressLabel, type ProgressInput } from "@/package/progress";

const at = (over: Partial<ProgressInput>) => partyProgress({ started: true, stepNumber: 1, intakeCompleted: false, bookingState: "INTAKE", ...over }, config);
const states = (over: Partial<ProgressInput>) => at(over).map((f) => `${f.label}:${f.state}`);

describe("party progress flags", () => {
  it.each([
    ["just opened", { started: false }, ["Plan:active", "Package:todo", "Pros:todo", "Book:todo", "Invite:todo"]],
    ["mid-plan", { stepNumber: 6 }, ["Plan:active", "Package:todo", "Pros:todo", "Book:todo", "Invite:todo"]],
    ["plan done", { intakeCompleted: true }, ["Plan:done", "Package:active", "Pros:todo", "Book:todo", "Invite:todo"]],
    ["package shown", { intakeCompleted: true, bookingState: "PACKAGE_SHOWN" }, ["Plan:done", "Package:active", "Pros:todo", "Book:todo", "Invite:todo"]],
    ["date held", { intakeCompleted: true, bookingState: "SOURCING" }, ["Plan:done", "Package:done", "Pros:active", "Book:todo", "Invite:todo"]],
    ["pros confirmed", { intakeCompleted: true, bookingState: "CONFIRMED" }, ["Plan:done", "Package:done", "Pros:done", "Book:active", "Invite:todo"]],
    ["booked", { intakeCompleted: true, bookingState: "BOOKED", daysToParty: 21 }, ["Booked:done", "Invites:active", "Headcount:todo", "Party:todo"]],
    ["invite approved", { intakeCompleted: true, bookingState: "BOOKED", daysToParty: 21, invitesApproved: true, comingCount: 7 }, ["Booked:done", "Invites:done", "Headcount:active", "Party:todo"]],
  ])("%s", (_, over, expected) => {
    expect(states(over)).toEqual(expected);
  });

  it("says where the plan is, and the deposit from config", () => {
    expect(at({ stepNumber: 6 })[0].sub).toBe("6 of 13");
    expect(at({})[3].sub).toBe(`Pay ${config.host_payments.schedule[0].pct}%`);
    expect(at({ bookingState: "BOOKED", daysToParty: 21 })[3].sub).toBe("21 days");
    expect(at({ bookingState: "BOOKED", invitesApproved: true, comingCount: 7 })[2].sub).toBe("7 coming");
    expect(at({ bookingState: "BOOKED" })[1].sub).toBe("Make yours");
  });

  it("ends on Invite before booking, so hosts see invites come next", () => {
    expect(at({}).at(-1)).toEqual({ label: "Invite", sub: "After you book", state: "todo" });
  });

  it("reads well to a screen reader", () => {
    expect(progressLabel(at({ intakeCompleted: true }))).toBe("Your party: Plan, done; Package, in progress; Pros, to come; Book, to come; Invite, to come.");
  });
});
