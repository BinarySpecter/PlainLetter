# PlainLetter brand guide

## The name

**Recommendation: keep PlainLetter.** It does the job a good consumer name should do:

- It says what the product does in two everyday words: official letters, made plain.
- It is easy to spell, say, and remember for caregivers and for households where English is not the first language.
- It sounds warm and human, not like an AI tool, a law firm, or a fintech product.
- It matches the repo, the placeholder domain (`plainletter.app`), and the placeholder inbox (`letters@plainletter.app`).

Write it as one word with two capitals: **PlainLetter**. Never "Plain Letter", "Plainletter", or "PL" in running text.

### If the owner wants to consider a rename

These were considered and are not recommended over PlainLetter unless a trademark and domain check says otherwise:

| Name | Why it could work | Why it loses to PlainLetter |
| --- | --- | --- |
| Plainly | Short, warm, easy to say | Generic and crowded, does not say what it explains |
| ClearLetter | Very descriptive, familiar | Longer, more generic, sounds like a stationery or template tool |
| LetterLight | Soft, hopeful | Suggests a metaphor before it says what the product does |
| KinLetter | Emphasizes family and caregivers | Narrower; leaves out non-family households |
| NextStep | Outcome focused | Too broad, used across many unrelated products |

A rename affects the domain, inbox, logo wordmark, page titles, metadata, and outreach scripts. If the owner chooses a new name, generate a fresh wordmark with the same mark and typography so the identity stays consistent.

## Positioning

- **Audience:** US adult children managing aging parents' paperwork, and immigrant or limited-English households.
- **Job:** "I have a letter I do not understand. Tell me what it means, what the deadline is, and what to do next, in my family's language."
- **Beta offer:** free, human-reviewed plain-language summary by email within 24 hours.
- **Planned pricing:** Free (2 letters a month); Family $9.99/month or $59/year, up to 5 family members.
- **Wedge:** a family paperwork workflow, not a generic letter explainer: real person review, deadline and calendar, request in the parent's language with read-aloud, source quotes, 30-day deletion, and sharing with siblings and caregivers.
- **Category line:** PlainLetter explains documents. It is not legal, medical, or tax advice.

## Personality and voice

Warm, calm, plain-spoken, practical, on the reader's side. A capable friend who happens to be good at paperwork.

- Use short sentences and everyday words. Target a 6th to 8th grade reading level.
- Say what the product does and does not do. Never promise outcomes or tell anyone to ignore a letter.
- Be kind without being sugary. Acknowledge the stress ("An IRS envelope can raise your heart rate") and move quickly to the next step.
- Never use em dashes or en dashes in copy. Use periods, commas, colons, or hyphens.
- Never fabricate testimonials, user numbers, logos, case studies, or statistics. Every sample is labeled illustrative with invented amounts and dates.
- Keep "Send a letter" as the primary call to action everywhere.

## Tagline

**Every letter, made clear.**

Supporting line: **Plain summaries for family paperwork.**

Hero line: **Know what any bill or notice means.**

## Logo concept

The mark is a **folded letter sheet with a check mark** on a coral tile.

- **Folded sheet:** the official letter, bill, or notice. The fold says "document" without drawing a literal envelope.
- **Check mark:** the plain summary that has been read, checked, and turned into a next step.
- **Coral tile:** warmth, care, and a human hand on the other side.
- **Form:** a 64 x 64 grid, rounded tile radius 15, sheet 36 x 44, 11 x 11 fold, check stroke 4.6. Simple enough to read at 16px and in one color.

The wordmark is set in **Instrument Sans 700**, tightened tracking (-0.027em), with the mark to the left. In the site header the mark is given a slight -3 degree tilt to keep the handmade, on-your-side feel.

### Files

| File | Use |
| --- | --- |
| `brand/logo.svg` | Full horizontal lockup for light backgrounds |
| `brand/logo-dark.svg` | Full horizontal lockup for dark backgrounds (cream wordmark) |
| `brand/logo-mark.svg` | Square symbol only, with accessible label |
| `brand/logo-mark-tile.svg` | Same mark, decorative use |
| `brand/wordmark.svg` | Wordmark only, vector paths |
| `brand/brand-board.html` | Source for the brand board (1600 x 1200) |
| `brand/brand-board.png` | Rendered brand board |
| `landing/favicon.svg` | Deployed favicon and header mark |
| `landing/logo.svg`, `landing/logo-dark.svg`, `landing/logo-mark.svg` | Deployed logo assets |

The wordmark paths were generated from the self-hosted Instrument Sans variable font at weight 700 so the SVG lockups do not depend on a font being installed.

### Usage rules

- Minimum mark size: 16px (favicon). Minimum lockup width: 140px.
- Clear space around the lockup: at least half the mark width on all sides.
- Approved colors: coral `#F2A184` tile, cream `#FFFDFA` sheet, terracotta `#AE4429` check, ink `#26312B` wordmark. Dark background wordmark: `#F0F1E8`.
- Do not stretch, recolor the tile, add gradients or outlines, place the mark on busy photos without a solid backing, or redraw the check by hand.
- The mark may sit upright or at the site header's -3 degree tilt. Do not rotate the wordmark.
- The site header uses `landing/favicon.svg` next to live text so it adapts to light and dark themes without a second asset.

## Color system

Light theme is the default for every first-time visitor. Dark theme is available from the footer toggle and saved in `localStorage` under `pl-theme`.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| Background | `#FBFAF7` | `#10140F` | Page canvas |
| Surface | `#FFFDFA` | `#171C16` | Cards, forms, summary |
| Warm stage | `#F6F1E8` | `#151A14` | Demo stage and warm bands |
| Surface 2 | `#F4EFE6` | `#20261E` | Quiet tint blocks and chips |
| Ink | `#26312B` | `#F0F1E8` | Headlines and body |
| Muted | `#5F6B63` | `#B0B5A6` | Secondary text |
| Coral accent | `#F2A184` | `#E67A5C` | Primary buttons, marks, highlights |
| Accent text on coral | `#3A1C12` | `#1D0F0A` | Button and tile text |
| Terracotta | `#AE4429` | `#F29A80` | Links, checks, emphasis, focus rings |
| Soft coral | `#FDEEE6` | `#3B241C` | Callout backgrounds and chips |
| Line | `#E8E1D5` | `#2C3329` | Hairlines and dividers |
| Error | `#B23A26` | `#F29A80` | Validation errors |

Contrast rules: body and muted text at least 4.5:1 on their background, primary button text at least 4.5:1 on coral, input and focus borders at least 3:1. The coral accent is a light fill; use terracotta or ink for thin lines, markers, focus rings, and small text.

## Typography

- **Family:** Instrument Sans (variable 400 to 700), self-hosted in `landing/fonts/` under the SIL Open Font License. Latin and Latin Extended. Non-Latin language chips fall back to system fonts and should be reviewed on real devices.
- **Display:** weight 700, line height 0.95 to 1.03, tracking -0.035em to -0.045em. The landing H1 uses `clamp(3.6rem, 6.22vw, 5.6rem)` on desktop and drops to 3 lines.
- **Section headings:** weight 700, tracking -0.03em.
- **Body:** 16px to 17px, line height 1.6, max width about 65 characters.
- **Labels and chips:** 12px to 14px, weight 600 to 650.
- **Fallback stack:** `'Instrument Sans', 'Avenir Next', 'Segoe UI', system-ui, -apple-system, sans-serif`.

## Applications

- **Header and footer:** mark tile at 32px with a slight -3 degree tilt, followed by "PlainLetter" in Instrument Sans 700 at 19px.
- **Favicon:** same coral tile and folded sheet mark.
- **Demo artifacts:** cream paper with coral highlighted amounts and dates; plain summary card with ink type, soft coral deadline chips, and terracotta quote rule.
- **Photography:** real paper, hands, tables, and warm daylight. Existing self-hosted Pexels photos by kaboompics are credited in the footer. Avoid polished stock offices, fake dashboards, and cold tech imagery.
- **Motion:** calm entrance, scan and highlight, summary slide-in, gentle settled rest. Every motion has a reduced-motion and no-JS equivalent.

## Do not

- Do not add a second accent color, gradients, glows, or purple.
- Do not use the old "PL" box mark; it is retired in favor of the folded sheet and check.
- Do not use the name with "AI" in front of it or describe the product as an "AI letter explainer" in headlines.
- Do not use the logo on top of unblurred photographs without a solid or scrim backing.
