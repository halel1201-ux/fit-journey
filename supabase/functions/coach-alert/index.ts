/**
 * coach-alert — Fit Journey activity guard
 * A logged-in coach's browser calls this on a SEVERE activity event (scraping,
 * devtools, mass export...). We verify the JWT, take the coach identity from the
 * TOKEN (not client-supplied — unforgeable), then notify the admin: a
 * coach_notifications row (bell) + an OneSignal push. Also mirrors the event into
 * coach_activity server-side so an alert is recorded even if the client flush is
 * blocked/tampered.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL   = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY    = Deno.env.get('ADMIN_DB_KEY')!
const ANON_KEY       = 'sb_publishable_k3M7SfBeiBGs3rTKewBzWQ_7RHRskB9'
const ONESIGNAL_APP_ID = 'fe16a494-b8de-47e9-8a29-de052e048ec8'
const ONESIGNAL_REST   = Deno.env.get('ONESIGNAL_REST_KEY') || ''   // ב-Secrets בלבד — היה קשיח בריפו ציבורי
const ADMIN_EMAIL    = 'halel1201@gmail.com'
const PUSH_ACCOUNTS  = [ADMIN_EMAIL, 'halelsheli@gmail.com']   // הפעמון נשאר אצל ADMIN_EMAIL

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

/* ── פוש לכל המכשירים (push_devices, מ-13/12/2026) — זהה לשאר הפונקציות ──
   על שגיאה (הטבלה חסרה) נופלים ל-push_tokens; על תוצאה ריקה לא נופלים. */
// deno-lint-ignore no-explicit-any
async function deviceIds(db: any, emails: string[]): Promise<string[]> {
  const list = [...new Set(emails.filter(Boolean))]
  if (!list.length) return []
  const d = await db.from('push_devices').select('onesignal_player_id').in('user_email', list)
  const rows = d.error
    ? (await db.from('push_tokens').select('onesignal_player_id').in('user_email', list)).data
    : d.data
  return [...new Set((rows ?? []).map((r: { onesignal_player_id?: string }) => r.onesignal_player_id).filter(Boolean))] as string[]
}
/* OneSignal מחזיר 200 גם כשאף מכשיר לא מנוי (id ריק). מזהים שהוא מסמן כלא קיימים יוצאים מהרשימה. */
// deno-lint-ignore no-explicit-any
async function osDelivered(db: any, res: Response, tag: string): Promise<boolean> {
  // deno-lint-ignore no-explicit-any
  let j: any = null
  try { j = await res.json() } catch { /* גוף ריק */ }
  const bad = j?.errors?.invalid_player_ids
  if (Array.isArray(bad) && bad.length) {
    await db.from('push_devices').delete().in('onesignal_player_id', bad.slice(0, 200)).then(() => {}, () => {})
  }
  if (!res.ok || !j?.id) console.error(`${tag}: פוש לא נמסר`, res.status, JSON.stringify(j ?? '').slice(0, 300))
  return res.ok && !!j?.id
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'content-type': 'application/json' } })

const EVENT_HE: Record<string, string> = {
  rapid_access: 'גישה מהירה להרבה לקוחות (חשד לגרידה)',
  devtools: 'פתח כלי מפתחים (DevTools)',
  export: 'ייצוא/הורדת מידע',
  mass_copy: 'העתקה מרובה',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return json({ error: 'no auth' }, 401)
    const { data: { user }, error } = await createClient(SUPABASE_URL, ANON_KEY).auth.getUser(token)
    if (error || !user?.email) return json({ error: 'unauthorized' }, 401)
    const coachEmail = user.email                 // authoritative identity from the token
    if (coachEmail === ADMIN_EMAIL) return json({ ok: true, skipped: 'admin' })

    const body = await req.json().catch(() => ({}))
    const event = String(body.event || 'alert').slice(0, 40)
    // meta נכנס לפעמון של הבעלים כמו שהוא — לא מקבלים אובייקט ענק מהדפדפן
    const meta = (body.meta && typeof body.meta === 'object' && JSON.stringify(body.meta).length <= 2000) ? body.meta : {}
    const role = String(body.coach_role || '').slice(0, 20)

    /* רק מאמן. עד 12/2026 כל משתמש מחובר — גם מתאמן — יכול היה להציף
       את הבעלים בהתראות push ובפעמון. */
    const { data: c } = await admin.from('coaches').select('name').eq('email', coachEmail).maybeSingle()
    if (!c) return json({ error: 'forbidden' }, 403)
    const coachName = c.name || coachEmail.split('@')[0]
    const label = EVENT_HE[event] || event

    /* תקרה: עד ALERTS_PER_HOUR התראות לבעלים לשעה לכל מאמן. שורת הפעילות
       נרשמת תמיד; רק הפעמון וה-push נעצרים, כדי שלולאה בדפדפן (או מי
       שמנסה להציף) לא תקבור את ההתראות האמיתיות. */
    const ALERTS_PER_HOUR = 10
    const { count: recent } = await admin.from('coach_notifications')
      .select('*', { count: 'exact', head: true })
      .eq('coach_email', ADMIN_EMAIL).eq('client_email', coachEmail)
      .eq('data->>kind', 'coach_activity_alert')
      .gte('created_at', new Date(Date.now() - 3600_000).toISOString())
    const throttled = (recent ?? 0) >= ALERTS_PER_HOUR

    // 1. authoritative activity row
    await admin.from('coach_activity').insert({
      coach_email: coachEmail, coach_role: role || null, event, severity: 'alert',
      meta, session_id: String(body.session_id || '').slice(0, 60), ua: (req.headers.get('user-agent') || '').slice(0, 200),
    })

    if (throttled) return json({ ok: true, throttled: true })

    // 2. admin bell notification
    await admin.from('coach_notifications').insert({
      coach_email: ADMIN_EMAIL, client_email: coachEmail, client_name: coachName, read: false,
      data: { kind: 'coach_activity_alert', event, label, meta, coach_role: role },
    })

    // 3. push to admin — לכל המכשירים של שני החשבונות של הלל (כמו coaching-lead)
    try {
      const ids = await deviceIds(admin, PUSH_ACCOUNTS)
      if (ids.length) {
        const r = await fetch('https://onesignal.com/api/v1/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${ONESIGNAL_REST}` },
          body: JSON.stringify({
            app_id: ONESIGNAL_APP_ID,
            include_subscription_ids: ids,
            headings: { he: `🛡️ התראת פעילות — ${coachName}`, en: 'Activity alert' },
            contents: { he: label, en: label },
          }),
        })
        await osDelivered(admin, r, 'coach-alert')
      }
    } catch (_) { /* push is best-effort */ }

    return json({ ok: true })
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500)
  }
})
