# PlainLetter App Architecture

This document describes the product application that lives at the repository root. It is the contract for the foundation PR and for the feature PRs that follow: accounts, family workspace, letter upload and AI summary pipeline, deadlines and reminders, share links, plans and billing, email, and privacy deletion.

The static marketing site in `landing/` stays the source of truth for the public pages. It is copied into `public/` by `scripts/sync-landing.mjs` before `next dev` and `next build`, and Next.js rewrites clean URLs to those static files.

## Stack and repository layout

- Next.js 15.5.31 App Router at the repo root, TypeScript 5.9.3, React 19.1.10.
- Plain CSS with brand tokens in `app/globals.css`. No Tailwind.
- Zod 3.25.x for input validation in `lib/schemas.ts`.
- `@vercel/blob` 3.0.1 for the production private Blob driver.
- Vitest for unit and route tests.
- `landing/` is untouched by the app except for build time copying. Brand assets (`favicon.svg`, `logo*.svg`, `fonts/`) live there.
- The app font is copied to `app/fonts/instrument-sans-latin.woff2` and loaded with `next/font/local`.

Key paths:

```
app/
  layout.tsx                 Root layout, metadata, font, globals.css
  globals.css                Brand tokens and app component styles
  not-found.tsx              404 page
  (auth)/login/page.tsx      Login page
  (auth)/signup/page.tsx     Signup page
  app/layout.tsx             Authenticated shell, requires session
  app/page.tsx               Dashboard
  app/new/page.tsx           Send a letter placeholder
  app/deadlines/page.tsx     Deadlines placeholder
  app/family/page.tsx        Family placeholder
  app/billing/page.tsx       Billing placeholder
  app/settings/page.tsx      Settings placeholder
  app/outbox/page.tsx        Demo email outbox placeholder
  api/auth/*                 Auth route handlers
components/                  Client and shared UI components
lib/
  auth.ts                    Passwords, session tokens, user guards
  config.ts                  Env driven mode helpers
  http.ts                    JSON responses, redirects, rate limiting
  plans.ts                   Plan limits and quota helpers
  schemas.ts                 Zod schemas and core types
  store.ts                   Storage abstraction and drivers
  types.ts                   Product data model
scripts/sync-landing.mjs     Copies landing/ to public/ and renames index.html
tests/                       Vitest suites
docs/APP_ARCHITECTURE.md     This document
```

There is intentionally no `app/page.tsx`. The root path `/` is a Next.js rewrite to `/home.html`, which is the copied `landing/index.html`.

## End to end user flow

1. **Signup or login.** A visitor signs up with name, email, and password, or logs in, or uses the one click demo account when demo mode is on. Signup creates a `User` and a `Family` with `defaultSignupPlan()` (beta by default) and starts a 30 day session. After auth the browser goes to a safe internal `next` path or `/app`.
2. **Upload or paste a letter.** From the dashboard, "Send a letter" opens `/app/new`. The user uploads a PDF or image, or pastes text, chooses whose letter it is, a letter type if known, and the summary language. The app enforces `canSendLetter(family, lettersThisMonth)` before creating a `Letter`.
3. **Extract source text.** A new PR adds an extraction layer (`lib/extract.ts`). PDFs and images become plain text, with page markers where possible, and the text is stored on the `Letter` (`sourceText`, `sourceKind`). Files are stored privately; `storageKey` points to the blob or file. Binary content is never committed and is not stored in the JSON store.
4. **AI analysis.** A new PR adds `lib/ai.ts` with three drivers: Gemini when `GEMINI_API_KEY` is set, OpenAI when `OPENAI_API_KEY` is set, otherwise a deterministic demo provider. The output is a `LetterSummary` validated by `letterSummarySchema` from `lib/schemas.ts`. Every amount, date, sender, and reference number must have a supporting source quote. Low confidence or unclear facts go in `uncertainties`, never guessed.
5. **Summary and feedback.** The `LetterSummary` is saved as a `SummaryRecord` linked to the letter, and the letter status moves from `queued` to `processing` to `ready` (or `failed` with `error`). The summary page shows urgency, what it means, money, deadline, next steps, documents needed, warnings, rights or options, source quotes, uncertainties, and the "not legal, medical, or tax advice" disclaimer. The user can leave feedback: `yes`, `no`, or `sort_of`.
6. **Deadline and calendar.** If the summary has a deadline date (`YYYY-MM-DD`), a `Deadline` record is created or offered for confirmation. The deadlines page lists upcoming and done items, supports adding and editing deadlines, and can generate an `.ics` calendar file. Reminder flags live on `Deadline.remindersSent` (`threeDay`, `oneDay`, `due`).
7. **Family and sharing.** The family owner can invite members by email. Invites are stored as hashed tokens with an expiry; accepting an invite adds the user to `Family.memberIds` (respecting `canAddFamilyMember(family)` and the invited email match). Members can also create a `ShareLink` for a single letter and summary. The raw token is shown or emailed once; only its SHA-256 hash is stored. Links can expire and can be revoked. Shared pages never require login, but never expose other family data.
8. **Billing.** In demo mode, plan changes are applied directly and marked `BillingInfo.status = "demo"`. In Stripe mode, `STRIPE_SECRET_KEY` enables Checkout and the customer portal; the webhook updates `Family.plan` and `BillingInfo` (`active`, `past_due`, `canceled`, interval, period end, customer and subscription ids, `founding`). Plan limits are always derived from `Family.plan` through `lib/plans.ts`.
9. **Email and reminders.** In Resend mode (`RESEND_API_KEY`), email is sent through Resend and recorded in `EmailMessage` with `status: "sent"` or `"failed"`. Otherwise the outbox driver logs `status: "logged"` messages, visible at `/app/outbox` in demo mode. Email kinds: `summary`, `invite`, `reminder`, `reset`, `other`. A cron route sends three day, one day, and due day reminders and marks `remindersSent`.
10. **30 day deletion.** Every `Letter` gets `deleteAt = createdAt + 30 days`. A cleanup cron (and a manual delete action) removes the stored file, the letter, its summary, deadlines, and share links, logs a `DeletionEvent`, and never leaves orphaned blobs. Account deletion soft deletes the user, revokes sessions, and removes family data the user owns, with a deletion log entry.

## Data model and collections

All types are defined in `lib/types.ts`. Every record has a string id using `/^[A-Za-z0-9_-]+$/`. The store is a simple key value document store, so anything that needs lookup by email, token hash, or family scans `list<T>(collection)` or adds an index collection in a later PR with a deterministic id.

Collections and their record types:

| Collection | Type | Notes |
| --- | --- | --- |
| `users` | `User` | Email is stored lowercase. `passwordHash` and `salt` are separate hex strings. Never return them to clients. `deletedAt` marks a removed account. |
| `families` | `Family` | Owner, `memberIds`, `plan: PlanId`, `billing: BillingInfo`. One family per owner on signup. |
| `letters` | `Letter` | Private file metadata and extracted `sourceText`. Status is `queued`, `processing`, `ready`, or `failed`. `deleteAt` is ISO createdAt plus 30 days. |
| `summaries` | `SummaryRecord` | `data: LetterSummary`, provider and model names, optional user feedback. |
| `deadlines` | `Deadline` | `date` is `YYYY-MM-DD`, plus optional `timeText`, `done`, and `remindersSent` flags. |
| `shareLinks` | `ShareLink` | Only `tokenHash` is stored. `expiresAt` and `revokedAt` are optional. |
| `invites` | `Invite` | Only `tokenHash` is stored. Invited email is lowercase. `role` is always `member`. |
| `emails` | `EmailMessage` | Audit and outbox log for every email. No secrets in `text` or `html`. |
| `deletions` | `DeletionEvent` | Append only log of deletions and cleanup runs. |

`LetterSummary` fields are exactly those in `lib/types.ts` and `letterSummarySchema`: document type, issuer and contact, verdict, meaning, urgency, urgent review flag and reason, money block, deadline block, next steps, documents needed, warnings, rights or options, source quotes, uncertainties, confidence, and output language.

## Store interface and drivers

`lib/store.ts` exports `store` with four async methods:

```ts
get<T>(collection: string, id: string): Promise<T | null>
set<T>(collection: string, id: string, value: T): Promise<void>
delete(collection: string, id: string): Promise<void>
list<T>(collection: string): Promise<T[]>
```

All collection names and ids are validated against `/^[A-Za-z0-9_-]+$/` and invalid values throw. There is no update method; read, merge, and `set` the full record. Writes are whole document writes.

Driver selection happens per call:

- `STORAGE_DRIVER=fs` always uses the local JSON driver.
- Otherwise, if `BLOB_STORE_ID` is present (Vercel with a connected private Blob store), the Vercel Blob driver is used.
- Otherwise the local filesystem driver is used.

Local filesystem driver:

- Root is `process.env.PL_DATA_DIR || ".data"`, resolved against the process cwd.
- Files live at `<dir>/store/<collection>/<id>.json`.
- Writes go to a temporary file in the same directory and are renamed into place for atomic replacement.
- `list` reads all `.json` files in the collection directory in sorted filename order. A missing directory returns `[]`.
- `delete` is idempotent.

Vercel Blob private driver:

- Paths are `store/<collection>/<id>.json`.
- Writes use `put(pathname, body, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" })`.
- Reads use `get(pathname, { access: "private" })` and read the stream via `new Response(result.stream).text()`.
- Lists use `list({ prefix: "store/<collection>/", mode: "expanded" })` and read each matching blob.
- Deletes use `del(pathname)`.
- Auth uses the connected store automatically through `BLOB_STORE_ID` and `VERCEL_OIDC_TOKEN` on Vercel. No secrets are hardcoded. `storeId` is passed through only when `BLOB_STORE_ID` is set.

File uploads for letters are a separate concern from JSON metadata. Later PRs should store uploaded files privately under a `letters/<letterId>/...` prefix and save that path in `Letter.storageKey`. For local development, keep uploads under `uploads/` (gitignored) or inside `PL_DATA_DIR`. Never serve uploaded letters from `public/`.

## Auth and session contract

`lib/auth.ts` is the single source of truth for passwords and sessions.

- Passwords: Node `crypto.scryptSync` with a random 16 byte salt (hex) and 64 byte derived key (hex). `hashPassword(password)` returns `{ salt, hash }`. `verifyPassword(password, salt, hash)` uses `timingSafeEqual` and returns false for malformed stored values. Passwords are never logged.
- Session token: `base64url(JSON.stringify({ uid, exp })) + "." + base64url(HMAC-SHA256(payload, getAuthSecret()))`. `exp` is a millisecond timestamp 30 days after issue. Verification checks signature with timing safe comparison and rejects expired, malformed, or wrong secret tokens.
- Cookie: name `pl_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, 30 day `Max-Age`, and `Secure` when `NODE_ENV=production` or the request is HTTPS (`x-forwarded-proto: https`). Logout sets the same cookie with `Max-Age=0` and an expired date.
- Server components use `getCurrentUser()` (reads `await cookies()`), `requireUser(nextPath)` (redirects to `/login?next=<path>`), and `getCurrentFamily(user)`.
- Route handlers use `requireApiUser(request)` which returns `{ user, family }` or a 401 `NextResponse` error JSON. Check with `isApiError(result)`. Pass the request so cookies work in tests and behind proxies.
- Demo account: `POST /api/auth/demo` when `isDemoMode()` is true. It uses deterministic ids `demo-user` (email `demo@plainletter.app`) and `demo-family`, creates them with a random secret password hash if missing, and signs in. Later PRs can seed sample letters and deadlines for those ids. The demo password is random and never shown in the UI.
- `getAuthSecret()` uses `AUTH_SECRET` when set. In development it falls back to a fixed dev secret and logs a warning in production. Production deployments must set `AUTH_SECRET`.

## API conventions

- Route handlers live under `app/api/**/route.ts` and export `runtime = "nodejs"` when they use Node crypto or the filesystem store.
- Success JSON is always `{ ok: true, ... }`. Error JSON is `{ ok: false, error: "Human readable message", ...optionalField }` via `errorJson(message, status, extra)` from `lib/http.ts`.
- Validation uses Zod schemas from `lib/schemas.ts`. Return 400 with the first readable issue message and a `field` hint when useful. Invalid JSON returns 400.
- Auth failures return 401 with a generic message. Login never reveals whether an email exists. Duplicate signup returns 409.
- Use `safeInternalNext(next)` for every redirect target derived from user input. It only allows paths starting with `/` and rejects `//`, backslashes, and control characters.
- Apply `rateLimit(key, limit, windowMs)` from `lib/http.ts` on auth, upload, share, and invite endpoints. It is a simple in memory limiter keyed by `clientIp(request)` for basic abuse protection; it resets on cold starts.
- Mutating API routes rely on `SameSite=Lax` cookies. If a route needs stronger CSRF protection, require a same origin `Origin` header in that route.
- No secrets, password hashes, salts, raw share tokens, raw invite tokens, or full letter text should be returned in list endpoints or logs. Sanitize user objects with `publicUser(user)`.

Existing API routes:

| Method | Path | Behavior |
| --- | --- | --- |
| POST | `/api/auth/signup` | Validate name, email, password (min 8), optional consent. Create user and family with `defaultSignupPlan()`. Set session. Return `{ ok, user }`. |
| POST | `/api/auth/login` | Validate credentials. Set session. Return `{ ok, user }`. |
| POST | `/api/auth/logout` | Clear `pl_session`. Return `{ ok: true }`. |
| GET | `/api/auth/me` | Return `{ ok, user, family }` or 401. |
| POST | `/api/auth/demo` | Demo mode only. Find or create `demo-user` and `demo-family`. Set session. Return `{ ok, user }`. |

## Planned pages and routes for feature PRs

These are the intended contracts for later PRs. Keep the paths stable so links and docs stay valid.

Pages:

| Path | Purpose |
| --- | --- |
| `/` | Landing page from `landing/` via rewrite to `/home.html`. |
| `/resources`, `/resources/`, `/resources/:slug` | Static guides copied to `public/resources/` and served via rewrites. |
| `/privacy`, `/terms` | Static policy pages via rewrites. |
| `/login`, `/signup` | Auth forms. |
| `/app` | Dashboard with plan badge, usage, and "Send a letter" CTA. |
| `/app/new` | Upload or paste a letter, choose language and whose letter. |
| `/app/letters/[id]` | Letter summary, source quotes, feedback, share and delete controls. |
| `/app/deadlines` | Deadlines list, calendar, `.ics` download. |
| `/app/family` | Family members, invites, pending invitations. |
| `/app/billing` | Plan comparison, checkout, portal, demo upgrade. |
| `/app/settings` | Profile, language, data export, account deletion. |
| `/app/outbox` | Demo email outbox, shown when demo mode is on. |
| `/share/[token]` | Read only public view of one shared summary. |
| `/invite/[token]` | Accept a family invite. |

API routes:

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/letters` | Create a letter from multipart file or JSON text. Enforce quota, store file privately, extract, analyze, create deadline and summary. Return `{ ok, letter }` or a status accepted response if processed asynchronously. |
| GET | `/api/letters` | List the family's letters without `sourceText` or storage secrets. |
| GET | `/api/letters/[id]` | Letter, summary, and deadlines for the family. |
| DELETE | `/api/letters/[id]` | Delete letter, file, summary, deadlines, and share links. Log `DeletionEvent` kind `letter`. |
| POST | `/api/summaries/[id]/feedback` | Set `feedback` to `yes`, `no`, or `sort_of`. |
| GET, POST | `/api/deadlines` | List family deadlines, or create one for a letter. |
| PATCH, DELETE | `/api/deadlines/[id]` | Update date, title, done, or remove a deadline. |
| GET | `/api/deadlines/[id]/ics` | Download an `.ics` calendar file. |
| POST | `/api/letters/[id]/share` | Create a `ShareLink`, return the raw token and URL once. |
| GET | `/api/letters/[id]/share` | List active share links without token values. |
| POST | `/api/share-links/[id]/revoke` | Set `revokedAt`. |
| GET | `/api/share/[token]` | Public summary data for a valid, unrevoked, unexpired token. |
| GET | `/api/family` | Family, members, plan, and usage summary. |
| POST | `/api/family/invites` | Create an invite, enforce `canAddFamilyMember`, email invite via email driver. |
| GET | `/api/family/invites` | List pending invites without token hashes. |
| POST | `/api/invites/accept` | Accept an invite token for the signed in user matching the invited email. |
| DELETE | `/api/family/members/[id]` | Remove a member. Owner cannot remove self. |
| GET | `/api/billing` | Plan, billing info, and available modes. |
| POST | `/api/billing/checkout` | Stripe Checkout session, or demo plan switch in demo mode. |
| POST | `/api/billing/portal` | Stripe customer portal. |
| POST | `/api/stripe/webhook` | Verify signature with `STRIPE_WEBHOOK_SECRET`, update family plan and billing. |
| GET | `/api/outbox` | List logged emails when demo or outbox mode is active. |
| GET, POST | `/api/cron/reminders` | Send due reminder emails and mark `remindersSent`. Requires `CRON_SECRET`. |
| GET, POST | `/api/cron/cleanup` | Delete letters past `deleteAt` and log `DeletionEvent`. Requires `CRON_SECRET`. |
| DELETE | `/api/account` | Request or perform account deletion with confirmation. |

## Plans and enforcement

Plan definitions live in `lib/plans.ts`:

| Plan | Max members | Letters per month | Languages | Label |
| --- | --- | --- | --- | --- |
| `beta` | 5 | 25 | all | Beta (free while we test) |
| `free` | 1 | 2 | English, Spanish | Free |
| `family` | 5 | unlimited (`Infinity`) | all | Family |

Helpers:

- `getPlanLimits(plan)` returns the limits record.
- `countLettersThisMonth(letters, familyId, now?)` counts non deleted letters for the family in the current UTC calendar month.
- `canSendLetter(family, lettersThisMonth, lettersCreatedInMonth?)` returns `{ allowed, limit, used, remaining }`. Unlimited plans report `Infinity`.
- `canAddFamilyMember(family)` returns `{ allowed, limit, used, remaining }` from `family.memberIds.length`.

Enforce quotas server side in the API route that creates a letter or invite, not only in the UI. Free plan language restrictions should be checked in the letter creation route against `getPlanLimits(family.plan).languages`.

## Environment variables and fallbacks

See `.env.example` for the full commented list. Never commit real secrets or `.env.local`.

| Variable | Default / fallback |
| --- | --- |
| `AUTH_SECRET` | Fixed dev fallback in development and tests. Must be set in production. |
| `PL_DATA_DIR` | `.data` |
| `STORAGE_DRIVER` | Empty or `auto`: Vercel Blob when `BLOB_STORE_ID` is set, else fs. `fs` forces the filesystem. |
| `BETA_MODE` | On unless exactly `false`. Controls `defaultSignupPlan()` and beta copy. |
| `DEMO_MODE` | On unless exactly `false`. Enables `/api/auth/demo`, outbox nav, demo UI notes. |
| `NEXT_PUBLIC_DEMO_MODE` | On unless `false`. Controls the login page demo button. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | First AI provider when the key is set. Model defaults to `gemini-2.5-flash`. |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | Second AI provider when the key is set. Model defaults to `gpt-4o-mini`. |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY` | Stripe billing when secret key is set, otherwise demo billing. |
| `RESEND_API_KEY`, `EMAIL_FROM` | Resend email when key is set, otherwise outbox. `EMAIL_FROM` defaults to `PlainLetter <letters@plainletter.app>`. |
| `CRON_SECRET` | Required shared secret for cron routes. |
| `APP_URL` | Public base URL. Falls back to the request origin, then `http://localhost:3000`. |

Demo fallbacks let every feature work locally and in preview with no external keys: demo AI returns a deterministic summary with source quotes and uncertainties, demo billing switches plans directly with status `demo`, outbox email records messages in the `emails` collection, and fs storage writes JSON under `.data/`.

## Privacy and trust rules

- Delete uploaded letters and related derived records 30 days after upload (`Letter.deleteAt`). The cleanup job logs a `DeletionEvent` for every removed item and records cron runs with kind `cron`.
- Account deletion revokes the session, marks the user deleted, and removes owned family data. Log a `DeletionEvent` with kind `account`.
- Never use uploaded letters or emails to train AI models. Configure provider accounts with training off. Do not send letter content to analytics or logs.
- Show source quotes from the letter for every amount, date, sender, and reference number. Put unclear facts in `uncertainties`; never guess. Urgent cases (`urgent_review` true) must point the user to legal aid, a lawyer, or the phone number on the letter.
- Share links and invites store only SHA-256 token hashes. Raw tokens appear once in the response or email. Expired or revoked tokens return 404 or 410.
- Uploaded documents stay in private storage. Do not serve them from `public/` or public Blob URLs.
- PlainLetter explains documents. It is not legal, medical, or tax advice. Keep the disclaimer on auth pages, the app shell, summary views, and shared views.
- No em dashes or en dashes in app copy or docs. Keep the warm, plain voice from `BRAND.md`.
- Do not log passwords, session tokens, secrets, or full letter text. Never return password hashes or salts in API responses.

## Testing and verification

Run from the repo root:

```bash
npm install
cp .env.example .env.local
npm run typecheck
npm test
npm run build
npm start
```

- `npm run typecheck` runs `tsc --noEmit`.
- `npm test` runs Vitest suites in `tests/` using per test temp directories via `PL_DATA_DIR`, `STORAGE_DRIVER=fs`, and a test `AUTH_SECRET`.
- `npm run build` runs `scripts/sync-landing.mjs` first, which copies `landing/` to `public/` and renames `public/index.html` to `public/home.html`. `public/` is gitignored.
- `npm run dev` also syncs the landing files first and serves on port 3000.
- `npm start` serves the production build on port 3000.

Route tests invoke Next.js route handlers directly with `NextRequest` and verify status codes, cookies, and stored records. New API routes should add route tests in the same style.

## Deployment

- Vercel project `plainletter` serves the repository root as a Next.js app. The previous standalone landing deployment under `landing/` must not be used as the project root. `landing/vercel.json` is not copied to `public/`.
- A private Vercel Blob store is connected to the project. On Vercel, `BLOB_STORE_ID` and `VERCEL_OIDC_TOKEN` are injected automatically and the Blob driver activates when `BLOB_STORE_ID` is present and `STORAGE_DRIVER` is not `fs`. No Blob token is hardcoded.
- Set `AUTH_SECRET`, `APP_URL`, and any provider keys (`GEMINI_API_KEY` or `OPENAI_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `STRIPE_*`, `CRON_SECRET`) in Vercel environment variables. Leave them unset to stay in demo and outbox fallbacks.
- `next.config.ts` rewrites `/`, `/resources`, `/resources/`, `/resources/:slug`, `/privacy`, and `/terms` to the static files in `public/`, and sets security headers (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`).
- Later PRs can add a root `vercel.json` with cron schedules for reminders and cleanup. Cron routes must validate `CRON_SECRET` before running.
- Static files from the landing site are synced at build time, so never edit `public/` directly. Edit `landing/` or the app and rebuild.

## Implementation status

All feature PRs are merged on `main`. The contracts in this document are implemented as follows:

- PR #1 (`feat/app-foundation`): Next.js App Router shell at the repo root, static landing sync and rewrites, `lib/auth.ts` scrypt passwords and HMAC session cookies, `lib/store.ts` local filesystem and private Vercel Blob drivers, `lib/files.ts` private uploads, `lib/plans.ts` plan limits, `lib/http.ts` helpers, core types and Zod schemas, and auth routes.
- PR #2 (`feat/letter-pipeline`): `lib/extract.ts` PDF extraction and upload handling, `lib/ai.ts` Gemini, OpenAI, and deterministic demo drivers with source quote and date verification, `lib/letters.ts` letter creation, deletion, feedback, and 30 day cleanup, dashboard, upload form, and summary page with read-aloud and feedback.
- PR #3 (`feat/deadlines-family-share`): `lib/deadlines.ts` deadline CRUD helpers and `.ics` files via `lib/ics.ts`, `lib/family.ts` invites, member management, and family overview, `lib/share.ts` hashed share tokens, public share page, invite page, deadlines page, and family page.
- PR #4 (`feat/billing-email-privacy`): `lib/billing.ts` Stripe Checkout, portal, webhook handling, and demo plan switches, `lib/email.ts` Resend and outbox adapter, `lib/outbox.ts` filtered demo outbox, `lib/reset.ts` password reset tokens, `lib/cron.ts` reminders and cleanup, `lib/account.ts` export and deletion, billing page, settings page, outbox page, forgot password, and reset password pages.
- PR #5 (`feat/integration-deploy`): landing CTAs wired to `/signup?next=/app/new&source=<slug>`, warm start panel linked to `/login` and signup, accurate landing, privacy, and terms copy, optional signup `source` attribution stored on `User` (max 80 sanitized characters), root `vercel.json` with reminder and cleanup cron schedules, `scripts/e2e.mjs` end-to-end journey test exposed as `npm run test:e2e`, and updated README, NEXT_STEPS, and architecture status.

Implemented API routes match the table above. Account export is available at `GET /api/account/export`, password reset at `POST /api/auth/forgot` and `POST /api/auth/reset`, and account deletion at `DELETE /api/account`. Pages at `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/app`, `/app/new`, `/app/letters/[id]`, `/app/deadlines`, `/app/family`, `/app/billing`, `/app/settings`, `/app/outbox`, `/share/[token]`, and `/invite/[token]` are implemented.

Demo fallbacks remain the default when provider keys are absent: deterministic AI summaries for text, PDFs, and samples (uploaded photos and real translations need `GEMINI_API_KEY` or `OPENAI_API_KEY`), direct demo plan switching without `STRIPE_SECRET_KEY`, email recorded in the outbox without `RESEND_API_KEY`, and local filesystem storage without `BLOB_STORE_ID` or with `STORAGE_DRIVER=fs`. The root `vercel.json` schedules `/api/cron/reminders` at `0 14 * * *` and `/api/cron/cleanup` at `20 3 * * *`; both require `CRON_SECRET`. Legacy static-only deployment files (`netlify.toml`, `landing/vercel.json`) remain for standalone landing previews and are not used by the root Next.js project.

The remaining owner tasks before production launch are tracked in `NEXT_STEPS.md` and `README.md`: confirm the real domain and inbox, add an AI key for photos and translations, configure Stripe and Resend, verify production secrets and cron registration, switch off demo and beta modes at the right time, complete legal review, and run real user testing.
