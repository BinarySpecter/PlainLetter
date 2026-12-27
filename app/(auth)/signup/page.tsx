import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";
import { safeInternalNext } from "@/lib/http";

export const metadata: Metadata = {
  title: "Create account",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const nextPath = safeInternalNext(rawNext, "/app");

  return (
    <AuthForm mode="signup" nextPath={nextPath} demoEnabled={false} />
  );
}
