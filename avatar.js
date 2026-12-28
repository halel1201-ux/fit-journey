/* ══ 🧍 האווטאר של המתאמן: ההחלטות ══
   משותף למתאמן (dashboard.html) ולמאמן (coach.html). הציור ב-avatar-art.js,
   המסך ב-avatar-ui.js, והתמונות ב-img/avatar.

   אווטאר הוא רשימת בחירות קצרה שנשמרת ב-clients.avatar (jsonb):
     { sex, skin, hair, haircol, beard, eyes, glasses, face, build, auto }
   אין בו תמונה של המתאמן. הסלפי נשלח פעם אחת לקריאה (request), וממנו
   חוזרות רק הבחירות האלה (parse).

   auto: מבנה הגוף נקבע לפי המשקל, הגובה ואחוז השומן שרשומים, ומתעדכן
   איתם. בחירה ידנית של מבנה מבטלת אותו.

   שום דבר כאן לא נוגע ב-document: הבדיקות טוענות את הקובץ בלי דפדפן. */
(function () {
  /* הסדר כאן הוא הסדר במסך. הערך השלישי: הצבע של הכפתור */
  const SKIN = [['fair', 'בהיר מאוד', '#e9c3ab'], ['light', 'בהיר', '#d9a888'], ['olive', 'שזוף בהיר', '#bf8b66'], ['tan', 'שזוף', '#a06c48'], ['brown', 'חום', '#74482f'], ['dark', 'כהה', '#4a2d20']];
  const HAIRCOL = [['black', 'שחור', '#17130f'], ['dark', 'חום כהה', '#33241a'], ['brown', 'חום', '#583c28'], ['light', 'חום בהיר', '#8a6645'], ['blond', 'בלונד', '#c9a467'], ['red', 'ג׳ינג׳י', '#a6512a'], ['grey', 'אפור', '#a9a7a3']];
  const HAIR = {
    m: [['bald', 'קירח'], ['buzz', 'קצוץ'], ['short', 'קצר'], ['curly', 'מתולתל'], ['bun', 'אסוף'], ['long', 'ארוך']],
    f: [['long', 'ארוך חלק'], ['wavy', 'ארוך גלי'], ['pony', 'קוקו'], ['bun', 'אסוף'], ['bob', 'קצר'], ['curly', 'מתולתל']],
  };
  const BEARD = [['none', 'בלי'], ['stubble', 'זיפים'], ['short', 'קצר'], ['full', 'מלא']];
  const EYES = [['brown', 'חום', '#5b3a22'], ['green', 'ירוק', '#6d7d52'], ['blue', 'כחול', '#6b93b5']];
  const FACE = [['oval', 'אליפסה'], ['round', 'עגול'], ['square', 'מרובע'], ['long', 'צר']];
  const GLASSES = [['no', 'בלי'], ['yes', 'עם משקפיים']];
  const BUILD = [['slim', 'רזה'], ['fit', 'חטוב'], ['strong', 'שרירי'], ['soft', 'מלא'], ['heavy', 'גדול']];
  const SEX = [['m', 'גבר'], ['f', 'אישה']];

  const has = (list, v) => list.some(o => o[0] === v);
  const pick = (list, v, d) => (has(list, v) ? v : d);
  /* מי שעוד לא יצר אווטאר: הדמות הרגילה של האפליקציה */
  const BASE = {
    m: { sex: 'm', skin: 'olive', hair: 'short', haircol: 'dark', beard: 'stubble', eyes: 'brown', glasses: false, face: 'oval', build: 'strong', auto: false },
    f: { sex: 'f', skin: 'light', hair: 'pony', haircol: 'dark', beard: 'none', eyes: 'brown', glasses: false, face: 'oval', build: 'fit', auto: false },
  };
  const base = sex => ({ ...BASE[sex === 'f' ? 'f' : 'm'] });

  /* כל מה שמגיע מהמסד או מה-AI עובר כאן: ערך לא מוכר מוחלף בברירת המחדל,
     ותספורת או זקן של המין השני לא נשארים */
  function clean(raw, sex) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const s = pick(SEX, r.sex, sex === 'f' ? 'f' : 'm'), b = BASE[s];
    return {
      sex: s, skin: pick(SKIN, r.skin, b.skin), hair: pick(HAIR[s], r.hair, b.hair), haircol: pick(HAIRCOL, r.haircol, b.haircol),
      beard: s === 'm' ? pick(BEARD, r.beard, b.beard) : 'none', eyes: pick(EYES, r.eyes, b.eyes), glasses: r.glasses === true,
      face: pick(FACE, r.face, b.face), build: pick(BUILD, r.build, b.build), auto: r.auto === true,
    };
  }
  const isFemale = g => /^(f|female|נ|נקבה|אישה|אשה)$/i.test(String(g || '').trim());
  /* הדמות של שורה מטבלת clients: האווטאר שנשמר, ובלעדיו הדמות הרגילה לפי המין */
  const own = c => !!(c && c.avatar && typeof c.avatar === 'object' && !Array.isArray(c.avatar));
  const of = c => clean(own(c) ? c.avatar : null, c && isFemale(c.gender) ? 'f' : 'm');
  const key = a => [a.sex, a.build, a.skin, a.hair, a.haircol, a.beard, a.eyes, a.glasses ? 1 : 0, a.face].join('-');

  /* מבנה הגוף לפי המדדים, או null כשאין משקל וגובה הגיוניים.
     אחוז שומן מבדיל בין שרירי למלא באותו משקל. בלעדיו נשענים על המשקל
     והגובה בלבד, והסף למבנה מלא גבוה: מתאמן כבד הוא לרוב שרירי */
  function buildFor(o) {
    const w = +(o && o.weight), h = +(o && o.height), fat = +(o && o.fat), f = (o && o.sex) === 'f';
    if (!(w >= 30 && w <= 300) || !(h >= 120 && h <= 230)) return null;
    const bmi = w / Math.pow(h / 100, 2);
    if (bmi < (f ? 19 : 20.5)) return 'slim';
    if (fat >= 3 && fat <= 70) {
      const lean = f ? 25 : 17, high = f ? 33 : 24;
      if (fat < lean) return bmi >= (f ? 22.5 : 24.5) ? 'strong' : 'fit';
      if (fat < high) return bmi >= (f ? 28 : 29) ? 'soft' : 'fit';
      return bmi >= 32 ? 'heavy' : 'soft';
    }
    if (bmi < (f ? 24.5 : 25.5)) return 'fit';
    if (bmi < (f ? 27 : 29)) return 'strong';
    return bmi < (f ? 32 : 33) ? 'soft' : 'heavy';
  }

  /* ── הסלפי ── בקשה אחת לשירות ה-AI של האפליקציה (functions/v1/ai).
     התשובה מוגבלת לרשימות שלמעלה, ולכן אין בה טקסט חופשי על המתאמן */
  const ids = list => list.map(o => o[0]);
  function request(b64, sex) {
    const s = sex === 'f' ? 'f' : 'm', props = {
      face_found: { type: 'boolean' },
      skin: { type: 'string', enum: ids(SKIN) }, hair: { type: 'string', enum: ids(HAIR[s]) }, haircol: { type: 'string', enum: ids(HAIRCOL) },
      eyes: { type: 'string', enum: ids(EYES) }, glasses: { type: 'boolean' }, face: { type: 'string', enum: ids(FACE) },
      ...(s === 'm' ? { beard: { type: 'string', enum: ids(BEARD) } } : {}),
    };
    return {
      model: 'claude-sonnet-4-6', max_tokens: 400,
      system: 'You set up a 3D fitness avatar from a selfie the user took of themselves for this purpose. Report only the visible styling choices below, picking the closest option for each. Do not identify the person and do not infer anything else about them.\n'
        + 'skin: judge the cheek and forehead in neutral light and correct for a warm or dark photo. fair = very pale, light = light, olive = light tan, tan = clearly tanned, brown = brown, dark = very dark.\n'
        + (s === 'm'
          ? 'hair: bald = no hair or fully shaved, buzz = clipper short, short = any other short cut, curly = curly or coily with volume, bun = tied up, long = reaches the neck or below.\nbeard: none = clean shaven, stubble = a few days, short = trimmed beard, full = long or thick beard. A moustache alone counts as stubble.\n'
          : 'hair: long = long and straight, wavy = long with waves, pony = pony tail, bun = tied up in a bun, bob = ends between the chin and the shoulders or shorter, curly = curly or coily with volume. If the hair is covered or hidden, choose bun.\n')
        + 'haircol: black, dark = dark brown, brown, light = light brown or dark blond, blond, red = ginger, grey = grey or white. If there is no hair use the eyebrows.\n'
        + 'face: oval, round = full cheeks and about as wide as long, square = wide angular jaw, long = narrow and long. When in doubt choose oval.\n'
        + 'face_found: false when there is no single clear human face in the photo; still fill the other fields with your best guess.',
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } },
        { type: 'text', text: 'Pick the avatar options for this selfie.' },
      ] }],
      output_config: { format: { type: 'json_schema', schema: { type: 'object', properties: props, required: Object.keys(props), additionalProperties: false } } },
    };
  }
  /* התשובה הגולמית → { ok, avatar }. ok: false כשאין פנים ברורות או שהתשובה לא תקינה */
  function parse(res, now) {
    let j = null;
    try {
      const t = ((res && res.content) || []).filter(b => b && b.type === 'text').map(b => b.text).join('');
      j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
    } catch (e) { j = null; }
    if (!j || typeof j !== 'object' || j.face_found !== true) return { ok: false, avatar: null };
    /* הסלפי קובע רק את המראה. המין ומבנה הגוף נשארים כמו שהם */
    return { ok: true, avatar: clean({ ...j, sex: now.sex, build: now.build, auto: now.auto }, now.sex) };
  }

  window.Avatar = Object.freeze({ SKIN, HAIRCOL, HAIR, BEARD, EYES, FACE, GLASSES, BUILD, SEX, base, clean, of, own, key, buildFor, isFemale, request, parse });
})();
