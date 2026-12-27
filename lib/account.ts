import { verifyPassword } from "./auth";
import { deleteLetterBundle } from "./letters";
import { store } from "./store";
import type {
  Deadline,
  DeletionEvent,
  EmailMessage,
  Family,
  Invite,
  Letter,
  ResetRecord,
  ShareLink,
  SummaryRecord,
  User,
} from "./types";

export class AccountError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, options: { status?: number; code?: string } = {}) {
    super(message);
    this.name = "AccountError";
    this.status = options.status ?? 400;
    this.code = options.code ?? "account";
  }
}

const DISCLAIMER =
  "PlainLetter explains documents. It is not legal, medical, or tax advice.";

export async function exportAccountData(user: User, family: Family) {
  const [allLetters, allSummaries, allDeadlines, allShareLinks, allInvites, allEmails] =
    await Promise.all([
      store.list<Letter>("letters"),
      store.list<SummaryRecord>("summaries"),
      store.list<Deadline>("deadlines"),
      store.list<ShareLink>("shareLinks"),
      store.list<Invite>("invites"),
      store.list<EmailMessage>("emails"),
    ]);

  const familyLetters = allLetters
    .filter((letter) => letter.familyId === family.id && !letter.deletedAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const familySummaries = allSummaries.filter(
    (summary) => summary.familyId === family.id,
  );
  const familyDeadlines = allDeadlines
    .filter((deadline) => deadline.familyId === family.id)
    .sort((a, b) => a.date.localeCompare(b.date));
  const familyShareLinks = allShareLinks.filter(
    (link) => link.familyId === family.id,
  );
  const familyInvites = allInvites.filter(
    (invite) => invite.familyId === family.id,
  );
  const userEmail = user.email.toLowerCase();
  const userEmails = allEmails.filter(
    (email) => String(email.to || "").toLowerCase() === userEmail,
  );

  const letters = familyLetters.map((letter) => {
    const summary =
      familySummaries.find(
        (candidate) =>
          candidate.letterId === letter.id &&
          candidate.familyId === family.id,
      ) ?? null;
    return {
      id: letter.id,
      fileName: letter.fileName,
      mimeType: letter.mimeType,
      size: letter.size,
      sourceText: letter.sourceText,
      sourceKind: letter.sourceKind,
      letterType: letter.letterType,
      whose: letter.whose,
      language: letter.language,
      status: letter.status,
      error: letter.error ?? null,
      summaryId: letter.summaryId ?? null,
      createdAt: letter.createdAt,
      updatedAt: letter.updatedAt,
      deleteAt: letter.deleteAt,
      summary: summary
        ? {
            id: summary.id,
            data: summary.data,
            provider: summary.provider,
            model: summary.model,
            feedback: summary.feedback ?? null,
            createdAt: summary.createdAt,
          }
        : null,
      deadlines: familyDeadlines.filter(
        (deadline) => deadline.letterId === letter.id,
      ),
    };
  });

  return {
    exportedAt: new Date().toISOString(),
    disclaimer: DISCLAIMER,
    account: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    },
    family: {
      id: family.id,
      name: family.name,
      plan: family.plan,
      billing: {
        status: family.billing.status,
        interval: family.billing.interval ?? null,
        currentPeriodEnd: family.billing.currentPeriodEnd ?? null,
        founding: Boolean(family.billing.founding),
        updatedAt: family.billing.updatedAt ?? null,
      },
      createdAt: family.createdAt,
      updatedAt: family.updatedAt,
    },
    letters,
    deadlines: familyDeadlines,
    shareLinks: familyShareLinks.map((link) => ({
      id: link.id,
      letterId: link.letterId,
      summaryId: link.summaryId,
      createdBy: link.createdBy,
      createdAt: link.createdAt,
      expiresAt: link.expiresAt ?? null,
      revokedAt: link.revokedAt ?? null,
    })),
    invites: familyInvites.map((invite) => ({
      id: invite.id,
      email: invite.email,
      role: invite.role,
      createdAt: invite.createdAt,
      expiresAt: invite.expiresAt,
      acceptedAt: invite.acceptedAt ?? null,
    })),
    emails: userEmails.map((email) => ({
      id: email.id,
      to: email.to,
      subject: email.subject,
      text: email.text,
      kind: email.kind,
      status: email.status,
      provider: email.provider,
      createdAt: email.createdAt,
      sentAt: email.sentAt ?? null,
      error: email.error ?? null,
    })),
  };
}

export async function deleteAccount(input: {
  user: User;
  family: Family;
  password: string;
  confirm: string;
  now?: Date;
}): Promise<{ ok: true }> {
  const { user, family, password, confirm } = input;
  const now = input.now ?? new Date();
  const nowIso = now.toISOString();

  if (
    typeof password !== "string" ||
    !verifyPassword(password, user.salt, user.passwordHash)
  ) {
    throw new AccountError("Password is incorrect.", {
      status: 400,
      code: "password",
    });
  }
  if (
    typeof confirm !== "string" ||
    confirm.trim().toLowerCase() !== "delete"
  ) {
    throw new AccountError("Type DELETE to confirm account deletion.", {
      status: 400,
      code: "confirm",
    });
  }

  const letters = await store.list<Letter>("letters");
  const deadlines = await store.list<Deadline>("deadlines");
  const summaries = await store.list<SummaryRecord>("summaries");
  const shareLinks = await store.list<ShareLink>("shareLinks");
  const invites = await store.list<Invite>("invites");
  const users = await store.list<User>("users");
  const emails = await store.list<EmailMessage>("emails");
  const resets = await store.list<ResetRecord>("resets");

  const isOwner = family.ownerId === user.id;

  if (isOwner) {
    const familyLetters = letters.filter(
      (letter) => letter.familyId === family.id,
    );
    for (const letter of familyLetters) {
      await deleteLetterBundle(
        letter.id,
        family.id,
        user.id,
        "account deletion",
      );
    }

    for (const deadline of deadlines) {
      if (deadline.familyId === family.id) {
        await store.delete("deadlines", deadline.id);
      }
    }
    for (const summary of summaries) {
      if (summary.familyId === family.id) {
        await store.delete("summaries", summary.id);
      }
    }
    for (const link of shareLinks) {
      if (link.familyId === family.id) {
        await store.delete("shareLinks", link.id);
      }
    }

    const familyInvites = invites.filter(
      (invite) => invite.familyId === family.id,
    );
    const familyEmails = new Set<string>();
    familyEmails.add(user.email.toLowerCase());
    for (const candidate of users) {
      if (candidate.familyId === family.id && candidate.email) {
        familyEmails.add(candidate.email.toLowerCase());
      }
    }
    for (const invite of familyInvites) {
      if (!invite.acceptedAt && invite.email) {
        familyEmails.add(invite.email.toLowerCase());
      }
    }
    for (const invite of familyInvites) {
      await store.delete("invites", invite.id);
    }
    for (const email of emails) {
      if (familyEmails.has(String(email.to || "").toLowerCase())) {
        await store.delete("emails", email.id);
      }
    }

    const familyUserIds = new Set<string>([user.id]);
    for (const candidate of users) {
      if (candidate.familyId === family.id) {
        familyUserIds.add(candidate.id);
      }
    }
    for (const reset of resets) {
      if (familyUserIds.has(reset.userId)) {
        await store.delete("resets", reset.id);
      }
    }

    await store.delete("families", family.id);
    await store.delete("users", user.id);
  } else {
    const updatedFamily: Family = {
      ...family,
      memberIds: family.memberIds.filter((memberId) => memberId !== user.id),
      updatedAt: nowIso,
    };
    await store.set("families", updatedFamily.id, updatedFamily);

    const userEmail = user.email.toLowerCase();
    for (const email of emails) {
      if (String(email.to || "").toLowerCase() === userEmail) {
        await store.delete("emails", email.id);
      }
    }
    for (const reset of resets) {
      if (reset.userId === user.id) {
        await store.delete("resets", reset.id);
      }
    }

    await store.delete("users", user.id);
  }

  const event: DeletionEvent = {
    id: `del_acct_${user.id}_${now.getTime()}`,
    at: nowIso,
    kind: "account",
    targetId: user.id,
    actor: user.id,
    reason: "account deletion",
  };
  await store.set("deletions", event.id, event);

  return { ok: true };
}
