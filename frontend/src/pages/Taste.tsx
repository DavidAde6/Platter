import { Sparkles } from 'lucide-react'

export function Taste() {
  return <section className="preview-page preview-page--preferences">
    <div className="preferences-header">
      <header className="preview-page-intro"><span className="preview-page-intro__eyebrow">Your preferences</span><h1>What sounds good right now?</h1><p>Start with a craving, a feeling, or whatever is on your mind.</p></header>
    </div>
    <section className="empty-product-state" aria-labelledby="taste-empty-title">
      <Sparkles aria-hidden="true" />
      <div><span className="section-kicker">Coming soon</span><h2 id="taste-empty-title">Your tastes will live here.</h2><p>We’re making space for preferences when they can be saved and used in your recommendations.</p></div>
    </section>
  </section>
}
