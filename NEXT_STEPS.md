# PlainLetter launch checklist

Status updated: December 27, 2026. Phase 0 validation work and the end-to-end product build are done. The app is merged on `main` in PRs #1 through #5, and this file is now the owner checklist for launch.

## Status: built and merged

- [x] Phase 0 validation site: warm landing page, 10 Priority 1 guides under `landing/resources/`, privacy and terms pages, brand identity, SEO metadata, robots, sitemap, outreach scripts, manual prompt, and tracker.
- [x] PR #1: Next.js app shell, auth and sessions, local filesystem and private Vercel Blob storage, plan definitions, API conventions, and architecture docs.
- [x] PR #2: letter upload and paste flow, PDF text extraction, Gemini/OpenAI/demo analysis with source quote verification, structured summary, feedback, dashboard, and summary pages.
- [x] PR #3: deadlines, `.ics` calendar files, family workspace, email invites, member removal, share links, and public shared summary page.
- [x] PR #4: Stripe Checkout and portal, Stripe webhook, demo billing, reminder and cleanup cron jobs, email outbox and Resend adapter, password reset, account export, and account deletion.
- [x] PR #5: landing wired to the real app, source attribution on signup, root `vercel.json` cron schedules, end-to-end test script, updated privacy and terms copy, and fresh product and deployment docs.
- [x] Local verification: `npm run typecheck`, `npm test` (122 tests), `npm run build`, and `npm run test:e2e` against a local production server with filesystem storage and demo modes.

## Remaining launch blockers (owner tasks)

### 1. Domain, canonical URLs, and contact inbox

- [ ] Confirm the real domain and point DNS at the `plainletter` Vercel project.
- [ ] Replace the placeholder `https://plainletter.app` in `landing/resources/`, `landing/robots.txt`, and `landing/sitemap.xml`, and set `APP_URL` in Vercel.
- [ ] Create a real inbox for the placeholder `letters@plainletter.app`, then replace the address in `landing/index.html`, `landing/privacy.html`, `landing/terms.html`, `landing/resources/`, `.env.example`, and `EMAIL_FROM`.
- [ ] Add the site to Google Search Console and submit the sitemap.
- [ ] Confirm the brand name and logo mark stay as approved in [BRAND.md](BRAND.md). If the name changes, update the wordmark, domain, inbox, and all copy.

### 2. AI provider for photos and real translations

- [ ] Add `GEMINI_API_KEY` or `OPENAI_API_KEY` to Vercel so uploaded photos and multilingual summaries work outside demo mode.
- [ ] Confirm the provider account has training turned off for the project and review the prompt in `prompts/letter-analysis.md` and `lib/ai.ts`.
- [ ] Test at least one real IRS notice, one medical bill or EOB, one insurance denial, one USCIS notice, and one utility or debt letter. Check that source quotes and deadlines are verified and uncertainties are shown correctly.
- [ ] Spot check Spanish output with a native reader. Other supported languages are in the upload form and need real quality checks before promoting them.

### 3. Stripe billing and paid plans

- [ ] Create the Family monthly price ($9.99) and yearly price ($59) in Stripe.
- [ ] Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, and `STRIPE_PRICE_YEARLY` in Vercel.
- [ ] Point the Stripe webhook to `https://<domain>/api/stripe/webhook` and subscribe to `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`.
- [ ] Test upgrade, portal access, cancellation back to Free, past due state, and the Free plan limit of 2 letters per month in a staging or live test account.
- [ ] Decide the refund and cancellation policy with the owner or a legal reviewer and publish it before charging.

### 4. Email delivery

- [ ] Verify the sending domain in Resend and create a real sender such as `PlainLetter <letters@your-domain>`.
- [ ] Set `RESEND_API_KEY` and `EMAIL_FROM` in Vercel.
- [ ] Send test summary, family invite, deadline reminder, and password reset emails. Confirm the links use `APP_URL` and arrive from the verified domain.

### 5. Deployment, secrets, and cron jobs

- [ ] Confirm the Vercel project `plainletter` uses the repository root and the Next.js framework preset, not the old static site preset.
- [ ] Confirm the private Vercel Blob store is connected to the project. Leave `STORAGE_DRIVER` unset in production so the Blob driver activates.
- [ ] Confirm `AUTH_SECRET` is a long random string and `CRON_SECRET` is set in Vercel (owner has set `CRON_SECRET`). Check that both cron entries from root `vercel.json` appear in the project:
  - `/api/cron/reminders` at `0 14 * * *`
  - `/api/cron/cleanup` at `20 3 * * *`
- [ ] Run the deployed end-to-end script before opening access: `BASE_URL=https://<domain> CRON_SECRET=<secret> npm run test:e2e`. Some email token steps skip when Resend is active because the outbox is disabled.
- [ ] Set `DEMO_MODE=false` and `NEXT_PUBLIC_DEMO_MODE=false` in production to hide the demo account and outbox. Keep `BETA_MODE=true` while the beta is free; set `BETA_MODE=false` when paid plans open so new signups start on the Free plan.
- [ ] Check Vercel deployment logs after launch for unexpected errors and confirm no secrets or letter text are logged.

### 6. Legal and privacy review

- [ ] Have a qualified reviewer check `landing/privacy.html`, `landing/terms.html`, and the refund policy against the real business entity, domain, providers (Vercel, Vercel Blob, AI provider, Resend, Stripe), and data practices.
- [ ] Confirm the 30 day deletion promise, deletion log fields, share link expiry and revocation behavior, and account deletion behavior match the policy.
- [ ] Update the "Last updated" dates and billing sections when paid plans open.

### 7. Real user testing and launch

- [ ] Test the full flow on a phone and a desktop with 3 to 5 caregivers. Watch them sign up, send a sample or real letter, read the summary, add the deadline to a calendar, invite a family member, and try a share link.
- [ ] Check keyboard navigation, focus states, reduced motion, light and dark themes, and screen reader labels on landing, auth, and key app pages.
- [ ] Review the 10 guide pages once more for accuracy and confirm the FAQ JSON-LD still matches visible copy.
- [ ] After owner approval of wording and accounts, use `validation/outreach-scripts.md` to share the beta in caregiver and immigrant communities.
- [ ] Watch feedback buttons, quota errors, failed uploads, and account deletions during the first weeks of real use. Fix the biggest usability drop off before expanding SEO pages.

## How the demo fallbacks behave

- No `GEMINI_API_KEY` or `OPENAI_API_KEY`: deterministic demo analyzer for pasted text, PDFs with selectable text, and sample letters. Image uploads fail with a clear message, and real translations are not available.
- No `STRIPE_SECRET_KEY`: demo billing switches plans directly and marks `billing.status = "demo"`. Plan limits are still enforced.
- No `RESEND_API_KEY`: email is logged in the `emails` collection and shown at `/app/outbox` in demo mode.
- No `BLOB_STORE_ID`: JSON and uploads are stored under `PL_DATA_DIR` (`.data/` by default). Use `STORAGE_DRIVER=fs` to force local storage.
- `DEMO_MODE=false`: the demo account endpoint, demo billing switches, and outbox access are disabled even if other fallbacks remain.

## Phase 0 validation notes (historical)

The original plan was a 14-day concierge test before building the app. The gate was at least 20 qualified letter uploads, 3 or more founding pre-orders, and replies within 24 hours. The validation kit in `validation/` and `seo/seo-pages.md` was written for that test, and the landing page and guides came from it.

The owner chose to build the product end to end instead of stopping at the concierge gate. The useful parts to keep are the outreach scripts, the lead tracker structure, the manual analysis prompt and accuracy checklist, the SEO clusters, and the trust rules. The old "do not build the app yet" instruction is no longer the current status. Future validation should measure real signups, letters sent, summary feedback, invites, share link use, and paid conversion on the live product.

## Known follow-ups after launch

- Mobile navigation on the landing page: below 960px the primary nav links are hidden, leaving the brand, primary CTA, and footer links. A compact accessible menu would improve guide discovery on phones.
- More languages beyond the current eight named options, with native review of translations and read-aloud quality.
- More Priority 1 Spanish pages under `/es/` and the Priority 2 medical and insurance cluster from `seo/seo-pages.md` once real search traffic is flowing.
- Automated reminders and cleanup are active through Vercel crons. Add monitoring or alerts if a cron run fails once traffic grows.
