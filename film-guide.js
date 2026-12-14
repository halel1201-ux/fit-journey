/* ══ 🎥 איך לצלם סט לבדיקה — משותף למתאמן (dashboard.html) ולמאמן (coach.html) ══
   המאמן מנתח את סרטון הסט על המכשיר שלו (form-check.js). ניתוח כזה
   עובד רק כשהסרטון צולם נכון: מהצד, טלפון יציב, כל הגוף בפריים.
   לכן לפני שהמצלמה נפתחת המתאמן מקבל דף קצר, מותאם לתרגיל.

   החלק הטהור: טבלת המשפחות (שם התרגיל בעברית → המפרק שזז, זווית
   הצילום, כיוון הטלפון ודפוס התנועה), טקסט ההנחיות ובחירת המין.
   form-check.js קורא את הטבלה הזו בזמן הניתוח, ולכן היא כאן ולא שם:
   דף המתאמן טוען רק את הקובץ הקטן הזה, בלי מנוע ובלי רשת.

   לשון זכר ונקבה: byG של דף המתאמן עוד לא בענף הראשי, ולכן כל טקסט
   מגדרי נשמר כזוג [זכר, נקבה] ונבחר ב-pick. isFemale משחזר בדיוק את
   הכלל של clientIsFemale. מין חסר → זכר, כמו בשאר האפליקציה.

   שום דבר כאן לא נוגע ב-document, ב-localStorage או ב-navigator בזמן
   הטעינה: הבדיקות טוענות את הקובץ בלי דפדפן. */
(function () {
  /* שם לחיפוש: אותיות קטנות, בלי ניקוד, בלי גרש וגרשיים (סמית' = סמית),
     ומקפים, לוכסנים וסוגריים הופכים לרווח */
  function normName(s) {
    return String(s || '').toLowerCase()
      .replace(/[֑-ׇ]/g, '')
      .replace(/[׳'’״"]/g, '')
      .replace(/[-–—_/.,()+]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* הסדר קובע: הראשונה שמתאימה זוכה. "פשיטת מרפקים בפולי" היא
     פשיטת מרפקים ולא משיכה, ו"ספליט סקוואט" הוא ספליט ולא סקוואט.
     ecc = כיוון הזווית בירידה (closing = הזווית קטנה). joint: null —
     הניתוח בוחר לבד, והשלבים נקראים "הלוך" ו"חזור". */
  const FAMILIES = Object.freeze([
    { id: 'split_squat', re: /בולגרי|ספליט|לאנג|מכרע|lunge/, joint: 'knee', ecc: 'closing', view: 'side', pattern: 'squat', he: 'ספליט סקוואט / לאנג׳' },
    { id: 'squat', re: /סקוואט|סקווט|squat|האק/, joint: 'knee', ecc: 'closing', view: 'side', pattern: 'squat', he: 'סקוואט' },
    { id: 'leg_press', re: /לחיצת רגליים|לחיצות רגליים|לג פרס|leg press/, joint: 'knee', ecc: 'closing', view: 'side', pattern: 'legpress', he: 'לחיצת רגליים' },
    { id: 'hip_thrust', re: /היפ טראסט|היפ תראסט|hip thrust|גשר ישבן/, joint: 'hip', ecc: 'closing', view: 'side', pattern: 'thrust', he: 'היפ טראסט' },
    { id: 'hinge', re: /דדליפט|דד ליפט|deadlift|גוד מורנינג|good morning/, joint: 'hip', ecc: 'closing', view: 'side', pattern: 'hinge', he: 'דדליפט / גוד מורנינג' },
    { id: 'leg_curl', re: /כפיפת ברכיים|כפיפות ברכיים|לג קרל|leg curl/, joint: 'knee', ecc: 'opening', view: 'side', pattern: null, he: 'כפיפת ברכיים' },
    { id: 'leg_ext', re: /פשיטת ברכיים|פשיטות ברכיים|לג אקסטנשן|leg extension/, joint: 'knee', ecc: 'closing', view: 'side', pattern: null, he: 'פשיטת ברכיים' },
    { id: 'calf', re: /עקבים|תאומים|calf/, joint: 'ankle', ecc: 'closing', view: 'side', pattern: null, he: 'תאומים' },
    { id: 'triceps', re: /פשיטת מרפקים|פשיטות מרפקים|טרייספס|triceps/, joint: 'elbow', ecc: 'closing', view: 'side', pattern: null, he: 'פשיטת מרפקים' },
    { id: 'curl', re: /כפיפת מרפקים|כפיפות מרפקים|בייספס|hammer|curl/, joint: 'elbow', ecc: 'opening', view: 'side', pattern: null, he: 'כפיפת מרפקים' },
    { id: 'lateral_raise', re: /הרחקת כתפיים|הרחקות כתפיים|הרמות צד|lateral/, joint: 'shoulder', ecc: 'closing', view: 'front', pattern: null, he: 'הרחקת כתפיים' },
    { id: 'fly', re: /פרפר/, joint: null, ecc: null, view: 'front', pattern: null, he: 'פרפר' },
    { id: 'hip_abd', re: /הרחקת ירך|הרחקות ירך|קירוב ירך|קירוב ירכיים/, joint: null, ecc: null, view: 'front', pattern: null, he: 'הרחקת / קירוב ירך' },
    { id: 'press', re: /לחיצת חזה|לחיצות חזה|לחיצת כתפיים|לחיצות כתפיים|בנץ|bench|שכיבות סמיכה|מקבילים|dips/, joint: 'elbow', ecc: 'closing', view: 'side', pattern: null, he: 'לחיצה (חזה / כתפיים / מקבילים)' },
    { id: 'pull', re: /מתח|משיכת|משיכות|חתירה|חתירות|pulldown|pull up|row/, joint: 'elbow', ecc: 'opening', view: 'side', pattern: null, he: 'משיכה / חתירה / מתח' },
  ].map(f => Object.freeze(f)));

  function familyOf(name) {
    const n = normName(name);
    if (!n) return null;
    return FAMILIES.find(f => f.re.test(n)) || null;
  }
  function familyById(id) { return FAMILIES.find(f => f.id === id) || null; }

  /* דדליפט רומני וגוד מורנינג: ברכיים כמעט ישרות בכוונה. בדדליפט רגיל
     הברכיים מתכופפות, ולכן בדיקת "הברכיים מתכופפות הרבה" רק כאן */
  function isRdl(name) { return /רומני|rdl|גוד מורנינג|good morning|רגליים ישרות|סטיף/.test(normName(name)); }
  /* בסמית' המוט נע במסילה: אין טעם במסלול המוט */
  function isSmith(name) { return /סמית|smith/.test(normName(name)); }

  /* תרגיל בשכיבה או על ספסל ארוך לרוחב: טלפון עומד היה מצלם חצי גוף */
  function orientFor(name) {
    if (/שכיבה|ספסל|היפ טראסט|היפ תראסט|לחיצת חזה|לחיצות חזה|לחיצת רגליים|בנץ|bench|גשר/.test(normName(name))) return 'landscape';
    return familyOf(name) ? 'portrait' : 'any';
  }

  function adviceFor(name) {
    const f = familyOf(name);
    return { family: f ? f.id : null, view: f ? f.view : 'any', orient: orientFor(name) };
  }

  /* אותו כלל כמו clientIsFemale בדף המתאמן ('female' | 'f' | 'אישה' | נקבה) */
  function isFemale(gender) {
    const g = String(gender || '').trim().toLowerCase();
    return g === 'female' || g === 'f' || g === 'אישה' || g.indexOf('נק') === 0;
  }
  function pick(pair, female) { return Array.isArray(pair) ? (female ? pair[1] : pair[0]) : pair; }

  /* ── הטקסט, מילה במילה. זוג = [זכר, נקבה] ── */
  const TITLE = 'איך לצלם סט לבדיקה';
  const LEAD = 'חצי דקה של הכנה, והמאמן רואה בדיוק מה קורה בסט.';
  const HEADLINE = {
    'side-portrait': 'לתרגיל הזה: צילום מהצד, טלפון עומד.',
    'side-landscape': 'לתרגיל הזה: צילום מהצד, טלפון שוכב.',
    'front-portrait': 'לתרגיל הזה: צילום מלפנים, טלפון עומד.',
    'front-landscape': 'לתרגיל הזה: צילום מלפנים, טלפון שוכב.',
    any: 'ברוב התרגילים מצלמים מהצד. תרגילים שהתנועה בהם לצדדים (הרחקות, פרפר) מצלמים מלפנים.',
  };
  const VIEW_TIP = {
    side: ['צלם מהצד, בזווית של 90° לגוף. לא באלכסון ולא מאחור.', 'צלמי מהצד, בזווית של 90° לגוף. לא באלכסון ולא מאחור.'],
    front: ['צלם מלפנים, כשהטלפון בדיוק מולך.', 'צלמי מלפנים, כשהטלפון בדיוק מולך.'],
    any: ['צלם מהצד, בזווית של 90° לגוף. בהרחקות ובפרפר: מלפנים, כשהטלפון בדיוק מולך.', 'צלמי מהצד, בזווית של 90° לגוף. בהרחקות ובפרפר: מלפנים, כשהטלפון בדיוק מולך.'],
  };
  const ORIENT_TIP = {
    portrait: 'טלפון עומד, כי התרגיל בעמידה או בישיבה.',
    landscape: 'טלפון שוכב, כי התרגיל בשכיבה או על ספסל.',
    any: 'תרגיל בעמידה: טלפון עומד. תרגיל בשכיבה או על ספסל: טלפון שוכב.',
  };
  /* האייפון מקטין בעצמו כל סרטון שצולם מתוך האפליקציה, ולכן שם אין
     טעם בהגדרות המצלמה */
  const RES_TIP = 'במצלמה: 1080p ב-30 פריימים לשנייה. לא 4K ולא הילוך איטי, אחרת הקובץ עובר 50MB ולא נשלח.';

  function tips(name, o) {
    o = o || {};
    const female = !!o.female;
    const a = adviceFor(name);
    const p = x => pick(x, female);
    const headline = a.family ? HEADLINE[a.view + '-' + a.orient] : HEADLINE.any;
    const g3 = [
      ['התחל לצלם 2 שניות לפני החזרה הראשונה, ועצור מיד אחרי האחרונה.', 'התחילי לצלם 2 שניות לפני החזרה הראשונה, ועצרי מיד אחרי האחרונה.'],
      'סט אחד בכל סרטון.',
      ['אל תזיז את הטלפון באמצע הסט.', 'אל תזיזי את הטלפון באמצע הסט.'],
      ['צלם סט עבודה אמיתי, במשקל הרגיל שלך. לא חימום.', 'צלמי סט עבודה אמיתי, במשקל הרגיל שלך. לא חימום.'],
    ];
    if (!o.ios) g3.push(RES_TIP);
    return {
      title: TITLE,
      lead: LEAD,
      headline,
      groups: [
        { title: 'איפה שמים את הטלפון', items: [
          ['הנח את הטלפון על משהו יציב: חצובה, בקבוק, משקולת או ספסל. לא מחזיקים ביד.', 'הניחי את הטלפון על משהו יציב: חצובה, בקבוק, משקולת או ספסל. לא מחזיקים ביד.'],
          VIEW_TIP[a.view] || VIEW_TIP.any,
          'גובה הטלפון: בערך בגובה האגן שלך.',
          ['התרחק עד שרואים את כל הגוף וגם את המשקל, מהראש ועד כפות הרגליים, לאורך כל הסט. השאר קצת מקום מסביב.', 'התרחקי עד שרואים את כל הגוף וגם את המשקל, מהראש ועד כפות הרגליים, לאורך כל הסט. השאירי קצת מקום מסביב.'],
          ORIENT_TIP[a.orient] || ORIENT_TIP.any,
        ].map(p) },
        { title: 'שיראו אותך טוב', items: [
          ['האור מגיע מלפנים או מהצד. חלון או מנורה חזקה מאחוריך הופכים אותך לצללית.', 'האור מגיע מלפנים או מהצד. חלון או מנורה חזקה מאחורייך הופכים אותך לצללית.'],
          'בגד צמוד, בצבע שבולט מול הרקע. בגד רחב מסתיר את הברכיים ואת האגן.',
          ['רק אתה בפריים. מישהו עובר מאחור? חכה שיעבור.', 'רק את בפריים. מישהו עובר מאחור? חכי שיעבור.'],
          'בלי זום ובלי פילטרים.',
        ].map(p) },
        { title: 'הצילום עצמו', items: g3.map(p) },
      ],
    };
  }

  /* הגרסה הקצרה למאמן: במסך הניתוח ("טיפים לצילום") ובניתוח שנכשל */
  function coachShort() {
    return [
      'מהצד ב-90° לגוף. הרחקות ופרפר: מלפנים.',
      'טלפון יציב, בערך בגובה האגן.',
      'כל הגוף והמשקל בפריים לאורך כל הסט.',
      'אור מלפנים או מהצד, בגד צמוד, אדם אחד בפריים.',
      'סט אחד בסרטון, בלי זום ובלי להזיז את הטלפון.',
    ];
  }

  /* ההודעה שהמאמן שולח כשהניתוח נכשל. נפתחת אצלו בתיבה לעריכה לפני
     השליחה. תרגיל לא ידוע ("תרגיל 3") → בלי "של …" */
  function retakeMessage(exName, o) {
    const female = !!(o && o.female);
    const ex = String(exName || '').trim();
    const known = ex && !/^תרגיל \d+$/.test(ex);
    const front = known && (familyOf(ex) || {}).view === 'front';
    return [
      'היי, ניסיתי לנתח את הסרטון' + (known ? ' של ' + ex : '') + ' והמערכת לא הצליחה לעקוב אחרי הגוף. בסט הבא ' +
        pick(['צלם', 'צלמי'], female) + ' ככה:',
      front ? '• מלפנים, כשהטלפון בדיוק מולך' : '• מהצד, בזווית של 90° לגוף',
      '• הטלפון יציב (חצובה, בקבוק או ספסל), בערך בגובה האגן',
      '• כל הגוף והמשקל בפריים לאורך כל הסט',
      '• אור מלפנים או מהצד, בגד צמוד, ורק ' + pick(['אתה', 'את'], female) + ' בפריים',
      '• סט אחד בסרטון, בלי זום',
      'ההסבר המלא מחכה לך באפליקציה: בזמן אימון, ליד כפתור הצילום, "איך לצלם?"',
    ].join('\n');
  }

  /* ══ מכאן: הדף למתאמן (רק הפונקציות האלה נוגעות ב-document) ══ */
  const HIDE_KEY = 'fj_filmguide_hide';
  function hidden() {
    try { return localStorage.getItem(HIDE_KEY) === '1'; } catch (e) { return false; }
  }
  function setHidden(v) {
    try { if (v) localStorage.setItem(HIDE_KEY, '1'); else localStorage.removeItem(HIDE_KEY); } catch (e) {}
  }

  function isIos() {
    try {
      return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    } catch (e) { return false; }
  }

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  /* העיצוב נכנס לדף פעם אחת, בפעם הראשונה שצריך אותו. צבע המותג
     מהדף (--orange), כמו בשאר החלונות */
  function ensureCss() {
    if (document.getElementById('fg-css')) return;
    const st = document.createElement('style');
    st.id = 'fg-css';
    st.textContent =
      '.fg-link{display:inline-flex;align-items:center;flex-shrink:0;padding:0 4px;background:none;border:none;' +
        'color:var(--orange,#FF6B00);font:700 0.72rem Heebo,sans-serif;text-decoration:underline;text-underline-offset:3px;cursor:pointer;white-space:nowrap;}' +
      '.fg-back{position:fixed;inset:0;z-index:99970;background:rgba(0,0,0,0.72);display:flex;align-items:flex-end;justify-content:center;' +
        'padding-top:calc(12px + var(--sat,0px));box-sizing:border-box;direction:rtl;font-family:Heebo,sans-serif;}' +
      '.fg-sheet{width:100%;max-width:520px;max-height:100%;display:flex;flex-direction:column;box-sizing:border-box;outline:none;' +
        'background:#121212;border:1px solid rgba(255,255,255,0.1);border-bottom:none;border-radius:18px 18px 0 0;' +
        'padding:14px 16px calc(14px + var(--sab,0px));color:#eee;}' +
      '.fg-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex:none;}' +
      '.fg-head b{font-size:1.05rem;font-weight:900;color:#fff;}' +
      '.fg-x{flex-shrink:0;width:38px;height:38px;border-radius:10px;cursor:pointer;background:rgba(255,255,255,0.06);' +
        'border:1px solid rgba(255,255,255,0.14);color:#bbb;font-size:1rem;}' +
      '.fg-scroll{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;margin:6px 0 10px;}' +
      '.fg-lead{margin:0 0 10px;font-size:0.86rem;line-height:1.5;color:#aaa;}' +
      '.fg-headline{margin:0 0 12px;padding:10px 12px;border-radius:12px;font-size:0.9rem;font-weight:800;line-height:1.5;color:#fff;' +
        'background:rgba(var(--orange-rgb,255,107,0),0.12);border:1px solid rgba(var(--orange-rgb,255,107,0),0.45);}' +
      '.fg-gt{margin:12px 0 6px;font-size:0.84rem;font-weight:900;color:var(--orange,#FF6B00);}' +
      '.fg-sheet ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:7px;}' +
      '.fg-sheet li{display:flex;gap:9px;align-items:flex-start;font-size:0.86rem;line-height:1.5;color:#ddd;}' +
      '.fg-sheet li::before{content:"";flex:none;width:6px;height:6px;border-radius:50%;margin-top:0.55em;background:var(--orange,#FF6B00);}' +
      '.fg-foot{display:flex;flex-direction:column;gap:8px;flex:none;}' +
      '.fg-chk{display:flex;align-items:center;gap:8px;font-size:0.82rem;color:#aaa;cursor:pointer;user-select:none;}' +
      '.fg-chk input{width:18px;height:18px;accent-color:var(--orange,#FF6B00);margin:0;}' +
      '.fg-btn{min-height:48px;border-radius:12px;font:900 0.95rem Heebo,sans-serif;cursor:pointer;}' +
      '.fg-go{border:none;color:#fff;background:linear-gradient(135deg,var(--orange,#FF6B00),var(--orange2,#FF8C00));}' +
      '.fg-cancel{background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.14);color:#bbb;}';
    document.head.appendChild(st);
  }

  let _sheet = null;
  function close() {
    const w = _sheet;
    if (!w) return;
    _sheet = null;
    document.removeEventListener('keydown', w._onKey);
    w.remove();
  }

  /* o = { exName, female, onGo }. onGo נקרא בתוך הלחיצה עצמה, בלי await
     לפניו: באייפון בחירת קובץ שלא נפתחה ישירות מלחיצה נחסמת בשקט.
     בלי onGo (נפתח מהקישור) — כפתור "סגור" בלבד. */
  function open(o) {
    o = o || {};
    close();
    ensureCss();
    const t = tips(o.exName, { female: !!o.female, ios: isIos() });
    const go = typeof o.onGo === 'function';
    const w = document.createElement('div');
    w.className = 'fg-back';
    w.setAttribute('role', 'dialog');
    w.setAttribute('aria-modal', 'true');
    w.setAttribute('aria-label', t.title);
    w.innerHTML =
      '<div class="fg-sheet" tabindex="-1">' +
        '<div class="fg-head"><b>' + esc(t.title) + '</b><button type="button" class="fg-x" data-x aria-label="סגור">✕</button></div>' +
        '<div class="fg-scroll">' +
          '<p class="fg-lead">' + esc(t.lead) + '</p>' +
          '<div class="fg-headline">' + esc(t.headline) + '</div>' +
          t.groups.map(g => '<div class="fg-gt">' + esc(g.title) + '</div><ul>' +
            g.items.map(i => '<li><span>' + esc(i) + '</span></li>').join('') + '</ul>').join('') +
        '</div>' +
        '<div class="fg-foot">' +
          (go
            ? '<label class="fg-chk"><input type="checkbox" data-hide> אל תציג שוב</label>' +
              '<button type="button" class="fg-btn fg-go" data-go>📷 הבנתי, לצילום</button>' +
              '<button type="button" class="fg-btn fg-cancel" data-x>ביטול</button>'
            : '<button type="button" class="fg-btn fg-go" data-x>סגור</button>') +
        '</div>' +
      '</div>';
    document.body.appendChild(w);
    _sheet = w;
    w.onclick = e => { if (e.target === w) close(); };
    w.querySelectorAll('[data-x]').forEach(b => { b.onclick = close; });
    const goBtn = w.querySelector('[data-go]');
    if (goBtn) goBtn.onclick = () => {
      const chk = w.querySelector('[data-hide]');
      if (chk && chk.checked) setHidden(true);
      try { o.onGo(); } finally { close(); }
    };
    w._onKey = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', w._onKey);
    try { w.querySelector('.fg-sheet').focus({ preventScroll: true }); } catch (e) {}
    return w;
  }

  /* הדף קובע מאיפה מגיעים שם התרגיל והמין: FilmGuide.ctx = { exName(ei), female() } */
  function ctxOf(ei) {
    const c = api.ctx || {};
    let exName = '', female = false;
    try { exName = typeof c.exName === 'function' ? c.exName(ei) || '' : ''; } catch (e) {}
    try { female = typeof c.female === 'function' ? !!c.female() : false; } catch (e) {}
    return { exName, female };
  }

  /* הלחיצה על 🎥. הקלט מחפשים שוב בזמן הלחיצה על "לצילום": בזמן
     שהדף היה פתוח, התרגיל יכול היה להיות מצויר מחדש */
  function onRecordTap(ei) {
    const inp = document.getElementById('setvid-inp-' + ei);
    if (hidden()) { if (inp) inp.click(); return; }
    const c = ctxOf(ei);
    open({ exName: c.exName, female: c.female, onGo: () => {
      const el = document.getElementById('setvid-inp-' + ei);
      if (el) el.click();
    } });
  }

  function openFor(ei) {
    const c = ctxOf(ei);
    return open({ exName: c.exName, female: c.female });
  }

  /* הקישור הקבוע ליד 🎥 — גם למי שסימן "אל תציג שוב" */
  function linkHtml(ei) {
    try { ensureCss(); } catch (e) {}
    const n = Number(ei) | 0;
    return '<button type="button" class="fg-link" onclick="FilmGuide.openFor(' + n + ')">איך לצלם?</button>';
  }

  const api = {
    FAMILIES, normName, familyOf, familyById, isRdl, isSmith, orientFor, adviceFor,
    isFemale, pick, tips, coachShort, retakeMessage,
    hidden, setHidden, open, close, onRecordTap, openFor, linkHtml,
    ctx: null,
  };
  window.FilmGuide = api;
})();
