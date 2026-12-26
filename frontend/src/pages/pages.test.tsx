import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MealDetail } from '../lib/mealLog'
import { food, mealDetail } from '../test/meals'
import { Log } from './Log'
import { MealPage } from './MealPage'
import { Scan } from './Scan'

vi.mock('../lib/auth', () => ({ getApiBaseUrl: () => 'http://api', getStoredToken: () => 'token' }))

type Reply = [status: number, body: unknown]
let replies: Record<string, Reply[]>

/** Each path answers from its list in order, repeating the last one. */
const serve = (next: Record<string, Reply[]>) => { replies = next }
beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const list = replies[url.replace('http://api', '')]
    const [status, body] = list.length > 1 ? list.shift()! : list[0]
    return new Response(JSON.stringify(body), { status })
  }))
  URL.createObjectURL = () => 'blob:photo'
  URL.revokeObjectURL = () => undefined
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/scan" element={<Scan />} /><Route path="/log" element={<Log />} /><Route path="/log/:mealId" element={<MealPage />} />
</Routes></MemoryRouter>)
const failed: Partial<MealDetail> = { meal_id: 8, status: 'rejected', rejection_reason: 'Too dark. Turn on a light.', foods: [], food_labels: [], food_analysis_status: 'not_applicable', nutrition: null, nutrition_ready: false }

describe('Scan', () => {
  const choose = () => fireEvent.change(screen.getByLabelText('Meal photo'), { target: { files: [new File(['x'], 'meal.jpg', { type: 'image/jpeg' })] } })

  it('goes from photo to result, says it was saved, and starts over', async () => {
    serve({ '/api/upload': [[200, { meal_id: 7 }]], '/api/meals/7': [[200, mealDetail()]] })
    open('/scan')
    choose()
    expect(screen.getByRole('status')).toHaveTextContent(/sending your photo/i)
    expect(await screen.findByText('About 600 kcal')).toBeInTheDocument()
    expect(screen.getByText('Saved to your Logs')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View in Logs' })).toHaveAttribute('href', '/log')
    fireEvent.click(screen.getByRole('button', { name: 'Scan another meal' }))
    expect(screen.getByRole('button', { name: /choose a meal photo/i })).toBeInTheDocument()
  })

  it.each<[string, Record<string, Reply[]>, RegExp]>([
    ['a rejected photo', { '/api/upload': [[200, { meal_id: 8 }]], '/api/meals/8': [[200, mealDetail(failed)]] }, /Too dark/],
    ['no foods', { '/api/upload': [[200, { meal_id: 7 }]], '/api/meals/7': [[200, mealDetail({ foods: [], food_analysis_status: 'unavailable' })]] }, /couldn’t confidently identify/],
    ['a server failure', { '/api/upload': [[503, { detail: 'We couldn’t save your photo.' }]] }, /couldn’t save your photo/],
    ['a lost result', { '/api/upload': [[200, { meal_id: 7 }]], '/api/meals/7': [[500, {}]] }, /photo was saved.*Open Logs/],
  ])('explains %s', async (_name, next, message) => {
    serve(next)
    open('/scan')
    choose()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })
})

describe('Log', () => {
  it('shows calories or says why there are none, and links to each meal', async () => {
    const older = mealDetail({ meal_id: 9, foods: [food('fried egg')], nutrition: null })
    serve({ '/api/meals': [[200, [mealDetail(), older, mealDetail(failed)]]] })
    open('/log')
    expect(screen.getByRole('status')).toHaveTextContent('Loading your meals')
    const cards = await screen.findAllByRole('link')
    expect(cards.map((card) => card.getAttribute('href'))).toEqual(['/log/7', '/log/9', '/log/8'])
    expect(cards[0]).toHaveTextContent('About 600 kcal')
    expect(cards[1]).toHaveTextContent('No calorie estimate')
    expect(cards[2]).toHaveTextContent(/No result.*Too dark/)
    fireEvent.click(screen.getByRole('button', { name: 'Hide failed scans' }))
    expect(screen.getAllByRole('link')).toHaveLength(2)
    expect(screen.getByRole('status')).toHaveTextContent('Showing 2 of 3 meals')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'pizza' } })
    expect(screen.getByRole('status')).toHaveTextContent('No meals match “pizza”.')
    fireEvent.click(screen.getByRole('button', { name: 'Show all meals' }))
    expect(screen.getAllByRole('link')).toHaveLength(3)
  })

  it('explains a failure and can try again', async () => {
    serve({ '/api/meals': [[500, {}], [200, []]] })
    open('/log')
    expect(await screen.findByRole('alert')).toHaveTextContent(/our side/)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/No meals yet/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('MealPage', () => {
  it('shows a saved meal like a new scan', async () => {
    serve({ '/api/meals/7': [[200, mealDetail()]] })
    open('/log/7')
    expect(screen.getByRole('status')).toHaveTextContent('Loading your meal')
    expect(await screen.findByText('About 600 kcal')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to Logs' })).toHaveAttribute('href', '/log')
  })

  it('explains a failed meal and offers a new scan', async () => {
    serve({ '/api/meals/8': [[200, mealDetail(failed)]] })
    open('/log/8')
    expect(await screen.findByText('Too dark. Turn on a light.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Scan again' })).toHaveAttribute('href', '/scan')
  })

  it('lets someone check a meal that is still being analyzed', async () => {
    const running = mealDetail({ status: 'processing', created_at: new Date().toISOString(), foods: [], food_labels: [], nutrition: null })
    serve({ '/api/meals/7': [[200, running], [200, mealDetail()]] })
    open('/log/7')
    expect(await screen.findByText(/still analyzing/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText('About 600 kcal')).toBeInTheDocument()
  })

  it('explains a missing meal and a broken link', async () => {
    serve({ '/api/meals/99': [[404, { detail: 'Meal not found' }]] })
    open('/log/99')
    expect(await screen.findByRole('alert')).toHaveTextContent('Meal not found')
    cleanup()
    open('/log/abc')
    expect(screen.getByRole('alert')).toHaveTextContent(/couldn’t find that meal/)
  })
})
