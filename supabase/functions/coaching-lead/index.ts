/**
 * coaching-lead — טופס "השאירו פרטים" בדף הנחיתה (ציבורי, במקום מחירי הליווי).
 * שומר את הליד בטבלה coaching_leads (service_role — אין הרשאת כתיבה לאנונימי)
 * ומודיע להלל בשלוש דרכים: התראה לטלפון (OneSignal), פעמון באפליקציה, ומייל.
 *
 * עד 10/12/2026 נשלח רק מייל, בלי לבדוק שהוא יצא. ליד מ-10/11 נשאר בלי
 * התראה. עכשיו: פוש לכל מכשיר רשום של הלל, פעמון, ותשובת המייל נבדקת ונרשמת ביומן.
 *
 * הגנות: שדה מלכודת לבוטים, אימות שם וטלפון, אותו טלפון פעם ב-10 דקות
 * (נחשב הצלחה — בלי כפילות), ותקרה כללית של 40 לידים ב-10 דקות.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SB_URL') ?? Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY  = Deno.env.get('ADMIN_DB_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const WEB3FORMS_KEY = Deno.env.get('WEB3FORMS_KEY') ?? ''
const NOTIFY_EMAIL  = Deno.env.get('INTAKE_NOTIFY_EMAIL') ?? 'halel1201@gmail.com'
const ONESIGNAL_APP_ID = 'fe16a494-b8de-47e9-8a29-de052e048ec8'
const ONESIGNAL_REST   = Deno.env.get('ONESIGNAL_REST_KEY') ?? ''   // ב-Secrets בלבד
/* החשבונות של הלל: המנהל, וחשבון המאמן שמחובר בטלפון */
const HALEL_ACCOUNTS = ['halel1201@gmail.com', 'halelsheli@gmail.com']
const BELL_COACH     = 'halelsheli@gmail.com'   // כמו lead-capture (צ'אט הלידים)

/* ── פוש לכל המכשירים (push_devices, מ-13/12/2026) ──
   push_tokens מחזיק רק את המכשיר האחרון לכל חשבון; push_devices זוכר עד 5.
   אם הטבלה עוד לא קיימת (שגיאה) — חוזרים ל-push_tokens. */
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
/* OneSignal מחזיר 200 גם כשאף מכשיר לא מנוי (id ריק). מזהים לא קיימים יוצאים מהרשימה. */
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
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })

const clip = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)

  try {
    const body = await req.json().catch(() => ({}))

    // בוט שמילא את השדה הנסתר — עונים "הצלחה" ולא שומרים כלום
    if (clip(body.website, 200)) return json({ ok: true })

    const name = clip(body.full_name, 80)
    if (name.length < 2) return json({ error: 'נא למלא שם' }, 400)

    // טלפון: ספרות בלבד (ו-+ בהתחלה), ישראלי — 0 או 972 ואחריהם 8-9 ספרות
    let phone = String(body.phone ?? '').replace(/[^\d+]/g, '')
    if (!/^(\+972|972|0)\d{8,9}$/.test(phone)) return json({ error: 'מספר הטלפון לא תקין' }, 400)
    if (phone.startsWith('972')) phone = '+' + phone

    const gender = body.gender === 'women' ? 'women' : body.gender === 'men' ? 'men' : null
    const plan = clip(body.plan_interest, 40) || null
    const goal = clip(body.goal, 60) || null
    const source = clip(body.source, 40) || 'landing'

    const admin = createClient(SUPABASE_URL, SERVICE_KEY)
    const since = new Date(Date.now() - 10 * 60 * 1000).toISOString()

    const { count: same } = await admin.from('coaching_leads')
      .select('id', { count: 'exact', head: true }).eq('phone', phone).gte('created_at', since)
    if ((same ?? 0) > 0) return json({ ok: true, duplicate: true })

    const { count: recent } = await admin.from('coaching_leads')
      .select('id', { count: 'exact', head: true }).gte('created_at', since)
    if ((recent ?? 0) >= 40) return json({ error: 'עומס זמני, נסו שוב בעוד כמה דקות' }, 429)

    const { data: row, error } = await admin.from('coaching_leads')
      .insert({ full_name: name, phone, gender, plan_interest: plan, goal, source })
      .select('id').single()
    if (error) return json({ error: error.message }, 400)

    const intl = phone.replace(/^\+/, '').replace(/^0/, '972')
    const summary = [goal ? `מטרה: ${goal}` : '', plan ? `מסלול: ${plan}` : '', source !== 'landing' ? `מקור: ${source}` : '']
      .filter(Boolean).join(' · ')

    // ── 1. התראה לטלפון: כל מכשיר רשום של הלל ──
    try {
      const ids = await deviceIds(admin, HALEL_ACCOUNTS)
      if (!ONESIGNAL_REST) console.error('coaching-lead: ONESIGNAL_REST_KEY חסר — אין פוש')
      else if (!ids.length) console.error('coaching-lead: אין מכשיר רשום לפוש')
      else {
        const r = await fetch('https://onesignal.com/api/v1/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${ONESIGNAL_REST}` },
          body: JSON.stringify({
            app_id: ONESIGNAL_APP_ID,
            include_subscription_ids: ids,
            headings: { he: `📞 ליד חדש — ${name}`, en: `New lead — ${name}` },
            contents: { he: `${phone}${summary ? ' · ' + summary : ''}`, en: phone },
            url: 'https://fitjourney-net.com/admin.html',
          }),
        })
        await osDelivered(admin, r, 'coaching-lead')
      }
    } catch (e) { console.error('coaching-lead: פוש נכשל', String(e)) }

    // ── 2. פעמון באפליקציה (כמו לידים מהצ'אט) ──
    await admin.from('coach_notifications').insert({
      coach_email: BELL_COACH, client_email: '', client_name: name, read: false,
      data: { kind: 'new_lead', source: 'landing-form', phone, note: summary || null },
    }).then(({ error: e }) => { if (e) console.error('coaching-lead: פעמון נכשל', e.message) })

    // ── 3. מייל (Web3Forms) — עכשיו התשובה נבדקת ──
    if (!WEB3FORMS_KEY) console.error('coaching-lead: WEB3FORMS_KEY חסר — אין מייל')
    else {
      const hello = `היי ${name}, כאן הלל מ-FJ. ראיתי שהשארת פרטים באתר על ליווי אישי${plan ? ` (${plan})` : ''} 💪`
      const lines = [
        `ליד חדש מדף הנחיתה — ${name}`,
        '',
        `טלפון: ${phone}`,
        `וואטסאפ: https://wa.me/${intl}?text=${encodeURIComponent(hello)}`,
        gender ? `מסלול: ${gender === 'women' ? 'נשים' : 'גברים'}` : '',
        plan ? `מתעניין/ת ב: ${plan}` : 'מסלול: לא נבחר',
        goal ? `מטרה: ${goal}` : '',
        '',
        'הלידים מופיעים גם בפאנל הניהול.',
      ].filter((l) => l !== '')
      try {
        const r = await fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            access_key: WEB3FORMS_KEY,
            subject: `📞 ליד חדש לליווי — ${name}`,
            from_name: 'Fit Journey — השארת פרטים',
            email: NOTIFY_EMAIL,
            message: lines.join('\n'),
          }),
        })
        const j = await r.json().catch(() => ({}))
        if (!r.ok || j?.success === false) console.error('coaching-lead: מייל נכשל', r.status, String(j?.message ?? '').slice(0, 300))
      } catch (e) { console.error('coaching-lead: מייל נכשל', String(e)) }
    }

    return json({ ok: true, id: row.id })
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500)
  }
})
