function Tile({ label, accent }: { label: string; accent: 'teal' | 'violet' }) {
  return <section className={`tile ${accent}`}><div className="tile-inner"><h3 className="tile-heading">{label}</h3><p className="tile-copy">Independent repeated instance.</p></div></section>;
}
export function Dashboard() {
  return <div className="dashboard"><header className="masthead"><span className="micro-label">VC-002 GENERALIZATION</span><h1>Different source shape</h1></header><div className="tile-list"><Tile label="Alpha tile" accent="teal" /><Tile label="Beta tile" accent="violet" /></div><aside className="notice">Safe mapping rejects guesses.</aside></div>;
}
