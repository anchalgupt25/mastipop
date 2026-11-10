# Kickoff prompt for Claude Code

Open Terminal, then run `cd ~/Documents/"Venture - MastiPop"` and `claude`. Paste everything below the line as your first message.

---

I'm Aanchal, founder of MastiPop. I'm a product manager, not a full-time engineer, so explain anything I need to do in plain steps (what to click, what to copy where). We're building the **alpha** of MastiPop in this folder: a host website, a vendor app (PWA) and an ops console, all in one codebase. The code will live in my GitHub repo: https://github.com/anchalgupt25/mastipop (private, created for this).

This folder already has the full spec. Please work in four phases and **stop for my OK at the end of each one**.

## Phase 1: Read everything (no code)
Read, in this order:
1. `CLAUDE.md` (your rules for this repo)
2. `README.md`
3. Every file in `docs/`, including `docs/flows/` and `docs/open-questions.md`
4. `config/business-rules.json` and `evals/`
5. `docs/prototypes.md`, then the prototype source files in `docs/prototypes/`. These are the visual and behaviour reference for every screen; `prototypes.md` explains how to read the `.dc.html` format. Open `docs/prototypes/standalone/waitlist.html` too, since slice 1 starts from it.
6. Skim `docs/reference/vision-doc.md` for background only. `docs/` wins where they differ. Ignore `docs/reference/archive/`.

Then tell me, briefly:
- what we're building, in your own words (5–8 lines), so I can check you understood it
- your proposed tech stack, confirming or challenging `CLAUDE.md` § Stack

## Phase 2: Reconcile my decisions
I answered every question in `docs/open-questions.md`; **my answers in the brackets are decisions**, not suggestions. Some of them conflict with other docs that were written before I answered. Known ones:
- Q2 says commission is 10%. `business-rules.md` §1.1 and the config still have a 5% tier for vendors priced below the market average. Ask me whether 5% stays.
- Q10 says use Meta login or API for Instagram/Facebook. `alpha-scope.md` lists Meta's API as out of the alpha.
- Q14 describes venue suggestions by Mia. Check `alpha-scope.md` and flow 02 match.
- Q15 says cake is part of the package, paid through MastiPop. `business-rules.md` §1.4 item 8 and `decisions.md` say cake is a direct sale with no commission.
- Q18 says no planning fee in the pilot, with payments by Zelle through MastiPop. Check `business-rules.md`, the config and flow 03.
- Q6 refund wording: confirm the exact rule with me before it goes into config.

Find any other conflicts too. Then show me a list of proposed edits (file → what changes) and **wait for my OK**. After I approve, update the docs and config, move the answered questions into `docs/decisions.md` with today's date, and leave `open-questions.md` holding only what's still open.

## Phase 3: Accounts and setup guide
Write `docs/setup-accounts.md`: every account or service we need for the alpha, **in the order we need them**, with:
- what it's for in MastiPop, and which slice first needs it
- free tier or expected monthly cost at alpha scale
- exact sign-up steps for me, and which settings to choose
- which keys or values I give you, and the `.env` variable name for each
- anything with a long approval time (WhatsApp Business verification and template approval, domain email setup), flagged so I start it right away

Expect at least GitHub (done), Vercel, Supabase, the domain registrar and DNS for mastipop.com, Resend, Twilio (Verify for SMS codes, and the WhatsApp Business sender), Meta Business Manager (WhatsApp Business and, if we keep Q10, the Instagram/Facebook API), the Anthropic API (with a spend limit), PostHog and Sentry. Only ask me for what slices 0 and 1 need right now; everything else uses the fake adapters until its slice.

Also set up git: initialise this folder, connect it to my GitHub repo (pull first if it isn't empty), add the `.gitignore` that's here, and make the first commit on `main` with the docs only. Tell me if I need to sign in to GitHub on this Mac (for example with `gh auth login`), and walk me through it.

## Phase 4: Plan slices 0 and 1
From `docs/build-plan.md`, give me the plan for slice 0 (foundations) and slice 1 (waitlist site): folder structure, packages, data tables, the tests you'll write first, and what I'll be able to see or click when each is done. **Wait for my OK, then build slice 0 only**, tests first, on a branch `slice-0-foundations`, then open a pull request.

## How we work (every slice after this)
- One slice at a time, in a branch, with a pull request. You stop after each slice and show me the test results and how to try it.
- Tests first, for every rule and acceptance criterion. Evals for anything Mia does.
- Never hard-code numbers from `business-rules.md`; read them from config.
- Never commit secrets. Nothing real is sent from dev or test builds.
- If something in the docs is unclear or missing, ask me rather than guessing, and add it to `open-questions.md`.
- Keep `build-plan.md` (status) and `decisions.md` up to date as you go.
- When you need me to do something outside the code (an account, a setting, a DNS record), tell me exactly what to do, step by step, and why.
