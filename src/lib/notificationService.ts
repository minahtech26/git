import { z } from 'zod'
import { supabase } from './supabase'
import type { InboxNotification } from '../types/database'

const notificationSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  title: z.string(),
  body: z.string(),
  kind: z.string(),
  read_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

function getClient() {
  if (!supabase) throw new Error('Supabase is not configured. Add the project settings to .env.local.')
  return supabase
}

export async function fetchNotifications(limit = 12): Promise<InboxNotification[]> {
  const { data, error } = await getClient().from('notifications')
    .select('id, user_id, title, body, kind, read_at, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(Math.min(Math.max(Math.trunc(limit), 1), 100))
  if (error) throw new Error('Notifications could not be loaded. Check your connection and try again.')
  return z.array(notificationSchema).parse(data)
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await getClient().from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error('This notification could not be marked as read.')
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (!ids.length) return
  const { error } = await getClient().from('notifications')
    .update({ read_at: new Date().toISOString() })
    .in('id', ids)
  if (error) throw new Error('Notifications could not be marked as read.')
}
