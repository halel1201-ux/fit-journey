/* ══ 📋 רשימת בדיקות הדם של המאמן — משותף למאמן (coach.html) ולמתאמן (dashboard.html) ══
   לכל מאמן עותק משלו של רשימת הבדיקות. אין לו שורה בטבלה
   coach_blood_panels — הוא והמתאמנים שלו רואים את רשימת ברירת המחדל
   שכאן. "חזרה לברירת המחדל" מוחקת את השורה, כך ששינוי עתידי בברירת
   המחדל מגיע לכל מי שלא ערך.
   הרשימה עצמה היא הנוסח של הלל מילה במילה. לא מתרגמים ולא מקצרים:
   בדיקה בפקודת test נועלת אותה (sha256 של הצורה הקנונית).
   כאן רק נתונים, בדיקת תקינות וקריאה/כתיבה למסד. הציור לתמונה ול-PDF:
   doc-image.js. הטבלה והמדיניות: supabase/migrations/2026-12-14b_coach_blood_panels.sql
   שום דבר כאן לא נוגע ב-document בזמן הטעינה: הבדיקות טוענות את הקובץ
   בלי דפדפן. */
(function () {
  const TABLE = 'coach_blood_panels';
  const TITLE = 'רשימת בדיקות דם למתאמנים';
  /* נוסח זמני, עד שהלל יאשר נוסח משלו */
  const DISCLAIMER = 'הרשימה היא המלצה כללית ואינה ייעוץ רפואי. המאמן אינו רופא. את הבדיקות קובעים ומפרשים יחד עם רופא המשפחה.';

  /* מגבלות: מספיק לכל רשימה אמיתית. 80 בדיקות של 100 תווים נכנסות
     בפחות מעשרה עמודים (DocImage חותך אחרי עשרה, ואז כותב בעמוד
     האחרון "הרשימה המלאה באפליקציה"). המסד מגביל את השורה ל-20,000
     בתים; עברית היא שני בתים לתו, ולכן לפני שמירה בודקים גם את
     הגודל בבתים (MAX_BYTES, עם מרווח לרווחים שהמסד מוסיף ל-JSON). */
  const LIMITS = { title: 80, section: 60, item: 100, sections: 15, perSection: 40, total: 80 };
  const MAX_BYTES = 19000;
  const TOO_BIG = 'הרשימה ארוכה מדי לשמירה — קצר כמה שורות';

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(k => deepFreeze(o[k]));
    }
    return o;
  }

  /* הנוסח של הלל, מילה במילה (המקף ב-CBC הוא U+2013) */
  const DEFAULT = deepFreeze({
    v: 1,
    title: TITLE,
    sections: [
      { title: 'בדיקות כלליות',
        items: [
          'CBC – ספירת דם מלאה',
          'Ferritin',
          'Vitamin B12',
          'Vitamin D',
          'Glucose',
          'HbA1c',
        ] },
      { title: 'תפקודי כבד',
        items: [
          'ALT (GPT)',
          'AST (GOT)',
          'GGT',
          'Bilirubin',
        ] },
      { title: 'תפקודי כליות ואלקטרוליטים',
        items: [
          'Creatinine',
          'eGFR',
          'Urea',
          'Sodium',
          'Potassium',
        ] },
      { title: 'פרופיל שומנים',
        items: [
          'Total Cholesterol',
          'HDL',
          'LDL',
          'Triglycerides',
        ] },
      { title: 'תפקודי בלוטת התריס',
        items: [
          'TSH',
          'Free T4',
          'Free T3',
        ] },
      { title: 'פרופיל הורמונלי',
        items: [
          'Total Testosterone',
          'SHBG',
          'Albumin',
          'LH',
          'FSH',
          'Estradiol (E2)',
          'Prolactin',
          'Progesterone (לנשים ולמשתמשים בסטרואידים, לפי צורך)',
          'DHEA-S (לנשים בלבד, בבירור עודף אנדרוגנים)',
        ] },
      { title: 'בדיקות נוספות',
        items: [
          'CPK / CK',
          'IGF-1 (למשתמשים בהורמון גדילה)',
          'ApoB (למשתמשים בסטרואידים)',
          'Cystatin C (למשתמשים בסטרואידים, לפי צורך)',
          'PSA (לגברים המשתמשים בסטרואידים, בהתאם לגיל ולגורמי סיכון)',
        ] },
    ],
  });

  function clone(p) { return JSON.parse(JSON.stringify(p)); }

  /* צורה קנונית אחת לטקסט: להשוואה לברירת המחדל ולנעילת הנוסח בבדיקות */
  function canonical(p) {
    if (!p || !Array.isArray(p.sections)) return '';
    return [p.title, ...p.sections.flatMap(s => ['## ' + s.title, ...(s.items || []).map(i => '- ' + i)])].join('\n');
  }

  /* מנקה מחרוזת אחת: רווחים ושורות חדשות הופכים לרווח אחד, וחיתוך
     לפי תווים שלמים (Array.from), כדי לא לחצות אמוג'י באמצע */
  function clean(s, max) {
    if (typeof s !== 'string' && typeof s !== 'number') return '';
    const t = String(s).replace(/\s+/g, ' ').trim();
    const chars = Array.from(t);
    return chars.length > max ? chars.slice(0, max).join('').trim() : t;
  }

  /* מה שמגיע מהמסד או מהעורך עובר כאן לפני כל שימוש. מחזיר רשימה
     נקייה, או null כשלא נשאר בה אף פריט */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sections)) return null;
    const title = clean(raw.title, LIMITS.title) || TITLE;
    const sections = [];
    let total = 0;
    for (const s of raw.sections) {
      if (sections.length >= LIMITS.sections || total >= LIMITS.total) break;
      if (!s || typeof s !== 'object' || !Array.isArray(s.items)) continue;
      const items = [];
      for (const it of s.items) {
        if (items.length >= LIMITS.perSection || total >= LIMITS.total) break;
        const c = clean(it, LIMITS.item);
        if (c) { items.push(c); total++; }
      }
      if (items.length) sections.push({ title: clean(s.title, LIMITS.section), items });
    }
    if (!sections.length) return null;
    return { v: 1, title, sections };
  }

  function isDefault(p) { return canonical(p) === canonical(DEFAULT); }

  /* גודל הרשימה בבתים (UTF-8), כמו שהמסד סופר. TextEncoder קיים בכל
     דפדפן; החישוב הידני הוא רק לסביבה בלעדיו */
  function byteSize(p) {
    const s = JSON.stringify(p == null ? null : p);
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
    let n = 0;
    for (const ch of s) {
      const c = ch.codePointAt(0);
      n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    }
    return n;
  }

  function countItems(p) {
    return (p && Array.isArray(p.sections)) ? p.sections.reduce((n, s) => n + (s.items || []).length, 0) : 0;
  }

  /* בעורך כל חלק הוא תיבת טקסט אחת: שורה = בדיקה */
  function itemsToText(items) { return (items || []).join('\n'); }
  function textToItems(text) {
    return String(text == null ? '' : text).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  }

  /* "Progesterone (לנשים ...)" → שם + הערה. מפרידים רק כשבסוגריים
     בסוף יש אות עברית: "ALT (GPT)" ו-"Estradiol (E2)" הם שם הבדיקה,
     לא הערה. ההערה שומרת את הסוגריים, כך שהחיבור חזרה לא מאבד דבר. */
  const NOTE_RE = /^(.*\S)\s+(\([^()]*[֐-׿][^()]*\))$/;
  function splitNote(text) {
    const s = String(text == null ? '' : text);
    const m = s.match(NOTE_RE);
    return m ? { name: m[1], note: m[2] } : { name: s, note: '' };
  }

  function validHex(c) {
    const s = String(c || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s;
    if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + s.slice(1).split('').map(x => x + x).join('');
    return null;
  }

  /* רשימה → מסמך ש-DocImage יודע לצייר. פונקציה טהורה.
     כהה כמו דוח השקילה, בצבע של המאמן. צבע כהה מדי (כחול נייבי)
     מובהר אצל DocImage.readableOn, אחרת הכותרות לא נקראות על השחור. */
  function toSpec(panel, brand, opts) {
    const p = normalize(panel) || DEFAULT;
    const b = brand || {};
    const o = opts || {};
    const color = validHex(b.brand_color) || '#FF6B00';
    const DI = (typeof window !== 'undefined' && window.DocImage) || null;
    const accent = DI && DI.readableOn ? DI.readableOn(color) : color;
    const app = String(b.app_name || '').trim() || 'Fit Journey';
    const name = String(b.name || '').trim();
    const blocks = [];
    let total = 0;
    p.sections.forEach(s => {
      /* כותרת חלק לא נשארת לבד בתחתית עמודה: keepNext */
      if (s.title) blocks.push({ t: 'section', text: s.title, keepNext: true });
      s.items.forEach(it => {
        const sp = splitNote(it);
        blocks.push({ t: 'item', text: sp.name, note: sp.note });
        total++;
      });
    });
    return {
      width: 1240,
      page: 'a4',
      columns: total > 14 ? 2 : 1,
      theme: { bg: '#0a0a0a', fg: '#f2f2f2', muted: '#9a9a9a', accent },
      header: {
        logoUrl: String(b.logo_url || '').trim() || 'icon-512.png',
        /* שם האפליקציה ושם המאמן. כשהם זהים — פעם אחת */
        kicker: app + (name && name !== app ? ' · ' + name : ''),
        title: p.title,
      },
      blocks,
      footer: {
        note: DISCLAIMER,
        left: 'הופק מ-' + app + (o.dateText ? ' · ' + o.dateText : ''),
        pageNumbers: true,
      },
    };
  }

  /* הרשימה של מאמן מסוים → { panel, custom, error }. אין מייל, אין
     שורה או שורה פגומה: ברירת המחדל, בלי שגיאה. תקלה בטעינה (שגיאה
     מהמסד או רשת): גם ברירת המחדל, אבל עם error — "לא הצלחתי לטעון"
     אינו "המאמן לא ערך". העורך לא נפתח עליה (שמירה הייתה דורסת את
     הרשימה האמיתית), והמתאמן מנסה שוב בכניסה הבאה. */
  async function fetchPanel(sb, coachEmail) {
    const fallback = error => ({ panel: clone(DEFAULT), custom: false, error: error || null });
    if (!sb || !coachEmail) return fallback();
    try {
      const { data, error } = await sb.from(TABLE).select('panel').eq('coach_email', coachEmail).maybeSingle();
      if (error) return fallback(error);
      if (!data) return fallback();
      const p = normalize(data.panel);
      return p ? { panel: p, custom: true, error: null } : fallback();
    } catch (e) { return fallback(e || new Error('fetch failed')); }
  }

  /* תמיד השורה של המאמן המחובר — המדיניות במסד מאפשרת רק אותה */
  async function save(sb, coachEmail, panel) {
    const p = normalize(panel);
    if (!p) return { error: { message: 'הרשימה ריקה' } };
    if (byteSize(p) > MAX_BYTES) return { error: { message: TOO_BIG, code: 'too_big' } };
    if (!sb || !coachEmail) return { error: { message: 'לא מחובר' } };
    try {
      const { error } = await sb.from(TABLE).upsert(
        { coach_email: coachEmail, panel: p, updated_at: new Date().toISOString() },
        { onConflict: 'coach_email' });
      return { error: error || null, panel: p };
    } catch (e) { return { error: e }; }
  }

  async function reset(sb, coachEmail) {
    if (!sb || !coachEmail) return { error: { message: 'לא מחובר' } };
    try {
      const { error } = await sb.from(TABLE).delete().eq('coach_email', coachEmail);
      return { error: error || null };
    } catch (e) { return { error: e }; }
  }

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  /* אותו כלל כיוון כמו בתמונה (DocImage.dirOf): בלי אות עברית — משמאל
     לימין, כך ש-"ALT (GPT)" לא מוצג עם סוגריים הפוכים */
  const dirAttr = s => (/[֐-׿]/.test(s) ? 'rtl' : 'ltr');

  /* הרשימה כ-HTML לתצוגה במסך (לשונית בדיקות דם). כל טקסט עובר
     escape: הרשימה נכתבת בידי מאמן ומוצגת אצל המתאמנים שלו. */
  function listHtml(panel) {
    const p = normalize(panel) || DEFAULT;
    return p.sections.map(s =>
      '<div style="margin:0 0 14px;">' +
        (s.title ? '<div style="font-weight:900;font-size:0.88rem;color:var(--orange,#FF6B00);padding-bottom:5px;margin-bottom:8px;' +
          'border-bottom:1px solid rgba(var(--orange-rgb,255,107,0),0.3);">' + esc(s.title) + '</div>' : '') +
        '<ul style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px;">' +
        s.items.map(it => {
          const sp = splitNote(it);
          return '<li style="display:flex;gap:9px;align-items:flex-start;line-height:1.45;">' +
            '<span aria-hidden="true" style="flex:none;width:6px;height:6px;border-radius:50%;margin-top:0.5em;background:var(--orange,#FF6B00);"></span>' +
            '<span style="min-width:0;">' +
              '<b dir="' + dirAttr(sp.name) + '" style="display:block;font-size:0.88rem;color:#fff;text-align:right;">' + esc(sp.name) + '</b>' +
              (sp.note ? '<span dir="rtl" style="display:block;font-size:0.76rem;color:#9a9a9a;">' + esc(sp.note) + '</span>' : '') +
            '</span></li>';
        }).join('') +
        '</ul></div>').join('');
  }

  /* רשימה → תמונה ו-PDF → תצוגה לפני שיתוף. o = { panel, brand, toast,
     upload, onSendChat }. לחיצה כפולה בזמן הציור לא פותחת שני חלונות,
     ואומרת שהמסמך בדרך. _busy משתחרר תמיד ב-finally. */
  let _busy = false;
  async function openDoc(o) {
    o = o || {};
    const toast = typeof o.toast === 'function' ? o.toast : () => {};
    const DI = window.DocImage;
    if (!DI || !DI.render || !DI.openPreview) { toast('לא הצלחתי להכין את המסמך, נסה שוב'); return false; }
    if (_busy) { toast('המסמך כבר בהכנה…'); return false; }
    _busy = true;
    try {
      const p = normalize(o.panel) || clone(DEFAULT);
      toast('מכין מסמך…');
      const dateText = o.dateText || new Date().toLocaleDateString('he-IL');
      const out = await DI.render(toSpec(p, o.brand || {}, { dateText }));
      DI.openPreview({ title: p.title, pages: out.pages, pdf: out.pdf, baseName: 'blood-tests',
        toast, upload: o.upload, onSendChat: o.onSendChat });
      return true;
    } catch (e) {
      toast('לא הצלחתי להכין את המסמך, נסה שוב');
      return false;
    } finally { _busy = false; }
  }

  window.BloodPanel = {
    TITLE, DEFAULT, DISCLAIMER, LIMITS, MAX_BYTES, TOO_BIG,
    clone, canonical, normalize, isDefault, byteSize, countItems, itemsToText, textToItems, splitNote,
    toSpec, fetch: fetchPanel, save, reset, listHtml, openDoc,
  };
})();
