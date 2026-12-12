import { useCallback, useEffect, useState } from 'react'
import api, { clearAuthTokens, getAccessToken, setAuthTokens } from '../services/api'
import { AuthContext } from './appContext'

const DEMO_USER = {
  id: 'user-you',
  username: 'gourav_s',
  display_name: 'Gourav Sharma',
  email: 'gourav@chatbuddy.dev',
  phone_number: '+91 98765 43210',
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('chat_buddy_user')
    return saved ? JSON.parse(saved) : null
  })
  const [loading, setLoading] = useState(() => {
    const token = getAccessToken()
    return Boolean(token && token !== 'demo-access-token')
  })

  const saveUser = useCallback((nextUser) => {
    setUser(nextUser)
    if (nextUser) {
      localStorage.setItem('chat_buddy_user', JSON.stringify(nextUser))
    } else {
      localStorage.removeItem('chat_buddy_user')
    }
  }, [])

  useEffect(() => {
    const token = getAccessToken()
    if (!token || token === 'demo-access-token') return

    api
      .get('/auth/me/')
      .then((res) => saveUser(res.data))
      .catch(() => {
        clearAuthTokens()
        saveUser(null)
      })
      .finally(() => setLoading(false))
  }, [saveUser])

  const login = async (identifier, password) => {
    const res = await api.post('/auth/login/', { identifier, password })
    setAuthTokens(res.data.access, res.data.refresh)
    saveUser(res.data.user)
    return res.data.user
  }

  const register = async (payload) => {
    const res = await api.post('/auth/register/', payload)
    setAuthTokens(res.data.access, res.data.refresh)
    saveUser(res.data.user)
    return res.data.user
  }

  const loginDemo = () => {
    setAuthTokens('demo-access-token', 'demo-refresh-token')
    saveUser(DEMO_USER)
  }

  const updateProfile = async (updates) => {
    const token = getAccessToken()
    if (token && token !== 'demo-access-token') {
      const res = await api.patch('/auth/me/', updates)
      saveUser(res.data)
      return res.data
    }
    const next = { ...(user || DEMO_USER), ...updates }
    saveUser(next)
    return next
  }

  const logout = async () => {
    const refresh = localStorage.getItem('refresh_token')
    const access = getAccessToken()
    if (refresh && access && access !== 'demo-access-token') {
      try {
        await api.post('/auth/logout/', { refresh })
      } catch {
        // Ignore network errors during local logout
      }
    }
    clearAuthTokens()
    saveUser(null)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(getAccessToken()),
        isDemoMode: getAccessToken() === 'demo-access-token',
        login,
        register,
        loginDemo,
        updateProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
