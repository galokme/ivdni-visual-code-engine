import { useState } from 'react';
import { Stat } from './Stat';

export function App() {
  const [saved, setSaved] = useState(false);
  return (
    <main className="guide">
      <header className="topline">
        <div className="brand">Ridgeline</div>
        <button className="save" aria-pressed={saved} onClick={() => setSaved(!saved)}>
          {saved ? 'Saved' : 'Save trail'}
        </button>
      </header>
      <section className="poster">
        <div className="region">Northern Italy</div>
        <h1 className="title">Dolomites</h1>
        <p className="subtitle">An alpine traverse along the Alta Via 1.</p>
        <div className="coordinates">46°25′ N &nbsp; 11°51′ E</div>
      </section>
      <section className="stats" aria-label="Trail information">
        <Stat label="Distance" value="120 km" />
        <Stat label="Duration" value="10 days" />
        <Stat label="Difficulty" value="Advanced" />
      </section>
    </main>
  );
}
