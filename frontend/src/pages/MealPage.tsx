import { useEffect, useState } from 'react'
import { ArrowLeft, Camera, CircleHelp, RefreshCw } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { MealImage } from '../components/meal/MealImage'
import { MealResult } from '../components/meal/MealResult'
import { fetchMealDetail, mealDate, mealProblem, mealTitle, type MealDetail } from '../lib/mealLog'

type Loaded = { key: string; meal?: MealDetail; error?: string }

/** One saved meal, opened from Logs. */
export function MealPage() {
  const { mealId = '' } = useParams()
  const [attempt, setAttempt] = useState(0)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const key = `${mealId}/${attempt}`
  const validId = /^\d+$/.test(mealId)

  useEffect(() => {
    if (!validId) return
    let active = true
    fetchMealDetail(Number(mealId))
      .then((meal) => { if (active) setLoaded({ key, meal }) })
      .catch((error) => { if (active) setLoaded({ key, error: error instanceof Error ? error.message : 'We couldn’t load this meal. Please try again.' }) })
    return () => { active = false }
  }, [key, mealId, validId])

  const current = loaded?.key === key ? loaded : null
  const meal = current?.meal
  const problem = meal && (mealProblem(meal) ?? (meal.foods.length ? null : 'No foods were named in this photo. Try scanning a closer, well-lit photo.'))
  const processing = meal?.status === 'processing'
  const error = validId ? current?.error : 'We couldn’t find that meal. It may have been removed, or the link may be wrong.'
  const reload = () => setAttempt((count) => count + 1)
  const scanAgain = <Link to="/scan" className="preview-button"><Camera aria-hidden="true" />{problem || !meal?.nutrition?.total ? 'Scan again' : 'Scan another meal'}</Link>
  const photo = meal && <MealImage path={meal.image_url ?? meal.thumbnail_url} alt={mealTitle(meal)} className="meal-result__image" placeholderClassName="meal-result__placeholder" />

  return <section className="preview-page meal-page">
    <Link to="/log" className="meal-page__back"><ArrowLeft aria-hidden="true" />Back to Logs</Link>
    {!meal && !error && <p className="preview-status-message" role="status">Loading your meal…</p>}
    {error && <div className="meal-page__problem" role="alert">
      <p className="preview-status-message preview-status-message--error">{error}</p>
      {validId && <button type="button" className="preview-button" onClick={reload}><RefreshCw aria-hidden="true" />Try again</button>}
    </div>}
    {meal && !problem && <MealResult meal={meal} eyebrow={mealDate(meal.created_at)} photo={photo} actions={scanAgain} />}
    {meal && problem && <article className="meal-result" aria-labelledby="meal-result-title">
      <div className="meal-result__photo">{photo}</div>
      <div className="meal-result__card">
        <span className="section-kicker">{mealDate(meal.created_at)}</span>
        <h1 id="meal-result-title">{processing ? 'New scan' : 'This one didn’t work out.'}</h1>
        <p className="meal-result__notice"><CircleHelp aria-hidden="true" /><span>{problem}</span></p>
        <div className="meal-result__actions">
          {processing && <button type="button" className="preview-button preview-button--quiet" onClick={reload}><RefreshCw aria-hidden="true" />Check again</button>}
          {scanAgain}
        </div>
      </div>
    </article>}
  </section>
}
