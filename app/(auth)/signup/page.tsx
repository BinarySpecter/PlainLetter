import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";
import { safeInternalNext } from "@/lib/http";

export const metadata: Metadata = {
  title: "Create account",
};

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; source?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const rawSource = Array.isArray(params.source)
    ? params.source[0]
    : params.source;
  const nextPath = safeInternalNext(rawNext, "/app");
  const source = rawSource
    ? rawSource.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80)
    : "";

  return (
    <AuthForm
      mode="signup"
      nextPath={nextPath}
      demoEnabled={false}
      source={source || undefined}
    />
  );
}
