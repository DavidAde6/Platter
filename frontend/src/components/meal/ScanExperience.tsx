import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Camera, CircleHelp, ImageIcon, LoaderCircle, RefreshCw, ScanLine } from 'lucide-react'
import type { MealDetail } from '../../lib/mealLog'
import { MealResult } from './MealResult'
import './ScanExperience.css'

export type ScanPhase = 'idle' | 'analysing' | 'complete' | 'unavailable' | 'rejected' | 'error'

type ScanExperienceProps = {
  phase: ScanPhase
  imageUrl?: string | null
  meal?: MealDetail | null
  errorMessage?: string | null
  actions?: ReactNode
  onSelectFile: (file: File) => void
  onRetry?: () => void
}

const titles: Record<Exclude<ScanPhase, 'complete'>, string> = {
  idle: 'Let’s take a look at your meal.',
  analysing: 'Looking at your meal.',
  unavailable: 'We couldn’t identify the foods.',
  rejected: 'This photo needs another try.',
  error: 'We couldn’t finish that scan.',
}

/**
 * What is probably happening, by seconds since the start. The upload is one
 * request, so these follow typical timings (docs/UI_PLAN.md), not real progress.
 */
const steps: { from: number; status: string; hint: string }[] = [
  { from: 0, status: 'Sending your photo…', hint: 'This usually takes 10 to 20 seconds. Keep this page open.' },
  { from: 2, status: 'Checking your photo…', hint: 'This usually takes 10 to 20 seconds. Keep this page open.' },
  { from: 8, status: 'Finding the foods…', hint: 'This usually takes 10 to 20 seconds. Keep this page open.' },
  { from: 12, status: 'Estimating portions and calories…', hint: 'Almost there. Keep this page open.' },
  { from: 25, status: 'Still working on it…', hint: 'This is taking longer than usual, but it hasn’t failed. Keep this page open.' },
  { from: 50, status: 'Still working on it…', hint: 'This is unusually slow. If it can’t finish, we’ll tell you here within about a minute.' },
]

function ScanProgress() {
  const [step, setStep] = useState(steps[0])
  useEffect(() => {
    const timers = steps.slice(1).map((next) => setTimeout(() => setStep(next), next.from * 1000))
    return () => timers.forEach(clearTimeout)
  }, [])
  return <div className="scan-experience__progress" role="status">
    <p className="scan-experience__status"><LoaderCircle aria-hidden="true" />{step.status}</p>
    <p className="scan-experience__hint">{step.hint}</p>
  </div>
}

/** The chosen photo, or a note when this browser cannot show it (HEIC in Chrome). */
function PhotoPreview({ src, className, placeholderClassName }: { src: string; className: string; placeholderClassName: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  if (failedSrc !== src) return <img className={className} src={src} alt="Your meal" onError={() => setFailedSrc(src)} />
  return <div className={placeholderClassName}>
    <ImageIcon aria-hidden="true" />
    <strong>Photo selected</strong>
    <small>This browser can’t preview it, but that doesn’t affect the scan.</small>
  </div>
}

export function ScanExperience({ phase, imageUrl, meal, errorMessage, actions, onSelectFile, onRetry }: ScanExperienceProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)

  if (phase === 'complete' && meal) {
    return <MealResult
      meal={meal}
      eyebrow="Here’s what we found"
      photo={imageUrl && <PhotoPreview src={imageUrl} className="meal-result__image" placeholderClassName="meal-result__placeholder" />}
      actions={actions}
    />
  }

  const shownPhase = phase === 'complete' ? 'error' : phase
  const isWaiting = shownPhase === 'idle' || shownPhase === 'analysing'
  const openFilePicker = () => inputRef.current?.click()
  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) onSelectFile(file)
    event.target.value = ''
  }

  return (
    <section className={`scan-experience scan-experience--${shownPhase}`} aria-labelledby="scan-experience-title">
      <input ref={inputRef} className="scan-experience__file-input" type="file" accept="image/*" aria-label="Meal photo" tabIndex={-1} onChange={handleFileChange} />
      <div className="scan-experience__hero">
        <header className="scan-experience__intro">
          <span className="scan-experience__eyebrow">Meal analysis</span>
          <h1 id="scan-experience-title">{titles[shownPhase]}</h1>
          {isWaiting && <p>We name the foods we can see, then estimate portions, calories and macros. Dressings and hidden ingredients are less certain.</p>}
        </header>

        <div className="scan-experience__visual-wrap">
          {imageUrl ? (
            <PhotoPreview src={imageUrl} className="scan-experience__image" placeholderClassName="scan-experience__empty-visual scan-experience__no-preview" />
          ) : (
            <button type="button" className="scan-experience__empty-visual" onClick={openFilePicker}>
              <span><Camera aria-hidden="true" /></span>
              <strong>Choose a meal photo</strong>
              <small>JPG, PNG, WEBP or HEIC, up to 15 MB</small>
              <small>Scanning usually takes 10 to 20 seconds</small>
            </button>
          )}
          {shownPhase === 'analysing' && <ScanProgress />}
          {(shownPhase === 'unavailable' || shownPhase === 'rejected') && imageUrl && <p className="scan-experience__status"><ScanLine aria-hidden="true" />Scan finished</p>}
        </div>
      </div>

      {!isWaiting && (
        <section className="scan-experience__recovery" role="alert">
          <CircleHelp aria-hidden="true" />
          <div><h2>What happened</h2><p>{errorMessage ?? 'We couldn’t read this photo. Make sure the meal is clearly visible and well lit, then try again.'}</p></div>
          <button type="button" onClick={onRetry ?? openFilePicker}><RefreshCw aria-hidden="true" />Try another photo</button>
        </section>
      )}
    </section>
  )
}
