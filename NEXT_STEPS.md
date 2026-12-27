# PlainLetter next steps (phase 0: validation first)

Live checklist for the 14-day concierge test. Tick items as they ship. Do not build the full app, Stripe checkout, accounts, or an AI pipeline until the go/no-go gate in [validation/manual-workflow.md](validation/manual-workflow.md) passes (20+ qualified uploads, 3+ pre-orders, checked replies under 24 hours in 14 days).

## Status (updated 2026-12-27)

### Repo and website (done)

- [x] Landing page with working sample tabs, theme toggle, and validated intake form ([landing/index.html](landing/index.html))
- [x] Privacy and terms pages ([landing/privacy.html](landing/privacy.html), [landing/terms.html](landing/terms.html))
- [x] Warm, caregiver-focused landing refresh: empathy section with a family share preview and native-script language chips, warmer neutrals and soft layered cards, plainer and kinder copy, reassurance beside the intake form
- [x] Motion-led landing rewrite: visible copy cut from ~1,832 to ~583 words, clear hero offer and "Helps with" line, animated letter-to-summary demo with accessible tabs, sticky how-it-works sequence, family band, short pricing and FAQ, full intake form preserved
- [x] Light palette tuned: light theme is the default for first-time visitors, soft coral accent with dark warm text, readable terracotta indicators, dark mode available from the footer toggle
- [x] Brand identity: kept the name PlainLetter (recommended; alternatives documented in [BRAND.md](BRAND.md)), designed the folded sheet and check mark, generated vector wordmark and logo lockups, brand board, and applied the new mark to the header, footer, privacy/terms pages, resource pages, and favicon
- [x] 10 Priority 1 guide pages under [landing/resources/](landing/resources/) with FAQ JSON-LD, official sources, illustrative samples, disclaimers, and "Send a letter" CTAs
- [x] Warmer guide copy: per-letter reassurance notes, friendlier CTA invitations, and FAQ wording kept in sync with the FAQPage JSON-LD
- [x] Resources index page and internal links ([landing/resources/index.html](landing/resources/index.html))
- [x] Source attribution in the intake form (`source_page` and `source_channel` hidden fields, filled from `?source=` or referrer) in [landing/app.js](landing/app.js)
- [x] `landing/sitemap.xml` and `landing/robots.txt`
- [x] Netlify config ([netlify.toml](netlify.toml)) that publishes `landing/` with security headers and caching
- [x] Vercel config ([landing/vercel.json](landing/vercel.json)) and live preview deploy at [plainletter-blond.vercel.app](https://plainletter-blond.vercel.app)
- [x] Manual analysis prompt and email template ([prompts/letter-analysis.md](prompts/letter-analysis.md))
- [x] 14-day workflow, outreach scripts, and tracker ([validation/](validation/))

### Blocked on owner (placeholders still in repo)

- [ ] **Real contact email.** `letters@plainletter.app` is a placeholder. Replace it in `landing/index.html`, `landing/app.js`, `landing/privacy.html`, `landing/terms.html`, and every file in `landing/resources/`.
- [ ] **Form endpoint.** `FORM_ENDPOINT` in `landing/app.js` is empty. Paste a Formspree, Basin, or Netlify Forms endpoint, or confirm Netlify Forms so the form can be switched to `data-netlify="true"`.
- [ ] **Domain and deploy target.** Canonical URLs, Open Graph URLs, `robots.txt`, and `sitemap.xml` assume `https://plainletter.app`. Confirm the domain (or give the final origin) and the host. Vercel is live on a temporary URL, Netlify is preconfigured via `netlify.toml`, and Cloudflare Pages and GitHub Pages also work.
- [ ] **Brand sign-off.** Confirm the name PlainLetter stays (recommended) and approve the new folded sheet and check mark. If you want a different name, pick one from [BRAND.md](BRAND.md) and the wordmark can be regenerated with the same mark.
- [ ] **Public posting approval.** Outreach scripts are drafted in `validation/outreach-scripts.md`. Do not post to communities until the owner approves the wording and accounts.
- [ ] **Stripe Payment Link** for the refundable founding reservation ($10 reservation or $59 founding annual plan) before day 11 of the test.

### Owner setup tasks (day 0)

- [ ] Decide on the permanent host: keep Vercel (link the GitHub repo and set the project root directory to `landing`), migrate to Netlify (`netlify.toml` sets `publish = "landing"`), or another static host. Redeploy with `cd landing && vercel deploy --prod` after content changes.
- [ ] Replace placeholder email and `FORM_ENDPOINT`, then submit a test letter end to end.
- [ ] Confirm `https://plainletter.app` (or replace the placeholder origin in canonical and Open Graph tags, `landing/robots.txt`, and `landing/sitemap.xml`). One command:
      `grep -rl 'https://plainletter.app' landing/ | xargs sed -i 's|https://plainletter.app|https://YOUR-DOMAIN|g'`
- [ ] Create the private `plainletter-beta/letters` folder and deletion log.
- [ ] Import `validation/tracker.csv` into Google Sheets.
- [ ] Set up the inbox filter for PlainLetter requests.
- [ ] Publish the 10 guide pages (already in the repo; they go live with the landing page).
- [ ] Add the site to Google Search Console and submit `sitemap.xml`.

### Validation run (days 1 to 14)

- [ ] Day 1: read the guide pages once for accuracy, then warm up accounts.
- [ ] Day 2 to 3: post in 2 to 3 communities where rules allow (after owner approval).
- [ ] Day 2 to 4: send 10 partner or organization DMs.
- [ ] Day 3 to 10: reply to every letter within 24 hours with a clear summary that quotes the letter.
- [ ] Day 7: midpoint funnel review. Fix the biggest drop-off.
- [ ] Day 11: open the refundable founding pre-order to everyone served.
- [ ] Day 14: score against the go/no-go gate and write a one-page decision memo.

## What is intentionally NOT built yet

- No full web app, accounts, or family workspace
- No Stripe checkout or billing integration
- No automated AI pipeline
- No Spanish pages yet (Priority 1 English pages first, then localize the top 12 from [seo/seo-pages.md](seo/seo-pages.md))
- No Priority 2 to 6 pages until the first 10 have real traffic data

## Known follow-ups (not blocking the validation test)

- Mobile navigation: below 960px the primary nav links are hidden, leaving the brand and "Send a letter" in the header plus footer links. A small accessible menu would improve guide discovery on phones.
- Real translated sample summaries and recorded read-aloud audio for the top languages, instead of language chips only.
- Usability check of the intake wording with 3 to 5 caregivers before expanding the app.

## Next SEO batch (after the test is running)

Expand only after the concierge test is live. Priority 2 medical and insurance cluster first: `/hospital-bill-assistance`, `/surprise-medical-bill`, `/medical-bill-in-collections`, `/prior-authorization-denial`, `/medicare-notice-explained`, `/hospital-discharge-papers`. Then localize the top 12 pages into Spanish under `/es/`.

## Assumptions to confirm with the owner

- Canonical URLs and sitemap use `https://plainletter.app` as a placeholder origin until the domain is confirmed.
- Guide pages link to the landing intake form as `../index.html?source=<slug>#intake`; `app.js` copies the `source` value into the hidden `source_page` field so leads can be attributed per guide.
- Vercel is the current live preview host ([plainletter-blond.vercel.app](https://plainletter-blond.vercel.app)) with `landing/` as the site root; `netlify.toml` is ready if the owner prefers Netlify.
- Vercel (`cleanUrls`) and Netlify serve extensionless URLs (for example `/resources/irs-cp2000-notice`), so canonical and sitemap URLs are extensionless while in-page links use `.html` so the site also works with `python3 -m http.server`.
