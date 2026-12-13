/**
 * lead-capture — public endpoint for the landing-page chat.
 * A visitor leaves name + phone (+ goal); we create a lead in coach_sales for the
 * brand coach and drop a bell notification. No auth (public), input-validated,
 * lightly rate-limited by requiring a plausible name + phone.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY  = Deno.env.get('ADMIN_DB_KEY')!
const BRAND_COACH  = 'halelsheli@gmail.com'   // leads from the marketing site
const ONESIGNAL_APP_ID = 'fe16a494-b8de-47e9-8a29-de052e048ec8'
const ONESIGNAL_REST   = Deno.env.get('ONESIGNAL_REST_KEY') ?? ''   // ב-Secrets בלבד
/* המכשירים שמקבלים פוש על ליד: חשבון המאמן שבטלפון, והמנהל אם הוגדר */
const PUSH_ACCOUNTS = [BRAND_COACH, Deno.env.get('INTAKE_NOTIFY_EMAIL') ?? ''].filter(Boolean)
const sb = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

/* עד 13/12/2026 ליד מהצ'אט יצר רק פעמון — בלי התראה לטלפון. התראה בלבד:
   כישלון נרשם ביומן ולא מפיל את שמירת הליד. */
async function pushLead(name: string, phone: string, note: string) {
  try {
    if (!ONESIGNAL_REST) { console.error('lead-capture: ONESIGNAL_REST_KEY חסר — אין פוש'); return }
    const { data: toks } = await sb.from('push_tokens').select('onesignal_player_id').in('user_email', PUSH_ACCOUNTS)
    const ids = [...new Set((toks ?? []).map((t) => t.onesignal_player_id).filter(Boolean))]
    if (!ids.length) { console.error('lead-capture: אין מכשיר רשום לפוש'); return }
    const heading = `💬 ליד מהצ'אט — ${name}`
    const content = note ? `${phone} · ${note.slice(0, 80)}` : phone
    const r = await fetch('https://onesignal.com/api/v1/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Key ${ONESIGNAL_REST}` },
      body: JSON.stringify({
        app_id: ONESIGNAL_APP_ID,
        include_subscription_ids: ids,
        headings: { he: heading, en: heading },
        contents: { he: content, en: content },
        url: 'https://fitjourney-net.com/coach.html',
      }),
    })
    if (!r.ok) console.error('lead-capture: פוש נכשל', r.status, (await r.text()).slice(0, 300))
  } catch (e) { console.error('lead-capture: פוש נכשל', String(e)) }
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const body = await req.json().catch(() => ({}))
    const name = String(body.name || '').trim().slice(0, 80)
    const phone = String(body.phone || '').replace(/[^\d+\-\s]/g, '').trim().slice(0, 25)
    const note = String(body.note || '').trim().slice(0, 200)
    const digits = phone.replace(/\D/g, '')
    if (name.length < 2) return json({ error: 'שם קצר מדי' }, 400)
    if (digits.length < 9 || digits.length > 15) return json({ error: 'מספר טלפון לא תקין' }, 400)

    // de-dupe: same phone as an open lead in the last 24h → don't create again
    const dayAgo = new Date(Date.now() - 864e5).toISOString()
    const { data: existing } = await sb.from('coach_sales')
      .select('id').eq('coach_email', BRAND_COACH).eq('lead_phone', phone).eq('status', 'lead').gte('created_at', dayAgo).maybeSingle()
    if (existing) return json({ ok: true, deduped: true })

    const { error } = await sb.from('coach_sales').insert({
      coach_email: BRAND_COACH, client_email: '', client_name: name, lead_phone: phone, lead_note: note || null,
      status: 'lead', source: 'chat', plan_price: 0, plan_months: 0,
    })
    if (error) return json({ error: error.message }, 400)

    // bell for the coach
    await sb.from('coach_notifications').insert({
      coach_email: BRAND_COACH, client_email: '', client_name: name, read: false,
      data: { kind: 'new_lead', source: 'chat', phone, note },
    }).then(() => {}, () => {})

    // התראה לטלפון
    await pushLead(name, phone, note)

    return json({ ok: true })
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500)
  }
})
