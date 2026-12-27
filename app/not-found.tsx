import Link from "next/link";

export default function NotFound() {
  return (
    <main className="not-found">
      <a className="auth-brand" href="/" aria-label="PlainLetter home">
        <img src="/favicon.svg" width={36} height={36} alt="" />
        <span>PlainLetter</span>
      </a>
      <section className="card not-found-card">
        <p className="badge">404</p>
        <h1 className="auth-title" style={{ marginTop: 12 }}>
          Page not found
        </h1>
        <p className="auth-sub">
          The page you were looking for moved or does not exist. Head back to
          the start or open your family dashboard.
        </p>
        <div
          className="page-actions"
          style={{ marginTop: 20, justifyContent: "center" }}
        >
          <Link className="btn btn-primary" href="/">
            Go home
          </Link>
          <Link className="btn btn-secondary" href="/app">
            Open dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
