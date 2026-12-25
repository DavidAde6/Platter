import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft, ArrowRight, BadgeCheck, BookmarkPlus, Check, ChevronLeft, ChevronRight, CircleHelp, Clock3, Heart, Leaf,
  LogOut, Mail, MapPin, Pencil, ScanLine, Search, SlidersHorizontal, Sparkles, ThumbsDown, ThumbsUp, UserRound, UtensilsCrossed,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { ScanExperience, type ScanPhase } from '../components/meal/ScanExperience'
import { discoveryMeals, loggedMeals, preferenceGroups, visibleFoods } from './previewData'
import image1 from '../../../docs/Images/1.jpg'
import image2 from '../../../docs/Images/2.jpg'
import image3 from '../../../docs/Images/3.jpg'
import image4 from '../../../docs/Images/4.jpg'
import image5 from '../../../docs/Images/5.jpg'
import image6 from '../../../docs/Images/6.jpg'

type PageIntroProps = {
  eyebrow: string
  title: string
  children?: ReactNode
}

function PageIntro({ eyebrow, title, children }: PageIntroProps) {
  return (
    <header className="preview-page-intro">
      <div className="preview-page-intro__eyebrow">{eyebrow}</div>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </header>
  )
}

function StepActions({ back, next, nextLabel }: { back?: string; next: string; nextLabel: string }) {
  return (
    <div className="preview-step-actions">
      {back ? <Link className="preview-button preview-button--quiet" to={back}><ArrowLeft aria-hidden="true" /> Back</Link> : <span />}
      <Link className="preview-button" to={next}>{nextLabel}<ArrowRight aria-hidden="true" /></Link>
    </div>
  )
}

function PreviewAuthFrame({ eyebrow, title, children, footer }: { eyebrow: string; title: string; children: ReactNode; footer: ReactNode }) {
  return <section className="preview-auth-page preview-page">
    <div className="preview-auth-page__intro">
      <span className="preview-brand__mark" aria-hidden="true"><span /></span>
      <PageIntro eyebrow={eyebrow} title={title}>A quieter place to keep the meals, ideas, and little details that work for you.</PageIntro>
    </div>
    <div className="preview-auth-card">
      <div className="preview-disclosure">Concept preview</div>
      {children}
      <p className="preview-auth-card__footer">{footer}</p>
    </div>
  </section>
}

export function PreviewLoginPage() {
  return <PreviewAuthFrame eyebrow="Welcome back" title="Good to see you." footer={<>New to Platter? <Link to="/preview/signup">Create an account</Link></>}>
    <form className="preview-form" onSubmit={(event) => event.preventDefault()}>
      <label>Email <span><Mail aria-hidden="true" /><input type="email" placeholder="you@example.com" autoComplete="email" /></span></label>
      <label>Password <input type="password" placeholder="Your password" autoComplete="current-password" /></label>
      <Link className="preview-text-link" to="/preview/signup">Forgot password?</Link>
      <Link className="preview-button preview-form__submit" to="/preview/profile">Sign in <ArrowRight aria-hidden="true" /></Link>
    </form>
  </PreviewAuthFrame>
}

export function PreviewSignupPage() {
  return <PreviewAuthFrame eyebrow="Join Platter" title="Make room for what nourishes you." footer={<>Already have an account? <Link to="/preview/login">Sign in</Link></>}>
    <form className="preview-form" onSubmit={(event) => event.preventDefault()}>
      <label>What should we call you? <input type="text" placeholder="Your name" autoComplete="name" /></label>
      <label>Email <span><Mail aria-hidden="true" /><input type="email" placeholder="you@example.com" autoComplete="email" /></span></label>
      <label>Create a password <input type="password" placeholder="At least 8 characters" autoComplete="new-password" /></label>
      <p className="preview-form__note">No calorie goals or food rules required. You can make this space your own.</p>
      <Link className="preview-button preview-form__submit" to="/preview/profile">Create account <ArrowRight aria-hidden="true" /></Link>
    </form>
  </PreviewAuthFrame>
}

export function PreviewProfilePage() {
  return <section className="preview-page preview-profile-page">
    <div className="preview-profile-hero">
      <div className="preview-profile-avatar"><UserRound aria-hidden="true" /></div>
      <div><span className="section-kicker">Your Platter</span><h1>Hi, Maya.</h1><p>Member since September 2026</p></div>
      <Link className="preview-button preview-button--quiet" to="/preview/profile/edit"><Pencil aria-hidden="true" /> Edit profile</Link>
    </div>
    <section className="preview-profile-card" aria-labelledby="profile-details-title">
      <div><span className="section-kicker">Account details</span><h2 id="profile-details-title">Your preferences, at a glance.</h2></div>
      <dl>
        <div><dt>Email</dt><dd>maya@platter.example</dd></div>
        <div><dt>Daily energy target</dt><dd>Not set <small>— keeping things flexible</small></dd></div>
        <div><dt>Meal reminders</dt><dd>Off</dd></div>
      </dl>
    </section>
    <section className="preview-profile-note"><Sparkles aria-hidden="true" /><p>Your account is a gentle home for the meals and tastes you want to remember.</p></section>
    <Link className="preview-signout" to="/preview/login"><LogOut aria-hidden="true" /> Sign out</Link>
  </section>
}

export function PreviewEditProfilePage() {
  return <section className="preview-page preview-edit-profile-page">
    <Link className="preview-back-link" to="/preview/profile"><ArrowLeft aria-hidden="true" /> Back to profile</Link>
    <div className="preview-edit-profile-page__heading"><PageIntro eyebrow="Account settings" title="Edit your profile.">Update your account details and preferences.</PageIntro></div>
    <form className="preview-profile-form" onSubmit={(event) => event.preventDefault()}>
      <label>Your name <input type="text" defaultValue="Maya" autoComplete="name" /></label>
      <label>Email address <input type="email" defaultValue="maya@platter.example" disabled /></label>
      <label>Daily energy target <span className="preview-input-suffix"><input type="number" placeholder="Optional" /><em>kcal</em></span><small>Leave this blank if you prefer no target.</small></label>
      <label>New password <input type="password" placeholder="Leave blank to keep your current password" autoComplete="new-password" /></label>
      <div className="preview-profile-form__actions"><Link className="preview-button preview-button--quiet" to="/preview/profile">Cancel</Link><Link className="preview-button" to="/preview/profile">Save changes <Check aria-hidden="true" /></Link></div>
    </form>
  </section>
}

export function PreviewScanLegacyPage() {
  return (
    <section className="preview-page preview-page--scan">
      <div className="preview-two-column">
        <PageIntro eyebrow="Meal analysis" title="Here’s what we found!" />
        <div className="scan-visual-card">
          <img className="preview-food-image preview-food-image--scan" src={image1} alt="Roasted squash, quinoa, greens, cabbage, and tomatoes in a bowl" />
          <div className="scan-visual-card__status"><ScanLine aria-hidden="true" /> Analysis complete</div>
        </div>
      </div>

      <section className="recognition-card" aria-labelledby="recognition-title">
        <div className="recognition-card__heading">
          <div>
            <span className="section-kicker">On your plate</span>
            <h2 id="recognition-title">Roasted vegetable grain bowl</h2>
          </div>
          <span className="soft-pill"><Leaf aria-hidden="true" /> In view</span>
        </div>
        <div className="food-label-grid">
          {visibleFoods.map((food) => (
            <div className="food-label" key={food.name}><Check aria-hidden="true" /><div><strong>{food.name}</strong><span>{food.detail}</span></div></div>
          ))}
        </div>
        <p className="uncertainty-note"><CircleHelp aria-hidden="true" /> Dressings and portions can be hard to read from a photo, so the details stay clear about what is less certain.</p>
      </section>
      <div className="scan-actions" aria-label="Meal actions">
        <button type="button" className="scan-action-button"><SlidersHorizontal aria-hidden="true" /><span>Improve accuracy</span></button>
        <Link to="/preview/preferences" className="scan-action-button scan-action-button--primary"><BookmarkPlus aria-hidden="true" /><span>Record meal</span></Link>
        <button type="button" className="scan-action-button scan-action-button--score"><BadgeCheck aria-hidden="true" /><span>Meal score</span></button>
      </div>
    </section>
  )
}

export function PreviewScanPage() {
  const [phase, setPhase] = useState<ScanPhase>('idle')
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), [])

  const reset = () => {
    timers.current.forEach((timer) => window.clearTimeout(timer))
    timers.current = []
    setImageUrl(null)
    setPhase('idle')
  }

  const handleSelectFile = (file: File) => {
    reset()
    const reader = new FileReader()
    reader.onload = () => {
      setImageUrl(String(reader.result ?? ''))
      setPhase('uploading')
      timers.current = [
        window.setTimeout(() => setPhase('analysing'), 700),
        window.setTimeout(() => setPhase('complete'), 2100),
      ]
    }
    reader.onerror = () => setPhase('error')
    reader.readAsDataURL(file)
  }

  return (
    <section className="preview-page preview-page--scan">
      <ScanExperience
        phase={phase}
        imageUrl={imageUrl}
        foods={visibleFoods.map((food) => ({ label: food.name, detail: food.detail }))}
        nutrition={{
          status: 'available',
          energyKcal: { min: 520, max: 680 },
          proteinG: { min: 18, max: 25 },
          carbohydrateG: { min: 65, max: 82 },
          fatG: { min: 19, max: 28 },
          fiberG: { min: 13, max: 17 },
          sugarsG: { min: 9, max: 14 },
          sodiumMg: { min: 620, max: 980 },
        }}
        errorMessage={phase === 'error' ? 'We could not read that photo. Please choose another image.' : undefined}
        onSelectFile={handleSelectFile}
        onRetry={reset}
      />
    </section>
  )
}

const scanFlowPhases: { phase: ScanPhase; label: string }[] = [
  { phase: 'idle', label: 'Idle' },
  { phase: 'uploading', label: 'Uploading' },
  { phase: 'analysing', label: 'Analysing' },
  { phase: 'complete', label: 'Complete' },
  { phase: 'unavailable', label: 'Unavailable' },
  { phase: 'rejected', label: 'Rejected' },
  { phase: 'error', label: 'Error' },
]

export function PreviewScanFlowPage() {
  const [phase, setPhase] = useState<ScanPhase>('idle')
  const showImage = phase !== 'idle'

  return (
    <section className="preview-page preview-page--scan-flow">
      <div className="scan-flow-controls" aria-label="Scan state preview controls">
        <div><span className="section-kicker">Interaction study</span><h1>Scan flow</h1></div>
        <div role="group" aria-label="Choose scan state">
          {scanFlowPhases.map((item) => <button key={item.phase} type="button" className={phase === item.phase ? 'is-selected' : ''} onClick={() => setPhase(item.phase)}>{item.label}</button>)}
        </div>
      </div>
      <ScanExperience
        phase={phase}
        imageUrl={showImage ? image1 : null}
        foods={visibleFoods.map((food) => ({ label: food.name, detail: food.detail }))}
        nutrition={{
          status: 'available',
          energyKcal: { min: 520, max: 680 },
          proteinG: { min: 18, max: 25 },
          carbohydrateG: { min: 65, max: 82 },
          fatG: { min: 19, max: 28 },
          fiberG: { min: 13, max: 17 },
          sugarsG: { min: 9, max: 14 },
          sodiumMg: { min: 620, max: 980 },
        }}
        errorMessage={phase === 'error' ? 'The analysis request did not finish. Your photo is still here—please try again.' : undefined}
        onSelectFile={() => setPhase('uploading')}
        onRetry={() => setPhase('idle')}
      />
    </section>
  )
}

const logImages = [image1, image2, image3]

export function PreviewLogPage() {
  return (
    <section className="preview-page preview-page--log">
      <header className="log-page-header">
        <PageIntro eyebrow="Your meals" title="A little look back.">
          The meals you scan, collected without the pressure of a scorecard.
        </PageIntro>
        <div className="log-page-actions" aria-label="Meal log options">
          <button type="button" className="round-icon-button" aria-label="Search meals"><Search aria-hidden="true" /></button>
          <button type="button" className="round-icon-button" aria-label="Filter meals"><SlidersHorizontal aria-hidden="true" /></button>
        </div>
      </header>
      <div className="preview-disclosure">Concept preview</div>
      <section className="meal-log-list" aria-label="Meal log preview">
        {loggedMeals.map((meal, index) => (
          <article className="meal-log-entry" key={`${meal.day}-${meal.name}`}>
            <img src={logImages[index]} alt="" />
            <div className="meal-log-entry__copy">
              <div className="meal-log-entry__meta"><span>{meal.day}</span><span><Clock3 aria-hidden="true" /> {meal.time}</span></div>
              <h2>{meal.name}</h2>
              <p>{meal.detail}</p>
            </div>
            <ArrowRight className="meal-log-entry__arrow" aria-hidden="true" />
          </article>
        ))}
      </section>
      <aside className="log-page-note"><Sparkles aria-hidden="true" /><p>Over time, your log can make it easier to return to meals that felt just right.</p></aside>
    </section>
  )
}

export function PreviewTrendsPage() {
  return (
    <section className="preview-page preview-page--trends">
      <div className="trends-page-intro">
        <PageIntro eyebrow="Trends" title="Patterns, without the pressure.">
          A calmer way to notice what you return to—when there is enough of your own meal history to make it useful.
        </PageIntro>
        <span className="coming-soon-pill">Coming soon</span>
      </div>
      <section className="trends-feature-card">
        <div>
          <span className="section-kicker">A future look back</span>
          <h2>Your food story should feel like context, not a report card.</h2>
          <p>Trends will surface a small number of useful observations from meals you choose to keep—never calorie targets, streaks, or grades.</p>
        </div>
        <div className="trends-illustration" aria-hidden="true">
          <span /><span /><span /><span /><span /><span /><span />
        </div>
      </section>
      <section className="trends-preview-grid" aria-label="Potential future trend categories">
        <article><span className="section-kicker">Repeat meals</span><h2>The meals worth making again.</h2><p>Find familiar plates when deciding what sounds good feels hard.</p></article>
        <article><span className="section-kicker">Ingredients</span><h2>What keeps showing up.</h2><p>Notice ingredients and flavors that naturally fit your routine.</p></article>
        <article><span className="section-kicker">Rhythm</span><h2>Your everyday cadence.</h2><p>See gentle patterns in when and how you tend to eat—only when they help.</p></article>
      </section>
    </section>
  )
}

export function PreviewPreferencesPage() {
  const [selected, setSelected] = useState<string[]>(['Something cozy', 'Mostly plant-forward', 'Weeknight easy'])
  const [request, setRequest] = useState('')
  const toggle = (choice: string) => setSelected((current) => current.includes(choice) ? current.filter((item) => item !== choice) : [...current, choice])

  return (
    <section className="preview-page preview-page--preferences">
      <div className="preferences-header">
        <PageIntro eyebrow="Your preferences" title="What sounds good right now?">
          Start with a craving, a feeling, or whatever is on your mind.
        </PageIntro>
      </div>
      <section className="preference-panel" aria-label="Food preferences preview">
        <label className="meal-request-field" htmlFor="meal-request">
          <span>I’m looking for…</span>
          <textarea
            id="meal-request"
            value={request}
            onChange={(event) => setRequest(event.target.value)}
            placeholder="Something warm, savory, and easy after a long day."
            rows={6}
          />
          <small>{request.length > 0 ? `${request.length}/180` : 'Try a craving, mood, ingredient, or occasion.'}</small>
        </label>
        {preferenceGroups.map((group) => (
          <fieldset className="preference-group" key={group.title}>
            <legend>{group.title}</legend>
            <div className="choice-chip-row">
              {group.choices.map((choice) => {
                const isSelected = selected.includes(choice)
                return <button type="button" key={choice} aria-pressed={isSelected} onClick={() => toggle(choice)} className={`choice-chip${isSelected ? ' is-selected' : ''}`}>{isSelected && <Check aria-hidden="true" />}{choice}</button>
              })}
            </div>
          </fieldset>
        ))}
      </section>
      <StepActions back="/preview/scan" next="/preview/discover" nextLabel="See what fits" />
    </section>
  )
}

export function PreviewDiscoverPage() {
  const moods = ['Something cozy', 'Fresh & bright', 'A little spicy', 'Easy comfort']
  const [mood, setMood] = useState(moods[0])
  const [activeSlide, setActiveSlide] = useState(0)
  const moveMood = (direction: 1 | -1) => {
    const currentIndex = moods.indexOf(mood)
    setMood(moods[(currentIndex + direction + moods.length) % moods.length])
    setActiveSlide((current) => (current + direction + 6) % 6)
  }

  return (
    <section className="preview-page preview-page--discover">
      <PageIntro eyebrow="Find your next meal" title="What are you in the mood for?">
        Pick a feeling to narrow it down.
      </PageIntro>
      <div className="mood-picker" aria-label="Choose a meal mood">
        {moods.map((item) => <button type="button" key={item} onClick={() => setMood(item)} aria-pressed={mood === item} className={`mood-pill${mood === item ? ' is-selected' : ''}`}>{item}</button>)}
      </div>
      <section className="discovery-section" aria-labelledby="discover-results">
        <div className="discovery-section__heading"><div><span className="section-kicker">Made for {mood.toLowerCase()}</span><h2 id="discover-results">Pick a direction</h2></div></div>
        <div className="discovery-carousel">
          <button type="button" className="carousel-arrow" onClick={() => moveMood(-1)} aria-label="Show previous meal ideas"><ChevronLeft aria-hidden="true" /></button>
          <div className="meal-card-grid">
            {discoveryMeals.map((meal, index) => (
              <Link className="meal-card" to="/preview/recommendation" key={meal.name}>
                <img className="meal-card__image" src={[image2, image3, image4][index]} alt={[
                  'Mushroom noodle bowl with bok choy',
                  'Herby lentil bowl with cucumber and peppers',
                  'Roasted tomato and white bean bowl with arugula',
                ][index]} />
                <div className="meal-card__body"><span>{meal.match}</span><h3>{meal.name}</h3><p>{meal.description}</p><span className="meal-card__link">See why it fits <ChevronRight aria-hidden="true" /></span></div>
              </Link>
            ))}
          </div>
          <button type="button" className="carousel-arrow" onClick={() => moveMood(1)} aria-label="Show more meal ideas"><ChevronRight aria-hidden="true" /></button>
          <div className="carousel-dots" aria-label="Meal idea pages">{Array.from({ length: 6 }, (_, index) => <button type="button" key={index} onClick={() => setActiveSlide(index)} aria-label={`Show meal idea page ${index + 1}`} aria-current={activeSlide === index ? 'true' : undefined} className={activeSlide === index ? 'is-active' : ''} />)}</div>
        </div>
      </section>
      <StepActions back="/preview/preferences" next="/preview/recommendation" nextLabel="See a match" />
    </section>
  )
}

export function PreviewRecommendationPage() {
  return (
    <section className="preview-page preview-page--recommendation">
      <div className="recommendation-hero">
        <img className="preview-food-image preview-food-image--recommendation" src={image2} alt="Mushroom noodles with bok choy and sesame" />
        <div className="recommendation-hero__copy">
          <span className="section-kicker">A match for your current craving</span>
          <h1>Miso mushroom noodles</h1>
          <p>Silky noodles, roasted mushrooms, and greens in a deeply savory broth.</p>
          <div className="recommendation-actions"><button type="button" className="save-button"><Heart aria-hidden="true" /> Save this idea</button><button type="button" className="recipe-button">View recipe</button><Link to="/preview/swaps" className="recipe-button">Swap meal</Link></div>
        </div>
      </div>
      <div className="recommendation-grid">
        <section className="why-card"><span className="section-kicker">Why this fits</span><h2>Warm, savory, and easy to make your own.</h2><p>It matches the cozy feeling you picked and can flex around a plant-forward dinner.</p></section>
        <section className="ingredient-card"><span className="section-kicker">In this bowl</span><div className="ingredient-chips"><span>Mushrooms</span><span>Noodles</span><span>Bok choy</span><span>Miso broth</span><span>Sesame</span></div><p>Earthy, savory, and just a little nutty.</p></section>
      </div>
      <section className="next-idea-card"><UtensilsCrossed aria-hidden="true" /><div><span className="section-kicker">Another direction</span><h2>Want something you can pick up instead?</h2><p>See a nearby option with a similar feel.</p></div><MapPin aria-hidden="true" /></section>
      <StepActions back="/preview/discover" next="/preview/swaps" nextLabel="Explore a swap" />
    </section>
  )
}

export function PreviewSwapsPage() {
  const swapOptions = [
    { value: 'tofu', title: 'Soba with tofu & greens', description: 'Still savory and cozy, with a little more protein.' },
    { value: 'crisp', title: 'Crispy tofu & sesame soba', description: 'More crunch, with the same warm noodle base.' },
    { value: 'greens', title: 'Extra greens & tofu', description: 'A brighter, more vegetable-forward version.' },
  ]
  const [swapOption, setSwapOption] = useState(swapOptions[0].value)
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null)
  const selectedSwap = swapOptions.find((option) => option.value === swapOption) ?? swapOptions[0]

  return (
    <section className="preview-page preview-page--swaps">
      <header className="swap-toolbar"><div><span className="section-kicker">Swap options</span><h1>Change one thing</h1></div><label>Change swap option<select value={swapOption} onChange={(event) => setSwapOption(event.target.value)}>{swapOptions.map((option) => <option key={option.value} value={option.value}>{option.title}</option>)}</select></label></header>
      <section className="swap-stage" aria-label="Meal swap preview">
        <div className="swap-meal-card"><img className="swap-meal-card__image" src={image2} alt="Mushroom noodles with bok choy" /><div><span className="section-kicker">Your starting point</span><h2>Miso mushroom noodles</h2><p>Rich, warm, and savory.</p></div></div>
        <div className="swap-meal-card swap-meal-card--accent is-active"><img className="swap-meal-card__image" src={image5} alt="Soba noodles with crispy tofu and greens" /><div><span className="section-kicker">Try this instead</span><h2>{selectedSwap.title}</h2><p>{selectedSwap.description}</p></div></div>
      </section>
      <div className="swap-feedback"><span>Does this swap work for you?</span><div><button type="button" className={feedback === 'up' ? 'is-selected' : ''} aria-pressed={feedback === 'up'} onClick={() => setFeedback('up')}><ThumbsUp aria-hidden="true" /> Yes</button><button type="button" className={feedback === 'down' ? 'is-selected' : ''} aria-pressed={feedback === 'down'} onClick={() => setFeedback('down')}><ThumbsDown aria-hidden="true" /> Not quite</button></div></div>
      <StepActions back="/preview/recommendation" next="/preview/remember" nextLabel="Save swap" />
    </section>
  )
}

export function PreviewRememberPage() {
  return (
    <section className="preview-page preview-page--remember">
      <header className="taste-replay-header"><div><span className="section-kicker">Taste replay</span><h1>Bring back a meal you loved.</h1></div><button type="button"><Heart aria-hidden="true" /> Saved</button></header>
      <section className="taste-replay-card">
        <img src={image6} alt="Crispy tofu rice bowl with greens and lime" />
        <div className="taste-replay-card__details"><span className="section-kicker">Your Tuesday favorite</span><h2>Crispy tofu rice bowl</h2><p>Sesame-glazed tofu, tender greens, jasmine rice, and lime.</p><div className="flavor-tags"><span>Crunchy</span><span>Savory</span><span>Bright</span><span>Weeknight-easy</span></div><div className="taste-replay-card__actions"><button type="button" className="preview-button">Make it again <ArrowRight aria-hidden="true" /></button><button type="button" className="recipe-button">Try a remix</button></div></div>
      </section>
      <section className="taste-note"><Sparkles aria-hidden="true" /><div><span className="section-kicker">What made it hit</span><p>The sesame-lime finish and crisp tofu are the parts worth repeating.</p></div><button type="button">Edit notes</button></section>
    </section>
  )
}
