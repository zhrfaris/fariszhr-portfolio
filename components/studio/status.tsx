import { HomeGhosts } from "@/components/studio/paper-ghosts";
import { profile } from "@/content/profile";
import { routes } from "@/content/routes";

const messages = {
  404: ["Page not found", "This link may be out of date. You can find my latest work in The Studio."],
  500: ["Something went wrong", "The Studio couldn’t load this page. Please try again in a moment."],
  503: ["Back soon", "The Studio is temporarily unavailable. If you need to reach me, send me an email."],
  Offline: ["You’re offline", "Check your internet connection, then try loading this page again."],
};

type Props = { status: 404 | 503 } | { status: 500 | "Offline"; retry: () => void };

export function StudioStatus(props: Props) {
  const { status } = props;
  const [title, description] = messages[status];
  return (
    <main className="studio-preview studio-status">
      <div className="mat-markings" aria-hidden="true">
        <div className="angle-arc" />
        {[-15, -30, -45, -60].map(angle => (
          <span key={angle} className="angle-line" style={{ transform: `rotate(${angle}deg)` }} />
        ))}
      </div>
      <div className="studio-cork ghost-board standalone" aria-hidden="true"><HomeGhosts /></div>
      <div className="studio-lamp" aria-hidden="true" />
      <section className="status-sheet">
        <div className="status-clip" aria-hidden="true" />
        <p>The Studio</p>
        <h1>{title}</h1>
        <p>{description}</p>
        {"retry" in props ? (
          <button className="status-cta" type="button" onClick={props.retry}>Try again</button>
        ) : status === 503 ? (
          <a className="status-cta" href={"mailto:" + profile.email}>Email Faris</a>
        ) : (
          <a className="status-cta" href={routes.studio}>Back to The Studio</a>
        )}
        <span className="status-memo">{status === "Offline" ? "Status" : "Error"} <strong>{status}</strong></span>
      </section>
    </main>
  );
}
