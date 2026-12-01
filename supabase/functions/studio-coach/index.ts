/**
 * studio-coach — a studio owner creates/manages his own coaches (name + password).
 * The owner cannot exceed his package coach_capacity. Identity + ownership are
 * verified from the JWT server-side; the service key does the user creation.
 * Actions: create | set_password | remove
 *
 * create יוצר חשבון חדש בלבד (12/2026): מייל שכבר קיים בהתחברות, במאמנים או
 * במתאמנים נדחה ב-409, חוץ ממאמן שכבר מקושר לסטודיו של הקורא — אותו רק
 * מחברים מחדש. חשבון קיים לעולם לא מקבל מכאן סיסמה חדשה או תפקיד אחר.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_KEY  = Deno.env.get('ADMIN_DB_KEY')!
const ANON_KEY     = 'sb_publishable_k3M7SfBeiBGs3rTKewBzWQ_7RHRskB9'
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'content-type': 'application/json' } })

/* חיפוש משתמש התחברות לפי מייל, בכל הדפים. הגרסה הקודמת קראה רק את
   1,000 הראשונים — ומעבר לזה "לא נמצא" היה נקרא כ"פנוי". שגיאה נזרקת
   ולא נבלעת: כישלון בבירור לעולם לא ייחשב כאישור שהמייל פנוי. */
async function findUser(email: string) {
  const target = email.toLowerCase()
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    const users = data?.users || []
    const hit = users.find((u: { email?: string }) => (u.email || '').toLowerCase() === target)
    if (hit) return hit
    if (users.length < 1000) return null
  }
  throw new Error('user lookup exceeded page limit')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return json({ error: 'no auth' }, 401)
    const { data: { user }, error } = await createClient(SUPABASE_URL, ANON_KEY).auth.getUser(token)
    if (error || !user?.email) return json({ error: 'unauthorized' }, 401)
    const owner = user.email

    // caller must be a studio owner (or admin)
    const { data: me } = await admin.from('coaches').select('role').eq('email', owner).maybeSingle()
    const isAdmin = owner === 'halel1201@gmail.com'
    if (!isAdmin && me?.role !== 'studio_owner') return json({ error: 'forbidden — studio owners only' }, 403)

    const body = await req.json().catch(() => ({}))
    const action = body.action
    const email = String(body.email || '').trim().toLowerCase()

    // ownership guard for set_password/remove: the coach must belong to THIS owner's studio
    async function ownsCoach(): Promise<boolean> {
      const { data } = await admin.from('studio_coaches').select('id').eq('studio_owner_email', owner).eq('coach_email', email).maybeSingle()
      return !!data
    }

    if (action === 'create') {
      const name = String(body.name || '').trim()
      const password = String(body.password || '')
      if (!email || !email.includes('@')) return json({ error: 'מייל לא תקין' }, 400)
      if (password.length < 6) return json({ error: 'סיסמה חייבת 6 תווים לפחות' }, 400)
      if (email === owner) return json({ error: 'אתה כבר בעל הסטודיו' }, 400)

      /* מאמן שכבר מחובר לסטודיו שלי — רק מחברים מחדש. לא נוגעים בסיסמה
         ולא בשורת המאמן: לאיפוס סיסמה יש פעולה נפרדת (set_password). */
      const { data: link } = await admin.from('studio_coaches').select('id,status')
        .eq('studio_owner_email', owner).eq('coach_email', email).maybeSingle()
      if (link) {
        if (link.status !== 'active') {
          const { error: reErr } = await admin.from('studio_coaches').update({ status: 'active' }).eq('id', link.id)
          if (reErr) return json({ error: reErr.message }, 400)
        }
        return json({ ok: true, relinked: true })
      }

      /* "צור מאמן" יוצר חשבון חדש בלבד. הגרסה הקודמת, כשהמייל כבר היה
         קיים, החליפה לו את הסיסמה והורידה את שורת המאמן שלו ל-'regular' —
         כלומר כל בעל סטודיו (ובזמנו כל מי שנתן לעצמו את התפקיד) יכול היה
         להשתלט על כל חשבון, כולל של הבעלים. מייל שכבר רשום במערכת —
         כהתחברות, כמאמן או כמתאמן — נדחה, ולא נוגעים בו. */
      const [authUser, { data: coachRow, error: coErr }, { data: clientRow, error: clErr }] = await Promise.all([
        findUser(email),
        admin.from('coaches').select('email').eq('email', email).maybeSingle(),
        admin.from('clients').select('email').eq('email', email).maybeSingle(),
      ])
      if (coErr || clErr) return json({ error: (coErr || clErr)!.message }, 500)
      if (authUser || coachRow || clientRow) {
        return json({ error: 'המייל הזה כבר רשום במערכת, ולכן אי אפשר ליצור איתו מאמן חדש. מאמן קיים מצטרף לסטודיו רק דרך בעל הפלטפורמה.' }, 409)
      }

      // capacity check (server-authoritative)
      const [{ data: studio }, { count }] = await Promise.all([
        admin.from('studios').select('coach_capacity').eq('owner_email', owner).maybeSingle(),
        admin.from('studio_coaches').select('id', { count: 'exact', head: true }).eq('studio_owner_email', owner),
      ])
      const cap = studio?.coach_capacity ?? 1
      if (!isAdmin && (count ?? 0) >= cap) return json({ error: `הגעת לתקרת המאמנים (${cap}) — הוסף חבילת מאמן` }, 403)

      // חשבון חדש בלבד
      const { error: cErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
      if (cErr) {
        const taken = /already|registered|exists/i.test(cErr.message || '')
        return json({ error: taken ? 'המייל הזה כבר רשום במערכת.' : cErr.message }, taken ? 409 : 400)
      }
      /* insert ולא upsert: אם בינתיים נוצרה שורת מאמן בשם הזה, עדיף להיכשל
         מאשר לדרוס תפקיד של מישהו אחר. */
      const { error: insErr } = await admin.from('coaches').insert({ email, name: name || email.split('@')[0], role: 'regular' })
      if (insErr) return json({ error: /duplicate/i.test(insErr.message) ? 'המייל הזה כבר רשום במערכת.' : insErr.message }, 409)
      const { error: linkErr } = await admin.from('studio_coaches').insert({ studio_owner_email: owner, coach_email: email, status: 'active' })
      if (linkErr) return json({ error: linkErr.message }, 400)
      return json({ ok: true })
    }

    if (action === 'set_password') {
      const password = String(body.password || '')
      if (password.length < 6) return json({ error: 'סיסמה חייבת 6 תווים לפחות' }, 400)
      /* קישור לסטודיו לבדו אינו בעלות על החשבון: קישורים שנוצרו לפני
         התיקון (create הישן "אימץ" כל חשבון קיים) עלולים להצביע על חשבון
         של מישהו אחר. לכן, מלבד הקישור: מאמן רגיל בלבד (לא בכיר, בעל
         סטודיו או הבעלים), וחשבון ההתחברות נפתח בשביל הסטודיו הזה —
         יחד עם הקישור, לא חודשים לפניו. */
      let linkCreated: string | undefined
      if (!isAdmin) {
        const [{ data: link }, { data: tc }] = await Promise.all([
          admin.from('studio_coaches').select('created_at').eq('studio_owner_email', owner).eq('coach_email', email).maybeSingle(),
          admin.from('coaches').select('role').eq('email', email).maybeSingle(),
        ])
        if (!link || email === 'halel1201@gmail.com' || tc?.role !== 'regular') return json({ error: 'forbidden' }, 403)
        linkCreated = link.created_at
      }
      const target = await findUser(email)
      if (!target) return json({ error: 'המאמן לא נמצא' }, 404)
      if (!isAdmin) {
        const a = Date.parse(target.created_at || ''), l = Date.parse(linkCreated || '')
        if (!(Number.isFinite(a) && Number.isFinite(l) && a >= l - 10 * 60 * 1000)) {
          return json({ error: 'החשבון הזה קיים מלפני שצורף לסטודיו — איפוס סיסמה דרך בעל הפלטפורמה' }, 403)
        }
      }
      const { error: uErr } = await admin.auth.admin.updateUserById(target.id, { password })
      if (uErr) return json({ error: uErr.message }, 400)
      return json({ ok: true })
    }

    if (action === 'remove') {
      if (!isAdmin && !(await ownsCoach())) return json({ error: 'forbidden' }, 403)
      await admin.from('studio_coaches').delete().eq('studio_owner_email', owner).eq('coach_email', email)
      return json({ ok: true })   // keeps the auth user + coaches row (coach may exist elsewhere)
    }

    return json({ error: 'unknown action' }, 400)
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500)
  }
})
