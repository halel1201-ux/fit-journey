/**
 * supplement-remind — תזכורת לתוספים בשעה שהמאמן קבע
 *
 * cron (Authorization: Bearer <ADMIN_DB_KEY>), כל 5 דקות, ורק כשיש למי לשלוח
 * (ה-WHERE בפקודת התזמון, ראו 2026-12-31_supplements.sql).
 * כל ההחלטות במסד: supplement_reminders_claim() מחזירה מתאמן ורשימת שמות,
 * ומסמנת שהתזכורת יצאה. כאן רק שולחים. כמה תוספים באותה שעה = התראה אחת.
 *
 * מי שאין לו מכשיר רשום להתראות לא מקבל כלום: הודעת צ'אט על כל תוסף
 * הייתה מציפה את השיחה עם המאמן.
 * ?dry=1 — מחזיר כמה היו מקבלים, בלי לשלוח ובלי לסמן.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY  = Deno.env.get('ADMIN_DB_KEY')!
const ONESIGNAL_APP_ID = 'fe16a494-b8de-47e9-8a29-de052e048ec8'           // מזהה ציבורי, לא סוד
const ONESIGNAL_KEY    = Deno.env.get('ONESIGNAL_REST_KEY') || ''

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } })

const TITLE = '💊 הגיע הזמן לתוספים'
/* "קריאטין, אומגה 3 ומגנזיום" */
const listText = (n: string[]) => n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} ו${/^[א-ת]/.test(n[n.length - 1]) ? '' : '-'}${n[n.length - 1]}`

/* OneSignal מחזיר 200 גם כשאף מכשיר לא מנוי. מזהים לא קיימים יוצאים מהרשימה,
   כמו ב-checkin-reminder */
async function push(email: string, names: string[]): Promise<'sent' | 'none' | 'fail'> {
  const { data, error } = await sb.from('push_devices').select('onesignal_player_id').eq('user_email', email)
  if (error) { console.error('supplement-remind: push_devices', error.message); return 'fail' }
  const ids = [...new Set((data ?? []).map((r: { onesignal_player_id?: string }) => r.onesignal_player_id).filter(Boolean))]
  if (!ids.length) return 'none'
  const body = listText(names)
  const res = await fetch('https://onesignal.com/api/v1/notifications', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${ONESIGNAL_KEY}` },
    body: JSON.stringify({
      app_id: ONESIGNAL_APP_ID, include_subscription_ids: ids,
      headings: { he: TITLE, en: TITLE }, contents: { he: body, en: body },
      web_url: 'https://fitjourney-net.com/dashboard.html?go=supplements',
    }),
  })
  // deno-lint-ignore no-explicit-any
  let j: any = null
  try { j = await res.json() } catch { /* גוף ריק */ }
  const bad = j?.errors?.invalid_player_ids
  if (Array.isArray(bad) && bad.length) await sb.from('push_devices').delete().in('onesignal_player_id', bad.slice(0, 200)).then(() => {}, () => {})
  if (!res.ok) { console.error('supplement-remind: פוש נכשל', res.status); return res.status === 429 || res.status >= 500 ? 'fail' : 'none' }
  return j?.id ? 'sent' : 'none'
}

Deno.serve(async (req) => {
  if ((req.headers.get('Authorization') || '') !== `Bearer ${SERVICE_KEY}`) return json({ error: 'לא מורשה' }, 401)
  try {
    if (new URL(req.url).searchParams.get('dry') === '1') {
      const { data, error } = await sb.rpc('supplement_reminders_list')
      if (error) throw error
      return json({ dry: true, items: (data ?? []).length, clients: new Set((data ?? []).map((r: { client_email: string }) => r.client_email)).size })
    }
    /* בלי מפתח לא תופסים: אחרת התזכורת הייתה מסומנת כנשלחה ולא יוצאת */
    if (!ONESIGNAL_KEY) return json({ error: 'NO ONESIGNAL KEY' }, 503)
    const { data, error } = await sb.rpc('supplement_reminders_claim')
    if (error) throw error
    const rows = (data ?? []) as { client_email: string; names: string[]; ids: string[] }[]
    let sent = 0
    const retry: string[] = []
    for (let i = 0; i < rows.length; i += 10) {
      const part = rows.slice(i, i + 10)
      const r = await Promise.all(part.map(x => push(x.client_email, x.names).catch(() => 'fail' as const)))
      r.forEach((v, k) => { if (v === 'sent') sent++; else if (v === 'fail') retry.push(...part[k].ids) })
    }
    /* תקלה זמנית: משחררים, והריצה הבאה (עד חצי שעה מהשעה שנקבעה) מנסה שוב */
    if (retry.length) await sb.from('supplements').update({ reminded_on: null }).in('id', retry)
    return json({ ok: true, due: rows.length, sent, retry: retry.length })
  } catch (e) {
    console.error('supplement-remind', (e as Error).message)
    return json({ error: 'failed' }, 500)
  }
})
