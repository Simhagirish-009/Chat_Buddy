import { io } from 'socket.io-client'
import { getAccessToken, getSocketBaseUrl, refreshAccessToken } from './api'

const ACK_TIMEOUT_MS = 8000

export function createChatSocket({ onStatusChange, onAuthFailure } = {}) {
  const socket = io(getSocketBaseUrl(), {
    auth: (cb) => {
      cb({ token: getAccessToken() || '' })
    },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  })

  let refreshing = false

  onStatusChange?.('connecting')

  socket.on('connect', () => {
    refreshing = false
    onStatusChange?.('connected')
  })

  socket.on('disconnect', () => {
    onStatusChange?.('disconnected')
  })

  socket.io.on('reconnect_attempt', () => {
    onStatusChange?.('connecting')
  })

  socket.on('connect_error', async (err) => {
    onStatusChange?.('disconnected')
    const msg = String(err?.message || '').toLowerCase()
    if (msg.includes('authentication') && !refreshing) {
      refreshing = true
      try {
        await refreshAccessToken()
        socket.connect()
      } catch {
        onAuthFailure?.()
      } finally {
        refreshing = false
      }
    }
  })

  return socket
}

export function joinConversationRoom(socket, conversationId) {
  if (!socket?.connected || !conversationId) return Promise.resolve({ ok: false })
  return new Promise((resolve) => {
    socket.timeout(ACK_TIMEOUT_MS).emit(
      'join_conversation',
      { conversation_id: conversationId },
      (err, res) => {
        if (err) {
          resolve({ ok: false, error: 'Timed out joining conversation.' })
          return
        }
        resolve(res || { ok: true })
      }
    )
  })
}

export function sendSocketMessage(socket, conversationId, body) {
  if (!socket?.connected) {
    return Promise.resolve({
      ok: false,
      error: 'Not connected to the ASGI server. Reconnecting...',
    })
  }
  return new Promise((resolve) => {
    socket.timeout(ACK_TIMEOUT_MS).emit(
      'send_message',
      { conversation_id: conversationId, body },
      (err, res) => {
        if (err) {
          resolve({
            ok: false,
            error: 'Message delivery timed out. Please try again.',
          })
          return
        }
        resolve(res || { ok: false, error: 'No response from ASGI server.' })
      }
    )
  })
}

export function toggleSocketReaction(socket, messageId, emoji) {
  if (!socket?.connected) {
    return Promise.resolve({
      ok: false,
      error: 'Not connected to the ASGI server.',
    })
  }
  return new Promise((resolve) => {
    socket.timeout(ACK_TIMEOUT_MS).emit(
      'toggle_reaction',
      { message_id: messageId, emoji },
      (err, res) => {
        if (err) {
          resolve({ ok: false, error: 'Reaction update timed out.' })
          return
        }
        resolve(res || { ok: false, error: 'No response from ASGI server.' })
      }
    )
  })
}
