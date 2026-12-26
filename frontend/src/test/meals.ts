import type { Estimate, FoodNutrition, MealDetail, MealFood } from '../lib/mealLog'

const estimate = (likely: number): Estimate => ({ low: likely * 0.8, likely, high: likely * 1.2 })
export const nutrientsOf = (kcal: number) => ({ kcal: estimate(kcal), protein_g: estimate(20), carbs_g: estimate(70), fat_g: estimate(25) })

export const food = (label: string, change: Partial<MealFood> = {}): MealFood =>
  ({ label, possible_types: [], possible_preparations: [], count: 1, confidence: 0.9, ...change })
export const counted = (label: string, kcal: number, change: Partial<FoodNutrition> = {}): FoodNutrition =>
  ({ label, match_status: 'matched', usda_name: 'Rice', grams: estimate(205), nutrients: nutrientsOf(kcal), ...change })
export const uncounted = (label: string, match_status: FoodNutrition['match_status']): FoodNutrition =>
  ({ label, match_status, usda_name: null, grams: null, nutrients: null })

/** A finished meal: jollof rice and grilled chicken, 600 kcal. */
export function mealDetail(change: Partial<MealDetail> = {}): MealDetail {
  const foods = change.foods ?? [food('grilled chicken'), food('jollof rice')]
  return {
    meal_id: 7, image_url: null, thumbnail_url: null, status: 'completed', created_at: '2026-12-26T17:19:00Z',
    image_format: 'JPEG', rejection_reason: null, nutrition_ready: true, food_analysis_status: 'available',
    foods, food_labels: foods.map(({ label }) => label),
    nutrition: { status: 'available', total: nutrientsOf(600), excluded: [], foods: [counted('grilled chicken', 200), counted('jollof rice', 400)] },
    ...change,
  }
}
