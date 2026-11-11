/** Analytics only when the visitor hasn't asked not to be tracked (Do Not Track or Global Privacy Control). */
export function analyticsAllowed(nav: { doNotTrack?: string | null; globalPrivacyControl?: boolean }): boolean {
  if (nav.globalPrivacyControl === true) return false;
  return nav.doNotTrack !== "1" && nav.doNotTrack !== "yes";
}
