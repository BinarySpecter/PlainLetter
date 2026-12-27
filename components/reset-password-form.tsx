"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; error?: string }
        | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error || "Could not reset your password. Please try again.");
        setLoading(false);
        return;
      }
      window.location.assign("/login?reset=1");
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

      <section className="auth-card" aria-labelledby="reset-title">
        <h1 id="reset-title" className="auth-title">
          Choose a new password
        </h1>
        <p className="auth-sub">
          Use at least 8 characters. You will sign in again after you save it.
        </p>

        {!token ? (
          <div className="form-stack">
            <p className="error-text" role="alert">
              This reset link is invalid or has expired.
            </p>
            <Link className="btn btn-primary btn-block" href="/forgot-password">
              Request a new reset link
            </Link>
            <p className="auth-alt">
              Back to <Link href="/login">sign in</Link>
            </p>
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
                <label className="label" htmlFor="new-password">
                  New password
                </label>
                <input
                  id="new-password"
                  name="password"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={8}
                  maxLength={200}
                  disabled={loading}
                />
              </div>
              <div className="field">
                <label className="label" htmlFor="confirm-password">
                  Confirm new password
                </label>
                <input
                  id="confirm-password"
                  name="confirm"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Type it again"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                  minLength={8}
                  maxLength={200}
                  disabled={loading}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={loading}
              >
                {loading ? "Saving..." : "Set new password"}
              </button>
            </form>
            <p className="auth-alt">
              Need a new link?{" "}
              <Link href="/forgot-password">Request another reset link</Link>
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
