import { useRef, type ChangeEvent } from 'react'
import { Camera, Check, CircleHelp, LoaderCircle, RefreshCw, ScanLine } from 'lucide-react'
import './ScanExperience.css'

export type ScanPhase = 'idle' | 'uploading' | 'analysing' | 'complete' | 'unavailable' | 'rejected' | 'error'

export type ScanFood = {
  label: string
  detail: string
}

export type ScanNutrition = {
  status: 'available' | 'pending' | 'unavailable'
  energyKcal?: { min: number; max: number }
  proteinG?: { min: number; max: number }
  carbohydrateG?: { min: number; max: number }
  fatG?: { min: number; max: number }
  fiberG?: { min: number; max: number }
  sugarsG?: { min: number; max: number }
  sodiumMg?: { min: number; max: number }
  confidence?: 'high' | 'medium' | 'low'
  note?: string
}

type ScanExperienceProps = {
  phase: ScanPhase
  imageUrl?: string | null
  foods?: ScanFood[]
  nutrition?: ScanNutrition
  statusMessage?: string
  errorMessage?: string | null
  onSelectFile: (file: File) => void
  onRetry?: () => void
}

const phaseCopy: Record<Exclude<ScanPhase, 'error'>, { eyebrow: string; title: string; status?: string }> = {
  idle: { eyebrow: 'Meal analysis', title: 'Let’s take a look at your meal.' },
  uploading: { eyebrow: 'Meal analysis', title: 'Getting your photo ready.', status: 'Uploading your photo…' },
  analysing: { eyebrow: 'Meal analysis', title: 'Looking at your meal.', status: 'Looking for the foods in view…' },
  complete: { eyebrow: 'Meal analysis', title: 'Here’s what we found!', status: 'Analysis complete' },
  unavailable: { eyebrow: 'Meal analysis', title: 'We couldn’t identify the foods.', status: 'Analysis complete' },
  rejected: { eyebrow: 'Meal analysis', title: 'This photo needs another try.', status: 'Analysis complete' },
}

function nutritionIsRenderable(nutrition?: ScanNutrition): nutrition is Required<Pick<ScanNutrition, 'energyKcal' | 'proteinG' | 'carbohydrateG' | 'fatG'>> & ScanNutrition {
  return nutrition?.status === 'available'
    && Boolean(nutrition.energyKcal && nutrition.proteinG && nutrition.carbohydrateG && nutrition.fatG)
}

function range({ min, max }: { min: number; max: number }, unit: string) {
  return `${min}–${max} ${unit}`
}

export function ScanExperience({
  phase,
  imageUrl,
  foods = [],
  nutrition,
  statusMessage,
  errorMessage,
  onSelectFile,
  onRetry,
}: ScanExperienceProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const isScanning = phase === 'uploading' || phase === 'analysing'
  const isFinished = phase === 'complete' || phase === 'unavailable' || phase === 'rejected'
  const copy = phase === 'error'
    ? { eyebrow: 'Meal analysis', title: 'We couldn’t finish that scan.' }
    : phaseCopy[phase]
  const status = statusMessage ?? copy.status

  const openFilePicker = () => inputRef.current?.click()
  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) onSelectFile(file)
    event.target.value = ''
  }

  return (
    <section className={`scan-experience scan-experience--${phase}`} aria-labelledby="scan-experience-title">
      <input
        ref={inputRef}
        className="scan-experience__file-input"
        type="file"
        accept="image/*"
        onChange={handleFileChange}
      />
      <div className="scan-experience__hero">
        <header className="scan-experience__intro">
          <span className="scan-experience__eyebrow">{copy.eyebrow}</span>
          <h1 id="scan-experience-title">{copy.title}</h1>
          {(phase === 'idle' || phase === 'uploading' || phase === 'analysing') && <p>We look for visible foods and estimate the meal. Portions, dressings, and hidden ingredients are less certain.</p>}
        </header>

        <div className="scan-experience__visual-wrap">
          {imageUrl ? (
            <img className="scan-experience__image" src={imageUrl} alt="Selected meal" />
          ) : (
            <button type="button" className="scan-experience__empty-visual" onClick={openFilePicker}>
              <span><Camera aria-hidden="true" /></span>
              <strong>Choose a meal photo</strong>
              <small>JPG, PNG, WEBP, or HEIC</small>
            </button>
          )}
          {phase === 'complete' && onRetry && <button type="button" className="scan-experience__rescan-button" onClick={onRetry}><RefreshCw aria-hidden="true" />Rescan</button>}
          {isScanning && status && <p className="scan-experience__status" role="status"><LoaderCircle aria-hidden="true" />{status}</p>}
          {isFinished && status && <p className="scan-experience__status scan-experience__status--complete" role="status"><ScanLine aria-hidden="true" />{status}</p>}
        </div>
      </div>

      {phase === 'complete' && (
        <div className="scan-experience__result">
          <section className="scan-experience__card" aria-labelledby="on-your-plate-title">
            <div className="scan-experience__card-heading">
              <div><span className="scan-experience__eyebrow">On your plate</span><h2 id="on-your-plate-title">Your meal</h2></div>
              <span className="scan-experience__soft-pill">In view</span>
            </div>
            <div className="scan-experience__food-grid">
              {foods.map((food) => <div className="scan-experience__food" key={food.label}><Check aria-hidden="true" /><div><strong>{food.label}</strong><span>{food.detail}</span></div></div>)}
            </div>
            <p className="scan-experience__uncertainty"><CircleHelp aria-hidden="true" />Dressings and portions can be hard to read from a photo, so we keep uncertainty visible.</p>
            {nutritionIsRenderable(nutrition) ? (
              <section className="scan-experience__nutrition" aria-label="Estimated nutrition">
                <div className="scan-experience__nutrition-heading"><span className="scan-experience__eyebrow">Estimated nutrition</span></div>
                <div className="scan-experience__nutrition-grid">
                  <div className="scan-experience__energy"><span>Estimated meal total</span><strong>{range(nutrition.energyKcal, 'kcal')}</strong></div>
                  <div className="scan-experience__macro"><span>Protein</span><strong>{range(nutrition.proteinG, 'g')}</strong></div>
                  <div className="scan-experience__macro"><span>Carbohydrates</span><strong>{range(nutrition.carbohydrateG, 'g')}</strong></div>
                  <div className="scan-experience__macro"><span>Fat</span><strong>{range(nutrition.fatG, 'g')}</strong></div>
                  {nutrition.fiberG && <div className="scan-experience__macro"><span>Fibre</span><strong>{range(nutrition.fiberG, 'g')}</strong></div>}
                  {nutrition.sugarsG && <div className="scan-experience__macro"><span>Sugars</span><strong>{range(nutrition.sugarsG, 'g')}</strong></div>}
                  {nutrition.sodiumMg && <div className="scan-experience__macro"><span>Sodium</span><strong>{range(nutrition.sodiumMg, 'mg')}</strong></div>}
                </div>
                <p><CircleHelp aria-hidden="true" />{nutrition.note ?? 'Estimated from visible foods and portions; oils, sauces, and serving size can widen the range.'}</p>
              </section>
            ) : nutrition?.status === 'pending' ? <p className="scan-experience__nutrition-pending">Nutrition estimate is still being prepared.</p> : null}
          </section>
        </div>
      )}

      {(phase === 'unavailable' || phase === 'rejected' || phase === 'error') && (
        <section className="scan-experience__recovery" aria-live="polite">
          <CircleHelp aria-hidden="true" />
          <div><h2>{phase === 'rejected' ? 'Try a clearer meal photo.' : 'Try another photo.'}</h2><p>{errorMessage ?? (phase === 'unavailable' ? 'We saved the photo, but couldn’t confidently identify food in it.' : 'Make sure the meal is clearly visible and well lit.')}</p></div>
          <button type="button" onClick={onRetry ?? openFilePicker}><RefreshCw aria-hidden="true" />Try another photo</button>
        </section>
      )}
    </section>
  )
}
