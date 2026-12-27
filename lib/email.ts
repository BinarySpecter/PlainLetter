import { randomUUID } from "node:crypto";
import { getEmailFrom } from "./config";
import { store } from "./store";
import type { EmailMessage } from "./types";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string | null;
  kind: EmailMessage["kind"];
  appUrl?: string;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  const first = local ? local.slice(0, 1) : "";
  return `${first}***@${domain}`;
}

export async function sendEmail(input: SendEmailInput): Promise<EmailMessage> {
  const apiKey = process.env.RESEND_API_KEY;
  const now = new Date().toISOString();
  const id = `em_${randomUUID()}`;

  const record: EmailMessage = {
    id,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html ?? null,
    kind: input.kind,
    status: "logged",
    provider: "outbox",
    createdAt: now,
    sentAt: null,
    error: null,
  };

  if (!apiKey) {
    await store.set("emails", id, record);
    console.log(
      `[email outbox] kind=${input.kind} to=${maskEmail(input.to)} subject="${input.subject}"`,
    );
    return record;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: getEmailFrom(),
        to: input.to,
        subject: input.subject,
        text: input.text,
        ...(input.html ? { html: input.html } : {}),
      }),
    });
    if (!response.ok) {
      record.status = "failed";
      record.provider = "resend";
      record.error = `Resend request failed with status ${response.status}.`;
    } else {
      record.status = "sent";
      record.provider = "resend";
      record.sentAt = new Date().toISOString();
    }
  } catch {
    record.status = "failed";
    record.provider = "resend";
    record.error = "Resend request could not be completed.";
  }

  await store.set("emails", id, record);
  return record;
}
