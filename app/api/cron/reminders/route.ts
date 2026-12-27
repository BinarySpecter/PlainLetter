import { NextRequest } from "next/server";
import { authorizeCron, runReminders } from "@/lib/cron";
import { errorJson, json } from "@/lib/http";

export const runtime = "nodejs";

async function handle(request: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return errorJson("CRON_SECRET is not configured.", 503);
  }
  if (!authorizeCron(request)) {
    return errorJson("Unauthorized.", 401);
  }
  const result = await runReminders();
  return json(result);
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
