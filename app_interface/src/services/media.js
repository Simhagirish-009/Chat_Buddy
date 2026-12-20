import { getSocketBaseUrl } from './api'

export const MAX_ATTACHMENT_SIZE_BYTES = 25 * 1024 * 1024 // 25 MB
export const MAX_ATTACHMENTS_PER_MESSAGE = 10

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp', '.avif'])
const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogv', '.avi', '.mkv'])
const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.flac', '.weba', '.opus'])
const DOCUMENT_EXTENSIONS = new Set([
  '.pdf',
  '.txt',
  '.csv',
  '.md',
  '.json',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.zip',
])

const ALLOWED_EXTENSIONS = new Set([
  ...IMAGE_EXTENSIONS,
  ...VIDEO_EXTENSIONS,
  ...AUDIO_EXTENSIONS,
  ...DOCUMENT_EXTENSIONS,
])

export const ACCEPTED_MEDIA_TYPES = [
  'image/*',
  'video/*',
  'audio/*',
  ...Array.from(DOCUMENT_EXTENSIONS),
].join(',')

function getExtension(filename = '') {
  const idx = filename.lastIndexOf('.')
  return idx >= 0 ? filename.slice(idx).toLowerCase() : ''
}

export function resolveMediaUrl(url = '') {
  if (!url) return ''
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('blob:') ||
    url.startsWith('data:')
  ) {
    return url
  }
  const base = getSocketBaseUrl().replace(/\/$/, '')
  return `${base}${url.startsWith('/') ? '' : '/'}${url}`
}

export function classifyClientMediaType(file) {
  const ext = getExtension(file?.name || '')
  const ctype = (file?.type || '').split(';')[0].trim().toLowerCase()

  if (ctype.startsWith('image/') && ctype !== 'image/svg+xml' && IMAGE_EXTENSIONS.has(ext)) {
    return 'image'
  }
  if (ctype.startsWith('audio/') && (AUDIO_EXTENSIONS.has(ext) || ext === '.webm' || ext === '.ogg')) {
    return 'audio'
  }
  if (ctype.startsWith('video/') && VIDEO_EXTENSIONS.has(ext)) {
    return 'video'
  }
  if (IMAGE_EXTENSIONS.has(ext)) return 'image'
  if (AUDIO_EXTENSIONS.has(ext)) return 'audio'
  if (VIDEO_EXTENSIONS.has(ext)) return 'video'
  return 'file'
}

export function validateSelectedFiles(fileList, existingCount = 0) {
  const files = Array.from(fileList || [])
  const accepted = []
  const errors = []

  for (const file of files) {
    if (existingCount + accepted.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
      errors.push(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`)
      break
    }
    const ext = getExtension(file.name || '')
    const ctype = (file.type || '').split(';')[0].trim().toLowerCase()
    if (!ALLOWED_EXTENSIONS.has(ext) || ctype === 'image/svg+xml') {
      errors.push(`"${file.name}" is not a supported file type.`)
      continue
    }
    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      errors.push(`"${file.name}" exceeds the 25 MB limit.`)
      continue
    }
    accepted.push(file)
  }

  return { accepted, errors }
}

export function formatFileSize(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`
  const mb = kb / 1024
  return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`
}

export function getFileIconClass(fileName = '', contentType = '') {
  const ext = getExtension(fileName)
  const ctype = (contentType || '').toLowerCase()
  if (ext === '.pdf' || ctype === 'application/pdf') return 'bi-file-earmark-pdf-fill text-danger'
  if (ext === '.zip') return 'bi-file-earmark-zip-fill text-warning'
  if (['.xls', '.xlsx', '.csv'].includes(ext)) return 'bi-file-earmark-spreadsheet-fill text-success'
  if (['.doc', '.docx'].includes(ext)) return 'bi-file-earmark-word-fill text-primary'
  if (['.ppt', '.pptx'].includes(ext)) return 'bi-file-earmark-slides-fill text-warning'
  if (['.txt', '.md', '.json'].includes(ext)) return 'bi-file-earmark-text-fill text-info'
  return 'bi-file-earmark-fill'
}

export function formatMessagePreview(msg) {
  if (!msg) return 'No messages yet'
  const text = (msg.body || '').trim()
  if (text) return text

  const attachments = Array.isArray(msg.attachments) ? msg.attachments : []
  if (attachments.length === 0) return 'No messages yet'
  if (attachments.length === 1) {
    const att = attachments[0]
    if (att.media_type === 'image') return '📷 Photo'
    if (att.media_type === 'video') return '🎬 Video'
    if (att.media_type === 'audio') return '🎵 Audio'
    return `📎 ${att.file_name || 'File'}`
  }
  return `📎 ${attachments.length} attachments`
}
