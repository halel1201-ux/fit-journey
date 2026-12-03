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

  const api = {
    ROLES, ROLE_HE, ROLE_MIN, MAX_SOURCES, UNIT_TOL,
    norm, dominantMacro, roleOf, fitsRole, gramsInText, sources, hasChoices,
    qtyGrams, roundGrams, householdQty, macrosFor, buildChoice, syncChoices,
    isSourceOf, leadItemIdx, mealKosherTypes, kosherClash,
    prefKey, pickIndex, pickFromLogs, logRow,
  };
  if (typeof window !== 'undefined') window.MC = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
