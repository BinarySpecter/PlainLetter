# PlainLetter SEO and content plan

The landing page is the conversion layer. SEO pages are the acquisition layer. Each page should answer one real query completely, show a realistic example, and invite the visitor to send their actual letter for a free beta review.

## Ground rules

1. **Answer first.** The first 60 words must answer the search query, then expand. Do not bury the answer under a story.
2. **One query per page.** Do not stuff 10 letter types onto one page. Each page targets one letter or one narrow question.
3. **Always link official sources.** IRS, USCIS, CMS, HHS, CFPB, state attorney general, or the agency that issues the letter. This is YMYL content; trust signals matter.
4. **Never give legal, medical, or tax advice.** Explain what the letter usually means and what to check. Add a short disclaimer on every page and a "last reviewed" date.
5. **Mark examples as illustrative.** Use realistic but invented numbers, dates, and names. Never claim a real client result without written permission.
6. **No thin doorway pages.** Publish 8-10 strong pages first. Expand only after the concierge test is running. Each page should be 600-1000 words of genuinely specific content.
7. **One primary CTA per page:** "Send a letter" linking to the intake form (with the page slug as a UTM or hidden field so you know which page produced the lead).

## Standard page template

```
H1: [The query, phrased naturally]
Quick answer: 2-3 sentences (also used for the meta description and FAQ schema)

What this letter usually means
- Sections, codes, or jargony phrases decoded
- What the sender is likely asking you to do

What to do next
- 3-5 concrete steps, numbered
- Include where to find deadlines and reference numbers on the letter

Sample summary (illustrative)
- A small plain-language card: what it is, amount, deadline, 3 steps, source quote

Questions to ask before you pay or reply
- 3-5 questions to ask the sender or a professional

When to get help right away
- Court, eviction, deportation, shutoff, levy, denial deadlines, medical emergencies

FAQ (3-5 questions, add FAQPage JSON-LD)

CTA: "Have one of these letters now? Send it to PlainLetter for a free, human-checked summary."
Disclaimer + last reviewed date + official source links
```

Technical notes:

- Static pages are fine (Next.js, Astro, plain HTML, or the same styles.css as the landing page).
- Add `FAQPage` structured data for the FAQ section, plus `WebPage` and `Organization`.
- Canonical URLs, unique titles and meta descriptions, Open Graph image per cluster.
- Internal links: every cluster page links to the matching Spanish page (once live) and to 2-3 related pages.
- Track scroll depth and CTA clicks; add the slug as a hidden field in the intake form.
- Refresh the top 10 pages every quarter. Add the current year to titles only when the content is genuinely updated.

## Priority 1: publish these 10 pages before day 3 of the test

| # | Slug | H1 / target query | Angle to cover | Priority |
|---|---|---|---|---|
| 1 | `/explain-this-letter` | Explain this letter to me | Generic entry page: types of official letters, how to read deadline and amount, upload CTA. | High |
| 2 | `/medical-bill-explained` | Medical bill explained simply | Line items, insurance adjustment, patient responsibility, how to spot duplicates and errors. | High |
| 3 | `/what-is-an-eob` | What is an EOB? | EOB vs bill, allowed amount, deductible, coinsurance, drug tiers, what to compare. | High |
| 4 | `/insurance-denial-letter` | Insurance denial letter explained | Common denial codes, appeal deadline, internal appeal vs external review, sample questions. | High |
| 5 | `/irs-cp2000-notice` | IRS CP2000 notice explained | What the notice proposes, 30-day response window, agreeing vs disagreeing, payment plan, official IRS link. | High |
| 6 | `/medicaid-denial-letter` | Medicaid denial letter: what now | Reasons, appeal and fair hearing deadlines, what documents to gather, state-specific language. | High |
| 7 | `/uscis-rfe-response` | USCIS RFE: what it means and how to respond | RFE vs NOID, deadline on the notice, document checklist, mailing proof, legal aid link. | High |
| 8 | `/utility-shutoff-notice` | Utility shutoff notice: what to do before the deadline | Disconnect notice terms, payment plan, LIHEAP, state utility commission complaint, medical certificate. | High |
| 9 | `/debt-collection-letter` | Debt collection letter explained | Validation rights (30 days), what not to admit, dispute letter basics, CFPB links. | High |
| 10 | `/caregiver-paperwork-checklist` | Caregiver paperwork checklist | A free checklist for organizing a parent's bills, notices, deadlines, and contacts. Email capture + CTA. | High |

## Priority 2: medical and insurance cluster

| # | Slug | H1 / target query | Angle to cover |
|---|---|---|---|
| 11 | `/hospital-bill-assistance` | Hospital bill financial assistance | Charity care policies, itemized bills, payment plans, negotiating, nonprofit hospital obligations. |
| 12 | `/surprise-medical-bill` | Surprise medical bill: your options | No Surprises Act basics, out-of-network billing, dispute steps, CMS complaint link. |
| 13 | `/medical-bill-in-collections` | Medical bill sent to collections | Verify the debt, dispute, ask for original creditor, credit reporting facts. |
| 14 | `/prior-authorization-denial` | Prior authorization denial letter | Why it happens, appeal steps, peer-to-peer review, deadline on the notice. |
| 15 | `/ambulance-bill-help` | Ambulance bill help | Ground vs air ambulance, insurance, complaint paths, payment plan. |
| 16 | `/cpt-code-lookup` | CPT code lookup in plain English | Tool-style page: paste or pick a code and get a plain description, plus what to ask the biller. |
| 17 | `/hospital-discharge-papers` | Hospital discharge papers explained | What to check before leaving, medication list, follow-up appointments, warning signs. |
| 18 | `/medicare-notice-explained` | Medicare notice explained | EOB vs MSN, what Medicare paid, what you owe, appeal basics. |

## Priority 3: tax cluster

| # | Slug | H1 / target query | Angle to cover |
|---|---|---|---|
| 19 | `/irs-cp14-notice` | IRS CP14 notice: what it means | Balance due, payment options, 21-day window, penalties and interest, installment plan. |
| 20 | `/irs-cp501-cp504-notice` | IRS CP501 or CP504 notice | Reminder vs intent to levy, urgency level, payment plan, Taxpayer Advocate. |
| 21 | `/irs-lt11-final-notice` | IRS LT11 final notice | Levy rights, 30-day appeal, request a collection due process hearing, legal aid. |
| 22 | `/irs-audit-notice` | IRS audit notice explained | Types of audits, response deadline, records to gather, representative options. |
| 23 | `/irs-math-error-notice` | IRS math error notice CP11 or CP12 | Why it was corrected, 60-day window to dispute, what to send. |
| 24 | `/state-tax-notice` | State tax notice explained | Common state notices, deadlines, how to respond, when to call. |
| 25 | `/irs-payment-plan-guide` | IRS payment plan: how to apply | Short-term vs long-term plans, fees, what to check first, official IRS link. |
| 26 | `/irs-underpayment-penalty` | IRS underpayment penalty explained | Why it was charged, safe harbor basics, how to request relief. |

## Priority 4: immigration cluster

| # | Slug | H1 / target query | Angle to cover |
|---|---|---|---|
| 27 | `/uscis-noid-notice` | USCIS NOID: what it means | Notice of Intent to Deny vs RFE, deadline, evidence, urgent legal help. |
| 28 | `/uscis-request-for-initial-evidence` | USCIS RFIE explained | When it arrives, what to send, deadline, common mistakes. |
| 29 | `/i-797-notice-explained` | I-797 notice explained | Receipt vs approval vs appointment notice, what each means, next step. |
| 30 | `/uscis-notice-to-appear` | Notice to Appear in immigration court | Not a regular notice; urgent legal help, hearing date, legal aid and representative links. |
| 31 | `/uscis-biometrics-appointment` | USCIS biometrics appointment notice | What to bring, rescheduling, what happens next. |
| 32 | `/green-card-denial-letter` | Green card denial letter | Why denials happen, appeal or motion to reopen, deadline, legal help. |
| 33 | `/uscis-case-status-letter` | USCIS case status notice | What updates mean, when to follow up, official case status link. |
| 34 | `/immigration-paperwork-checklist` | Immigration paperwork checklist | Organizing notices, receipts, deadlines, and copies. Lead magnet. |

## Priority 5: benefits cluster

| # | Slug | H1 / target query | Angle to cover |
|---|---|---|---|
| 35 | `/snap-benefits-change-notice` | SNAP notice of change explained | Why benefits changed, recertification dates, appeal deadline, state office contact. |
| 36 | `/ssdi-denial-letter` | SSDI denial letter: what next | Appeal levels, 60-day deadline, what evidence helps, legal aid. |
| 37 | `/unemployment-benefits-letter` | Unemployment benefits letter explained | Overpayment notices, determinations, appeal steps. |
| 38 | `/housing-authority-letter` | Housing authority letter explained | Recertification, inspection notices, termination warning, appeal rights. |
| 39 | `/wic-letter-explained` | WIC notice explained | Certification, changes, appointments, state contacts. |

## Priority 6: rent, debt, and other notices

| # | Slug | H1 / target query | Angle to cover |
|---|---|---|---|
| 40 | `/eviction-notice-explained` | Eviction notice explained | Notice types by state, court date, legal aid hotline, emergency disclaimer. |
| 41 | `/lease-violation-letter` | Lease violation letter | Cure period, how to respond in writing, what not to do. |
| 42 | `/debt-collector-lawsuit-notice` | Debt lawsuit notice or summons | Never ignore; court date; answer deadline; legal aid and court self-help links. |
| 43 | `/court-summons-explained` | Court summons explained | Generic explanation only; push hard to legal aid and self-help centers. |
| 44 | `/child-support-notice` | Child support notice explained | What can change, hearing dates, state agency contact. |
| 45 | `/insurance-non-renewal-letter` | Home insurance non-renewal letter | Why it happens, steps to find coverage, complaint options. |

## Spanish pages (localize the top 12 after the English pages work)

Use `/es/` slugs and native copy, not machine-translated stubs. Keep the same design and disclaimers in Spanish.

| Slug | Equivalent |
|---|---|
| `/es/explicar-carta-oficial` | Explain this letter |
| `/es/factura-medica-explicada` | Medical bill explained |
| `/es/que-es-un-eob` | What is an EOB |
| `/es/carta-de-negacion-de-seguro` | Insurance denial letter |
| `/es/carta-del-irs-cp2000` | IRS CP2000 notice |
| `/es/carta-de-medicaid` | Medicaid denial letter |
| `/es/carta-de-uscis-rfe` | USCIS RFE response |
| `/es/aviso-de-corte-de-servicio` | Utility shutoff notice |
| `/es/carta-de-coleccion-de-deudas` | Debt collection letter |
| `/es/carta-de-desalojo` | Eviction notice |
| `/es/checklist-de-papeleo-para-cuidadores` | Caregiver paperwork checklist |
| `/es/carta-de-snap` | SNAP notice |

## Measurement

- UTM or hidden field on the intake form: `source_page`, `source_channel`.
- Weekly review: impressions, clicks, upload starts, uploads completed, replies sent, paid/pre-orders, shares.
- Kill any page with 100+ visits and zero upload starts after 3 weeks; rewrite or merge it.
- Double down on pages that produce uploads: add a video, an FAQ block, and stronger internal links.
