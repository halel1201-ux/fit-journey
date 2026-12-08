-- ═══ 🩸 בדיקות דם — 2026-12-08 ═══
-- המאמן מבקש בדיקות דם עם תאריך יעד (ואם צריך, אילו בדיקות). המתאמן
-- רואה את הבקשה באפליקציה, ליד "הסייקל שלי", ומעלה לשם את התוצאות:
-- צילום או PDF. המאמן רואה את הקבצים בכרטיס המתאמן ומסמן שעבר עליהם.
--
-- תוצאות בדיקות דם הן מידע רפואי, ולכן הקבצים בתיקייה פרטית
-- (blood-tests) ולא ב-client-files הציבורית. פתיחה רק בקישור חתום
-- לזמן קצר, למתאמן עצמו, למאמן שלו, לסגן שלו ולמנהל.

CREATE TABLE IF NOT EXISTS blood_tests (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_email  text NOT NULL,
  coach_email   text,
  due_date      date,           -- עד מתי המאמן ביקש לעשות את הבדיקות
  note          text,           -- אילו בדיקות / הנחיות (צום וכו')
  files         jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{path,name,type,size,at}]
  status        text NOT NULL DEFAULT 'requested'
                CHECK (status IN ('requested','uploaded','reviewed')),
  uploaded_at   timestamptz,
  reviewed_at   timestamptz,
  coach_comment text,
  created_by    text NOT NULL DEFAULT 'coach' CHECK (created_by IN ('coach','client')),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_blood_client ON blood_tests(client_email, created_at DESC);

ALTER TABLE blood_tests ENABLE ROW LEVEL SECURITY;

-- המאמן של המתאמן (לפי clients.coach_email, לא לפי מה שכתוב בשורה)
DROP POLICY IF EXISTS bt_coach ON blood_tests;
CREATE POLICY bt_coach ON blood_tests FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM clients c
                 WHERE c.email = blood_tests.client_email
                   AND c.coach_email = (auth.jwt()->>'email'))
         OR auth.email() = 'halel1201@gmail.com')
  WITH CHECK (EXISTS (SELECT 1 FROM clients c
                      WHERE c.email = blood_tests.client_email
                        AND c.coach_email = (auth.jwt()->>'email'))
              OR auth.email() = 'halel1201@gmail.com');

-- סגן קורא בדיקות של מתאמנים שהועברו אליו
DROP POLICY IF EXISTS dep_sel_blood_tests ON blood_tests;
CREATE POLICY dep_sel_blood_tests ON blood_tests FOR SELECT TO authenticated
  USING (is_deputy_client(client_email));

-- המתאמן: קורא את שלו, פותח העלאה בלי בקשה, ומוסיף קבצים לבקשה קיימת
DROP POLICY IF EXISTS bt_client_sel ON blood_tests;
CREATE POLICY bt_client_sel ON blood_tests FOR SELECT TO authenticated
  USING (client_email = (auth.jwt()->>'email'));

DROP POLICY IF EXISTS bt_client_ins ON blood_tests;
CREATE POLICY bt_client_ins ON blood_tests FOR INSERT TO authenticated
  WITH CHECK (client_email = (auth.jwt()->>'email')
              AND created_by = 'client'
              AND coach_email IS NOT DISTINCT FROM
                  (SELECT c.coach_email FROM clients c WHERE c.email = (auth.jwt()->>'email')));

DROP POLICY IF EXISTS bt_client_upd ON blood_tests;
CREATE POLICY bt_client_upd ON blood_tests FOR UPDATE TO authenticated
  USING (client_email = (auth.jwt()->>'email'))
  WITH CHECK (client_email = (auth.jwt()->>'email'));

-- מתאמן שמעדכן שורה נוגע רק בקבצים: התאריך, ההנחיות וסימון "נבדק"
-- נשארים של המאמן גם אם מישהו ישלח עדכון ידני.
CREATE OR REPLACE FUNCTION blood_tests_client_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE me text := auth.jwt()->>'email';
BEGIN
  IF me IS NOT NULL AND me = OLD.client_email
     AND me IS DISTINCT FROM (SELECT c.coach_email FROM clients c WHERE c.email = OLD.client_email)
     AND me <> 'halel1201@gmail.com' THEN
    NEW.client_email  := OLD.client_email;
    NEW.coach_email   := OLD.coach_email;
    NEW.due_date      := OLD.due_date;
    NEW.note          := OLD.note;
    NEW.coach_comment := OLD.coach_comment;
    NEW.reviewed_at   := OLD.reviewed_at;
    NEW.created_by    := OLD.created_by;
    NEW.created_at    := OLD.created_at;
    IF NEW.status NOT IN ('requested','uploaded') THEN NEW.status := OLD.status; END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_blood_tests_client_guard ON blood_tests;
CREATE TRIGGER trg_blood_tests_client_guard BEFORE UPDATE ON blood_tests
  FOR EACH ROW EXECUTE FUNCTION blood_tests_client_guard();

-- ── התיקייה הפרטית ──
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('blood-tests', 'blood-tests', false, 15728640,
        ARRAY['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false,
  file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- נתיב: <מייל המתאמן>/<מזהה הבקשה>/<קובץ>. objects.name מפורש: בלי זה,
-- בתוך EXISTS על clients, "name" נקשר ל-clients.name ולא לנתיב הקובץ.
DROP POLICY IF EXISTS blood_select ON storage.objects;
CREATE POLICY blood_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'blood-tests' AND (
    (storage.foldername(objects.name))[1] = (auth.jwt()->>'email')
    OR EXISTS (SELECT 1 FROM clients c
               WHERE c.email = (storage.foldername(objects.name))[1]
                 AND c.coach_email = (auth.jwt()->>'email'))
    OR is_deputy_client((storage.foldername(objects.name))[1])
    OR auth.email() = 'halel1201@gmail.com'));

DROP POLICY IF EXISTS blood_insert ON storage.objects;
CREATE POLICY blood_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'blood-tests' AND (
    (storage.foldername(objects.name))[1] = (auth.jwt()->>'email')
    OR EXISTS (SELECT 1 FROM clients c
               WHERE c.email = (storage.foldername(objects.name))[1]
                 AND c.coach_email = (auth.jwt()->>'email'))
    OR auth.email() = 'halel1201@gmail.com'));

DROP POLICY IF EXISTS blood_delete ON storage.objects;
CREATE POLICY blood_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'blood-tests' AND (
    (storage.foldername(objects.name))[1] = (auth.jwt()->>'email')
    OR EXISTS (SELECT 1 FROM clients c
               WHERE c.email = (storage.foldername(objects.name))[1]
                 AND c.coach_email = (auth.jwt()->>'email'))
    OR auth.email() = 'halel1201@gmail.com'));
