# PlainLetter 14-day validation workflow

**Goal:** prove that US caregivers and immigrant families with a confusing official letter will (a) upload it, (b) find a plain-language, human-checked summary useful, and (c) pay for it.

**Hypothesis:** at least 20 qualified uploads and 3 pre-orders from 2 weeks of focused community and SEO distribution, at a cost under $200.

---

## What you need before day 0

- [ ] Landing page deployed with a live intake form (Formspree, Basin, or Netlify Forms) and your email inbox connected.
- [ ] A dedicated email address, for example `letters@yourdomain.com`, checked at least twice a day.
- [ ] A private folder for uploaded letters, and a deletion log.
- [ ] A copy of `validation/tracker.csv` in Google Sheets.
- [ ] An AI account you can use for letter analysis with training turned off (temporary chat or API).
- [ ] A Stripe Payment Link for a **refundable founding reservation**: $10 now, or $59 for the founding annual plan, fully refundable until launch. Label it clearly.
- [ ] 8-10 SEO pages from `seo/seo-pages.md` (start with the Priority 1 list). Even 3 good pages plus the landing page is enough to start.

---

## Daily routine (about 2 hours a day)

1. **Morning (20 min):** check form submissions and email. Confirm receipt within a few hours. Log every lead in the tracker with source.
2. **Analyze and reply (60-90 min):** run each letter through the prompt in `prompts/letter-analysis.md`, complete the human checklist, send the summary email within 24 hours (same day if possible), and ask the one-question feedback + pricing question.
3. **Distribution (30 min):** one useful community comment or post, one partner outreach email, or one short video. Never spam; lead with help.
4. **Evening (10 min):** update tracker, check stats (visitors, uploads, replies, opens, pre-orders), schedule next day's follow-ups.

---

## Day-by-day plan

| Day | Focus | Actions |
|---|---|---|
| 0 | Setup | Deploy page, connect form, set up inbox, tracker, Stripe link, deletion folder. Test the form end to end with a real sample letter. |
| 1 | Seed content | Publish 4-6 Priority 1 SEO pages on your domain. Write the Reddit/Facebook posts from `outreach-scripts.md`. |
| 2 | Communities | Post in 2-3 subreddits where rules allow (r/AgingParents, r/CaregiverSupport, r/HealthInsurance, r/immigration, r/IRS). Be transparent: you are testing a free beta. |
| 3 | More communities + DMs | Post in 2 Facebook caregiver or immigrant groups (ask mods first). DM 10 community organizations, clinics, or patient advocates. |
| 4-6 | Serve users + first content | Reply to every lead within 24h. Publish remaining Priority 1 SEO pages. Record 2 short screen-free videos: "How I read my mom's hospital bill" (use a fictional sample). |
| 7 | Mid-point review | Look at the funnel: visitors -> uploads started -> uploads completed -> replies -> feedback -> pay intent. Fix the biggest leak. Share a first finding in one community. |
| 8-10 | Double down | Post in 3 more communities or partner newsletters. Offer free reviews to 20 targeted people by DM. Ask every served user for a referral to one friend. |
| 11 | Pre-order push | Email everyone served: founding plan is open, $59/year refundable, or $10 reservation. Share the Stripe link. |
| 12-13 | Follow-ups + interviews | Follow up with all non-responders. Do 5 short phone or chat interviews (15 min) using the questions below. |
| 14 | Decide | Score against the go/kill gate. Write a one-page decision memo: what you learned, what you will build, what you will stop. |

---

## Where to find users (focus on 3 channels max)

**Communities (organic, high intent):**
- Reddit: r/AgingParents, r/CaregiverSupport, r/HealthInsurance, r/Medicaid, r/immigration, r/USCIS, r/IRS, r/legaladvice (read rules; often no promotion), r/SandwichGeneration if active.
- Facebook: caregiver support groups, eldercare groups, immigrant and ESL groups, local Area Agency on Aging groups. Ask moderators before posting a link.
- Nextdoor: caregiver and senior groups in US metro areas.

**Partners (warm trust, slower):**
- Area Agencies on Aging (Eldercare Locator), senior centers, public libraries (many run "paperwork help" sessions).
- Immigration legal clinics, community health centers, patient advocates, elder-law attorneys, social workers at hospitals.
- Offer them a co-branded one-page explainer and free reviews for their clients first. No affiliate money needed at this stage.

**Content (compounding):**
- SEO pages from `seo/seo-pages.md`.
- Short videos on TikTok, Instagram Reels, YouTube Shorts: 20-40 second screen recordings of a sample letter summary. Faceless, captions, calm tone. Post 3-5 per week.

---

## Funnel to track (update daily)

| Stage | Definition | Target |
|---|---|---|
| Visitors | Unique visitors to landing + SEO pages | 300+ in 14 days (organic/community) |
| Upload starts | Started the intake form | 10-15% of visitors |
| Completed uploads | Valid letter + email + consent | 50-60% of starts; goal 20+ qualified |
| Replies sent | Human-checked summary emailed | 100% within 24 hours |
| Useful | "Yes" to "Was this useful?" | 70%+ of respondents |
| Pay intent | "Yes" to $9.99/mo or $59/yr | 30%+ of respondents |
| Pre-orders | Paid refundable reservation | 3+ |
| Shares | Forwarded to a family member or referred a friend | 5+ |

---

## Go / no-go gate (day 14)

**GO when all three are true:**
1. 20+ qualified uploads (real letter, real confusion) in 14 days.
2. 3+ refundable pre-orders, or 10+ clear yes answers on pricing AND 5+ shares/referrals.
3. You can return a checked summary in under 24 hours without it taking over your whole day.

**PIVOT or KILL when any is true:**
1. Fewer than 10 qualified uploads after real distribution effort.
2. No pre-orders after 20+ served users.
3. Most users say ChatGPT or Google Translate is good enough.
4. You cannot keep quality high (wrong dates or amounts) without manual pain.

If the gate fails: do not build the app. Post-mortem the channel (did people see it?), the offer (did people understand it?), and the price (would a lower or one-time price convert?). Either run one more week on the best single channel or stop.

---

## Customer interview questions (15 minutes)

Ask about the last time, not the future:

1. Tell me about the last confusing official letter you or your parent received. What did you do?
2. What did you try first? (Google, ask family, call the office, ChatGPT, do nothing?)
3. What was the most stressful part: understanding it, trusting it, or doing something before a deadline?
4. What did it cost you (time, money, fees, missed deadline)?
5. If a service sent you a checked plain summary within 24 hours, in your parent's language, with the deadline and next steps, what would you expect to pay? Would you have paid for this last time?
6. Who else in your family would need to see it?

---

## Privacy and deletion protocol

- Ask users to black out Social Security numbers and full account numbers before uploading.
- Keep letter files in one dedicated folder (`plainletter-beta/letters`), never in a shared or public folder.
- Track a deletion date (upload date + 30 days) in the tracker or a separate column.
- Delete files and summary copies on the deletion date; keep only anonymized counts and notes.
- Do not use letters or emails to train AI models. Use temporary chats or API with training off.
- Never post a real letter or screenshot of a real user without written permission and full redaction.

---

## Tools checklist (cheap/free)

- Landing + form: Netlify, Cloudflare Pages, or Formspree/Basin.
- Email: Google Workspace alias or a dedicated Gmail filter.
- Tracker: Google Sheets with `tracker.csv` imported.
- Analysis: Gemini or ChatGPT temporary chat, or API.
- Pre-order: Stripe Payment Link, labeled refundable until launch.
- Scheduling: Calendly or a simple email thread for interviews.
- Total sprint budget: under $200 (domain + ads/boost only after organic proof + maybe one month of a form/file plan).
