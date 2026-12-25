import Link from "next/link";

export default function PreviewBoundary() {
  return (
    <div style={{ margin: "10vh auto", maxWidth: "32rem", padding: "1rem", fontFamily: "system-ui" }}>
      <p>This destination is outside The Index preview.</p>
      <Link href="/index-preview">Return to The Index</Link>
    </div>
  );
}
