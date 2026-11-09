import { Compass } from 'lucide-react'

export function Discover() {
  return <section className="preview-page preview-page--discover">
    <header className="preview-page-intro"><span className="preview-page-intro__eyebrow">Find your next meal</span><h1>What are you in the mood for?</h1><p>Pick a feeling to narrow it down.</p></header>
    <section className="empty-product-state" aria-labelledby="discover-empty-title">
      <Compass aria-hidden="true" />
      <div><span className="section-kicker">Coming soon</span><h2 id="discover-empty-title">Meal ideas are on their way.</h2><p>Discover will turn your saved tastes and meal history into a few useful directions to explore.</p></div>
    </section>
  </section>
}
