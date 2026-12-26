import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mealDetail } from '../../test/meals'
import { ScanExperience } from './ScanExperience'

const selectFile = vi.fn()

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('ScanExperience', () => {
  it('says what is happening while the scan runs, and when it is slow', () => {
    vi.useFakeTimers()
    render(<ScanExperience phase="analysing" imageUrl="meal.jpg" onSelectFile={selectFile} />)
    const status = screen.getByRole('status')
    const after = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000))

    expect(status).toHaveTextContent(/sending your photo.*10 to 20 seconds/i)
    after(2)
    expect(status).toHaveTextContent(/checking your photo/i)
    after(6)
    expect(status).toHaveTextContent(/finding the foods/i)
    after(4)
    expect(status).toHaveTextContent(/estimating portions/i)
    after(13)
    expect(status).toHaveTextContent(/longer than usual, but it hasn’t failed/i)
    after(25)
    expect(status).toHaveTextContent(/unusually slow/i)
  })

  it('says so when the browser cannot show the photo', () => {
    render(<ScanExperience phase="analysing" imageUrl="meal.heic" onSelectFile={selectFile} />)
    fireEvent.error(screen.getByAltText('Your meal'))
    expect(screen.getByText(/can’t preview it, but that doesn’t affect the scan/)).toBeInTheDocument()
  })

  it('shows the result and its actions when complete', () => {
    render(<ScanExperience phase="complete" imageUrl="meal.jpg" meal={mealDetail()} onSelectFile={selectFile} actions={<button>Scan another meal</button>} />)
    expect(screen.getByText('About 600 kcal')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Scan another meal' })).toBeInTheDocument()
  })

  it.each(['error', 'rejected', 'unavailable'] as const)('explains a scan that ended in "%s" and offers another try', (phase) => {
    const retry = vi.fn()
    render(<ScanExperience phase={phase} imageUrl="meal.jpg" errorMessage="Too dark." onSelectFile={selectFile} onRetry={retry} />)

    expect(screen.getByRole('alert')).toHaveTextContent('Too dark.')
    fireEvent.click(screen.getByRole('button', { name: /try another photo/i }))
    expect(retry).toHaveBeenCalledOnce()
  })
})
