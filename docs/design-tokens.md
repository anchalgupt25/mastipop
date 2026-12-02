# Design tokens and voice

> Status: decided. One brand, logo, agent and voice across both apps; **host website pink-led, vendor app marigold-led** (subtle, so it feels like jobs and earnings rather than a party). Keep the **original host prototype's** clean, sharp, high-end structure; the Nov 10 host prototype has it in the current colours. Q9 (Nov 10): host pink is #D6336C; no coral. **Mia takes each app's lead colour: pink on the host website, marigold on the vendor app** (founder, Nov 10, replaces "marigold on both").

## Colour
| Token | Value | Use |
|---|---|---|
| `paper` | #FBF7F1 | page background |
| `surface` | #FFFFFF | cards |
| `line` | #EFE7DB | borders |
| `ink` | #2B1A12 | text, dark buttons |
| `ink-muted` | #6B5A4E | secondary text (passes 4.5:1 on paper) |
| `ink-2` | #54453B | body text on paper (softer than ink) |
| `line-strong` | #E3D8C8 | input and chip borders |
| `pink-deep` | #A81F50 | pink text on pink-soft, hover on pink buttons, error text |
| `pink` | #D6336C | **host primary accent**, **Mia's avatar on the host website**, the balloon in the logo |
| `pink-soft` | #FCE7EF | host tints |
| `marigold` | #F0A93B | **vendor primary** (buttons, progress) and **Mia's avatar in the vendor app**; small accents on host (voice button, toggles, rating dots) |
| `marigold-soft` | #FFF0CC | vendor tints, "New job" badges |
| `marigold-ink` | #6F4700 | text on marigold-soft |
| `money` | #0F6A45 | earnings and "You receive" |
| `money-soft` | #E6F4EC | earnings tints |
| `focus` | #2B1A12, 3 px outline, 2 px offset | keyboard focus |

Rules: text contrast ≥ 4.5:1; colour is never the only signal; status uses a label plus colour; no emoji in UI.

## Type
- Headings and wordmark: **Bricolage Grotesque** 700/800, letter-spacing −0.4 px.
- Body: **Figtree** 400/500/600/700. Base 15–16 px, line height 1.4.
- Load with `next/font`; no layout shift.

## Shape and spacing
- Radius: cards 24 px, sheets 20 px, buttons pill (999 px), photos 12–14 px.
- Spacing scale: 4, 8, 12, 16, 20, 24, 32.
- Touch targets ≥ 44 px; primary buttons 54 px tall.

## Components (build once, use everywhere)
`Button` (primary · ghost · text), `Chip` (toggle, aria-pressed), `MiaBubble`, `MeBubble`, `Composer`, `TypingDots`, `Card`, `Sheet`, `Badge`, `PhotoTile` (with source badge), `Meter` ("Almost ready for jobs"), `EarnRow`, `TabBar`, `Toast`, `Stepper` (counters).

## Logo
The wordmark "mastipop" with the **o** drawn as a pink balloon on a string. Mia's avatar is a round balloon/chat bubble with three dots. Use the SVG from the vendor prototype as the source until the final logo file exists. Run trademark and App Store checks on "MastiPop" before launch.

## Voice
- **Say "pros", never "vendors", in anything people read** (screens, Mia, emails, texts). The people who do the parties are **MastiPop Pros** ("Join as a MastiPop Pro"); to parents they're "vetted local pros". "Vendor" stays the internal word in code, tables and these docs.
- **To pros, the people who book are "clients"**, never parents or families: parties include bridal showers and corporate events. The parents' own pages still speak to parents.
- Mia speaks in first person; MastiPop is "we" only in legal and footer text.
- One idea per sentence. Ask one thing at a time.
- Say what happens next and when ("I'll confirm your pros by 6 pm tomorrow").
- Never: "Act now", fake scarcity, "compare at" prices that aren't real, or blame ("You forgot…").
- Examples: ✅ "Any one is enough." ✅ "A rough price is fine for now." ❌ "Complete all 5 steps to continue."
