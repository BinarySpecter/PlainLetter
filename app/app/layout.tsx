import { redirect } from "next/navigation";
import { AppNav } from "@/components/app-nav";
import { LogoutButton } from "@/components/logout-button";
import { ThemeToggle } from "@/components/theme-toggle";
import { getCurrentFamily, requireUser } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import { storeDriver } from "@/lib/store";

export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser("/app");
  const family = await getCurrentFamily(user);
  if (!family) redirect("/login");

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="app-header">
        <div className="container app-header-inner">
          <a className="brand app-brand" href="/app" aria-label="PlainLetter app">
            <img
              className="brand-mark"
              src="/favicon.svg"
              width={32}
              height={32}
              alt=""
            />
            <span className="brand-name">PlainLetter</span>
          </a>
          <AppNav showOutbox={isDemoMode()} />
          <div className="app-user">
            <div className="app-user-meta">
              <span className="app-user-name">{user.name}</span>
              <span className="app-user-email">{user.email}</span>
            </div>
            <ThemeToggle />
            <LogoutButton />
          </div>
        </div>
      </header>
      <main id="main" className="container app-main">
        {children}
      </main>
      <footer className="app-footer">
        <div className="container app-footer-inner">
          <span>
            PlainLetter explains documents. It is not legal, medical, or tax
            advice.
          </span>
          <span>
            {isDemoMode() ? "Demo mode on" : "Live mode"} / Storage:{" "}
            {storeDriver() === "blob" ? "Vercel Blob" : "local files"}
          </span>
        </div>
      </footer>
    </div>
  );
}
