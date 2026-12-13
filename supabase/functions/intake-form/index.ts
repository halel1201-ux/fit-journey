/**
 * intake-form — שאלון קליטה מדף הנחיתה (ציבורי).
 * מקבל את התשובות + PDF (base64) שנוצר בדפדפן, שומר ב-DB וב-Storage,
 * ושולח מייל למאמן עם כל התשובות + קישור להורדת ה-PDF.
 *
 * ה-PDF נוצר בצד הלקוח (הדפדפן מרנדר עברית נכון), וההעלאה נעשית כאן עם
 * service_role — כך שאין צורך לפתוח הרשאות כתיבה ל-anon.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SB_URL') ?? Deno.env.get('SUPABASE_URL') ?? ''
const SERVICE_KEY  = Deno.env.get('ADMIN_DB_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const WEB3FORMS_KEY = Deno.env.get('WEB3FORMS_KEY') ?? ''
const NOTIFY_EMAIL  = Deno.env.get('INTAKE_NOTIFY_EMAIL') ?? 'halel1201@gmail.com'
const RESEND_KEY    = Deno.env.get('RESEND_API_KEY') ?? ''
/* כתובת השולח חייבת להיות בדומיין מאומת אצל ספק המייל. ברירת
   המחדל היא דומיין הבדיקה שלו — עובד מיד, בלי הגדרת DNS. */
const MAIL_FROM     = Deno.env.get('INTAKE_MAIL_FROM') ?? 'Fit Journey <onboarding@resend.dev>'
const BUCKET = 'client-files'
const ONESIGNAL_APP_ID = 'fe16a494-b8de-47e9-8a29-de052e048ec8'
const ONESIGNAL_REST   = Deno.env.get('ONESIGNAL_REST_KEY') ?? ''   // ב-Secrets בלבד
/* המכשירים שמקבלים את ההתראה: המנהל, וחשבון המאמן שמחובר בטלפון (כמו coaching-lead) */
const PUSH_ACCOUNTS = [NOTIFY_EMAIL, 'halelsheli@gmail.com']

/* פוש לטלפון של הלל. התראה בלבד: כישלון נרשם ביומן ולא מפיל את השליחה. */
// deno-lint-ignore no-explicit-any
async function pushToOwner(admin: any, heading: string, content: string): Promise<boolean> {
  try {
    if (!ONESIGNAL_REST) { console.error('intake-form: ONESIGNAL_REST_KEY חסר — אין פוש'); return false }
    const ids = await deviceIds(admin, PUSH_ACCOUNTS)
    if (!ids.length) { console.error('intake-form: אין מכשיר רשום לפוש'); return false }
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
    return await osDelivered(admin, r, 'intake-form')
  } catch (e) { console.error('intake-form: פוש נכשל', String(e)); return false }
}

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

/* הדלי ציבורי, והקובץ מוגש מהדומיין של Supabase עם ה-Content-Type שקבענו.
   SVG (או HTML שמתחזה לתמונה) שמועלה לשם הוא דף עם סקריפט בקישור "שלנו".
   לכן מתקבלים רק פורמטים שאינם יכולים להריץ קוד, והתוכן עצמו נבדק לפי
   החתימה בבתים הראשונים — לא לפי מה שהדפדפן הצהיר. HEIC/HEIF נשארים כי
   זה מה שאייפון שולח לפעמים; גם הם אינם מריצים קוד. */
const PROOF_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/heic': 'heic', 'image/heif': 'heif', 'application/pdf': 'pdf',
}
const MAX_PROOF_BYTES = 8 * 1024 * 1024    // הדפדפן מגביל ל-5MB; כאן תקרה קשיחה
const MAX_PDF_BYTES   = 15 * 1024 * 1024

function sniff(bin: Uint8Array): string | null {
  const s = (a: number, b: number) => String.fromCharCode(...bin.slice(a, b))
  if (bin.length < 12) return null
  if (bin[0] === 0xff && bin[1] === 0xd8 && bin[2] === 0xff) return 'image/jpeg'
  if (bin[0] === 0x89 && s(1, 4) === 'PNG') return 'image/png'
  if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') return 'image/webp'
  if (s(0, 5) === '%PDF-') return 'application/pdf'
  if (s(4, 8) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(s(8, 12))) return 'image/heic'
  return null
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })

/* מייל ממותג FJ. HTML למייל אינו HTML לדפדפן: טבלאות ולא flex,
   סגנון בשורה ולא גיליון, ורוחב קבוע — אחרת לקוחות מייל שוברים
   את הפריסה. הכותרת כהה עם כתום כמו המותג, והגוף בהיר כי מיילים
   כהים נשברים במצב לילה של ג׳ימייל. */
function esc(v: unknown) {
  return String(v ?? '').replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string))
}

function buildIntakeEmailHtml(o: {
  name: string; phone: string; email: string; planLabel: string; payRef: string
  proofUrl: string; pdfUrl: string; answers: Record<string, string>
}) {
  const row = (q: string, a: string, i: number) => `
    <tr>
      <td style="padding:10px 14px;border-bottom:1px solid #eee;color:#666;font-size:13px;width:42%;vertical-align:top;">
        ${i + 1}. ${esc(q)}</td>
      <td style="padding:10px 14px;border-bottom:1px solid #eee;color:#111;font-size:14px;font-weight:600;">
        ${esc(a) || '&mdash;'}</td>
    </tr>`

  const chip = (label: string, value: string) => value ? `
    <td style="padding:0 6px 8px 0;">
      <table cellpadding="0" cellspacing="0" style="background:#fff5ec;border:1px solid #ffd0a8;border-radius:8px;">
        <tr><td style="padding:7px 12px;font-size:12px;color:#8a4b00;">
          <span style="color:#b06a1a;">${esc(label)}</span> <b style="color:#7a3d00;">${esc(value)}</b>
        </td></tr></table></td>` : ''

  return `<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;padding:0;background:#f3f4f6;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px;">
    <tr><td align="center">
      <table width="620" cellpadding="0" cellspacing="0" style="width:620px;max-width:100%;background:#ffffff;
        border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;
        box-shadow:0 2px 12px rgba(0,0,0,0.08);">

        <tr><td style="background:#0d0d0f;padding:22px 24px;border-bottom:4px solid #FF6B00;">
          <div style="font-size:24px;font-weight:900;color:#ffffff;letter-spacing:0.5px;">
            FIT <span style="color:#FF6B00;">JOURNEY</span></div>
          <div style="font-size:13px;color:#9aa0a6;margin-top:4px;">שאלון קליטה חדש</div>
        </td></tr>

        <tr><td style="padding:20px 24px 6px;">
          <div style="font-size:20px;font-weight:900;color:#111;">${esc(o.name)}</div>
          <table cellpadding="0" cellspacing="0" style="margin-top:12px;"><tr>
            ${chip('טלפון', o.phone)}${chip('אימייל', o.email)}
          </tr><tr>
            ${chip('מסלול', o.planLabel)}${chip('אסמכתא', o.payRef)}
          </tr></table>
        </td></tr>

        <tr><td style="padding:6px 24px 0;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:#fffbe8;border:1px solid #f0d98a;border-radius:10px;">
            <tr><td style="padding:12px 14px;font-size:13px;color:#7a5c00;line-height:1.6;">
              <b>⏳ ממתין לאימות תשלום</b><br>
              ${o.proofUrl
                ? `אישור התשלום צורף — <a href="${esc(o.proofUrl)}" style="color:#b45309;">פתח את הצילום</a>`
                : '📲 לא צורף צילום — המתאמן נתבקש לשלוח בוואטסאפ. אמת מול האסמכתא.'}
              <br>לאשר בפאנל לפני תחילת העבודה.
            </td></tr></table>
        </td></tr>

        <tr><td style="padding:18px 24px 4px;font-size:13px;font-weight:900;color:#FF6B00;">התשובות</td></tr>
        <tr><td style="padding:0 24px;">
          <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #eee;border-radius:10px;">
            ${Object.entries(o.answers).map(([q, a], i) => row(q, a, i)).join('')}
          </table>
        </td></tr>

        <tr><td style="padding:18px 24px 24px;">
          ${o.pdfUrl ? `<a href="${esc(o.pdfUrl)}" style="display:inline-block;padding:11px 20px;
            background:#FF6B00;color:#fff;text-decoration:none;border-radius:9px;font-weight:900;
            font-size:14px;">📄 השאלון כ-PDF</a>` :
            `<div style="font-size:12px;color:#888;">ה-PDF לא נוצר אצל הממלא — אפשר להפיק אותו
             מהפאנל בכפתור "הצג והדפס".</div>`}
        </td></tr>

        <tr><td style="background:#fafafa;border-top:1px solid #eee;padding:14px 24px;
          font-size:11px;color:#999;">הודעה אוטומטית ממערכת Fit Journey</td></tr>
      </table>
    </td></tr></table></body></html>`
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method' }, 405)

  try {
    const body = await req.json()
    const name = String(body.full_name || '').trim()
    if (!name) return json({ error: 'שם מלא הוא שדה חובה' }, 400)

    const answers: Record<string, string> = body.answers && typeof body.answers === 'object' ? body.answers : {}
    const phone = String(body.phone || '').trim()
    const email = String(body.email || '').trim()

    const admin = createClient(SUPABASE_URL, SERVICE_KEY)

    // 1. שמירת השאלון — תמיד 'ממתין לאימות'; המאמן מאמת ידנית בפאנל
    const planLabel = String(body.plan_label || '').trim()
    const payRef    = String(body.payment_ref || '').trim()
    const amount    = (planLabel.match(/([\d,]+)\s*₪/) || [])[1]?.replace(/,/g, '')
    const { data: row, error: insErr } = await admin.from('intake_forms')
      .insert({
        full_name: name, phone: phone || null, email: email || null, answers,
        plan_label: planLabel || null, payment_ref: payRef || null,
        payment_amount: amount ? Number(amount) : null,
        payment_status: 'pending',
      })
      .select('id').single()
    if (insErr) return json({ error: insErr.message }, 400)

    // 1b. צילום אישור התשלום
    let proofUrl = ''
    if (typeof body.proof_base64 === 'string' && body.proof_base64.length > 100
        && body.proof_base64.length < MAX_PROOF_BYTES * 1.4) {
      try {
        const m = body.proof_base64.match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,(.*)$/s)
        const declared = m ? m[1].toLowerCase() : ''
        const bin = m && PROOF_TYPES[declared]
          ? Uint8Array.from(atob(m[2].replace(/\s/g, '')), (c) => c.charCodeAt(0))
          : null
        // מה שבפועל בקובץ קובע. הצהרה של image/svg+xml, או תוכן שאינו תואם — לא נשמר.
        const real = bin ? sniff(bin) : null
        const sameFamily = real && (real === declared
          || (real === 'image/jpeg' && declared === 'image/jpg')
          || (real === 'image/heic' && declared === 'image/heif'))
        if (bin && real && sameFamily && bin.length <= MAX_PROOF_BYTES) {
          const ext = PROOF_TYPES[real]
          const p = `intake/proof_${row.id}_${Date.now()}.${ext}`
          const { error: pErr } = await admin.storage.from(BUCKET).upload(p, bin, { contentType: real, upsert: true })
          if (!pErr) {
            proofUrl = admin.storage.from(BUCKET).getPublicUrl(p).data.publicUrl
            await admin.from('intake_forms').update({ payment_proof_url: proofUrl }).eq('id', row.id)
          }
        }
      } catch (_e) { /* האסמכתא היא תוספת — אין להפיל את השליחה */ }
    }

    // 2. העלאת ה-PDF (base64 מהדפדפן) ל-Storage
    let pdfUrl = ''
    let pdfError = ''
    if (typeof body.pdf_base64 === 'string' && body.pdf_base64.length > 100) {
      try {
        const b64 = body.pdf_base64.replace(/^data:application\/pdf;base64,/, '').replace(/\s/g, '')
        if (b64.length > MAX_PDF_BYTES * 1.4) throw new Error('ה-PDF גדול מדי')
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
        // רק PDF אמיתי — לא כל דבר שנשלח בשדה הזה
        if (sniff(bin) !== 'application/pdf') throw new Error('הקובץ אינו PDF')
        // Storage דוחה מפתחות שאינם ASCII — לכן שם הקובץ הוא מזהה בלבד
        // (השם המלא של הממלא מופיע בתוך ה-PDF ובמייל).
        const path = `intake/${row.id}_${Date.now()}.pdf`
        const { error: upErr } = await admin.storage.from(BUCKET)
          .upload(path, bin, { contentType: 'application/pdf', upsert: true })
        if (upErr) { pdfError = upErr.message }
        else {
          pdfUrl = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
          await admin.from('intake_forms').update({ pdf_url: pdfUrl }).eq('id', row.id)
        }
      } catch (e) { pdfError = String((e as Error)?.message || e) }
    }

    // 3. פוש לטלפון — לפני המייל, כדי שעיכוב אצל ספק המייל לא יעכב גם אותו
    const pushSent = await pushToOwner(admin,
      `📝 שאלון קליטה חדש — ${name.slice(0, 60)}`,
      [planLabel || 'מסלול לא צוין', proofUrl ? 'יש צילום תשלום' : (payRef ? `אסמכתא ${payRef.slice(0, 30)}` : 'בלי אסמכתא'), 'ממתין לאימות']
        .join(' · '))

    // 4. מייל למאמן — כל התשובות + קישור ל-PDF
    let mailSent = false, mailErr = '', mailVia = ''
    const emailHtml = buildIntakeEmailHtml({
      name, phone, email, planLabel, payRef, proofUrl, pdfUrl, answers,
    })

    /* ספק שתומך ב-HTML קודם; Web3Forms נשאר כנפילה חזרה כדי
       שהיעדר מפתח לא ישתיק את ההתראה לגמרי. */
    if (RESEND_KEY) {
      try {
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${RESEND_KEY}` },
          body: JSON.stringify({
            from: MAIL_FROM,
            to: [NOTIFY_EMAIL],
            subject: `📋 שאלון קליטה (ממתין לאימות) — ${name}`,
            html: emailHtml,
          }),
        })
        if (r.ok) { mailSent = true; mailVia = 'resend' }
        else { mailErr = `resend ${r.status}: ${(await r.text()).slice(0, 200)}` }
      } catch (e) { mailErr = 'resend: ' + String((e as Error)?.message || e) }
    }

    if (!mailSent && WEB3FORMS_KEY) {
      const lines = [
        `שאלון קליטה חדש — ${name}`,
        '⏳ ממתין לאימות תשלום — לאשר בפאנל לפני תחילת העבודה',
        '',
        planLabel ? `מסלול: ${planLabel}` : '',
        payRef ? `אסמכתא: ${payRef}` : '',
        proofUrl ? `🧾 אישור התשלום: ${proofUrl}` : '📲 לא צורף צילום — המתאמן נתבקש לשלוח בוואטסאפ. אמת מול האסמכתא.',
        '',
        phone ? `טלפון: ${phone}` : '',
        email ? `אימייל: ${email}` : '',
        '',
        ...Object.entries(answers).map(([q, a]) => `• ${q}\n  ${a || '—'}`),
        '',
        pdfUrl ? `📄 השאלון כ-PDF: ${pdfUrl}` : '(PDF לא נוצר)',
      ].filter(Boolean)
      try {
        await fetch('https://api.web3forms.com/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            access_key: WEB3FORMS_KEY,
            subject: `📋 שאלון קליטה (ממתין לאימות תשלום) — ${name}`,
            from_name: 'Fit Journey — שאלון קליטה',
            email: NOTIFY_EMAIL,
            message: lines.join('\n'),
          }),
        })
        mailSent = true; mailVia = 'web3forms'
      } catch (e) {
        /* המייל הוא התראה בלבד — הנתונים כבר נשמרו. אבל שקט מוחלט
           כאן הוא מה שגרם ל"מילאתי ולא הגיע": צריך לדעת שהוא נכשל. */
        mailErr = String((e as Error)?.message || e)
      }
    }

    return json({
      ok: true, id: row.id, pdf_url: pdfUrl, pdf_error: pdfError || undefined,
      /* mail_sent=false פירושו שהשאלון נשמר אך ההתראה לא יצאה —
         בדרך כלל כי מפתח שירות המייל אינו מוגדר. */
      mail_sent: mailSent,
      mail_via: mailVia || undefined,
      push_sent: pushSent,
      /* הסיבה שה-PDF נכשל אצל הממלא — נשלחת מהדפדפן כדי שלא
         נגלה חודש אחרי שאין קבצים ולא נדע למה. */
      pdf_client_error: String(body.pdf_client_error || '') || undefined,
      mail_error: mailErr || (WEB3FORMS_KEY ? undefined : 'מפתח שירות המייל אינו מוגדר'),
    })
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500)
  }
})
