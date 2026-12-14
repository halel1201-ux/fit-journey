/* ══ 🔬 ניתוח טכניקה מסרטון סט — בצד המאמן (coach.html) ══
   המאמן פותח סרטון סט מהצ'אט ומקבל, על המכשיר שלו: מספר חזרות, טווח
   תנועה וקצב לכל חזרה, עקביות, ובתרגילי סקוואט / דדליפט / היפ טראסט /
   לחיצת רגליים גם ציון מתוך 100 שבנוי מהורדות גלויות. הוא עובר על
   התוצאה, מוריד מה שלא מסכים איתו, ורק אז שולח למתאמן.

   כאן רק החישוב, מנקודות הגוף שהמנוע (MediaPipe, ב-form-check-ui.js)
   מצא בכל דגימה: 33 נקודות, [x, y, visibility], מנורמלות לפריים.
   שום דבר כאן לא נוגע ב-document, והקובץ נבדק בלי דפדפן
   (tests/form-check.test.mjs). טבלת התרגילים נקראת מ-window.FilmGuide
   בזמן הניתוח, לא בזמן הטעינה.

   עיקרון מנחה: בלי דיוק מזויף. מעלות וציון מוצגים רק כשהגוף נעקב
   בצורה יציבה (שער האיכות), וזווית נמדדת רק כשאורכי הגפיים יציבים
   (צילום מהצד ולא באלכסון). כל מספר שמשפיע על התוצאה נמצא ב-CONFIG. */
(function () {
  /* אינדקסים של MediaPipe Pose: שמאל / ימין */
  const IDX = {
    l: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27, heel: 29, foot: 31 },
    r: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28, heel: 30, foot: 32 },
  };
  /* כל מפרק = שלוש נקודות, הזווית באמצעית */
  const JOINTS = {
    knee: ['hip', 'knee', 'ankle'],
    hip: ['shoulder', 'hip', 'knee'],
    elbow: ['shoulder', 'elbow', 'wrist'],
    shoulder: ['elbow', 'shoulder', 'hip'],
    ankle: ['knee', 'ankle', 'foot'],
  };
  const JOINT_HE = { knee: 'ברך', hip: 'ירך', elbow: 'מרפק', shoulder: 'כתף', ankle: 'קרסול' };

  function deepFreeze(o) {
    if (o && typeof o === 'object' && !Object.isFrozen(o)) {
      Object.freeze(o);
      Object.keys(o).forEach(k => deepFreeze(o[k]));
    }
    return o;
  }

  /* המקום היחיד למספרים. analyze(input, overrides) ממזג מעליו עותק,
     כך שהלל יכול לשנות סף בלי לגעת בקוד, וברירת המחדל לא משתנה. */
  const CONFIG = deepFreeze({
    sample:  { fps: 10, slowFps: 6, slowStepMs: 150, probeSteps: 15, maxSeconds: 180, maxSide: 480 },
    track:   { minVis: 0.5, minDetRate: 0.6, maxGapSec: 0.5 },
    reps:    { minRange: 20, promFrac: 0.30, promMin: 12, edgeFrac: 0.10, noiseFrac: 0.40,
               gapSec: 3, gapMul: 2.5, minReps: 2, minRepSec: 0.6, maxRepSec: 15, capN: 8, cvCap: 0.6 },
    quality: { minCover: 0.85, maxCvRom: 0.25, maxCvDur: 0.40, minBone: 0.60 },
    consistency: { partialFrac: 0.75, fadeFrac: 0.85 },
    tempo:   { fastEcc: 1.0 },
    squat:   { depthFull: -0.05, depthShallow: -0.25, leanMax: 60, hipsFirstKnee: 15, hipsFirstLean: 8,
               hipsFirstWindow: 0.4, hipsFirstShare: 0.3, lockKnee: 160 },
    hinge:   { lockHip: 165, rdlKneeMin: 130, barDrift: 0.30 },
    thrust:  { lockHip: 160, kneeTopMin: 75, kneeTopMax: 110 },
    legpress:{ kneeFull: 95, kneeShallow: 110, kneeLock: 176 },
    /* נעילה (squatLock, pressLock) ומסלול מוט (barPath) על 0 בכוונה:
       מפתחי גוף מחזיקים מתח במקום לנעול, ומסלול המוט עוד לא כויל.
       ממצא של 0 נקודות עדיין מוצג, כשורת "לידיעה". */
    points:  { partialEach: 4, partialCap: 16, fade: 6, fastEcc: 8,
               depthAbove: 8, depthShallow: 20, hipsFirst: 10, lean: 5, squatLock: 0, barPath: 0,
               hingeLock: 8, rdlKnee: 10, thrustLock: 15, thrustShin: 5,
               pressAbove: 8, pressShallow: 20, pressLock: 0 },
  });

  /* מיזוג עמוק בלי לגעת במקור. מספר מחליף רק מספר */
  function merge(base, over) {
    const out = {};
    for (const k of Object.keys(base)) {
      const b = base[k], o = over && typeof over === 'object' ? over[k] : undefined;
      if (b && typeof b === 'object') out[k] = merge(b, o);
      else out[k] = (o !== undefined && typeof o === typeof b) ? o : b;
    }
    return out;
  }

  /* ── חשבון ── */
  const num = v => v != null && isFinite(v);
  function quant(a, p) {
    const b = a.filter(num).sort((x, y) => x - y);
    return b.length ? b[Math.min(b.length - 1, Math.floor(p * b.length))] : null;
  }
  function median(a) {
    const b = a.filter(num).sort((x, y) => x - y);
    const n = b.length;
    if (!n) return null;
    return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2;
  }
  function mean(a) {
    const b = a.filter(num);
    return b.length ? b.reduce((s, v) => s + v, 0) / b.length : null;
  }
  /* סטיית תקן של האוכלוסייה חלקי הממוצע */
  function cv(a) {
    const m = mean(a);
    if (!m) return 0;
    const b = a.filter(num);
    return Math.sqrt(b.reduce((s, v) => s + (v - m) * (v - m), 0) / b.length) / Math.abs(m);
  }
  const r1 = v => (num(v) ? Math.round(v * 10) / 10 : null);
  const r2 = v => (num(v) ? Math.round(v * 100) / 100 : null);
  const r3 = v => (num(v) ? Math.round(v * 1000) / 1000 : null);

  /* ── גאומטריה. הכל במרחב ריבועי: x כפול היחס רוחב/גובה. בלי זה כל
     זווית בסרטון לאורך מתעקמת ── */
  function angle(a, b, c, aspect) {
    const k = aspect || 1;
    const ax = (a[0] - b[0]) * k, ay = a[1] - b[1];
    const cx = (c[0] - b[0]) * k, cy = c[1] - b[1];
    const d = Math.hypot(ax, ay) * Math.hypot(cx, cy);
    if (!d) return null;
    return Math.acos(Math.max(-1, Math.min(1, (ax * cx + ay * cy) / d))) * 180 / Math.PI;
  }
  /* הטיית הקו אגן→כתף מהאנך: 0 = זקוף, 90 = אופקי */
  function lean(top, bottom, aspect) {
    const dx = Math.abs((top[0] - bottom[0]) * (aspect || 1)), dy = Math.abs(top[1] - bottom[1]);
    return Math.atan2(dx, dy) * 180 / Math.PI;
  }
  function dist(p, q, aspect) { return Math.hypot((p[0] - q[0]) * (aspect || 1), p[1] - q[1]); }
  const visOf = p => (p && num(p[2]) ? p[2] : 0);
  const det = f => !!(f && f.pts);

  /* הצד שפונה למצלמה: הנראות הממוצעת של כתף, מרפק, שורש כף יד, אגן,
     ברך וקרסול. תיקו → שמאל */
  function pickSide(frames) {
    const keys = ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'];
    let l = 0, r = 0, n = 0;
    (frames || []).forEach(f => {
      if (!det(f)) return;
      n++;
      keys.forEach(k => { l += visOf(f.pts[IDX.l[k]]); r += visOf(f.pts[IDX.r[k]]); });
    });
    const visL = n ? l / (n * keys.length) : 0, visR = n ? r / (n * keys.length) : 0;
    return { side: visL >= visR ? 'l' : 'r', visL: r3(visL), visR: r3(visR) };
  }

  /* זווית המפרק בכל דגימה; null כשאין גוף או שאחת משלוש הנקודות לא נראית */
  function series(frames, joint, side, aspect, cfg) {
    const minVis = (cfg || CONFIG).track.minVis;
    const ix = JOINTS[joint].map(n => IDX[side][n]);
    return (frames || []).map(f => {
      if (!det(f)) return null;
      const p = ix.map(i => f.pts[i]);
      if (p.some(q => !q || !(visOf(q) >= minVis))) return null;
      return angle(p[0], p[1], p[2], aspect);
    });
  }

  /* (1) חור קצר (עד maxGapSec) עם ערך משני הצדדים מתמלא בקו ישר;
     (2) חציון של 3 — מוריד קפיצה בודדת; (3) ממוצע של 3. null נשאר null. */
  function smooth(arr, fps, cfg) {
    const g = Math.round((cfg || CONFIG).track.maxGapSec * (fps || 10));
    const o = arr.slice();
    let i = 0;
    while (i < o.length) {
      if (o[i] != null) { i++; continue; }
      let j = i;
      while (j < o.length && o[j] == null) j++;
      if (i > 0 && j < o.length && j - i <= g) {
        for (let k = i; k < j; k++) o[k] = o[i - 1] + (o[j] - o[i - 1]) * (k - i + 1) / (j - i + 1);
      }
      i = j;
    }
    const med = o.map((v, k) => {
      if (v == null) return null;
      const w = [o[k - 1], v, o[k + 1]].filter(x => x != null).sort((a, b) => a - b);
      return w[Math.floor(w.length / 2)];
    });
    return med.map((v, k) => {
      if (v == null) return null;
      let t = 0, c = 0;
      for (let q = k - 1; q <= k + 1; q++) if (med[q] != null) { t += med[q]; c++; }
      return t / c;
    });
  }

  /* זיגזג עם בולטות: נקודת קיצון נרשמת רק אחרי שהאות התרחק ממנה
     ב-prom לפחות. מחזיר קיצונים לסירוגין max / min. */
  function extrema(s, prom) {
    const out = [];
    const i0 = s.findIndex(v => v != null);
    if (i0 < 0) return out;
    let hi = i0, lo = i0, dir = 0;
    for (let i = i0 + 1; i < s.length; i++) {
      const v = s[i];
      if (v == null) continue;
      if (v > s[hi]) hi = i;
      if (v < s[lo]) lo = i;
      if (dir >= 0 && s[hi] - v >= prom) { out.push({ i: hi, v: s[hi], type: 'max' }); dir = -1; lo = i; hi = i; }
      else if (dir <= 0 && v - s[lo] >= prom) { out.push({ i: lo, v: s[lo], type: 'min' }); dir = 1; hi = i; lo = i; }
    }
    if (dir > 0) out.push({ i: hi, v: s[hi], type: 'max' });
    else if (dir < 0) out.push({ i: lo, v: s[lo], type: 'min' });
    return out;
  }

  /* חלוקה לחזרות לסוג מנוחה אחד ('max' = המפרק פתוח במנוחה, כמו
     בסקוואט; 'min' = סגור). זה בדיוק ההיגיון שכויל על סרטונים אמיתיים:
     בסרטון יש 10–15 שניות של עמידה לפני הסט ואחריו, ולכן קצוות החזרה
     נחתכים (edgeFrac), ותנועות בודדות מחוץ לסט נזרקות (האשכול הארוך). */
  function segmentReps(s, fps, rest, cfg) {
    const c = (cfg || CONFIG).reps;
    const empty = { reps: [], cvRom: 0, cvDur: 0, score: 0 };
    const hi = quant(s, 0.95), lo = quant(s, 0.05);
    if (hi == null) return empty;
    const R = hi - lo;
    if (!(R >= c.minRange)) return empty;
    const prom = Math.max(c.promMin, c.promFrac * R);
    const ex = extrema(s, prom);
    let reps = [];
    for (let k = 0; k + 2 < ex.length; k++) {
      const a = ex[k], m = ex[k + 1], b = ex[k + 2];
      if (a.type !== rest || b.type !== rest) continue;
      const amp1 = Math.abs(a.v - m.v), amp2 = Math.abs(b.v - m.v);
      let i0 = m.i;
      while (i0 > a.i && s[i0] != null && Math.abs(s[i0] - a.v) > c.edgeFrac * amp1) i0--;
      if (s[i0] == null) i0++;
      let i1 = m.i;
      while (i1 < b.i && s[i1] != null && Math.abs(s[i1] - b.v) > c.edgeFrac * amp2) i1++;
      if (s[i1] == null) i1--;
      reps.push({ ia: a.i, im: m.i, ib: b.i, i0, i1, t0: i0 / fps, tm: m.i / fps, t1: i1 / fps,
        rom: Math.min(amp1, amp2), out: (m.i - i0) / fps, back: (i1 - m.i) / fps });
    }
    reps = reps.filter(r => r.t1 - r.t0 >= c.minRepSec && r.t1 - r.t0 <= c.maxRepSec);
    if (reps.length >= 2) {
      const mr = median(reps.map(r => r.rom));
      reps = reps.filter(r => r.rom >= c.noiseFrac * mr);
    }
    if (reps.length >= 2) {
      const gap = Math.max(c.gapSec, c.gapMul * median(reps.map(r => r.t1 - r.t0)));
      let best = [], cur = [];
      reps.forEach(r => {
        if (cur.length && r.t0 - cur[cur.length - 1].t1 > gap) { if (cur.length > best.length) best = cur; cur = []; }
        cur.push(r);
      });
      if (cur.length > best.length) best = cur;
      reps = best;
    }
    const roms = reps.map(r => r.rom), durs = reps.map(r => r.t1 - r.t0);
    const cvRom = cv(roms), cvDur = cv(durs);
    const score = reps.length >= c.minReps
      ? median(roms) * Math.min(reps.length, c.capN) * (1 - Math.min(c.cvCap, cvRom)) * (1 - Math.min(c.cvCap, cvDur))
      : 0;
    return { reps, cvRom, cvDur, score };
  }

  /* יציבות אורך של מקטע (P10 / P90) בתוך הסט. בצילום באלכסון הירך
     "מתקצרת" ומתארכת מפריים לפריים, והזווית שנמדדת שקרית — גם כשספירת
     החזרות נכונה */
  function segStability(frames, ia, ib, aspect, a, b, minVis) {
    const v = [];
    for (let i = a; i <= b; i++) {
      const f = frames[i];
      if (!det(f)) continue;
      const p = f.pts[ia], q = f.pts[ib];
      if (!p || !q || visOf(p) < minVis || visOf(q) < minVis) continue;
      v.push(dist(p, q, aspect));
    }
    if (v.length < 6) return 0;
    const p90 = quant(v, 0.9);
    return p90 ? quant(v, 0.1) / p90 : 0;
  }

  /* לכל מפרק ולשני סוגי המנוחה: חזרות, כיסוי (כמה מהדגימות בסט
     נמדדו באמת, לפני מילוי), יציבות עצמות, וציון. ממוין מהטוב */
  function candidates(frames, fps, aspect, side, joints, cfg) {
    const c = cfg || CONFIG;
    const out = [];
    joints.forEach(joint => {
      const raw = series(frames, joint, side, aspect, c);
      const s = smooth(raw, fps, c);
      const names = JOINTS[joint].map(n => IDX[side][n]);
      ['max', 'min'].forEach(rest => {
        const seg = segmentReps(s, fps, rest, c);
        let cover = 0, bone = 0;
        if (seg.reps.length) {
          const a = seg.reps[0].i0, b = seg.reps[seg.reps.length - 1].i1;
          let n = 0, k = 0;
          for (let i = a; i <= b; i++) { n++; if (raw[i] != null) k++; }
          cover = n ? k / n : 0;
          bone = Math.min(segStability(frames, names[0], names[1], aspect, a, b, c.track.minVis),
            segStability(frames, names[1], names[2], aspect, a, b, c.track.minVis));
        }
        const cand = { joint, rest, reps: seg.reps, cvRom: seg.cvRom, cvDur: seg.cvDur, cover, bone, score: seg.score };
        /* האות עצמו לשימוש פנימי — לא נכנס ל-JSON */
        Object.defineProperty(cand, 's', { value: s, enumerable: false });
        Object.defineProperty(cand, 'raw', { value: raw, enumerable: false });
        out.push(cand);
      });
    });
    return out.sort((x, y) => y.score - x.score);
  }

  /* ── הטקסט, מילה במילה ── */
  const NOTICE = {
    oblique: 'הסרטון צולם באלכסון, ולכן אין מדידת זוויות ואין ציון. החזרות, הקצב והעקביות נמדדו.',
    no_body: 'לא הצלחנו לעקוב אחרי הגוף בסרטון הזה. בדרך כלל זה מכשיר שמסתיר את הגוף, צילום מרחוק או תאורה חלשה.',
    no_reps: 'לא זיהינו חזרות בסרטון הזה.',
    unstable: 'המעקב אחרי הגוף לא יציב מספיק בסרטון הזה, ולכן אין נתונים. צילום מהצד, עם כל הגוף בפריים, פותר את זה ברוב המקרים.',
    no_score: 'לתרגיל הזה אין ציון. מוצגות מדידות בלבד.',
  };
  const DISCLAIMER = 'הערכה אוטומטית מסרטון דו-ממדי. המאמן עבר עליה לפני השליחה. היא לא אבחנה רפואית ולא מחליפה בדיקה של איש מקצוע.';
  const deg = v => String(Math.round(v));
  const sec = v => (num(v) ? (Math.round(v * 10) / 10).toFixed(1) : '–');

  function notice(id) { return { id, text: NOTICE[id] }; }

  function untracked(base, reason, q, primary) {
    return Object.assign(base, {
      primary: primary || null,
      quality: Object.assign({ tracked: false, reason, detRate: 0, cover: 0, cvRom: 0, cvDur: 0, bone: 0, repsOk: false, anglesOk: false }, q),
      span: null, reps: [], summary: null, metrics: {}, findings: [], score: null, deductions: [],
      angleSeries: [], notice: notice(reason),
    });
  }

  /* הודעת הסרטון בצ'אט → שם התרגיל והיום. שם היום עצמו מכיל לפעמים
     סוגריים ו-" — ", ולכן התרגיל הוא מה שאחרי ה-"— " הראשון ולפני
     קבוצת הסוגריים המאוזנת האחרונה. "תרגיל 3" = תרגיל לא ידוע. */
  function parseSetMessage(content) {
    const s = String(content || '');
    if (s.indexOf('תיעוד סט') < 0) return null;
    let i = s.indexOf('— ');
    if (i < 0) i = s.indexOf('- ');
    const rest = i >= 0 ? s.slice(i + 2).trim() : '';
    let exercise = rest, day = '';
    if (rest.endsWith(')')) {
      let depth = 0, j = rest.length - 1;
      for (; j >= 0; j--) {
        if (rest[j] === ')') depth++;
        else if (rest[j] === '(' && --depth === 0) break;
      }
      if (j >= 0) { day = rest.slice(j + 1, -1).trim(); exercise = rest.slice(0, j).trim(); }
    }
    if (/^תרגיל \d+$/.test(exercise)) exercise = '';
    return { exercise, day };
  }

  /* ── הניתוח ── */
  function analyze(input, overrides) {
    const cfg = merge(CONFIG, overrides);
    const inp = input || {};
    const frames = Array.isArray(inp.frames) ? inp.frames : [];
    const fps = +inp.fps || cfg.sample.fps;
    const aspect = +inp.aspect || 1;
    const exercise = String(inp.exercise || '').trim();
    const FG = (typeof window !== 'undefined' && window.FilmGuide) || null;
    let family = null;
    if (FG && inp.familyId !== 'auto') {
      family = (inp.familyId && FG.familyById && FG.familyById(inp.familyId)) || (FG.familyOf ? FG.familyOf(exercise) : null);
    }
    const base = { v: 1, exercise, family: family ? family.id : null, pattern: family ? family.pattern : null, side: null, fps };

    const detRate = frames.length ? frames.filter(det).length / frames.length : 0;
    if (detRate < cfg.track.minDetRate) return untracked(base, 'no_body', { detRate: r3(detRate) });

    let side = pickSide(frames).side;
    /* ספליט סקוואט: הרגל העובדת היא זו שעל הרצפה (הקרסול הנמוך יותר
       בפריים). כשאי אפשר להבדיל — הצד שפונה למצלמה */
    if (family && family.id === 'split_squat') {
      const ys = s => median(frames.filter(det).map(f => (f.pts[IDX[s].ankle] || [])[1]));
      const ly = ys('l'), ry = ys('r');
      if (num(ly) && num(ry) && Math.abs(ly - ry) > 0.03) side = ly > ry ? 'l' : 'r';
    }
    base.side = side;

    const joints = ['knee', 'hip', 'elbow', 'shoulder'].concat(family && family.joint === 'ankle' ? ['ankle'] : []);
    const cands = candidates(frames, fps, aspect, side, joints, cfg);
    const q = cfg.quality;
    const gate = c => c.reps.length >= cfg.reps.minReps && c.cover >= q.minCover && c.cvRom <= q.maxCvRom && c.cvDur <= q.maxCvDur;
    let pick = null, source = 'auto';
    if (family && family.joint) {
      const best = cands.find(c => c.joint === family.joint);
      if (best && gate(best)) { pick = best; source = 'family'; }
    }
    if (!pick) pick = cands[0];
    const qual = {
      detRate: r3(detRate), cover: r3(pick ? pick.cover : 0), cvRom: r3(pick ? pick.cvRom : 0),
      cvDur: r3(pick ? pick.cvDur : 0), bone: r3(pick ? pick.bone : 0),
    };
    if (!pick || pick.reps.length < cfg.reps.minReps) return untracked(base, 'no_reps', qual);
    const primary = { joint: pick.joint, rest: pick.rest, source };
    if (!gate(pick)) return untracked(base, 'unstable', qual, primary);
    const anglesOk = pick.bone >= q.minBone;

    /* שלבים: החלק שבו הזווית יורדת הוא "סגירה". הירידה (אקסצנטרי)
       נקבעת לפי כיוון המשפחה, ורק כשהמפרק שנבחר הוא המפרק של המשפחה.
       אחרת — "הלוך" ו"חזור", בלי לנחש. */
    const eccKnown = !!(family && family.ecc && family.joint === pick.joint);
    const closingIsOut = pick.rest === 'max';
    const roms = pick.reps.map(r => r.rom);
    const top3 = roms.slice().sort((a, b) => b - a);
    const best = top3.length >= 3 ? median(top3.slice(0, 3)) : top3[0];
    const reps = pick.reps.map((r, k) => {
      const closing = closingIsOut ? r.out : r.back, opening = closingIsOut ? r.back : r.out;
      let ecc = null, con = null;
      if (eccKnown) {
        ecc = family.ecc === 'closing' ? closing : opening;
        con = family.ecc === 'closing' ? opening : closing;
      }
      const rep = { n: k + 1, t0: r2(r.t0), tm: r2(r.tm), t1: r2(r.t1), i0: r.i0, im: r.im, i1: r.i1,
        rom: anglesOk ? r1(r.rom) : null, romPct: best ? Math.round(r.rom / best * 100) : null,
        ecc: r2(ecc), con: r2(con), out: r2(r.out), back: r2(r.back),
        partial: !!best && r.rom < cfg.consistency.partialFrac * best };
      /* נקודות הקיצון של החזרה, לבדיקות הדפוס — לא לתצוגה */
      Object.defineProperty(rep, '_x', { value: { ia: r.ia, ib: r.ib, rom: r.rom }, enumerable: false });
      return rep;
    });
    const n = reps.length;
    let fade = false, fadePct = null;
    if (n >= 6) {
      const third = Math.floor(n / 3);
      const ratio = mean(roms.slice(n - third)) / mean(roms.slice(0, third));
      fadePct = Math.round(ratio * 100);
      fade = ratio < cfg.consistency.fadeFrac;
    }
    const summary = {
      count: n,
      romMedian: anglesOk ? r1(median(roms)) : null,
      romBest: anglesOk ? r1(best) : null,
      eccMedian: eccKnown ? r2(median(reps.map(r => r.ecc))) : null,
      conMedian: eccKnown ? r2(median(reps.map(r => r.con))) : null,
      outMedian: r2(median(reps.map(r => r.out))),
      backMedian: r2(median(reps.map(r => r.back))),
      partial: reps.filter(r => r.partial).map(r => r.n),
      fade, fadePct,
    };
    const result = Object.assign(base, {
      primary,
      quality: Object.assign({ tracked: true, reason: null }, qual, { repsOk: true, anglesOk }),
      span: { t0: reps[0].t0, t1: reps[n - 1].t1 },
      reps, summary, metrics: {}, findings: [], score: null, deductions: [],
      angleSeries: pick.s.map(r1),
      notice: anglesOk ? null : notice('oblique'),
    });
    return result;
  }

  /* ── שורות לכרטיסים במסך ── */
  function summaryLines(r) {
    if (!r || !r.quality || !r.quality.tracked || !r.summary) return [];
    const s = r.summary;
    return [
      s.count + ' חזרות',
      r.quality.anglesOk && num(s.romMedian)
        ? 'טווח תנועה: ' + deg(s.romMedian) + '° (' + JOINT_HE[r.primary.joint] + ')'
        : 'טווח תנועה: יחסי בלבד',
      num(s.eccMedian) && num(s.conMedian)
        ? 'קצב: ירידה ' + sec(s.eccMedian) + ' ש׳ · עלייה ' + sec(s.conMedian) + ' ש׳'
        : 'קצב: הלוך ' + sec(s.outMedian) + ' ש׳ · חזור ' + sec(s.backMedian) + ' ש׳',
      'צד מצולם: ' + (r.side === 'r' ? 'ימין' : 'שמאל'),
    ];
  }

  window.FormCheck = {
    CONFIG, IDX, JOINTS, JOINT_HE, NOTICE, DISCLAIMER,
    angle, lean, pickSide, series, smooth, extrema, segmentReps, candidates, analyze,
    parseSetMessage, summaryLines,
  };
})();
