import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type { Profile } from '../types/database'
import type { StudentLoginValues } from '../schemas/auth'

interface AuthState {
  session: Session | null
  profile: Profile | null
  loading: boolean
  error: string | null
  configured: boolean
  signIn: (email: string, password: string) => Promise<Profile>
  signInStudent: (credentials: StudentLoginValues) => Promise<Profile>
  requestPasswordReset: (email: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

function readableAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Email or password is incorrect.'
  if (/email not confirmed/i.test(message)) return 'Confirm your email before signing in.'
  return 'Sign-in failed. Please try again or contact your administrator.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)
  const [error, setError] = useState<string | null>(null)
  const profileRequest = useRef(0)

  const loadProfile = useCallback(async (nextSession: Session | null): Promise<Profile | null> => {
    const requestId = ++profileRequest.current
    setSession(nextSession)
    setProfile(null)
    setError(null)
    if (!nextSession || !supabase) {
      setLoading(false)
      return null
    }

    setLoading(true)
    try {
      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('id, full_name, role, is_active, created_at, updated_at')
        .eq('id', nextSession.user.id)
        .maybeSingle()
      if (requestId !== profileRequest.current) return null
      if (profileError) {
        setError('We could not load your account permissions. Please try again.')
        return null
      }
      if (!data || !data.is_active) {
        setError('This account is not active or has not been provisioned. Contact your administrator.')
        return null
      }
      setProfile(data)
      return data
    } catch {
      if (requestId === profileRequest.current) {
        setError('We could not load your account permissions. Check your connection and try again.')
      }
      return null
    } finally {
      if (requestId === profileRequest.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!supabase) return

    let active = true
    supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return
      if (sessionError) setError('Unable to verify your session. Please sign in again.')
      void loadProfile(data.session)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) void loadProfile(nextSession)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [loadProfile])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error('Supabase is not configured.')
    setError(null)
    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({ email, password })
      if (signInError) throw new Error(readableAuthError(signInError.message))
      if (!data.session) throw new Error('Sign-in failed. Please try again or contact your administrator.')
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('id, full_name, role, is_active, created_at, updated_at')
        .eq('id', data.session.user.id)
        .maybeSingle()
      if (profileError || !profileData || !profileData.is_active) {
        await supabase.auth.signOut()
        throw new Error('This account is not active or has not been provisioned. Contact your administrator.')
      }
      return profileData
    } catch (error) {
      if (error instanceof Error && (
        error.message.startsWith('Email or password')
        || error.message.startsWith('Confirm your email')
        || error.message.startsWith('This account is not active')
        || error.message.startsWith('Sign-in failed')
      )) throw error
      throw new Error('Sign-in failed. Check your connection or contact your administrator.')
    }
  }, [])

  const signInStudent = useCallback(async ({ roll_number, date_of_birth }: StudentLoginValues) => {
    if (!supabase) throw new Error('Supabase is not configured.')
    setError(null)
    try {
      const { data: tokenData, error: loginError } = await supabase.functions.invoke<{
        access_token: string
        refresh_token: string
      }>('student-roll-dob-login', {
        body: { roll_number, date_of_birth },
      })
      if (loginError || !tokenData?.access_token || !tokenData.refresh_token) {
        throw new Error('Unable to sign in. Check your details or try again later.')
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token,
      })
      if (sessionError || !sessionData.session) {
        throw new Error('Unable to sign in. Check your details or try again later.')
      }
      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('id, full_name, role, is_active, created_at, updated_at')
        .eq('id', sessionData.session.user.id)
        .maybeSingle()
      if (profileError || !profileData || !profileData.is_active || profileData.role !== 'student') {
        await supabase.auth.signOut()
        throw new Error('Unable to sign in. Check your details or try again later.')
      }
      return profileData
    } catch {
      await supabase.auth.signOut()
      throw new Error('Unable to sign in. Check your details or try again later.')
    }
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) throw new Error('Unable to sign out. Please try again.')
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    if (error) throw new Error('Password recovery could not be started. Verify the email address and try again.')
  }, [])

  const value = useMemo(() => ({
    session,
    profile,
    loading,
    error,
    configured: isSupabaseConfigured,
    signIn,
    signInStudent,
    requestPasswordReset,
    signOut,
  }), [session, profile, loading, error, signIn, signInStudent, requestPasswordReset, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider.')
  return context
}
