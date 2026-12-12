import axios from 'axios'

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api'

export const getSocketBaseUrl = () =>
  import.meta.env.VITE_SOCKET_URL || API_BASE_URL.replace(/\/api\/?$/, '')

export const getAccessToken = () => localStorage.getItem('access_token')
export const getRefreshToken = () => localStorage.getItem('refresh_token')

export const setAuthTokens = (access, refresh) => {
  if (access) localStorage.setItem('access_token', access)
  if (refresh) localStorage.setItem('refresh_token', refresh)
}

export const clearAuthTokens = () => {
  localStorage.removeItem('access_token')
  localStorage.removeItem('refresh_token')
}

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
})

api.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token && token !== 'demo-access-token') {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

let refreshPromise = null

export async function refreshAccessToken() {
  const refresh = getRefreshToken()
  if (!refresh || refresh === 'demo-refresh-token') {
    throw new Error('No refresh token available')
  }
  try {
    refreshPromise =
      refreshPromise ||
      axios.post(`${API_BASE_URL}/auth/token/refresh/`, { refresh })
    const res = await refreshPromise
    refreshPromise = null
    setAuthTokens(res.data.access, res.data.refresh)
    return res.data.access
  } catch (refreshError) {
    refreshPromise = null
    clearAuthTokens()
    localStorage.removeItem('chat_buddy_user')
    throw refreshError
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config
    const refresh = getRefreshToken()

    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      refresh &&
      refresh !== 'demo-refresh-token' &&
      !originalRequest.url?.includes('/auth/token/refresh/') &&
      !originalRequest.url?.includes('/auth/login/')
    ) {
      originalRequest._retry = true
      try {
        const access = await refreshAccessToken()
        originalRequest.headers.Authorization = `Bearer ${access}`
        return api(originalRequest)
      } catch (refreshError) {
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  }
)

export default api
