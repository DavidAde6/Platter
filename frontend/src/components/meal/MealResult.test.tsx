import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { counted, food, mealDetail, nutrientsOf, uncounted } from '../../test/meals'
import type { MealDetail } from '../../lib/mealLog'
import { MealResult } from './MealResult'

afterEach(cleanup)
const show = (change: Partial<MealDetail> = {}) => render(<MealResult meal={mealDetail(change)} eyebrow="Dec 26" photo={null} />)
const dropdown = () => screen.getByText('See each food').closest('details') as HTMLDetailsElement

describe('MealResult', () => {
  it('leads with the name, calories, range and macros, and keeps foods folded away', () => {
    show()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Jollof rice and grilled chicken')
    expect(screen.getByText('About 600 kcal')).toBeInTheDocument()
    expect(screen.getByText('Likely 480 to 720 kcal')).toBeInTheDocument()
    expect(screen.getByText('Early estimate')).toBeInTheDocument()
    expect(screen.getByText('Protein').nextSibling).toHaveTextContent('20 g')
    expect(dropdown().open).toBe(false)
    expect(screen.queryByText(/doesn’t include/)).not.toBeInTheDocument()
  })

  it('lists each food with its calories and grams', () => {
    show({ foods: [food('grilled chicken', { count: 2 }), food('jollof rice')] })
    const [chicken, rice] = within(dropdown()).getAllByRole('listitem', { hidden: true })
    expect(chicken).toHaveTextContent('2 in view')
    expect(chicken).toHaveTextContent('200 kcal')
    expect(rice).toHaveTextContent('about 205 g')
  })

  it('says beside the total which foods are missing, and why in the dropdown', () => {
    show({
      foods: [food('jollof rice'), food('egusi soup'), food('diced beef')],
      nutrition: { status: 'partial', total: nutrientsOf(400), excluded: ['egusi soup'],
        foods: [counted('jollof rice', 400, { match_status: 'substitute', usda_name: 'Rice pilaf' }), uncounted('egusi soup', 'no_match'), uncounted('diced beef', 'included')] },
    })
    expect(screen.getByText(/doesn’t include egusi soup/)).toBeInTheDocument()
    const [rice, soup, beef] = within(dropdown()).getAllByRole('listitem', { hidden: true })
    expect(rice).toHaveTextContent('closest match: Rice pilaf')
    expect(soup).toHaveTextContent(/no nutrition data.*Not in total/)
    expect(beef).toHaveTextContent('Already counted')
    expect(beef).not.toHaveTextContent('Not in total')
  })

  it.each([
    [{ nutrition: { status: 'unavailable', total: null, excluded: [], foods: [uncounted('a', 'unavailable'), uncounted('b', 'no_match')] } }, /problem on our side/],
    [{ nutrition: { status: 'unavailable', total: null, excluded: [], foods: [uncounted('a', 'no_match'), uncounted('b', 'no_match')] } }, /don’t have nutrition data/],
    [{ nutrition: null }, /before Platter estimated calories/],
    [{ nutrition: null, nutrition_ready: false }, /couldn’t check the photo/],
  ] as [Partial<MealDetail>, RegExp][])('explains missing calories and opens the foods (%#)', (change, message) => {
    show(change)
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(dropdown().open).toBe(true)
    expect(screen.queryByText('Early estimate')).not.toBeInTheDocument()
  })
})
