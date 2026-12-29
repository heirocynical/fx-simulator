import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <section className="fx-card mx-auto flex max-w-lg flex-col items-center gap-4 p-8 text-center">
      <span className="fx-badge fx-badge-warn font-mono-num">404</span>
      <h1 className="m-0 text-2xl font-extrabold">Page not found</h1>
      <p className="m-0 text-sm" style={{ color: "var(--muted)" }}>
        The route you requested does not exist in fx-simulator. Choose a module below to continue.
      </p>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <Link to="/" className="fx-btn fx-btn-primary">
          Back to Home
        </Link>
        <Link to="/rates" className="fx-btn">
          Live Rates
        </Link>
        <Link to="/tester" className="fx-btn">
          Strategy Tester
        </Link>
      </div>
    </section>
  );
}
