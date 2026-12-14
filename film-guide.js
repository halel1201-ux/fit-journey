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

  window.FilmGuide = {
    FAMILIES, normName, familyOf, familyById, isRdl, isSmith, orientFor, adviceFor,
    isFemale, pick, tips, coachShort, retakeMessage,
  };
})();
