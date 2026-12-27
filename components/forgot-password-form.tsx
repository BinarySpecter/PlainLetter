"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error || "Something went wrong. Please try again.");
        setLoading(false);
        return;
      }
      setSent(true);
      setLoading(false);
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
      setLoading(false);
    }
  }

  return (
    <main className="auth-shell">
      <a className="auth-brand" href="/" aria-label="PlainLetter home">
        <img src="/favicon.svg" width={36} height={36} alt="" />
        <span>PlainLetter</span>
      </a>

      <section className="auth-card" aria-labelledby="forgot-title">
        <h1 id="forgot-title" className="auth-title">
          Reset your password
        </h1>
        <p className="auth-sub">
          Enter your email and we will send a reset link if an account exists.
        </p>

        {sent ? (
          <div className="form-stack">
            <p className="note" role="status">
              If an account exists for that email, a reset link is on its way.
              In demo mode check the outbox.
            </p>
            <Link className="btn btn-primary btn-block" href="/login">
              Back to sign in
            </Link>
          </div>
        ) : (
          <>
            {error ? (
              <p className="error-text" role="alert" style={{ marginTop: 18 }}>
                {error}
              </p>
            ) : null}
            <form className="form-stack" onSubmit={handleSubmit}>
              <div className="field">
                <label className="label" htmlFor="forgot-email">
                  Email
                </label>
                <input
                  id="forgot-email"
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
                  disabled={loading}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={loading}
              >
                {loading ? "Sending..." : "Send reset link"}
              </button>
            </form>
            <p className="auth-alt">
              Remembered your password? <Link href="/login">Sign in</Link>
            </p>
          </>
        )}
      </section>

      <p className="auth-foot">
        PlainLetter explains documents. It is not legal, medical, or tax advice.
      </p>
    </main>
  );
}
