# תיקוני אבטחה 12/2026 — סדר הפעלה

הענף `fix/security`. שום דבר כאן לא רץ מעצמו. כל שלב נעשה ידנית, בסדר הזה,
ואחרי כל שלב בודקים לפני שממשיכים. כל השאילתות בבדיקות הן **קריאה בלבד**.

| # | שלב | שובר משהו אם נעצרים אחריו? |
|---|------|-----------------------------|
| 0 | בדיקות מקדימות + מפתח OneSignal חדש כ-Secret | לא |
| 1 | מיגרציה `2026-12-02a_security_additive.sql` | לא — הדפדפן הנוכחי ממשיך לעבוד |
| 2 | פריסת פונקציות | לא |
| 3 | העלאת הדפדפן (coach / dashboard / admin) + ביטול המפתח הישן ב-OneSignal | לא |
| 4 | המתנה 24–48 שעות + בדיקה | — |
| 5 | מיגרציה `2026-12-02b_security_restrict.sql` | רק דפים ישנים שלא רועננו |

---

## שלב 0 — לפני הכל

### 0.1 שאילתות מקדימות (לשמור את הפלט — הוא גם בסיס להחזרה לאחור)

**א. עמודות coaches וברירות המחדל שלהן** — הטריגר החדש חוסם בהוספה עמודות
בתשלום שאינן ריקות. אם לאחת מהן יש ברירת מחדל לא ריקה, ההרשמה (coach-signup)
תיכשל — צריך לעדכן את רשימת ה-INSERT בטריגר לפני ההפעלה.
```sql
select column_name, data_type, column_default, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'coaches'
order by ordinal_position;
```
מצופה: `premium_until, license_start, license_end, autopilot_until, presenter_free_until,
recommended_rank, recommended_note` בלי ברירת מחדל; `autopilot_active, is_presenter,
referral_rewarded` ברירת מחדל `false`; `presenter_first_pct / presenter_recurring_pct` = 0.
ואם יש עמודה שהפאנל של המאמן עורך ואינה ברשימת ההיתר שבראש 02a — להוסיף אותה (בשני הקבצים).

**ב. טריגרים קיימים** (שלא יתנגשו):
```sql
select tgrelid::regclass as tbl, tgname, pg_get_triggerdef(oid)
from pg_trigger
where not tgisinternal
  and tgrelid in ('public.coaches'::regclass, 'public.studios'::regclass, 'public.clients'::regclass);
```

**ג. המדיניות שמוחלפת — לשמור את הפלט להחזרה:**
```sql
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('coaches','coach_tokens','push_tokens','food_items','recipes','coach_sales',
                    'clients','coach_deputies','client_deputies','studios','studio_coaches')
order by tablename, policyname;
```
לבדוק בפלט: ל-`coach_tokens` יש RLS ושתי מדיניות הכתיבה `coach tokens insert own / update own`;
ל-`food_items / recipes` יש מדיניות SELECT ל-`anon` אם index.html קורא מתכונים כאורח
(02b מוסיף SELECT מפורש רק ל-authenticated).

**ד. RLS, בעלות ומפתחות:**
```sql
select c.relname, c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner) as owner
from pg_class c
where c.relnamespace = 'public'::regnamespace
  and c.relname in ('clients','client_deputies','coach_deputies','coach_tokens','coaches',
                    'studios','studio_coaches','push_tokens','autopilot_queue','token_usage');

select conname, pg_get_constraintdef(oid)
from pg_constraint where conrelid = 'public.coach_tokens'::regclass;   -- חייב להיות UNIQUE/PK על coach_email
```
מצופה: `relrowsecurity = true` בכולן, `relforcerowsecurity = false` (אחרת is_deputy_client
שקורא את clients מתוך מדיניות של clients יכול להיכנס לרקורסיה).

**ה. השמות החדשים פנויים:**
```sql
select proname, pg_get_function_identity_arguments(oid)
from pg_proc where pronamespace = 'public'::regnamespace
  and proname in ('refund_tokens','grant_coach_tokens','set_coach_tokens','buy_autopilot_hours',
                  'caller_is_lead_coach','guard_coach_privileged','guard_studio_capacity');   -- מצופה: 0 שורות
select to_regclass('public.coach_token_spends') as must_be_null;
select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'autopilot_queue' order by ordinal_position;
```

**ו. המתזמן של autopilot — באיזה מפתח הוא שולח** (בלי להדפיס מפתח: רק טביעת אצבע).
הפונקציה החדשה מקבלת רק `Bearer <ADMIN_DB_KEY>`, כמו checkin-reminder / renewal-nudge /
churn-check / studio-punch. אם טביעת האצבע של autopilot שונה משלהן — לעדכן את הג'וב
**לפני** פריסת autopilot, אחרת המאמן האוטומטי ייעצר.
```sql
select jobname, schedule,
       substring(command from 'functions/v1/([a-z0-9-]+)')                   as fn,
       md5(coalesce(substring(command from 'Bearer ([A-Za-z0-9._-]+)'), '')) as bearer_fp,
       substring(command from 'name *= *''([^'']+)''')                       as vault_secret_name
from cron.job
order by jobname;
```

### 0.2 ביקורת — האם החורים כבר נוצלו

```sql
-- תפקידים ושדות בתשלום — להשוות לרשימה שהבעלים מכיר
select email, role, license_end, premium_until, is_presenter, created_at
from coaches
where role in ('senior','studio_owner','admin') or premium_until is not null or is_presenter
order by created_at desc;

-- מינויי סגן חשודים (בכיר שאינו מאמן מוביל / מינוי עצמי / הבעלים כסגן)
select d.senior_email, d.deputy_email, d.active, d.created_at, co.role as senior_role
from coach_deputies d left join coaches co on co.email = d.senior_email
where co.role is null or co.role not in ('senior','studio_owner','admin')
   or lower(d.senior_email) = lower(d.deputy_email) or lower(d.deputy_email) = 'halel1201@gmail.com';

-- הצמדות שבהן ה"בכיר" אינו המאמן של המתאמן (אחרי 02a הן כבר לא נותנות גישה)
select cd.client_email, cd.deputy_email, cd.senior_email, c.coach_email as real_coach, cd.created_at
from client_deputies cd left join clients c on c.email = cd.client_email
where c.coach_email is distinct from cd.senior_email;

-- קישורי סטודיו: חשבון שאינו מאמן רגיל, הבעלים, או חשבון ותיק מהקישור
-- (create הישן "אימץ" חשבון קיים והחליף לו סיסמה)
select sc.studio_owner_email, sc.coach_email, sc.status, sc.created_at as linked_at,
       co.role, u.created_at as account_created
from studio_coaches sc
left join coaches co on co.email = sc.coach_email
left join auth.users u on lower(u.email) = lower(sc.coach_email)
where co.role is distinct from 'regular' or lower(sc.coach_email) = 'halel1201@gmail.com'
   or u.created_at < sc.created_at - interval '10 minutes';

-- תקרות סטודיו מעל מה שאושר בחבילות
select s.owner_email, s.client_capacity, s.coach_capacity,
       50 + 50 * coalesce(sum(d.qty) filter (where d.kind = 'clients_50' and d.status = 'active'), 0) as expected_clients,
       1 + coalesce(sum(d.qty) filter (where d.kind = 'coach' and d.status = 'active'), 0)            as expected_coaches
from studios s left join studio_dlc d on d.owner_email = s.owner_email
group by s.owner_email, s.client_capacity, s.coach_capacity
having s.client_capacity > 50 + 50 * coalesce(sum(d.qty) filter (where d.kind = 'clients_50' and d.status = 'active'), 0)
    or s.coach_capacity  > 1 + coalesce(sum(d.qty) filter (where d.kind = 'coach' and d.status = 'active'), 0);

-- יתרות טוקנים בלי כיסוי ביומן (הערכה: החזרים ישנים לא נרשמו, ולכן הפרש קטן תקין)
select t.coach_email, t.balance, coalesce(sum(-u.amount), 0) as net_in_log,
       t.balance - coalesce(sum(-u.amount), 0) as unexplained
from coach_tokens t left join token_usage u on u.coach_email = t.coach_email
group by t.coach_email, t.balance
having t.balance - coalesce(sum(-u.amount), 0) > 500
order by unexplained desc;

-- מאמן אוטומטי בתוקף בלי רכישה בחודש האחרון
select c.email, c.autopilot_active, c.autopilot_until
from coaches c
where c.autopilot_until > now()
  and not exists (select 1 from token_usage u
                   where u.coach_email = c.email and u.kind = 'subscription'
                     and u.created_at > now() - interval '31 days');
```
מה שנמצא — החלטה של הבעלים (להחזיר תפקיד, למחוק שורה, לאפס סיסמה). שום דבר
לא נמחק אוטומטית.

### 0.3 מפתח OneSignal חדש (פעולה ידנית של הבעלים)
המפתח הישן ישב בקוד של coach.html ו-dashboard.html בריפו ציבורי — הוא נשאר בהיסטוריה
של git לתמיד, ולכן הסרה מהקוד לא מספיקה: חייבים להחליף אותו.
1. ב-OneSignal: Settings → Keys & IDs → ליצור מפתח REST חדש (לא למחוק עדיין את הישן —
   הדפדפן הנוכחי עוד משתמש בו).
2. ב-Supabase: Edge Functions → Secrets → `ONESIGNAL_REST_KEY` = המפתח החדש.
   רק שם. לא בקוד, לא בקובץ בריפו, לא בצ'אט.
3. הפונקציות שכבר קוראות את ה-Secret (autopilot, checkin-reminder, renewal-nudge, coach-alert)
   יעברו למפתח החדש בפריסה של שלב 2.

---

## שלב 1 — מיגרציה 02a (תוספות)

להריץ את `supabase/migrations/2026-12-02a_security_additive.sql`.

מה נכנס: טריגר על coaches (תפקיד ושדות בתשלום — רק הבעלים/השרת; המאמן האוטומטי
עדיין פתוח זמנית), טריגר על studios (תקרות), כתיבה ל-studio_coaches רק דרך הפונקציה,
`is_deputy_client` שדורש שהבכיר יהיה המאמן של המתאמן, בדיקות הוספה על coach_deputies /
client_deputies, טבלת `coach_token_spends` ופעולות `spend_tokens` (מורחבת) / `refund_tokens` /
`grant_coach_tokens` / `set_coach_tokens` / `buy_autopilot_hours` / `caller_is_lead_coach`,
מדיניות קריאה/בעלים על coach_tokens, ועמודות `attempts / last_error` ב-autopilot_queue.

**בדיקה:**
```sql
-- השורה האחרונה של המיגרציה עצמה מחזירה 2 / 4 / 4 / 5

select p.proname, p.prosecdef, p.proconfig, has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('refund_tokens','grant_coach_tokens','set_coach_tokens','buy_autopilot_hours',
                    'caller_is_lead_coach','spend_tokens','is_deputy_client');
-- מצופה: prosecdef = true, proconfig כולל search_path=public, anon_exec = false בכולן

-- סגנים שמאבדים גישה (רק הצמדות שה"בכיר" בהן אינו המאמן — מצופה 0 אצל סגנים אמיתיים)
select cd.deputy_email, count(*)
from client_deputies cd join clients c on c.email = cd.client_email
where c.coach_email is distinct from cd.senior_email
group by 1;
```
בדיקה ידנית בפאנל (מאמן בכיר לבדיקה): שמירת פרטים אישיים, מיתוג, מסלולים, פרטי עסק ומחירון,
חבר מביא חבר — עוברים. מינוי סגן והצמדת מתאמן לסגן — עוברים. סגן אמיתי רואה את המתאמנים שלו.
בקונסולה: `sb.from('coaches').update({ role: 'admin' }).eq('email', coachEmail)` → נכשל עם
"אין הרשאה לשנות את השדה role".

**החזרה לאחור** (אם 02b כבר הופעל — קודם להחזיר אותו):
```sql
DROP TRIGGER IF EXISTS trg_guard_coach_privileged ON coaches;
DROP TRIGGER IF EXISTS trg_guard_studio_capacity ON studios;

CREATE OR REPLACE FUNCTION is_deputy_client(p_client text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM client_deputies cd
    JOIN coach_deputies d ON d.deputy_email = cd.deputy_email AND d.senior_email = cd.senior_email AND d.active
    WHERE cd.client_email = p_client AND cd.deputy_email = (auth.jwt()->>'email'));
$$;

DROP POLICY IF EXISTS dep_senior_sel ON coach_deputies;  DROP POLICY IF EXISTS dep_senior_ins ON coach_deputies;
DROP POLICY IF EXISTS dep_senior_upd ON coach_deputies;  DROP POLICY IF EXISTS dep_senior_del ON coach_deputies;
CREATE POLICY dep_senior_all ON coach_deputies FOR ALL TO authenticated
  USING      (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com')
  WITH CHECK (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');

DROP POLICY IF EXISTS cldep_senior_sel ON client_deputies;  DROP POLICY IF EXISTS cldep_senior_ins ON client_deputies;
DROP POLICY IF EXISTS cldep_senior_upd ON client_deputies;  DROP POLICY IF EXISTS cldep_senior_del ON client_deputies;
CREATE POLICY cldep_senior_all ON client_deputies FOR ALL TO authenticated
  USING      (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com')
  WITH CHECK (senior_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');

DROP POLICY IF EXISTS scoach_admin_all ON studio_coaches;
CREATE POLICY scoach_all ON studio_coaches FOR ALL TO authenticated
  USING      (studio_owner_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com')
  WITH CHECK (studio_owner_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');
```
הפונקציות החדשות, `spend_tokens` המורחבת, `coach_token_spends`, `ct_own_sel / ct_admin_all`
והעמודות ב-autopilot_queue תואמות לאחור — משאירים. אם הדפדפן החדש כבר באוויר, **חובה**
להשאיר אותן (הוא קורא להן).

---

## שלב 2 — פריסת פונקציות

כולן עם `verify_jwt` כבוי, כמו היום (הן בודקות את ה-JWT בעצמן).

| פונקציה | מה השתנה |
|----------|-----------|
| `push-send` **(חדשה)** | push בשם המשתמש: מתאמן→המאמן שלו, מאמן→מתאמן שלו, סגן→מתאמן שהוצמד לו (אותו כלל כמו is_deputy_client), בעלים→כולם. מזהה המכשיר נקרא בשרת, המפתח מ-`ONESIGNAL_REST_KEY` |
| `studio-coach` | `create` יוצר חשבון חדש בלבד (קיים → 409, חוץ מקישור קיים לאותו בעלים → חיבור מחדש בלי לגעת בחשבון). `set_password` רק למאמן רגיל שהחשבון שלו נפתח עם הקישור |
| `admin` | `delete_account`: רק עצמי או מתאמן שלי. `rename_email`: בלי ענף "עצמי", הכתובת החדשה חייבת להיות פנויה. `ownsTrainee`: חשבון מאמן ו-הבעלים אינם "מתאמן של" אף אחד; סגן — רק "טהור" שהחשבון שלו נפתח עם המינוי |
| `autopilot` | רק `Bearer <ADMIN_DB_KEY>` (בדיקה 0.1-ו קודם!), עד 5 ניסיונות עם השהיה |
| `intake-form` | אסמכתא: jpg/png/webp/heic/pdf בלבד, לפי החתימה בקובץ (SVG נדחה); PDF נבדק שהוא PDF; תקרות גודל |
| `leaderboard` | בלי מיילים של חברי הקבוצה — `is_me` בכל שורה |
| `checkin-reminder` | סגן — רק לפי הכלל המתוקן (בכיר = המאמן של המתאמן, סגן פעיל) |
| `coach-alert` | רק מאמן; עד 10 התראות לבעלים בשעה לכל מאמן |

**בדיקה** (ידנית, בלי לשנות נתונים אמיתיים):
- autopilot: ביומן הפונקציה — אין 401 מהמתזמן בדקות שאחרי הפריסה, ופריטים נסגרים.
  קריאה עם המפתח הציבורי → 401.
- leaderboard: מתאמן פותח "ליגה" — בתשובה (Network) אין `email` בשורות, ויש `is_me`.
- studio-coach: בעל סטודיו לבדיקה מנסה "צור מאמן" עם מייל של מתאמן קיים → 409 בעברית.
- admin: מאמן בכיר מנסה `rename_email` על המייל של עצמו → 403 "דרך בעל הפלטפורמה".
- push-send (אחרי שלב 3): ראו שם.

**החזרה לאחור:** לפרוס מחדש את הגרסה הקודמת של אותה פונקציה מ-main
(`git show main:supabase/functions/<name>/index.ts`). `push-send` אפשר להשאיר (לא בשימוש
בלי הדפדפן החדש). autopilot הישן מתעלם מהעמודות החדשות.

---

## שלב 3 — הדפדפן

לאחד ל-main את הענף `fix/security-v2` (כולל `CACHE` ב-`sw.js` = hf-v68), אחרי תגית שמירה
על main הנוכחי (למשל `live-2026-12-13`).

**ואז עדכון פנימי לאפליקציות (OTA) — חובה, ותנאי ל-02b:** ב-fitjourney-app
`npm run ota` (כותב את `app-ota/` לאתר עם hf-v68) → קומיט ודחיפה → `npm run ota:verify`.
בלי זה האפליקציות (אנדרואיד/iOS 1.6+) ממשיכות להריץ את הדפים הישנים (כתיבת יתרה ישירה,
כתיבה ישירה לטייס האוטומטי), ו-02b ישבור אותן. גרסאות מתחת ל-`min_native` 1.6 לא מקבלות
OTA בכלל — השאילתה של שלב 4 היא הגלאי שלהן.

מה השתנה:
- **coach.html** — `sendPush(emails, …)` דרך push-send (בלי מפתח ובלי קריאת push_tokens של
  אחרים); `deductTokens` → `spend_tokens`; `refundTokens` → `refund_tokens(spend_id)`;
  `buyAutopilotHours` → `buy_autopilot_hours`. שום נגיעה בשאר הפאנל.
- **dashboard.html** — `sendPushTo([coach], …)` דרך push-send; הליגה מסמנת "(אני)" לפי `is_me`.
- **admin.html** — `grantCoachTokens` / `setCoachTokensDirect` → `grant_coach_tokens` /
  `set_coach_tokens` (אותה חתימה, מחזירות true/false).

**מיד אחרי שהדפים באוויר:** למחוק ב-OneSignal את מפתח ה-REST **הישן**.

**בדיקה:**
- מאמן שולח הודעה בצ'אט למתאמן לבדיקה עם התראות → ההתראה מגיעה; ב-Network: `push-send`
  מחזיר `{ ok: true, sent: 1, denied: 0 }`. מתאמן מסיים אימון → המאמן מקבל התראה.
- מאמן בונה תוכנית AI → היתרה יורדת. ובמסד:
```sql
select coach_email, amount, kind, created_at, refunded_at
from coach_token_spends order by created_at desc limit 20;   -- יש שורות חדשות
select coach_email, amount, kind, label, balance_after, created_at
from token_usage where created_at > now() - interval '1 day' order by created_at desc limit 30;
```
- רכישת שעות מאמן אוטומטי → token_usage עם `kind = 'subscription'` והתוקף התארך.
- אדמין מאשר בקשת טוקנים → היתרה עלתה ב-token_usage (`balance_after`).

**החזרה לאחור:** `git revert` של קומיט המיזוג ודחיפה (קומיט חדש, בלי force push — כמו
נקודות השמירה של האתר). אפשרי רק כל עוד 02b **לא** הופעל. אחרי ביטול המפתח הישן ב-OneSignal,
הדפים הישנים כבר לא ישלחו push — זה צפוי.

---

## שלב 4 — המתנה (24–48 שעות)

דף פתוח מלפני העדכון ממשיך להריץ קוד ישן (כותב יתרה ישירות, קורא push_tokens) עד רענון.
02b יחסום את זה — כלומר מאמן עם טאב ישן יראה "שגיאה בעדכון טוקנים" עד שירענן.
ההמתנה מצמצמת את זה. אפשר לבדוק שאין כתיבות יתרה ישירות:
```sql
-- ניכויים ב-token_usage בלי שורה מקבילה ב-coach_token_spends = דפדפן ישן
select u.coach_email, u.amount, u.kind, u.created_at
from token_usage u
where u.created_at > now() - interval '1 day' and u.kind in ('plan','nutrition','photo_plan')
  and not exists (select 1 from coach_token_spends s
                   where s.coach_email = u.coach_email and s.amount = u.amount
                     and abs(extract(epoch from s.created_at - u.created_at)) < 5);
```

---

## שלב 5 — מיגרציה 02b (הידוק)

להריץ את `supabase/migrations/2026-12-02b_security_restrict.sql`.

מה נסגר: המאמן האוטומטי — רק דרך `buy_autopilot_hours` (כיבוי עדיין מותר); מחיקת
`coach tokens insert/update own`; `push_tokens` — רק שלי / המאמן של המתאמן / הבעלים / סגן
מתוקן; `food_items` / `recipes` — כתיבה לבעלים בלבד (קריאה נשמרת); `coach_sales` — מאמן
לעצמו או מתאמן ליד חידוש למאמן שלו; `clients` — רק מאמן מוביל פותח מתאמן (או הבעלים).

**בדיקה:**
```sql
-- השורה האחרונה של המיגרציה: 0 / תנאי pt_sel החדש / 0
select tablename, policyname, cmd, roles
from pg_policies
where tablename in ('coach_tokens','push_tokens','food_items','recipes','coach_sales','clients')
order by 1, 2;
```
בפאנל: הוספת מתאמן ע"י בכיר — עוברת. בניית תוכנית AI + החזר בכישלון — עוברים. התראות —
עוברות. בדשבורד: מאגר מזון ומתכונים נטענים; "בחר מסלול" בחידוש — עובר.

**החזרה לאחור** (להשוות לפלט שנשמר ב-0.1-ג):
```sql
-- המאמן האוטומטי פתוח שוב: להריץ מחדש את סעיף 1 של 02a (הגרסה הסלחנית של guard_coach_privileged)

CREATE POLICY "coach tokens insert own" ON coach_tokens FOR INSERT TO authenticated
  WITH CHECK (coach_email = auth.email());
CREATE POLICY "coach tokens update own" ON coach_tokens FOR UPDATE TO authenticated
  USING (coach_email = auth.email()) WITH CHECK (coach_email = auth.email());

DROP POLICY IF EXISTS pt_sel ON push_tokens;
CREATE POLICY pt_sel ON push_tokens FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS fi_admin_write ON food_items;  DROP POLICY IF EXISTS fi_auth_read ON food_items;
CREATE POLICY fi_write ON food_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS rec_admin_write ON recipes;    DROP POLICY IF EXISTS rec_auth_read ON recipes;
CREATE POLICY rec_write ON recipes FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS cs_ins ON coach_sales;
CREATE POLICY cs_ins ON coach_sales FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS cl_ins ON clients;
CREATE POLICY cl_ins ON clients FOR INSERT TO authenticated
  WITH CHECK (coach_email = (auth.jwt()->>'email') OR auth.email() = 'halel1201@gmail.com');
```

---

## פעולות ידניות של הבעלים — סיכום

1. **OneSignal** — מפתח REST חדש ב-Secret `ONESIGNAL_REST_KEY` בלבד (שלב 0.3), והישן
   נמחק ב-OneSignal אחרי שלב 3.
2. **Anthropic** — המפתח שהופיע בקומיט `cfe5665` ("Update AI key", 25/05/2026): לוודא ב-Console
   של Anthropic שהמפתח הזה בוטל (להשוות 4 תווים אחרונים מול `git show cfe5665` מקומית — לא
   להדביק אותו לשום מקום), ושב-Secret `ANTHROPIC_API_KEY` יושב מפתח חדש יותר.
3. **service_role הישן** — הופיע בקוד עד קומיט `941b06e` (04/07/2026): לוודא ב-Supabase →
   Settings → API Keys שהמפתחות ה-Legacy (JWT) מושבתים, או שה-JWT secret הוחלף. הדפים
   משתמשים במפתח `sb_publishable_…` והפונקציות ב-`ADMIN_DB_KEY`, כך שהשבתה לא אמורה להשפיע —
   אבל קודם לבדוק בשאילתה 0.1-ו שאף ג'וב מתזמן לא שולח את המפתח הישן.
4. הריפו ציבורי: כל מפתח שנכנס פעם להיסטוריה של git נשאר שם. החלפה היא התיקון היחיד.

---

## מה נשאר פתוח בכוונה (עבודה נפרדת)

1. **`coaches` SELECT פתוח לכל מחובר** (`co_sel USING (true)`): כל משתמש קורא את כל שורות
   המאמנים — טלפון, מספר עוסק, כתובת, מחירון, קודי הפניה, רישיון, אחוזי פרזנטור.
   צריך: פונקציה/תצוגה ציבורית עם שדות התצוגה בלבד (שם, טלפון, מסלולים, מחירון, מיתוג,
   role/license_end לבדיקת מנוי) ל"המאמן שלי"; פונקציה ל"מאמנים שהפניתי"; ואז לצמצם את co_sel
   לשורה שלי / הבעלים / המאמן שלי / הבכיר-הסגנים שלי / הסטודיו שלי. דורש שינוי ב-dashboard.html
   וב-coach.html (כמה קריאות).
2. **הדלי `client-files` ציבורי**: קבצי צ'אט, הקלטות, תמונות פיד, ה-PDF של שאלוני הקליטה
   ו**צילומי אסמכתאות תשלום** — כל מי שיש לו קישור. ובנוסף `dep_files_select` נותן לכל סגן
   פעיל רשימה של כל הדלי. צריך: דלי פרטי, לשמור נתיב (לא קישור ציבורי) ב-messages / בפיד /
   ב-intake_forms, להגיש דרך `createSignedUrl` קצר-טווח עם מדיניות לפי תחילית הנתיב,
   להמיר את הקישורים הקיימים, ולהחליף את dep_files_* במדיניות לפי נתיב.
3. **מדידת AI בשרת**: `ai` / `ai-b` מעבירות כל בקשה של כל משתמש מחובר ל-Anthropic (כל מודל,
   כל max_tokens) — היתרה היא רק שער בממשק, ו-`spend_tokens` מקבל את הסכום מהדפדפן. גם
   `photo-plan`. בנוסף, מאמן יכול לכתוב `tokens_balance / client_type / access_until` לשורות
   המתאמנים שלו (cl_upd פוטר את המאמן). צריך: החיוב בתוך הפונקציה לפי סוג הבנייה (עלות בשרת),
   החזר בכישלון, רשימת מודלים ותקרת max_tokens; טריגר שחוסם למאמן את עמודות הארנק של העצמאי.
4. קטנים: `activate_deputy_coach` פותח שורת מאמן לכל מייל שהבכיר ממנה (גם למתאמן של מאמן
   אחר — שאז מאבד את ניהול הסיסמה שלו); `daily_cardio` נותן לסגן פעיל את כל מתאמני הבכיר
   (לא לפי הצמדה); תוקף הרישיון נאכף רק בדפדפן; ל-push-send אין תקרת קצב (רק המאמן/המתאמנים
   שלך בטווח); שינוי מייל הכניסה של מאמן (פרטים אישיים ב-coach.html) מחזיר עכשיו "דרך בעל
   הפלטפורמה" — התיקון הנכון: `auth.updateUser({ email })` עם אישור במייל, ושינוי שורת המאמן
   ו-clients.coach_email בשרת.
