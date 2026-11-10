# MastiPop

Agentic marketplace for organising and planning birthday parties and more: a 5-minute task for parents.

## Build pack

Everything Claude Code needs to start building the host website, the vendor app and the ops console. Drafted by Claude on Nov 9, 2026 from the Vision doc (rev 98), the prototypes and decisions in chat.

## How to use it
1. Review the files marked **You review** below. Fix numbers and answer `docs/open-questions.md`.
2. Add the files marked **You create**.
3. Create the repo and put this folder's contents at its root (`CLAUDE.md` must be at the root).
4. Open Claude Code in the repo and say: *"Read CLAUDE.md and docs/. Then build slice 0 from docs/build-plan.md, tests first."*

## What's here

| File | Status | Your part |
|---|---|---|
| `CLAUDE.md` | Drafted | **You review**: stack, hard rules |
| `docs/alpha-scope.md` | Drafted | **You review**: especially the Out list |
| `docs/business-rules.md` | Drafted | **You review every number** |
| `config/business-rules.json` | Drafted | Matches business-rules.md; Claude Code keeps them in sync |
| `docs/data-model.md` | Drafted | Skim the state diagrams |
| `docs/flows/01–09` | Drafted | **You review** copy and acceptance criteria in 01, 05, 07 first |
| `docs/mia-agent-spec.md` | Drafted | **You review** tone and "Never does" |
| `docs/message-templates.md` | Drafted | **You review**: these get submitted to WhatsApp |
| `docs/design-tokens.md` | Decided | — |
| `docs/test-plan-and-evals.md` | Drafted | Read §5, your inputs |
| `evals/*.jsonl` | Starter cases (52, 7 suites) | Grow with real data |
| `docs/build-plan.md` | Drafted | **You reconcile** with your Grok tracker |
| `docs/decisions.md` | Drafted | Keep adding |
| `docs/setup-accounts.md` | Started Nov 10 | **You do**: tools, then accounts, in the order listed |
| `docs/open-questions.md` | 6 open (R1–R6); Q1–Q18 answered | **You answer** (defaults are given) |
| `docs/prototypes.md` + `docs/prototypes/` | Prototype source files (host, guest, explorer, vendor, waitlist) | Refresh a file when you change that prototype |
| `docs/reference/` | Vision doc (Markdown + PDF), host prototype PDF, vendor interview guide; `archive/` holds superseded specs | Background only |

## You create
- `evals/` real cases: 20–30 host conversations from your interviews, 50 vendor replies, 5–10 rate cards (see `docs/test-plan-and-evals.md` §5).
- `docs/legal/`: vendor agreement and privacy policy, once the lawyer has worded them.
- `.env` values: you'll get the keys from the accounts in the build plan's "Start now" list. Never commit them.
