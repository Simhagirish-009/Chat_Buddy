import { useEffect, useRef, useState } from 'react'
import { Button } from 'react-bootstrap'
import AvatarCircle from './AvatarCircle'
import { getInitials } from '../context/appContext'

export function NotificationCenter({
  notifications,
  totalUnread,
  prefs,
  desktopPermission,
  onUpdatePrefs,
  onRequestDesktopPermission,
  onSelectNotification,
  onMarkAllRead,
  onClearAll,
  onSimulateIncoming,
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const unreadNotifications = notifications.filter((n) => !n.read).length
  const badgeCount = totalUnread > 0 ? totalUnread : unreadNotifications

  return (
    <div className="cb-notif-wrapper" ref={rootRef}>
      <Button
        size="sm"
        variant="link"
        className="text-body p-1 position-relative"
        onClick={() => setOpen((prev) => !prev)}
        title={prefs.muted ? 'Notifications (Muted)' : 'Notifications'}
        aria-label="Notifications"
        aria-expanded={open}
      >
        <i
          className={`bi ${
            prefs.muted
              ? 'bi-bell-slash-fill text-body-secondary'
              : badgeCount > 0
                ? 'bi-bell-fill'
                : 'bi-bell'
          } fs-5`}
        />
        {badgeCount > 0 && !prefs.muted && (
          <span className="cb-bell-badge">{badgeCount > 99 ? '99+' : badgeCount}</span>
        )}
      </Button>

      {open && (
        <div className="cb-notif-popover" role="dialog" aria-label="Notifications panel">
          <div className="cb-notif-popover-header">
            <div className="fw-bold small d-flex align-items-center gap-2">
              <span>Notifications</span>
              {badgeCount > 0 && (
                <span className="cb-unread-pill">{badgeCount}</span>
              )}
            </div>
            <div className="d-flex align-items-center gap-2">
              {onSimulateIncoming && (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none cb-notif-action"
                  onClick={() => onSimulateIncoming()}
                  title="Simulate an incoming message notification"
                >
                  Test ping
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none cb-notif-action"
                  onClick={onMarkAllRead}
                >
                  Mark read
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  className="btn btn-link btn-sm p-0 text-decoration-none text-body-secondary cb-notif-action"
                  onClick={onClearAll}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="cb-notif-controls">
            <button
              type="button"
              className={`cb-notif-chip ${prefs.muted ? 'active-warn' : ''}`}
              onClick={() => onUpdatePrefs({ muted: !prefs.muted })}
            >
              <i className={`bi ${prefs.muted ? 'bi-bell-slash-fill' : 'bi-bell-fill'}`} />
              {prefs.muted ? 'Muted' : 'Alerts On'}
            </button>

            <button
              type="button"
              className={`cb-notif-chip ${prefs.soundEnabled && !prefs.muted ? 'active' : ''}`}
              onClick={() => onUpdatePrefs({ soundEnabled: !prefs.soundEnabled })}
              disabled={prefs.muted}
            >
              <i className={`bi ${prefs.soundEnabled ? 'bi-volume-up-fill' : 'bi-volume-mute-fill'}`} />
              Sound
            </button>

            {desktopPermission === 'default' && (
              <button
                type="button"
                className="cb-notif-chip"
                onClick={onRequestDesktopPermission}
              >
                <i className="bi bi-window-stack" />
                Enable Desktop
              </button>
            )}

            {desktopPermission === 'granted' && (
              <button
                type="button"
                className={`cb-notif-chip ${prefs.desktopEnabled && !prefs.muted ? 'active' : ''}`}
                onClick={() => onUpdatePrefs({ desktopEnabled: !prefs.desktopEnabled })}
                disabled={prefs.muted}
              >
                <i className="bi bi-window-stack" />
                Desktop
              </button>
            )}

            {desktopPermission === 'denied' && (
              <span
                className="cb-notif-chip disabled-note"
                title="Browser notifications are blocked in site settings"
              >
                <i className="bi bi-slash-circle" />
                Blocked
              </span>
            )}
          </div>

          <div className="cb-notif-list">
            {notifications.length === 0 ? (
              <div className="text-center text-body-secondary small py-4 px-3">
                <i className="bi bi-check2-circle fs-4 d-block mb-1 opacity-75" />
                You&apos;re all caught up!
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`cb-notif-item ${item.read ? '' : 'unread'}`}
                  onClick={() => {
                    onSelectNotification(item)
                    setOpen(false)
                  }}
                >
                  <AvatarCircle
                    initials={getInitials(item.senderName || item.chatTitle)}
                    color={item.color}
                    size={34}
                  />
                  <div className="flex-grow-1 min-w-0 text-start">
                    <div className="d-flex justify-content-between align-items-center gap-2">
                      <span className="fw-semibold small text-truncate">
                        {item.title}
                      </span>
                      <small className="text-body-secondary flex-shrink-0" style={{ fontSize: '0.7rem' }}>
                        {item.time}
                      </small>
                    </div>
                    <div className="small text-body-secondary text-truncate">
                      {item.body}
                    </div>
                  </div>
                  {!item.read && <span className="cb-notif-unread-dot" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export function NotificationToasts({ toasts, onSelectToast, onDismissToast }) {
  if (!toasts.length) return null

  return (
    <div className="cb-toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="cb-toast-card"
          role="button"
          tabIndex={0}
          onClick={() => onSelectToast(toast)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onSelectToast(toast)
            }
          }}
        >
          <AvatarCircle
            initials={getInitials(toast.senderName || toast.chatTitle)}
            color={toast.color}
            size={36}
          />
          <div className="flex-grow-1 min-w-0">
            <div className="d-flex align-items-center justify-content-between gap-2">
              <span className="fw-bold small text-truncate">{toast.title}</span>
              <small className="text-body-secondary" style={{ fontSize: '0.7rem' }}>
                now
              </small>
            </div>
            <div className="small text-body-secondary text-truncate">
              {toast.body}
            </div>
          </div>
          <button
            type="button"
            className="btn-close btn-close-sm cb-toast-close"
            aria-label="Dismiss notification"
            onClick={(e) => {
              e.stopPropagation()
              onDismissToast(toast.id)
            }}
          />
        </div>
      ))}
    </div>
  )
}
