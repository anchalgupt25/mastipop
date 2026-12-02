// Flow 05 edge case: outside the launch area → saved and waitlisted. ZIP prefixes live in config.
import type { Config } from "@/config";

export function inLaunchArea(zip: string, cfg: Config): boolean {
  const z = zip.trim();
  if (!/^\d{5}$/.test(z)) return false;
  return cfg.vendor_onboarding.launch_area_zip_prefixes.some((p) => z.startsWith(p));
}
