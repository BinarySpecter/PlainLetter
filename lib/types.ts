export type PlanId = "beta" | "free" | "family";

export interface BillingInfo {
  status: "none" | "active" | "past_due" | "canceled" | "demo";
  interval: "month" | "year" | null;
  currentPeriodEnd?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  founding?: boolean;
  updatedAt?: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  salt: string;
  createdAt: string;
  familyId: string;
  role: "owner" | "member";
  source?: string;
  deletedAt?: string | null;
}

export interface Family {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  plan: PlanId;
  billing: BillingInfo;
  createdAt: string;
  updatedAt: string;
}

export interface Letter {
  id: string;
  ownerId: string;
  familyId: string;
  fileName: string;
  mimeType: string;
  size: number;
  storageKey: string;
  sourceText: string;
  sourceKind: "pdf" | "image" | "text" | "sample";
  letterType: string;
  whose: string;
  language: string;
  status: "queued" | "processing" | "ready" | "failed";
  error?: string | null;
  summaryId?: string | null;
  createdAt: string;
  updatedAt: string;
  deleteAt: string;
  deletedAt?: string | null;
}

export interface SourceQuote {
  field: string;
  quote: string;
  page: number | null;
}

export interface LetterSummary {
  document_type: string;
  issuer: string | null;
  issuer_contact: {
    name: string | null;
    phone: string | null;
    reference_numbers: string[];
  };
  verdict: string;
  what_it_means: string;
  urgency: "low" | "medium" | "high" | "urgent";
  urgent_review: boolean;
  urgent_reason: string | null;
  money: {
    amount_due: number | null;
    currency: string | null;
    amount_paid: number | null;
    amount_disputed: number | null;
    notes: string | null;
  };
  deadline: {
    date: string | null;
    date_text: string | null;
    consequence_if_missed: string | null;
  };
  next_steps: string[];
  documents_needed: string[];
  warnings: string[];
  rights_or_options: string[];
  source_quotes: SourceQuote[];
  uncertainties: string[];
  confidence: number;
  language: string;
}

export interface SummaryRecord {
  id: string;
  letterId: string;
  ownerId: string;
  familyId: string;
  data: LetterSummary;
  provider: string;
  model: string;
  feedback?: "yes" | "no" | "sort_of" | null;
  createdAt: string;
}

export interface Deadline {
  id: string;
  letterId: string;
  ownerId: string;
  familyId: string;
  title: string;
  date: string;
  timeText?: string | null;
  done: boolean;
  createdAt: string;
  updatedAt: string;
  remindersSent: {
    threeDay?: boolean;
    oneDay?: boolean;
    due?: boolean;
  };
}

export interface ShareLink {
  id: string;
  tokenHash: string;
  letterId: string;
  summaryId: string;
  createdBy: string;
  familyId: string;
  createdAt: string;
  expiresAt?: string | null;
  revokedAt?: string | null;
}

export interface Invite {
  id: string;
  tokenHash: string;
  familyId: string;
  email: string;
  invitedBy: string;
  role: "member";
  createdAt: string;
  expiresAt: string;
  acceptedAt?: string | null;
}

export interface EmailMessage {
  id: string;
  to: string;
  subject: string;
  text: string;
  html?: string | null;
  kind: "summary" | "invite" | "reminder" | "reset" | "other";
  status: "logged" | "sent" | "failed";
  provider: string;
  createdAt: string;
  sentAt?: string | null;
  error?: string | null;
}

export interface ResetRecord {
  id: string;
  tokenHash: string;
  userId: string;
  email: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string | null;
}

export interface DeletionEvent {
  id: string;
  at: string;
  kind: "letter" | "account" | "share" | "cron";
  targetId: string;
  actor: string;
  reason: string;
}

export type CollectionName =
  | "users"
  | "families"
  | "letters"
  | "summaries"
  | "deadlines"
  | "shareLinks"
  | "invites"
  | "emails"
  | "deletions"
  | "resets";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  familyId: string;
  role: "owner" | "member";
  createdAt: string;
}
