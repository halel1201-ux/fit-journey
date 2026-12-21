/**
 * wa-inbound — Fit Journey
 * Webhook של Kapso (whatsapp.message.received) על המספר העסקי. verify_jwt כבוי — האימות
 * הוא חתימת HMAC של Kapso (KAPSO_WEBHOOK_SECRET), ונבדק לפני כל דבר אחר.
 * עונים 200 מיד (Kapso מחכה עד 10 שניות) והעבודה ממשיכה ברקע (EdgeRuntime.waitUntil).
 *
 * שני דברים מגיעים לכאן מהמספר של מאמן:
 * 1. "FJ 123456" — אימות המספר מהפאנל. רק אחרי זה (verified_phone = phone) יוצאות אליו התראות.
 * 2. תשובה להתראה של wa-escalate → נשמרת בצ'אט באפליקציה כהודעה ממנו, והמתאמן מקבל פוש.
 * כל הודעה ממספר שלא רשום אצל אף מאמן (מתאמנים, לידים, משפחה) — מתעלמים ממנה, לא שומרים
 * ולא עונים.
 *
 * Secrets (לא בריפו): KAPSO_WEBHOOK_SECRET, KAPSO_API_KEY, KAPSO_PHONE_NUMBER_ID, ONESIGNAL_REST_KEY.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  parseInbound, resolveAlert, verifySignature, verifyCodeIn, SILENT_TYPES, STICKY_MS, type Inbound, type AlertRef,
} from './logic.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined

const SUPABASE_URL     = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY      = Deno.env.get('ADMIN_DB_KEY')!
const WEBHOOK_SECRET   = Deno.env.get('KAPSO_WEBHOOK_SECRET') || ''
const KAPSO_KEY        = Deno.env.get('KAPSO_API_KEY') || ''
const PHONE_ID         = Deno.env.get('KAPSO_PHONE_NUMBER_ID') || ''
const KAPSO_BASE       = 'https://api.kapso.ai/meta/whatsapp/v24.0'
const ONESIGNAL_APP_ID = 'fe16a494-b8de-47e9-8a29-de052e048ec8'
const ONESIGNAL_REST   = Deno.env.get('ONESIGNAL_REST_KEY') || ''
const FETCH_TIMEOUT_MS = 8000
const ALERT_COLS       = 'id, wamid, client_email, coach_email, status, created_at'

const TXT = {
  ambiguous:      'יש כמה הודעות שמחכות לתשובה, אז ההודעה הזאת לא נשלחה. כדי שהתשובה תגיע למתאמן הנכון, לחצו לחיצה ארוכה על ההתראה שלו, בחרו "השב" וכתבו שם.',
  'unknown-quote': 'לא זיהיתי לאיזה מתאמן שייכת ההודעה שציטטת, אז היא לא נשלחה. כדי לענות, לחצו לחיצה ארוכה על הודעת ההתראה עצמה ובחרו "השב".',
  none:           'אין כרגע הודעה פתוחה שמחכה לתשובה, אז ההודעה לא נשלחה לאף אחד. כדי להמשיך שיחה, ענו ב"השב" על ההתראה של המתאמן, או כתבו לו בצ\'אט באפליקציה.',
  textOnly:       'ההודעה לא נשלחה: כרגע רק טקסט עובר לאפליקציה. תמונה, קובץ או הקלטה אפשר לשלוח ישר מהצ\'אט באפליקציה.',
  saveFailed:     'לא הצלחתי לשמור את התשובה בצ\'אט באפליקציה, והיא לא הגיעה למתאמן. נסו לשלוח שוב בעוד רגע.',
  notVerified:    'המספר הזה עוד לא אומת להתראות, אז ההודעה לא נשלחה. בפאנל המאמן, בכרטיס של התראות הוואטסאפ, לוחצים על "אימות בוואטסאפ" ושולחים את ההודעה שנפתחת.',
  badCode:        'הקוד לא תואם. בפאנל המאמן, בכרטיס של התראות הוואטסאפ, לחצו על "אימות בוואטסאפ" ושלחו את ההודעה שנפתחת בלי לשנות אותה.',
  already:        '✅ המספר הזה כבר מאומת להתראות.',
  taken:          'המספר הזה כבר מחובר להתראות של מאמן אחר, אז לא חיברתי אותו. אם זו טעות, דברו איתנו.',
  verifyFailed:   'משהו השתבש באימות. נסו לשלוח את ההודעה שוב בעוד רגע.',
  verifiedOff:    '✅ המספר אומת. ההתראות עדיין כבויות. אפשר להדליק אותן בפאנל המאמן.',
}
const minutesText = (m: number) => m === 30 ? 'חצי שעה' : m === 60 ? 'שעה' : m === 120 ? 'שעתיים' : `${m} דקות`
const verifiedOn = (m: number) =>
  `✅ המספר אומת. מעכשיו, כשמתאמן מחכה לתשובה בצ'אט באפליקציה יותר מ${minutesText(m)}, תגיע לכאן הודעה. אפשר לענות עליה ישר מכאן ב"השב", והתשובה תגיע אליו לאפליקציה.`

const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

/* הודעה למאמן בוואטסאפ — הוא כתב לנו עכשיו, אז חלון 24 השעות פתוח ואין צורך בתבנית. מחזיר wamid. */
async function replyText(to: string, text: string, replyTo: string): Promise<string | null> {
  if (!KAPSO_KEY || !PHONE_ID) return null
  try {
    const res = await fetch(`${KAPSO_BASE}/${PHONE_ID}/messages`, {
      method: 'POST',
      headers: { 'X-API-Key': KAPSO_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text',
        context: { message_id: replyTo }, text: { body: text },
      }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) { console.error('[wa-inbound] kapso', res.status, (await res.text()).slice(0, 300)); return null }
    // deno-lint-ignore no-explicit-any
    const j: any = await res.json().catch(() => null)
    return j?.messages?.[0]?.id ?? null
  } catch (e) { console.error('[wa-inbound] kapso', e); return null }
}

/* פוש למתאמן — כל המכשירים שלו (push_devices, ואם הטבלה לא זמינה push_tokens) */
async function pushClient(email: string, title: string, body: string) {
  if (!ONESIGNAL_REST) return
  try {
    const d = await sb.from('push_devices').select('onesignal_player_id').eq('user_email', email)
    const rows = d.error ? (await sb.from('push_tokens').select('onesignal_player_id').eq('user_email', email)).data : d.data
    const ids = [...new Set((rows ?? []).map((r: { onesignal_player_id?: string }) => r.onesignal_player_id).filter(Boolean))]
    if (!ids.length) return
    const res = await fetch('https://onesignal.com/api/v1/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${ONESIGNAL_REST}` },
      body: JSON.stringify({ app_id: ONESIGNAL_APP_ID, include_subscription_ids: ids, headings: { he: title, en: title }, contents: { he: body, en: body } }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    if (!res.ok) console.error('[wa-inbound] push', res.status)
  } catch (e) { console.error('[wa-inbound] push', e) }
}

type Setting = { coach_email: string; enabled: boolean; phone: string | null; minutes: number; verify_code: string | null; verified_phone: string | null }

async function verify(inb: Inbound, rows: Setting[], code: string) {
  const row = rows.find(r => r.phone === inb.from && r.verify_code === code)
  if (!row) {
    const mine = rows.find(r => r.phone === inb.from)
    if (mine) await replyText(inb.from, mine.verified_phone === inb.from ? TXT.already : TXT.badCode, inb.id)
    return
  }
  const set = () => sb.from('coach_wa_settings')
    .update({ verified_phone: inb.from, verified_at: new Date().toISOString(), verify_code: null })
    .eq('coach_email', row.coach_email).eq('verify_code', code)
  let { error } = await set()
  if (error?.code === '23505') {
    // המספר מאומת אצל מאמן שכבר החליף מספר (אימות ישן שלא בשימוש) → משחררים ומנסים שוב.
    // מאמן שהמספר הזה עדיין המספר שלו — לא נוגעים, והאימות נכשל.
    await sb.from('coach_wa_settings').update({ verified_phone: null, verified_at: null })
      .eq('verified_phone', inb.from).or(`phone.is.null,phone.neq.${inb.from}`)
    ;({ error } = await set())
  }
  if (error) {
    if (error.code !== '23505') console.error('[wa-inbound] verify', error.message)
    await replyText(inb.from, error.code === '23505' ? TXT.taken : TXT.verifyFailed, inb.id)
    return
  }
  await replyText(inb.from, row.enabled ? verifiedOn(row.minutes) : TXT.verifiedOff, inb.id)
}

async function alertById(id: number, coach: string): Promise<AlertRef | null> {
  const { data } = await sb.from('wa_alerts').select(ALERT_COLS).eq('id', id).eq('coach_email', coach).maybeSingle()
  return (data as AlertRef) ?? null
}

/* "השב" על ההתראה עצמה, או על אחת התשובות/האישורים ששייכו אליה — בלי הגבלת זמן */
async function findQuoted(contextId: string, coach: string): Promise<AlertRef | null> {
  const { data: a } = await sb.from('wa_alerts').select(ALERT_COLS).eq('wamid', contextId).eq('coach_email', coach).maybeSingle()
  if (a) return a as AlertRef
  const { data: r } = await sb.from('wa_alert_replies').select('alert_id').eq('wamid', contextId).not('alert_id', 'is', null).maybeSingle()
  return r?.alert_id ? alertById(r.alert_id, coach) : null
}

async function handle(inb: Inbound) {
  // רק הודעות למספר העסקי שלנו, ורק הודעות של ממש (לא תגובות אימוג'י והודעות מערכת)
  if (!PHONE_ID || inb.phoneNumberId !== PHONE_ID) return
  if (SILENT_TYPES.includes(inb.type)) return

  // 1. רק מספר שמאמן רשם בפאנל. כל השאר — לא נוגעים.
  const { data: found, error: sErr } = await sb.from('coach_wa_settings')
    .select('coach_email, enabled, phone, minutes, verify_code, verified_phone')
    .or(`phone.eq.${inb.from},verified_phone.eq.${inb.from}`)
  if (sErr) { console.error('[wa-inbound] settings', sErr.message); return }
  const rows = (found ?? []) as Setting[]
  if (!rows.length) return

  // 2. אימות המספר
  const code = verifyCodeIn(inb.text)
  if (code) return verify(inb, rows, code)

  const owner = rows.find(r => r.enabled && r.phone === inb.from && r.verified_phone === inb.from)
  if (!owner) {
    // הדליק התראות ועוד לא אימת → מסבירים. כיבה אותן → שקט (אולי הוא כותב לעסק מסיבה אחרת).
    if (rows.some(r => r.enabled && r.phone === inb.from)) await replyText(inb.from, TXT.notVerified, inb.id)
    return
  }
  const coach = owner.coach_email

  // 3. אותו אירוע פעמיים (Kapso שולח שוב) → פעם אחת בלבד
  const { error: dupErr } = await sb.from('wa_alert_replies').insert({ wamid: inb.id, from_phone: inb.from })
  if (dupErr) { if (dupErr.code !== '23505') console.error('[wa-inbound] dedupe', dupErr.message); return }

  if (inb.type !== 'text' || !inb.text) { await replyText(inb.from, TXT.textOnly, inb.id); return }

  // 4. לאיזו התראה זה שייך. בספק — לא שולחים, ומסבירים למאמן למה.
  const now = new Date()
  const quoted = inb.contextId ? await findQuoted(inb.contextId, coach) : null
  const [{ data: recent }, { data: last }] = await Promise.all([
    sb.from('wa_alerts').select(ALERT_COLS)
      .eq('coach_email', coach).eq('to_phone', inb.from).eq('status', 'sent')
      .gte('created_at', new Date(now.getTime() - 24 * 3600 * 1000).toISOString())
      .order('created_at', { ascending: false }).limit(20),
    sb.from('wa_alert_replies').select('alert_id, created_at')
      .eq('from_phone', inb.from).not('alert_id', 'is', null).neq('wamid', inb.id)
      .gte('created_at', new Date(now.getTime() - STICKY_MS).toISOString())
      .order('created_at', { ascending: false }).limit(1),
  ])
  let lastReply: { alert: AlertRef; created_at: string } | null = null
  if (last?.[0]?.alert_id) {
    const a = await alertById(last[0].alert_id, coach)
    if (a) lastReply = { alert: a, created_at: last[0].created_at }
  }
  const r = resolveAlert(inb, { quoted, recent: (recent ?? []) as AlertRef[], lastReply, now })
  if (!r.alert) { await replyText(inb.from, TXT[r.reason], inb.id); return }
  const a = r.alert

  // 5. נשמר בצ'אט כהודעה מהמאמן (הטריגר של האוטופיילוט מדלג על הודעות מאמן)
  const { data: msg, error: insErr } = await sb.from('messages').insert({
    coach_email: a.coach_email, client_email: a.client_email, sender_email: a.coach_email,
    content: inb.text.slice(0, 4000),
  }).select('id').single()
  if (insErr || !msg) {
    console.error('[wa-inbound] insert', insErr?.message)
    await sb.from('wa_alert_replies').delete().eq('wamid', inb.id)   // שליחה חוזרת של אותה הודעה תעבור
    await replyText(inb.from, TXT.saveFailed, inb.id)
    return
  }

  const [, , { data: client }] = await Promise.all([
    sb.from('wa_alerts').update({ status: 'answered', answered_at: now.toISOString() }).eq('id', a.id).eq('status', 'sent'),
    sb.from('wa_alert_replies').update({ alert_id: a.id, message_id: msg.id }).eq('wamid', inb.id),
    sb.from('clients').select('name').eq('email', a.client_email).maybeSingle(),
  ])
  const name = (client as { name?: string } | null)?.name?.trim() || a.client_email.split('@')[0]

  // 6. אישור למאמן עם שם המתאמן, ופוש למתאמן — כמו הודעה רגילה מהפאנל
  const [confirmId] = await Promise.all([
    replyText(inb.from, `✅ נשלח ל${name} בצ'אט באפליקציה`, inb.id),
    pushClient(a.client_email, '💬 הודעה חדשה מהמאמן', inb.text.slice(0, 80)),
  ])
  // "השב" על האישור יגיע לאותו מתאמן
  if (confirmId) await sb.from('wa_alert_replies').insert({ wamid: confirmId, alert_id: a.id })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const raw = await req.text()
  if (!(await verifySignature(raw, req.headers.get('X-Webhook-Signature'), WEBHOOK_SECRET))) {
    return new Response('Invalid signature', { status: 401 })
  }
  let body: unknown
  try { body = JSON.parse(raw) } catch { return new Response('bad json', { status: 400 }) }

  const items = parseInbound(body)
  const work = (async () => {
    for (const inb of items) {
      try { await handle(inb) } catch (e) { console.error('[wa-inbound]', e) }
    }
  })()
  if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime?.waitUntil) EdgeRuntime.waitUntil(work)
  else await work
  return new Response('ok', { status: 200 })
})
