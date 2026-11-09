import { createContext } from 'react'
import type { User } from '../lib/auth'

export interface AuthContextValue {
  user: User | null
  token: string | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  signup: (name: string, email: string, password: string, dailyCaloricTarget?: number | null) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
  updateProfile: (payload: {
    user_name?: string
    daily_caloric_target?: number | null
    password?: string
  }) => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)
