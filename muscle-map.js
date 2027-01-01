/* ══ 💪 מפת השרירים: החישוב ══
   איזה תרגיל מדליק איזה שריר, כמה סטים נעשו השבוע מתוך התוכנית, מה הכי
   חסר, ורצף השבועות. בלי document ובלי רשת: הבדיקות טוענות את הקובץ לבד,
   והציור נמצא ב-muscle-map-ui.js.

   סט ישיר נספר כסט אחד. שריר שעוזר בתרגיל (היד האחורית בלחיצת חזה) מקבל
   חצי סט, וזה משפיע רק על עוצמת ההארה. המספרים שמוצגים למתאמן הם תמיד
   סטים ישירים, כמו ב"נפח שבועי" של התוכנית.

   שריר מלא בזהב = נעשו כל הסטים שהתוכנית נותנת לו השבוע. */
(function () {
  /* הסדר הוא המספר ששמור בתמונת המפה (img/avatar/*-map.webp). לא לשנות אותו */
  const KEYS = Object.freeze(['chestU', 'chest', 'deltF', 'deltS', 'deltR', 'traps', 'lats', 'lowback', 'biceps', 'triceps',
    'forearm', 'abs', 'quads', 'adduct', 'hams', 'glutes', 'abduct', 'calves', 'neck']);

  /* מה שמוצג ברשימה: קבוצה אחת לכל הראשים של אותו שריר */
  const GROUPS = Object.freeze([
    { id: 'chest', label: 'חזה', keys: ['chestU', 'chest'] },
    { id: 'back', label: 'גב', keys: ['lats', 'traps', 'lowback'] },
    { id: 'delts', label: 'כתפיים', keys: ['deltF', 'deltS', 'deltR'] },
    { id: 'biceps', label: 'יד קדמית', keys: ['biceps'] },
    { id: 'triceps', label: 'יד אחורית', keys: ['triceps'] },
    { id: 'quads', label: 'ארבע ראשי', keys: ['quads'] },
    { id: 'hams', label: 'המסטרינג', keys: ['hams'] },
    { id: 'glutes', label: 'ישבן', keys: ['glutes', 'abduct'] },
    { id: 'calves', label: 'תאומים', keys: ['calves'] },
    { id: 'abs', label: 'בטן', keys: ['abs'] },
    { id: 'adduct', label: 'מקרבים', keys: ['adduct'] },
    { id: 'forearm', label: 'אמות', keys: ['forearm'] },
    { id: 'neck', label: 'צוואר', keys: ['neck'] },
  ]);
  const GROUP_OF = {};
  GROUPS.forEach(g => g.keys.forEach(k => { GROUP_OF[k] = g.id; }));
  const groupById = id => GROUPS.find(g => g.id === id) || null;

  /* שמות השרירים במאגר התרגילים → השריר על הגוף */
  const DB_NAME = {
    'חזה עליון': ['chestU'], 'חזה מרכזי': ['chest'], 'חזה תחתון': ['chest'], 'חזה': ['chest'],
    'כתף קדמית': ['deltF'], 'כתף צידית': ['deltS'], 'כתף אחורית': ['deltR'], 'כתפיים': ['deltS'],
    'טרפזים': ['traps'], 'רחב גבי': ['lats'], 'גב תחתון': ['lowback'], 'גב': ['lats'],
    'יד קדמית': ['biceps'], 'יד אחורית': ['triceps'], 'אמות': ['forearm'],
    'שרירי הבטן': ['abs'], 'בטן': ['abs'], 'ליבה': ['abs'],
    'ארבע ראשי': ['quads'], '4 ראשי': ['quads'], 'מקרבים': ['adduct'], 'מרחיקים': ['abduct'],
    'המסטרינג': ['hams'], 'ישבן': ['glutes'], 'תאומים': ['calves'], 'עגל': ['calves'], 'צוואר': ['neck'],
  };
  const GENERAL = ['חזה', 'גב', 'כתפיים', 'בטן'];
  const FULL_BODY = ['quads', 'glutes', 'hams', 'deltF', 'triceps', 'traps', 'abs'];

  /* שם התרגיל → שריר ישיר ושרירים שעוזרים. הכלל הראשון שמתאים קובע, ולכן
     הסדר חשוב: "פרפר הפוך" לפני "פרפר", "כפיפת ברכיים" לפני "כפיפת מרפקים".
     שם שנמצא במאגר עם שריר אחד קודם לכללים (resolve). הכללים בשביל שמות שהמאמן
     כתב, ובשביל תרגיל שיש לו במאגר שני שרירים: הסדר ביניהם לא אומר מי העיקרי
     (היפ טראסט: "המסטרינג, ישבן") */
  const R = (re, d, i) => ({ re, d, i: i || [] });
  const RULES = [
    R(/קלין|סנאץ|ג'?רק|thruster|ברפיז|turkish|מאסל אפ/, [], FULL_BODY),
    R(/צוואר|neck/, ['neck']),
    R(/חתירה.*פלא?נק/, ['lats', 'abs'], ['biceps']),
    R(/פרפר (הפוך|אחורי)|reverse fly|rear delt|כתף אחורית/, ['deltR'], ['traps']),
    R(/פייס ?פול|משיכ(ת|ות) פנים|חבל לפנים|face pull/, ['deltR'], ['traps']),
    R(/הרמות y/, ['traps'], ['deltR']),
    R(/מקרב.*פתיחה|(הרחק|פתיח)(ת|ות) ירך|מרחיק|רגל(י)?ים לצדדים|צעדים ציד|abduct/, ['abduct'], ['glutes']),
    R(/מקרב|קירוב ירך|adduct/, ['adduct']),
    R(/הרחק(ת|ות).*קדמי|כפיפ(ת|ות) כתף|front raise|הרמ(ה|ות) קדמי/, ['deltF']),
    R(/הרחק(ת|ות) (כתפ|כתף|כבל)|lateral raise/, ['deltS']),
    R(/חתירה אנכית|upright row/, ['deltS'], ['traps']),
    R(/הרמ(ת|ות) כתפ|שכמות|שראג|shrug/, ['traps']),

    R(/כפיפ(ת|ות) ברכ?|leg curl|נורדי/, ['hams']),
    R(/פשיט(ת|ות) ברכ?|leg extension/, ['quads']),
    R(/היפר ?אקסט|פשיט(ת|ות) גב/, ['lowback'], ['glutes', 'hams']),
    R(/כיסא רומי|גוד מורנינג|good morning/, ['hams', 'lowback'], ['glutes']),

    R(/שורש כף|פרק(י)? (כף|יד)|wrist|פארמר/, ['forearm']),
    R(/כפיפ(ה|ת|ות).*(הפוך|הפוכה)/, ['biceps', 'forearm']),
    R(/פטיש|hammer/, ['biceps'], ['forearm']),
    R(/כפיפ(ה|ת|ותת?|ות) (ב?כיסא|במוט|ב?מרפק)|bicep|ביספס|יד קדמית|כומר|preacher/, ['biceps']),

    R(/פול ?-?אובר|pullover|lat pushdown/, ['lats']),
    R(/(אחיזה|ידיים) צר.*(סמיכה|לחיצ)|(סמיכה|לחיצ).*((אחיזה|ידיים) צר|יהלום)|לחיצה צרה|מקבילים ליד|דיפס|\bdips?\b/, ['triceps'], ['chest', 'deltF']),
    R(/פשיט(ה|ת|ות).*(מרפק|פולי)|push ?down|press ?down|פוש ?דאון|skull|סקאל|קראשר|צרפתית|יד אחורית|טרייספס|tricep/, ['triceps']),

    R(/קיק ?בק|רגל לאחור/, ['glutes'], ['hams']),
    R(/היפ ?טר|hip thrust|גשר/, ['glutes'], ['hams']),
    R(/סווינג|swing/, ['glutes'], ['hams', 'lowback']),
    R(/סומו (דדליפט|דדפליט)|sumo deadlift/, ['hams', 'glutes'], ['adduct', 'quads', 'lowback']),
    R(/(דדליפט|דדפליט|deadlift).*(קלאסי|classic)|^(דדליפט|deadlift)$/, ['hams', 'lowback'], ['glutes', 'quads', 'traps']),
    R(/דדליפט|דדפליט|deadlift|\brdl\b|סטיף/, ['hams'], ['glutes', 'lowback']),

    R(/נגיעות בעקב/, ['abs']),
    R(/עקב|תאומים|calf|(לחיצ|פשיט)(ת|ות) שוק|קפיצות חבל/, ['calves']),
    R(/מכרע(ים)? ציד/, ['adduct', 'glutes'], ['quads']),
    R(/גלוטס|ישבן/, ['glutes'], ['quads', 'hams']),
    R(/סקוו?אט.*חתירה/, ['quads', 'lats'], ['glutes', 'biceps']),
    R(/סומו/, ['quads'], ['glutes', 'adduct']),
    R(/סקוו?אט|סווקאט|squat|האק|לחיצ(ת|ות) רגל|leg press|בולגרי|מכרע|(^|\s)לאנ|lunge|ספליט|מדרגה|סטאפ|קפיצות/, ['quads'], ['glutes']),

    R(/בירד|bird/, ['lowback', 'abs'], ['glutes']),
    R(/בטן|crunch|פלא?נק(?! הפוך)|plank|הרמ(ת|ות) (רגל|ברכ)|רוסי|דד באג|dead ?bug|דראגון|כיפוף צד|מטפס/, ['abs']),

    R(/עמידת ידיים|pike/, ['deltF'], ['triceps', 'deltS']),
    R(/ארנולד|arnold/, ['deltF', 'deltS'], ['triceps']),
    R(/לחיצ(ת|ות) כתפ|shoulder press|overhead press/, ['deltF'], ['deltS', 'triceps']),
    R(/לחיצ.*(שיפוע (חיובי|קל)|חזה עליון)|incline.*(bench|press)/, ['chestU'], ['deltF', 'triceps']),
    R(/(פרפר|קרוס).*(שיפוע חיובי|מלמטה)|incline.*fly/, ['chestU'], ['deltF']),
    R(/פרפר|קרוס|around the world|\bfly\b|pec ?dec/, ['chest'], ['deltF']),
    R(/לחיצ(ת|ות) חזה|bench|chest press|שכיבות סמיכה|push ?up|מקבילים/, ['chest'], ['triceps', 'deltF']),

    R(/חתיר|\brow\b|טי ?-?בר|t-?bar|בנט אובר|bent over/, ['lats'], ['biceps', 'traps', 'deltR']),
    R(/פולי עליון|פולי רחב|משיכ(ת|ה|ות) (lat|ב?פולי)|(^|\s)מתח(\s|\/|$)|chin ?up|pull ?up|pull ?down/, ['lats'], ['biceps']),
  ];

  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[׳`´’]/g, "'").replace(/\s+/g, ' ').trim();

  /* המאגר: strength_exercises.json כמו שהוא, ותרגילים שנוספו באדמין (muscle_groups) */
  let byName = {}, byId = {}, cache = {}, demoOf = {};
  function setLibrary(list) {
    byName = {}; byId = {}; cache = {};
    (list || []).forEach(e => {
      if (!e || !e.name) return;
      const rec = fromNames((e.muscle_details || []).map(m => m && m.name).concat(e.muscle_groups || []));
      if (!rec) return;
      byName[norm(e.name)] = rec;
      if (e.id != null) byId[e.id] = rec;
    });
  }
  function fromNames(names) {
    if (names.includes('פול באדי')) return { d: [], i: FULL_BODY };
    /* השם המדויק ("כתף אחורית") מנצח את הקבוצה הכללית ("כתפיים") שלצידו */
    const known = names.filter(n => DB_NAME[n]);
    const exact = known.filter(n => !GENERAL.includes(n));
    const d = [...new Set((exact.length ? exact : known.slice(0, 1)).flatMap(n => DB_NAME[n]))];
    return d.length ? { d, i: [] } : null;
  }

  /* התרגיל → { d: ישירים, i: עוזרים }, או null כשאי אפשר לדעת */
  function resolve(name, demoId) {
    const n = norm(name);
    /* ביומן נשמר רק השם. הסרטון שהמאמן בחר לתרגיל בתוכנית (demo_ex_id) מזהה
       שם שהכללים לא מכירים, ולכן הוא נזכר מהתוכנית (planTally) גם ליומן */
    if (demoId == null) demoId = demoOf[n]; else if (demoOf[n] == null) demoOf[n] = demoId;
    const key = n + '|' + (demoId == null ? '' : demoId);
    if (key in cache) return cache[key];
    const rule = n ? RULES.find(r => r.re.test(n)) : null, exact = byName[n];
    let out = rule ? { d: rule.d, i: rule.i } : exact || byId[demoId] || null;
    /* השם מזהה תרגיל מסוים במאגר ("הרחקות כתפיים במכונה" הוא שם תרגיל לכתף
       אחורית), ולכן השריר של המאגר הוא הישיר והכלל מוסיף רק את העוזרים */
    if (rule && exact && exact.d.length === 1) out = { d: exact.d, i: [...rule.d, ...rule.i].filter(k => !exact.d.includes(k)) };
    return (cache[key] = out);
  }

  /* כמה סטי עבודה. חימום לא נספר, והורדת משקל (דרופ) היא המשך של הסט שלפניה.
     doneOnly: רק סט שסומן או שנרשמו בו משקל או חזרות, כמו בשמירת האימון.
     'ticked': רק סט שמסומן עכשיו, לאימון החי. סימון ממלא שורה ריקה במספרים של
     הפעם הקודמת, והם נשארים גם אחרי שמבטלים אותו */
  const isWarm = s => /^warm/.test((s && s.set_type) || '');
  const isDrop = s => /^drop/.test((s && s.set_type) || '');
  const isDone = s => !!s && (!!s.completed || (s.weight != null && s.weight !== '') || (s.reps != null && s.reps !== ''));
  function countSets(sets, doneOnly) {
    if (typeof sets === 'number') return sets;
    if (typeof sets === 'string') { const m = sets.match(/\d+/); return m ? +m[0] : 0; }
    if (!Array.isArray(sets)) return 0;
    return sets.filter((s, i) => !isWarm(s) && !(i > 0 && isDrop(s)) && (!doneOnly || (doneOnly === 'ticked' ? !!(s && s.completed) : isDone(s)))).length;
  }

  /* סיכום רשימת תרגילים: eff = לעוצמת ההארה, direct = סטים ישירים לשריר, groups = סטים ישירים לקבוצה,
     items = אילו תרגילים, helped = תרגילים שבהם הקבוצה רק עזרה */
  function tally(exercises, doneOnly) {
    const t = { eff: {}, direct: {}, groups: {}, items: {}, helped: {}, total: 0 };
    (exercises || []).forEach(ex => {
      const n = ex ? countSets(ex.sets, doneOnly) : 0;
      if (!n) return;
      t.total += n;
      const r = resolve(ex.name, ex.demo_ex_id);
      if (!r) return;
      r.d.forEach(k => { t.eff[k] = (t.eff[k] || 0) + n; t.direct[k] = (t.direct[k] || 0) + n; });
      r.i.forEach(k => { t.eff[k] = (t.eff[k] || 0) + n / 2; });
      const direct = new Set(r.d.map(k => GROUP_OF[k]));
      direct.forEach(g => { t.groups[g] = (t.groups[g] || 0) + n; addItem(t.items, g, ex.name, n); });
      new Set(r.i.map(k => GROUP_OF[k])).forEach(g => { if (!direct.has(g)) addItem(t.helped, g, ex.name, n); });
    });
    return t;
  }
  function addItem(map, g, name, n) {
    const list = map[g] = map[g] || [], label = String(name || '').split('|')[0].trim();
    const old = list.find(x => x.name === label);
    if (old) old.sets += n; else list.push({ name: label, sets: n });
  }

  /* התוכנית יכולה להיות רשימת ימים או { active: [...] } */
  const planDays = plan => (Array.isArray(plan) ? plan : (plan && Array.isArray(plan.active) ? plan.active : [])).filter(d => d && (d.exercises || []).length);
  const planTally = plan => tally(planDays(plan).flatMap(d => d.exercises), false);

  /* ── שבוע: מתחיל ביום ראשון, תאריכים מקומיים כמחרוזת ── */
  const DAY = 86400000;
  const num = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : NaN; };
  const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
  const addDays = (d, n) => iso(num(d) + n);
  const weekStart = d => { const n = num(d); return iso(n - new Date(n * DAY).getUTCDay()); };
  const inWeek = (logs, start) => (logs || []).filter(l => { const n = num(l && l.log_date) - num(start); return n >= 0 && n < 7; });
  const weekTally = (logs, start) => tally(inWeek(logs, start).flatMap(l => l.exercises || []), true);
  const trainedDays = (logs, start) => new Set(inWeek(logs, start).map(l => String(l.log_date).slice(0, 10))).size;

  /* עוצמת ההארה, 0 עד 1. שריר שעבד בלי שהתוכנית נותנת לו סטים (או שאין
     תוכנית) נמדד מול NO_PLAN סטים. helper: כמה לכל היותר נדלק שריר שהתוכנית לא
     נותנת לו אף סט ישיר (באימון בודד, muscle-map-ui.js) */
  const NO_PLAN = 10;
  function levels(done, plan, helper) {
    const out = {};
    KEYS.forEach(k => {
      const v = done.eff[k] || 0;
      if (v > 0) out[k] = Math.min(1, v / ((plan && plan.eff[k]) || NO_PLAN)) * (helper && plan && !plan.direct[k] ? helper : 1);
    });
    return out;
  }

  /* שורות הרשימה: קבוצה שיש לה סטים בתוכנית או שנעשו בה סטים */
  function rows(done, plan) {
    return GROUPS.map(g => ({ id: g.id, label: g.label, done: done.groups[g.id] || 0, plan: (plan && plan.groups[g.id]) || 0 }))
      .filter(r => r.done || r.plan);
  }

  /* אחוזי הטעינה: כמה מהסטים של השבוע נעשו בכל קבוצה שיש לה סטים בתוכנית. מעוגל
     למטה, כדי ש-100 יופיע רק כשבאמת נעשו כולם */
  function percents(done, plan) {
    const out = {};
    GROUPS.forEach(g => { const p = (plan && plan.groups[g.id]) || 0; if (p) out[g.id] = Math.min(100, Math.floor((done.groups[g.id] || 0) / p * 100 + 1e-6)); });
    return out;
  }

  /* הקבוצה שהכי חסרים לה סטים. מצבים: 'empty' (עוד לא התחיל השבוע), 'done'
     (הכול הושלם), 'gap', או null כשאין תוכנית */
  function gap(done, plan) {
    if (!plan || !plan.total) return null;
    if (!done.total) return { state: 'empty' };
    let best = null;
    rows(done, plan).forEach(r => { const left = r.plan - r.done; if (left > 0 && (!best || left > best.left)) best = { state: 'gap', id: r.id, label: r.label, left }; });
    return best || { state: 'done' };
  }
  const setsWord = n => (n === 1 ? 'סט אחד' : n + ' סטים');
  function gapText(g, coach) {
    if (!g) return '';
    if (coach && g.state === 'empty') return 'עוד לא נרשם אימון השבוע.';
    if (g.state === 'empty') return 'הסט הראשון של השבוע ידליק כאן את השריר הראשון.';
    if (g.state === 'done') return 'כל הסטים של השבוע נעשו.';
    return `הכי חסר השבוע: ${g.label}, עוד ${setsWord(g.left)}`;
  }

  /* 🔥 רצף שבועות. שבוע נחשב כשנעשו בו כל האימונים של התוכנית או אחד פחות,
     כדי שאימון שהתפספס לא ימחק רצף. בתוכנית של יום או יומיים צריך את כולם.
     השבוע הנוכחי מצטרף כשהוא מגיע ליעד, ולפני כן הוא לא שובר את הרצף */
  function weekNeed(plan) { const n = planDays(plan).length; return n >= 3 ? n - 1 : Math.max(1, n); }
  function weekStreak(plan, dates, today) {
    const need = weekNeed(plan), per = {};
    new Set((dates || []).map(d => String((d && d.log_date) || d || '').slice(0, 10))).forEach(d => {
      if (!Number.isFinite(num(d)) || num(d) > num(today)) return;
      const w = weekStart(d); per[w] = (per[w] || 0) + 1;
    });
    const cur = weekStart(today), now = per[cur] || 0;
    let weeks = now >= need ? 1 : 0;
    for (let w = addDays(cur, -7); (per[w] || 0) >= need; w = addDays(w, -7)) weeks++;
    return { weeks, now, need, planned: planDays(plan).length };
  }

  /* ── קיר המתאמנים: שורה אחת לכל מתאמן ──
     status: 'gone' (7 ימים ומעלה בלי אימון), 'done' (כל אימוני השבוע),
     'on' (באמצע), 'idle' (עוד לא התאמן בשבוע הזה), 'silent' (אף אימון רשום
     בתאריכים שנטענו), 'frozen' */
  const GONE_FROM = 7;
  function wallRow(c, plan, logs, dates, start, today) {
    const p = planTally(plan), d = weekTally(logs, start), days = trainedDays(logs, start), planned = planDays(plan).length;
    const last = (dates || []).map(x => String((x && x.log_date) || x).slice(0, 10)).filter(x => num(x) <= num(today)).sort().pop() || null;
    const since = last ? num(today) - num(last) : null;
    const status = c.frozen_until && num(c.frozen_until) >= num(today) ? 'frozen'
      : since === null ? 'silent'
      : planned && days >= planned ? 'done'
      : since >= GONE_FROM && start === weekStart(today) ? 'gone'
      : days ? 'on' : 'idle';
    return { email: c.email, name: c.name || String(c.email || '').split('@')[0], look: window.Avatar ? window.Avatar.of(c) : null, levels: levels(d, p), days, planned, since, status, gap: gap(d, p), done: d, plan: p };
  }
  /* מי שנעלם קודם (הכי הרבה זמן למעלה), אחר כך מי שעוד לא התחיל, באמצע, סיימו והוקפאו */
  const ORDER = { gone: 0, idle: 1, on: 2, done: 3, frozen: 4, silent: 5 };
  const ratio = r => (r.plan.total ? r.done.total / r.plan.total : 0);
  const sortWall = list => list.slice().sort((a, b) => ORDER[a.status] - ORDER[b.status]
    || (a.status === 'gone' ? b.since - a.since : ratio(a) - ratio(b)) || String(a.name).localeCompare(String(b.name), 'he'));
  function wallText(r) {
    if (r.status === 'gone') return r.since === 7 ? 'שבוע בלי אימון' : `${r.since} ימים בלי אימון`;
    if (r.status === 'frozen') return 'בהקפאה';
    if (r.status === 'done') return 'השבוע הושלם';
    if (r.status === 'idle') return 'עוד בלי אימון השבוע';
    if (r.gap && r.gap.state === 'gap') return `חסר: ${r.gap.label}, ${setsWord(r.gap.left)}`;
    return r.gap && r.gap.state === 'done' ? 'כל הסטים נעשו' : '';
  }

  const isFemale = g => /^(f|female|נ|נקבה|אישה|אשה)$/i.test(String(g || '').trim());

  window.MuscleMap = Object.freeze({
    KEYS, GROUPS, GROUP_OF, groupById, setLibrary, resolve, countSets, tally, planDays, planTally, weekStart, addDays,
    inWeek, weekTally, trainedDays, levels, rows, percents, gap, gapText, setsWord, weekNeed, weekStreak, wallRow, sortWall, wallText, isFemale,
  });
})();
