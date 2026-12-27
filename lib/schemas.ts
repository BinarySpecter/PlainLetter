import { z } from "zod";
import { isValidIsoDate } from "./ics";

export const emailSchema = z
  .string()
  .trim()
  .email("Enter a valid email address.")
  .max(254, "Email is too long.")
  .transform((value) => value.toLowerCase());

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter your name.")
    .max(100, "Name must be 100 characters or fewer."),
  email: emailSchema,
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(200, "Password is too long."),
  consent: z.boolean().optional(),
  source: z
    .string()
    .optional()
    .transform((value) => {
      if (!value) return undefined;
      const cleaned = value
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, 80);
      return cleaned || undefined;
    }),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(200),
});

export const planIdSchema = z.enum(["beta", "free", "family"]);

export const billingInfoSchema = z.object({
  status: z.enum(["none", "active", "past_due", "canceled", "demo"]),
  interval: z.enum(["month", "year"]).nullable(),
  currentPeriodEnd: z.string().nullable().optional(),
  stripeCustomerId: z.string().nullable().optional(),
  stripeSubscriptionId: z.string().nullable().optional(),
  founding: z.boolean().optional(),
  updatedAt: z.string().optional(),
});

export const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  passwordHash: z.string(),
  salt: z.string(),
  createdAt: z.string(),
  familyId: z.string(),
  role: z.enum(["owner", "member"]),
  source: z.string().optional(),
  deletedAt: z.string().nullable().optional(),
});

export const familySchema = z.object({
  id: z.string(),
  name: z.string(),
  ownerId: z.string(),
  memberIds: z.array(z.string()),
  plan: planIdSchema,
  billing: billingInfoSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const sourceQuoteSchema = z.object({
  field: z.string(),
  quote: z.string(),
  page: z.number().nullable(),
});

export const letterSummarySchema = z.object({
  document_type: z.string(),
  issuer: z.string().nullable(),
  issuer_contact: z.object({
    name: z.string().nullable(),
    phone: z.string().nullable(),
    reference_numbers: z.array(z.string()),
  }),
  verdict: z.string(),
  what_it_means: z.string(),
  urgency: z.enum(["low", "medium", "high", "urgent"]),
  urgent_review: z.boolean(),
  urgent_reason: z.string().nullable(),
  money: z.object({
    amount_due: z.number().nullable(),
    currency: z.string().nullable(),
    amount_paid: z.number().nullable(),
    amount_disputed: z.number().nullable(),
    notes: z.string().nullable(),
  }),
  deadline: z.object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    date_text: z.string().nullable(),
    consequence_if_missed: z.string().nullable(),
  }),
  next_steps: z.array(z.string()),
  documents_needed: z.array(z.string()),
  warnings: z.array(z.string()),
  rights_or_options: z.array(z.string()),
  source_quotes: z.array(sourceQuoteSchema),
  uncertainties: z.array(z.string()),
  confidence: z.number(),
  language: z.string(),
});

export const deadlineDateSchema = z
  .string()
  .trim()
  .refine((value) => isValidIsoDate(value), {
    message: "Enter a valid date in YYYY-MM-DD format.",
  });

export const deadlineCreateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a deadline title.")
    .max(140, "Title must be 140 characters or fewer."),
  date: deadlineDateSchema,
  timeText: z
    .string()
    .trim()
    .max(80, "Time text must be 80 characters or fewer.")
    .optional()
    .nullable(),
  letterId: z
    .string()
    .trim()
    .max(100, "Letter reference is too long.")
    .optional()
    .nullable(),
});

export const deadlineUpdateSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a deadline title.")
    .max(140, "Title must be 140 characters or fewer.")
    .optional(),
  date: deadlineDateSchema.optional(),
  timeText: z
    .string()
    .trim()
    .max(80, "Time text must be 80 characters or fewer.")
    .nullable()
    .optional(),
  done: z.boolean().optional(),
});

export const inviteCreateSchema = z.object({
  email: emailSchema,
});

export const inviteAcceptSchema = z.object({
  token: z
    .string()
    .trim()
    .min(1, "Enter a valid invite link.")
    .max(256, "Enter a valid invite link."),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type DeadlineCreateInput = z.infer<typeof deadlineCreateSchema>;
export type DeadlineUpdateInput = z.infer<typeof deadlineUpdateSchema>;
