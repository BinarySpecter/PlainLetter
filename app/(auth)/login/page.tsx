import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";
import { safeInternalNext } from "@/lib/http";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const nextPath = safeInternalNext(rawNext, "/app");
  const demoEnabled =
    process.env.DEMO_MODE !== "false" &&
    process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

  return (
    <AuthForm mode="login" nextPath={nextPath} demoEnabled={demoEnabled} />
  );
}
