// Flow 05 step 9: the partner terms in plain words. Every number comes from config.
import type { Config } from "@/config";

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

export function termsSummary(cfg: Config): string[] {
  const reply = cfg.timers.vendor_reply_window_daytime_minutes / 60;
  return [
    "MastiPop books you for the party and sets the price to the family. The family's price is never shown to you, and yours is never shown to them.",
    `You receive your price minus MastiPop's ${cfg.commission.vendor_pct}% commission, whatever the family pays. Each job offer shows what you receive.`,
    `You're paid ${cfg.vendor_payouts.first_pct_of_price}% of your price within ${cfg.vendor_payouts.first_due_hours_after_booked} hours of the party being booked, and ${cfg.vendor_payouts.final_pct_of_price}% on party day after you send your setup photo.`,
    `Please answer job offers within ${reply} daytime hours (${clock(cfg.timers.daytime_start)} to ${clock(cfg.timers.daytime_end)}).`,
    "No direct deals with clients you meet through MastiPop.",
    "You only take the jobs you want.",
    ...(cfg.founding_pros.enabled
      ? [
          `Founding pros: if you're one of the first ${cfg.founding_pros.limit} pros we approve, MastiPop keeps ${cfg.founding_pros.commission_pct}% of your price for your first ${cfg.founding_pros.months} months, then ${cfg.commission.vendor_pct}%. In return, we ask for your honest feedback on signing up and on your first jobs.`,
        ]
      : []),
  ];
}
