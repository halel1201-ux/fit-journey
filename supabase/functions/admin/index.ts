/**
 * Admin auth operations — Fit Journey
 * Handles the privileged auth.admin operations that cannot be done with a user JWT.
 * Keeps the service key server-side. Authorizes each action by caller role.
 * Actions: set_password, rename_email, delete_account.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const ANON_KEY     = 'sb_publishable_k3M7SfBeiBGs3rTKewBzWQ_7RHRskB9' // publishable (public) key — independent of legacy keys
const ADMIN_KEY    = Deno.env.get('ADMIN_DB_KEY')!
const ADMIN_EMAIL  = 'halel1201@gmail.com'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, 'content-type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    if (!token) return json({ error: 'no auth' }, 401)

    const authClient = createClient(SUPABASE_URL, ANON_KEY)
    const { data: { user }, error: uErr } = await authClient.auth.getUser(token)
    if (uErr || !user) return json({ error: 'unauthorized' }, 401)

    const admin = createClient(SUPABASE_URL, ADMIN_KEY, { auth: { persistSession: false } })

    // Caller role
    const isAdmin = user.email === ADMIN_EMAIL
    let role = 'regular'
    if (!isAdmin) {
      const { data: coach } = await admin.from('coaches').select('role').eq('email', user.email).maybeSingle()
      role = coach?.role || 'regular'
    }
    // studio owners manage their own trainees too (they were rejected here while
    // the panel let them try — "set password" failed only for them)
    const canManage = isAdmin || role === 'senior' || role === 'studio_owner'

    /* A non-admin may only act on a trainee that belongs to them. Without this,
       any senior coach could set the password of ANY account (admin included).

       12/2026: "שייך אליי" נקבע לפי clients.coach_email — ושורת לקוח כל מאמן
       יכול לפתוח לבד, לכל מייל שעוד אין לו שורה. כלומר בכיר יכול היה
       "לרשום כמתאמן" את המייל של מאמן אחר (או של הבעלים), ומיד לקבוע לו
       סיסמה. לכן: חשבון שיש לו שורת מאמן אינו "מתאמן שלי" לעולם, והבעלים
       אינו שייך לאף אחד. */
    async function ownsTrainee(email: string) {
      if (isAdmin) return true
      const target = String(email || '').trim().toLowerCase()
      if (!target || target === ADMIN_EMAIL) return false
      const [{ data: cl }, { data: co }] = await Promise.all([
        admin.from('clients').select('coach_email,studio_owner_email').eq('email', target).maybeSingle(),
        admin.from('coaches').select('role').eq('email', target).maybeSingle(),
      ])
      if (cl && !co && (cl.coach_email === user.email || cl.studio_owner_email === user.email)) return true
      /* בכיר רשאי גם לקבוע סיסמה לסגן שהוא עצמו מינה. השיוך נבדק מול
         coach_deputies, ולכן אי אפשר לקבוע סיסמה למאמן אקראי — רק
         למי שמופיע כסגן פעיל תחת המבקש.
         אבל מינוי סגן הוא שורה שהבכיר כותב בעצמו, לכל מייל. לכן הענף
         הזה רק לסגן "טהור": מאמן רגיל, בלי מתאמנים משלו, שאינו מתאמן
         של מאמן אחר — וחשבון ההתחברות שלו נפתח *בשביל* המינוי (אחריו,
         או שעוד לא קיים). חשבון שקיים מלפני המינוי שייך למישהו אחר:
         בכיר, בעל סטודיו, מאמן עם תיק משלו או חשבון ותיק — רק הבעלים. */
      if (!co || co.role !== 'regular') return false
      if (cl && cl.coach_email !== user.email) return false
      const [{ data: dep }, { count: ownClients }] = await Promise.all([
        admin.from('coach_deputies').select('created_at')
          .eq('senior_email', user.email).eq('deputy_email', target).eq('active', true).maybeSingle(),
        admin.from('clients').select('email', { count: 'exact', head: true }).eq('coach_email', target),
      ])
      if (!dep || (ownClients ?? 0) > 0) return false
      const acct = await findUser(target)
      return !acct || openedAfter(acct.created_at, dep.created_at)
    }

    /* החשבון נפתח אחרי השיוך (המינוי / הצירוף לסטודיו), עם מרווח קטן:
       בזרימה הרגילה החשבון נוצר שניות לפני או אחרי שורת השיוך. חשבון
       שקדם לשיוך בהרבה — לא נפתח בשבילו. */
    function openedAfter(accountCreated: string | undefined, linkCreated: string | undefined) {
      const a = Date.parse(accountCreated || ''), l = Date.parse(linkCreated || '')
      return Number.isFinite(a) && Number.isFinite(l) && a >= l - 10 * 60 * 1000
    }

    const body = await req.json()
    const action = body.action

    /* Helper: find an auth user by email — בכל הדפים, לא רק ב-1,000 הראשונים.
       שגיאה נזרקת: כישלון בבירור לא ייחשב כ"המייל פנוי". */
    async function findUser(email: string) {
      const target = String(email || '').trim().toLowerCase()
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

    if (action === 'set_password') {
      if (!canManage) return json({ error: 'forbidden' }, 403)
      const { email, password } = body
      if (!email || !password || String(password).length < 6) return json({ error: 'bad input' }, 400)
      if (!(await ownsTrainee(email))) return json({ error: 'המתאמן אינו שייך אליך' }, 403)
      const target = await findUser(email)
      if (target) {
        const { error } = await admin.auth.admin.updateUserById(target.id, { password })
        if (error) return json({ error: error.message }, 400)
      } else {
        const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
        if (error) return json({ error: error.message }, 400)
      }
      return json({ ok: true })
    }

    if (action === 'rename_email') {
      const old_email = String(body.old_email || '').trim().toLowerCase()
      const new_email = String(body.new_email || '').trim().toLowerCase()
      if (!old_email || !new_email) return json({ error: 'bad input' }, 400)
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(new_email)) return json({ error: 'מייל לא תקין' }, 400)
      /* אין יותר ענף "משנה את המייל של עצמו": הוא החליף את מייל הכניסה של
         הקורא לכל כתובת שבחר, בלי אימות (email_confirm: true) — כך אפשר
         היה "לתפוס" כתובת של מתאמן שעוד לא נרשם ולקבל את הנתונים שלו.
         (coach.html ← פרטים אישיים עוד קורא לזה — והשינוי שם ממילא לא
         העביר את שורת המאמן, כך שהמאמן היה ננעל מחוץ לפאנל.)
         מאמן שרוצה לשנות את מייל הכניסה שלו — דרך הבעלים. */
      const self = old_email === (user.email || '').toLowerCase()
      if (self && !isAdmin) return json({ error: 'שינוי מייל הכניסה שלך נעשה דרך בעל הפלטפורמה' }, 403)
      if (!canManage) return json({ error: 'forbidden' }, 403)
      /* set_password כבר נבדק מול ownsTrainee, אבל כאן הבדיקה חסרה —
         ולכן כל מאמן בכיר יכול היה לשנות את המייל של חשבון כלשהו,
         כולל האדמין, ובכך להשתלט עליו. אותו כלל חייב לחול על שתי
         הפעולות: שינוי מייל הוא השתלטות בדיוק כמו קביעת סיסמה. */
      if (!(await ownsTrainee(old_email))) {
        return json({ error: 'המתאמן אינו שייך אליך' }, 403)
      }
      /* הכתובת החדשה חייבת להיות פנויה: חשבון התחברות קיים, מאמן או
         מתאמן של מישהו אחר — נדחים. החריג היחיד הוא שורת לקוח שהיא
         *שלי* בלי חשבון התחברות: זה בדיוק ההחזרה של coach.html/admin.html
         כשהעברת הנתונים נכשלה ומחזירים את ההתחברות למייל המקורי. */
      const [taken, { data: coTaken }, { data: clTaken }] = await Promise.all([
        findUser(new_email),
        admin.from('coaches').select('email').eq('email', new_email).maybeSingle(),
        admin.from('clients').select('email').eq('email', new_email).maybeSingle(),
      ])
      if (taken || coTaken || (clTaken && !(await ownsTrainee(new_email)))) {
        return json({ error: 'הכתובת החדשה כבר רשומה במערכת' }, 409)
      }
      const target = await findUser(old_email)
      if (target) {
        const { error } = await admin.auth.admin.updateUserById(target.id, { email: new_email, email_confirm: true })
        if (error) return json({ error: error.message }, 400)
      }
      return json({ ok: true })
    }

    /* 🗑 Account deletion — App Store guideline 5.1.1(v) requires an in-app way
       to delete the account. A trainee may delete ONLY their own account; an
       admin or senior coach may delete a trainee's. Wipes every row keyed to
       the address (delete_client_data walks the schema), then the auth user. */
    if (action === 'delete_account') {
      const email = String(body.email || '').trim().toLowerCase()
      if (!email) return json({ error: 'bad input' }, 400)

      const self = email === (user.email || '').toLowerCase()
      /* היה כאן רק "בכיר או בעל סטודיו" — בלי לבדוק שהחשבון שייך אליו.
         כלומר כל בכיר יכול היה למחוק כל מתאמן במערכת, עם כל הנתונים.
         עכשיו אותו כלל כמו בקביעת סיסמה. */
      if (!self && !(canManage && await ownsTrainee(email))) return json({ error: 'forbidden' }, 403)

      // Coaches own client data and billing history — deleting one this way would
      // orphan their trainees, so that stays a manual, deliberate operation.
      const { data: isCoach } = await admin.from('coaches').select('email').eq('email', email).maybeSingle()
      if (isCoach) return json({ error: 'coach accounts must be removed by an admin' }, 400)

      const { data: wiped, error: wipeErr } = await admin.rpc('delete_client_data', { p_email: email })
      if (wipeErr) return json({ error: wipeErr.message }, 400)

      const target = await findUser(email)
      if (target) {
        const { error } = await admin.auth.admin.deleteUser(target.id)
        if (error) return json({ error: error.message }, 400)
      }
      return json({ ok: true, deleted: wiped })
    }

    return json({ error: 'unknown action' }, 400)
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
