import { NextRequest } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export function POST(request: NextRequest) {
  const response = json({ ok: true });
  clearSessionCookie(response, request);
  return response;
}
