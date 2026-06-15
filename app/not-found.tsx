import Link from "next/link";

export default function NotFound() {
  return (
    <main className="empty-state" style={{ minHeight: "100vh", display: "grid", placeContent: "center" }}>
      <h1>404 - Page Not Found</h1>
      <p>The page you are looking for does not exist.</p>
      <Link href="/" style={{ color: "var(--accent)", textDecoration: "underline", marginTop: "12px", display: "inline-block" }}>
        Go Back Home
      </Link>
    </main>
  );
}
