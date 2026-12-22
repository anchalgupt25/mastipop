# Setup: tools and accounts

> Status: complete for the alpha, Nov 10, 2026. Prices are approximate at the time of writing; check each service's pricing page when you sign up.

**Golden rule for keys:** never paste a key, password or token into the Claude chat. When a key is needed, Claude tells you which file or settings screen to paste it into yourself. Local keys go in `.env.local`, which git ignores; live keys go in Vercel → Project → Settings → Environment Variables.

**Use `mastipopadmin@gmail.com` for every account below** (founder decision, Nov 10). It's also the contact address on the site and the reply-to on every email MastiPop sends. Emails are still *sent from* `hello@mastipop.com`, because Resend can only send from a domain we've verified, and Gmail addresses can't be used as a sender.

## Order and what each is for

⏳ = long approval time, **start this week** even though the slice that uses it is later.

| # | Service | What it does for MastiPop | First needed | Cost at alpha scale | When to do it |
|---|---|---|---|---|---|
| 1 | GitHub | holds the code; every slice is a pull request | Phase 3 | free | ✅ done; sign this Mac in (§1) |
| 1 | Mac tools (Homebrew, Node, pnpm, GitHub CLI) | run and test the code on your Mac | Phase 3 push | free | **now** (§1) |
| 2 | Docker Desktop | runs a private local database for development and tests | slice 0 | free | **now** (§2) |
| 3 | Domain mastipop.com + DNS | the web address; DNS records tell the internet where the site and email live | slice 1 | about $12–20/year | **now** (§3) |
| 4 | Business email (Google Workspace): **optional in the pilot**, since `mastipopadmin@gmail.com` is the contact | an address on the domain; Meta business verification is easier with one | ⏳ for Meta | about $7–8/user/month | **now** (§4) |
| 5 | Meta business portfolio + business verification | required for the WhatsApp Business sender and its display name | ⏳ slice 4 | free | **start now**, takes days to 2 weeks (§5) |
| 6 | Twilio account, WhatsApp sender, templates | WhatsApp job alerts to vendors and updates to booked hosts | ⏳ slice 4 | number about $1.15/month; WhatsApp a fraction of a cent to a few cents per message | **start now** after §5 (§6) |
| 7 | Supabase (2 projects) | the database, photo storage and data rules | slice 1 | free; Pro about $25/month once the pilot is live | before slice 1 (§7) |
| 8 | Vercel | puts the site online; a preview link for every pull request | slice 1 | free (Hobby); Pro $20/month before the public launch | before slice 1 (§8) |
| 9 | Resend | sends email: waitlist confirmations, sign-in codes, package and booking emails | slice 1 | free up to 3,000 emails/month (100/day) | before slice 1 (§9) |
| 10 | PostHog | counts each step of every flow (funnels), with no tracking cookies | slice 1 | free up to 1M events/month | before slice 1 (§10) |
| 11 | Twilio Verify | sends and checks vendor sign-in codes by SMS | slice 2 | about $0.05 per code plus SMS fees | at slice 2 (§11) |
| 12 | Anthropic API | Mia | slice 2 | pay as you go; expect $20–60/month in the alpha, capped by your limit | at slice 2 (§12) |
| 13 | Sentry | tells us when something breaks | slice 11 (can be earlier) | free (5,000 errors/month) | at slice 11 (§13) |
| 14 | Meta developer app (Instagram/Facebook login) | lets Mia read a vendor's Instagram/Facebook with their permission | after slice 3 | free | when convenient; review takes weeks, not urgent (§14) |
| 15 | Google Cloud app (Connect Google Calendar) | lets a pro share busy times from Google Calendar so they aren't asked about days they can't work | flow 11 | free | when you want Connect on (§15); Google's check can take a few weeks, and pros can tap busy days meanwhile |

**What Claude needs from you right now:** nothing for slice 0 (it runs entirely on your Mac with fake email, SMS, WhatsApp and Mia). For slice 1: the Supabase, Resend and PostHog values in §7, §9 and §10, and access to the domain's DNS (§3). Everything else stays on the fake adapters until its slice.

**Status (Nov 10):** mastipop.com is owned, with auto-renew on. MastiPop isn't registered as an LLC yet (planned for about mid-December 2026). Meta business verification (§5) needs the legal name and an official document, so §5 and §6 start once the LLC exists. WhatsApp is first needed at slice 4 and stays on the fake adapter until then.

---

## 1. Tools on this Mac (about 15 minutes)

Your Mac (Apple Silicon, macOS 26) already has git. It still needs Homebrew (an installer for developer tools), Node (runs the code), pnpm (installs the code's libraries) and the GitHub CLI (`gh`, lets this Mac push to your GitHub repo).

1. Open **Terminal** (press Cmd + Space, type `Terminal`, press Return).
2. Install Homebrew. Paste this line, press Return, and type your Mac password when asked. The password doesn't show as you type; that's normal.
   ```bash
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```
3. When it finishes, it prints **Next steps** with two commands. Run them. They're usually these two:
   ```bash
   echo 'eval "$(/opt/homebrew/bin/brew shellenv)"' >> ~/.zprofile
   ```
   ```bash
   eval "$(/opt/homebrew/bin/brew shellenv)"
   ```
4. Install Node, pnpm and the GitHub CLI:
   ```bash
   brew install node@24 pnpm gh
   ```
   Then make Node 24 the default:
   ```bash
   brew link --overwrite node@24
   ```
5. Check that they worked. Each line should print a version number:
   ```bash
   node --version && pnpm --version && gh --version
   ```
6. Sign in to GitHub from this Mac:
   ```bash
   gh auth login
   ```
   Answer the questions with the arrow keys and Return:
   - Where do you use GitHub? **GitHub.com**
   - Preferred protocol? **HTTPS**
   - Authenticate Git with your GitHub credentials? **Yes**
   - How would you like to authenticate? **Login with a web browser**
   - It shows an 8-character code. Copy it, press Return, and a browser opens. Sign in as **anchalgupt25**, paste the code, and click **Authorize**.
   - Back in Terminal you'll see "Logged in as anchalgupt25".

Then tell Claude "tools installed". Claude checks everything and pushes the first commit.

## 2. Docker Desktop (about 10 minutes, plus a ~2 GB download)

**Why:** MastiPop's database (Supabase) runs as a private copy on your Mac for development and tests. Docker is what runs it. Nothing in it is ever public. It's free for MastiPop (under 250 staff and $10M revenue).

1. Go to https://www.docker.com/products/docker-desktop/ and click **Download for Mac – Apple Silicon**.
2. Open the downloaded `Docker.dmg`. Drag the Docker whale onto **Applications**.
3. Open **Docker** from Applications. Click **Accept** on the service agreement.
4. Choose **Use recommended settings** and type your Mac password.
5. If it asks you to sign in or fill in a survey, click **Skip**. No Docker account is needed.
6. Wait until the whale icon in the top menu bar stops animating. Click it: it should say **Docker Desktop is running**.
7. Check it in Terminal:
   ```bash
   docker run hello-world
   ```
   You should see "Hello from Docker!"
   If Terminal says `command not found: docker`, Docker put its tools in a folder Terminal doesn't search. Run this once, then open a new Terminal window:
   ```bash
   echo 'export PATH="$HOME/.docker/bin:$PATH"' >> ~/.zprofile
   ```

Settings: Docker Desktop → Settings → General → leave **Start Docker Desktop when you sign in** ticked. Default memory is fine. Docker must be running whenever you run `pnpm dev`, `pnpm test` or `pnpm db:reset`.

## 3. Domain and DNS: mastipop.com (about 10 minutes)

**What it's for:** DNS is the domain's address book. We'll add records to it for the website (Vercel), email you receive (Google Workspace) and email we send (Resend).

**Status (Nov 10):** mastipop.com is registered at **Cloudflare**, with Cloudflare DNS ("DNS Setup: Full") and no records yet. Add records only when a step below gives them. On Cloudflare, set every record for Vercel, Google and Resend to **DNS only** (grey cloud), not **Proxied** (orange cloud), unless Claude says otherwise; proxying breaks Vercel's certificates and email checks.

1. **If you already own mastipop.com:** find where you bought it (search your email for "mastipop.com" receipts: GoDaddy, Namecheap, Squarespace, Cloudflare…). Sign in there and check you can see the **DNS** or **DNS records** page for mastipop.com. Tell Claude the registrar's name.
2. **If you don't own it yet:** buy it at https://www.cloudflare.com/products/registrar/ (at-cost price, about $10–12/year, free DNS). Turn on **auto-renew**.
3. **Either way:**
   - Turn on **two-factor sign-in** at the registrar.
   - Turn on **domain lock / transfer lock**.
   - Keep WHOIS **privacy** on.
4. Tell Claude whether you own mastipop.ai (open question R4).

DNS changes come from Claude as an exact list (type, name, value) when each service needs them. You paste each one into the registrar's DNS page. Most take effect within an hour.

## 4. Business email on mastipop.com (about 20 minutes) ⏳

**What it's for:** a real address on the domain (for example `aanchal@mastipop.com`, with `hello@mastipop.com` as an alias for the site footer). Meta's business verification is faster with an email on the website's own domain. Using it everywhere also makes your accounts look legitimate.

1. Go to https://workspace.google.com and click **Get started**.
2. Business name: **MastiPop**. Number of employees: **Just you**. Region: **United States**.
3. "Does your business have a domain?" → **Yes, I have one I can use** → `mastipop.com`.
4. Create your user: for example `aanchal@mastipop.com`. Choose the **Business Starter** plan.
5. Google asks you to **verify the domain**: it shows a TXT record. Add it at your registrar (§3), then click **Verify**.
6. Google shows **MX records**. Add them at your registrar too. This makes email arrive at Google.
7. In Admin console → Users → your user → **Add alternate email**: `hello`. Mail to hello@mastipop.com now reaches you.
8. Turn on 2-step verification for this account.

## 5. Meta business portfolio and business verification ⏳ (start this week; days to 2 weeks)

**What it's for:** WhatsApp Business messages are sent under a verified business. Meta checks the business is real before approving the "MastiPop" display name and higher sending limits.

1. Go to https://business.facebook.com and sign in with your personal Facebook account (Meta requires one; it isn't shown to vendors).
2. **Create a business portfolio**:
   - Business name: **MastiPop** (or the legal name, if different)
   - Your name
   - Business email: your mastipop.com address
3. Go to **Settings → Business info** and fill in the legal name, address, phone and website `https://mastipop.com`.
4. Go to **Settings → Security Centre → Business verification → Start verification**. Have ready: the legal business name and address, and one document (formation certificate, EIN letter, or a utility or bank statement in the business name). Choose **email verification** with your mastipop.com address if offered.
5. Turn on two-factor authentication for the portfolio (Security Centre).

Meta reviews the website too, so getting the waitlist live (slice 1) helps. You can submit before that; if they reject it, resubmit once the site is up.

## 6. Twilio account and the WhatsApp sender ⏳ (start after §5 is submitted)

**What it's for:** Twilio sends our WhatsApp messages (and the SMS codes in §11). Vendors get job alerts from a WhatsApp number named "MastiPop".

1. Go to https://www.twilio.com/try-twilio and sign up with your mastipop.com email. Verify your email and phone.
2. Answer the onboarding questions:
   - Product: **WhatsApp** and **Verify**
   - Use case: **Alerts & notifications**
   - Coding: **With code**
3. **Upgrade** the account (Console → Admin → Account billing → Upgrade). Add a card and $20 of credit. Trial accounts can only message verified numbers.
4. Turn on two-factor authentication (Console → User settings).
5. **Buy a number:** Console → Phone Numbers → Buy a number → United States, a local number, with **SMS** and **Voice** ticked, about $1.15/month. This becomes MastiPop's WhatsApp number. Never put it on a personal WhatsApp app.
6. **Register the WhatsApp sender:** Console → Messaging → Senders → **WhatsApp senders → Create new sender**.
   - Choose the number from step 5.
   - Follow the Meta pop-up: pick your MastiPop business portfolio (§5), create a WhatsApp Business account, set the display name **MastiPop**, category **Event planning / Services**, and verify the number with the code Meta sends to it (Twilio shows it in Console → Phone Numbers → that number → Messaging logs, or the call log).
7. Once the sender shows **Online**, tell Claude. Claude then prepares the exact templates from `docs/message-templates.md` and walks you through submitting each one as a **Utility** template in Twilio's **Content Template Builder**. Approval is usually within 24–48 hours.

**Values Claude needs, at slice 4:**

| Value | Where | `.env` name |
|---|---|---|
| Account SID | Console home | `TWILIO_ACCOUNT_SID` |
| API key SID and secret | Console → Account → API keys & tokens → Create API key (Standard, name "mastipop-prod") | `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` |
| WhatsApp sender number | Messaging → Senders | `TWILIO_WHATSAPP_FROM` |

## 7. Supabase (about 5 minutes; needed by slice 1)

**What it's for:** the database (waitlist, vendors, bookings and everything else), file storage for photos, and the data rules that keep each person's data private.

We use **two cloud projects**, so that test builds never touch real families' data:
- `mastipop-staging`: used by Vercel preview links, so you can try each slice before accepting it.
- `mastipop-prod`: the real mastipop.com.

The free plan allows 2 projects. A free project pauses after 7 days with no activity. Before the pilot starts, we move prod to Pro (about $25/month), which never pauses and has daily backups.

1. Go to https://supabase.com and click **Start your project**.
2. Click **Continue with GitHub** and authorise as anchalgupt25.
3. Create an organisation:
   - Name: **MastiPop**
   - Type: **Company**
   - Plan: **Free**
4. Create the first project:
   - Name: `mastipop-staging`
   - Database password: click **Generate a password**, then save it in your password manager (for example Apple Passwords) under "Supabase mastipop-staging".
   - Region: **East US (North Virginia)**, next to Vercel's default server region (`mastipop-prod` was created there on Nov 10)
   - Leave every other option at its default, and click **Create new project**. It takes about 2 minutes.
5. Repeat for `mastipop-prod`, with its own generated password.
6. Account → Security: turn on two-factor authentication.

**Values Claude needs at slice 1, per project (don't copy them yet):**

| Value | Where in Supabase | `.env` name |
|---|---|---|
| Project URL | Project Settings → Data API | `NEXT_PUBLIC_SUPABASE_URL` |
| Publishable (anon) key | Project Settings → API Keys | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Secret (service role) key | Project Settings → API Keys | `SUPABASE_SECRET_KEY` |
| Connection string, **transaction pooler** (not "Direct connection": that address is IPv6-only and Vercel can't reach it). For `mastipop-prod` it's `postgresql://postgres.ehpwjagvpiavgxsluxak:[YOUR-PASSWORD]@aws-1-us-east-1.pooler.supabase.com:6543/postgres`, with the password filled in and no brackets | **Connect** → **Direct** tab → Transaction pooler | `DATABASE_URL` (check a line before pasting it into Vercel: `node scripts/check-db.mjs`, then paste when asked; it never prints the password) |
| Connection string, session pooler (for migrations) | **Connect** → Session pooler | `DATABASE_URL_MIGRATIONS` |
| JWT signing secret (slice 2) | Project Settings → JWT Keys | `SUPABASE_JWT_SECRET` |

## 8. Vercel (about 5 minutes; needed by slice 1)

**What it's for:** it puts the website, vendor app and ops console online. It rebuilds the site every time code is merged, and gives every pull request its own preview link you can open on your phone.

1. Go to https://vercel.com/signup.
2. Plan type: choose **Hobby** (free). We switch to Pro before mastipop.com goes public.
3. Your name: your own name (it's only shown on your account).
4. Click **Continue with GitHub** and authorise as anchalgupt25.
5. If Vercel asks you to import a Git repository, **skip it for now**. At slice 1 Claude walks you through importing `anchalgupt25/mastipop`. When GitHub then asks which repositories Vercel may see, choose **Only select repositories → mastipop**.

**Values Claude needs:** none. The Supabase, Resend and PostHog values get pasted into Vercel → Project → Settings → Environment Variables at slice 1. Production uses the prod values; Preview uses the staging values.

## 9. Resend (about 15 minutes; needed by slice 1)

**What it's for:** every email MastiPop sends. Sending from your own domain, with the records below, keeps emails out of spam.

1. Go to https://resend.com/signup and sign up with your mastipop.com email (or GitHub). Turn on two-factor authentication.
2. **Domains → Add domain**:
   - Domain: `mastipop.com`
   - Region: **North Virginia (us-east-1)**
3. Resend shows 3–4 DNS records (MX and TXT on a `send` subdomain, and a DKIM TXT record). Add each at your registrar (§3) exactly as shown, then click **Verify DNS records**. They don't clash with Google Workspace's records.
4. Also add this DMARC record at your registrar if you don't have one: type **TXT**, name `_dmarc`, value `v=DMARC1; p=none;`
5. **API keys → Create API key** twice:
   - `mastipop-staging`, permission **Sending access**, domain mastipop.com
   - `mastipop-prod`, the same

**Values Claude needs at slice 1:**

| Value | `.env` name |
|---|---|
| API key (staging or prod) | `RESEND_API_KEY` |
| From address, `MastiPop <hello@mastipop.com>` (replies go to `mastipopadmin@gmail.com`, set in code) | `EMAIL_FROM` |

Dev and test builds never send real email: `SEND_MODE` stays `log` unless it's set to `live` in production.

## 10. PostHog (about 5 minutes; needed by slice 1)

**What it's for:** counts each step of every flow (for example "waitlist viewed → form started → submitted"), so we measure conversion instead of guessing. We use it with no tracking cookies, and it respects Do Not Track.

1. Go to https://us.posthog.com/signup. Choose **US Cloud**. Sign up with your mastipop.com email.
2. Organisation: **MastiPop**. Project: **MastiPop**.
3. Skip the install wizard (Claude adds it in code).
4. Project settings:
   - **Session replay:** off. We don't record screens where children's names appear.
   - **Discard client IP data:** on.
5. Turn on two-factor authentication (Account settings).

**Values Claude needs at slice 1:**

| Value | Where | `.env` name |
|---|---|---|
| Project API key (starts `phc_`; safe to be public) | Project settings → Project API key | `NEXT_PUBLIC_POSTHOG_KEY` |
| Host, `https://us.i.posthog.com` | — | `NEXT_PUBLIC_POSTHOG_HOST` |

## 11. Twilio Verify (about 5 minutes; slice 2)

**What it's for:** sends vendor sign-in codes by SMS and checks them. Verify uses Twilio's own pre-registered senders, so we don't need the weeks-long US "A2P 10DLC" texting registration.

1. Console → **Verify → Services → Create new**.
2. Friendly name: **MastiPop**. This appears in the text: "Your MastiPop verification code is…".
3. Verification channels: **SMS** only (email codes go through Resend).
4. Settings:
   - Code length: **6**
   - Code expiry: **10 minutes**
   - Max check attempts: **5**
5. **Fraud Guard:** on.
6. **Geo permissions:** United States only.

| Value | `.env` name |
|---|---|
| Service SID (starts `VA`) | `TWILIO_VERIFY_SERVICE_SID` |

## 11c. Texting the founder (A2P 10DLC; about 20 minutes of forms, then 1 to 3 weeks)

**What it's for:** package review alerts by text (decisions 2026-12-10), and later plain texts to pros. Verify (§11) doesn't need this, but ordinary texts from our own number do: US carriers block unregistered business texting.

1. Twilio Console → **Messaging → Regulatory compliance → A2P 10DLC**. Register the **brand** (MastiPop's legal name and EIN; sole proprietor is fine to start).
2. Register a **campaign**: use case *Account notifications*; sample message: "MastiPop: review package #MP12AB34. Parent promised it by Fri, Dec 12, 6:00 pm. https://mastipop.com/ops/bookings/…"; opt-in: "Founder and team only; added by the founder."
3. Buy a local number (408 or 669), add it to a **Messaging Service** linked to the campaign.
4. Once approved, in Vercel (Production) set `TWILIO_SMS_FROM` to the Messaging Service SID (`MG…`) and `OPS_ALERT_PHONE` to your mobile, then redeploy. Until then, review alerts come by email and the texts wait in the messages log.

Faster option: a **toll-free** number with toll-free verification (often a few days), set the same way.

## 11b. Once-a-minute timer (about 5 minutes; slice 2)

**What it's for:** reminders and other timers. Supabase runs one step every minute that asks the site to process anything due. The migration sets up the schedule; you add two secrets.

1. Make a secret in Terminal: `openssl rand -base64 32`. Copy it.
2. Vercel → mastipop → Settings → Environment Variables: add `CRON_SECRET` with that value (Production only). Redeploy.
3. Supabase → mastipop-prod → **SQL Editor**, run (paste your secret in the second line):
   ```sql
   select vault.create_secret('https://mastipop.com/api/jobs/run', 'jobs_run_url');
   select vault.create_secret('PASTE-THE-SECRET', 'cron_secret');
   ```
4. Check after two minutes: Supabase → **Integrations → Cron → process-due-jobs** shows runs that succeeded.

Previews and your laptop have no Vault secrets, so nothing runs there on its own.

## 12. Anthropic API, with spend limits (about 10 minutes; slice 2)

**What it's for:** Mia. All calls go through one function in the code, and every call is logged with its cost.

1. Go to https://console.anthropic.com and sign up with your mastipop.com email. Turn on two-factor authentication.
2. **Settings → Billing:** add a card and buy $25 of credits. Leave **auto-reload off** for now.
3. **Settings → Workspaces → Create workspace** twice:
   - `mastipop-dev`, monthly **spend limit $50**
   - `mastipop-prod`, monthly **spend limit $100**
4. **Settings → Limits:** set an organisation-wide monthly limit of **$150** and an email alert at 50% and 80%.
5. Inside each workspace: **API keys → Create key** (`mastipop-dev-key`, `mastipop-prod-key`).

| Value | `.env` name |
|---|---|
| API key for that workspace | `ANTHROPIC_API_KEY` |

## 13. Sentry (about 5 minutes; slice 11, earlier if you like)

**What it's for:** emails us when something breaks on the site, with enough detail to fix it.

1. Go to https://sentry.io/signup. Choose the **Developer** (free) plan and the **US** data region.
2. Organisation: `mastipop`. Create a project, platform **Next.js**, name `mastipop-web`.
3. Settings → Security & Privacy: turn on **Data scrubber** and **Use default scrubbers**.

| Value | Where | `.env` name |
|---|---|---|
| DSN | Project settings → Client keys | `NEXT_PUBLIC_SENTRY_DSN` |
| Auth token (for uploading code maps) | Settings → Auth tokens → Create | `SENTRY_AUTH_TOKEN` |

## 14. Meta developer app for Instagram and Facebook login (when convenient; not urgent)

**What it's for:** once approved, a vendor can tap "Connect Instagram" and Mia reads their posts with permission. It only works for Instagram **professional** (business or creator) accounts, and Meta's app review takes several weeks. Until then Mia reads public posts and pages the vendor shares, websites, photos and rate cards.

When you're ready, tell Claude. The review needs a working screen recording of the connect flow, so Claude builds that screen first (after slice 3) and then walks you through https://developers.facebook.com → **Create app** → use case **"Manage messaging and content on Instagram"** → submit for review.

| Value | `.env` name |
|---|---|
| App ID and app secret | `META_APP_ID`, `META_APP_SECRET` |

---

## 15. Google Cloud app for Connect Google Calendar (about 30 minutes, then Google's check)

**What it's for:** a pro taps **Connect Google Calendar** on `/pro/calendar`, agrees on Google's own screen, and MastiPop reads **only when they're busy** (permission `calendar.freebusy`: no event names, places or guests). Until these keys are set, the Calendar page says "coming soon" and pros tap their busy days.

1. Go to https://console.cloud.google.com, sign in with the MastiPop Google account, and **Create project** named `MastiPop`.
2. **APIs & Services → Library**: search **Google Calendar API** and click **Enable**.
3. **Google Auth Platform → Branding** (older screens call it the OAuth consent screen):
   - App name **MastiPop**; support email and developer contact `mastipopadmin@gmail.com`.
   - App domain: home page `https://mastipop.com`, privacy policy `https://mastipop.com/privacy`, terms `https://mastipop.com/terms`.
   - Authorized domain: `mastipop.com` (Google asks you to verify it in Search Console; the DNS record goes where §3's records are).
4. **Audience**: user type **External**. While it's in **Testing**, add up to 100 pros' Gmail addresses under **Test users**; only they can connect.
5. **Data access → Add or remove scopes**: add only `https://www.googleapis.com/auth/calendar.freebusy`. Nothing else.
6. **Clients → Create client**: type **Web application**, name `MastiPop web`. Under **Authorized redirect URIs** add both:
   - `https://mastipop.com/pro/calendar/google/callback`
   - `http://localhost:3000/pro/calendar/google/callback` (for trying it on your Mac)
   Copy the **Client ID** and **Client secret** (shown once; the secret goes only into Vercel and `.env.local`, never into chat or git).
7. Make the token key on your Mac: `openssl rand -base64 32`. Keep it safe: if it changes, every pro has to connect again.
8. In Vercel → Settings → Environment Variables (Production), and in `.env.local` for trying it locally, add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `CALENDAR_TOKEN_KEY`. Redeploy.
9. **Publish** (Audience → Publish app) when you want any pro to connect, not just test users. `calendar.freebusy` is a sensitive scope, so Google reviews the app: it asks for a short screen recording of Connect and the privacy policy wording (Claude can draft both). Until it's approved, pros see an "unverified app" warning, so stay in Testing with named pros.

| Value | `.env` name |
|---|---|
| OAuth client ID and secret | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Token encryption key (32 random bytes, base64) | `CALENDAR_TOKEN_KEY` |

The privacy policy needs a line before publishing: "If you connect Google Calendar, MastiPop reads only the times you're busy, to avoid asking you about parties then. We never see event details, and you can disconnect any time." Claude can add it when you're ready.

---

## 16. Tester links before launch (about 5 minutes; when friends test)

**What it's for:** friends can try the whole parents' flow on mastipop.com while planning is still off for everyone else. Each tester gets a private link; every party they plan is a **test run**: they see "Test run. Nothing is booked or charged", every message to a pro says it's a test, and `/ops` tags it **Test** with a **Cancel test run** button.

**Steps**
1. Make one code per tester: 16 or more letters and digits, no spaces. A password manager's generator works (letters and digits only).
2. Vercel → Project → Settings → Environment Variables → add `TESTER_CODES` for **Production**, as `name:code` pairs with commas, for example `priya:K3v9…,raj:7Qm2…`. Names are only for you.
3. Redeploy.
4. Send each tester their link: `https://mastipop.com/t/{their code}`. It works on the phone or computer they open it on; once they've saved their plan with their email, signing in anywhere works too.
5. To stop someone testing, remove their pair and redeploy.

**Good to know:** pros only get email while WhatsApp and texts aren't live. Zelle is real if someone actually sends money, so tell testers not to; record the "payment" yourself in `/ops`. Guests get real invites from the tester's own WhatsApp or texts, so they should only invite people who know it's a test.

## Check the live settings

Open `https://mastipop.com/api/health`. It shows names only, never values:

- `settings.pro_signup`: `ready` once `AUTH_SECRET`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SECRET_KEY` and `ANTHROPIC_API_KEY` are set for Production. If not, `missing` and `too_short` list which ones.
- `settings.sms_codes`: the four Twilio Verify names. `settings.timers`: `CRON_SECRET`. `settings.google_calendar`: the three Google names in §15.

After changing a setting in Vercel, redeploy before checking again.

## All `.env` names in one place
| Name | Service | Slice |
|---|---|---|
| `SEND_MODE` (`log` everywhere except production's `live`) | — | 0 |
| `NEXT_PUBLIC_SITE_URL` | — | 1 |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL`, `DATABASE_URL_MIGRATIONS` | Supabase | 1 |
| `RESEND_API_KEY`, `EMAIL_FROM` | Resend | 1 |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | PostHog | 1 |
| `SUPABASE_JWT_SECRET` | Supabase | 2 |
| `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET`, `TWILIO_VERIFY_SERVICE_SID` | Twilio | 2 |
| `ANTHROPIC_API_KEY` | Anthropic | 2 |
| `CRON_SECRET` (also in Supabase Vault as `cron_secret`) | — | 2 |
| `OPS_EMAILS` (who can sign in to `/ops`, comma-separated; set it in `.env.local` and in Vercel, never in git) | — | 7a |
| `OPS_ALERT_EMAILS` (who gets package review alerts, comma-separated; defaults to `OPS_EMAILS`), `OPS_ALERT_PHONE` (the founder's mobile for review texts) | — | package review |
| `TWILIO_SMS_FROM` (a registered Twilio number, or a Messaging Service SID starting `MG`; plain texts stay held until it's set; see §11c) | Twilio | package review |
| `TWILIO_WHATSAPP_FROM` | Twilio | 4 |
| `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` | Sentry | 11 |
| `META_APP_ID`, `META_APP_SECRET` | Meta | after 3 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CALENDAR_TOKEN_KEY` | Google Cloud | flow 11 |
| `HOST_PLANNING`, `TESTER_CODES` (§16) | — | before launch |

Slice 0 adds `.env.example` to the repo with every name above and no values.
