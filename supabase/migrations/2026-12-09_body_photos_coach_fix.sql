-- ═══ 📸 תמונות התקדמות: מאמנים לא הצליחו לפתוח — 2026-12-09 ═══
-- בתוך EXISTS על clients, "name" נקשר ל-clients.name ולא לנתיב הקובץ,
-- כך שהבדיקה "המאמן של המתאמן" אף פעם לא התקיימה. רק המתאמן עצמו והמנהל
-- ראו את התמונות. התיקון: objects.name מפורש, ושום דבר אחר לא משתנה.

DROP POLICY IF EXISTS bphotos_select ON storage.objects;
CREATE POLICY bphotos_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'body-photos' AND (
    (storage.foldername(objects.name))[1] = (auth.jwt()->>'email')
    OR EXISTS (SELECT 1 FROM clients c
               WHERE c.email = (storage.foldername(objects.name))[1]
                 AND c.coach_email = (auth.jwt()->>'email'))
    OR auth.email() = 'halel1201@gmail.com'));

DROP POLICY IF EXISTS bphotos_insert ON storage.objects;
CREATE POLICY bphotos_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'body-photos' AND (
    (storage.foldername(objects.name))[1] = (auth.jwt()->>'email')
    OR EXISTS (SELECT 1 FROM clients c
               WHERE c.email = (storage.foldername(objects.name))[1]
                 AND c.coach_email = (auth.jwt()->>'email'))
    OR auth.email() = 'halel1201@gmail.com'));

DROP POLICY IF EXISTS bphotos_delete ON storage.objects;
CREATE POLICY bphotos_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'body-photos' AND (
    (storage.foldername(objects.name))[1] = (auth.jwt()->>'email')
    OR EXISTS (SELECT 1 FROM clients c
               WHERE c.email = (storage.foldername(objects.name))[1]
                 AND c.coach_email = (auth.jwt()->>'email'))
    OR auth.email() = 'halel1201@gmail.com'));
