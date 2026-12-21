/**
 * wa-inbound — לוגיקה טהורה, נבדקת ב-tests/wa-alerts.test.mjs.
 *
 * Kapso שולח לכאן כל הודעה שנכנסת למספר העסקי (פורמט v2, אחת או במעטפת batch).
 * רוב ההודעות האלה הן ממתאמנים, לידים ומשפחה — ה-index מתעלם מכל מספר שלא רשום
 * כמספר התראות של מאמן, ולא שומר אותן.
 */

export type Inbound = {
  id: string; from: string; type: string; text: string; contextId: string | null; phoneNumberId: string | null
}

/* סוגים שלא עונים עליהם בכלל: תגובת אימוג'י, הודעות מערכת, ומה ש-Meta לא תומכת בו */
export const SILENT_TYPES = ['reaction', 'unsupported', 'system', 'ephemeral', 'request_welcome']

// deno-lint-ignore no-explicit-any
function one(e: any, topPhoneId: unknown): Inbound | null {
  const m = e?.message
  if (!m || typeof m !== 'object' || !m.id) return null
  if (m.kapso?.direction && m.kapso.direction !== 'inbound') return null
  const from = String(m.from || e?.conversation?.phone_number || '').replace(/\D/g, '')
  if (!from) return null
  const pid = e?.phone_number_id ?? e?.conversation?.phone_number_id ?? topPhoneId
  return {
    id: String(m.id),
    from,
    type: String(m.type || 'unknown'),
    text: m.type === 'text' ? String(m.text?.body ?? '').trim() : '',
    contextId: m.context?.id ? String(m.context.id) : null,
    phoneNumberId: pid ? String(pid) : null,
  }
}

export function parseInbound(body: unknown): Inbound[] {
  // deno-lint-ignore no-explicit-any
  const b = body as any
  if (!b || typeof b !== 'object') return []
  const items = b.batch === true && Array.isArray(b.data) ? b.data : [b]
  return items.map((e: unknown) => one(e, b.phone_number_id)).filter((x: Inbound | null): x is Inbound => !!x)
}

/** "FJ 123456" (או fj-123456) — הודעת האימות שהמאמן שולח מהמספר שלו. */
export function verifyCodeIn(text: string): string | null {
  const m = /(?:^|\s)FJ[\s-]?(\d{6})(?:\s|$)/i.exec(text || '')
  return m ? m[1] : null
}

export type AlertRef = { id: number; wamid: string | null; client_email: string; coach_email: string; status: string; created_at: string }

export const STICKY_MS = 15 * 60 * 1000

/**
 * לאיזו התראה שייכת התשובה של המאמן. אף פעם לא מנחשים כשיש ספק:
 * - ציטוט ("השב"): רק ההתראה שצוטטה, או ההתראה שהתשובה שצוטטה שייכת אליה. ציטוט של משהו אחר → unknown-quote.
 * - בלי ציטוט: אם ענה לאיזו התראה ב-15 הדקות האחרונות — ממשיכים אותה שיחה, אלא אם מאז
 *   הגיעה התראה פתוחה אחרת (אז לא ברור למי הוא עונה).
 *   אחרת רק אם יש בדיוק התראה פתוחה אחת (recent = התראות 'sent' ב-24 השעות האחרונות).
 */
export function resolveAlert(
  inb: { contextId: string | null },
  o: { quoted: AlertRef | null; recent: AlertRef[]; lastReply: { alert: AlertRef; created_at: string } | null; now: Date },
): { alert: AlertRef; reason?: undefined } | { alert?: undefined; reason: 'ambiguous' | 'none' | 'unknown-quote' } {
  if (inb.contextId) return o.quoted ? { alert: o.quoted } : { reason: 'unknown-quote' }
  const live = o.recent.filter(a => a.status !== 'failed')
  const last = o.lastReply
  if (last && o.now.getTime() - Date.parse(last.created_at) <= STICKY_MS) {
    const newer = live.some(a => a.id !== last.alert.id && Date.parse(a.created_at) > Date.parse(last.created_at))
    return newer ? { reason: 'ambiguous' } : { alert: last.alert }
  }
  if (live.length === 1) return { alert: live[0] }
  return { reason: live.length > 1 ? 'ambiguous' : 'none' }
}

/** X-Webhook-Signature = hex(HMAC-SHA256(secret, raw body)), בלי קידומת. השוואה בזמן קבוע. */
export async function verifySignature(raw: string, sig: string | null | undefined, secret: string): Promise<boolean> {
  if (!secret || !sig || !/^[0-9a-f]{64}$/i.test(sig)) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(raw)))
  const want = sig.toLowerCase()
  let diff = 0
  for (let i = 0; i < 32; i++) diff |= mac[i] ^ parseInt(want.slice(i * 2, i * 2 + 2), 16)
  return diff === 0
}
