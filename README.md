# PlainLetter

**Snap a bill or official notice. Get what it means, the deadline, and your next step, in your family's language.**

PlainLetter is a mobile-first web app for US family caregivers and immigrant families who receive confusing official mail: IRS notices, medical bills and EOBs, insurance denials, Medicaid and SNAP letters, USCIS notices, utility, rent, and debt letters.

This repo started as the **phase 0 validation and launch starter kit**. The 14-day plan is a concierge test: a live landing page, manual letter reviews done by you, and a clear go/no-go gate. App PRs are now underway alongside that validation work, and the full product app lives at the repo root.

---

## Product app (under construction)

The product foundation is a Next.js 15 App Router app at the repo root, alongside the untouched static landing site in `landing/`. It includes accounts, sessions, a family workspace shell, a storage abstraction with local JSON and private Vercel Blob drivers, plan limits, auth API routes, and placeholder pages for upcoming features.

### Local setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The landing page is served at `/`, and the app starts at `/login` and `/app`. With the default demo mode on, use "Try the demo account" on the login page. The local JSON store writes to `.data/` by default. All external services (AI, billing, email) have demo fallbacks, so no API keys are required to run locally.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Syncs `landing/` into `public/` and starts Next.js on port 3000. |
| `npm run build` | Syncs the landing site and builds the production app. |
| `npm start` | Serves the production build on port 3000. |
| `npm run typecheck` | Runs TypeScript with `tsc --noEmit`. |
| `npm test` | Runs the Vitest suites in `tests/`. |
| `npm run sync:landing` | Copies `landing/` to `public/` and renames `index.html` to `home.html`. |

Do not edit `public/` by hand. It is generated and gitignored. Edit `landing/` for public marketing pages or `app/` for product pages.

See [docs/APP_ARCHITECTURE.md](docs/APP_ARCHITECTURE.md) for the full architecture, data model, store and auth contracts, planned routes, env vars, privacy rules, and deployment notes.

---

## What is in this repo

```
plainletter/
  landing/                     Static site root (HTML, CSS, JS, self-hosted font, photos)
    index.html                 Concise motion-led landing: split hero, animated letter-to-summary demo, steps, family band, pricing, FAQ, intake
    home.css                   Landing-only layout and component styles (loaded only by index.html)
    motion.css, motion.js      Landing-only reveal, demo animation, and sticky how-it-works motion (reduced-motion and no-JS safe)
    styles.css                 Shared light + dark tokens, base components, article and resources styles
    app.js                     Tabs, theme toggle (light default), form validation and submit, source attribution
    privacy.html, terms.html   Beta policy pages
    resources/                 10 Priority 1 guides plus a resources index page
      index.html               Guide index with internal links and CTA
      explain-this-letter.html, medical-bill-explained.html, what-is-an-eob.html, ...
    robots.txt, sitemap.xml    Crawl rules and sitemap for the site root
    vercel.json                Vercel clean URLs and caching headers
    fonts/, img/               Self-hosted assets
  netlify.toml                 Netlify config (publishes landing/ with security headers)
  NEXT_STEPS.md                Live phase 0 checklist and owner blockers
  BRAND.md                     Brand guide: name, logo concept, usage, colors, typography, voice
  brand/                       Brand assets: logo SVGs, brand board HTML/PNG, wordmark
  prompts/
    letter-analysis.md         Manual analysis prompt, JSON schema, QA checklist, email template
  validation/
    manual-workflow.md         14-day concierge test: steps, metrics, go/kill criteria
    outreach-scripts.md        Reddit, Facebook, partner, and creator scripts
    tracker.csv                Lead and outcome tracker
  seo/
    seo-pages.md               40+ SEO page targets, clusters, templates, Spanish pages
  README.md
```

---

## Quick start (10 minutes)

1. **Preview the page locally**

   ```bash
   cd landing
   python3 -m http.server 8899
   # open http://127.0.0.1:8899/index.html
   ```

2. **Connect the intake form**

   Open `landing/app.js` and set the two constants at the top:

   ```js
   const FORM_ENDPOINT = "https://formspree.io/f/your-form-id";
   const CONTACT_EMAIL = "you@yourdomain.com";
   ```

   - Free option: create a form at [formspree.io](https://formspree.io), copy the endpoint URL, paste it into `FORM_ENDPOINT`. Formspree supports file uploads on paid plans; for the free tier, collect a description and ask the user to email the file, or use Basin / Netlify Forms (file uploads supported).
   - **Netlify Forms** alternative: add `data-netlify="true"` and `netlify-honeypot="_gotcha"` to the form, remove the JS `fetch` path, and deploy to Netlify.
   - Replace the placeholder email `letters@plainletter.app` everywhere in `landing/` with an inbox you actually check. The same address appears in the guide pages under `landing/resources/`.
   - Source attribution is already wired: guide CTAs link to `../index.html?source=<slug>#intake`, and `app.js` copies `?source=` (or `?source_page=`, `?utm_source=`) or the referring page into the hidden `source_page` and `source_channel` fields before submission.

3. **Deploy the site** (pick one)

   - **Vercel (currently live):** [plainletter-blond.vercel.app](https://plainletter-blond.vercel.app). The project is `plainletter` with the site root at `landing/`. To redeploy from the CLI: `cd landing && vercel deploy --prod`. To connect Git auto-deploy, link the repo in Vercel and set the project root directory to `landing`.
   - **Netlify:** `netlify.toml` is ready at the repo root (`publish = "landing"`). Connect the repo in Netlify, or run `npx netlify deploy --prod --dir=landing`.
   - **Cloudflare Pages:** connect this GitHub repo, set the output directory to `landing`.
   - **GitHub Pages:** Settings -> Pages -> deploy from branch, folder `/landing` (or move files to `docs/`). Note that GitHub Pages does not serve extensionless URLs, so the canonical and sitemap URLs assume a host that does (Vercel or Netlify).

4. **Set up your inbox and tracker**

   - Create a filter or label for PlainLetter requests.
   - Make a copy of `validation/tracker.csv` in Google Sheets and log every lead the same day.

5. **Run the 14-day test** using `validation/manual-workflow.md`. Reply within 24 hours using the prompt and email template in `prompts/letter-analysis.md`.

---

## The 14-day test at a glance

| Days | What you do |
|---|---|
| 0-2 | Deploy page, connect form, publish 8-10 SEO pages from `seo/seo-pages.md`, set up tracker |
| 2-4 | Warm up communities: answer real questions in caregiver and immigrant groups, share the free beta where rules allow |
| 3-10 | Review every letter within 24 hours. Log every lead. Ask for feedback and founding pre-orders |
| 7-10 | Ship 10-20 short videos/Reels showing a real before/after (with permission and redacted data) |
| 10-14 | Follow up with everyone. Count metrics. Make the go/no-go call |

### Go / no-go gate (at day 14)

**GO if all three are true:**

- 20+ qualified letter requests (the visitor had a real confusing letter and uploaded it)
- 3+ people pre-pay or put a card down for the founding plan ($59/year), OR 10+ say they would pay $9.99/month and 5+ share it with family
- At least 40% of respondents complete the upload without a 1:1 hand-hold

**PIVOT or KILL if any of these hold:**

- Fewer than 10 qualified uploads after 2 weeks of real distribution
- Nobody will pre-pay, even after receiving a useful summary
- Most people say they would just use ChatGPT or Google Translate for free
- You cannot get the summary back within 1 business day at quality

Full details, scripts, and scoring are in `validation/manual-workflow.md`.

---

## Product summary (for the test)

- **Who it is for:** US adult children managing aging parents' paperwork, and immigrant or limited-English households. 63 million US family caregivers (AARP / National Alliance for Caregiving, 2025) and 50.4 million foreign-born residents.
- **The job:** "I have a letter I do not understand. Tell me what it means, what the deadline is, and what to do next, in my family's language."
- **Beta offer:** free plain-language summary within 24 hours, delivered by email.
- **Planned pricing:** Free (2 letters/month), Family ($9.99/month or $59/year, up to 5 family members, all languages, reminders, shared summaries). Beta users can lock in the founding price.
- **Wedge:** the family paperwork workflow, not a generic letter explainer. Multiple family members, deadline tracking, readable in the parents' language, evidence quotes from the letter, privacy-first.

---

## Safety and trust rules (do not skip)

- PlainLetter explains documents. It is **not** legal, medical, tax, or financial advice. Say this in every reply and on every page.
- Always show the source quote from the letter for every amount and date. If the letter is unclear, say so; never guess.
- Urgent cases (court, eviction, deportation, medical emergency, utility shutoff, IRS levy) must tell the person to contact legal aid, a lawyer, or the number on the letter immediately.
- Tell users to black out Social Security numbers, full bank or card numbers, and anything they do not want to share.
- Delete uploaded letters within 30 days, or sooner on request. Never use letters or emails to train AI models. Keep files in a dedicated folder and maintain a deletion log.
- Every key fact (amount, date, sender, reference number) must be supported by a short quote from the letter. If the letter is unclear, say so; never guess. Use AI providers with training off.

---

## After the GO decision (build plan, weeks 1-5)

1. **Week 1:** Rebuild the intake flow as a simple app: upload, structured summary card, deadline reminder, share link, Stripe checkout ($9.99/mo or $59/yr).
2. **Week 2:** Add multilingual summaries (Spanish first), `.ics` calendar files, and an email delivery template. Use a cheap multimodal model with source-quote checking and confidence flags for low-confidence outputs.
3. **Week 3:** Add accounts and a family workspace (one household, multiple members, shared summaries). Add Stripe customer portal and annual plan.
4. **Week 4:** SEO pages in English and Spanish; programmatic landing pages for top letter types; structured data; partner outreach to caregiver and immigrant organizations.
5. **Week 5:** Launch founding plan to beta users, publish 3 case studies (with permission), and add referral credits.

---

## Phase 0 status and owner checklist

See [NEXT_STEPS.md](NEXT_STEPS.md) for the live checklist: what is done in the repo, what is blocked on the owner (real contact email, form endpoint, domain, posting approval, Stripe link), and the 14-day run plan.

Guide pages live under `landing/resources/` and are built to match the landing design system: same light and dark tokens, self-hosted Instrument Sans, accessible focus states, reduced-motion support, FAQPage and BreadcrumbList JSON-LD, official source links, illustrative sample cards, and no em or en dashes. The canonical origin is currently the placeholder `https://plainletter.app`; replace it in `landing/resources/`, `landing/robots.txt`, and `landing/sitemap.xml` once the domain is confirmed.

## Notes on images and fonts

- Fonts: Instrument Sans, self-hosted in `landing/fonts/` (SIL Open Font License).
- Photos: Pexels (kaboompics), free to use under the Pexels license. Credits are in the footer. Replace them with original photography before a big launch if you can.
- Sample summaries in the hero are clearly labeled "Illustrative sample" and contain realistic but invented numbers and dates. Do not present them as real client results.
