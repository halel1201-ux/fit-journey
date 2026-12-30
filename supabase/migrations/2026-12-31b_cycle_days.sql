-- ═══ 💉 סימון ימי הזריקה מהסייקל — 2026-12-31 ═══
-- המאמן ממלא בסייקל כמות לכל יום בשבוע (cycles.compounds[].days). ביום שיש בו זריקה
-- היא מופיעה למתאמן בכרטיס שבבית, והוא מסמן. כאן נשמרים רק הסימונים.
-- טבלה נפרדת מהתוספים: מי שרשאי לראות אותה הוא מי שרשאי לראות את הסייקל.
-- אין כאן המלצות, אין כמויות ואין תזכורות. בטוח להריץ יותר מפעם אחת.

BEGIN;

CREATE TABLE IF NOT EXISTS public.cycle_days (
  client_email text NOT NULL REFERENCES public.clients(email) ON UPDATE CASCADE ON DELETE CASCADE,
  date         date NOT NULL,
  taken        text[] NOT NULL DEFAULT '{}',        -- שמות החומרים, כמו שהמאמן כתב בסייקל
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (client_email, date)
);
ALTER TABLE public.cycle_days ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cycle_days FROM anon, authenticated;
GRANT SELECT ON public.cycle_days TO authenticated;                       -- כתיבה רק דרך cycle_tick
GRANT ALL ON public.cycle_days TO service_role;

DROP POLICY IF EXISTS cd_client_sel ON public.cycle_days;
CREATE POLICY cd_client_sel ON public.cycle_days FOR SELECT TO authenticated
  USING (client_email = (auth.jwt()->>'email'));
DROP POLICY IF EXISTS dep_sel_cycle_days ON public.cycle_days;
CREATE POLICY dep_sel_cycle_days ON public.cycle_days FOR SELECT TO authenticated
  USING (is_deputy_client(client_email));
DROP POLICY IF EXISTS cd_coach_sel ON public.cycle_days;
CREATE POLICY cd_coach_sel ON public.cycle_days FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.clients c
                 WHERE c.email = cycle_days.client_email AND c.coach_email = (auth.jwt()->>'email'))
         OR auth.email() = 'halel1201@gmail.com');

-- המתאמן עצמו בלבד, חומר שנמצא עכשיו בסייקל שלו, היום או אתמול (ויום לכל כיוון לאזור זמן אחר)
CREATE OR REPLACE FUNCTION public.cycle_tick(p_name text, p_date date, p_on boolean)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
DECLARE
  me  text := auth.jwt()->>'email';
  d   date := (now() AT TIME ZONE 'Asia/Jerusalem')::date;
  res text[];
BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'לא מזוהה' USING ERRCODE = '42501'; END IF;
  IF p_name IS NULL OR p_date IS NULL OR p_on IS NULL OR p_date < d - 2 OR p_date > d + 1 THEN
    RAISE EXCEPTION 'אפשר לסמן רק את היום ואת אתמול' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM cycles y,
      jsonb_array_elements(CASE WHEN jsonb_typeof(y.compounds) = 'array' THEN y.compounds ELSE '[]'::jsonb END) e
    WHERE y.client_email = me AND y.status NOT IN ('natural', 'off_cycle') AND btrim(e->>'name') = p_name) THEN
    RAISE EXCEPTION 'החומר לא נמצא בסייקל' USING ERRCODE = '42501';
  END IF;
  INSERT INTO cycle_days AS t (client_email, date, taken)
  VALUES (me, p_date, CASE WHEN p_on THEN ARRAY[p_name] ELSE '{}'::text[] END)
  ON CONFLICT (client_email, date) DO UPDATE
    SET taken = CASE WHEN p_on THEN array_append(array_remove(t.taken, p_name), p_name)
                     ELSE array_remove(t.taken, p_name) END,
        updated_at = now()
  RETURNING t.taken INTO res;
  RETURN res;
END $fn$;
REVOKE ALL ON FUNCTION public.cycle_tick(text, date, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cycle_tick(text, date, boolean) TO authenticated;

COMMIT;
