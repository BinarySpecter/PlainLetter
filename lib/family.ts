import { createHash, randomBytes, randomUUID } from "node:crypto";
import { defaultSignupPlan, getAppUrl } from "./config";
import { sendEmail } from "./email";
import {
  canAddFamilyMember,
  countLettersThisMonth,
  getPlanLimits,
} from "./plans";
import { emailSchema } from "./schemas";
import { store } from "./store";
import type {
  Deadline,
  Family,
  Invite,
  Letter,
  ShareLink,
  User,
} from "./types";

export const INVITE_DAYS = 7;
export const INVITE_TTL_MS = INVITE_DAYS * 24 * 60 * 60 * 1000;

export class FamilyServiceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field: string | null;
  readonly upgradePath?: string;
  readonly extra?: Record<string, unknown>;

  constructor(
    message: string,
    options: {
      status?: number;
      code?: string;
      field?: string | null;
      upgradePath?: string;
      extra?: Record<string, unknown>;
    } = {},
  ) {
    super(message);
    this.name = "FamilyServiceError";
    this.status = options.status ?? 400;
    this.code = options.code ?? "family_error";
    this.field = options.field ?? null;
    this.upgradePath = options.upgradePath;
    this.extra = options.extra;
  }
}

export interface FamilyMember {
  id: string;
  name: string;
  email: string;
  role: "owner" | "member";
}

export interface PublicInvite {
  id: string;
  email: string;
  role: "member";
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}

export interface InvitePreview {
  status: "valid" | "expired" | "accepted" | "not_found";
  familyName: string | null;
  email: string | null;
  expiresAt: string | null;
  inviterName: string | null;
}

export function hashInviteToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

function formatLongDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export async function getFamilyMembers(familyId: string): Promise<FamilyMember[]> {
  const family = await store.get<Family>("families", familyId);
  if (!family) return [];
  const members: FamilyMember[] = [];
  for (const userId of family.memberIds) {
    const user = await store.get<User>("users", userId);
    if (!user || user.deletedAt || user.familyId !== familyId) continue;
    members.push({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.id === family.ownerId ? "owner" : user.role,
    });
  }
  return members;
}

export function publicInvite(invite: Invite): PublicInvite {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    invitedBy: invite.invitedBy,
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt,
  };
}

function isInvitePending(invite: Invite, now: Date): boolean {
  if (invite.acceptedAt) return false;
  const expiresMs = Date.parse(invite.expiresAt);
  return Number.isFinite(expiresMs) && expiresMs > now.getTime();
}

export async function listPendingInvites(
  familyId: string,
  now: Date = new Date(),
): Promise<PublicInvite[]> {
  const invites = await store.list<Invite>("invites");
  return invites
    .filter(
      (invite) =>
        invite.familyId === familyId &&
        isInvitePending(invite, now),
    )
    .sort((a, b) => {
      const byTime = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      if (byTime !== 0) return byTime;
      return b.id.localeCompare(a.id);
    })
    .map(publicInvite);
}

export interface CreateInviteInput {
  family: Family;
  inviter: User;
  email: string;
  origin?: string;
  now?: Date;
}

export interface CreateInviteResult {
  invite: PublicInvite;
  url: string;
  emailStatus: "logged" | "sent" | "failed";
  emailProvider: string;
}

export async function createInvite(
  input: CreateInviteInput,
): Promise<CreateInviteResult> {
  const { family, inviter } = input;
  const parsed = emailSchema.safeParse(input.email);
  if (!parsed.success) {
    throw new FamilyServiceError(
      parsed.error.issues[0]?.message || "Enter a valid email address.",
      { status: 400, code: "validation", field: "email" },
    );
  }
  const email = parsed.data;
  const now = input.now ?? new Date();

  const quota = canAddFamilyMember(family);
  if (!quota.allowed) {
    throw new FamilyServiceError(
      "Your family workspace is at its member limit. Upgrade your plan to add more people.",
      {
        status: 403,
        code: "member_limit",
        upgradePath: "/app/billing",
        extra: {
          limit: quota.limit,
          used: quota.used,
          remaining: quota.remaining,
        },
      },
    );
  }

  const members = await getFamilyMembers(family.id);
  if (
    members.some((member) => member.email.toLowerCase() === email.toLowerCase())
  ) {
    throw new FamilyServiceError(
      "This email already belongs to your family workspace.",
      { status: 409, code: "already_member", field: "email" },
    );
  }

  const existingInvites = await store.list<Invite>("invites");
  const duplicate = existingInvites.some(
    (invite) =>
      invite.familyId === family.id &&
      invite.email.toLowerCase() === email.toLowerCase() &&
      isInvitePending(invite, now),
  );
  if (duplicate) {
    throw new FamilyServiceError(
      "An invite is already pending for this email.",
      { status: 409, code: "invite_pending", field: "email" },
    );
  }

  const token = randomBytes(32).toString("base64url");
  const baseOrigin = (input.origin || getAppUrl()).replace(/\/+$/, "");
  const url = `${baseOrigin}/invite/${token}`;
  const expiresAt = new Date(now.getTime() + INVITE_TTL_MS).toISOString();
  const invite: Invite = {
    id: `inv_${randomUUID()}`,
    tokenHash: hashInviteToken(token),
    familyId: family.id,
    email,
    invitedBy: inviter.id,
    role: "member",
    createdAt: now.toISOString(),
    expiresAt,
    acceptedAt: null,
  };
  await store.set("invites", invite.id, invite);

  const text = [
    `Hi,`,
    "",
    `${inviter.name} invited you to join the ${family.name} family workspace on PlainLetter.`,
    "",
    `Accept the invite here: ${url}`,
    "",
    `This invite expires on ${formatLongDate(expiresAt)}. Sign in or create an account with ${email} to accept it.`,
    "",
    "PlainLetter explains documents. It is not legal, medical, or tax advice.",
  ].join("\n");

  const message = await sendEmail({
    to: email,
    subject: "You are invited to join a PlainLetter family",
    text,
    kind: "invite",
    appUrl: baseOrigin,
  });

  return {
    invite: publicInvite(invite),
    url,
    emailStatus: message.status,
    emailProvider: message.provider,
  };
}

export async function getInvitePreview(
  rawToken: string,
  now: Date = new Date(),
): Promise<InvitePreview> {
  const notFound: InvitePreview = {
    status: "not_found",
    familyName: null,
    email: null,
    expiresAt: null,
    inviterName: null,
  };
  if (typeof rawToken !== "string") return notFound;
  const token = rawToken.trim();
  if (!token || token.length > 256) return notFound;
  const tokenHash = hashInviteToken(token);
  const invites = await store.list<Invite>("invites");
  const invite = invites.find((item) => item.tokenHash === tokenHash);
  if (!invite) return notFound;

  const family = await store.get<Family>("families", invite.familyId);
  const inviter = await store.get<User>("users", invite.invitedBy);
  const base: InvitePreview = {
    status: "valid",
    familyName: family?.name ?? null,
    email: invite.email,
    expiresAt: invite.expiresAt,
    inviterName: inviter && !inviter.deletedAt ? inviter.name : null,
  };
  if (!family) return { ...base, status: "not_found", familyName: null };
  if (invite.acceptedAt) return { ...base, status: "accepted" };
  const expiresMs = Date.parse(invite.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) {
    return { ...base, status: "expired" };
  }
  return base;
}

async function deleteEmptyFamily(familyId: string): Promise<void> {
  const deadlines = await store.list<Deadline>("deadlines");
  for (const deadline of deadlines) {
    if (deadline.familyId === familyId) {
      await store.delete("deadlines", deadline.id);
    }
  }
  const shareLinks = await store.list<ShareLink>("shareLinks");
  for (const link of shareLinks) {
    if (link.familyId === familyId) {
      await store.delete("shareLinks", link.id);
    }
  }
  const invites = await store.list<Invite>("invites");
  for (const invite of invites) {
    if (invite.familyId === familyId) {
      await store.delete("invites", invite.id);
    }
  }
  await store.delete("families", familyId);
}

export interface AcceptInviteInput {
  token: string;
  user: User;
  now?: Date;
}

export interface AcceptInviteResult {
  ok: true;
  familyId: string;
}

export async function acceptInvite(
  input: AcceptInviteInput,
): Promise<AcceptInviteResult> {
  const now = input.now ?? new Date();
  if (typeof input.token !== "string" || !input.token.trim()) {
    throw new FamilyServiceError("Enter a valid invite link.", {
      status: 400,
      code: "validation",
      field: "token",
    });
  }
  const token = input.token.trim();
  if (token.length > 256) {
    throw new FamilyServiceError("Enter a valid invite link.", {
      status: 400,
      code: "validation",
      field: "token",
    });
  }
  const tokenHash = hashInviteToken(token);
  const invites = await store.list<Invite>("invites");
  const invite = invites.find((item) => item.tokenHash === tokenHash);
  if (!invite) {
    throw new FamilyServiceError("This invite link is not valid.", {
      status: 404,
      code: "invite_not_found",
    });
  }
  if (invite.acceptedAt) {
    throw new FamilyServiceError("This invite has already been used.", {
      status: 409,
      code: "invite_used",
    });
  }
  const expiresMs = Date.parse(invite.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) {
    throw new FamilyServiceError(
      "This invite has expired. Ask the family owner to send a new one.",
      { status: 410, code: "invite_expired" },
    );
  }
  if (input.user.email.toLowerCase() !== invite.email.toLowerCase()) {
    throw new FamilyServiceError(
      "This invite is for a different email address.",
      { status: 403, code: "email_mismatch" },
    );
  }

  const target = await store.get<Family>("families", invite.familyId);
  if (!target) {
    throw new FamilyServiceError("Family workspace not found.", {
      status: 404,
      code: "family_not_found",
    });
  }
  const nowIso = now.toISOString();

  if (input.user.familyId === target.id) {
    const updatedInvite: Invite = { ...invite, acceptedAt: nowIso };
    await store.set("invites", updatedInvite.id, updatedInvite);
    const memberIds = target.memberIds.includes(input.user.id)
      ? target.memberIds
      : [...target.memberIds, input.user.id];
    if (!target.memberIds.includes(input.user.id)) {
      await store.set("families", target.id, {
        ...target,
        memberIds,
        updatedAt: nowIso,
      });
      await store.set("users", input.user.id, {
        ...input.user,
        role: target.ownerId === input.user.id ? "owner" : "member",
      });
    }
    return { ok: true, familyId: target.id };
  }

  if (
    !target.memberIds.includes(input.user.id) &&
    !canAddFamilyMember(target).allowed
  ) {
    throw new FamilyServiceError(
      "This family workspace is at its member limit. Ask the owner to upgrade the plan.",
      { status: 403, code: "member_limit" },
    );
  }

  const currentFamilyId = input.user.familyId;
  if (currentFamilyId && currentFamilyId !== target.id) {
    const currentFamily = await store.get<Family>("families", currentFamilyId);
    if (currentFamily) {
      const isOwner = currentFamily.ownerId === input.user.id;
      const soleMember =
        currentFamily.memberIds.length === 1 &&
        currentFamily.memberIds[0] === input.user.id;
      const letters = await store.list<Letter>("letters");
      const hasLetters = letters.some(
        (letter) =>
          letter.familyId === currentFamily.id && !letter.deletedAt,
      );
      if (!(isOwner && soleMember && !hasLetters)) {
        throw new FamilyServiceError(
          "Your account already belongs to another family workspace.",
          { status: 409, code: "family_conflict" },
        );
      }
      await deleteEmptyFamily(currentFamily.id);
    }
  }

  const memberIds = target.memberIds.includes(input.user.id)
    ? target.memberIds
    : [...target.memberIds, input.user.id];
  await store.set("families", target.id, {
    ...target,
    memberIds,
    updatedAt: nowIso,
  });
  await store.set("users", input.user.id, {
    ...input.user,
    familyId: target.id,
    role: target.ownerId === input.user.id ? "owner" : "member",
  });
  await store.set("invites", invite.id, { ...invite, acceptedAt: nowIso });
  return { ok: true, familyId: target.id };
}

export interface RemoveMemberInput {
  family: Family;
  ownerUser: User;
  memberId: string;
  now?: Date;
}

export interface RemoveMemberResult {
  ok: true;
  newFamilyId: string | null;
}

export async function removeMember(
  input: RemoveMemberInput,
): Promise<RemoveMemberResult> {
  const { family, ownerUser, memberId } = input;
  if (family.ownerId !== ownerUser.id) {
    throw new FamilyServiceError(
      "Only the family owner can remove members.",
      { status: 403, code: "forbidden" },
    );
  }
  if (memberId === family.ownerId || memberId === ownerUser.id) {
    throw new FamilyServiceError("The family owner cannot be removed.", {
      status: 400,
      code: "cannot_remove_owner",
    });
  }
  if (!family.memberIds.includes(memberId)) {
    throw new FamilyServiceError("Family member not found.", {
      status: 404,
      code: "member_not_found",
    });
  }

  const now = input.now ?? new Date();
  const nowIso = now.toISOString();
  await store.set("families", family.id, {
    ...family,
    memberIds: family.memberIds.filter((id) => id !== memberId),
    updatedAt: nowIso,
  });

  const target = await store.get<User>("users", memberId);
  if (!target || target.deletedAt || target.familyId !== family.id) {
    return { ok: true, newFamilyId: null };
  }

  const newFamilyId = `f_${randomUUID()}`;
  const newFamily: Family = {
    id: newFamilyId,
    name: `${target.name}'s family`,
    ownerId: target.id,
    memberIds: [target.id],
    plan: defaultSignupPlan(),
    billing: { status: "none", interval: null, updatedAt: nowIso },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await store.set("families", newFamilyId, newFamily);
  await store.set("users", target.id, {
    ...target,
    familyId: newFamilyId,
    role: "owner",
  });
  return { ok: true, newFamilyId };
}

export interface FamilyOverview {
  family: {
    id: string;
    name: string;
    plan: Family["plan"];
    limits: {
      maxMembers: number;
      lettersPerMonth: number | null;
      unlimitedLetters: boolean;
      languages: "all" | string[];
      label: string;
    };
    members: FamilyMember[];
    pendingInvitesCount: number;
    canAddMember: boolean;
    usage: {
      members: number;
      maxMembers: number;
      lettersThisMonth: number;
    };
    billing: {
      status: Family["billing"]["status"];
      interval: Family["billing"]["interval"];
    };
  };
}

export async function getFamilyOverview(
  family: Family,
  now: Date = new Date(),
): Promise<FamilyOverview> {
  const [members, invites] = await Promise.all([
    getFamilyMembers(family.id),
    listPendingInvites(family.id, now),
  ]);
  const letters = await store.list<Letter>("letters");
  const lettersThisMonth = countLettersThisMonth(letters, family.id, now);
  const limits = getPlanLimits(family.plan);
  const memberQuota = canAddFamilyMember(family);
  const unlimitedLetters = !Number.isFinite(limits.lettersPerMonth);
  return {
    family: {
      id: family.id,
      name: family.name,
      plan: family.plan,
      limits: {
        maxMembers: limits.maxMembers,
        lettersPerMonth: unlimitedLetters ? null : limits.lettersPerMonth,
        unlimitedLetters,
        languages: limits.languages,
        label: limits.label,
      },
      members,
      pendingInvitesCount: invites.length,
      canAddMember: memberQuota.allowed,
      usage: {
        members: memberQuota.used,
        maxMembers: memberQuota.limit,
        lettersThisMonth,
      },
      billing: {
        status: family.billing.status,
        interval: family.billing.interval,
      },
    },
  };
}
