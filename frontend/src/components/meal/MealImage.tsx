import { useEffect, useState } from 'react'
import { ImageIcon, ImageOff } from 'lucide-react'
import { fetchMealImageObjectUrl } from '../../lib/mealLog'

/** A saved meal photo. Says whether it is still loading or could not be loaded. */
export function MealImage({ path, alt, className, placeholderClassName }: {
  path: string | null
  alt: string
  className?: string
  placeholderClassName: string
}) {
  const [loaded, setLoaded] = useState<{ path: string; src: string | null } | null>(null)
  useEffect(() => {
    if (!path) return
    let active = true
    let objectUrl: string | null = null
    fetchMealImageObjectUrl(path).then((url) => {
      if (active) { objectUrl = url; setLoaded({ path, src: url }) } else URL.revokeObjectURL(url)
    }).catch(() => { if (active) setLoaded({ path, src: null }) })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [path])

  const current = loaded?.path === path ? loaded : null
  if (current?.src) return <img className={className} src={current.src} alt={alt} />
  const loading = path !== null && !current
  return <div className={placeholderClassName}>
    {loading ? <ImageIcon aria-hidden="true" /> : <ImageOff aria-hidden="true" />}
    <small>{loading ? 'Loading photo…' : 'Photo unavailable'}</small>
  </div>
}
