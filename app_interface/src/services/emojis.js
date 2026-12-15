export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🎉']

const RECENT_STORAGE_KEY = 'cb_recent_emojis'
const MAX_RECENT = 16

export const EMOJI_CATEGORIES = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: '😀',
    items: [
      { e: '😀', k: 'grin smile happy' },
      { e: '😄', k: 'laugh happy smile' },
      { e: '😁', k: 'beam grin smile' },
      { e: '😂', k: 'joy laugh tears funny' },
      { e: '🤣', k: 'rofl laugh funny' },
      { e: '😊', k: 'blush smile warm' },
      { e: '😇', k: 'angel halo innocent' },
      { e: '🙂', k: 'slight smile' },
      { e: '😉', k: 'wink flirt' },
      { e: '😍', k: 'heart eyes love' },
      { e: '🥰', k: 'love hearts adore' },
      { e: '😘', k: 'kiss love' },
      { e: '😋', k: 'yum tasty tongue' },
      { e: '😎', k: 'cool sunglasses' },
      { e: '🤩', k: 'star struck excited' },
      { e: '🥳', k: 'party celebrate birthday' },
      { e: '🤔', k: 'think hmm wonder' },
      { e: '🤨', k: 'skeptical eyebrow' },
      { e: '😐', k: 'neutral meh' },
      { e: '🙄', k: 'eyeroll whatever' },
      { e: '😏', k: 'smirk' },
      { e: '😴', k: 'sleep tired zzz' },
      { e: '🤯', k: 'mind blown shock' },
      { e: '😮', k: 'wow surprised open mouth' },
      { e: '😲', k: 'astonished shocked' },
      { e: '😳', k: 'flushed embarrassed' },
      { e: '🥺', k: 'pleading puppy eyes' },
      { e: '😢', k: 'cry sad tear' },
      { e: '😭', k: 'sob cry sad' },
      { e: '😤', k: 'hmph frustrated' },
      { e: '😡', k: 'angry mad' },
      { e: '🤝', k: 'handshake deal agree' },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: '👍',
    items: [
      { e: '👍', k: 'thumbs up yes ok like good' },
      { e: '👎', k: 'thumbs down no dislike' },
      { e: '👏', k: 'clap applause bravo' },
      { e: '🙌', k: 'celebrate praise hands' },
      { e: '🙏', k: 'please thanks pray namaste' },
      { e: '👋', k: 'wave hello hi bye' },
      { e: '✌️', k: 'peace victory' },
      { e: '🤞', k: 'fingers crossed luck' },
      { e: '👌', k: 'ok perfect' },
      { e: '🤌', k: 'chef kiss' },
      { e: '💪', k: 'strong muscle flex' },
      { e: '🫡', k: 'salute respect' },
      { e: '🫶', k: 'heart hands love' },
      { e: '👀', k: 'eyes look watching' },
      { e: '👇', k: 'point down' },
      { e: '👉', k: 'point right' },
    ],
  },
  {
    id: 'hearts',
    label: 'Hearts & Fun',
    icon: '🎉',
    items: [
      { e: '❤️', k: 'red heart love' },
      { e: '🧡', k: 'orange heart' },
      { e: '💛', k: 'yellow heart' },
      { e: '💚', k: 'green heart' },
      { e: '💙', k: 'blue heart' },
      { e: '💜', k: 'purple heart' },
      { e: '🖤', k: 'black heart' },
      { e: '💔', k: 'broken heart' },
      { e: '💖', k: 'sparkling heart' },
      { e: '🔥', k: 'fire lit hot awesome' },
      { e: '✨', k: 'sparkles magic shiny' },
      { e: '🎉', k: 'party popper confetti celebrate' },
      { e: '🎊', k: 'confetti ball celebrate' },
      { e: '💯', k: '100 hundred perfect' },
      { e: '⭐', k: 'star favorite' },
      { e: '🌟', k: 'glowing star' },
      { e: '⚡', k: 'lightning fast zap' },
      { e: '🏆', k: 'trophy win award' },
      { e: '🎯', k: 'target bullseye goal' },
      { e: '🌈', k: 'rainbow' },
    ],
  },
  {
    id: 'objects',
    label: 'Work & Life',
    icon: '💻',
    items: [
      { e: '💻', k: 'laptop computer code dev' },
      { e: '📱', k: 'phone mobile' },
      { e: '🚀', k: 'rocket launch ship deploy' },
      { e: '✅', k: 'check done yes complete' },
      { e: '❌', k: 'cross no cancel error' },
      { e: '⚠️', k: 'warning alert' },
      { e: '🔔', k: 'bell notification alert' },
      { e: '📌', k: 'pin note' },
      { e: '📝', k: 'memo note write' },
      { e: '📅', k: 'calendar schedule date' },
      { e: '☕', k: 'coffee break' },
      { e: '🍕', k: 'pizza food' },
      { e: '🎵', k: 'music note' },
      { e: '📷', k: 'camera photo' },
      { e: '🔒', k: 'lock secure' },
      { e: '💡', k: 'idea lightbulb' },
    ],
  },
]

export function loadRecentEmojis() {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

export function recordRecentEmoji(emoji) {
  try {
    const next = [emoji, ...loadRecentEmojis().filter((e) => e !== emoji)].slice(0, MAX_RECENT)
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next))
    return next
  } catch {
    return [emoji]
  }
}
