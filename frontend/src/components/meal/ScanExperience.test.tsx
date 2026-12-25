import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ScanExperience } from './ScanExperience'

const selectFile = vi.fn()

afterEach(cleanup)

describe('ScanExperience', () => {
  it('keeps result content hidden while analysing', () => {
    render(<ScanExperience phase="analysing" imageUrl="meal.jpg" onSelectFile={selectFile} />)

    expect(screen.getByRole('status')).toHaveTextContent(/looking for the foods/i)
    expect(screen.queryByText('On your plate')).not.toBeInTheDocument()
    expect(screen.queryByText(/estimated nutrition/i)).not.toBeInTheDocument()
  })

  it('renders food and nutrition only for a completed result', () => {
    render(
      <ScanExperience
        phase="complete"
        imageUrl="meal.jpg"
        onSelectFile={selectFile}
        foods={[{ label: 'Roasted squash', detail: 'likely' }]}
        nutrition={{
          status: 'available',
          energyKcal: { min: 520, max: 680 },
          proteinG: { min: 18, max: 25 },
          carbohydrateG: { min: 65, max: 82 },
          fatG: { min: 19, max: 28 },
        }}
      />,
    )

    expect(screen.getByText('On your plate')).toBeInTheDocument()
    expect(screen.getByText('Roasted squash')).toBeInTheDocument()
    expect(screen.getByText('520–680 kcal')).toBeInTheDocument()
  })

  it('shows a recovery action for terminal failures', () => {
    const retry = vi.fn()
    render(<ScanExperience phase="error" imageUrl="meal.jpg" errorMessage="Network request failed" onSelectFile={selectFile} onRetry={retry} />)

    expect(screen.getByText('Network request failed')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /try another photo/i }))
    expect(retry).toHaveBeenCalledOnce()
    expect(screen.queryByText('On your plate')).not.toBeInTheDocument()
  })

  it('lets someone start a new scan after a completed result', () => {
    const retry = vi.fn()
    render(<ScanExperience phase="complete" imageUrl="meal.jpg" onSelectFile={selectFile} onRetry={retry} />)

    fireEvent.click(screen.getByRole('button', { name: /rescan/i }))
    expect(retry).toHaveBeenCalledOnce()
  })
})
