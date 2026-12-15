const PREFS_STORAGE_KEY = 'cb_notification_prefs'

const DEFAULT_PREFS = {
  soundEnabled: true,
  desktopEnabled: true,
  muted: false,
}

let sharedAudioCtx = null

export function loadNotificationPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY)
    if (!raw) return DEFAULT_PREFS
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) }
  } catch {
    return DEFAULT_PREFS
  }
}

export function saveNotificationPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Ignore storage quota errors
  }
}

export function getNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return Notification.permission
}

export async function requestNotificationPermission() {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  if (Notification.permission === 'granted') return 'granted'
  try {
    return await Notification.requestPermission()
  } catch {
    return Notification.permission
  }
}

export function playNotificationSound() {
  if (typeof window === 'undefined') return
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return

  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx()
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {})
    }

    const now = sharedAudioCtx.currentTime
    const notes = [
      { freq: 880, start: 0, duration: 0.09 },
      { freq: 1174.66, start: 0.08, duration: 0.14 },
    ]

    notes.forEach(({ freq, start, duration }) => {
      const osc = sharedAudioCtx.createOscillator()
      const gain = sharedAudioCtx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + start)

      gain.gain.setValueAtTime(0.001, now + start)
      gain.gain.exponentialRampToValueAtTime(0.08, now + start + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration)

      osc.connect(gain)
      gain.connect(sharedAudioCtx.destination)

      osc.start(now + start)
      osc.stop(now + start + duration + 0.01)
    })
  } catch {
    // Ignore audio playback errors when blocked by autoplay policy
  }
}

export function showBrowserNotification({ title, body, tag, onClick }) {
  if (typeof window === 'undefined' || !('Notification' in window)) return null
  if (Notification.permission !== 'granted') return null

  try {
    const notif = new Notification(title, {
      body,
      tag,
      silent: true,
    })
    notif.onclick = () => {
      window.focus()
      onClick?.()
      notif.close()
    }
    setTimeout(() => notif.close(), 5000)
    return notif
  } catch {
    return null
  }
}
