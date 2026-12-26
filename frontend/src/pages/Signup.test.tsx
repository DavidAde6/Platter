import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchSignupsOpen } from '../lib/auth'
import { Signup } from './Signup'

vi.mock('../lib/auth', () => ({ fetchSignupsOpen: vi.fn() }))
vi.mock('../context/useAuth', () => ({ useAuth: () => ({ signup: vi.fn() }) }))
afterEach(cleanup)

const open = () => render(<MemoryRouter><Signup /></MemoryRouter>)

describe('Signup', () => {
  it('says sign-ups are closed instead of showing the form', async () => {
    vi.mocked(fetchSignupsOpen).mockResolvedValue(false)
    open()
    expect(screen.getByRole('status')).toHaveTextContent(/checking/i)
    expect(await screen.findByText(/sign-ups are closed for now/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /create account/i })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login')
  })

  it.each([['open', () => Promise.resolve(true)], ['unknown', () => Promise.reject(new Error('offline'))]])('shows the form when the answer is %s', async (_name, answer) => {
    vi.mocked(fetchSignupsOpen).mockImplementation(answer)
    open()
    expect(await screen.findByRole('button', { name: /create account/i })).toBeInTheDocument()
  })
})
