import Link from "next/link";

interface PlaceholderPageProps {
  title: string;
  description: string;
  points: string[];
}

export function PlaceholderPage({
  title,
  description,
  points,
}: PlaceholderPageProps) {
  return (
    <div>
      <div className="page-head">
        <div>
          <span className="badge badge-accent">Coming next</span>
          <h1 className="page-title" style={{ marginTop: 12 }}>
            {title}
          </h1>
          <p className="page-sub">{description}</p>
        </div>
      </div>
      <section className="card placeholder-card" style={{ marginTop: 24 }}>
        <h2 className="card-title">What will live here</h2>
        <ul className="list-plain" style={{ marginTop: 12 }}>
          {points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <p className="placeholder-back">
          <Link href="/app">Back to dashboard</Link>
        </p>
      </section>
    </div>
  );
}
