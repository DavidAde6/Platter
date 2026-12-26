import type { ReactNode } from 'react'
import { CircleHelp } from 'lucide-react'
import { explainMissingNutrition, likelyText, mealTitle, rangeText, type MealDetail } from '../../lib/mealLog'
import { FoodBreakdown } from './FoodBreakdown'
import './MealResult.css'

type MealResultProps = {
  meal: MealDetail
  // Above the name: where this result comes from, such as the date.
  eyebrow: string
  photo: ReactNode
  actions?: ReactNode
}

/** One meal's result. Used right after a scan and when opened from Logs. */
export function MealResult({ meal, eyebrow, photo, actions }: MealResultProps) {
  const total = meal.nutrition?.total
  const excluded = meal.nutrition?.excluded ?? []
  const missing = explainMissingNutrition(meal)
  return <article className="meal-result" aria-labelledby="meal-result-title">
    <div className="meal-result__photo">{photo}</div>
    <div className="meal-result__card">
      <span className="section-kicker">{eyebrow}</span>
      <h1 id="meal-result-title">{mealTitle(meal)}</h1>
      {total && <>
        <div className="meal-result__energy">
          <div><strong>About {likelyText(total.kcal, 'kcal')}</strong><span className="meal-result__pill">Early estimate</span></div>
          <small>Likely {rangeText(total.kcal, 'kcal')}</small>
        </div>
        {excluded.length > 0 && <p className="meal-result__notice"><CircleHelp aria-hidden="true" /><span>This total doesn’t include {excluded.join(', ')}. Open “See each food” for why.</span></p>}
        <dl className="meal-result__macros">
          <div><dt>Protein</dt><dd>{likelyText(total.protein_g, 'g')}</dd></div>
          <div><dt>Carbs</dt><dd>{likelyText(total.carbs_g, 'g')}</dd></div>
          <div><dt>Fat</dt><dd>{likelyText(total.fat_g, 'g')}</dd></div>
        </dl>
      </>}
      {missing && <p className="meal-result__notice"><CircleHelp aria-hidden="true" /><span>{missing}</span></p>}
      <FoodBreakdown meal={meal} />
      {total && <p className="meal-result__note">Estimated from your photo. Oils, sauces and hidden food are hard to see, so the real amount can be outside the range.</p>}
      {actions && <div className="meal-result__actions">{actions}</div>}
    </div>
  </article>
}
