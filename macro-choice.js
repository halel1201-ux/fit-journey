/* ══════════════════════════════════════════════════════════════
   🔀 בחירת מקור — הליבה המשותפת למאמן, לאדמין ולמתאמן
   ══════════════════════════════════════════════════════════════
   בכל ארוחה המתאמן בוחר מקור אחד לכל מאקרו מתוך רשימה קצרה שהמאמן
   קבע: חזה עוף, טונה או שניצל; אורז או פסטה; טחינה או אבוקדו.

   המבנה: הפריט עצמו נשאר המקור הראשון, והמקורות הנוספים יושבים עליו
   ב-choices, כל אחד עם הכמות והערכים שלו (תמונת מצב מלאה). כך
   meal.items נשאר ארוחה שלמה ותקינה, וכל קוד שאינו מכיר את choices —
   סכומים, יעדים, רצף, תמונת שיתוף, דשבורד ישן במטמון — רואה בדיוק את
   מה שראה קודם. תפריט בלי choices לא משתנה בבייט אחד.

   למה קובץ נפרד ולא בתוך nutrition-editor.js: גם דף המתאמן צריך את
   הפונקציות האלה, והעורך מגדיר שמות גלובליים (dayKcal, mealKind ועוד)
   שהיו מתנגשים בדשבורד. כאן הכול יושב תחת window.MC, בלי DOM ובלי
   גישה למשתנים של העמוד — מה שהפונקציה צריכה מגיע כפרמטר, ולכן אפשר
   לבדוק אותה גם ב-node.

   השדות על הפריט:
     role     — המאקרו שהמקורות מושווים לפיו (protein / carbs / fat)
     eq       — כמות המאקרו של הבסיס בזמן החישוב האחרון (גלאי סטייה)
     choices  — 1–3 מקורות נוספים:
                { food, quantity, g, calories, protein, carbs, fat, lock? }
                lock = המאמן הקליד בעצמו, ולכן לא מחושב מחדש לעולם.
   ══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const ROLES = ['protein', 'carbs', 'fat'];
  const ROLE_HE = { protein: 'חלבון', carbs: 'פחמימה', fat: 'שומן' };
  /* אותם ספים של convertByRole בעורך: מתחת להם המזון אינו מקור אמיתי
     של המאקרו. אורז מכיל 2.7 גרם חלבון ל-100, ו"מנה שוות ערך" שלו
     הייתה יוצאת שני קילו. */
  const ROLE_MIN = { protein: 8, carbs: 15, fat: 8 };
  /* בסיס + 3. מעבר לזה זו כבר רשימה שאי אפשר להחליט בה מול המקרר. */
  const MAX_SOURCES = 4;
  /* מידה ביתית מתקבלת רק אם היא קרובה ב-5% לכמות המחושבת. בתוכנית
     נכתב 10%, אבל אז "1.5 קופסאות טונה" נתנו 42 גרם חלבון במקום 46.5,
     והמתאמן שבחר טונה קיבל פחות חלבון ממי שבחר עוף. 5% שומר על
     שוויון אמיתי, והגרמים תמיד כתובים בסוגריים. */
  const UNIT_TOL = 0.05;

  const r1 = v => Math.round((+v || 0) * 10) / 10;

  /* גרש עברי מול אפוסטרוף, רווחים כפולים — אותו נרמול של findFood בפאנל */
  const norm = s => String(s || '')
    .replace(/[׳'’`´]/g, "'")
    .replace(/[״"“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();

  /* אותו סיווג של dominantMacro בעורך — מועתק כדי שדף המתאמן לא יהיה
     תלוי בקובץ העורך. */
  function dominantMacro(item) {
    const p = +item.protein || 0, c = +item.carbs || 0, f = +item.fat || 0;
    const kcal = p * 4 + c * 4 + f * 9;
    if (kcal && (p * 4) / kcal >= 0.30) return 'protein';
    return c >= f ? 'carbs' : 'fat';
  }
  const roleOf = it => (it && ROLES.includes(it.role)) ? it.role : dominantMacro(it || {});

  /* מזון מתאים לקבוצה רק אם המאקרו שלה הוא עיקר הקלוריות שלו. סף הגרמים
     לבדו הכניס לקבוצת החלבון קשיו, שקדים וחמאת בוטנים (18-25 גרם חלבון
     ל-100), למרות שרוב הקלוריות שלהם משומן. חלבון: אותו כלל של
     dominantMacro (30%+ מהקלוריות). פחמימה ושומן: המאקרו שנותן הכי
     הרבה קלוריות — כך עדשים מתאימות לפחמימה, וגבינה צהובה 28% לשומן. */
  function fitsRole(food, role) {
    if (!food || !ROLES.includes(role) || (+food[role] || 0) < ROLE_MIN[role]) return false;
    const k = { protein: (+food.protein || 0) * 4, carbs: (+food.carbs || 0) * 4, fat: (+food.fat || 0) * 9 };
    const kcal = k.protein + k.carbs + k.fat;
    if (!kcal) return false;
    if (role === 'protein') return k.protein / kcal >= 0.30;
    return k[role] >= Math.max(k.protein, k.carbs, k.fat);
  }

  /* הגרמים שכתובים בכמות: "150 גרם", או בסוגריים "1 כוס (150 גרם)".
     null כשאין גרמים בטקסט ("2 כפות"). מחיקת כל מה שאינו ספרה הפכה
     את "1 כוס (150 גרם)" ל-1150 ואת "2.5 כפיות (13 גרם)" ל-2.513. */
  function gramsInText(q) {
    const s = String(q || '');
    const m = s.match(/\(\s*(\d+(?:\.\d+)?)\s*(?:גרם|גר['׳]?|ג['׳]|gr|g)\s*\)/i) ||
              s.match(/^\s*(\d+(?:\.\d+)?)\s*(?:גרם|גר['׳]?|ג['׳]|gr|g)(?![\u0590-\u05FFA-Za-z])/i);
    return m ? +m[1] : null;
  }


  /* כל המקורות של פריט: הבסיס ואחריו הנוספים. מקור בלי שם מדולג — כך
     שורה ריקה שהמאמן התחיל ולא סיים אינה מגיעה למתאמן. */
  function sources(item) {
    if (!item) return [];
    const base = {
      food: item.food || '', quantity: item.quantity || '',
      calories: +item.calories || 0, protein: +item.protein || 0,
      carbs: +item.carbs || 0, fat: +item.fat || 0, base: true,
    };
    const extra = (Array.isArray(item.choices) ? item.choices : [])
      .filter(c => c && String(c.food || '').trim());
    return [base, ...extra];
  }
  const hasChoices = item => sources(item).length > 1;

  /* ── כמה גרם כתוב בכמות ──
     "2 פרוסות (60 גרם)" → 60 · "150 גרם" / "150g" → 150 · "1 כוס" של
     אורז → 160 דרך טבלת המידות · "חופשי" → null.
     units: המידות של המזון [{name, grams}] (רשות), plural: name,n → רבים. */
  const G_WORD = '(?:גרם|גר[\'׳]?|ג[\'׳]|g|gr|grams?)';
  function qtyGrams(q, units, plural) {
    const s = String(q || '').trim();
    if (!s) return null;
    let m = s.match(new RegExp('\\(\\s*(\\d+(?:\\.\\d+)?)\\s*' + G_WORD + '\\s*\\)', 'i'));
    if (m) return +m[1];
    m = s.match(new RegExp('^(\\d+(?:\\.\\d+)?)\\s*' + G_WORD + '(?![\\u0590-\\u05FFA-Za-z])', 'i'));
    if (m) return +m[1];
    /* מספר ואחריו שם מידה: "2 כפות", "1/2 כוס", "חצי כוס" */
    m = s.match(/^(\d+(?:\.\d+)?(?:\/\d+)?|½|חצי)\s*(.+)$/);
    if (!m || !Array.isArray(units) || !units.length) return null;
    let n;
    if (m[1] === '½' || m[1] === 'חצי') n = 0.5;
    else if (m[1].includes('/')) { const [a, b] = m[1].split('/').map(Number); n = b ? a / b : NaN; }
    else n = +m[1];
    if (!(n > 0)) return null;
    const rest = norm(m[2]);
    const pl = typeof plural === 'function' ? plural : (x => x);
    /* ההתאמה הארוכה ביותר קודמת: "כף שטוחה" לפני "כף" */
    let best = null;
    for (const u of units) {
      if (!u || !(u.grams > 0) || u.name === 'גרם') continue;
      for (const nm of [u.name, pl(u.name, 2)]) {
        const k = norm(nm);
        if (k && rest.startsWith(k) && (!best || k.length > best.len)) best = { u, len: k.length };
      }
    }
    return best ? Math.round(n * best.u.grams * 10) / 10 : null;
  }

  /* עיגול גרמים לכמות שנוח לשקול, בלי לזוז יותר מ-5% מהחישוב:
     מתחת ל-20 גרם — לגרם · עד 100 — ל-5 גרם אם זה בטווח, אחרת לגרם ·
     מעל 100 — ל-10 גרם. 12 → 12, 47 → 45, 163 → 160. */
  function roundGrams(g) {
    g = +g || 0;
    if (g <= 0) return 0;
    if (g < 20) return Math.max(1, Math.round(g));
    if (g < 100) {
      const r5 = Math.round(g / 5) * 5;
      return Math.abs(r5 - g) / g <= UNIT_TOL ? r5 : Math.round(g);
    }
    return Math.round(g / 10) * 10;
  }

  /* ── כמות להצגה: מידה ביתית כשהיא מדויקת, אחרת גרמים ──
     units: מידות ספציפיות למזון בלבד (בלי "גרם" ובלי מידות כלליות —
     אחרת יוצא "6.5 כף לחם"). רק חצאים, ורק בין חצי ל-6 יחידות. */
  function householdQty(grams, units, plural) {
    const raw = +grams || 0;
    const pl = typeof plural === 'function' ? plural : (x => x);
    let best = null;
    for (const u of (units || [])) {
      if (!u || u.name === 'גרם' || !(u.grams >= 5)) continue;
      const n = Math.round(raw / u.grams * 2) / 2;
      if (n < 0.5 || n > 6) continue;
      const w = n * u.grams, err = Math.abs(w - raw) / raw;
      if (err > UNIT_TOL) continue;
      if (!best || err < best.err) best = { n, u, w, err };
    }
    if (best) {
      const g = Math.round(best.w);
      return { quantity: best.n + ' ' + pl(best.u.name, best.n) + ' (' + g + ' גרם)', g };
    }
    const g = roundGrams(raw);
    return { quantity: g + ' גרם', g };
  }

  /* הערכים נגזרים מהגרמים המעוגלים — מה שמוצג הוא מה שנאכל */
  function macrosFor(food, g) {
    const f = (+g || 0) / 100;
    return {
      calories: Math.round((+food.calories || 0) * f),
      protein: r1((+food.protein || 0) * f),
      carbs: r1((+food.carbs || 0) * f),
      fat: r1((+food.fat || 0) * f),
    };
  }

  /* ── מקור שווה ערך ──
     הכמות נקבעת כך שהמקור ייתן את אותה כמות מהמאקרו של הקבוצה — אותו
     עיקרון של convertByRole. רק המאקרו הזה משתווה: שניצל במקום חזה עוף
     מביא יותר קלוריות ושומן, וזה מוצג למאמן ולמתאמן ולא מוסתר.
     food: רשומת מאגר {name, calories, protein, carbs, fat}.
     מחזיר null כשהמזון אינו מקור אמיתי של המאקרו, או כשהכמות אבסורדית. */
  function buildChoice(base, food, role, units, plural) {
    if (!base || !food || !ROLES.includes(role)) return null;
    const per = +food[role] || 0;
    if (!fitsRole(food, role)) return null;
    const need = +base[role] || 0;
    if (need <= 0) return null;
    const raw = need / per * 100;
    if (!isFinite(raw) || raw <= 0 || raw > 1500) return null;   // שפיות
    const h = householdQty(raw, units, plural);
    return Object.assign({ food: food.name, quantity: h.quantity, g: h.g }, macrosFor(food, h.g));
  }

  /* ── מקורות שמתעדכנים עם הבסיס ──
     המאמן הגדיל את חזה העוף מ-150 ל-200 גרם — הטונה והשניצל צריכים
     לגדול איתו, אחרת "שווה ערך" כבר לא נכון. eq זוכר לאיזו כמות
     חושבו המקורות; כשהבסיס זז, כל מקור לא נעול נבנה מחדש מהמאגר.
     מקור נעול (המאמן הקליד בעצמו) לא נוגעים בו.
     פריט בלי eq (נערך ידנית, תפריט ישן) מאמץ את המצב הקיים בלי לחשב —
     לא משנים מספרים שהמאמן לא ביקש לשנות.
     lookup(name) → { food, units, plural } או null.
     מחזיר כמה מקורות נבנו מחדש. קריאה שנייה לא משנה כלום. */
  function syncChoices(item, lookup) {
    if (!hasChoices(item)) return 0;
    const role = roleOf(item);
    const now = +item[role] || 0;
    if (item.eq === undefined || item.eq === null || item.eq === '') { item.eq = now; return 0; }
    if (Math.abs(now - (+item.eq || 0)) <= 0.05) return 0;
    let n = 0;
    item.choices = item.choices.map(c => {
      if (!c || c.lock || !String(c.food || '').trim()) return c;
      const fd = typeof lookup === 'function' ? lookup(c.food) : null;
      const nc = fd && fd.food ? buildChoice(item, fd.food, role, fd.units, fd.plural) : null;
      if (!nc) return c;   // אין במאגר / הבסיס התאפס — נשאר כמו שהוא
      n++;
      return nc;
    });
    item.eq = now;
    return n;
  }

  /* הפריט המוביל של מאקרו בארוחה: מבין הפריטים שזה התפקיד שלהם, זה
     עם הכי הרבה ממנו. ארוחה בלי פריט כזה — אין לה קבוצה של המאקרו,
     ולא מציעים לה מקורות (אחרת בורר פחמימה היה נתלה על בננה).
     ירקות מסווגים "פחמימה" לפי הקלוריות שלהם, אבל סלט אינו מקור
     פחמימה: לכן נדרשת כמות מינימלית, וכשהגרמים ידועים גם צפיפות של
     מקור אמיתי (אותו ROLE_MIN) — מלפפון עם 2.9 גרם ל-100 לא עובר. */
  const LEAD_MIN = { protein: 5, carbs: 10, fat: 3 };
  function isSourceOf(it, role) {
    if (!it || !String(it.food || '').trim() || roleOf(it) !== role) return false;
    const v = +it[role] || 0;
    if (v < LEAD_MIN[role]) return false;
    const g = qtyGrams(it.quantity);
    return !(g > 0 && v / g * 100 < ROLE_MIN[role]);
  }
  function leadItemIdx(items, role) {
    let best = -1, max = 0;
    (items || []).forEach((it, i) => {
      if (!isSourceOf(it, role)) return;
      const v = +it[role] || 0;
      if (v > max) { max = v; best = i; }
    });
    return best;
  }

  /* ── כשרות לכל הארוחה ──
     המתאמן משלב קבוצות כרצונו, ולכן מקור נבדק מול כל מה שאפשר לאכול
     איתו: כל הפריטים וכל המקורות שלהם — חוץ מהקבוצה שלו עצמו, שהמקורות
     בה מחליפים זה את זה ולעולם לא נאכלים יחד.
     kType(name) → 'meat' | 'dairy' | null (foodKosherType של הפאנל).
     בלי מסווג (פאנל האדמין) אין בדיקה, כמו היום. */
  function mealKosherTypes(items, kType, skip) {
    const out = new Set();
    if (typeof kType !== 'function') return out;
    (items || []).forEach((it, i) => {
      if (i === skip || !it) return;
      for (const s of sources(it)) { const t = kType(s.food || ''); if (t) out.add(t); }
    });
    return out;
  }
  function kosherClash(items, name, kType, skip) {
    if (typeof kType !== 'function') return false;
    const t = kType(name || '');
    if (!t) return false;
    return mealKosherTypes(items, kType, skip).has(t === 'meat' ? 'dairy' : 'meat');
  }

  /* ══ צד המתאמן ══
     הבחירה נשמרת לפי שם ולא לפי מיקום: מאמן שהוסיף מקור או שינה סדר
     לא מזיז את מה שהמתאמן בחר. שם שכבר לא ברשימה = עוד לא נבחר.
     המפתח כולל את שם הבסיס, ולכן מאמן שהחליף את הבסיס מתחיל בחירה חדשה. */
  const prefKey = (meal, item) => String((meal && meal.meal) || '') + '|' + String((item && item.food) || '');
  function pickIndex(item, name) {
    if (!name) return -1;
    return sources(item).findIndex(s => s.food === name);
  }
  /* אחרי הסימון הבחירה נגזרת מהיומן ולא מההעדפה, כך שהיא נכונה גם
     אחרי רענון ובמכשיר אחר, ואינה יכולה לסתור את מה שנרשם.
     rows: שורות היומן של הארוחה הזו; שורה שהותאמה מוצאת מהרשימה, כדי
     ששתי קבוצות עם אותו מזון יתאימו כל אחת לשורה משלה. */
  function pickFromLogs(item, rows) {
    const srcs = sources(item);
    for (let r = 0; r < (rows || []).length; r++) {
      const k = srcs.findIndex(s => s.food === rows[r].food_name);
      if (k >= 0) { rows.splice(r, 1); return k; }
    }
    return -1;
  }
  /* שורת יומן למקור שנבחר. הגרמים: למקור נוסף — g ששמור עליו; לבסיס —
     מהכמות הכתובה ("2 פרוסות (60 גרם)" נרשם כ-60 ולא כ-2 גרם), ואם אין
     בה גרמים — הכלל הישן, כדי שלא ייווצר מספר חדש לשורות שלא השתנו. */
  function logRow(item, k) {
    const s = sources(item)[k];
    if (!s) return null;
    const g = s.base
      ? (qtyGrams(item.quantity) || parseFloat(item.quantity) || 100)
      : (+s.g || qtyGrams(s.quantity) || 100);
    return {
      food_name: s.food, grams: Math.round(g),
      calories: Math.round(+s.calories || 0),
      protein: r1(s.protein), carbs: r1(s.carbs), fat: r1(s.fat),
    };
  }

  /* ══════════════════════════════════════════════════════════════
     🎯 ארוחה גמישה — טווחי מאקרו ורשימות מקורות, גרמים לכל צירוף
     ══════════════════════════════════════════════════════════════
     בארוחה גמישה (meal.mode === 'flex') המאמן קובע טווח לכל מאקרו
     (meal.flex.t = { protein: [35, 45], ... }) ורשימת מקורות לכל שורה,
     והמתאמן משלב בחופשיות. הגרמים של כל מקור נקבעים לפי הצירוף כולו:
     סלמון במקום חזה עוף מביא 18 גרם שומן, ולכן השמן יורד, עד אפס.

     הנתונים: אותו מבנה של בחירת המקור. הפריט המוביל של כל שורה נושא את
     הצירוף של המקור הראשון בכל שורה (כך גרסה ישנה של האפליקציה, וגם
     הסכומים של המאמן, רואים ארוחה שלמה ותקינה), ו-choices נשארים
     שווי ערך כמו היום. שני שדות קטנים לכל מקור: p100 = [קק"ל, חלבון,
     פחמימה, שומן] ל-100 גרם, ו-u = [[מידה, גרמים], ...]. דף המתאמן לא
     מחפש במאגר: המספרים שהמאמן אישר נוסעים בתוך התפריט.
     מקור בלי p100 מקבל אותו מהגרמים והערכים שלו; מקור שאי אפשר לגזור
     (אין גרמים בטקסט) או שהמאמן נעל — נשאר בכמות שלו, והשאר מתאזנים סביבו. */

  const FLEX_PRI = { protein: 3, carbs: 1, fat: 1 };   // חלבון הוא היעד שהכי חשוב לפגוע בו
  const FLEX_EDGE = 0.5;                                // סטייה של חצי גרם מקצה הטווח היא עיגול, לא חריגה
  /* מתחת לזה מקור יורד לאפס ולא מוצג כ"2 גרם טחינה" */
  const FLEX_MIN_G = { protein: 20, carbs: 15, fat: 3 };
  /* מידות שאפשר להגיש בהן כמות: כף, כוס, יחידה. מידה תיאורית מטבלת המאמן
     ("פרוסת פסטרמה דקה" לחזה עוף, "בינונית" לבטטה) לא נכנסת, אלא אם
     היא שם המזון עצמו ("חצי אבוקדו"). */
  const FLEX_UNIT_RE = /^(?:כף|כפית|כוס|יחידה|פרוסה|קופסה)(?:\s|$)/;
  /* יחידה שסופרים (ביצה, פרוסה, פריכית) של עד 80 גרם: רק מספרים שלמים */
  const COUNT_RE = /^(?:יחידה|פרוסה)(?:\s|$)/;
  const UNIT_PL = { 'כף': 'כפות', 'כפית': 'כפיות', 'כוס': 'כוסות', 'יחידה': 'יחידות', 'יחידה L': 'יחידות L',
    'יחידה בינונית': 'יחידות בינוניות', 'פרוסה': 'פרוסות', 'קופסה': 'קופסאות' };

  /* "1.5 כפות", "1 כף", "חצי כוס". דף המתאמן אינו מכיר את טבלת הרבים של המאמן */
  function pluralUnit(name, n) { return (+n || 0) > 1 ? (UNIT_PL[name] || name) : name; }
  /* שם קצר לאריח: בלי מצב הבישול שבסוף. השם המלא נשאר ב-aria-label וביומן */
  function shortName(name) {
    let s = String(name || '').trim(), prev;
    do { prev = s; s = s.replace(/\s+(?:אחרי בישול|לאחר בישול|מבושל(?:ת|ים|ות)?|ללא קליפה|בלי קליפה)\s*$/, '').trim(); } while (s !== prev);
    return s || String(name || '');
  }
  /* המידות שהפותר רשאי להציע למזון, מתוך המידות הביתיות שלו */
  function flexUnitsFor(name, units) {
    const nm = norm(name);
    return (units || []).filter(u => u && u.grams >= 5 && u.name !== 'גרם' &&
      (FLEX_UNIT_RE.test(u.name) || nm.startsWith(norm(u.name))))
      .map(u => [u.name, Math.round(+u.grams * 10) / 10]);
  }
  const unitsOf = s => (Array.isArray(s && s.u) ? s.u : []).filter(x => Array.isArray(x) && +x[1] > 0).map(x => ({ name: String(x[0]), grams: +x[1] }));

  /* ערכים ל-100 גרם: מהתמונה ששמורה על המקור, אחרת מהגרמים והערכים שלו.
     null = אי אפשר לדעת, והמקור יישאר בכמות שלו. */
  function p100Of(src) {
    if (!src) return null;
    if (Array.isArray(src.p100) && src.p100.length === 4 && src.p100.every(v => isFinite(+v)))
      return { calories: +src.p100[0], protein: +src.p100[1], carbs: +src.p100[2], fat: +src.p100[3] };
    const g = +src.g || qtyGrams(src.quantity);
    if (!(g > 0)) return null;
    const k = 100 / g;
    if (!((+src.calories || 0) + (+src.protein || 0) + (+src.carbs || 0) + (+src.fat || 0))) return null;
    return { calories: (+src.calories || 0) * k, protein: (+src.protein || 0) * k, carbs: (+src.carbs || 0) * k, fat: (+src.fat || 0) * k };
  }
  const p100Arr = f => [Math.round(+f.calories || 0), r1(f.protein), r1(f.carbs), Math.round((+f.fat || 0) * 100) / 100];

  /* ── טווח מאמצע ──
     ±tol% (ברירת מחדל 12), מעוגל החוצה. מעל 15 גרם — ל-5 גרם כשזה מרחיב
     את הקצה בעד 2.5 גרם; אחרת לגרם. 40 → 35–45 · 70 → 60–80 · 17.5 → 15–20.
     עיגול ל-5 תמיד היה הופך 22% מ-180 (39.6) ל-30–45. */
  function flexRange(mid, tol) {
    mid = +mid || 0; tol = (tol === undefined || tol === null || tol === '') ? 12 : +tol;
    if (!(mid > 0)) return null;
    const lo = mid * (1 - tol / 100), hi = mid * (1 + tol / 100);
    if (mid < 15) return [Math.max(0, Math.floor(lo + 1e-9)), Math.ceil(hi - 1e-9)];
    const lo5 = Math.floor(lo / 5 + 1e-9) * 5, hi5 = Math.ceil(hi / 5 - 1e-9) * 5;
    return [lo - lo5 <= 2.5 ? lo5 : Math.floor(lo + 1e-9), hi5 - hi <= 2.5 ? hi5 : Math.ceil(hi - 1e-9)];
  }
  /* % מהיום → אמצע בגרמים, ומשם טווח. split: { protein: 22, ... }, daily: { protein: 180, ... } */
  function flexMids(split, daily) {
    const out = {};
    for (const m of ROLES) if (+(split || {})[m] > 0 && +(daily || {})[m] > 0) out[m] = r1(+daily[m] * +split[m] / 100);
    return out;
  }
  function flexTargets(split, daily, tol) {
    const mids = flexMids(split, daily), t = {};
    for (const m of Object.keys(mids)) { const r = flexRange(mids[m], tol); if (r) t[m] = r; }
    return t;
  }

  /* ── הפותר ──
     t: טווחים · picks: [{ role, p: ערכים ל-100, units }] · fixed: מה שקבוע בארוחה.
     1. פתרון רציף: ריבועים פחותים משוקללים בלי שליליים, בניסיון כל תת-קבוצה
        של המקורות (עד 3, כלומר 8 מערכות של עד 3×3).
     2. מועמדים סביב הפתרון: גרמים (צעד 1/5/10), מידות ביתיות בחצאים,
        יחידות שסופרים רק בשלמים, ו-0. מתחת למנה מינימלית — רק 0.
     3. בחירה: הכי פחות חריגה מהטווחים; מבין הקרובים לאמצע — הכי הרבה מידות
        ביתיות; ואז הכי קרוב לאמצע. */
  function nnls(A, b, w, n) {
    function lsq(cols) {
      const k = cols.length;
      if (!k) return [];
      const N = Array.from({ length: k }, () => new Array(k + 1).fill(0));
      for (let i = 0; i < k; i++) {
        for (let j = 0; j < k; j++) for (let m = 0; m < A.length; m++) N[i][j] += w[m] * A[m][cols[i]] * A[m][cols[j]];
        for (let m = 0; m < A.length; m++) N[i][k] += w[m] * A[m][cols[i]] * b[m];
      }
      for (let i = 0; i < k; i++) {
        let p = i;
        for (let r = i + 1; r < k; r++) if (Math.abs(N[r][i]) > Math.abs(N[p][i])) p = r;
        if (Math.abs(N[p][i]) < 1e-12) return null;
        const tmp = N[i]; N[i] = N[p]; N[p] = tmp;
        for (let r = 0; r < k; r++) if (r !== i) { const f = N[r][i] / N[i][i]; for (let c = i; c <= k; c++) N[r][c] -= f * N[i][c]; }
      }
      return N.map((row, i) => row[k] / row[i]);
    }
    let best = null;
    for (let mask = 0; mask < (1 << n); mask++) {
      const cols = [];
      for (let j = 0; j < n; j++) if (mask & (1 << j)) cols.push(j);
      const s = lsq(cols);
      if (!s || s.some(v => v < 0)) continue;
      const x = new Array(n).fill(0);
      cols.forEach((c, i) => { x[c] = s[i]; });
      let e = 0;
      for (let m = 0; m < A.length; m++) { let v = -b[m]; for (let j = 0; j < n; j++) v += A[m][j] * x[j]; e += w[m] * v * v; }
      if (!best || e < best.e - 1e-9) best = { x, e };
    }
    return best ? best.x : new Array(n).fill(0);
  }
  function flexCands(x, pick) {
    const out = new Map();
    const min = FLEX_MIN_G[pick.role] || 1;
    x = Math.min(Math.max(+x || 0, 0), 1500);
    const units = pick.units || [];
    const count = units.filter(u => u.grams <= 80 && COUNT_RE.test(u.name));
    for (const u of count) {
      const n0 = Math.round(x / u.grams);
      for (let n = Math.max(1, n0 - 3); n <= Math.min(10, n0 + 3); n++) {
        const g = Math.round(n * u.grams);
        if (g >= min) out.set(g, { n, name: u.name });
      }
    }
    if (!out.size) {
      const step = x < 20 ? 1 : x < 250 ? 5 : 10, g0 = Math.round(x / step) * step;
      for (let k = -4; k <= 4; k++) { const g = g0 + k * step; if (g >= min) out.set(g, null); }
      for (const u of units) {
        if (count.includes(u)) continue;
        const n0 = Math.round(x / u.grams * 2) / 2;
        for (let k = -2; k <= 2; k++) {
          const n = n0 + k * 0.5, g = Math.round(n * u.grams);
          /* אותם גרמים בשתי מידות: הגדולה. "1.5 כפות" ולא "3 כפיות" */
          const had = out.get(g), hu = had && units.find(x => x.name === had.name);
          if (n >= 0.5 && n <= 6 && g >= min && !(hu && hu.grams >= u.grams)) out.set(g, { n, name: u.name });
        }
      }
    }
    out.set(0, null);
    return [...out.entries()].map(([g, unit]) => ({ g, unit }));
  }
  function unitQty(c) {
    if (!c.g) return '';
    if (!c.unit) return c.g + ' גרם';
    const n = c.unit.n === 0.5 ? 'חצי' : String(c.unit.n);
    return n + ' ' + pluralUnit(c.unit.name, c.unit.n) + ' (' + c.g + ' גרם)';
  }
  /* ta (לא חובה): הטווחים שהכמויות מכוונות אליהם, כשהם שונים מהטווחים
     המוצגים t — בארוחה עם טווחים מחושבים (flexFit) הכיוון הוא לבסיס,
     והסטטוס נבדק מול מה שהמתאמן רואה */
  function solveMeal(t, picks, fixed, ta) {
    t = t || {}; picks = picks || []; fixed = fixed || {}; ta = ta || t;
    const ranged = x => ROLES.filter(m => Array.isArray(x[m]) && x[m].length === 2 && +x[m][1] > 0);
    const rows = ranged(t);
    const mid = m => (+ta[m][0] + +ta[m][1]) / 2 || 1;
    /* מאקרו בלי מקור משלו בארוחה (צהריים בלי מקור שומן) אי אפשר לכוון:
       הוא מדווח (מתחת לטווח / מעל), אבל אינו משתתף בחישוב. בתוכנית הוא
       קיבל משקל ×0.15, וגם זה משך את החלבון לקצה העליון (45.1 מתוך 35–45). */
    const pri = m => picks.some(p => p.role === m) ? FLEX_PRI[m] : 0;
    const steer = ranged(ta).filter(m => pri(m) > 0);
    const n = picks.length;
    const A = steer.map(m => picks.map(p => (+p.p[m] || 0) / 100));
    const b = steer.map(m => mid(m) - (+fixed[m] || 0));
    const w = steer.map(m => pri(m) / (mid(m) * mid(m)));
    const x0 = n ? nnls(A, b, w, n) : [];
    const grids = picks.map((p, j) => flexCands(x0[j], p));
    /* כל הצירופים במערכים שטוחים: התרומה של כל מועמד מחושבת פעם אחת */
    const S = steer.length;
    const contrib = grids.map((gr, j) => gr.map(c => steer.map(m => (+picks[j].p[m] || 0) * c.g / 100)));
    const base = steer.map(m => +fixed[m] || 0);
    const lo = steer.map(m => +ta[m][0]), hi = steer.map(m => +ta[m][1]), md = steer.map(mid), pw = steer.map(pri);
    let total = 1;
    grids.forEach(gr => { total *= gr.length; });
    const pen = new Float64Array(total), dev = new Float64Array(total), hh = new Uint8Array(total);
    const idx = new Array(n).fill(0), v = new Array(S);
    for (let q = 0; q < total; q++) {
      let r = q, h = 0;
      for (let j = 0; j < n; j++) { idx[j] = r % grids[j].length; r = Math.floor(r / grids[j].length); if (grids[j][idx[j]].unit) h++; }
      let pe = 0, de = 0;
      for (let k = 0; k < S; k++) {
        let x = base[k];
        for (let j = 0; j < n; j++) x += contrib[j][idx[j]][k];
        pe += pw[k] * Math.max(0, lo[k] - FLEX_EDGE - x, x - hi[k] - FLEX_EDGE) / md[k];
        de += pw[k] * Math.pow((x - md[k]) / md[k], 2);
      }
      pen[q] = pe; dev[q] = de; hh[q] = h;
    }
    /* הכי פחות חריגה; מבין אלה, כל מה שקרוב לאמצע כמו הטוב ביותר (0.004);
       מביניהם הכי הרבה מידות ביתיות, ואז הכי קרוב לאמצע */
    let minPen = Infinity, minDev = Infinity, best = 0;
    for (let q = 0; q < total; q++) if (pen[q] < minPen) minPen = pen[q];
    for (let q = 0; q < total; q++) if (pen[q] <= minPen + 1e-9 && dev[q] < minDev) minDev = dev[q];
    let bh = -1, bd = Infinity;
    for (let q = 0; q < total; q++) {
      if (pen[q] > minPen + 1e-9 || dev[q] > minDev + 0.004) continue;
      if (hh[q] > bh || (hh[q] === bh && dev[q] < bd - 1e-12)) { bh = hh[q]; bd = dev[q]; best = q; }
    }
    const pickC = [];
    for (let j = 0, r = best; j < n; j++) { pickC.push(grids[j][r % grids[j].length]); r = Math.floor(r / grids[j].length); }
    /* הערכים נגזרים מהגרמים המעוגלים — מה שמוצג הוא מה שנאכל */
    const items = picks.map((p, j) => {
      const c = pickC[j];
      return Object.assign({ g: c.g, unit: c.unit, quantity: unitQty(c), zero: !c.g }, macrosFor(p.p, c.g));
    });
    const tot = { calories: Math.round(+fixed.calories || 0), protein: +fixed.protein || 0, carbs: +fixed.carbs || 0, fat: +fixed.fat || 0 };
    items.forEach(it => { tot.calories += it.calories; tot.protein += it.protein; tot.carbs += it.carbs; tot.fat += it.fat; });
    ['protein', 'carbs', 'fat'].forEach(m => { tot[m] = r1(tot[m]); });
    const status = {};
    for (const m of rows) status[m] = tot[m] < +t[m][0] - FLEX_EDGE ? 'low' : tot[m] > +t[m][1] + FLEX_EDGE ? 'high' : 'ok';
    return { items, total: tot, status, ok: rows.every(m => status[m] === 'ok'), x0 };
  }

  /* ── השורות של ארוחה גמישה ──
     שורה = הפריט המוביל של המאקרו (role + p100 שהעורך הטביע), ועליו המקורות.
     כל השאר — סלט, פרי — קבועים: נספרים בסכום ולא מחושבים. */
  function flexRows(meal) {
    const items = (meal && meal.items) || [];
    const used = new Set(), rows = [];
    for (const role of ROLES) {
      let ii = items.findIndex((it, i) => !used.has(i) && it && it.role === role && (Array.isArray(it.p100) || hasChoices(it)));
      if (ii < 0) { const li = leadItemIdx(items, role); ii = li >= 0 && !used.has(li) ? li : -1; }
      if (ii < 0) continue;
      used.add(ii);
      const item = items[ii];
      const srcs = [item].concat((Array.isArray(item.choices) ? item.choices : []).filter(c => c && String(c.food || '').trim()));
      rows.push({ role, ii, item, srcs });
    }
    const extras = [];
    items.forEach((it, i) => { if (!used.has(i) && it && String(it.food || '').trim()) extras.push({ ii: i, item: it }); });
    return { rows, extras, t: (meal && meal.flex && meal.flex.t) || {} };
  }
  const isFlex = meal => !!(meal && meal.mode === 'flex' && meal.flex && meal.flex.t);

  /* picks: { protein: k, carbs: k, fat: k } — המיקום ברשימת השורה (ברירת מחדל 0).
     התוצאה נשמרת לפי הארוחה, הבחירה, הטווחים והמקורות: בדף המתאמן אותו
     צירוף נפתר פעם אחת גם כשהמסך מצויר שוב ושוב. */
  const _flexMemo = typeof WeakMap === 'function' ? new WeakMap() : null;
  function flexSolve(meal, picks) {
    const fr = flexRows(meal);
    const pk = fr.rows.map(r => Math.min(Math.max(0, +((picks || {})[r.role]) || 0), r.srcs.length - 1));
    /* טווחים שחושבו (flexFit): הכמויות מכוונות לבסיס t0 */
    const f = (meal && meal.flex) || {};
    const ta = f.t0 && f.fit === JSON.stringify(fr.t) ? f.t0 : null, aim = ta || fr.t;
    const sig = JSON.stringify([pk, fr.t, ta, fr.rows.map(r => r.srcs.map(s => [s.food, s.p100, s.u, s.lock ? 1 : 0, s.quantity, s.calories, s.protein, s.carbs, s.fat])),
      fr.extras.map(e => [e.item.calories, e.item.protein, e.item.carbs, e.item.fat])]);
    let memo = _flexMemo ? _flexMemo.get(meal) : null;
    if (memo && memo.has(sig)) return memo.get(sig);
    const fixed = { calories: 0, protein: 0, carbs: 0, fat: 0 };
    const add = s => { fixed.calories += +s.calories || 0; fixed.protein += +s.protein || 0; fixed.carbs += +s.carbs || 0; fixed.fat += +s.fat || 0; };
    fr.extras.forEach(e => add(e.item));
    const solved = [], out = [];
    fr.rows.forEach((r, i) => {
      const s = r.srcs[pk[i]], p = p100Of(s);
      const row = { role: r.role, ii: r.ii, k: pk[i], food: s.food, n: r.srcs.length };
      /* נעול / בלי ערכים / מאקרו בלי טווח: נשאר בכמות השמורה */
      if (!p || (s.lock && pk[i] > 0) || !Array.isArray(aim[r.role])) {
        add(s);
        Object.assign(row, { g: +s.g || qtyGrams(s.quantity) || 0, quantity: s.quantity || '', zero: false, fixed: true,
          calories: Math.round(+s.calories || 0), protein: r1(s.protein), carbs: r1(s.carbs), fat: r1(s.fat) });
      } else solved.push({ i, pick: { role: r.role, p, units: unitsOf(s) } });
      out.push(row);
    });
    const res = solveMeal(fr.t, solved.map(x => x.pick), fixed, ta || undefined);
    solved.forEach((x, j) => Object.assign(out[x.i], res.items[j]));
    const result = { rows: out, extras: fr.extras.map(e => ({ ii: e.ii, food: e.item.food, quantity: e.item.quantity || '',
      calories: Math.round(+e.item.calories || 0), protein: r1(e.item.protein), carbs: r1(e.item.carbs), fat: r1(e.item.fat) })),
      total: res.total, status: res.status, ok: res.ok, t: fr.t };
    if (_flexMemo) { if (!memo) { memo = new Map(); _flexMemo.set(meal, memo); } if (memo.size > 200) memo.clear(); memo.set(sig, result); }
    return result;
  }

  /* כל הצירופים (עד 4×4×4): אילו מהם לא נכנסים לטווחים. המאמן רואה את
     זה בעורך לפני שהמתאמן נתקל בזה. */
  function eachCombo(fr, fn) {
    (function rec(i, picks) {
      if (i === fr.rows.length) { fn(picks); return; }
      for (let k = 0; k < fr.rows[i].srcs.length; k++) rec(i + 1, Object.assign({}, picks, { [fr.rows[i].role]: k }));
    })(0, {});
  }
  function flexAudit(meal) {
    const fr = flexRows(meal), bad = [];
    let n = 0;
    eachCombo(fr, picks => {
      n++;
      const r = flexSolve(meal, picks);
      if (!r.ok) bad.push({ picks: Object.assign({}, picks), names: r.rows.map(x => x.food), status: r.status, total: r.total });
    });
    return { n, bad, t: fr.t };
  }

  /* ── טווחים מחושבים: המינימום והמקסימום של כל הצירופים ──
     הבסיס (flex.t0) הוא מה שהמאמן, הסוכן או ה-% מהיום קבעו, והכמויות של
     כל צירוף מכוונות אליו. הטווח שהמתאמן רואה (flex.t) הוא מה שיצא בפועל:
     מהצירוף הנמוך ביותר ועד הגבוה ביותר, מעוגל החוצה לגרם. כך אף צירוף
     לא חורג, והמאמן לא מתאים ידנית. הכיוון נשאר בבסיס, ולכן אין צורך
     לחזור על החישוב: הצירופים לא זזים כשהטווח המוצג משתנה.
     flex.fit = הטווחים שהחישוב הזה כתב. טווח ששונה בכל דרך אחרת (ה-% חושב
     מחדש, ארוחה מלפני השינוי, בדיקה) הופך לבסיס החדש. */
  const cloneT = t => { const o = {}; for (const m of ROLES) if (Array.isArray((t || {})[m])) o[m] = [+t[m][0], +t[m][1]]; return o; };
  /* עותק של הבסיס, לעריכה: המאמן מקליד טווח מעל הבסיס, לא מעל ההרחבה */
  function flexBase(meal) {
    const f = (meal && meal.flex) || {};
    return cloneT(f.t0 && f.fit === JSON.stringify(f.t) ? f.t0 : f.t);
  }
  const _fitMemo = typeof WeakMap === 'function' ? new WeakMap() : null;
  function flexFit(meal) {
    if (!isFlex(meal)) return null;
    const f = meal.flex;
    f.t0 = flexBase(meal);
    const fr = flexRows(meal);
    /* הכמויות השמורות משנות את התוצאה רק במקור בלי p100, נעול, או בשורה בלי טווח */
    const sig = JSON.stringify([f.t0, fr.rows.map(r => r.srcs.map(s => (Array.isArray(s.p100) && !s.lock && f.t0[r.role])
      ? [s.food, s.p100, s.u] : [s.food, s.p100, s.u, s.lock ? 1 : 0, s.quantity, s.calories, s.protein, s.carbs, s.fat])),
      fr.extras.map(e => [e.item.calories, e.item.protein, e.item.carbs, e.item.fat])]);
    if (_fitMemo && _fitMemo.get(meal) === sig && f.fit === JSON.stringify(f.t)) return f.t;
    /* בזמן החישוב t = t0, ולכן כל צירוף נפתר מול הבסיס */
    f.t = cloneT(f.t0); f.fit = JSON.stringify(f.t);
    const lo = {}, hi = {};
    if (fr.rows.length) eachCombo(fr, picks => {
      const tot = flexSolve(meal, picks).total;
      for (const m of Object.keys(f.t0)) {
        const v = +tot[m] || 0;
        if (!(m in lo) || v < lo[m]) lo[m] = v;
        if (!(m in hi) || v > hi[m]) hi[m] = v;
      }
    });
    const t = {};
    for (const m of Object.keys(f.t0)) {
      if (!(m in lo)) { t[m] = f.t0[m].slice(); continue; }
      const a = Math.max(0, Math.floor(lo[m] + 1e-9)), b = Math.ceil(hi[m] - 1e-9);
      t[m] = [a, Math.max(b, a + 1)];   // "61–61" אינו טווח
    }
    f.t = t; f.fit = JSON.stringify(t);
    if (_fitMemo) _fitMemo.set(meal, sig);
    return t;
  }

  /* שורות היומן: מקור שנפתר ל-0 לא נרשם; הקבועים נרשמים כמו היום */
  function flexLogRows(meal, picks) {
    const r = flexSolve(meal, picks), out = [];
    r.rows.forEach(x => { if (x.g > 0 || (x.fixed && (x.calories || x.protein))) out.push({ food_name: x.food, grams: Math.round(x.g || 0) || 100,
      calories: Math.round(x.calories), protein: r1(x.protein), carbs: r1(x.carbs), fat: r1(x.fat) }); });
    r.extras.forEach(e => out.push({ food_name: e.food, grams: Math.round(qtyGrams(e.quantity) || parseFloat(e.quantity) || 100),
      calories: Math.round(e.calories), protein: r1(e.protein), carbs: r1(e.carbs), fat: r1(e.fat) }));
    return out;
  }

  /* ── צד המאמן: הטבעה, צירוף ברירת המחדל, והמרה ──
     lookup(name) → { food, units, plural } או null (srcLookup של העורך). */
  function flexStamp(meal, lookup) {
    for (const r of flexRows(meal).rows) {
      r.item.role = r.role;
      r.srcs.forEach(s => {
        const fd = typeof lookup === 'function' ? lookup(s.food) : null;
        if (fd && fd.food) {
          s.p100 = p100Arr(fd.food);
          const u = flexUnitsFor(fd.food.name || s.food, fd.units);
          if (u.length) s.u = u; else delete s.u;
        } else if (!Array.isArray(s.p100)) {
          const p = p100Of(s);
          if (p) s.p100 = p100Arr(p);
        }
      });
    }
  }
  /* הצירוף של המקור הראשון בכל שורה נכתב לפריטים המובילים, ומשם המקורות
     השקולים נבנים מחדש (syncChoices) — זה מה שגרסה ישנה מציגה. */
  function flexApplyDefault(meal, lookup) {
    if (!isFlex(meal)) return null;
    flexStamp(meal, lookup);
    flexFit(meal);
    const res = flexSolve(meal, {});
    res.rows.forEach(x => {
      if (x.fixed) return;
      const it = meal.items[x.ii];
      it.quantity = x.g ? x.quantity : '0 גרם';
      it.calories = x.calories; it.protein = x.protein; it.carbs = x.carbs; it.fat = x.fat;
      delete it._unit; delete it._qty;
      syncChoices(it, lookup);
    });
    flexStamp(meal, lookup);
    return res;
  }
  /* ארוחה רגילה → גמישה. הטווחים מהסכומים של הארוחה עצמה (±tol), המקורות
     הקיימים הם השורות, והאופציות המלאות הופכות לאריחים: המזון המוביל של כל
     מאקרו בכל אופציה נכנס כמקור לשורה שלו (עד 4). */
  function flexFromMeal(meal, tol, lookup, kType) {
    if (!meal || isFlex(meal)) return meal;
    const items = meal.items || [];
    const lead = {};
    for (const role of ROLES) { const li = leadItemIdx(items, role); if (li >= 0) lead[role] = li; }
    for (const v of (Array.isArray(meal.variants) ? meal.variants : [])) {
      for (const role of ROLES) {
        if (!(role in lead)) continue;
        const it = items[lead[role]], vi = leadItemIdx(v.items || [], role);
        if (vi < 0) continue;
        for (const s of sources(v.items[vi])) {
          if (sources(it).length >= MAX_SOURCES) break;
          if (sources(it).some(x => norm(x.food) === norm(s.food))) continue;
          if (kosherClash(items, s.food, kType, lead[role])) continue;
          const fd = typeof lookup === 'function' ? lookup(s.food) : null;
          const c = fd && fd.food ? buildChoice(it, fd.food, role, fd.units, fd.plural) : null;
          const nc = c || { food: s.food, quantity: s.quantity || '', g: Math.round(+s.g || qtyGrams(s.quantity) || 0),
            calories: +s.calories || 0, protein: +s.protein || 0, carbs: +s.carbs || 0, fat: +s.fat || 0 };
          if (!hasChoices(it)) it.eq = +it[role] || 0;
          it.role = role;
          it.choices = (it.choices || []).filter(x => x && String(x.food || '').trim()).concat([nc]);
        }
      }
    }
    const sum = m => items.reduce((a, it) => a + (+(it || {})[m] || 0), 0);
    const t = {};
    for (const role of Object.keys(lead)) { const r = flexRange(sum(role), tol); if (r) t[role] = r; }
    for (const role of Object.keys(lead)) items[lead[role]].role = role;
    meal.mode = 'flex';
    meal.flex = { t, tol: (tol === undefined || tol === null) ? 12 : +tol };
    delete meal.variants;
    flexApplyDefault(meal, lookup);
    return meal;
  }

  const api = {
    ROLES, ROLE_HE, ROLE_MIN, MAX_SOURCES, UNIT_TOL,
    norm, dominantMacro, roleOf, fitsRole, gramsInText, sources, hasChoices,
    qtyGrams, roundGrams, householdQty, macrosFor, buildChoice, syncChoices,
    isSourceOf, leadItemIdx, mealKosherTypes, kosherClash,
    prefKey, pickIndex, pickFromLogs, logRow,
    FLEX_MIN_G, pluralUnit, shortName, flexUnitsFor, p100Of, flexRange, flexMids, flexTargets,
    solveMeal, flexRows, isFlex, flexSolve, flexAudit, flexBase, flexFit, flexLogRows, flexStamp, flexApplyDefault, flexFromMeal,
  };
  if (typeof window !== 'undefined') window.MC = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
