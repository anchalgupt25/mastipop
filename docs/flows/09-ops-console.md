# 09 · Ops console (`/ops`)

> Status: DRAFT from Vision doc §Ops console. Founder-only (allow-list of emails, plus a fresh code on each new device).

## Screens
| Screen | Shows | Actions |
|---|---|---|
| Today | promises at risk, photo checks waiting, payouts due, flags | jump to item |
| Vendor approvals | profile as hosts see it, sources, Mia's pre-vetting report with evidence, photos with reverse-search links | Approve · Needs info (with note to vendor) · Not now |
| Package approvals | held package as the host sees it, plus vendor cost, commission, fee, ranked vendors per category | Approve and send asks · Edit · Reject with note |
| Inbox | unclassified free text, photo-check rounds past 24 h, change requests | Reply as Mia (reviewed) · Tap outcome |
| Booking timeline | every transition, message, approval and model call, in order | Override (through `transition()`, reason required) |
| Money ledger | host payments (20% · 50% · 30%) due and received; payouts waiting, due and paid; Class A direct payments with host and baker confirmations; refunds due | Record payment · Record refund · Mark paid (sends `payout_sent`) · Release 80% early (reason required) |
| Vendor ID | vendors awaiting the alpha ID check | Mark ID checked |
| Vendors / Hosts | search and detail | edit with an audit row |
| Model config | `model_config` rows | change model or rollout (logged) |

## Acceptance criteria
- Every action writes an `approvals` or `transitions` row with the founder as actor.
- An override can't skip the transition table unless "force" is ticked and a reason is given; both are logged.
- Mark paid requires a reference (Zelle confirmation) and amount; the amount must equal the due amount, or note why.
- An 80% payout can't be marked paid while it's waiting on the host's party-day payment, unless the founder overrides with a reason.
- A direct payment not confirmed by both sides within 24 h raises `direct_payment_unconfirmed`.
- The approval screen loads in under 2 s with 50 pending items.
- Nothing in `/ops` is reachable without the allow-list; the API checks it too.
