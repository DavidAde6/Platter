import { useState } from 'react'
import { BadgeCheck, BookmarkPlus, SlidersHorizontal } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ScanExperience, type ScanFood, type ScanPhase } from '../components/meal/ScanExperience'
import { fetchMealDetail, uploadMealImage, type MealDetail } from '../lib/mealLog'

function foodDetail(food: MealDetail['foods'][number]) {
  const descriptions = [...food.possible_preparations, ...food.possible_types]
  if (descriptions.length) return `possibly ${descriptions.join(' or ')}`
  if (food.confidence !== null) return food.confidence >= 0.8 ? 'likely' : food.confidence >= 0.5 ? 'possible' : 'uncertain'
  return 'identified in your photo'
}

const previewNutrition = {
  status: 'available' as const,
  energyKcal: { min: 520, max: 680 },
  proteinG: { min: 18, max: 25 },
  carbohydrateG: { min: 65, max: 82 },
  fatG: { min: 19, max: 28 },
  fiberG: { min: 13, max: 17 },
  sugarsG: { min: 9, max: 14 },
  sodiumMg: { min: 620, max: 980 },
  note: 'Preview estimate shown while nutrition analysis is being connected.',
}

export function Scan() {
  const [phase, setPhase] = useState<ScanPhase>('idle')
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [foods, setFoods] = useState<ScanFood[]>([])
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const reset = () => {
    if (imageUrl?.startsWith('blob:')) URL.revokeObjectURL(imageUrl)
    setImageUrl(null)
    setFoods([])
    setErrorMessage(null)
    setPhase('idle')
  }

  const handleSelectFile = async (file: File) => {
    if (imageUrl?.startsWith('blob:')) URL.revokeObjectURL(imageUrl)
    setImageUrl(URL.createObjectURL(file))
    setFoods([])
    setErrorMessage(null)
    setPhase('uploading')

    try {
      const upload = await uploadMealImage(file)
      setPhase('analysing')
      const meal = await fetchMealDetail(upload.meal_id)
      const scannedFoods = meal.foods.map((food) => ({ label: food.label, detail: foodDetail(food) }))
      setFoods(scannedFoods)
      if (meal.status === 'rejected') {
        setErrorMessage(meal.rejection_reason ?? upload.message ?? 'This photo needs another try.')
        setPhase('rejected')
      } else if (meal.food_analysis_status !== 'available' || scannedFoods.length === 0) {
        setErrorMessage(upload.message ?? 'We saved the photo, but could not confidently identify food in it.')
        setPhase('unavailable')
      } else {
        setPhase('complete')
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'We could not finish that scan. Please try another photo.')
      setPhase('error')
    }
  }

  return <section className="preview-page preview-page--scan">
    <ScanExperience
      phase={phase}
      imageUrl={imageUrl}
      foods={foods}
      nutrition={phase === 'complete' ? previewNutrition : undefined}
      errorMessage={errorMessage}
      onSelectFile={handleSelectFile}
      onRetry={reset}
    />
    {phase === 'complete' && <div className="scan-actions" aria-label="Meal actions">
      <button type="button" className="scan-action-button"><SlidersHorizontal aria-hidden="true" /><span>Improve accuracy</span></button>
      <Link to="/taste" className="scan-action-button scan-action-button--primary"><BookmarkPlus aria-hidden="true" /><span>Record meal</span></Link>
      <button type="button" className="scan-action-button scan-action-button--score"><BadgeCheck aria-hidden="true" /><span>Meal score</span></button>
    </div>}
  </section>
}
