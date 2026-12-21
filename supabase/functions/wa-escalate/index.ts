/**
 * wa-escalate — Fit Journey
 * רץ כל 5 דקות מ-pg_cron (wa-escalate-5min), רק עם מפתח השרת.
 *
 * לכל מאמן שהפעיל ואימת התראות וואטסאפ (coach_wa_settings): מתאמן שכתב בצ'אט באפליקציה
 * ולא קיבל תשובה X דקות → תבנית וואטסאפ אחת למספר של המאמן, מהמספר העסקי (Kapso).
 * לא בשבת. לא חוזר על אותו סבב (שורת 'pending' נתפסת לפני השליחה, עם אינדקס ייחודי).
 * הלוגיקה עצמה ב-logic.ts (נבדקת).
 *
 * Secrets (לא בריפו): KAPSO_API_KEY, KAPSO_PHONE_NUMBER_ID, ואופציונלי WA_ALERT_TEMPLATE.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  isShabbat, normalizePhone, pickAlerts, closedAlertIds, templatePayload, waitedText, LOOKBACK_MS, type Msg,
} from './logic.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY  = Deno.env.get('ADMIN_DB_KEY')!
const KAPSO_KEY    = Deno.env.get('KAPSO_API_KEY') || ''
const PHONE_ID     = Deno.env.get('KAPSO_PHONE_NUMBER_ID') || ''
const TEMPLATE     = Deno.env.get('WA_ALERT_TEMPLATE') || 'coach_unanswered_msg'
const KAPSO_BASE   = 'https://api.kapso.ai/meta/whatsapp/v24.0'

const MAX_PER_COACH_PER_RUN = 10   // אחרי שבת לא מציפים: השאר יוצאים בריצה הבאה
const DAILY_CAP             = 30   // תקרה ל-24 שעות לכל מאמן
const FETCH_TIMEOUT_MS      = 8000
const STALE_PENDING_MS      = 10 * 60 * 1000

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

/* sent = Kapso קיבל. failed = נדחה בבירור (4xx) → ינסו שוב בריצה הבאה, עד 3 פעמים.
   unknown = timeout, שגיאת רשת או 5xx: ייתכן שההודעה כבר יצאה, אז לא שולחים שוב
   (עדיף לפספס התראה אחת מאשר לשלוח ארבע כפולות). */
type SendResult = { status: 'sent' | 'failed' | 'unknown'; wamid: string | null; error: string | null }
async function sendTemplate(payload: unknown): Promise<SendResult> {
  let res: Response
  try {
    res = await fetch(`${KAPSO_BASE}/${PHONE_ID}/messages`, {
      method: 'POST',
      headers: { 'X-API-Key': KAPSO_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
  } catch (e) {
    return { status: 'unknown', wamid: null, error: String((e as Error)?.message || e).slice(0, 300) }
  }
  // deno-lint-ignore no-explicit-any
  let j: any = null
  try { j = await res.json() } catch { /* גוף ריק */ }
  const wamid = j?.messages?.[0]?.id ?? null
  if (res.ok) return { status: 'sent', wamid, error: wamid ? null : 'no wamid in response' }
  const error = `${res.status} ${JSON.stringify(j?.error ?? j ?? '').slice(0, 300)}`
  return { status: res.status >= 400 && res.status < 500 ? 'failed' : 'unknown', wamid: null, error }
}

type Setting = { coach_email: string; phone: string | null; minutes: number; verified_phone: string | null }

async function runCoach(s: Setting, now: Date) {
  const to = normalizePhone(s.phone)
  if (!to || to !== s.verified_phone) return { coach: s.coach_email, skipped: 'not verified' }
  const since = new Date(now.getTime() - LOOKBACK_MS - 60000).toISOString()

  // שורת 'pending' ישנה = ריצה שמתה בין התפיסה לשליחה. משחררים אותה כ-failed, כדי שהסבב יקבל
  // ניסיון נוסף (ובמקרה הנדיר שההודעה כן יצאה — כפולה אחת, עדיף על התראה שלא מגיעה לעולם).
  await sb.from('wa_alerts').update({ status: 'failed', error: 'stale pending' })
    .eq('coach_email', s.coach_email).eq('status', 'pending')
    .lt('created_at', new Date(now.getTime() - STALE_PENDING_MS).toISOString())

  const [{ data: recent, error: mErr }, { data: alerts, error: aErr }, { data: roster, error: cErr0 }] = await Promise.all([
    // החדשות קודם: אם יש יותר ממגבלת השורות, מאבדים את הישנות ולא את התשובות האחרונות
    sb.from('messages')
      .select('id, client_email, sender_email, is_ai_reply, content, file_name, created_at')
      .eq('coach_email', s.coach_email).gte('created_at', since)
      .order('created_at', { ascending: false }).limit(1000),
    sb.from('wa_alerts').select('id, client_email, status, created_at')
      .eq('coach_email', s.coach_email).gte('created_at', since),
    // רק מתאמנים ששייכים באמת למאמן הזה. מדיניות ה-INSERT של messages בודקת רק את השולח,
    // כך שכל משתמש מחובר יכול לכתוב שורה עם coach_email של מאמן אחר — שורה כזאת לא תגיע לוואטסאפ.
    sb.from('clients').select('email, name').eq('coach_email', s.coach_email),
  ])
  if (mErr || aErr || cErr0) throw new Error((mErr || aErr || cErr0)!.message)
  const nameOf = new Map((roster ?? []).map((c: { email: string; name: string | null }) => [c.email, c.name || '']))
  const messages = ((recent ?? []) as Msg[]).reverse().filter(m => nameOf.has(m.client_email))
  const alertRows = alerts ?? []

  // התראות שהמאמן כבר ענה עליהן (גם מהאפליקציה) נסגרות — כדי שתשובה בוואטסאפ לא תנותב אליהן
  const closed = closedAlertIds({ coachEmail: s.coach_email, messages, alerts: alertRows })
  if (closed.length) {
    await sb.from('wa_alerts').update({ status: 'answered', answered_at: now.toISOString() })
      .in('id', closed).eq('status', 'sent')
  }

  const dayAgo = now.getTime() - 24 * 3600 * 1000
  const usedToday = alertRows.filter(a => a.status !== 'failed' && Date.parse(a.created_at) >= dayAgo).length
  const room = Math.max(0, Math.min(MAX_PER_COACH_PER_RUN, DAILY_CAP - usedToday))
  const picks = pickAlerts({ coachEmail: s.coach_email, messages, alerts: alertRows, now, minutes: s.minutes }).slice(0, room)
  if (!picks.length) return { coach: s.coach_email, sent: 0, failed: 0, closed: closed.length }

  let sent = 0, failed = 0
  for (const p of picks) {
    // תופסים את הסבב לפני השליחה. כפילות (ריצה חופפת) → האינדקס הייחודי דוחה, ומדלגים.
    const { data: claim, error: cErr } = await sb.from('wa_alerts').insert({
      coach_email: s.coach_email, client_email: p.client_email, trigger_message_id: p.message.id,
      to_phone: to, status: 'pending',
    }).select('id').single()
    if (cErr || !claim) {
      if (cErr?.code !== '23505') console.error('[wa-escalate] claim', s.coach_email, cErr?.message)
      continue
    }
    const payload = templatePayload({
      to, templateName: TEMPLATE, clientName: nameOf.get(p.client_email) || p.client_email.split('@')[0],
      waited: waitedText(now.getTime() - Date.parse(p.message.created_at)),
      message: p.message, pending: p.pending, urgent: p.urgent,
    })
    const r = await sendTemplate(payload)
    const upd = () => sb.from('wa_alerts').update({ status: r.status, wamid: r.wamid, error: r.error }).eq('id', claim.id)
    let { error: uErr } = await upd()
    if (uErr) ({ error: uErr } = await upd())
    if (uErr) console.error('[wa-escalate] update', claim.id, uErr.message)
    if (r.status === 'sent') sent++
    else { failed++; console.error(`[wa-escalate] ${s.coach_email} → ${p.client_email} (${r.status}):`, r.error) }
  }
  return { coach: s.coach_email, sent, failed, closed: closed.length }
}

Deno.serve(async (req) => {
  /* רק המתזמן (pg_cron) עם מפתח השרת — כמו autopilot ו-checkin-reminder */
  if (req.headers.get('Authorization') !== `Bearer ${SERVICE_KEY}`) {
    return new Response('Unauthorized', { status: 401 })
  }
  const now = new Date()
  if (isShabbat(now)) return new Response('ok — shabbat', { status: 200 })
  if (!KAPSO_KEY || !PHONE_ID) return new Response('not configured', { status: 503 })

  const { data: settings, error } = await sb.from('coach_wa_settings')
    .select('coach_email, phone, minutes, verified_phone').eq('enabled', true).not('verified_phone', 'is', null)
  if (error) return new Response('error: ' + error.message, { status: 500 })
  if (!settings?.length) return new Response('ok — no coaches', { status: 200 })

  const results = await Promise.allSettled((settings as Setting[]).map(s => runCoach(s, now)))
  const summary = results.map(r => r.status === 'fulfilled' ? r.value : { error: String(r.reason) })
  return new Response(JSON.stringify(summary), { status: 200, headers: { 'Content-Type': 'application/json' } })
})
