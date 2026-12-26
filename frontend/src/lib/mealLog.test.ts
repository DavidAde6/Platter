import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeFood, fetchMealLog, mealApiItemToLogItem, uploadMealImage, type MealApiItem } from './mealLog'

vi.mock('./auth', () => ({ getApiBaseUrl: () => 'http://api', getStoredToken: () => 'token' }))

const photo = new File(['x'], 'meal.jpg', { type: 'image/jpeg' })
const respond = (status: number, body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })))

afterEach(() => vi.unstubAllGlobals())

describe('request failures', () => {
  it('passes on the API’s own explanation', async () => {
    respond(400, JSON.stringify({ detail: 'Too dark.' }))
    await expect(uploadMealImage(photo)).rejects.toThrow('Too dark.')
  })

  it.each([
    [401, '{"detail":"Invalid or expired token"}', /sign in again/i],
    [413, '<html>', /over 15 MB/],
    [504, '<html>', /too long/],
    [500, '<html>', /our side/],
  ])('explains a %i', async (status, body, message) => {
    respond(status, body)
    await expect(uploadMealImage(photo)).rejects.toThrow(message)
  })

  it('explains a lost connection', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(fetchMealLog()).rejects.toThrow(/internet connection/)
  })

  it('stops an oversized photo before uploading it', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const big = new File(['x'], 'big.jpg')
    Object.defineProperty(big, 'size', { value: 16 * 1024 * 1024 })
    await expect(uploadMealImage(big)).rejects.toThrow(/over 15 MB/)
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('describeFood', () => {
  const food = { label: 'fried chicken', possible_types: ['fried fish', 'fried tofu'], possible_preparations: ['fried'], count: 1, confidence: 0.9 }

  it.each([
    [{}, 'likely'],
    [{ count: 4 }, '4 in view, likely'],
    [{ confidence: 0.6 }, 'could also be fried fish'],
    [{ confidence: 0.6, possible_types: [] }, 'possible'],
    [{ confidence: 0.3, possible_types: [], count: null }, 'uncertain'],
  ])('%o reads "%s"', (change, text) => expect(describeFood({ ...food, ...change })).toBe(text))
})

describe('meal log problems', () => {
  const meal: MealApiItem = {
    meal_id: 1, image_url: null, thumbnail_url: null, status: 'completed', created_at: new Date().toISOString(),
    image_format: 'JPEG', rejection_reason: null, nutrition_ready: true, food_analysis_status: 'available', food_labels: ['rice'],
  }
  const problem = (change: Partial<MealApiItem>) => mealApiItemToLogItem({ ...meal, ...change }).problem

  it('is empty when foods were found', () => expect(problem({})).toBeNull())
  it('shows the rejection reason', () => expect(problem({ status: 'rejected', rejection_reason: 'Too dark.' })).toBe('Too dark.'))
  it('explains a photo that was never saved', () => expect(problem({ status: 'rejected' })).toMatch(/couldn't be saved/))
  it('separates a running analysis from one that died', () => {
    expect(problem({ status: 'processing' })).toMatch(/still analyzing/i)
    expect(problem({ status: 'processing', created_at: '2026-01-01T00:00:00Z' })).toMatch(/scan it again/)
  })
  it('explains missing food names', () => expect(problem({ food_analysis_status: 'unavailable' })).toMatch(/couldn't name/))
})
