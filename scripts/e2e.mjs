#!/usr/bin/env node
/* PlainLetter end-to-end smoke test.
 *
 * Runs the full user journey against a running server (local or deployed):
 *   BASE_URL=http://127.0.0.1:3000 CRON_SECRET=... npm run test:e2e
 *
 * No dependencies beyond Node 24 (global fetch, Web Crypto not needed).
 * Uses unique test accounts and deletes them when finished.
 */

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE_URL = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(
  /\/+$/,
  "",
);
const REQUEST_TIMEOUT_MS = Number(process.env.E2E_TIMEOUT_MS || 30_000);

function readEnvFile(filePath) {
  const result = {};
  if (!existsSync(filePath)) return result;
  try {
    const content = readFileSync(filePath, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match) continue;
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      result[match[1]] = value;
    }
  } catch {
    // Ignore unreadable env files.
  }
  return result;
}

const fileEnv = {
  ...readEnvFile(resolve(process.cwd(), ".env")),
  ...readEnvFile(resolve(process.cwd(), ".env.local")),
};

const CRON_SECRET = process.env.CRON_SECRET || fileEnv.CRON_SECRET || "";
const RUN_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const EMAIL_A = `e2e.a.${RUN_ID}@example.com`;
const EMAIL_B = `e2e.b.${RUN_ID}@example.com`;
const EMAIL_C = `e2e.c.${RUN_ID}@example.com`;
const PASSWORD_A = `E2e-A-pass-${RUN_ID}!`;
let currentPasswordA = PASSWORD_A;
const PASSWORD_B = `E2e-B-pass-${RUN_ID}!`;
const PASSWORD_C = `E2e-C-pass-${RUN_ID}!`;
const NEW_PASSWORD_A = `E2e-A-new-${RUN_ID}!`;

const counts = { pass: 0, fail: 0, skip: 0 };

function pass(label, detail) {
  counts.pass += 1;
  console.log(`PASS  ${label}${detail ? ` (${detail})` : ""}`);
}

function fail(label, detail) {
  counts.fail += 1;
  console.log(`FAIL  ${label}${detail ? ` (${detail})` : ""}`);
}

function skip(label, detail) {
  counts.skip += 1;
  console.log(`SKIP  ${label}${detail ? ` (${detail})` : ""}`);
}

function check(condition, label, detail) {
  if (condition) pass(label, detail);
  else fail(label, detail || "condition was false");
  return Boolean(condition);
}

function must(condition, label, detail) {
  if (!check(condition, label, detail)) {
    throw new Error(`Stopped after failed check: ${label}`);
  }
}

function summarize(body, max = 220) {
  if (body === undefined || body === null) return "";
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

class Client {
  constructor(label, options = {}) {
    this.label = label;
    this.baseUrl = options.baseUrl || BASE_URL;
    this.cookies = new Map(options.cookies || []);
  }

  cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  storeSetCookies(response) {
    const setCookies =
      typeof response.headers.getSetCookie === "function"
        ? response.headers.getSetCookie()
        : (() => {
            const raw = response.headers.get("set-cookie");
            return raw ? [raw] : [];
          })();
    for (const raw of setCookies) {
      const parts = raw.split(";").map((part) => part.trim());
      const pair = parts[0] || "";
      const eq = pair.indexOf("=");
      if (eq <= 0) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const attrs = parts.slice(1);
      const maxAge = attrs.find((attr) => /^max-age=/i.test(attr));
      const expires = attrs.find((attr) => /^expires=/i.test(attr));
      const maxAgeValue = maxAge ? Number(maxAge.split("=")[1]) : null;
      const expiresAt = expires
        ? Date.parse(expires.slice("expires=".length))
        : NaN;
      const cleared =
        (maxAgeValue !== null && Number.isFinite(maxAgeValue) && maxAgeValue <= 0) ||
        (Number.isFinite(expiresAt) && expiresAt <= Date.now());
      if (!value || cleared) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async fetch(path, options = {}) {
    const url = path.startsWith("http") ? path : `${this.baseUrl}${path}`;
    const headers = new Headers(options.headers || {});
    const cookie = this.cookieHeader();
    if (cookie) headers.set("cookie", cookie);
    let body = options.body;
    if (options.json !== undefined) {
      headers.set("content-type", "application/json");
      body = JSON.stringify(options.json);
    }
    const method =
      options.method || (options.json !== undefined ? "POST" : "GET");
    const response = await fetch(url, {
      method,
      headers,
      body,
      redirect: options.redirect || "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    this.storeSetCookies(response);
    return response;
  }

  async request(path, options = {}) {
    const response = await this.fetch(path, options);
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    return { response, status: response.status, headers: response.headers, text, data };
  }

  async get(path, options = {}) {
    return this.request(path, { ...options, method: "GET" });
  }

  async post(path, body, options = {}) {
    return this.request(path, { ...options, method: "POST", json: body });
  }

  async delete(path, body, options = {}) {
    return this.request(path, { ...options, method: "DELETE", json: body });
  }
}

async function step(title, fn) {
  console.log(`\n# ${title}`);
  try {
    await fn();
  } catch (error) {
    fail(`${title} aborted`, error?.message || String(error));
  }
}

function decodeSegment(url, name) {
  try {
    const pathname = new URL(url, BASE_URL).pathname;
    const parts = pathname.split("/").filter(Boolean);
    return decodeURIComponent(parts[parts.length - 1] || "");
  } catch {
    const marker = `/${name}/`;
    const index = String(url).indexOf(marker);
    return index === -1 ? "" : String(url).slice(index + marker.length).split(/[?#]/)[0];
  }
}

async function main() {
  console.log(`PlainLetter e2e against ${BASE_URL}`);
  console.log(`Run id: ${RUN_ID}`);

  const anon = new Client("anon");
  const a = new Client("user A");
  const b = new Client("user B");
  const c = new Client("user C");

  let familyIdA = "";
  let userIdA = "";
  let sampleLetterId = "";
  let summaryId = "";
  let deadlineId = "";
  let deadlineDate = "";
  let inviteToken = "";
  let userCDeleted = false;

  try {
    await step("1. Public pages and app redirect", async () => {
      const home = await anon.get("/");
      check(home.status === 200, "GET / returns 200", `status ${home.status}`);
      check(
        home.text.includes("Know what any"),
        "Landing page contains the hero headline",
      );
      check(
        home.text.includes("/signup?next=/app/new"),
        "Landing page links to /signup?next=/app/new",
      );
      check(
        !home.text.includes('id="letterForm"'),
        "Old landing intake form markup is removed",
      );

      const guide = await anon.get("/resources/irs-cp2000-notice");
      check(
        guide.status === 200 && guide.text.includes("IRS CP2000 notice explained"),
        "GET /resources/irs-cp2000-notice returns 200 guide",
        `status ${guide.status}`,
      );

      const privacy = await anon.get("/privacy.html");
      check(
        privacy.status === 200 && privacy.text.includes("Privacy"),
        "GET /privacy.html returns 200",
        `status ${privacy.status}`,
      );

      const terms = await anon.get("/terms.html");
      check(
        terms.status === 200 && terms.text.includes("Terms of use"),
        "GET /terms.html returns 200",
        `status ${terms.status}`,
      );

      const login = await anon.get("/login");
      check(
        login.status === 200 && login.text.includes("Welcome back"),
        "GET /login returns 200",
        `status ${login.status}`,
      );

      const signup = await anon.get("/signup?next=/app/new&source=e2e");
      check(
        signup.status === 200 && signup.text.includes("Create your account"),
        "GET /signup returns 200",
        `status ${signup.status}`,
      );

      const app = await anon.get("/app");
      check(
        app.status >= 300 && app.status < 400,
        "GET /app redirects when signed out",
        `status ${app.status}`,
      );
      check(
        String(app.headers.get("location") || "").includes("/login"),
        "GET /app redirect target is /login",
        app.headers.get("location") || "no location",
      );
    });

    await step("2. Signup user A and session", async () => {
      const signup = await a.post("/api/auth/signup", {
        name: "E2E User A",
        email: EMAIL_A,
        password: PASSWORD_A,
        consent: true,
        source: "e2e-test",
      });
      must(
        signup.status === 200 && signup.data?.ok === true,
        "POST /api/auth/signup creates user A",
        `status ${signup.status} ${summarize(signup.data)}`,
      );
      check(
        signup.data.user.email === EMAIL_A,
        "Signup returns user A email",
      );
      check(
        String(signup.headers.get("set-cookie") || "").includes("pl_session="),
        "Signup sets the pl_session cookie",
      );
      check(a.cookies.has("pl_session"), "Client cookie jar stored session cookie");

      const me = await a.get("/api/auth/me");
      must(
        me.status === 200 && me.data?.ok === true,
        "GET /api/auth/me returns session user",
        `status ${me.status} ${summarize(me.data)}`,
      );
      check(
        me.data.user.email === EMAIL_A,
        "Session user is user A",
      );
      check(
        me.data.user.passwordHash === undefined && me.data.user.salt === undefined,
        "Session user hides password hash and salt",
      );
      must(
        me.data.family && typeof me.data.family.id === "string",
        "Session response includes family",
      );
      userIdA = me.data.user.id;
      familyIdA = me.data.family.id;
      check(
        me.data.family.ownerId === userIdA,
        "User A owns the created family",
      );
      check(
        me.data.family.memberIds.includes(userIdA),
        "User A is a family member",
      );
    });

    await step("3. Letter pipeline, summary, page, feedback", async () => {
      const create = await a.post("/api/letters", {
        sampleId: "irs-cp2000",
        whose: "Myself",
        letterType: "Tax notice",
        language: "English",
        consent: true,
      });
      must(
        create.status === 201 && create.data?.ok === true,
        "POST /api/letters creates sample letter",
        `status ${create.status} ${summarize(create.data)}`,
      );
      must(
        create.data.letter && typeof create.data.letter.id === "string",
        "Letter create response includes letter id",
      );
      must(
        create.data.summary && create.data.summary.data,
        "Letter create response includes summary",
      );
      sampleLetterId = create.data.letter.id;
      summaryId = create.data.summary.id;
      const summary = create.data.summary.data;
      check(
        typeof summary.verdict === "string" && summary.verdict.length > 0,
        "Summary has a verdict",
      );
      check(
        Array.isArray(summary.source_quotes) && summary.source_quotes.length > 0,
        "Summary has source quotes",
        `${summary.source_quotes?.length ?? 0} quotes`,
      );
      check(
        typeof summary.deadline?.date === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(summary.deadline.date),
        "Summary has an ISO deadline date",
        summary.deadline?.date || "none",
      );
      deadlineDate = summary.deadline.date;
      check(
        !JSON.stringify(create.data).includes("sourceText") &&
          !JSON.stringify(create.data).includes("storageKey"),
        "Letter create response hides sourceText and storageKey",
      );

      const list = await a.get("/api/letters");
      must(
        list.status === 200 && list.data?.ok === true,
        "GET /api/letters lists letters",
        `status ${list.status}`,
      );
      const listed = list.data.letters.find((item) => item.id === sampleLetterId);
      check(Boolean(listed), "Letter appears in GET /api/letters");
      check(
        listed && listed.sourceText === undefined && listed.storageKey === undefined,
        "Letter list hides sourceText and storageKey",
      );

      const detail = await a.get(`/api/letters/${sampleLetterId}`);
      must(
        detail.status === 200 && detail.data?.ok === true,
        "GET /api/letters/:id returns bundle",
        `status ${detail.status}`,
      );
      check(
        detail.data.letter.id === sampleLetterId &&
          detail.data.summary.id === summaryId,
        "Letter bundle contains letter and summary",
      );
      check(
        Array.isArray(detail.data.deadlines) && detail.data.deadlines.length > 0,
        "Letter bundle contains generated deadline",
      );
      if (detail.data.deadlines?.length > 0) {
        deadlineId = detail.data.deadlines[0].id;
      }

      const page = await a.get(`/app/letters/${sampleLetterId}`);
      check(
        page.status === 200 && page.text.includes("The short answer"),
        "GET /app/letters/:id renders summary page",
        `status ${page.status}`,
      );

      const feedback = await a.post(`/api/summaries/${summaryId}/feedback`, {
        feedback: "yes",
      });
      must(
        feedback.status === 200 && feedback.data?.ok === true,
        "POST /api/summaries/:id/feedback saves feedback",
        `status ${feedback.status} ${summarize(feedback.data)}`,
      );
      check(feedback.data.feedback === "yes", "Feedback response says yes");
    });

    await step("4. Deadlines and calendar file", async () => {
      must(Boolean(deadlineId), "Deadline id was generated by letter pipeline");
      const deadlines = await a.get("/api/deadlines");
      must(
        deadlines.status === 200 && deadlines.data?.ok === true,
        "GET /api/deadlines returns deadlines",
        `status ${deadlines.status}`,
      );
      const found = deadlines.data.deadlines.find(
        (item) => item.id === deadlineId || item.letterId === sampleLetterId,
      );
      check(Boolean(found), "Generated deadline appears in GET /api/deadlines");
      if (found) {
        deadlineId = found.id;
        check(
          found.date === deadlineDate,
          "Deadline date matches summary deadline",
          found.date,
        );
      }

      const ics = await a.get(`/api/deadlines/${deadlineId}/ics`);
      check(
        ics.status === 200 &&
          ics.text.includes("BEGIN:VCALENDAR") &&
          ics.text.includes("END:VCALENDAR"),
        "GET /api/deadlines/:id/ics returns calendar data",
        `status ${ics.status}`,
      );
      check(
        String(ics.headers.get("content-type") || "").includes("text/calendar"),
        "ICS response has text/calendar content type",
        ics.headers.get("content-type") || "",
      );
      check(
        String(ics.headers.get("content-disposition") || "").includes("attachment"),
        "ICS response is an attachment",
        ics.headers.get("content-disposition") || "",
      );
    });

    let shareToken = "";
    let shareLinkId = "";

    await step("5. Share link create, public view, revoke", async () => {
      const share = await a.post(`/api/letters/${sampleLetterId}/share`, {});
      must(
        share.status === 201 && share.data?.ok === true && share.data.url,
        "POST /api/letters/:id/share creates share link",
        `status ${share.status} ${summarize(share.data)}`,
      );
      shareToken = decodeSegment(share.data.url, "share");
      shareLinkId = share.data.shareLink.id;
      check(shareToken.length > 20, "Share URL contains a raw token");
      check(share.data.shareLink.id, "Share response includes link id");

      const publicJson = await anon.get(`/api/share/${shareToken}`);
      must(
        publicJson.status === 200 && publicJson.data?.ok === true,
        "GET /api/share/:token works without a session",
        `status ${publicJson.status}`,
      );
      const publicShare = publicJson.data.share;
      check(
        typeof publicShare.verdict === "string" &&
          Array.isArray(publicShare.sourceQuotes) &&
          publicShare.sourceQuotes.length > 0,
        "Public share payload contains verdict and quotes",
      );
      check(
        !("email" in publicShare) &&
          !("sourceText" in publicShare) &&
          !("passwordHash" in publicShare) &&
          !publicJson.text.includes(EMAIL_A) &&
          !publicJson.text.includes("passwordHash") &&
          !publicJson.text.includes("sourceText"),
        "Public share payload hides email, sourceText, and passwordHash",
      );

      const publicPage = await anon.get(`/share/${shareToken}`);
      check(
        publicPage.status === 200 && publicPage.text.includes("Shared summary"),
        "GET /share/:token renders public summary page",
        `status ${publicPage.status}`,
      );

      const revoke = await a.post(`/api/share-links/${shareLinkId}/revoke`, {});
      must(
        revoke.status === 200 && revoke.data?.ok === true,
        "POST /api/share-links/:id/revoke revokes link",
        `status ${revoke.status}`,
      );
      const afterRevoke = await anon.get(`/api/share/${shareToken}`);
      check(
        afterRevoke.status === 404 || afterRevoke.status === 410,
        "Revoked share link no longer resolves",
        `status ${afterRevoke.status}`,
      );
    });

    await step("6. Family invite, accept, and cross-family isolation", async () => {
      const signupB = await b.post("/api/auth/signup", {
        name: "E2E User B",
        email: EMAIL_B,
        password: PASSWORD_B,
        consent: true,
      });
      must(
        signupB.status === 200 && signupB.data?.ok === true,
        "Signup user B succeeds",
        `status ${signupB.status} ${summarize(signupB.data)}`,
      );
      check(b.cookies.has("pl_session"), "User B has a session cookie");

      const invite = await a.post("/api/family/invites", { email: EMAIL_B });
      must(
        invite.status === 201 && invite.data?.ok === true && invite.data.url,
        "POST /api/family/invites creates invite",
        `status ${invite.status} ${summarize(invite.data)}`,
      );
      inviteToken = decodeSegment(invite.data.url, "invite");
      check(inviteToken.length > 20, "Invite URL contains a raw token");

      const preview = await anon.get(`/invite/${inviteToken}`);
      check(
        preview.status === 200 && preview.text.includes("Family invite"),
        "GET /invite/:token renders invite preview",
        `status ${preview.status}`,
      );

      const accept = await b.post("/api/invites/accept", { token: inviteToken });
      must(
        accept.status === 200 && accept.data?.ok === true,
        "POST /api/invites/accept joins user B to family",
        `status ${accept.status} ${summarize(accept.data)}`,
      );
      check(
        accept.data.familyId === familyIdA,
        "Accepted invite points to user A family",
      );

      const family = await b.get("/api/family");
      must(
        family.status === 200 && family.data?.ok === true,
        "GET /api/family works for user B",
        `status ${family.status}`,
      );
      check(
        family.data.family.id === familyIdA,
        "User B family is user A family",
      );
      const memberEmails = (family.data.family.members || []).map((member) =>
        String(member.email || "").toLowerCase(),
      );
      check(
        memberEmails.includes(EMAIL_A) && memberEmails.includes(EMAIL_B),
        "Family member list includes user A and user B",
        memberEmails.join(", "),
      );

      const familyLetterForB = await b.get(`/api/letters/${sampleLetterId}`);
      check(
        familyLetterForB.status === 200,
        "User B can read the family letter after joining",
        `status ${familyLetterForB.status}`,
      );

      const invitePage = await b.get(`/invite/${inviteToken}`);
      check(
        invitePage.status === 200 && invitePage.text.includes("already"),
        "GET /invite/:token shows accepted state to signed-in user B",
        `status ${invitePage.status}`,
      );

      const signupC = await c.post("/api/auth/signup", {
        name: "E2E User C",
        email: EMAIL_C,
        password: PASSWORD_C,
        consent: true,
      });
      must(
        signupC.status === 200 && signupC.data?.ok === true,
        "Signup user C succeeds",
        `status ${signupC.status} ${summarize(signupC.data)}`,
      );
      check(
        signupC.data.user.familyId !== familyIdA,
        "User C is in a different family",
      );
      const crossFamily = await c.get(`/api/letters/${sampleLetterId}`);
      check(
        crossFamily.status === 404,
        "User C gets 404 for another family's letter",
        `status ${crossFamily.status}`,
      );
    });

    await step("7. Billing demo and free quota", async () => {
      const billing = await a.get("/api/billing");
      must(
        billing.status === 200 && billing.data?.ok === true,
        "GET /api/billing returns billing info",
        `status ${billing.status}`,
      );
      check(
        typeof billing.data.billingMode === "string" &&
          typeof billing.data.plan === "string",
        "Billing response includes billingMode and plan",
        `${billing.data.billingMode} / ${billing.data.plan}`,
      );

      if (billing.data.billingMode !== "demo") {
        skip("Demo billing plan switches", "billing mode is not demo");
        skip("Free plan quota enforcement", "billing mode is not demo");
        return;
      }

      const toFamily = await a.post("/api/billing/checkout", {
        plan: "family",
        interval: "month",
      });
      must(
        toFamily.status === 200 && toFamily.data?.ok === true,
        "POST /api/billing/checkout switches to Family (demo)",
        `status ${toFamily.status} ${summarize(toFamily.data)}`,
      );
      check(toFamily.data.plan === "family", "Demo checkout returns family plan");

      const familyBilling = await a.get("/api/billing");
      check(
        familyBilling.status === 200 && familyBilling.data.plan === "family",
        "GET /api/billing reflects Family plan",
      );

      const toFree = await a.post("/api/billing/checkout", { plan: "free" });
      must(
        toFree.status === 200 && toFree.data?.ok === true,
        "POST /api/billing/checkout switches to Free (demo)",
        `status ${toFree.status} ${summarize(toFree.data)}`,
      );
      check(toFree.data.plan === "free", "Demo checkout returns free plan");
      const freeBilling = await a.get("/api/billing");
      check(
        freeBilling.status === 200 && freeBilling.data.plan === "free",
        "GET /api/billing reflects Free plan",
      );

      const cToFree = await c.post("/api/billing/checkout", { plan: "free" });
      must(
        cToFree.status === 200 && cToFree.data?.ok === true,
        "User C switches to Free plan for quota test",
        `status ${cToFree.status} ${summarize(cToFree.data)}`,
      );

      for (let index = 1; index <= 2; index += 1) {
        const created = await c.post("/api/letters", {
          sampleId: "irs-cp2000",
          whose: "Myself",
          letterType: "Tax notice",
          language: "English",
          consent: true,
        });
        check(
          created.status === 201 && created.data?.ok === true,
          `Free plan letter ${index} of 2 succeeds`,
          `status ${created.status} ${summarize(created.data)}`,
        );
      }

      const third = await c.post("/api/letters", {
        sampleId: "irs-cp2000",
        whose: "Myself",
        letterType: "Tax notice",
        language: "English",
        consent: true,
      });
      check(
        third.status === 403 &&
          third.data?.ok === false &&
          third.data?.code === "quota",
        "Free plan third letter returns 403 quota",
        `status ${third.status} ${summarize(third.data)}`,
      );
    });

    const outboxAvailable = { value: false };

    await step("8. Email outbox", async () => {
      const outbox = await a.get("/api/outbox");
      if (outbox.status === 403) {
        skip("Email outbox contents", "outbox is not available in this mode");
        return;
      }
      must(
        outbox.status === 200 && outbox.data?.ok === true,
        "GET /api/outbox returns logged emails",
        `status ${outbox.status} ${summarize(outbox.data)}`,
      );
      check(
        Array.isArray(outbox.data.emails),
        "Outbox response contains an emails array",
      );
      outboxAvailable.value = true;
      const emails = outbox.data.emails || [];
      const summaryEmail = emails.find(
        (email) =>
          email.kind === "summary" &&
          String(email.to).toLowerCase() === EMAIL_A.toLowerCase(),
      );
      check(
        Boolean(summaryEmail),
        "Outbox includes summary email for user A",
        summaryEmail?.subject || "not found",
      );
      const inviteEmail = emails.find(
        (email) =>
          email.kind === "invite" &&
          String(email.to).toLowerCase() === EMAIL_B.toLowerCase(),
      );
      check(
        Boolean(inviteEmail),
        "Outbox includes invite email for user B",
        inviteEmail?.subject || "not found",
      );
    });

    await step("9. Forgot password and reset", async () => {
      const forgot = await anon.post("/api/auth/forgot", { email: EMAIL_A });
      must(
        forgot.status === 200 && forgot.data?.ok === true,
        "POST /api/auth/forgot returns ok",
        `status ${forgot.status} ${summarize(forgot.data)}`,
      );

      if (!outboxAvailable.value) {
        skip(
          "Password reset token flow",
          "outbox unavailable so reset token cannot be read",
        );
        return;
      }

      const outbox = await a.get("/api/outbox");
      must(
        outbox.status === 200 && outbox.data?.ok === true,
        "GET /api/outbox returns reset email",
        `status ${outbox.status}`,
      );
      const resetEmail = (outbox.data.emails || []).find(
        (email) => email.kind === "reset",
      );
      must(Boolean(resetEmail), "Outbox contains reset email");
      const tokenMatch = String(resetEmail.text || "").match(
        /\/reset-password\?token=([A-Za-z0-9_-]+)/,
      );
      must(Boolean(tokenMatch), "Reset email contains reset token link");
      const resetToken = tokenMatch[1];

      const reset = await anon.post("/api/auth/reset", {
        token: resetToken,
        password: NEW_PASSWORD_A,
      });
      must(
        reset.status === 200 && reset.data?.ok === true,
        "POST /api/auth/reset accepts token and new password",
        `status ${reset.status} ${summarize(reset.data)}`,
      );
      currentPasswordA = NEW_PASSWORD_A;

      const oldLogin = await anon.post("/api/auth/login", {
        email: EMAIL_A,
        password: PASSWORD_A,
      });
      check(
        oldLogin.status === 401,
        "Login with old password is rejected",
        `status ${oldLogin.status}`,
      );

      const newLoginClient = new Client("user A login");
      const newLogin = await newLoginClient.post("/api/auth/login", {
        email: EMAIL_A,
        password: NEW_PASSWORD_A,
      });
      must(
        newLogin.status === 200 && newLogin.data?.ok === true,
        "Login with new password succeeds",
        `status ${newLogin.status} ${summarize(newLogin.data)}`,
      );
      const me = await newLoginClient.get("/api/auth/me");
      check(
        me.status === 200 && me.data?.user?.email === EMAIL_A,
        "New login session works on /api/auth/me",
        `status ${me.status}`,
      );
    });

    await step("10. Cron routes", async () => {
      const remindersNoAuth = await anon.get("/api/cron/reminders");
      check(
        remindersNoAuth.status === 401 || remindersNoAuth.status === 503,
        "GET /api/cron/reminders without secret is rejected",
        `status ${remindersNoAuth.status}`,
      );
      const cleanupNoAuth = await anon.get("/api/cron/cleanup");
      check(
        cleanupNoAuth.status === 401 || cleanupNoAuth.status === 503,
        "GET /api/cron/cleanup without secret is rejected",
        `status ${cleanupNoAuth.status}`,
      );

      if (!CRON_SECRET) {
        skip(
          "Authorized cron requests",
          "CRON_SECRET is not set in the environment or .env.local",
        );
        return;
      }

      const authHeaders = { authorization: `Bearer ${CRON_SECRET}` };
      const reminders = await anon.get("/api/cron/reminders", {
        headers: authHeaders,
      });
      must(
        reminders.status === 200 &&
          reminders.data?.ok === true &&
          typeof reminders.data.checked === "number",
        "GET /api/cron/reminders with secret returns JSON",
        `status ${reminders.status} ${summarize(reminders.data)}`,
      );
      const cleanup = await anon.get("/api/cron/cleanup", {
        headers: authHeaders,
      });
      must(
        cleanup.status === 200 &&
          cleanup.data?.ok === true &&
          typeof cleanup.data.deleted === "number",
        "GET /api/cron/cleanup with secret returns JSON",
        `status ${cleanup.status} ${summarize(cleanup.data)}`,
      );
    });

    await step("11. Account export and deletion", async () => {
      const exported = await a.get("/api/account/export");
      must(
        exported.status === 200,
        "GET /api/account/export returns 200",
        `status ${exported.status}`,
      );
      check(
        String(exported.headers.get("content-disposition") || "").includes(
          "attachment",
        ) &&
          String(exported.headers.get("content-disposition") || "").includes(
            ".json",
          ),
        "Export is a JSON attachment",
        exported.headers.get("content-disposition") || "",
      );
      const data = exported.data;
      must(Boolean(data), "Export body is valid JSON");
      check(data.account?.email === EMAIL_A, "Export includes user account");
      check(data.family?.id === familyIdA, "Export includes family");
      const exportedLetter = (data.letters || []).find(
        (letter) => letter.id === sampleLetterId,
      );
      check(Boolean(exportedLetter), "Export includes letter");
      check(
        Boolean(exportedLetter?.summary?.data?.verdict),
        "Export includes letter summary",
      );
      check(
        (data.deadlines || []).some(
          (deadline) => deadline.id === deadlineId,
        ),
        "Export includes deadlines",
      );
      const forbidden = [
        "passwordHash",
        "salt",
        "storageKey",
        "tokenHash",
        EMAIL_C,
      ];
      check(
        forbidden.every((term) => !exported.text.includes(term)),
        "Export hides secrets, storage keys, token hashes, and other families",
        forbidden.filter((term) => exported.text.includes(term)).join(", "),
      );

      const wrongPassword = await c.delete("/api/account", {
        password: "definitely-wrong-password",
        confirm: "DELETE",
      });
      check(
        wrongPassword.status === 400 && wrongPassword.data?.ok === false,
        "DELETE /api/account rejects wrong password",
        `status ${wrongPassword.status} ${summarize(wrongPassword.data)}`,
      );

      const oldCookie = c.cookieHeader();
      check(oldCookie.includes("pl_session="), "User C has a session cookie before deletion");
      const deleteC = await c.delete("/api/account", {
        password: PASSWORD_C,
        confirm: "DELETE",
      });
      must(
        deleteC.status === 200 && deleteC.data?.ok === true,
        "DELETE /api/account deletes user C with password and confirmation",
        `status ${deleteC.status} ${summarize(deleteC.data)}`,
      );
      userCDeleted = true;

      const afterDelete = await anon.get("/api/auth/me", {
        headers: { cookie: oldCookie },
      });
      check(
        afterDelete.status === 401,
        "Deleted account's old session cookie returns 401",
        `status ${afterDelete.status}`,
      );
    });
  } finally {
    console.log("\n# Cleanup");
    const cleanupTargets = [
      { label: "user B", client: b, getPassword: () => PASSWORD_B, alreadyDeleted: false },
      {
        label: "user A",
        client: a,
        getPassword: () => currentPasswordA,
        alreadyDeleted: false,
      },
      { label: "user C", client: c, getPassword: () => PASSWORD_C, alreadyDeleted: userCDeleted },
    ];
    for (const target of cleanupTargets) {
      if (target.alreadyDeleted) continue;
      try {
        const me = await target.client.get("/api/auth/me");
        if (me.status !== 200) continue;
        const deleted = await target.client.delete("/api/account", {
          password: target.getPassword(),
          confirm: "DELETE",
        });
        if (deleted.status === 200 && deleted.data?.ok === true) {
          pass(`Cleanup deleted test account for ${target.label}`);
        } else {
          console.log(
            `CLEANUP could not delete ${target.label}: status ${deleted.status} ${summarize(deleted.data)}`,
          );
        }
      } catch (error) {
        console.log(
          `CLEANUP error for ${target.label}: ${error?.message || String(error)}`,
        );
      }
    }
  }

  console.log(
    `\nSummary: ${counts.pass} passed, ${counts.fail} failed, ${counts.skip} skipped`,
  );
  process.exitCode = counts.fail > 0 ? 1 : 0;
}

main().catch((error) => {
  console.error("Unexpected e2e error:", error);
  process.exitCode = 1;
});
