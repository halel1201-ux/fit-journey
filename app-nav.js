/* ══ 🧭 הניווט של אפליקציית המתאמן (dashboard.html) ══
   סרגל אחד צף עם חמש לשוניות: בית, אימונים, תזונה, התקדמות ופרופיל.
   מצב הניווט הוא { nav, sub, back }: הלשונית, מסך המשנה (או המקטע של
   "התקדמות") והלשונית שאליה חוזרים מכפתור "חזרה".

   כאן רק ההחלטות שאפשר לקבל בלי הדף: לאן עוברים, איזה מסך ואיזו כותרת
   מוצגים, צבע הטקסט על צבע המותג, האימון הבא, החידוש, הברכה והנקודה
   האדומה בפרופיל. הדף עושה את השאר.

   שום דבר כאן לא נוגע ב-document, ב-localStorage או ב-navigator: הבדיקות
   טוענות את הקובץ בלי דפדפן. */
(function () {
  const TABS = Object.freeze(['home', 'workouts', 'nutrition', 'progress', 'profile']);
  /* לשונית של המסך הישן (switchTab) → הלשונית בסרגל */
  const NAV_OF = Object.freeze({ workouts: 'workouts', nutrition: 'nutrition', measurements: 'progress', records: 'progress', history: 'progress' });
  /* המקטעים של "התקדמות". מקטע אינו מסך משנה: אין בו כפתור "חזרה" */
  const SEGS = Object.freeze(['measurements', 'records', 'history', 'photos']);
  /* החלקים שעוברים מלשונית האימונים לפרופיל ולמסכי המשנה שלו */
  const MOVED_OUT = Object.freeze(['habits-card', 'community-card', 'referral-card', 'progress-photos-section', 'cycle-section', 'cycle-history-section', 'blood-section', 'checkin-section', 'renewal-section']);

  /* תת-מסך חסר או ריק → null */
  const subOf = sub => (sub == null || sub === '' ? null : sub);
  const isRealSub = sub => subOf(sub) !== null && SEGS.indexOf(sub) < 0;

  /* מעבר: החזרה נשמרת למקום שממנו נכנסו למסך המשנה הראשון, גם כשעוברים
     ממסך משנה אחד לאחר */
  function step(state, tab, sub) {
    const old = state || {};
    const next = subOf(sub);
    const back = !isRealSub(next) ? null : isRealSub(old.sub) ? old.back : old.nav;
    return { nav: tab, sub: next, back: back == null ? null : back };
  }

  /* מה מוצג במצב נתון. head: 'root' = הכותרת של אימונים ותזונה,
     'coaching' ו-'pay' = הכרטיסים של הליווי והתשלומים */
  function view(state) {
    const nav = state && state.nav;
    const sub = subOf(state && state.sub);
    let head = 'none';
    if ((nav === 'workouts' || nav === 'nutrition') && !sub) head = 'root';
    else if (nav === 'profile' && sub === 'coaching') head = 'coaching';
    else if (nav === 'profile' && sub === 'pay') head = 'pay';
    return {
      screen: nav === 'home' ? 'home' : nav === 'profile' && !sub ? 'profile' : 'detail',
      head,
      seg: nav === 'progress',
      segOn: sub || 'measurements',
      back: isRealSub(sub),
      wkRoot: nav === 'workouts' && !sub,
    };
  }

  /* בהירות יחסית לפי WCAG, 0 עד 1. לא צבע hex של 3 או 6 ספרות → null */
  function luminance(hex) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex == null ? '' : hex));
    if (!m) return null;
    const h = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
    const lin = i => {
      const c = parseInt(h.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(0) + 0.7152 * lin(2) + 0.0722 * lin(4);
  }

  /* צבע הטקסט על מילוי בצבע המותג. הסף 0.36: לבן על הכתום (0.318),
     כהה על התכלת של ההדמיה (0.394) */
  const ON_BRAND_DARK_FROM = 0.36;
  function onBrand(hex) {
    const l = luminance(hex);
    return l !== null && l >= ON_BRAND_DARK_FROM ? '#06222d' : '#fff';
  }

  /* טקסט ואייקונים בצבע המותג על הרקע הכהה (הלשונית הפעילה, המקטע הפעיל, הכותרות הקטנות):
     מתחת לסף הדף משתמש בגוון בהיר של הצבע (--fj-ink). 0.18 ולא 0.1: אדום עמוק (0.1 עד 0.18)
     נתן כ-3:1 לתווית של 11px בסרגל */
  const INK_LIGHT_BELOW = 0.18;
  function needsInk(hex) {
    const l = luminance(hex);
    return l !== null && l < INK_LIGHT_BELOW;
  }

  /* משתני ה-CSS של צבע המאמן, במקום אחד: הדשבורד מחיל אותם גם בראש הדף
     (מהמטמון של הכניסה הקודמת, לפני הציור הראשון) וגם כשהמיתוג מגיע מהשרת.
     הכתום של ברירת המחדל, ריק או לא hex → null, והדף משאיר את ברירת המחדל.
     --fj-ink: null אומר להסיר אותו */
  const DEFAULT_BRAND = '#ff6b00';
  function brandVars(hex) {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex == null ? '' : hex));
    if (!m) return null;
    const full = m[1].length === 3 ? m[1].split('').map(c => c + c).join('') : m[1];
    if (('#' + full).toLowerCase() === DEFAULT_BRAND) return null;
    const ch = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
    /* הקצה הבהיר של מעברי הצבע: 45% לכיוון לבן */
    const light = '#' + ch.map(c => Math.round(c + (255 - c) * 0.45).toString(16).padStart(2, '0')).join('');
    return {
      '--orange': hex, '--orange2': hex, '--orange-rgb': ch.join(','),
      '--on-brand': onBrand(hex), '--orange-light': light,
      '--fj-ink': needsInk(hex) ? light : null,
    };
  }

  const DAY_MS = 86400000;
  const dayNum = d => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ''));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS : NaN;
  };

  /* כרטיס "האימון הבא", רק מהנתונים שכבר בדף. state: 'none' (אין תוכנית),
     'active' (אימון שמור במכשיר), 'done' (נרשם אימון היום) או 'next'.
     di, exCount, setCount ו-daysSince מתארים תמיד את היום הבא בתוכנית;
     ב-'active' השם הוא של האימון השמור */
  function nextWorkout(plan, logs, today, saved) {
    const days = Array.isArray(plan) ? plan : [];
    const list = (Array.isArray(logs) ? logs : []).filter(l => l && l.log_date);
    let latest = null;
    list.forEach(l => { if (!latest || l.log_date > latest.log_date) latest = l; });
    /* רישום בתאריך אחרי היום (שעון מכשיר שגוי) נחשב להיום, לא למספר שלילי */
    let since = latest ? Math.max(0, Math.round(dayNum(today) - dayNum(latest.log_date))) : null;
    if (!Number.isFinite(since)) since = null;
    if (!days.length) return { state: 'none', di: null, name: '', exCount: 0, setCount: 0, daysSince: since };

    /* היום שאחרי הרישום האחרון שהשם שלו הוא יום בתוכנית. מאמן ששינה שמות של ימים משאיר
       רישומים בשמות הישנים: מדלגים עליהם, ורק כשאף רישום לא תואם מתחילים מהיום הראשון.
       daysSince נשאר לפי הרישום האחרון, תואם או לא */
    let di = 0, match = null, mi = -1;
    list.forEach(l => {
      const i = days.findIndex(d => d && (d.name || d.day) === l.day_name);
      if (i >= 0 && (!match || l.log_date > match.log_date)) { match = l; mi = i; }
    });
    if (match) di = (mi + 1) % days.length;
    const day = days[di] || {};
    const exs = Array.isArray(day.exercises) ? day.exercises : [];
    const setCount = exs.reduce((a, ex) => a + (ex && Array.isArray(ex.sets) ? ex.sets.length : (+(ex && ex.sets) || 0)), 0);
    const r = { state: 'next', di, name: day.name || day.day || '', exCount: exs.length, setCount, daysSince: since };
    if (saved) { r.state = 'active'; r.name = saved.dayName || ''; }
    else if (list.some(l => l.log_date === today)) r.state = 'done';
    return r;
  }

  /* תזכורת החידוש בבית: כרטיס מלא, שורה דקה או כלום. עצמאי: כלום,
     הימים שלו כבר ב-#fl-card */
  function renewMode(o) {
    o = o || {};
    if (o.freelancer) return 'hidden';
    if (o.frozen || o.coachFrozen) return 'card';
    if (!Number.isFinite(o.days)) return 'hidden';
    return o.days <= 14 ? 'card' : 'line';
  }

  /* אותו כלל כמו בכרטיס היום */
  function greeting(hour) {
    return hour < 11 ? 'בוקר טוב' : hour < 17 ? 'צהריים טובים' : hour < 22 ? 'ערב טוב' : 'לילה טוב';
  }

  function lastLabel(daysSince) {
    if (daysSince == null) return '';
    if (daysSince <= 0) return 'אחרון: היום';
    if (daysSince === 1) return 'אחרון: אתמול';
    if (daysSince === 2) return 'אחרון: לפני יומיים';
    return 'אחרון: לפני ' + daysSince + ' ימים';
  }

  /* השורה במסך סיום האימון: "האימון השני שלך השבוע". השבוע מתחיל ביום ראשון, logs הם
     הרישומים מלפני האימון הזה. אותו אימון שנשמר פעמיים באותו יום נספר פעם אחת, ותאריך
     עתידי (שעון מכשיר שגוי) לא נספר. בלי רישומים (נפילת רשת) → ריק, ולא מספר שגוי */
  const ORDINALS = ['הראשון', 'השני', 'השלישי', 'הרביעי', 'החמישי', 'השישי', 'השביעי', 'השמיני', 'התשיעי', 'העשירי'];
  function weekWorkoutLine(logs, today, dayName) {
    const t = dayNum(today);
    if (!Array.isArray(logs) || !Number.isFinite(t)) return '';
    const start = t - new Date(t * DAY_MS).getUTCDay();
    const seen = new Set([t + '|' + (dayName || '')]);
    logs.forEach(l => { const n = dayNum(l && l.log_date); if (n >= start && n <= t) seen.add(n + '|' + (l.day_name || '')); });
    return ORDINALS[seen.size - 1] ? `האימון ${ORDINALS[seen.size - 1]} שלך השבוע` : `אימון מספר ${seen.size} שלך השבוע`;
  }

  /* הנקודה האדומה על "פרופיל": צ'ק-אין שמחכה, בקשת בדיקות דם פתוחה או חוב */
  function profileDot(o) {
    o = o || {};
    return !!(o.checkinDue || o.bloodOpen || o.debt > 0);
  }

  window.AppNav = Object.freeze({
    TABS, NAV_OF, SEGS, MOVED_OUT,
    step, view, luminance, onBrand, needsInk, brandVars, nextWorkout, renewMode, greeting, lastLabel, weekWorkoutLine, profileDot,
  });
})();
