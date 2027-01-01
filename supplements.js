/* ══ 💊 תוספים: החישוב ══
   מה מתוכנן היום, רצף ימים לכל תוסף, אחוז התמדה, מי שכח, וצביעת התמונות
   בצבע של המאמן. בלי document ובלי רשת: הבדיקות טוענות את הקובץ לבד, והציור
   נמצא ב-supplements-ui.js.

   המאמן קובע את הרשימה (טבלת supplements), והמתאמן מסמן. הסימונים שמורים
   בשורה אחת ליום: supplement_days { date, taken: [מזהי תוספים] }.
   אין כאן המלצות ואין מינונים: מה שמוצג הוא רק מה שהמאמן (או העצמאי) כתב. */
(function () {
  const ALL_DAYS = Object.freeze([0, 1, 2, 3, 4, 5, 6]);
  const LETTERS = Object.freeze(['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש']);

  /* fj: לתמונה יש גם גרסה עם הכיתוב FJ, למי שאין לו לוגו משלו */
  const KINDS = Object.freeze([
    { id: 'creatine', label: 'קריאטין', name: 'קריאטין', img: 'creatine' },
    { id: 'whey', label: 'חלבון', name: 'אבקת חלבון', img: 'whey', fj: true },
    { id: 'omega', label: 'אומגה 3', name: 'אומגה 3', img: 'omega' },
    { id: 'vitd', label: 'ויטמין D', name: 'ויטמין D', img: 'vitd' },
    { id: 'magnesium', label: 'מגנזיום', name: 'מגנזיום', img: 'magnesium' },
    { id: 'zinc', label: 'אבץ', name: 'אבץ', img: 'zinc' },
    { id: 'other', label: 'אחר', name: '', img: 'jar', fj: true },
  ]);
  /* זריקה מהסייקל: לא בטופס, ולא נשמרת בטבלת התוספים */
  const SHOT = Object.freeze({ id: 'shot', label: 'זריקה', name: '', img: 'shot' });
  const kind = id => id === 'shot' ? SHOT : KINDS.find(k => k.id === id) || KINDS[KINDS.length - 1];
  const picFile = (id, fj) => { const k = kind(id); return k.img + (fj && k.fj ? '-fj' : ''); };

  /* מתי לוקחים, והשעה שהטופס מציע לתזכורת */
  const WHEN = Object.freeze([
    { t: 'עם ארוחת הבוקר', at: '08:00' }, { t: 'עם ארוחת הצהריים', at: '13:00' }, { t: 'עם ארוחת הערב', at: '20:00' },
    { t: 'לפני האימון', at: '17:00' }, { t: 'אחרי האימון', at: '19:00' }, { t: 'לפני השינה', at: '22:00' }, { t: 'בכל שעה ביום', at: '' },
  ]);

  /* ── תאריכים: YYYY-MM-DD בלבד, בחישוב UTC, כדי ששעון קיץ לא יזיז יום ── */
  const utc = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  const addDays = (d, n) => new Date(utc(d) + n * 86400000).toISOString().slice(0, 10);
  const dow = d => new Date(utc(d)).getUTCDay();
  const pad = n => String(n).padStart(2, '0');
  const localYmd = ts => { const d = new Date(ts); return isNaN(d) ? '' : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
  const hhmm = v => { const m = /^([01]\d|2[0-3]):([0-5]\d)(:\d\d)?/.exec(String(v || '')); return m ? `${m[1]}:${m[2]}` : null; };

  /* הטופס → שורה למסד. error: 'name' בלי שם, 'days' בלי אף יום */
  function clean(o) {
    const days = o.days == null ? [...ALL_DAYS] : [...new Set([].concat(o.days).map(Number))].filter(n => ALL_DAYS.includes(n)).sort();
    const row = { kind: (KINDS.find(k => k.id === o.kind) || KINDS[KINDS.length - 1]).id, name: cut(o.name, 60), dose: cut(o.dose, 60), timing: cut(o.timing, 40), remind_at: hhmm(o.remind_at), days, note: cut(o.note, 300) };
    return { row, error: !row.name ? 'name' : !days.length ? 'days' : null };
  }

  /* שורות supplement_days → תאריך → קבוצת מזהים */
  function takenMap(rows) {
    const m = new Map();
    (rows || []).forEach(r => { if (r && r.date) m.set(String(r.date).slice(0, 10), new Set(r.taken || [])); });
    return m;
  }
  const isOn = (s, map, d) => { const t = map.get(d); return !!t && t.has(s.id); };
  const dueOn = (s, d) => (Array.isArray(s.days) && s.days.length ? s.days : ALL_DAYS).map(Number).includes(dow(d));

  /* מאיזה יום הרשימה הנוכחית תקפה: יום ההוספה, או היום שבו שינו את ימי השבוע
     (days_since, נכתב במסד). לפני זה לא יודעים מה היה מתוכנן, ולכן לא קוראים לזה שכחה */
  const since = s => { const a = localYmd(s.created_at), b = String(s.days_since || '').slice(0, 10); return b > a ? b : a; };

  /* ימים רצופים, רק מהימים שבהם התוסף מתוכנן. היום שעוד לא סומן לא שובר.
     לפני שינוי הימים: סימון נספר, ורק שבוע שלם בלי סימון שובר */
  function streak(s, map, today) {
    const from = String(s.days_since || '').slice(0, 10); let n = 0, gap = 0;
    for (let i = 0; i < 400; i++) {
      const d = addDays(today, -i);
      if (from && d < from) { if (isOn(s, map, d)) { n++; gap = 0; } else if (++gap >= 7) break; continue; }
      if (!dueOn(s, d)) continue;
      if (isOn(s, map, d)) n++; else if (i > 0) break;
    }
    return n;
  }

  /* שבעת הימים שמסתיימים היום. edit: את היום ואת אתמול אפשר לסמן */
  function week(s, map, today) {
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i - 6), due = dueOn(s, date);
      return { date, letter: LETTERS[dow(date)], due, on: isOn(s, map, date), today: i === 6, edit: due && i >= 5 };
    });
  }

  /* כל יום = בלי טקסט. חסר יום אחד: "כל יום חוץ משבת", ואחרת רשימת הימים */
  const NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  function daysText(s) {
    const d = (Array.isArray(s.days) && s.days.length ? s.days : ALL_DAYS).map(Number), off = ALL_DAYS.filter(x => !d.includes(x));
    if (!off.length) return '';
    if (off.length === 1) return 'כל יום חוץ מ' + (off[0] === 6 ? 'שבת' : 'יום ' + NAMES[off[0]]);
    if (d.length === 1) return d[0] === 6 ? 'בשבת' : 'ביום ' + NAMES[d[0]];
    return 'ימים ' + ALL_DAYS.filter(x => d.includes(x)).map(x => LETTERS[x] + "'").join(', ');
  }

  /* ── הזריקות מהסייקל ── שורת cycles → פריטים שהכרטיס יודע להציג, כל אחד רק בימים
     שהמאמן מילא לו כמות. כדורים, חומר שעוד לא חולק לימים, טבעי, אוף סייקל וסייקל שעוד
     לא התחיל: לא מוצגים. אין להם רצף ואין תזכורת, ולא ממליצים כאן על כלום */
  const isNum = v => /^\d+([.,]\d+)?$|^\d{1,3}(,\d{3})+$/.test(v);
  const doseOn = (s, d) => { const v = s.doses[dow(d)]; return v ? v + (isNum(v) && s.unit ? ' ' + s.unit : '') : ''; };
  function shots(cycle, today) {
    const c = cycle || {}, start = String(c.start_date || '').slice(0, 10), seen = new Set();
    if (!c.status || c.status === 'natural' || c.status === 'off_cycle' || start > today || !Array.isArray(c.compounds)) return [];
    return c.compounds.map(x => {
      const name = String((x && x.name) || '').trim(), doses = ALL_DAYS.map(i => String((x && Array.isArray(x.days) ? x.days[i] : '') ?? '').trim());
      const days = ALL_DAYS.filter(i => doses[i]), unit = String((x && x.unit) || '');
      if (!name || !days.length || unit === 'כדורים' || seen.has(name)) return null;
      seen.add(name);
      const s = { id: 'shot:' + name, shot: name, kind: 'shot', name, doses, unit, days, timing: '', remind_at: null, note: '', created_at: start ? start + 'T12:00:00' : '' };
      return { ...s, dose: doseOn(s, today) };
    }).filter(Boolean);
  }
  /* כמות אחת לכל הימים, או כמות לכל יום */
  function doseText(s) {
    const v = [...new Set(s.days.map(i => s.doses[i]))];
    if (v.length === 1) return v[0] + (isNum(v[0]) && s.unit ? ' ' + s.unit : '');
    return s.days.map(i => `${LETTERS[i]}' ${s.doses[i]}`).join(', ') + (v.every(isNum) && s.unit ? ' ' + s.unit : '');
  }
  /* סימוני הזריקות נכנסים לאותה מפה של התוספים */
  function addShots(map, rows) {
    (rows || []).forEach(r => { const d = String(r.date).slice(0, 10), t = new Set(map.get(d) || []); (r.taken || []).forEach(n => t.add('shot:' + n)); map.set(d, t); });
    return map;
  }

  const byTime = (a, b) => a.shot || b.shot ? (b.shot ? 1 : 0) - (a.shot ? 1 : 0) : (hhmm(a.remind_at) || '99') < (hhmm(b.remind_at) || '99') ? -1 : (hhmm(a.remind_at) || '99') > (hhmm(b.remind_at) || '99') ? 1 : String(a.created_at || '') < String(b.created_at || '') ? -1 : 1;
  const sorted = list => (list || []).slice().sort(byTime);
  function day(list, map, today) {
    const items = sorted(list).filter(s => dueOn(s, today)).map(s => ({ s, on: isOn(s, map, today) }));
    return { items, done: items.filter(x => x.on).length, total: items.length };
  }

  /* רוחב כל אריח מתוך 6: שורות של שלושה, ומה שנשאר בשורות של שניים בהתחלה */
  function spans(n) {
    if (n === 1) return [6];
    const two = n % 3 === 0 ? 0 : n % 3 === 1 ? 4 : 2;
    return Array.from({ length: n }, (_, i) => i < two ? 3 : 2);
  }

  /* כמה נלקח מתוך מה שהיה מתוכנן ב-n הימים האחרונים, מיום ההוספה.
     היום ויום ההוספה נספרים רק אם סומנו: הבוקר, ותוסף שנוסף בערב, הם לא שכחה */
  function kept(s, map, today, n) {
    const from = since(s), days = n || 14; let done = 0, due = 0;
    for (let i = 0; i < days; i++) {
      const d = addDays(today, -i);
      if (from && d < from) break;
      if (!dueOn(s, d)) continue;
      const on = isOn(s, map, d);
      if ((i === 0 || d === from) && !on) continue;
      due++; if (on) done++;
    }
    return { done, due };
  }

  /* ── קיר המתאמנים ── שורה למתאמן שיש לו רשימה, אחרת null */
  function wallRow(client, list, rows, today) {
    if (!list || !list.length) return null;
    const map = takenMap(rows), d = day(list, map, today);
    let done = 0, due = 0;
    list.forEach(s => { const k = kept(s, map, today); done += k.done; due += k.due; });
    /* ימים רצופים לפני היום שהיה בהם מה לקחת ולא סומן כלום. הדף טוען חודש אחורה */
    let missed = 0;
    for (let i = 1; i <= 30; i++) {
      const y = addDays(today, -i), had = list.filter(s => dueOn(s, y) && since(s) < y);
      if (list.every(s => since(s) >= y)) break;
      if (!had.length) continue;
      if (had.some(s => isOn(s, map, y))) break;
      missed++;
    }
    const status = missed && !d.done ? 'forgot' : !d.total ? 'rest' : d.done === d.total ? 'done' : 'part';
    return { email: client.email, name: client.name || client.email, female: client.gender === 'female', client, items: d.items, done: d.done, total: d.total, missed, pct: due ? Math.round(done / due * 100) : null, status };
  }
  const ORDER = ['forgot', 'part', 'done', 'rest'];
  const sortWall = rows => rows.slice().sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (b.missed - a.missed) || ((a.pct == null ? 101 : a.pct) - (b.pct == null ? 101 : b.pct)) || String(a.name).localeCompare(String(b.name), 'he'));
  const missedText = n => n === 1 ? 'אתמול' : n >= 30 ? 'כבר חודש' : `כבר ${n} ימים`;
  function wallText(r) {
    if (r.status === 'forgot') return (r.female ? 'לא סימנה ' : 'לא סימן ') + missedText(r.missed);
    if (r.status === 'rest') return 'אין תוספים להיום';
    if (r.status === 'done') return 'הכול נלקח היום';
    const left = r.total - r.done;
    return left === 1 ? 'עוד אחד להיום' : `עוד ${left} להיום`;
  }

  /* ── צבע המאמן על התמונות ──
     בכל קובץ שתי תמונות זו לצד זו: משמאל התוסף בגוון ניטרלי, ומימין מסכה:
     אדום = חלק בצבע המותג (מכסה, כף, כמוסה), ירוק = פס או כיתוב מתכת. */
  const DEF = { brand: [255, 107, 0], trim: [255, 198, 92] };
  function colors(rgb, light) {
    const b = /^\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*$/.exec(String(rgb || '')), l = /^\s*#([0-9a-f]{6})\s*$/i.exec(String(light || ''));
    return { brand: b ? [+b[1], +b[2], +b[3]] : DEF.brand.slice(), trim: l ? [0, 2, 4].map(i => parseInt(l[1].slice(i, i + 2), 16)) : DEF.trim.slice() };
  }
  /* d: הפיקסלים של כל הקובץ (רוחב w, גובה h). משנה את החצי השמאלי במקום.
     הצל נשאר כהה, אמצע הגוון הוא הצבע עצמו, והברק נשאר לבן */
  function tint(d, w, h, brand, trim) {
    const half = w >> 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < half; x++) {
      const i = (y * w + x) * 4, m = i + half * 4, r = d[m] / 255, g = d[m + 1] / 255, k = Math.min(1, r + g);
      if (k < 0.02 || !d[i + 3]) continue;
      const v = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
      const lit = Math.min(1, v / (r >= g ? 0.72 : 0.62)), hi = Math.max(0, (v - 0.80) / 0.20) * 0.75;
      for (let c = 0; c < 3; c++) {
        const col = (brand[c] * r + trim[c] * g) / (r + g), out = col * lit + (255 - col * lit) * hi;
        d[i + c] = d[i + c] * (1 - k) + out * k;
      }
    }
  }

  /* ══ הזמנה מהמאמן ══ רק תוספי תזונה. זריקה מהסייקל, הורמון, תרופה או פפטיד לא
     נכנסים להזמנה, גם אם מישהו רשם אותם ברשימה תחת "אחר". */
  const NOT_FOOD = /פפטיד|הורמון|סטרואיד|סארמ|טסט(?![א-ת])|טסטוס|רטא(?![א-ת])|סמגלוטיד|טירזפטיד|אוזמפיק|מונג'?רו|אינסולין|קלנבוטרול|peptid|hormon|steroid|sarm|testo|ghk|bpc|tb-?500|semaglu|tirzep|retatru|ozempic|mounjaro|insulin|clenbut|\b(?:hgh|gh|reta|npp|igf)\b/i;
  const canOrder = s => !s.shot && !NOT_FOOD.test(s.name || '');
  const ORDER_TAG = '🛒 הזמנת תוספים', MAX_QTY = 9;
  /* items: [{ name, qty }] */
  const orderLines = items => items.map(x => '• ' + x.name + (x.qty > 1 ? ' (' + x.qty + ' יחידות)' : '')).join('\n');
  const orderChat = items => ORDER_TAG + ':\n' + orderLines(items);
  /* שם פרטי רק כשהוא באמת נראה כמו שם: אצל חלק מהמאמנים השדה מתחיל בשם העסק */
  function orderText(items, o) {
    const first = String((o && o.coach) || '').trim().split(/\s+/)[0], hi = /^[א-ת]{2,}$/.test(first) ? 'היי ' + first + ', ' : 'היי, ';
    return hi + 'אשמח להזמין תוספים:\n' + orderLines(items) + (o && o.name ? '\n\n' + o.name : '');
  }
  /* ההודעה בצ'אט → שורה אחת לכרטיס של המאמן */
  const orderItems = text => String(text || '').startsWith(ORDER_TAG) ? String(text).split('\n').slice(1).map(x => x.replace(/^•\s*/, '').trim()).filter(Boolean).join(', ') : '';

  window.Supp = Object.freeze({
    KINDS, WHEN, LETTERS, ALL_DAYS, kind, picFile, addDays, dow, localYmd, hhmm, clean, takenMap, isOn, dueOn, daysText, shots, doseOn, doseText, addShots, streak, week, sorted, day, spans, kept,
    wallRow, sortWall, wallText, missedText, colors, tint, canOrder, orderChat, orderText, orderItems, ORDER_TAG, MAX_QTY,
  });
})();
