import type { Metadata } from "next";
import { AuthForm } from "@/components/auth-form";
import { safeInternalNext } from "@/lib/http";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; reset?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawNext = Array.isArray(params.next) ? params.next[0] : params.next;
  const rawReset = Array.isArray(params.reset) ? params.reset[0] : params.reset;
  const nextPath = safeInternalNext(rawNext, "/app");
  const demoEnabled =
    process.env.DEMO_MODE !== "false" &&
    process.env.NEXT_PUBLIC_DEMO_MODE !== "false";

  return (
    <AuthForm
      mode="login"
      nextPath={nextPath}
      demoEnabled={demoEnabled}
      resetNotice={rawReset === "1"}
    />
  );
}
