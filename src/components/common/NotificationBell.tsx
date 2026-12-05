import { useCallback, useEffect, useState } from 'react'
import { Bell, CheckCheck, LoaderCircle, X } from 'lucide-react'
import { fetchNotifications, markAllNotificationsRead, markNotificationRead } from '../../lib/notificationService'
import type { InboxNotification } from '../../types/database'

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export function NotificationBell() {
  const [items, setItems] = useState<InboxNotification[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setError('')
    try {
      setItems(await fetchNotifications())
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Notifications could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => { void refresh() }, 60_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  async function markOne(item: InboxNotification) {
    if (item.read_at || busy) return
    setBusy(true)
    setError('')
    try {
      await markNotificationRead(item.id)
      setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, read_at: new Date().toISOString() } : entry))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This notification could not be marked as read.')
    } finally {
      setBusy(false)
    }
  }

  async function markAll() {
    const unread = items.filter((item) => !item.read_at)
    if (!unread.length || busy) return
    setBusy(true)
    setError('')
    try {
      await markAllNotificationsRead(unread.map((item) => item.id))
      const readAt = new Date().toISOString()
      setItems((current) => current.map((item) => item.read_at ? item : { ...item, read_at: readAt }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Notifications could not be marked as read.')
    } finally {
      setBusy(false)
    }
  }

  const unreadCount = items.filter((item) => !item.read_at).length

  return (
    <div className="notification-center">
      <button
        type="button"
        className="icon-button notification-trigger"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        onClick={() => { setOpen((value) => !value); if (!open) void refresh() }}
      >
        <Bell size={18} />
        {unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>
      {open && <section className="notification-popover" aria-label="Notifications">
        <header className="notification-heading">
          <div><strong>Notifications</strong><small>{unreadCount ? `${unreadCount} unread` : 'You’re all caught up'}</small></div>
          <div className="notification-heading-actions">
            {unreadCount > 0 && <button type="button" className="notification-mark-all" onClick={() => void markAll()} disabled={busy}><CheckCheck size={14} /> Mark read</button>}
            <button type="button" className="icon-button" aria-label="Close notifications" onClick={() => setOpen(false)}><X size={16} /></button>
          </div>
        </header>
        {error && <p className="notification-error" role="alert">{error}</p>}
        <div className="notification-list">
          {loading
            ? <div className="notification-loading"><LoaderCircle size={16} className="spin-icon" /> Loading</div>
            : items.length === 0
              ? <div className="notification-empty">Academic updates will appear here.</div>
              : items.map((item) => (
                <button
                  type="button"
                  key={item.id}
                  className={`notification-item ${item.read_at ? '' : 'notification-unread'}`}
                  onClick={() => void markOne(item)}
                  disabled={busy}
                >
                  <span className={`notification-kind notification-kind-${item.kind.replace(/[^a-z0-9_-]/gi, '')}`} />
                  <span className="notification-copy"><strong>{item.title}</strong><span>{item.body}</span><small>{formatTime(item.created_at)}</small></span>
                  {!item.read_at && <i aria-label="Unread" />}
                </button>
              ))}
        </div>
      </section>}
    </div>
  )
}
