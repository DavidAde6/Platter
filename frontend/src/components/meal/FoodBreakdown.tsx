import { ChevronDown } from 'lucide-react'
import { describeFood, explainFoodNutrition, likelyText, rangeText, type MealDetail } from '../../lib/mealLog'

/** The "See each food" dropdown. Self-contained, so it can be removed on its own. */
export function FoodBreakdown({ meal }: { meal: MealDetail }) {
  const { foods, nutrition } = meal
  const total = nutrition?.total
  return <details className="food-breakdown" open={!total}>
    <summary><span>See each food <small>({foods.length})</small></span><ChevronDown aria-hidden="true" /></summary>
    <ul>
      {foods.map((food, index) => {
        const estimate = nutrition?.foods[index]
        const notes = [describeFood(food), estimate && explainFoodNutrition(estimate, Boolean(total))].filter(Boolean)
        return <li key={`${food.label}-${index}`}>
          <div className="food-breakdown__food"><strong>{food.label}</strong>{notes.map((note) => <span key={note}>{note}</span>)}</div>
          {estimate?.nutrients && estimate.grams
            ? <div className="food-breakdown__amount"><strong>{likelyText(estimate.nutrients.kcal, 'kcal')}</strong><span>about {likelyText(estimate.grams, 'g')}</span></div>
            : total && estimate?.match_status !== 'included' && <div className="food-breakdown__amount"><span>Not in total</span></div>}
        </li>
      })}
    </ul>
    {total && <p className="food-breakdown__ranges">
      <strong>Likely range for the meal</strong>
      <span>Protein {rangeText(total.protein_g, 'g')}</span>
      <span>Carbs {rangeText(total.carbs_g, 'g')}</span>
      <span>Fat {rangeText(total.fat_g, 'g')}</span>
    </p>}
  </details>
}
