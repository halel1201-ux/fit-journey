/**
 * push-send — התראת push בשם המשתמש המחובר (Fit Journey)
 *
 * עד 12/2026 הדפדפן שלח ישירות ל-OneSignal, עם מפתח ה-REST כתוב בקוד של
 * coach.html ו-dashboard.html — בריפו ציבורי. כל מי שפתח את קוד המקור
 * יכול היה לשלוח התראה לכל מכשיר רשום, בשם האפליקציה. עכשיו המפתח יושב
 * רק ב-Secrets (ONESIGNAL_REST_KEY), והשרת מחליט למי מותר לשלוח:
 *
 *   • מתאמן → המאמן שלו (clients.coach_email)
 *   • מאמן  → מתאמן שלו (clients.coach_email = המאמן)
 *   • סגן   → מתאמן שהבכיר הצמיד לו — רק כשהסגן פעיל אצל הבכיר והבכיר
 *             הוא באמת המאמן של המתאמן (אותו כלל כמו is_deputy_client)
 *   • הבעלים → כל אחד
 *
 * הנמענים נשלחים כמיילים; מזהה המכשיר נקרא כאן מ-push_tokens. הדפדפן
 * כבר לא צריך (ואחרי 02b גם לא יוכל) לקרוא מזהים של אחרים.
 *
 * POST { to: string[] (מיילים), title: string, body: string }
 *   → { ok, sent, denied }   sent = מכשירים שקיבלו · denied = נמענים לא מורשים
 *
 * נפרס עם verify_jwt כבוי, כמו שאר הפונקציות — ה-JWT נבדק כאן.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY      = Deno.env.get('ADMIN_DB_KEY')!
const ANON_KEY         = 'sb_publishable_k3M7SfBeiBGs3rTKewBzWQ_7RHRskB9'   // מפתח ציבורי, לא סוד
const OWNER            = 'halel1201@gmail.com'
const ONESIGNAL_APP_ID = 'fe16a494-b8de-47e9-8a29-de052e048ec8'           // מזהה ציבורי, לא סוד
const ONESIGNAL_KEY    = Deno.env.get('ONESIGNAL_REST_KEY') || ''

const MAX_RECIPIENTS = 500
const MAX_TITLE      = 100
const MAX_BODY       = 1000
const IN_CHUNK       = 100    // רשימות ארוכות ב-.in() נשברות על אורך ה-URL
const OS_CHUNK       = 2000

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

/* ── פוש לכל המכשירים (push_devices, מ-13/12/2026) ──
   push_tokens מחזיק רק את המכשיר האחרון לכל חשבון; push_devices זוכר עד 5.
   אם הטבלה עוד לא קיימת (שגיאה) — חוזרים ל-push_tokens. על תוצאה ריקה לא חוזרים:
   מכשיר שעבר לחשבון אחר לא יקבל את הפוש של החשבון הקודם. */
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
/* OneSignal מחזיר 200 גם כשאף מכשיר לא מנוי (id ריק) — זה לא נחשב כנשלח.
   מזהים שהוא מסמן כלא קיימים יוצאים מהרשימה. */
// deno-lint-ignore no-explicit-any
async function osDelivered(db: any, res: Response, tag: string): Promise<boolean> {
  // deno-lint-ignore no-explicit-any
  let j: any = null
  try { j = await res.json() } catch { /* גוף ריק */ }
  const bad = j?.errors?.invalid_player_ids
  if (Array.isArray(bad) && bad.length) {
    await db.from('push_devices').delete().in('onesignal_player_id', bad.slice(0, 200)).then(() => {}, () => {})
  }
  if (!res.ok) console.error(`${tag}: פוש נכשל`, res.status, JSON.stringify(j ?? '').slice(0, 300))
  return res.ok && !!j?.id
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'content-type': 'application/json' } })

function chunks<T>(arr: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}
const low = (e: unknown) => String(e || '').trim().toLowerCase()

/* מי מהנמענים מותר לקורא. כל שאילתה שנכשלת מחזירה פחות מורשים —
   לעולם לא יותר: כישלון סוגר, לא פותח. */
async function allowedRecipients(caller: string, to: string[]): Promise<Set<string>> {
  if (caller === OWNER) return new Set(to)
  const want = new Set(to)
  const ok = new Set<string>()

  const [{ data: mine }, { data: me }, { data: assigned }] = await Promise.all([
    // המתאמנים שלי (בלי .in על כל הרשימה — מסננים כאן)
    sb.from('clients').select('email').eq('coach_email', caller),
    // המאמן שלי, אם אני מתאמן
    sb.from('clients').select('coach_email').eq('email', caller).maybeSingle(),
    // מתאמנים שהוצמדו אליי כסגן
    sb.from('client_deputies').select('client_email,senior_email').eq('deputy_email', caller),
  ])

  for (const c of mine || []) if (want.has(low(c.email))) ok.add(low(c.email))
  if (me?.coach_email && want.has(low(me.coach_email))) ok.add(low(me.coach_email))

  const cand = (assigned || []).filter(a => want.has(low(a.client_email)))
  if (cand.length) {
    const seniors = [...new Set(cand.map(a => a.senior_email))]
    const { data: active } = await sb.from('coach_deputies').select('senior_email')
      .eq('deputy_email', caller).eq('active', true).in('senior_email', seniors)
    const activeSet = new Set((active || []).map(a => a.senior_email))
    const coachOf = new Map<string, string>()
    for (const part of chunks([...new Set(cand.map(a => a.client_email))], IN_CHUNK)) {
      const { data: rows } = await sb.from('clients').select('email,coach_email').in('email', part)
      for (const r of rows || []) coachOf.set(r.email, r.coach_email)
    }
    for (const a of cand) {
      if (activeSet.has(a.senior_email) && coachOf.get(a.client_email) === a.senior_email) ok.add(low(a.client_email))
    }
  }
  return ok
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return json({ error: 'לא מזוהה' }, 401)
    const { data: { user }, error } = await createClient(SUPABASE_URL, ANON_KEY).auth.getUser(token)
    if (error || !user?.email) return json({ error: 'לא מזוהה' }, 401)
    const caller = low(user.email)

    const body = await req.json().catch(() => ({}))
    const title = String(body.title || '').trim().slice(0, MAX_TITLE)
    const text  = String(body.body || '').trim().slice(0, MAX_BODY)
    if (!title || !text) return json({ error: 'חסרים כותרת או תוכן' }, 400)

    const raw = Array.isArray(body.to) ? body.to : [body.to]
    const to = [...new Set(raw.map(low).filter((e: string) => e.includes('@') && e !== caller))] as string[]
    if (!to.length) return json({ ok: true, sent: 0, denied: 0 })
    if (to.length > MAX_RECIPIENTS) return json({ error: 'יותר מדי נמענים' }, 400)

    const allowed = [...await allowedRecipients(caller, to)]
    const denied = to.length - allowed.length
    if (!allowed.length) return json({ ok: true, sent: 0, denied })
    if (!ONESIGNAL_KEY) return json({ ok: false, sent: 0, denied, error: 'ONESIGNAL_REST_KEY is not set' }, 503)

    const ids = new Set<string>()
    for (const part of chunks(allowed, IN_CHUNK)) {
      for (const id of await deviceIds(sb, part)) ids.add(id)
    }

    let sent = 0
    for (const part of chunks([...ids], OS_CHUNK)) {
      const res = await fetch('https://onesignal.com/api/v1/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${ONESIGNAL_KEY}` },
        body: JSON.stringify({
          app_id: ONESIGNAL_APP_ID,
          include_subscription_ids: part,
          headings: { he: title, en: title },
          contents: { he: text, en: text },
        }),
      })
      if (await osDelivered(sb, res, '[push-send]')) sent += part.length
    }
    return json({ ok: true, sent, denied })
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500)
  }
})
