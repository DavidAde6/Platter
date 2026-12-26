import { useState } from 'react'
import { Camera, Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ScanExperience, type ScanPhase } from '../components/meal/ScanExperience'
import { fetchMealDetail, uploadMealImage, type MealDetail } from '../lib/mealLog'

export function Scan() {
  const [phase, setPhase] = useState<ScanPhase>('idle')
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [meal, setMeal] = useState<MealDetail | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const showPhoto = (url: string | null) => {
    if (imageUrl) URL.revokeObjectURL(imageUrl)
    setImageUrl(url)
    setMeal(null)
    setErrorMessage(null)
  }

  const reset = () => {
    showPhoto(null)
    setPhase('idle')
  }

  const handleSelectFile = async (file: File) => {
    showPhoto(URL.createObjectURL(file))
    setPhase('analysing')

    try {
      const upload = await uploadMealImage(file)
      const result = await fetchMealDetail(upload.meal_id).catch(() => {
        throw new Error('Your photo was saved, but we couldn’t load the results. Open Logs to see them.')
      })
      setMeal(result)
      if (result.status === 'rejected') {
        setErrorMessage(result.rejection_reason ?? upload.message ?? null)
        setPhase('rejected')
      } else if (result.food_analysis_status !== 'available' || result.foods.length === 0) {
        setErrorMessage(upload.message ?? 'We saved the photo, but couldn’t confidently identify food in it. Try a closer, well-lit photo.')
        setPhase('unavailable')
      } else {
        setPhase('complete')
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : null)
      setPhase('error')
    }
  }

  return <section className="preview-page preview-page--scan">
    <ScanExperience
      phase={phase}
      imageUrl={imageUrl}
      meal={meal}
      errorMessage={errorMessage}
      onSelectFile={handleSelectFile}
      onRetry={reset}
      actions={<>
        <p className="meal-result__saved" role="status"><Check aria-hidden="true" />Saved to your Logs</p>
        <button type="button" className="preview-button" onClick={reset}><Camera aria-hidden="true" />Scan another meal</button>
        <Link to="/log" className="preview-button preview-button--quiet">View in Logs</Link>
      </>}
    />
  </section>
}
