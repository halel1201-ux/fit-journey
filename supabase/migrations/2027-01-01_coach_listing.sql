-- ══ מאמן באזור שלי ══
-- מאמן שרוצה להופיע למתאמנים עצמאיים מסמן ערים ו/או "מלווה אונליין" (מסך המיתוג).
-- העצמאי רואה את הרשימה דרך coach_directory() ופונה בווצאפ. ברירת המחדל: אף אחד לא מופיע.
-- העיר של המתאמן לא נשמרת במסד. טבלה נפרדת, כדי לא לגעת בשומר השדות של coaches.
-- הרצה חוזרת בטוחה. ביטול: להסיר את coach_directory() ואת coach_listing.
BEGIN;

CREATE TABLE IF NOT EXISTS public.coach_listing (
  coach_email text PRIMARY KEY,
  active      boolean NOT NULL DEFAULT false,
  online      boolean NOT NULL DEFAULT false,
  cities      text[]  NOT NULL DEFAULT '{}' CHECK (cardinality(cities) <= 12 AND length(array_to_string(cities, '')) <= 400),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.coach_listing ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coach_listing FROM anon, authenticated;
GRANT SELECT ON public.coach_listing TO authenticated;
GRANT INSERT (coach_email, active, online, cities), UPDATE (coach_email, active, online, cities) ON public.coach_listing TO authenticated;

DROP POLICY IF EXISTS coach_listing_own ON public.coach_listing;
CREATE POLICY coach_listing_own ON public.coach_listing FOR ALL TO authenticated
  USING (coach_email = (auth.jwt() ->> 'email'))
  WITH CHECK (coach_email = (auth.jwt() ->> 'email')
              AND EXISTS (SELECT 1 FROM public.coaches c WHERE c.email = coach_listing.coach_email AND c.role IS DISTINCT FROM 'pending'));

-- רק מה שצריך כדי לפנות: בלי מייל. מאמן ממתין לאישור, שהמנוי שלו נגמר או שאין לו טלפון לא מופיע.
CREATE OR REPLACE FUNCTION public.coach_directory()
RETURNS TABLE (name text, phone text, logo_url text, tagline text, cities text[], online boolean, rank int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $fn$
  SELECT c.name, COALESCE(NULLIF(btrim(c.whatsapp_number), ''), c.phone), c.logo_url, c.tagline, l.cities, l.online, c.recommended_rank
  FROM coach_listing l JOIN coaches c ON c.email = l.coach_email
  WHERE l.active AND (l.online OR cardinality(l.cities) > 0)
    AND c.role IS DISTINCT FROM 'pending'
    AND (c.role = 'admin' OR c.license_end IS NULL OR c.license_end >= (now() AT TIME ZONE 'Asia/Jerusalem')::date)
    AND length(regexp_replace(COALESCE(NULLIF(btrim(c.whatsapp_number), ''), c.phone, ''), '\D', '', 'g')) BETWEEN 9 AND 15
  ORDER BY c.recommended_rank NULLS LAST, c.name
  LIMIT 200;
$fn$;
REVOKE ALL ON FUNCTION public.coach_directory() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.coach_directory() TO authenticated;

COMMIT;
