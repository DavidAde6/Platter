import { ArrowRight, Camera, CircleAlert, RefreshCw, Search, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { MealImage } from '../components/meal/MealImage'
import { fetchMealLog, type MealLogItem } from '../lib/mealLog'

function mealDescription(meal: MealLogItem) {
  if (meal.foodAnalysisStatus === 'available') return meal.foodLabels.join(', ')
  return meal.problem ?? 'No foods were named in this photo.'
}

function MealCard({ meal }: { meal: MealLogItem }) {
  const named = meal.foodAnalysisStatus === 'available'
  return <Link className="meal-log-entry" to={`/log/${meal.id}`}>
    <MealImage path={meal.image} alt="" placeholderClassName="meal-log-entry__placeholder" />
    <div className="meal-log-entry__copy">
      <div className="meal-log-entry__meta"><span>{meal.date}</span>{!named && <span><CircleAlert aria-hidden="true" /> {meal.status === 'processing' ? 'Not finished' : 'No result'}</span>}</div>
      <h2>{meal.name}</h2>
      {/* The name already says it all for one or two foods. */}
      {(!named || meal.foodLabels.length > 2) && <p>{mealDescription(meal)}</p>}
      {named && <p className={meal.calories ? 'meal-log-entry__calories' : undefined}>{meal.calories ?? 'No calorie estimate'}{meal.excluded.length > 0 && ', some foods not counted'}</p>}
    </div>
    <ArrowRight className="meal-log-entry__arrow" aria-hidden="true" />
  </Link>
}

export function Log() {
  const [meals, setMeals] = useState<MealLogItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [onlyIdentified, setOnlyIdentified] = useState(false)
  useEffect(() => {
    let active = true
    fetchMealLog()
      .then((items) => { if (active) setMeals(items) })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'We couldn’t load your meals. Please try again.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])

  const retry = () => {
    setError(null)
    setLoading(true)
    setAttempt((count) => count + 1)
  }
  const showAll = () => {
    setQuery('')
    setOnlyIdentified(false)
  }

  const visibleMeals = meals.filter((meal) => {
    const matchesQuery = `${meal.name} ${mealDescription(meal)}`.toLowerCase().includes(query.trim().toLowerCase())
    return matchesQuery && (!onlyIdentified || meal.foodAnalysisStatus === 'available')
  })
  const ready = !loading && !error
  const filtering = onlyIdentified || query.trim() !== ''

  return <section className="preview-page preview-page--log">
    <header className="log-page-header">
      <div className="preview-page-intro"><span className="preview-page-intro__eyebrow">Your meals</span><h1>A little look back.</h1><p>Every meal you scan is saved here. Open one to see its calories, macros and foods.</p></div>
      {ready && meals.length > 0 && <div className="log-page-actions" role="group" aria-label="Meal log options">
        <label className="meal-log-search"><Search aria-hidden="true" /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search meals" aria-label="Search meals" /></label>
        <button type="button" className={`log-filter-button${onlyIdentified ? ' is-active' : ''}`} aria-pressed={onlyIdentified} onClick={() => setOnlyIdentified((current) => !current)}>Hide failed scans</button>
      </div>}
    </header>
    {loading && <p className="preview-status-message" role="status">Loading your meals…</p>}
    {error && <div className="meal-page__problem" role="alert">
      <p className="preview-status-message preview-status-message--error">{error}</p>
      <button type="button" className="preview-button" onClick={retry}><RefreshCw aria-hidden="true" />Try again</button>
    </div>}
    {ready && meals.length === 0 && <div className="meal-page__problem">
      <p className="preview-status-message">No meals yet. Scan your first one and it will be saved here.</p>
      <Link to="/scan" className="preview-button"><Camera aria-hidden="true" />Scan a meal</Link>
    </div>}
    {ready && filtering && visibleMeals.length > 0 && <p className="preview-status-message" role="status">Showing {visibleMeals.length} of {meals.length} meals</p>}
    {ready && visibleMeals.length > 0 && <section className="meal-log-list" aria-label="Meal log">
      {visibleMeals.map((meal) => <MealCard meal={meal} key={meal.id} />)}
    </section>}
    {ready && meals.length > 0 && visibleMeals.length === 0 && <div className="meal-page__problem">
      <p className="preview-status-message" role="status">{query.trim() ? `No meals match “${query.trim()}”.` : 'None of your scans have named foods yet.'}</p>
      <button type="button" className="preview-button preview-button--quiet" onClick={showAll}>Show all meals</button>
    </div>}
    {ready && meals.length > 0 && !filtering && <aside className="log-page-note"><Sparkles aria-hidden="true" /><p>Over time, your log can make it easier to return to meals that felt just right.</p></aside>}
  </section>
}
