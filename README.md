# PlainLetter

**Snap a bill or official notice. Get what it means, the deadline, and your next step, in your family's language.**

PlainLetter is a mobile-first Next.js app for US family caregivers and immigrant or limited-English households who receive confusing official mail: IRS notices, medical bills and EOBs, insurance denials, Medicaid and SNAP letters, USCIS notices, utility and rent letters, and debt collection letters.

The product application lives at the repository root. The static marketing site in `landing/` is the source of truth for the public landing page and guides, is copied into `public/` at dev and build time, and is wired to the real app at `/signup`, `/login`, and `/app`.

---

## What PlainLetter does

The end-to-end flow is built and merged:

1. **Create an account or try the demo.** Sign up with name, email, and password, or use the one-click demo account from `/login` when demo mode is on. Signup creates a family workspace and starts a 30 day session. Landing CTAs link to `/signup?next=/app/new&source=<slug>` and signup stores the optional source attribution (up to 80 sanitized characters).
2. **Send a letter.** From `/app/new`, upload a PDF or image (up to 10 MB), paste the letter text (up to 60,000 characters), or try a sample IRS CP2000 notice, hospital bill, or USCIS RFE. The app enforces plan limits before saving the letter.
3. **Get a plain summary with source quotes.** The pipeline extracts text, runs the configured AI provider (or the deterministic demo analyzer when no AI key is set), verifies every quote, amount, and deadline against the letter text, and saves a structured summary. The summary view shows the short answer, what it means, money, deadline, next steps, documents needed, warnings, rights or options, source quotes, uncertainties, confidence, read-aloud controls, and feedback buttons.
4. **Track deadlines and reminders.** A deadline from the summary is saved to `/app/deadlines`, where family members can add, edit, complete, or delete deadlines and download an `.ics` calendar file. The reminders cron sends three day, one day, and due day emails and marks each reminder as sent.
5. **Share with family or by link.** The family owner can invite members by email from `/app/family`. Members see the workspace's letters, deadlines, and summaries. Any member can create a 30 day share link for a single summary; anyone with the link can view the shared summary without signing in, and links can be revoked at any time.
6. **Choose a plan.** Beta mode is free. After beta, the Free plan includes 2 letters per month, 1 family member, and English or Spanish summaries. Family is $9.99 per month or $59 per year with unlimited letters, up to 5 family members, all supported languages, reminders, calendar files, and shared summaries. Stripe Checkout and the customer portal are used when Stripe keys are configured; otherwise demo billing switches plans directly.
7. **Delete on a schedule.** Every letter gets a `deleteAt` date 30 days after upload. The cleanup cron deletes expired letters, uploads, summaries, deadlines, and share links and logs a `DeletionEvent`. Users can delete a letter sooner from its summary page, export their data in Settings, and delete their account with password and confirmation in Settings.

---

## Quick start

Requires Node.js 20 or newer (tested on Node 24) and npm.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

- Landing page: `/`
- Guides: `/resources`
- Login: `/login` (use "Try the demo account" when demo mode is on)
- Signup: `/signup`
- App dashboard: `/app`
- Send a letter: `/app/new`
- Deadlines: `/app/deadlines`
- Family: `/app/family`
- Billing: `/app/billing`
- Settings: `/app/settings`
- Demo email outbox: `/app/outbox` (when demo mode is on)
- Public share page: `/share/<token>`
- Family invite page: `/invite/<token>`

No API keys are required to run locally. By default the app stores JSON documents and uploads under `.data/` (`PL_DATA_DIR`), uses the deterministic demo analyzer for text, PDFs, and samples, simulates plan changes in demo billing, and logs email to the outbox instead of sending it.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Syncs `landing/` into `public/` and starts Next.js on port 3000. |
| `npm run build` | Syncs `landing/`, builds the production app, and type checks pages. |
| `npm start` | Serves the production build on port 3000. |
| `npm run typecheck` | Runs TypeScript with `tsc --noEmit`. |
| `npm test` | Runs all Vitest unit and route suites in `tests/`. |
| `npm run test:e2e` | Runs the end-to-end user journey against a running server (`BASE_URL`, optional `CRON_SECRET`). |
| `npm run sync:landing` | Copies `landing/` into `public/` and renames `index.html` to `home.html`. |

Do not edit `public/` by hand. It is generated and gitignored. Edit `landing/` for public marketing pages or `app/`, `components/`, and `lib/` for product code.

### Tests and local verification

```bash
npm run typecheck
npm test
npm run build
```

The Vitest suites cover auth and sessions, storage drivers, plan limits, letter extraction and AI verification, letter routes, deadlines and ICS files, family and invites, share links, billing and Stripe webhooks, reminders and cleanup cron, email outbox, password reset, account export and deletion.

For the end-to-end script, start a local production server with a temporary data directory and explicit secrets:

```bash
PL_DATA_DIR=/tmp/plainletter-e2e STORAGE_DRIVER=fs DEMO_MODE=true BETA_MODE=true \
  AUTH_SECRET=test-auth-secret CRON_SECRET=test-cron APP_URL=http://127.0.0.1:3000 \
  npm start
```

In another terminal:

```bash
CRON_SECRET=test-cron BASE_URL=http://127.0.0.1:3000 npm run test:e2e
```

The script checks the landing and guide pages, auth redirects, signup and session, letter creation with summary quotes and deadlines, feedback, deadlines and `.ics`, share link creation and revocation, family invites, cross-family isolation, demo billing and free quota enforcement, outbox email, password reset, cron authorization, account export, and account deletion. It creates unique test accounts and deletes them at the end. Against a deployed server use `BASE_URL=https://your-domain` and the deployed `CRON_SECRET`. When Resend is configured instead of the outbox, the email token steps are reported as skipped.

---

## Environment variables

Copy `.env.example` to `.env.local` for local work. Never commit `.env.local` or real secrets.

| Variable | Purpose and fallback |
| --- | --- |
| `AUTH_SECRET` | Secret used to sign session cookies. Required in production. Development falls back to a fixed dev secret with a warning. |
| `PL_DATA_DIR` | Directory for the local JSON store and uploads. Defaults to `.data`. |
| `STORAGE_DRIVER` | Set to `fs` to force local JSON and file storage. Leave empty or `auto` to use Vercel Blob when `BLOB_STORE_ID` is present, otherwise the filesystem. |
| `BETA_MODE` | On unless exactly `false`. New signups get the beta plan and beta copy is shown. |
| `DEMO_MODE` | On unless exactly `false`. Enables the demo account, demo billing switches, and `/app/outbox`. |
| `NEXT_PUBLIC_DEMO_MODE` | On unless `false`. Controls whether the login page shows the demo account button. |
| `GEMINI_API_KEY` | First AI provider when set. Also enables image and multilingual summaries. |
| `GEMINI_MODEL` | Gemini model name. Defaults to `gemini-2.5-flash`. |
| `OPENAI_API_KEY` | Second AI provider when set. Also enables image and multilingual summaries. |
| `OPENAI_MODEL` | OpenAI model name. Defaults to `gpt-4o-mini`. |
| `OPENAI_BASE_URL` | Optional OpenAI-compatible base URL. Defaults to `https://api.openai.com/v1`. |
| `STRIPE_SECRET_KEY` | Enables Stripe Checkout and billing portal instead of demo billing. |
| `STRIPE_WEBHOOK_SECRET` | Verifies `POST /api/stripe/webhook` signatures. Required for Stripe mode webhooks. |
| `STRIPE_PRICE_MONTHLY` | Optional Stripe price id for the $9.99 monthly Family plan. Without it, Checkout uses inline price data. |
| `STRIPE_PRICE_YEARLY` | Optional Stripe price id for the $59 yearly Family plan. Without it, Checkout uses inline price data. |
| `RESEND_API_KEY` | Enables Resend email delivery instead of the logged outbox. |
| `EMAIL_FROM` | From address for Resend. Defaults to `PlainLetter <letters@plainletter.app>`; replace with a verified address before launch. |
| `CRON_SECRET` | Shared secret required by `/api/cron/reminders` and `/api/cron/cleanup` via `Authorization: Bearer <secret>` or `x-cron-secret`. |
| `APP_URL` | Public base URL used in emails, share links, invites, and calendar files. Falls back to the request origin, then `http://localhost:3000`. |

Vercel also injects `BLOB_STORE_ID` and `VERCEL_OIDC_TOKEN` automatically when a private Blob store is connected to the project.

### Demo fallbacks

- **AI:** with no `GEMINI_API_KEY` or `OPENAI_API_KEY`, the deterministic demo analyzer produces summaries for pasted text, PDFs with selectable text, and built-in sample letters. Uploaded photos and real translations need an AI provider key. The demo analyzer still produces source quotes and uncertainties.
- **Billing:** with no `STRIPE_SECRET_KEY`, plan changes apply directly in demo mode with `billing.status = "demo"`. The real plan limits from `lib/plans.ts` are still enforced.
- **Email:** with no `RESEND_API_KEY`, email is logged in the `emails` collection and shown at `/app/outbox` in demo mode. Summary, invite, reminder, and password reset emails all use the same email adapter.
- **Storage:** local filesystem by default. Set `STORAGE_DRIVER=fs` to force local storage even if a Blob store is present. With a private Vercel Blob store connected and `STORAGE_DRIVER` unset, JSON records go under `store/<collection>/<id>.json` and uploads under `uploads/<letterId>`, all with private access.

---

## Architecture and modules

See [docs/APP_ARCHITECTURE.md](docs/APP_ARCHITECTURE.md) for the full contract: data model, store interface and drivers, auth and session rules, API conventions, plans, privacy rules, and deployment notes.

```
app/
  layout.tsx, globals.css    Root layout, Instrument Sans, brand tokens
  (auth)/login, signup       Auth pages, forgot and reset password
  app/                       Authenticated shell and pages: dashboard, new, letters/[id],
                             deadlines, family, billing, settings, outbox
  share/[token]              Public read-only shared summary page
  invite/[token]             Family invite acceptance page
  api/auth/*                 Signup, login, logout, demo, me, forgot, reset
  api/letters/*              Create/list letters, read/delete bundle, share links
  api/summaries/[id]/feedback
  api/deadlines/*            List/create/update/delete deadlines and .ics download
  api/family/*               Family overview, invites, member removal
  api/invites/accept         Accept a family invite
  api/share/[token]          Public share data
  api/share-links/[id]/revoke
  api/billing/*              Billing overview, checkout, portal
  api/stripe/webhook         Stripe webhook handler
  api/outbox                 Demo email outbox
  api/account/*              Account export and deletion
  api/cron/*                 Reminders and cleanup cron jobs
components/                  Client UI: auth forms, upload form, summary feedback,
                             read-aloud, share panel, deadline manager, family
                             manager, billing panel, account settings, theme toggle
lib/
  auth.ts, http.ts           Password hashing, sessions, guards, JSON helpers
  store.ts, files.ts         Store abstraction, local FS and private Vercel Blob drivers
  extract.ts, ai.ts          Text extraction, Gemini/OpenAI/demo analysis, quote verification
  letters.ts, deadlines.ts   Letter pipeline, feedback, deletion, deadline helpers
  share.ts, family.ts        Share links, invites, member management
  billing.ts, plans.ts       Stripe/demo billing, plan catalog and limits
  email.ts, outbox.ts, reset.ts
  cron.ts                    Reminder and cleanup jobs
  account.ts                 Export and account deletion
  config.ts, schemas.ts, types.ts, options.ts, samples.ts, seed.ts, serialize.ts
landing/                     Static landing page, guides, privacy/terms, assets
scripts/sync-landing.mjs     Copies landing/ into public/ and renames home.html
scripts/e2e.mjs              End-to-end smoke test against a running server
tests/                       Vitest suites
docs/APP_ARCHITECTURE.md     Architecture and contracts
vercel.json                  Root deployment config and cron schedules
```

There is intentionally no `app/page.tsx`. `next.config.ts` rewrites `/` to `/home.html`, `/resources` to `/resources/index.html`, `/resources/:slug` to `/resources/:slug.html`, and `/privacy` and `/terms` to the copied static files. Security headers are applied globally.

---

## Deployment

### Primary deployment: Vercel project `plainletter` at the repo root

The repository root is the Next.js app and is the primary deployment. The project `plainletter` should use the repo root and the Next.js framework preset (not the old static "Other" preset). The previous standalone static landing deployment under `landing/` must not be used as the project root.

- `npm run build` copies `landing/` into `public/` automatically, so landing changes ship with the app.
- Connect a private Vercel Blob store to the project. `BLOB_STORE_ID` and `VERCEL_OIDC_TOKEN` are injected automatically; the Blob driver activates when `BLOB_STORE_ID` is present and `STORAGE_DRIVER` is not `fs`.
- Root `vercel.json` schedules the cron jobs:
  - `/api/cron/reminders` at `0 14 * * *` (daily 14:00 UTC)
  - `/api/cron/cleanup` at `20 3 * * *` (daily 03:20 UTC)
- Set production environment variables in Vercel: `AUTH_SECRET`, `CRON_SECRET`, `APP_URL`, and provider keys as they become available.
- Deploy from the CLI with `vercel deploy --prod --project plainletter`, or connect the GitHub repo for automatic deploys from `main`.
- The canonical origin in `landing/` is still the placeholder `https://plainletter.app`. Confirm the real domain and replace it in `landing/resources/`, `landing/robots.txt`, `landing/sitemap.xml`, and `APP_URL` before launch.

`netlify.toml` and `landing/vercel.json` are legacy static-only fallback configurations for serving `landing/` by itself. They are not used by the root Next.js deployment and are not copied into `public/` (the sync script excludes `landing/vercel.json`).

---

## PR history

Each major piece was merged in its own PR so the owner can audit the history:

| PR | Merge commit | Title |
| --- | --- | --- |
| [#1](https://github.com/BinarySpecter/PlainLetter/pull/1) | `585962a` | App foundation: Next.js shell, auth, storage, plans, architecture |
| [#2](https://github.com/BinarySpecter/PlainLetter/pull/2) | `d7e482a` | Letter pipeline: upload, extraction, AI analysis, summary, dashboard |
| [#3](https://github.com/BinarySpecter/PlainLetter/pull/3) | `1f726b3` | Deadlines, calendar, family workspace, invites, and share links |
| [#4](https://github.com/BinarySpecter/PlainLetter/pull/4) | `f932f1a` | Billing, reminders, email outbox, account privacy, password reset |
| [#5](https://github.com/BinarySpecter/PlainLetter/pull/5) | `f816553` | Integration: wire landing to app, deployment config, docs, end-to-end tests |
| [#6](https://github.com/BinarySpecter/PlainLetter/pull/6) | `40e2873` | Fix: bypass Vercel Blob CDN cache for immediate consistency |

Production E2E against https://plainletter-blond.vercel.app passes 111 of 111 checks with the connected private Vercel Blob store.

---

## Remaining launch blockers and owner tasks

The app is built end to end and local tests pass. These items still need the owner before production launch:

- [ ] **Domain and canonical origin.** Confirm the real domain, point DNS at Vercel, set `APP_URL`, and replace the `https://plainletter.app` placeholder in `landing/resources/`, `landing/robots.txt`, and `landing/sitemap.xml`. Submit the sitemap in Search Console.
- [ ] **Real contact inbox.** `letters@plainletter.app` is a placeholder. Create and monitor the real inbox, then replace it in `landing/`, `landing/privacy.html`, `landing/terms.html`, `landing/resources/`, `.env.example`, and `EMAIL_FROM`.
- [ ] **AI provider key.** Add `GEMINI_API_KEY` or `OPENAI_API_KEY` in Vercel for photo uploads and real multilingual summaries. Test real letters and confirm the provider account has training turned off. Without a key, images fail and summaries stay in the deterministic demo mode.
- [ ] **Stripe billing.** Create the Family monthly ($9.99) and yearly ($59) prices, set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, and `STRIPE_PRICE_YEARLY` in Vercel, point the Stripe webhook to `https://<domain>/api/stripe/webhook`, and test checkout, portal, cancellation, and failed payment events.
- [ ] **Email delivery.** Verify the sending domain in Resend, set `RESEND_API_KEY` and a verified `EMAIL_FROM`, and send test summary, invite, reminder, and reset emails.
- [ ] **Cron and production secrets.** Confirm `AUTH_SECRET` and `CRON_SECRET` are set in Vercel (owner has set `CRON_SECRET`), confirm the two crons appear in the Vercel project, and verify the private Blob store is connected to the `plainletter` project.
- [ ] **Switch out of testing modes.** Set `DEMO_MODE=false` and `NEXT_PUBLIC_DEMO_MODE=false` to hide the demo account and outbox in production. Set `BETA_MODE=false` when paid plans open so new signups default to the Free plan. Keep `BETA_MODE=true` while the beta remains free.
- [ ] **Legal review.** Have privacy, terms, and the refund and cancellation policy reviewed for the real business and domain before charging. Update the "Last updated" dates and the billing wording when paid plans open.
- [ ] **Real user testing.** Run the flow with 3 to 5 caregivers on phones and desktops, check Spanish and other language quality with native readers, test screen reader and keyboard use, and review the guide pages for accuracy before outreach.

---

## Landing site, guides, brand, and validation notes

### Landing page and guides

- `landing/` is the static source for `/`, `/resources`, `/resources/<slug>`, `/privacy.html`, and `/terms.html`. It ships with a self-hosted Instrument Sans font, warm light and dark tokens, the coral folded-sheet mark, and Pexels photos credited in the footer.
- The landing page hero, sample tabs, proof strip, how-it-works steps, family section, pricing, FAQ, and start panel use `home.css` and `motion.css` with reduced-motion and no-JS fallbacks. The start panel links to `/signup?next=/app/new&source=home`, with secondary links to `/login`.
- The 10 Priority 1 guides under `landing/resources/` each have FAQPage JSON-LD kept in sync with their visible FAQ, official source links, illustrative samples, a disclaimer, and "Send a letter" CTAs to `/signup?next=/app/new&source=<slug>`.
- Keep "Send a letter" as the primary CTA everywhere. Do not add claims of human review or human-written summaries, do not invent results or testimonials, and do not use em dashes or en dashes in copy.
- `landing/robots.txt` and `landing/sitemap.xml` use the placeholder `https://plainletter.app` origin until the domain is confirmed. `landing/privacy.html` and `landing/terms.html` describe the real account, AI, storage, sharing, billing, and deletion behavior, and still need legal review before paid launch.

### Brand and safety rules

- PlainLetter explains documents. It is not legal, medical, or tax advice, and the disclaimer appears on auth pages, the app shell, summary views, shared views, and public policy pages.
- Every amount, date, sender, and reference number in a summary must be supported by a source quote from the letter. Unclear facts go in `uncertainties`, never guessed. Urgent cases route the user to legal aid, a lawyer, the number on the letter, or 911 for immediate danger.
- Tell users to black out Social Security numbers and full account numbers. Never serve private uploads from `public/`. Never use letters or emails to train AI models.
- See [BRAND.md](BRAND.md) for the name, logo, palette, typography, and voice rules.

### Phase 0 validation history

The repo started as a phase 0 validation kit for a 14-day concierge test: a live landing page, manual letter review, outreach scripts in `validation/outreach-scripts.md`, a lead tracker in `validation/tracker.csv`, a manual prompt in `prompts/letter-analysis.md`, and an SEO plan in `seo/seo-pages.md`. The original go/no-go gate was 20 or more qualified uploads, 3 or more pre-orders, and replies within 24 hours. The owner chose to build the full product end to end in PRs #1 through #5 before completing that test. The validation assets remain useful for launch outreach, channel tests, and reading real user feedback. See [NEXT_STEPS.md](NEXT_STEPS.md) for the current launch checklist.

### Notes on images, fonts, and repo basics

- Fonts: Instrument Sans, self-hosted in `landing/fonts/` (SIL Open Font License).
- Photos: Pexels (kaboompics), free to use under the Pexels license. Credits are in the footer. Replace them with original photography before a big launch if you can.
- Sample summaries in the hero and guides are clearly labeled as illustrative or examples and use invented numbers and dates. Do not present them as real client results.
- `node_modules/`, `public/`, `.next/`, `.data/`, and `.env.local` are gitignored. `public/` is generated by `npm run sync:landing` or automatically before `dev` and `build`.
