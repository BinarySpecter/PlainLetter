"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

interface AuthFormProps {
  mode: "login" | "signup";
  nextPath: string;
  demoEnabled: boolean;
  resetNotice?: boolean;
  source?: string;
}

export function AuthForm({
  mode,
  nextPath,
  demoEnabled,
  resetNotice = false,
  source,
}: AuthFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const isSignup = mode === "signup";
  const altParams = new URLSearchParams();
  if (nextPath && nextPath !== "/app") altParams.set("next", nextPath);
  if (!isSignup && source) altParams.set("source", source);
  const altQuery = altParams.toString();
  const altHref = `${isSignup ? "/login" : "/signup"}${altQuery ? `?${altQuery}` : ""}`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload = isSignup
        ? { name, email, password, ...(source ? { source } : {}) }
        : { email, password };
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error || "Something went wrong. Please try again.");
        setLoading(false);
        return;
      }
      window.location.assign(nextPath);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setLoading(false);
    }
  }

  async function handleDemo() {
    setError(null);
    setDemoLoading(true);
    try {
      const response = await fetch("/api/auth/demo", { method: "POST" });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error || "Could not start the demo. Please try again.");
        setDemoLoading(false);
        return;
      }
      window.location.assign(nextPath);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setDemoLoading(false);
    }
  }

  const busy = loading || demoLoading;

  return (
    <main className="auth-shell">
      <a className="auth-brand" href="/" aria-label="PlainLetter home">
        <img src="/favicon.svg" width={36} height={36} alt="" />
        <span>PlainLetter</span>
      </a>

      <section className="auth-card" aria-labelledby="auth-title">
        <h1 id="auth-title" className="auth-title">
          {isSignup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="auth-sub">
          {isSignup
            ? "Start making bills and official notices plain for your family."
            : "Sign in to see your family letters, deadlines, and next steps."}
        </p>

        {!isSignup && resetNotice && !error ? (
          <p className="note" role="status" style={{ marginTop: 18 }}>
            Your password has been reset. Sign in with your new password.
          </p>
        ) : null}

        {error ? (
          <p className="error-text" role="alert" style={{ marginTop: 18 }}>
            {error}
          </p>
        ) : null}

        <form className="form-stack" onSubmit={handleSubmit}>
          {isSignup ? (
            <div className="field">
              <label className="label" htmlFor="name">
                Your name
              </label>
              <input
                id="name"
                name="name"
                className="input"
                type="text"
                autoComplete="name"
                placeholder="Maria Lopez"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
                maxLength={100}
                disabled={busy}
              />
            </div>
          ) : null}

          <div className="field">
            <label className="label" htmlFor="email">
              Email
            </label>
            <input
              id="email"
              name="email"
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              maxLength={254}
              disabled={busy}
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              name="password"
              className="input"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              placeholder={isSignup ? "At least 8 characters" : "Your password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={isSignup ? 8 : 1}
              maxLength={200}
              aria-describedby={isSignup ? "password-help" : undefined}
              disabled={busy}
            />
            {isSignup ? (
              <p id="password-help" className="help">
                Use at least 8 characters.
              </p>
            ) : (
              <p className="help" style={{ textAlign: "right" }}>
                <Link href="/forgot-password">Forgot password?</Link>
              </p>
            )}
          </div>

          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={busy}
          >
            {isSignup
              ? loading
                ? "Creating account..."
                : "Create account"
              : loading
                ? "Signing in..."
                : "Sign in"}
          </button>
        </form>

        {!isSignup && demoEnabled ? (
          <>
            <div className="auth-divider">or</div>
            <div className="auth-demo">
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={handleDemo}
                disabled={busy}
              >
                {demoLoading ? "Starting demo..." : "Try the demo account"}
              </button>
              <p className="auth-demo-note">
                Explore with sample letters. No signup needed.
              </p>
            </div>
          </>
        ) : null}

        <p className="auth-alt">
          {isSignup ? (
            <>
              Already have an account? <Link href={altHref}>Sign in</Link>
            </>
          ) : (
            <>
              New to PlainLetter? <Link href={altHref}>Create an account</Link>
            </>
          )}
        </p>
      </section>

      <p className="auth-foot">
        PlainLetter explains documents. It is not legal, medical, or tax advice.
      </p>
    </main>
  );
}
