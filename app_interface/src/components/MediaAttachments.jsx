import { Modal } from 'react-bootstrap'
import { formatFileSize, getFileIconClass, resolveMediaUrl } from '../services/media'

export function MessageAttachments({ attachments = [], onOpenPreview }) {
  if (!attachments.length) return null

  const images = attachments.filter((att) => att.media_type === 'image')
  const videos = attachments.filter((att) => att.media_type === 'video')
  const audios = attachments.filter((att) => att.media_type === 'audio')
  const files = attachments.filter((att) => att.media_type === 'file')

  return (
    <div className="cb-media-group">
      {images.length > 0 && (
        <div className={`cb-media-image-grid ${images.length === 1 ? 'single' : 'multi'}`}>
          {images.map((att) => {
            const src = resolveMediaUrl(att.url)
            return (
              <button
                key={att.id}
                type="button"
                className="cb-media-image-btn"
                onClick={() => onOpenPreview?.(att)}
                title={`View ${att.file_name}`}
              >
                <img
                  src={src}
                  alt={att.file_name}
                  loading="lazy"
                  className="cb-media-image"
                />
              </button>
            )
          })}
        </div>
      )}

      {videos.map((att) => {
        const src = resolveMediaUrl(att.url)
        return (
          <div key={att.id} className="cb-media-video-wrap">
            <video className="cb-media-video" controls preload="metadata" src={src} />
            <div className="cb-media-caption-bar">
              <span className="text-truncate">{att.file_name}</span>
              <div className="d-flex align-items-center gap-2 flex-shrink-0">
                <span>{formatFileSize(att.file_size)}</span>
                <button
                  type="button"
                  className="cb-media-icon-btn"
                  onClick={() => onOpenPreview?.(att)}
                  title="Expand video"
                  aria-label={`Expand ${att.file_name}`}
                >
                  <i className="bi bi-arrows-fullscreen" />
                </button>
                <a
                  href={src}
                  download={att.file_name}
                  target="_blank"
                  rel="noreferrer"
                  className="cb-media-icon-btn"
                  title="Download video"
                  aria-label={`Download ${att.file_name}`}
                >
                  <i className="bi bi-download" />
                </a>
              </div>
            </div>
          </div>
        )
      })}

      {audios.map((att) => {
        const src = resolveMediaUrl(att.url)
        return (
          <div key={att.id} className="cb-media-audio-card">
            <div className="d-flex align-items-center justify-content-between gap-2 mb-1">
              <div className="d-flex align-items-center gap-2 min-w-0">
                <i className="bi bi-music-note-beamed text-primary flex-shrink-0" />
                <span className="small fw-semibold text-truncate">{att.file_name}</span>
              </div>
              <div className="d-flex align-items-center gap-2 flex-shrink-0">
                <small className="opacity-75">{formatFileSize(att.file_size)}</small>
                <a
                  href={src}
                  download={att.file_name}
                  target="_blank"
                  rel="noreferrer"
                  className="cb-media-icon-btn"
                  title="Download audio"
                  aria-label={`Download ${att.file_name}`}
                >
                  <i className="bi bi-download" />
                </a>
              </div>
            </div>
            <audio className="cb-media-audio" controls preload="metadata" src={src} />
          </div>
        )
      })}

      {files.map((att) => {
        const src = resolveMediaUrl(att.url)
        return (
          <a
            key={att.id}
            href={src}
            download={att.file_name}
            target="_blank"
            rel="noreferrer"
            className="cb-media-file-card"
          >
            <i className={`bi ${getFileIconClass(att.file_name, att.content_type)} fs-4 flex-shrink-0`} />
            <div className="flex-grow-1 min-w-0">
              <div className="small fw-semibold text-truncate">{att.file_name}</div>
              <div className="cb-media-file-meta">{formatFileSize(att.file_size)}</div>
            </div>
            <i className="bi bi-download flex-shrink-0 opacity-75" />
          </a>
        )
      })}
    </div>
  )
}

export function PendingAttachmentsTray({
  items = [],
  onRemove,
  uploadProgress = null,
  sending = false,
}) {
  if (!items.length) return null

  return (
    <div className="cb-pending-tray">
      <div className="cb-pending-list">
        {items.map((item) => (
          <div key={item.id} className="cb-pending-chip">
            {item.mediaType === 'image' && item.previewUrl ? (
              <img src={item.previewUrl} alt={item.fileName} className="cb-pending-thumb" />
            ) : item.mediaType === 'video' ? (
              <div className="cb-pending-icon">
                <i className="bi bi-film" />
              </div>
            ) : item.mediaType === 'audio' ? (
              <div className="cb-pending-icon">
                <i className="bi bi-music-note-beamed" />
              </div>
            ) : (
              <div className="cb-pending-icon">
                <i className={`bi ${getFileIconClass(item.fileName, item.contentType)}`} />
              </div>
            )}

            <div className="cb-pending-meta">
              <div className="cb-pending-name text-truncate">{item.fileName}</div>
              <div className="cb-pending-size">{formatFileSize(item.fileSize)}</div>
            </div>

            <button
              type="button"
              className="cb-pending-remove"
              onClick={() => onRemove(item.id)}
              disabled={sending}
              aria-label={`Remove ${item.fileName}`}
              title="Remove attachment"
            >
              <i className="bi bi-x" />
            </button>
          </div>
        ))}
      </div>

      {sending && uploadProgress !== null && (
        <div className="cb-upload-progress-wrap" role="progressbar" aria-valuenow={uploadProgress} aria-valuemin={0} aria-valuemax={100}>
          <div className="cb-upload-progress-bar" style={{ width: `${uploadProgress}%` }} />
          <span className="cb-upload-progress-label">Uploading {uploadProgress}%</span>
        </div>
      )}
    </div>
  )
}

export function MediaLightboxModal({ attachment, onClose }) {
  const src = attachment ? resolveMediaUrl(attachment.url) : ''

  return (
    <Modal show={Boolean(attachment)} onHide={onClose} centered size="lg" contentClassName="cb-lightbox-modal">
      <Modal.Header closeButton className="border-0 pb-2">
        <Modal.Title className="fs-6 fw-semibold text-truncate pe-3">
          {attachment?.file_name}
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="text-center pt-0">
        {attachment?.media_type === 'image' && (
          <img src={src} alt={attachment.file_name} className="cb-lightbox-media" />
        )}
        {attachment?.media_type === 'video' && (
          <video src={src} controls autoPlay className="cb-lightbox-media" />
        )}
      </Modal.Body>
      {attachment && (
        <Modal.Footer className="border-0 pt-1 justify-content-between">
          <small className="text-body-secondary">
            {formatFileSize(attachment.file_size)}
          </small>
          <a
            href={src}
            download={attachment.file_name}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary btn-sm"
          >
            <i className="bi bi-download me-1" />
            Download
          </a>
        </Modal.Footer>
      )}
    </Modal>
  )
}
