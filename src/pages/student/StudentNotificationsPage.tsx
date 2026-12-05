import { useEffect, useState } from 'react'
import { Bell, CheckCheck, RefreshCw, ShieldCheck } from 'lucide-react'
import { fetchNotifications, markAllNotificationsRead, markNotificationRead } from '../../lib/notificationService'
import type { InboxNotification } from '../../types/database'

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
}

export default function StudentNotificationsPage() {
  const [items, setItems] = useState<InboxNotification[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    fetchNotifications(100)
      .then((result) => { if (active) setItems(result) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Notifications could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [reloadKey])

  async function markAll() {
    const unread = items.filter((item) => !item.read_at)
    setBusy(true)
    setError('')
    try {
      await markAllNotificationsRead(unread.map((item) => item.id))
      const readAt = new Date().toISOString()
      setItems((current) => current.map((item) => item.read_at ? item : { ...item, read_at: readAt }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Notifications could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  async function markOne(item: InboxNotification) {
    if (item.read_at) return
    setBusy(true)
    setError('')
    try {
      await markNotificationRead(item.id)
      setItems((current) => current.map((row) => row.id === item.id ? { ...row, read_at: new Date().toISOString() } : row))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Notification could not be updated.')
    } finally {
      setBusy(false)
    }
  }

  const unread = items.filter((item) => !item.read_at).length

  return (
    <div className="student-learning-page">
      <div className="student-learning-heading">
        <div><div className="page-eyebrow">CAMPUS UPDATES</div><h1>Notifications</h1><p>Assignment releases, new materials, and published results.</p></div>
        <div className="student-notification-actions">
          {unread > 0 && <button type="button" className="button-secondary" onClick={() => void markAll()} disabled={busy}><CheckCheck size={14} /> Mark all read</button>}
          <button type="button" className="button-secondary" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}><RefreshCw size={14} className={loading ? 'spin-icon' : ''} /> Refresh</button>
        </div>
      </div>
      {error && <div className="page-error" role="alert"><div><strong>Notifications unavailable</strong><span>{error}</span></div><button className="button-secondary button-small" onClick={() => setReloadKey((key) => key + 1)}>Retry</button></div>}
      <article className="admin-card student-notification-page-card">
        {loading ? <div className="notification-loading"><span className="loader" /> Loading notifications</div>
          : items.length ? items.map((item) => (
            <button type="button" className={`student-notification-row ${item.read_at ? '' : 'student-notification-unread'}`} key={item.id} onClick={() => void markOne(item)} disabled={busy}>
              <span className="student-notification-icon"><Bell size={16} /></span>
              <span><strong>{item.title}</strong><small>{item.body}</small><time>{formatTime(item.created_at)}</time></span>
              {!item.read_at && <i aria-label="Unread" />}
            </button>
          )) : <div className="student-learning-empty"><Bell size={22} /><strong>You’re all caught up</strong><span>Academic updates will appear here.</span></div>}
      </article>
      <div className="privacy-note"><ShieldCheck size={16} /><span>Notifications are private to your authenticated account.</span></div>
    </div>
  )
}
