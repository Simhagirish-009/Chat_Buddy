import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button, Form, ListGroup, Modal } from 'react-bootstrap'
import { Link, useNavigate } from 'react-router-dom'
import AvatarCircle from '../components/AvatarCircle'
import EmojiPicker from '../components/EmojiPicker'
import {
  MediaLightboxModal,
  MessageAttachments,
  PendingAttachmentsTray,
} from '../components/MediaAttachments'
import { NotificationCenter, NotificationToasts } from '../components/NotificationCenter'
import { getInitials, useAuth, useTheme } from '../context/appContext'
import api, { sendMultimediaMessage } from '../services/api'
import { QUICK_REACTIONS } from '../services/emojis'
import {
  ACCEPTED_MEDIA_TYPES,
  classifyClientMediaType,
  formatMessagePreview,
  validateSelectedFiles,
} from '../services/media'
import {
  getNotificationPermission,
  loadNotificationPrefs,
  playNotificationSound,
  requestNotificationPermission,
  saveNotificationPrefs,
  showBrowserNotification,
} from '../services/notifications'
import {
  createChatSocket,
  joinConversationRoom,
  sendSocketMessage,
  toggleSocketReaction,
} from '../services/socket'

const DEMO_CHATS = [
  {
    id: 'demo-1',
    title: 'Product Team',
    is_group: true,
    color: '#8b7cf6',
    subtitle: 'Asha, Maya, Rahul, You',
    unreadCount: 0,
    messages: [
      {
        id: 'm1',
        senderName: 'Asha',
        mine: false,
        body: 'Schema is final.',
        time: '10:38',
        reactions: [{ emoji: '👍', count: 2, user_ids: ['u-maya', 'u-rahul'], users: ['Maya', 'Rahul K.'] }],
      },
      {
        id: 'm2',
        senderName: 'You',
        mine: true,
        body: 'Great. I added email next to phone number.',
        time: '10:40',
        reactions: [],
      },
      {
        id: 'm3',
        senderName: 'Asha',
        mine: false,
        body: 'Shipping the beta tonight 🚀',
        time: '10:42',
        reactions: [{ emoji: '🎉', count: 1, user_ids: ['user-you'], users: ['You'] }],
      },
    ],
  },
  {
    id: 'demo-2',
    title: 'Maya',
    is_group: false,
    color: '#16c963',
    subtitle: 'Direct chat',
    unreadCount: 1,
    messages: [
      {
        id: 'm4',
        senderName: 'Maya',
        mine: false,
        body: 'Read receipts & emoji reactions are live ✨',
        time: '09:15',
        reactions: [],
      },
    ],
  },
]

const DEMO_USERS = [
  { id: 'u-asha', username: 'asha', display_name: 'Asha' },
  { id: 'u-rahul', username: 'rahul_k', display_name: 'Rahul K.' },
]

const DEMO_INCOMING_SAMPLES = [
  { senderName: 'Maya', body: 'Hey! Did you check the new dark mode? 🌙✨' },
  { senderName: 'Asha', body: 'Deployment finished with zero errors! 🚀🎉' },
  { senderName: 'Rahul K.', body: 'Coffee break in 10 mins? ☕😄' },
]

const COLORS = ['#8b7cf6', '#16c963', '#eab308', '#f59e0b', '#06b6d4']

function isEmojiOnlyShort(text = '') {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > 14) return false
  try {
    const stripped = trimmed.replace(/\s+/g, '')
    const matches = stripped.match(/\p{Extended_Pictographic}/gu)
    if (!matches || matches.length === 0 || matches.length > 3) return false
    const leftover = stripped.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '')
    return leftover.length === 0
  } catch {
    return false
  }
}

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
    body: m.body || '',
    attachments: Array.isArray(m.attachments) ? m.attachments : [],
    time: formatTime(m.created_at),
    reactions: Array.isArray(m.reactions) ? m.reactions : [],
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
    lastPreview: c.last_message ? formatMessagePreview(c.last_message) : 'No messages yet',
    lastTime: formatTime(c.last_message?.created_at || c.created_at),
    unreadCount: 0,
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
  const [pendingFiles, setPendingFiles] = useState([])
  const [uploadProgress, setUploadProgress] = useState(null)
  const [isDragging, setIsDragging] = useState(false)
  const [previewAttachment, setPreviewAttachment] = useState(null)

  const [showComposerEmoji, setShowComposerEmoji] = useState(false)
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState(null)
  const [notifPrefs, setNotifPrefs] = useState(loadNotificationPrefs)
  const [desktopPermission, setDesktopPermission] = useState(getNotificationPermission)
  const [notifications, setNotifications] = useState(() =>
    isDemoMode
      ? [
          {
            id: 'notif-demo-m4',
            conversationId: 'demo-2',
            chatTitle: 'Maya',
            senderName: 'Maya',
            color: '#16c963',
            title: 'Maya',
            body: 'Read receipts & emoji reactions are live ✨',
            time: '09:15',
            read: false,
          },
        ]
      : []
  )
  const [toasts, setToasts] = useState([])

  const endRef = useRef(null)
  const inputRef = useRef(null)
  const fileInputRef = useRef(null)
  const dragDepthRef = useRef(0)
  const pendingFilesRef = useRef(pendingFiles)
  const socketRef = useRef(null)
  const selectedIdRef = useRef(selectedId)
  const chatsRef = useRef(chats)
  const userIdRef = useRef(user?.id)
  const notifPrefsRef = useRef(notifPrefs)
  const seenIncomingIdsRef = useRef(new Set())
  const demoSampleIdxRef = useRef(0)
  const toastTimersRef = useRef(new Map())

  useEffect(() => {
    selectedIdRef.current = selectedId
    chatsRef.current = chats
    userIdRef.current = user?.id
    notifPrefsRef.current = notifPrefs
    pendingFilesRef.current = pendingFiles
  }, [selectedId, chats, user?.id, notifPrefs, pendingFiles])

  useEffect(() => {
    const timers = toastTimersRef.current
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId))
      timers.clear()
      pendingFilesRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
      })
    }
  }, [])

  const myName = user?.display_name || user?.username || 'You'
  const currentActorId = user?.id || (isDemoMode ? 'user-you' : null)

  const dismissToast = useCallback((toastId) => {
    const timer = toastTimersRef.current.get(toastId)
    if (timer) {
      clearTimeout(timer)
      toastTimersRef.current.delete(toastId)
    }
    setToasts((prev) => prev.filter((t) => t.id !== toastId))
  }, [])

  const selectChat = useCallback(
    (chatId) => {
      setSelectedId(chatId)
      setSendError(null)
      setMobileOpen(true)
      setReactionPickerMsgId(null)
      setChats((prev) =>
        prev.map((c) => (c.id === chatId && c.unreadCount ? { ...c, unreadCount: 0 } : c))
      )
      setNotifications((prev) =>
        prev.map((n) => (n.conversationId === chatId && !n.read ? { ...n, read: true } : n))
      )
      setToasts((prev) => prev.filter((t) => t.conversationId !== chatId))
    },
    []
  )

  const pushIncomingNotification = useCallback(
    ({ id, conversationId, chatTitle, senderName, color, title, body, time, forceRead = false }) => {
      const notifId = id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      const entry = {
        id: notifId,
        conversationId,
        chatTitle,
        senderName,
        color,
        title,
        body,
        time,
        read: forceRead,
      }

      setNotifications((prev) => [entry, ...prev.filter((n) => n.id !== notifId)].slice(0, 20))

      const prefs = notifPrefsRef.current
      if (prefs.muted || forceRead) return

      if (prefs.soundEnabled) {
        playNotificationSound()
      }

      const isDifferentChat = conversationId !== selectedIdRef.current
      const isHidden = typeof document !== 'undefined' && document.hidden

      if (isDifferentChat || !isHidden) {
        const toastId = `toast-${notifId}`
        setToasts((prev) => [...prev.slice(-2), { ...entry, id: toastId }])
        const timer = setTimeout(() => {
          dismissToast(toastId)
        }, 4500)
        toastTimersRef.current.set(toastId, timer)
      }

      if (prefs.desktopEnabled && (isHidden || isDifferentChat)) {
        showBrowserNotification({
          title,
          body,
          tag: `cb-${conversationId}`,
          onClick: () => selectChat(conversationId),
        })
      }
    },
    [dismissToast, selectChat]
  )

  const handleIncomingMessage = useCallback(
    (msg) => {
      if (!msg?.id || !msg?.conversation) return
      const formatted = mapApiMessage(msg, userIdRef.current)
      const isFromMe = msg.sender?.id && msg.sender.id === userIdRef.current
      const alreadySeen = seenIncomingIdsRef.current.has(msg.id)
      seenIncomingIdsRef.current.add(msg.id)

      const isViewingActive =
        msg.conversation === selectedIdRef.current &&
        (typeof document === 'undefined' || !document.hidden)

      if (msg.conversation === selectedIdRef.current) {
        setMessages((prev) =>
          prev.some((m) => m.id === formatted.id) ? prev : [...prev, formatted]
        )
      }

      const targetChat = chatsRef.current.find((c) => c.id === msg.conversation)
      const previewText = formatMessagePreview(msg)

      setChats((prev) => {
        const idx = prev.findIndex((c) => c.id === msg.conversation)
        if (idx === -1) return prev
        const shouldIncrementUnread = !isFromMe && !alreadySeen && !isViewingActive
        const updated = {
          ...prev[idx],
          lastPreview: previewText,
          lastTime: formatTime(msg.created_at),
          unreadCount: shouldIncrementUnread
            ? (prev[idx].unreadCount || 0) + 1
            : prev[idx].unreadCount || 0,
        }
        return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)]
      })

      if (!isFromMe && !alreadySeen && !isViewingActive) {
        const senderName = msg.sender?.display_name || msg.sender?.username || 'New message'
        const chatTitle = targetChat?.title || senderName
        pushIncomingNotification({
          id: `msg-${msg.id}`,
          conversationId: msg.conversation,
          chatTitle,
          senderName,
          color: targetChat?.color || '#7c6cf6',
          title: targetChat?.is_group ? `${senderName} in ${chatTitle}` : chatTitle,
          body: previewText,
          time: formatTime(msg.created_at),
        })
      }
    },
    [pushIncomingNotification]
  )

  const handleReactionUpdated = useCallback(
    (payload) => {
      if (!payload?.message_id || !Array.isArray(payload.reactions)) return
      if (payload.conversation_id === selectedIdRef.current) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === payload.message_id ? { ...m, reactions: payload.reactions } : m
          )
        )
      }

      const isReactionToMyMessage =
        payload.active &&
        payload.message_sender_id &&
        payload.message_sender_id === userIdRef.current &&
        payload.actor_id !== userIdRef.current

      if (isReactionToMyMessage) {
        const targetChat = chatsRef.current.find((c) => c.id === payload.conversation_id)
        const actor = payload.actor_name || 'Someone'
        const title = targetChat ? `${actor} • ${targetChat.title}` : actor
        pushIncomingNotification({
          id: `react-${payload.message_id}-${payload.actor_id}-${payload.emoji}-${Date.now()}`,
          conversationId: payload.conversation_id,
          chatTitle: targetChat?.title || actor,
          senderName: actor,
          color: targetChat?.color || '#8b7cf6',
          title,
          body: `Reacted ${payload.emoji} to "${payload.message_preview || 'your message'}"`,
          time: formatTime(new Date().toISOString()),
          forceRead:
            payload.conversation_id === selectedIdRef.current &&
            (typeof document === 'undefined' || !document.hidden),
        })
      }
    },
    [pushIncomingNotification]
  )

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
    socket.on('message_reaction_updated', handleReactionUpdated)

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
  }, [
    isDemoMode,
    user?.id,
    navigate,
    handleIncomingMessage,
    handleReactionUpdated,
    fetchConversations,
  ])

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

  const totalUnread = useMemo(
    () => chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [chats]
  )

  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) Chat Buddy` : 'Chat Buddy'
    return () => {
      document.title = 'Chat Buddy'
    }
  }, [totalUnread])

  useEffect(() => {
    const clearActiveOnFocus = () => {
      if (document.hidden || !selectedIdRef.current) return
      const activeId = selectedIdRef.current
      setChats((prev) =>
        prev.map((c) => (c.id === activeId && c.unreadCount ? { ...c, unreadCount: 0 } : c))
      )
      setNotifications((prev) =>
        prev.map((n) => (n.conversationId === activeId && !n.read ? { ...n, read: true } : n))
      )
    }
    window.addEventListener('focus', clearActiveOnFocus)
    document.addEventListener('visibilitychange', clearActiveOnFocus)
    return () => {
      window.removeEventListener('focus', clearActiveOnFocus)
      document.removeEventListener('visibilitychange', clearActiveOnFocus)
    }
  }, [])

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

  const insertEmojiAtCursor = (emoji) => {
    const input = inputRef.current
    if (!input) {
      setDraft((prev) => prev + emoji)
      return
    }
    const start = input.selectionStart ?? draft.length
    const end = input.selectionEnd ?? draft.length
    const nextValue = draft.slice(0, start) + emoji + draft.slice(end)
    setDraft(nextValue)
    if (sendError) setSendError(null)
    requestAnimationFrame(() => {
      input.focus()
      const caret = start + emoji.length
      input.setSelectionRange(caret, caret)
    })
  }

  const handleToggleReaction = async (messageId, emoji) => {
    setReactionPickerMsgId(null)
    if (!activeChat) return

    if (isDemoMode) {
      const demoUserId = 'user-you'
      setChats((prev) =>
        prev.map((chat) => {
          if (chat.id !== activeChat.id) return chat
          return {
            ...chat,
            messages: chat.messages.map((msg) => {
              if (msg.id !== messageId) return msg
              const existing = msg.reactions || []
              const matchIdx = existing.findIndex((r) => r.emoji === emoji)
              let nextReactions
              if (matchIdx === -1) {
                nextReactions = [
                  ...existing,
                  { emoji, count: 1, user_ids: [demoUserId], users: ['You'] },
                ]
              } else {
                const entry = existing[matchIdx]
                const hasReacted = entry.user_ids.includes(demoUserId)
                const nextUserIds = hasReacted
                  ? entry.user_ids.filter((id) => id !== demoUserId)
                  : [...entry.user_ids, demoUserId]
                const nextUsers = hasReacted
                  ? entry.users.filter((name) => name !== 'You')
                  : [...entry.users, 'You']

                if (nextUserIds.length === 0) {
                  nextReactions = existing.filter((_, i) => i !== matchIdx)
                } else {
                  nextReactions = existing.map((item, i) =>
                    i === matchIdx
                      ? {
                          ...item,
                          count: nextUserIds.length,
                          user_ids: nextUserIds,
                          users: nextUsers,
                        }
                      : item
                  )
                }
              }
              return { ...msg, reactions: nextReactions }
            }),
          }
        })
      )
      return
    }

    if (socketRef.current?.connected) {
      const ack = await toggleSocketReaction(socketRef.current, messageId, emoji)
      if (ack?.ok) {
        handleReactionUpdated(ack)
        return
      }
    }

    try {
      const res = await api.post(`/messages/${messageId}/reactions/`, { emoji })
      handleReactionUpdated(res.data)
    } catch {
      setSendError('Could not update emoji reaction.')
    }
  }

  const handleUpdatePrefs = (updates) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, ...updates }
      saveNotificationPrefs(next)
      return next
    })
  }

  const handleRequestDesktopPermission = async () => {
    const result = await requestNotificationPermission()
    setDesktopPermission(result)
    if (result === 'granted') {
      handleUpdatePrefs({ desktopEnabled: true, muted: false })
    }
  }

  const simulateIncomingDemoMessage = () => {
    if (!isDemoMode || chats.length === 0) return
    const target =
      chats.find((c) => c.id !== selectedId) || chats[0]
    const sample =
      DEMO_INCOMING_SAMPLES[demoSampleIdxRef.current % DEMO_INCOMING_SAMPLES.length]
    demoSampleIdxRef.current += 1

    const time = formatTime(new Date().toISOString())
    const newMsg = {
      id: `m-sim-${Date.now()}`,
      senderName: target.is_group ? sample.senderName : target.title,
      mine: false,
      body: sample.body,
      time,
      reactions: [],
    }

    setChats((prev) => {
      const idx = prev.findIndex((c) => c.id === target.id)
      if (idx === -1) return prev
      const isViewing = target.id === selectedIdRef.current && !document.hidden
      const updated = {
        ...prev[idx],
        messages: [...(prev[idx].messages || []), newMsg],
        unreadCount: isViewing ? prev[idx].unreadCount || 0 : (prev[idx].unreadCount || 0) + 1,
      }
      return [updated, ...prev.slice(0, idx), ...prev.slice(idx + 1)]
    })

    pushIncomingNotification({
      id: `sim-${newMsg.id}`,
      conversationId: target.id,
      chatTitle: target.title,
      senderName: newMsg.senderName,
      color: target.color,
      title: target.is_group ? `${newMsg.senderName} in ${target.title}` : target.title,
      body: newMsg.body,
      time,
    })
  }

  const handleFilesAdded = useCallback(
    (fileList) => {
      if (!fileList?.length) return
      const { accepted, errors } = validateSelectedFiles(
        fileList,
        pendingFilesRef.current.length
      )
      if (errors.length) {
        setSendError(errors[0])
      } else if (sendError) {
        setSendError(null)
      }
      if (!accepted.length) return

      const nextItems = accepted.map((file) => {
        const mediaType = classifyClientMediaType(file)
        return {
          id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          fileName: file.name,
          fileSize: file.size,
          contentType: file.type || 'application/octet-stream',
          mediaType,
          previewUrl: mediaType === 'image' ? URL.createObjectURL(file) : null,
        }
      })
      setPendingFiles((prev) => [...prev, ...nextItems])
    },
    [sendError]
  )

  const removePendingFile = useCallback((id) => {
    setPendingFiles((prev) => {
      const target = prev.find((item) => item.id === id)
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((item) => item.id !== id)
    })
  }, [])

  const handleDragEnter = (e) => {
    if (!activeChat) return
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return
    e.preventDefault()
    dragDepthRef.current += 1
    setIsDragging(true)
  }

  const handleDragOver = (e) => {
    if (!activeChat) return
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  const handleDragLeave = (e) => {
    if (!activeChat) return
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return
    e.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) {
      setIsDragging(false)
    }
  }

  const handleDrop = (e) => {
    if (!activeChat) return
    e.preventDefault()
    dragDepthRef.current = 0
    setIsDragging(false)
    if (e.dataTransfer?.files?.length) {
      handleFilesAdded(e.dataTransfer.files)
    }
  }

  const handleInputPaste = (e) => {
    const files = Array.from(e.clipboardData?.files || [])
    if (files.length > 0) {
      e.preventDefault()
      handleFilesAdded(files)
    }
  }

  const handleSend = async (e) => {
    e.preventDefault()
    const text = draft.trim()
    const attachmentsToSend = pendingFiles
    if ((!text && attachmentsToSend.length === 0) || !activeChat || sending) return
    setShowComposerEmoji(false)

    if (isDemoMode) {
      const demoAttachments = attachmentsToSend.map((item) => ({
        id: `att-${item.id}`,
        file_name: item.fileName,
        file_size: item.fileSize,
        content_type: item.contentType,
        media_type: item.mediaType,
        url: item.previewUrl || URL.createObjectURL(item.file),
      }))
      setDraft('')
      setPendingFiles([])
      const newMsg = {
        id: `m-${Date.now()}`,
        senderName: 'You',
        mine: true,
        body: text,
        attachments: demoAttachments,
        time: formatTime(new Date().toISOString()),
        reactions: [],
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
      if (attachmentsToSend.length > 0) {
        setUploadProgress(0)
        const res = await sendMultimediaMessage(activeChat.id, {
          body: text,
          files: attachmentsToSend.map((item) => item.file),
          onUploadProgress: setUploadProgress,
        })
        attachmentsToSend.forEach((item) => {
          if (item.previewUrl) URL.revokeObjectURL(item.previewUrl)
        })
        setPendingFiles([])
        setDraft('')
        handleIncomingMessage(res.data)
      } else {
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
      }
    } catch (err) {
      const data = err?.response?.data
      const apiMsg =
        (Array.isArray(data?.files) && data.files[0]) ||
        data?.detail ||
        'Failed to upload multimedia file(s).'
      setSendError(apiMsg)
    } finally {
      setSending(false)
      setUploadProgress(null)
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
        unreadCount: 0,
        messages: [],
      }
      setChats((prev) => [newChat, ...prev])
      selectChat(newChat.id)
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
      unreadCount: 0,
    }
    setChats((prev) => (prev.some((x) => x.id === c.id) ? prev : [created, ...prev]))
    selectChat(c.id)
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
            <NotificationCenter
              notifications={notifications}
              totalUnread={totalUnread}
              prefs={notifPrefs}
              desktopPermission={desktopPermission}
              onUpdatePrefs={handleUpdatePrefs}
              onRequestDesktopPermission={handleRequestDesktopPermission}
              onSelectNotification={(item) => selectChat(item.conversationId)}
              onMarkAllRead={() => {
                setChats((prev) => prev.map((c) => ({ ...c, unreadCount: 0 })))
                setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
              }}
              onClearAll={() => setNotifications([])}
              onSimulateIncoming={isDemoMode ? simulateIncomingDemoMessage : null}
            />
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
            const preview = last ? formatMessagePreview(last) : chat.lastPreview || 'No messages yet'
            const time = last ? last.time : chat.lastTime || ''
            const unread = chat.unreadCount || 0
            return (
              <div
                key={chat.id}
                onClick={() => selectChat(chat.id)}
                className={`cb-conv-item ${activeChat?.id === chat.id ? 'active' : ''}`}
              >
                <AvatarCircle initials={getInitials(chat.title)} color={chat.color} size={42} />
                <div className="flex-grow-1 min-w-0">
                  <div className="d-flex justify-content-between align-items-center gap-2">
                    <span className="fw-semibold text-truncate">{chat.title}</span>
                    <small className={unread > 0 ? 'fw-semibold text-primary' : 'text-body-secondary'}>
                      {time}
                    </small>
                  </div>
                  <div className="d-flex justify-content-between align-items-center gap-2">
                    <small className="text-body-secondary text-truncate d-block">
                      {preview}
                    </small>
                    {unread > 0 && (
                      <span className="cb-unread-pill">{unread > 99 ? '99+' : unread}</span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </aside>

      <section
        className={`cb-thread ${mobileOpen ? 'd-flex' : 'd-none d-md-flex'} ${isDragging ? 'cb-thread-dragging' : ''}`}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isDragging && activeChat && (
          <div className="cb-drop-overlay">
            <div className="cb-drop-card">
              <i className="bi bi-cloud-arrow-up fs-1 text-primary mb-2 d-block" />
              <div className="fw-semibold">Drop multimedia files to attach</div>
              <small className="text-body-secondary">Images, videos, audio, PDFs & documents (up to 25 MB)</small>
            </div>
          </div>
        )}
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
              {displayedMessages.map((msg) => {
                const reactions = msg.reactions || []
                const attachments = msg.attachments || []
                const isBigEmoji =
                  Boolean(msg.body) && attachments.length === 0 && isEmojiOnlyShort(msg.body)
                return (
                  <div
                    key={msg.id}
                    className={`cb-msg-row ${msg.mine ? 'outgoing' : 'incoming'}`}
                  >
                    <div className="cb-msg-bubble-wrap">
                      <div
                        className={`cb-bubble ${msg.mine ? 'outgoing' : 'incoming'}`}
                        tabIndex={0}
                      >
                        {!msg.mine && activeChat.is_group && (
                          <div
                            className="fw-semibold small mb-1"
                            style={{ color: 'var(--cb-sender-accent)' }}
                          >
                            {msg.senderName}
                          </div>
                        )}
                        <MessageAttachments
                          attachments={attachments}
                          onOpenPreview={setPreviewAttachment}
                        />
                        {msg.body && (
                          <div
                            className={`${isBigEmoji ? 'cb-emoji-big' : ''} ${attachments.length > 0 ? 'mt-2' : ''}`.trim() || undefined}
                          >
                            {msg.body}
                          </div>
                        )}
                        <div className="text-end mt-1" style={{ fontSize: '0.72rem', opacity: 0.7 }}>
                          {msg.time}
                        </div>
                      </div>

                      <div className={`cb-react-bar ${msg.mine ? 'outgoing' : 'incoming'}`}>
                        {QUICK_REACTIONS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            className="cb-react-quick-btn"
                            onClick={() => handleToggleReaction(msg.id, emoji)}
                            aria-label={`React with ${emoji}`}
                          >
                            {emoji}
                          </button>
                        ))}
                        <button
                          type="button"
                          className="cb-react-quick-btn cb-react-more-btn"
                          onClick={() =>
                            setReactionPickerMsgId((prev) => (prev === msg.id ? null : msg.id))
                          }
                          aria-label="More reactions"
                          title="More reactions"
                        >
                          <i className="bi bi-plus" />
                        </button>
                      </div>

                      {reactionPickerMsgId === msg.id && (
                        <div className={`cb-react-picker-anchor ${msg.mine ? 'right' : 'left'}`}>
                          <EmojiPicker
                            compact
                            align={msg.mine ? 'right' : 'left'}
                            onSelect={(emoji) => handleToggleReaction(msg.id, emoji)}
                            onClose={() => setReactionPickerMsgId(null)}
                          />
                        </div>
                      )}
                    </div>

                    {reactions.length > 0 && (
                      <div className={`cb-reactions-list ${msg.mine ? 'outgoing' : 'incoming'}`}>
                        {reactions.map((r) => {
                          const mineReacted =
                            currentActorId && Array.isArray(r.user_ids)
                              ? r.user_ids.includes(currentActorId)
                              : false
                          const tooltip = Array.isArray(r.users) && r.users.length
                            ? r.users.join(', ')
                            : `${r.count}`
                          return (
                            <button
                              key={r.emoji}
                              type="button"
                              className={`cb-reaction-pill ${mineReacted ? 'mine' : ''}`}
                              onClick={() => handleToggleReaction(msg.id, r.emoji)}
                              title={tooltip}
                            >
                              <span>{r.emoji}</span>
                              <span className="cb-reaction-count">{r.count}</span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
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
              <PendingAttachmentsTray
                items={pendingFiles}
                onRemove={removePendingFile}
                uploadProgress={uploadProgress}
                sending={sending}
              />
              <Form onSubmit={handleSend} className="d-flex align-items-center gap-2 position-relative">
                {showComposerEmoji && (
                  <div className="cb-composer-emoji-anchor">
                    <EmojiPicker
                      onSelect={insertEmojiAtCursor}
                      onClose={() => setShowComposerEmoji(false)}
                    />
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_MEDIA_TYPES}
                  className="d-none"
                  onChange={(e) => {
                    handleFilesAdded(e.target.files)
                    e.target.value = ''
                  }}
                />
                <Button
                  type="button"
                  variant="link"
                  className={`cb-emoji-toggle-btn ${showComposerEmoji ? 'active' : ''}`}
                  aria-label="Toggle emoji picker"
                  title="Insert emoji"
                  onClick={() => setShowComposerEmoji((prev) => !prev)}
                >
                  <i className="bi bi-emoji-smile fs-5" />
                </Button>
                <Button
                  type="button"
                  variant="link"
                  className="cb-emoji-toggle-btn"
                  aria-label="Attach multimedia files"
                  title="Attach photos, videos, audio, or files"
                  disabled={sending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <i className="bi bi-paperclip fs-5" />
                </Button>
                <Form.Control
                  ref={inputRef}
                  placeholder={pendingFiles.length ? 'Add a caption (optional)' : 'Type a message'}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    if (sendError) setSendError(null)
                  }}
                  onPaste={handleInputPaste}
                  className="cb-pill-input flex-grow-1"
                />
                <Button
                  type="submit"
                  className="cb-send-btn"
                  aria-label="Send"
                  disabled={sending || (!draft.trim() && pendingFiles.length === 0)}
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

      <NotificationToasts
        toasts={toasts}
        onSelectToast={(toast) => {
          selectChat(toast.conversationId)
          dismissToast(toast.id)
        }}
        onDismissToast={dismissToast}
      />

      <MediaLightboxModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />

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
