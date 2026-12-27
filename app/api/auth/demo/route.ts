import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import {
  hashPassword,
  publicUser,
  setSessionCookie,
} from "@/lib/auth";
import { defaultSignupPlan, isDemoMode } from "@/lib/config";
import {
  clientIp,
  errorJson,
  json,
  rateLimit,
} from "@/lib/http";
import { ensureDemoData } from "@/lib/seed";
import { store } from "@/lib/store";
import type { Family, User } from "@/lib/types";

export const runtime = "nodejs";

const DEMO_USER_ID = "demo-user";
const DEMO_FAMILY_ID = "demo-family";
const DEMO_EMAIL = "demo@plainletter.app";

export async function POST(request: NextRequest) {
  if (!isDemoMode()) {
    return errorJson("Demo mode is disabled.", 403);
  }

  const limit = rateLimit(`demo:${clientIp(request)}`, 60);
  if (!limit.allowed) {
    return errorJson("Too many requests. Please try again soon.", 429);
  }

  const now = new Date().toISOString();

  let user = await store.get<User>("users", DEMO_USER_ID);
  if (!user) {
    const { salt, hash } = hashPassword(randomBytes(24).toString("hex"));
    user = {
      id: DEMO_USER_ID,
      email: DEMO_EMAIL,
      name: "Demo Reviewer",
      passwordHash: hash,
      salt,
      createdAt: now,
      familyId: DEMO_FAMILY_ID,
      role: "owner",
    };
    await store.set("users", DEMO_USER_ID, user);
  } else if (user.deletedAt) {
    user = { ...user, deletedAt: null };
    await store.set("users", DEMO_USER_ID, user);
  }

  let family = await store.get<Family>("families", DEMO_FAMILY_ID);
  if (!family) {
    family = {
      id: DEMO_FAMILY_ID,
      name: "Demo family",
      ownerId: DEMO_USER_ID,
      memberIds: [DEMO_USER_ID],
      plan: defaultSignupPlan(),
      billing: {
        status: "demo",
        interval: null,
        updatedAt: now,
      },
      createdAt: now,
      updatedAt: now,
    };
    await store.set("families", DEMO_FAMILY_ID, family);
  } else if (!family.memberIds.includes(DEMO_USER_ID)) {
    family = {
      ...family,
      memberIds: [...family.memberIds, DEMO_USER_ID],
      updatedAt: now,
    };
    await store.set("families", DEMO_FAMILY_ID, family);
  }

  try {
    await ensureDemoData();
  } catch {
    console.warn("Demo sample letters could not be seeded.");
  }

  const response = json({ ok: true, user: publicUser(user) });
  setSessionCookie(response, DEMO_USER_ID, request);
  return response;
}
