import { resolve } from "node:path";

export function isBetaMode(): boolean {
  return process.env.BETA_MODE !== "false";
}

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE !== "false";
}

export function billingMode(): "stripe" | "demo" {
  return process.env.STRIPE_SECRET_KEY ? "stripe" : "demo";
}

export function aiProvider(): "gemini" | "openai" | "demo" {
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "demo";
}

export function emailProvider(): "resend" | "outbox" {
  return process.env.RESEND_API_KEY ? "resend" : "outbox";
}

const DEV_AUTH_SECRET = "plainletter-dev-secret-change-me";

let warnedAboutSecret = false;

export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret && secret.length > 0) return secret;
  if (!warnedAboutSecret) {
    warnedAboutSecret = true;
    console.warn(
      process.env.NODE_ENV === "production"
        ? "AUTH_SECRET is not set. Using the development fallback secret. Set AUTH_SECRET in production."
        : "AUTH_SECRET is not set. Using the development fallback secret.",
    );
  }
  return DEV_AUTH_SECRET;
}

export function getAppUrl(requestOrigin?: string | null): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (requestOrigin) return requestOrigin.replace(/\/+$/, "");
  return "http://localhost:3000";
}

export function defaultSignupPlan(): "beta" | "free" {
  return isBetaMode() ? "beta" : "free";
}

export function getDataDir(): string {
  const configured = process.env.PL_DATA_DIR?.trim() || ".data";
  return resolve(process.cwd(), configured);
}

export function storageDriverName(): "blob" | "fs" {
  if (process.env.STORAGE_DRIVER === "fs") return "fs";
  if (process.env.BLOB_STORE_ID) return "blob";
  return "fs";
}

export function getBlobStoreId(): string | undefined {
  return process.env.BLOB_STORE_ID || undefined;
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-2.5-flash";
}

export function getOpenAIModel(): string {
  return process.env.OPENAI_MODEL || "gpt-4o-mini";
}

export function getEmailFrom(): string {
  return process.env.EMAIL_FROM || "PlainLetter <letters@plainletter.app>";
}
