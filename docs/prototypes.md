# Prototypes: visual and behaviour reference

The prototype **source files** live in `docs/prototypes/`, so Claude Code can read every screen, piece of copy, colour and interaction directly. No screenshots are needed. When the founder changes a prototype, refresh its file here (ask Claude in the MastiPop project to re-export it).

**The flow docs win where a prototype differs.** Prototypes use sample data and fake logic; never copy their logic into the product.

## Files
| File | What it shows | Source (private link) |
|---|---|---|
| `docs/prototypes/host-app/Main.dc.html` | **Host website, latest (Nov 10)**: pink-led, Mia pink. Intake in flow 02 order (venue first, listen before suggesting, priorities before budget, "Here's what I heard" summary), draft package with $0 fee line and promise, Hold my date → vendors confirmed → Book, Zelle 20/50/30 with cancellation rules, Pay your baker, invites with Approve design | https://claude.ai/artifact/D2HDwyKa7BF95yrypWB3w6 |
| `docs/prototypes/host-app/Guest.dc.html` | Guest RSVP page from an invite link (older colours) | https://claude.ai/artifact/SX3zfw9jjXhsxGCidKExFZ |
| `docs/prototypes/host-app/Explore.dc.html` | Explorer: no-account browsing, sample plan, save-your-party prompt | same |
| `docs/prototypes/host-app/VendorWhatsApp.dc.html` | Mia's WhatsApp messages to vendors and the replies to each button (pre-pivot; see `message-templates.md` for current wording) | same |
| `docs/prototypes/host-app/Logos.dc.html` | Logo and Mia avatar options (older colours) | same |
| `docs/prototypes/vendor-app/Main.dc.html` | **Vendor app**: chat-first onboarding, reading a source, code check, profile draft, photos, prices, terms, home, job offer with host photos, photo check, booked job, earnings | https://claude.ai/artifact/KtJXiv3zuhP27Y5uwVWUXD |
| `docs/prototypes/standalone/waitlist.html` | mastipop.com waitlist page (Nov 9). **Starting point for slice 1.** Opens in a browser. | — |
| `docs/prototypes/standalone/host-app.html` | Exported, runnable build of the latest host prototype (Nov 10). Opens in a browser. | https://mptestapp.netlify.app |
| `docs/prototypes/standalone/vendor-app.html` | Exported, runnable build of the vendor prototype (opens in a browser) | — |
| `docs/prototypes/standalone/vendor-app-oct.html` | Earlier vendor build (Netlify), before chat-first and photo check. History only. | https://mpop-xgyhu18736.netlify.app/ |
| `docs/reference/vision-doc.md` | The full Vision, Architecture & Requirements doc (rev 98) as Markdown. Background; `docs/` wins. | https://claude.ai/artifact/2zyADupG9QxWNiAm3JUagy |
| `docs/prototypes/archive/host-app-Main-oct19.dc.html` | Previous host Main (Oct 19, sage/coral, old intake order). History only. | https://claude.ai/artifact/SX3zfw9jjXhsxGCidKExFZ |
| `docs/reference/*.pdf` | PDF exports (Vision doc of Oct 31, host prototype, vendor interview guide) | — |
| `docs/reference/archive/` | Superseded Oct 15 "Party Agent" specs. Don't build from these. | — |

## How to read a `.dc.html` file
They're design-canvas components, not runnable pages on their own (they need the canvas runtime):
- Markup is inside `<x-dc>`. Styles are inline. `{{name}}` is a value from `renderVals()` in the `<script type="text/x-dc">` block at the bottom.
- `<sc-if value="{{x}}">` shows a block when `x` is true; `<sc-for list="{{items}}" as="m">` repeats it per item.
- Screens are switched by a `screen` value in state (look for `s.home`, `s.offer`, `s.booked`, …). Each screen is one `<sc-if>` block.
- The script's `fresh()` or constructor holds sample data and the copy; handlers like `accept`, `replyChanges` and `send` show the intended behaviour.

Use them for layout, hierarchy, copy, states and interactions. Rebuild the UI as real components per `design-tokens.md`.

## Known differences (docs win; founder is updating the prototypes)

Host `Main` was updated on Nov 10 to match flows 02–04; its sample venues, price ranges and Zelle details are placeholders (the real ones come from the `venues` table, `get_budget_options` and config).

| Prototype | Shows | Build instead |
|---|---|---|
| Host `Explore` | phone number and code to save a plan | email, flow 06 |
| Host `Guest` | "Remind me" ticked by default; "one package in 24 hours" | unticked; package shown after intake, vendors confirmed within 24 h of hold |
| Vendor `Main` | "MastiPop fee (7%)", "paid after the party" | 10% commission; 20% of the price within 24 h of booking, 70% after the setup photo |
| Host `Main` | "You pay what vendors charge. No MastiPop fees for you." | Retired (principal model, 2026-12-14): "One price for your whole party. Every pro is vetted by MastiPop, and nothing is added at checkout." |
| Vendor `Main` | no baker permit question | flow 05 step 8a |
| `waitlist.html` | emoji, food line, "Pay a small deposit", pink Mia, ZIP/event/when form | flow 01 |
