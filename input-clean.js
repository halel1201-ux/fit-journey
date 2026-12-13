/* ── ניקוי מייל וטלפון שמודבקים — משותף למאמן, לאדמין ולהתחברות ──
   טלפון שמועתק מוואטסאפ או מאנשי הקשר מגיע עם סימני כיוון נסתרים
   (U+202A/U+202C, U+200E), עם קידומת ‎+972, עם מקף מיוחד (U+2011) או עם
   רווח קשיח. בעין זה נראה אותו דבר, אבל לא למחשב. הטלפון נשמר כסיסמה
   שגויה, ומייל מוואטסאפ נשמר עם תו נסתר. הקלדה ידנית עבדה, ולכן נראה
   ש"ההדבקה לא נקלטת" (13/12/2026).

   window.fjClean.email / phone / text / isPhoneLike — לשימוש בקוד.
   בנוסף: הדבקה לשדה type="email", type="tel" או לשדה עם data-clean
   ("email" / "phone") מנוקה כבר ברגע ההדבקה, כך שרואים מה באמת יישמר. */
(function () {
  const HIDDEN = /[­᠎​-‏‪-‮⁠-⁤⁦-⁩﻿]/g;
  const SPACES = /[  -   　]/g;
  const DASHES = /[‐-―−﹘﹣－]/g;

  function text(s) {
    return String(s == null ? '' : s).replace(HIDDEN, '').replace(SPACES, ' ').replace(DASHES, '-').trim();
  }
  function email(s) {
    return text(s).replace(/^mailto:/i, '').replace(/\s+/g, '').toLowerCase();
  }
  /* נראה כמו טלפון: ספרות, רווחים, מקפים, סוגריים ונקודות, + רק בהתחלה,
     ולפחות 6 ספרות. סיסמה חופשית (עם אותיות) לא נוגעים בה. */
  function isPhoneLike(s) {
    const t = text(s);
    return /^\+?[\d\s().-]+$/.test(t) && t.replace(/\D/g, '').length >= 6;
  }
  /* טלפון → ספרות בלבד, בפורמט הישראלי שמקלידים (‎+972 50… → 050…).
     הקידומת מוסרת רק כשברור שזו קידומת: + או 00 לפניה, או 12 ספרות
     שמתחילות ב-972 (כך נראה נייד ישראלי עם קידומת בלי +). */
  function phone(s) {
    const t = text(s);
    if (!isPhoneLike(t)) return t;
    let d = t.replace(/\D/g, '');
    const intl = /^(\+|00)/.test(t);
    if (intl && d.startsWith('00')) d = d.slice(2);
    if ((intl || d.length === 12) && d.startsWith('972')) {
      d = d.slice(3);
      if (!d.startsWith('0')) d = '0' + d;
    }
    return d;
  }

  window.fjClean = { text, email, phone, isPhoneLike };

  function kindOf(el) {
    if (!el || el.tagName !== 'INPUT') return null;
    const k = el.getAttribute('data-clean');
    if (k) return k;
    if (el.type === 'email') return 'email';
    if (el.type === 'tel') return 'phone';
    return null;
  }

  document.addEventListener('paste', function (e) {
    const el = e.target, kind = kindOf(el);
    if (!kind || !e.clipboardData) return;
    const raw = e.clipboardData.getData('text/plain');
    if (!raw) return;
    const clean = kind === 'email' ? email(raw)
                : kind === 'phone' ? phone(raw)
                : text(raw);
    if (clean === raw) return;           // אין מה לנקות — ההדבקה הרגילה של הדפדפן
    e.preventDefault();
    /* insertText שומר על ביטול (Ctrl+Z) ומפעיל את אירוע input כמו הקלדה.
       בשדה email אין בחירת טקסט, ושם (או בדפדפן שלא תומך) מחליפים את כל הערך. */
    let ok = false;
    try { ok = document.execCommand('insertText', false, clean); } catch (_) { ok = false; }
    if (!ok) {
      el.value = clean;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, true);
})();
