import { ArrowRight, Clock3, ImageIcon, Search, SlidersHorizontal, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { fetchMealImageObjectUrl, fetchMealLog, type MealLogItem } from '../lib/mealLog'

function MealImage({ meal }: { meal: MealLogItem }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    if (!meal.image) return
    let active = true
    let objectUrl: string | null = null
    fetchMealImageObjectUrl(meal.image).then((url) => {
      if (active) { objectUrl = url; setSrc(url) } else URL.revokeObjectURL(url)
    }).catch(() => undefined)
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [meal.image])
  return src ? <img src={src} alt={meal.name} /> : <div className="meal-log-entry__placeholder" aria-label="Meal image unavailable"><ImageIcon aria-hidden="true" /></div>
}

function mealDescription(meal: MealLogItem) {
  if (meal.foodAnalysisStatus === 'available') return meal.foodLabels.join(', ')
  if (meal.foodAnalysisStatus === 'unavailable') return 'Food labels unavailable for this photo.'
  return `Status: ${meal.status}`
}

export function Log() {
  const [meals, setMeals] = useState<MealLogItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [onlyIdentified, setOnlyIdentified] = useState(false)
  useEffect(() => {
    fetchMealLog().then(setMeals).catch((err) => setError(err instanceof Error ? err.message : 'Could not load meals')).finally(() => setLoading(false))
  }, [])

  const visibleMeals = meals.filter((meal) => {
    const matchesQuery = `${meal.name} ${mealDescription(meal)}`.toLowerCase().includes(query.trim().toLowerCase())
    return matchesQuery && (!onlyIdentified || meal.foodAnalysisStatus === 'available')
  })

  return <section className="preview-page preview-page--log">
    <header className="log-page-header">
      <div className="preview-page-intro"><span className="preview-page-intro__eyebrow">Your meals</span><h1>A little look back.</h1><p>The meals you scan, collected without the pressure of a scorecard.</p></div>
      <div className="log-page-actions" aria-label="Meal log options"><label className="meal-log-search"><Search aria-hidden="true" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search meals" aria-label="Search meals" /></label><button type="button" className={`round-icon-button${onlyIdentified ? ' is-active' : ''}`} aria-pressed={onlyIdentified} aria-label="Show meals with identified foods" onClick={() => setOnlyIdentified((current) => !current)}><SlidersHorizontal aria-hidden="true" /></button></div>
    </header>
    <div className="preview-log-spacer" aria-hidden="true" />
    {loading && <p className="preview-status-message">Loading your meals…</p>}
    {error && <p className="preview-status-message preview-status-message--error">{error}</p>}
    {!loading && !error && meals.length === 0 && <section className="log-page-note"><Sparkles aria-hidden="true" /><p>No meals yet. Scan your first meal to start your collection.</p></section>}
    <section className="meal-log-list" aria-label="Meal log">
      {visibleMeals.map((meal) => <article className="meal-log-entry" key={meal.id}>
        <MealImage meal={meal} />
        <div className="meal-log-entry__copy"><div className="meal-log-entry__meta"><span>{meal.date}</span><span><Clock3 aria-hidden="true" /> Saved meal</span></div><h2>{meal.name}</h2><p>{mealDescription(meal)}</p></div>
        <ArrowRight className="meal-log-entry__arrow" aria-hidden="true" />
      </article>)}
    </section>
    {!loading && !error && meals.length > 0 && visibleMeals.length === 0 && <p className="preview-status-message">No meals match that search.</p>}
    {!loading && meals.length > 0 && <aside className="log-page-note"><Sparkles aria-hidden="true" /><p>Over time, your log can make it easier to return to meals that felt just right.</p></aside>}
  </section>
}
