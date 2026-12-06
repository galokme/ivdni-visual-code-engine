import { useState } from 'react';
type CardProps = { title: string; tone: 'blue' | 'orange'; detail: string };
function Card({ title, tone, detail }: CardProps) {
  const [liked, setLiked] = useState(false);
  return (
    <article className={`card ${tone}`}>
      <div className="card-kicker">CONTROLLED FIXTURE</div>
      <h2 className="card-title">{title}</h2>
      <p className="card-detail">{detail}</p>
      <button className="card-button" onClick={() => setLiked(!liked)}>{liked ? 'Saved' : 'Save card'}</button>
    </article>
  );
}
export function App() {
  return (
    <main className="app-shell">
      <header className="hero">
        <span className="eyebrow">IVDNI / VC-001</span>
        <h1>Visual to source</h1>
        <p className="hero-copy">Select a rendered element, resolve its source range, preview a patch, apply it, observe HMR, then revert.</p>
      </header>
      <section className="card-grid" aria-label="Reusable cards">
        <Card title="First instance" tone="blue" detail="Instance-level edits target only this JSX occurrence." />
        <Card title="Second instance" tone="orange" detail="Component-level edits must warn that both cards share one definition." />
      </section>
      <footer className="footer-note"><span className="status-dot" /> Development mapping only · ambiguous cases fail closed</footer>
    </main>
  );
}
