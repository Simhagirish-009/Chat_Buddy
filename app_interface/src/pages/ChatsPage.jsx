import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Form, ListGroup, Modal } from 'react-bootstrap'
import { Link, useNavigate } from 'react-router-dom'
import AvatarCircle from '../components/AvatarCircle'
import { getInitials, useAuth, useTheme } from '../context/appContext'
import api from '../services/api'
import {
  createChatSocket,
  joinConversationRoom,
  sendSocketMessage,
} from '../services/socket'

const DEMO_CHATS = [
  {
    id: 'demo-1',
    title: 'Product Team',
    is_group: true,
    color: '#8b7cf6',
    subtitle: 'Asha, Maya, Rahul, You',
    messages: [
      { id: 'm1', senderName: 'Asha', mine: false, body: 'Schema is final.', time: '10:38' },
      { id: 'm2', senderName: 'You', mine: true, body: 'Great. I added email next to phone number.', time: '10:40' },
      { id: 'm3', senderName: 'Asha', mine: false, body: 'Shipping the beta tonight', time: '10:42' },
    ],
  },
  {
    id: 'demo-2',
    title: 'Maya',
    is_group: false,
    color: '#16c963',
    subtitle: 'Direct chat',
    messages: [
      { id: 'm4', senderName: 'Maya', mine: false, body: 'Read receipts are live', time: '09:15' },
    ],
  },
]

const DEMO_USERS = [
  { id: 'u-asha', username: 'asha', display_name: 'Asha' },
  { id: 'u-rahul', username: 'rahul_k', display_name: 'Rahul K.' },
]

const COLORS = ['#8b7cf6', '#16c963', '#eab308', '#f59e0b', '#06b6d4']

function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function mapApiMessage(m, currentUserId) {
  return {
    id: m.id,
    senderName: m.sender?.display_name || m.sender?.username || 'User',
    mine: m.sender?.id === currentUserId,
    body: m.body,
    time: formatTime(m.created_at),
  }
}

function mapApiConversation(c, idx, currentUserId) {
  const others = c.members.filter((m) => m.id !== currentUserId)
  const title = c.title || others[0]?.display_name || others[0]?.username || 'Chat'
  return {
    id: c.id,
    title,
    is_group: c.is_group,
    color: COLORS[idx % COLORS.length],
    subtitle: c.is_group
      ? c.members.map((m) => m.display_name || m.username).join(', ')
      : `@${others[0]?.username || 'user'}`,
    lastPreview: c.last_message?.body || 'No messages yet',
    lastTime: formatTime(c.last_message?.created_at || c.created_at),
  }
}

const STATUS_META = {
  connected: { label: 'Live', cls: 'connected' },
  connecting: { label: 'Connecting', cls: 'connecting' },
  disconnected: { label: 'Offline', cls: 'disconnected' },
}

export default function ChatsPage() {
  const { user, isDemoMode, logout } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const [chats, setChats] = useState(() => (isDemoMode ? DEMO_CHATS : []))
  const [selectedId, setSelectedId] = useState(() => (isDemoMode ? DEMO_CHATS[0].id : null))
  const [messages, setMessages] = useState(() => (isDemoMode ? DEMO_CHATS[0].messages : []))
  const [search, setSearch] = useState('')
  const [draft, setDraft] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [showNewModal, setShowNewModal] = useState(false)
  const [availableUsers, setAvailableUsers] = useState([])
  const [socketStatus, setSocketStatus] = useState(() =>
    isDemoMode ? 'connected' : 'connecting'
  )
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)

  const endRef = useRef(null)
  const socketRef = useRef(null)
  const selectedIdRef = useRef(selectedId)
  const chatsRef = useRef(chats)
  const userIdRef = useRef(user?.id)

  useEffect(() => {
    selectedIdRef.current = selectedId
    chatsRef.current = chats
    userIdRef.current = user?.id
  }, [selectedId, chats, user?.id])

  const myName = user?.display_name || user?.username || 'You'

  const handleIncomingMessage = useCallback((msg) => {
    if (!msg?.id || !msg?.conversation) return
    const formatted = mapApiMessage(msg, userIdRef.current)

    if (msg.conversation === selectedIdRef.current) {
      setMessages((prev) =>
        prev.some((m) => m.id === formatted.id) ? prev : [...prev, formatted]
      )
    }

    setChats((prev) => {
      const idx = prev.findIndex((c) => c.id === msg.conversation)
      if (idx === -1) return prev
      const updated = {
        ...prev[idx],
        lastPreview: msg.body,
        lastTime: formatTime(msg.created_at),
      }
      return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)]
    })
  }, [])

  const fetchConversations = useCallback(async () => {
    if (isDemoMode) return
    const res = await api.get('/conversations/')
    const mapped = res.data.map((c, idx) => mapApiConversation(c, idx, userIdRef.current))
    setChats(mapped)
    if (mapped.length) setSelectedId((prev) => prev || mapped[0].id)
    if (socketRef.current?.connected) {
      mapped.forEach((c) => joinConversationRoom(socketRef.current, c.id))
    }
  }, [isDemoMode])

  useEffect(() => {
    fetchConversations()
  }, [fetchConversations, user?.id])

  useEffect(() => {
    if (isDemoMode || !user?.id) return

    const socket = createChatSocket({
      onStatusChange: setSocketStatus,
      onAuthFailure: () => navigate('/login'),
    })
    socketRef.current = socket

    socket.on('connect', () => {
      chatsRef.current.forEach((c) => joinConversationRoom(socket, c.id))
      if (selectedIdRef.current) {
        joinConversationRoom(socket, selectedIdRef.current)
      }
    })

    socket.on('new_message', handleIncomingMessage)

    socket.on('conversation_updated', (payload) => {
      const convId = payload?.conversation_id
      if (!convId) return
      const exists = chatsRef.current.some((c) => c.id === convId)
      if (!exists) {
        fetchConversations()
      } else if (payload.last_message) {
        handleIncomingMessage(payload.last_message)
      }
    })

    return () => {
      socket.disconnect()
      socketRef.current = null
      setSocketStatus('disconnected')
    }
  }, [isDemoMode, user?.id, navigate, handleIncomingMessage, fetchConversations])

  useEffect(() => {
    if (!selectedId || isDemoMode) return
    let active = true

    if (socketRef.current?.connected) {
      joinConversationRoom(socketRef.current, selectedId)
    }

    api.get(`/conversations/${selectedId}/messages/`).then((res) => {
      if (!active) return
      const history = res.data.map((m) => mapApiMessage(m, userIdRef.current))
      setMessages((prev) => {
        if (selectedIdRef.current !== selectedId) return prev
        const historyIds = new Set(history.map((m) => m.id))
        const pendingRealtime = prev.filter((m) => !historyIds.has(m.id))
        return [...history, ...pendingRealtime]
      })
    })

    return () => {
      active = false
    }
  }, [selectedId, isDemoMode, user?.id])

  const activeChat = useMemo(
    () => chats.find((c) => c.id === selectedId) || null,
    [chats, selectedId]
  )

  const displayedMessages = isDemoMode ? activeChat?.messages || [] : messages

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [displayedMessages.length])

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return chats
    return chats.filter((c) => c.title.toLowerCase().includes(q))
  }, [chats, search])

  const handleSend = async (e) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text || !activeChat || sending) return

    if (isDemoMode) {
      setDraft('')
      const newMsg = {
        id: `m-${Date.now()}`,
        senderName: 'You',
        mine: true,
        body: text,
        time: formatTime(new Date().toISOString()),
      }
      setChats((prev) =>
        prev.map((c) =>
          c.id === activeChat.id ? { ...c, messages: [...c.messages, newMsg] } : c
        )
      )
      return
    }

    setSending(true)
    setSendError(null)
    try {
      const ack = await sendSocketMessage(socketRef.current, activeChat.id, text)
      if (ack?.ok && ack.message) {
        setDraft('')
        handleIncomingMessage(ack.message)
      } else {
        setSendError(ack?.error || 'Failed to send message via ASGI.')
        if (socketRef.current && !socketRef.current.connected) {
          socketRef.current.connect()
        }
      }
    } finally {
      setSending(false)
    }
  }

  const openNewChat = async () => {
    setShowNewModal(true)
    if (isDemoMode) {
      setAvailableUsers(DEMO_USERS)
    } else {
      const res = await api.get('/users/')
      setAvailableUsers(res.data)
    }
  }

  const startChatWith = async (targetUser) => {
    setShowNewModal(false)
    if (isDemoMode) {
      const newChat = {
        id: `demo-${Date.now()}`,
        title: targetUser.display_name || targetUser.username,
        is_group: false,
        color: COLORS[chats.length % COLORS.length],
        subtitle: `@${targetUser.username}`,
        messages: [],
      }
      setChats((prev) => [newChat, ...prev])
      setSelectedId(newChat.id)
      setMobileOpen(true)
      return
    }

    const res = await api.post('/conversations/', { member_ids: [targetUser.id] })
    const c = res.data
    const created = {
      id: c.id,
      title: targetUser.display_name || targetUser.username,
      is_group: c.is_group,
      color: COLORS[chats.length % COLORS.length],
      subtitle: `@${targetUser.username}`,
      lastPreview: 'No messages yet',
      lastTime: formatTime(c.created_at),
    }
    setChats((prev) => (prev.some((x) => x.id === c.id) ? prev : [created, ...prev]))
    setSelectedId(c.id)
    setSendError(null)
    setMobileOpen(true)
    if (socketRef.current?.connected) {
      joinConversationRoom(socketRef.current, c.id)
    }
  }

  return (
    <div className="cb-chat-layout">
      <aside className={`cb-sidebar ${mobileOpen ? 'd-none d-md-flex' : 'd-flex'}`}>
        <div className="cb-sidebar-header">
          <div className="d-flex align-items-center gap-2">
            <Link to="/profile" className="text-decoration-none" title="Profile">
              <AvatarCircle initials={getInitials(myName)} size={38} />
            </Link>
            <h1 className="h5 fw-bold mb-0">Chats</h1>
            {!isDemoMode && (
              <span
                className={`cb-status-pill ${STATUS_META[socketStatus]?.cls || 'connecting'}`}
                title={`ASGI Socket status: ${STATUS_META[socketStatus]?.label || socketStatus}`}
              >
                <span className="cb-status-dot" />
                {STATUS_META[socketStatus]?.label || socketStatus}
              </span>
            )}
          </div>

          <div className="d-flex align-items-center gap-1">
            <Button size="sm" variant="link" className="text-body p-1" onClick={openNewChat} title="New chat">
              <i className="bi bi-pencil-square fs-5" />
            </Button>
            <Button size="sm" variant="link" className="text-body p-1" onClick={toggleTheme} title="Toggle theme">
              <i className={`bi ${theme === 'light' ? 'bi-moon-stars-fill' : 'bi-sun-fill'} fs-5`} />
            </Button>
            <Button
              size="sm"
              variant="link"
              className="text-body p-1"
              title="Sign out"
              onClick={async () => {
                socketRef.current?.disconnect()
                await logout()
                navigate('/login')
              }}
            >
              <i className="bi bi-box-arrow-right fs-5" />
            </Button>
          </div>
        </div>

        <div className="p-2 border-bottom">
          <Form.Control
            type="search"
            placeholder="Search or start a new chat"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="cb-pill-input"
          />
        </div>

        <div className="flex-grow-1 overflow-auto">
          {filteredChats.map((chat) => {
            const last = chat.messages?.[chat.messages.length - 1]
            const preview = last ? last.body : chat.lastPreview || 'No messages yet'
            const time = last ? last.time : chat.lastTime || ''
            return (
              <div
                key={chat.id}
                onClick={() => {
                  setSelectedId(chat.id)
                  setSendError(null)
                  setMobileOpen(true)
                }}
                className={`cb-conv-item ${activeChat?.id === chat.id ? 'active' : ''}`}
              >
                <AvatarCircle initials={getInitials(chat.title)} color={chat.color} size={42} />
                <div className="flex-grow-1 min-w-0">
                  <div className="d-flex justify-content-between">
                    <span className="fw-semibold text-truncate">{chat.title}</span>
                    <small className="text-body-secondary">{time}</small>
                  </div>
                  <small className="text-body-secondary text-truncate d-block">
                    {preview}
                  </small>
                </div>
              </div>
            )
          })}
        </div>
      </aside>

      <section className={`cb-thread ${mobileOpen ? 'd-flex' : 'd-none d-md-flex'}`}>
        {activeChat ? (
          <>
            <header className="cb-thread-header">
              <div className="d-flex align-items-center gap-2">
                <Button
                  size="sm"
                  variant="link"
                  className="text-body p-0 d-md-none"
                  onClick={() => setMobileOpen(false)}
                >
                  <i className="bi bi-arrow-left fs-5" />
                </Button>
                <AvatarCircle
                  initials={getInitials(activeChat.title)}
                  color={activeChat.color}
                  size={40}
                />
                <div>
                  <div className="fw-bold">{activeChat.title}</div>
                  <small className="text-body-secondary">{activeChat.subtitle}</small>
                </div>
              </div>
            </header>

            <div className="cb-messages">
              <span className="cb-date-pill">Today</span>
              {displayedMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`cb-bubble ${msg.mine ? 'outgoing' : 'incoming'}`}
                >
                  {!msg.mine && activeChat.is_group && (
                    <div
                      className="fw-semibold small mb-1"
                      style={{ color: 'var(--cb-sender-accent)' }}
                    >
                      {msg.senderName}
                    </div>
                  )}
                  <div>{msg.body}</div>
                  <div className="text-end" style={{ fontSize: '0.72rem', opacity: 0.7 }}>
                    {msg.time}
                  </div>
                </div>
              ))}
              <div ref={endRef} />
            </div>

            <footer className="cb-composer">
              {sendError && (
                <div className="text-danger small mb-2 d-flex align-items-center justify-content-between">
                  <span>{sendError}</span>
                  <button
                    type="button"
                    className="btn-close btn-close-sm"
                    aria-label="Dismiss error"
                    onClick={() => setSendError(null)}
                  />
                </div>
              )}
              <Form onSubmit={handleSend} className="d-flex align-items-center gap-2">
                <Form.Control
                  placeholder="Type a message"
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    if (sendError) setSendError(null)
                  }}
                  className="cb-pill-input flex-grow-1"
                />
                <Button
                  type="submit"
                  className="cb-send-btn"
                  aria-label="Send"
                  disabled={sending || !draft.trim()}
                >
                  <i className="bi bi-chevron-right" />
                </Button>
              </Form>
            </footer>
          </>
        ) : (
          <div className="m-auto text-center text-body-secondary p-4">
            <p className="mb-2">No chat selected.</p>
            <Button size="sm" onClick={openNewChat}>Start a Chat</Button>
          </div>
        )}
      </section>

      <Modal show={showNewModal} onHide={() => setShowNewModal(false)} centered>
        <Modal.Header closeButton>
          <Modal.Title className="fs-6 fw-bold">Start a New Chat</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <ListGroup variant="flush">
            {availableUsers.map((u) => (
              <ListGroup.Item
                key={u.id}
                action
                onClick={() => startChatWith(u)}
                className="d-flex align-items-center gap-3"
              >
                <AvatarCircle initials={getInitials(u.display_name || u.username)} size={36} />
                <div>
                  <div className="fw-semibold">{u.display_name || u.username}</div>
                  <small className="text-body-secondary">@{u.username}</small>
                </div>
              </ListGroup.Item>
            ))}
            {availableUsers.length === 0 && (
              <p className="text-body-secondary small text-center mb-0">
                No other registered users found yet.
              </p>
            )}
          </ListGroup>
        </Modal.Body>
      </Modal>
    </div>
  )
}
