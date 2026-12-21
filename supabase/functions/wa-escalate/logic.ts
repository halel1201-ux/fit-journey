/**
 * wa-escalate — לוגיקה טהורה (בלי רשת ובלי מסד), נבדקת ב-tests/wa-alerts.test.mjs.
 *
 * הודעה של מתאמן בצ'אט באפליקציה שלא נענתה X דקות (ברירת מחדל 30) → התראת וואטסאפ
 * אחת למאמן, עד שהוא עונה. לא בשבת. הודעות אוטומטיות של המערכת לא נספרות.
 *
 * רק תחביר שאפשר למחוק ממנו את הטיפוסים (Node מריץ את הקובץ ישירות בבדיקות, Deno בשרת).
 */

/* התשובה הקבועה של המאמן האוטומטי כשהוא מסמן הודעה כדחופה (autopilot/index.ts).
   תשובה כזאת לא סוגרת את הסבב — ומרגע שהופיעה, רק תשובה של בן אדם סוגרת אותו. */
export const ESCALATION_REPLY_PREFIX = 'שאלה חשובה, סימנתי אותה למאמן'
const ESCALATION_MARK = 'סימנתי אותה למאמן'

/* הודעות שהמערכת כותבת לצ'אט בעצמה. הבדיקות מוודאות שכל קידומת עדיין קיימת במקור שלה,
   כך ששינוי נוסח שם יכשיל אותן במקום להחזיר בשקט את ההצפה. */
export const SYSTEM_TRAINEE_PREFIXES = [
  '⚖️ שקילות השבוע',        // send_weekly_weigh_ins() — כל המתאמנים, שישי 07:00
  '☀️ הפשרתי את הליווי',     // dashboard.html — הודעת יציאה מהקפאה
]
export const SYSTEM_COACH_PREFIXES = [
  '⚖️ הגיע הזמן לעדכון השבועי', // checkin-reminder (כשאין פוש)
  '⏳ ',                        // renewal-nudge — הליווי מסתיים / הסתיים
  '🔒 הגישה למסלול העצמאי',     // renewal-nudge — פרילנסר
  '📅 חודש חדש בליווי התחיל',    // renewal-nudge — חיוב חודשי
  '🎫 ',                        // renewal-nudge — כרטיסייה
  '🎉 התפנה מקום!',             // studio waitlist (SQL)
]

export const LOOKBACK_MS = 48 * 3600 * 1000   // שבת ארוכה מ-24 שעות — הודעה משישי לא נבלעת
const MAX_FAILED = 3

// ── שבת ────────────────────────────────────────────────────────────
const JLM_LAT = 31.778
const JLM_LON = 35.235
const CANDLE_MIN = 40   // מנהג ירושלים — שמרני לכל הארץ
const HAVDALAH_MIN = 50 // שמרני: אחרי צאת הכוכבים בכל הארץ

const rad = (d: number) => d * Math.PI / 180
const deg = (r: number) => r * 180 / Math.PI
const norm = (x: number, m: number) => ((x % m) + m) % m

/** שקיעה (זנית 90.833°) בתאריך הנתון, כזמן UTC. אלגוריתם Almanac for Computers. */
export function sunsetUTC(y: number, m: number, d: number, lat = JLM_LAT, lon = JLM_LON): Date {
  const N = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 0)) / 86400000)
  const lngHour = lon / 15
  const t = N + (18 - lngHour) / 24
  const M = 0.9856 * t - 3.289
  const L = norm(M + 1.916 * Math.sin(rad(M)) + 0.020 * Math.sin(rad(2 * M)) + 282.634, 360)
  let RA = norm(deg(Math.atan(0.91764 * Math.tan(rad(L)))), 360)
  RA = (RA + (Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90)) / 15
  const sinDec = 0.39782 * Math.sin(rad(L))
  const cosDec = Math.cos(Math.asin(sinDec))
  const cosH = (Math.cos(rad(90.833)) - sinDec * Math.sin(rad(lat))) / (cosDec * Math.cos(rad(lat)))
  const H = deg(Math.acos(Math.max(-1, Math.min(1, cosH)))) / 15
  const T = H + RA - 0.06571 * t - 6.622
  const UT = norm(T - lngHour, 24)
  return new Date(Date.UTC(y, m - 1, d) + UT * 3600000)
}

const IL_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Jerusalem', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short',
})

/** שבת: משישי 40 דקות לפני השקיעה ועד שבת 50 דקות אחרי השקיעה (לפי התאריך בישראל). */
export function isShabbat(now: Date): boolean {
  const p: Record<string, string> = {}
  for (const x of IL_FMT.formatToParts(now)) p[x.type] = x.value
  const y = +p.year, m = +p.month, d = +p.day
  if (p.weekday === 'Fri') return now.getTime() >= sunsetUTC(y, m, d).getTime() - CANDLE_MIN * 60000
  if (p.weekday === 'Sat') return now.getTime() < sunsetUTC(y, m, d).getTime() + HAVDALAH_MIN * 60000
  return false
}

// ── טלפון ──────────────────────────────────────────────────────────
/** כל כתיב → ספרות בלבד בפורמט בינלאומי (0 בהתחלה = ישראל). לא תקין → null. */
export function normalizePhone(raw: unknown): string | null {
  let s = String(raw ?? '').replace(/\D/g, '')
  if (s.startsWith('00')) s = s.slice(2)
  else if (s.startsWith('0')) s = '972' + s.slice(1)
  return /^[1-9]\d{9,14}$/.test(s) ? s : null
}

// ── מי מקבל התראה ─────────────────────────────────────────────────
export type Msg = {
  id: string
  client_email: string
  sender_email: string
  is_ai_reply: boolean
  content: string | null
  file_name?: string | null
  created_at: string
}
export type AlertRow = { id?: number; client_email: string; status: string; created_at: string }
export type Pick = { client_email: string; message: Msg; pending: number; urgent: boolean }

const text = (m: Msg) => (m.content ?? '').trim()
const fromTrainee = (m: Msg) => m.sender_email === m.client_email

export function isSystemMessage(m: Msg): boolean {
  const t = text(m)
  if (!t || m.is_ai_reply) return false
  return (fromTrainee(m) ? SYSTEM_TRAINEE_PREFIXES : SYSTEM_COACH_PREFIXES).some(p => t.startsWith(p))
}

export function isEscalationReply(m: Msg): boolean {
  return m.is_ai_reply && text(m).replace(/^["'״׳\s]+/, '').includes(ESCALATION_MARK)
}

/** מעבר אחד על השרשור של מתאמן: מאיפה מתחיל הסבב הפתוח, כמה הודעות בו, והאם הוא דחוף. */
function openRound(list: Msg[]) {
  let first: Msg | null = null, pending = 0, urgent = false
  for (const m of list) {
    if (isSystemMessage(m)) continue
    if (fromTrainee(m)) { if (!first) first = m; pending++; continue }
    if (isEscalationReply(m)) { if (first) urgent = true; continue }
    if (m.is_ai_reply && urgent) continue           // אחרי "דחוף" — רק בן אדם סוגר
    first = null; pending = 0; urgent = false       // תשובה
  }
  return { first, pending, urgent }
}

function byClient(coachEmail: string, messages: Msg[]) {
  const map = new Map<string, Msg[]>()
  for (const m of messages) {
    if (!m.client_email || m.client_email === coachEmail) continue
    const list = map.get(m.client_email) ?? []
    list.push(m)
    map.set(m.client_email, list)
  }
  for (const list of map.values()) list.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
  return map
}

export function pickAlerts(o: { coachEmail: string; messages: Msg[]; alerts: AlertRow[]; now: Date; minutes: number }): Pick[] {
  const nowMs = o.now.getTime()
  const out: Pick[] = []
  for (const [client, list] of byClient(o.coachEmail, o.messages)) {
    const { first, pending, urgent } = openRound(list)
    if (!first) continue
    const at = Date.parse(first.created_at)
    if (nowMs - at < o.minutes * 60000 || nowMs - at > LOOKBACK_MS) continue
    const since = o.alerts.filter(a => a.client_email === client && Date.parse(a.created_at) >= at)
    if (since.some(a => a.status !== 'failed')) continue          // pending / sent / answered / unknown
    if (since.filter(a => a.status === 'failed').length >= MAX_FAILED) continue
    out.push({ client_email: client, message: first, pending, urgent })
  }
  return out.sort((a, b) => Date.parse(a.message.created_at) - Date.parse(b.message.created_at))
}

/** התראות 'sent' שבן אדם כבר ענה אחריהן (המאמן או משנה, גם מהאפליקציה ולא מהוואטסאפ).
    תשובה של המאמן האוטומטי לא סוגרת — כדי ש"השב" של המאמן עדיין יגיע למתאמן הנכון. */
export function closedAlertIds(o: { coachEmail: string; messages: Msg[]; alerts: AlertRow[] }): number[] {
  const threads = byClient(o.coachEmail, o.messages)
  const ids: number[] = []
  for (const a of o.alerts) {
    if (a.status !== 'sent' || a.id == null) continue
    const list = (threads.get(a.client_email) ?? []).filter(m => Date.parse(m.created_at) >= Date.parse(a.created_at))
    const humanAnswer = list.some(m => !fromTrainee(m) && !m.is_ai_reply && !isSystemMessage(m))
    if (humanAnswer) ids.push(a.id)
  }
  return ids
}

/** כמה זמן חיכו, בעברית: "35 דקות", "שעה", "שעתיים", "5 שעות", "יותר מיום". */
export function waitedText(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000))
  if (min < 60) return `${min} דקות`
  const h = Math.floor(min / 60)
  if (h === 1) return 'שעה'
  if (h === 2) return 'שעתיים'
  if (h < 24) return `${h} שעות`
  return 'יותר מיום'
}

// ── גוף ההודעה ל-Kapso (תבנית מאושרת של Meta) ─────────────────────
/* פרמטר בתבנית: בלי שורות חדשות, טאבים או יותר מ-4 רווחים רצופים (דרישת Meta).
   האורך נמדד ביחידות UTF-16 (אימוג'י = 2), והקיצור לפי תווים שלמים — לא חותכים אימוג'י באמצע. */
const param = (s: string, max: number) => {
  const flat = s.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  let out = ''
  for (const ch of flat) {
    if (out.length + ch.length > max - 1) break
    out += ch
  }
  return out + '…'
}

export function templatePayload(o: {
  to: string; templateName: string; clientName: string; waited: string
  message: { content?: string | null; file_name?: string | null }; pending: number; urgent?: boolean
}) {
  const extra = o.pending > 1 ? ` (ועוד ${o.pending - 1} הודעות)` : ''
  const base = (o.message.content ?? '').trim() || `📎 ${o.message.file_name || 'קובץ'}`
  const preview = (o.urgent ? '🚨 ' : '') + param(base, 200 - extra.length - (o.urgent ? 3 : 0)) + extra
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: o.to,
    type: 'template',
    template: {
      name: o.templateName,
      language: { code: 'he' },
      components: [{
        type: 'body',
        parameters: [
          { type: 'text', text: param(o.clientName || 'מתאמן', 60) || 'מתאמן' },
          { type: 'text', text: o.waited },
          { type: 'text', text: preview || '…' },
        ],
      }],
    },
  }
}
