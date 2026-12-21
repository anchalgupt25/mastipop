// Flow 04 (decisions 2026-12-15): guests added by number get a personal link the host sends themselves.
import { describe, expect, it } from "vitest";
import { guestMessage, guestStatus, normalizePhone, sendLinks, showPhone } from "@/invites/rules";

describe("a guest's number", () => {
  it.each([
    ["(408) 555-1234", "14085551234"],
    ["408.555.1234", "14085551234"],
    ["+1 408 555 1234", "14085551234"],
    ["1-408-555-1234", "14085551234"],
    ["+91 98765 43210", "919876543210"],
    ["0091 98765 43210", "919876543210"],
    ["+44 7911 123456", "447911123456"],
  ])("%s → %s", (raw, want) => expect(normalizePhone(raw)).toBe(want));

  it.each(["", "555-1234", "(408) 555-12345678901", "call me", "408-555-1234 ext 2", "1-011-555-1234", "+0 123 456 789"])("refuses %j", (raw) => {
    expect(normalizePhone(raw)).toBeNull();
  });

  it("shows US numbers the US way, others with their country code", () => {
    expect(showPhone("14085551234")).toBe("(408) 555-1234");
    expect(showPhone("919876543210")).toBe("+919876543210");
  });
});

describe("the personal message and send links", () => {
  const url = "https://mastipop.com/p/abcdefghijklmnop?g=QRSTUVWXYZabcdef";
  it("greets the guest by first name and carries their own link", () => {
    expect(guestMessage("Aarav turns 5", "Priya Shah", url)).toBe(`Hi Priya! Aarav turns 5. You're invited. Please RSVP here: ${url}`);
  });
  it("opens the host's own WhatsApp, or a text, to that number with the message ready", () => {
    const l = sendLinks("14085551234", "Hi & bye");
    expect(l.whatsapp).toBe("https://wa.me/14085551234?text=Hi%20%26%20bye");
    expect(l.text).toBe("sms:+14085551234?&body=Hi%20%26%20bye");
  });
});

describe("where each guest is", () => {
  const t = new Date();
  it.each([
    [{ sentAt: null, openedAt: null, response: null }, "not_sent"],
    [{ sentAt: t, openedAt: null, response: null }, "sent"],
    [{ sentAt: t, openedAt: t, response: null }, "opened"],
    [{ sentAt: null, openedAt: t, response: null }, "opened"],
    [{ sentAt: t, openedAt: t, response: "maybe" as const }, "maybe"],
  ])("%j → %s", (g, want) => expect(guestStatus(g)).toBe(want));
});
