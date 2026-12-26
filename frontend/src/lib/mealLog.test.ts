import { afterEach, describe, expect, it, vi } from 'vitest'
import { describeFood, fetchMealLog, mealApiItemToLogItem, mealName, uploadMealImage, type MealApiItem } from './mealLog'
import { counted, nutrientsOf, uncounted } from '../test/meals'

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
    [{}, null],
    [{ count: 4 }, '4 in view'],
    [{ count: 4, confidence: 0.6 }, '4 in view. Could also be fried fish'],
    [{ confidence: 0.6 }, 'Could also be fried fish'],
    [{ confidence: 0.3, possible_types: [], count: null }, 'We’re not fully sure about this one'],
  ])('%o reads "%s"', (change, text) => expect(describeFood({ ...food, ...change })).toBe(text))
})

describe('mealName', () => {
  it.each([
    [[], null],
    [['glazed donut'], 'Glazed donut'],
    [['glazed donut', 'glazed donut'], 'Glazed donut'],
    [['rice', 'beans'], 'Rice and beans'],
    [['rice', 'beans', 'plantain', 'egg'], 'Rice, beans and 2 more'],
  ])('%o reads "%s"', (labels, text) => expect(mealName(labels, null)).toBe(text))

  it('puts the most calories first and skips parts of another food', () => {
    const foods = [counted('lettuce', 10), uncounted('dressing', 'included'), counted('fried chicken', 400)]
    expect(mealName(['lettuce', 'dressing', 'fried chicken'], { status: 'available', total: nutrientsOf(410), foods, excluded: [] })).toBe('Fried chicken and lettuce')
  })
})

describe('meal log problems', () => {
  const meal: MealApiItem = {
    meal_id: 1, image_url: null, thumbnail_url: null, status: 'completed', created_at: new Date().toISOString(),
    image_format: 'JPEG', rejection_reason: null, nutrition_ready: true, food_analysis_status: 'available', food_labels: ['rice'], nutrition: null,
  }
  const problem = (change: Partial<MealApiItem>) => mealApiItemToLogItem({ ...meal, ...change }).problem

  it('is empty when foods were found', () => expect(problem({})).toBeNull())
  it('shows calories only when there is a total', () => {
    const calories = (nutrition: MealApiItem['nutrition']) => mealApiItemToLogItem({ ...meal, nutrition }).calories
    expect(calories(null)).toBeNull()
    expect(calories({ status: 'unavailable', total: null, foods: [], excluded: ['egusi soup'] })).toBeNull()
    expect(calories({ status: 'available', total: nutrientsOf(281), foods: [], excluded: [] })).toBe('About 280 kcal')
    expect(calories({ status: 'partial', total: nutrientsOf(281), foods: [], excluded: ['egusi soup'] })).toBe('About 280 kcal')
  })
  it('shows the rejection reason', () => expect(problem({ status: 'rejected', rejection_reason: 'Too dark.' })).toBe('Too dark.'))
  it('explains a photo that was never saved', () => expect(problem({ status: 'rejected' })).toMatch(/couldn't be saved/))
  it('separates a running analysis from one that died', () => {
    expect(problem({ status: 'processing' })).toMatch(/still analyzing/i)
    expect(problem({ status: 'processing', created_at: '2026-01-01T00:00:00Z' })).toMatch(/scan it again/)
  })
  it('explains missing food names', () => expect(problem({ food_analysis_status: 'unavailable' })).toMatch(/couldn't name/))
})
