/* ══ 🔬 ניתוח טכניקה — המנוע, דגימת הסרטון והמסך של המאמן ══
   החישוב עצמו ב-form-check.js. כאן מה שצריך דפדפן: טעינת MediaPipe Pose,
   מעבר על הסרטון פריים אחרי פריים על המכשיר של המאמן, וציור השלד.

   שום דבר לא נטען עד שהמאמן לוחץ "התחל ניתוח": המנוע הוא כ-24MB
   (WASM ומודל), והמתאמן לעולם לא טוען אותו. הקבצים מגיעים מ-jsDelivr
   ומגוגל בגרסה נעוצה, ונשמרים רק במטמון ה-HTTP של הדפדפן — sw.js
   מדלג עליהם, כדי שלא ייכתבו למטמון האפליקציה בכל ניתוח ויימחקו בכל גרסה.
   הסרטון לא נשלח לשום מקום: נקרא מהקישור שכבר בצ'אט ומנותח במקום. */
(function () {
  /* גרסה נעוצה. 0.10.35 ולא 1.x: רק בה יש גם בנייה בלי SIMD,
     שאייפון עם iOS 15.0–16.3 צריך. FilesetResolver בוחר לבד. */
  const MP_VERSION = '0.10.35';
  const MP_BASE  = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION;
  /* /1/ בנתיב הוא הגרסה הנעוצה של המודל. לעולם לא /latest/ */
  const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

  /* ── עזרים טהורים (נבדקים בלי דפדפן) ── */

  /* המספרים: מ-FormCheck.CONFIG כשהוא טעון, כדי שכל מספר יישב במקום
     אחד. הגיבוי כאן רק למקרה שהליבה לא נטענה, ובדיקה מוודאת שהוא זהה
     לערכים ב-CONFIG. */
  const CONFIG_FALLBACK = {
    sample: { fps: 10, slowFps: 6, slowStepMs: 150, probeSteps: 15, maxSeconds: 180, maxSide: 480 },
    track: { minVis: 0.5 },
    ui: { netProbeMs: 5000, brandWaitMs: 5000 },
  };
  function conf(section) {
    const FC = typeof window !== 'undefined' && window.FormCheck;
    return (FC && FC.CONFIG && FC.CONFIG[section]) || CONFIG_FALLBACK[section];
  }
  /* הגדרות הדגימה. מקבל גם את CONFIG כולו וגם את sample לבד */
  function sampleCfg(cfg) {
    if (cfg && cfg.sample) return cfg.sample;
    if (cfg && cfg.fps) return cfg;
    return conf('sample');
  }

  /* המיתוג לדוח. src: אובייקט, הבטחה, או פונקציה שמחזירה אחד מהם.
     מחכים לו עד ms. אחרי זה, או כשהגיע ריק או נכשל, ממשיכים עם המיתוג
     שכבר הגיע קודם (last), ואם אין כזה בלי מיתוג. כך שאילתה שנתקעה לא
     משאירה את המסך על "מכין דוח…" עם כל הכפתורים נעולים.
     keep(b) נקרא על כל מיתוג מלא שמגיע, גם אחרי הזמן, בשביל הדוח הבא */
  function brandWithin(src, ms, last, keep) {
    const full = b => !!b && typeof b === 'object' && Object.keys(b).length > 0;
    const now = () => { const b = typeof last === 'function' ? last() : last; return full(b) ? b : {}; };
    return new Promise(res => {
      const t = setTimeout(() => res(now()), ms);
      let p;
      try { p = Promise.resolve(typeof src === 'function' ? src() : src); }
      catch (e) { p = Promise.resolve(null); }
      p.then(b => b, () => null).then(b => {
        if (full(b) && keep) keep(b);
        clearTimeout(t);
        res(full(b) ? b : now());
      });
    });
  }

  /* כמה דגימות ובאיזה קצב. סרטון ארוך מהתקרה נחתך, והמסך אומר את זה.
     ה-1e-6: 65.3 × 10 יוצא בנקודה צפה 652.99…, והדגימה האחרונה נופלת */
  function planSampling(duration, cfg) {
    const s = sampleCfg(cfg);
    const d = Math.max(0, +duration || 0);
    const seconds = Math.min(d, s.maxSeconds);
    return { fps: s.fps, count: Math.floor(seconds * s.fps + 1e-6), seconds, clipped: d > s.maxSeconds };
  }

  /* גודל הקנבס לזיהוי: הצלע הארוכה עד maxSide, לעולם לא הגדלה.
     aspect = רוחב / גובה של הקנבס, כי הנקודות מנורמלות אליו. */
  function frameSize(vw, vh, maxSide) {
    const sc = Math.min(1, maxSide / Math.max(vw, vh));
    const w = Math.max(1, Math.round(vw * sc)), h = Math.max(1, Math.round(vh * sc));
    return { w, h, aspect: w / h };
  }

  /* פורמט ההקלטה לסרטון עם השלד: רק mp4. webm לא מתנגן באייפון,
     ומתאמנת עם אייפון חייבת לראות את מה שהמאמן שלח. */
  const REC_MIMES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4'];
  function pickRecMime(isSupported) {
    for (const m of REC_MIMES) {
      try { if (isSupported(m)) return m; } catch (e) {}
    }
    return null;
  }

  /* שלד בין שתי דגימות, לציור חלק בזמן ניגון. הנראות היא הנמוכה
     מהשתיים: נקודה שנעלמה באחת מהן לא מצוירת. */
  function lerpPts(a, b, k) {
    if (!a || !b) return null;
    return a.map((p, i) => {
      const q = b[i];
      if (!p || !q) return null;
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, Math.min(p[2], q[2])];
    });
  }

  function fail(code, cause) {
    const e = new Error(code);
    e.code = code;
    if (cause) e.cause = cause;
    return e;
  }

  /* ── המנוע ── */

  /* יצירת המנוע. importer מוזרק כדי לבדוק את מסלולי הכישלון בלי רשת.
     GPU קודם; כל כישלון שלו → ניסיון אחד ב-CPU (אייפונים ישנים,
     WebView בלי WebGL2). */
  async function createEngine(importer) {
    if (typeof WebAssembly !== 'object' || !WebAssembly) throw fail('unsupported');
    let vision, fileset;
    try {
      vision = await importer(MP_BASE + '/vision_bundle.mjs');
      fileset = await vision.FilesetResolver.forVisionTasks(MP_BASE + '/wasm');
    } catch (e) { throw fail('network', e); }
    const make = delegate => vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MP_MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1,
    });
    let landmarker, delegate = 'GPU';
    try { landmarker = await make('GPU'); }
    catch (e) {
      delegate = 'CPU';
      /* קובצי ה-WASM והמודל יורדים רק כאן, לא ב-forVisionTasks.
         בלי רשת זו הודעת הרשת, לא "המנוע לא עלה" */
      try { landmarker = await make('CPU'); }
      catch (e2) { throw fail(await unreachable() ? 'network' : 'engine', e2); }
    }
    const conn = (vision.PoseLandmarker.POSE_CONNECTIONS || [])
      .filter(c => c.start >= 11 && c.end >= 11).map(c => [c.start, c.end]);
    return { vision, landmarker, delegate, conn };
  }

  /* שני הניסיונות נכשלו: המכשיר, או הרשת? המכשיר מחובר לא אומר שההורדה
     הצליחה (הורדה שנקטעה, שרת חסום), ולכן בקשת HEAD קצרה לכתובת המודל.
     no-cors: לא קוראים את התשובה, רק בודקים שהשרת עונה. אין תשובה → רשת */
  async function unreachable() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    if (typeof fetch !== 'function') return false;
    const ac = typeof AbortController === 'function' ? new AbortController() : null;
    const t = ac ? setTimeout(() => ac.abort(), conf('ui').netProbeMs) : null;
    try {
      await fetch(MP_MODEL, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: ac ? ac.signal : undefined });
      return false;
    } catch (e) {
      return true;
    } finally {
      if (t) clearTimeout(t);
    }
  }

  /* מנוע אחד לכל חיי הדף. כישלון לא נשמר: הלחיצה הבאה מנסה שוב */
  let _engine = null, _engineVal = null;
  function loadEngine() {
    if (!_engine) {
      const p = createEngine(u => import(u));
      _engine = p;
      p.then(e => { if (_engine === p) _engineVal = e; }, () => { if (_engine === p) _engine = null; });
    }
    return _engine;
  }
  function engineReady() { return !!_engineVal; }

  /* זיהוי שנכשל משאיר את הגרף של MediaPipe שבור לתמיד (גם חותמת זמן
     תקינה אחריו נדחית). זורקים את המנוע, והניסיון הבא בונה חדש */
  function dropEngine(eng) {
    if (eng === _engineVal) { _engine = null; _engineVal = null; }
    try { eng.landmarker.close(); } catch (e) {}
  }

  /* detectForVideo דורש חותמות זמן עולות לכל חיי ה-landmarker, גם בין
     סרטונים וגם בהתחלה מחדש בקצב איטי. כל מעבר תופס חלון משלו מראש */
  let tsBase = 0;
  /* מעבר אחד בכל פעם, כי יש landmarker אחד: מעבר חדש מחכה שהקודם ייצא,
     גם כשהקודם בוטל ועוד מחכה לקפיצה בסרטון */
  let _chain = Promise.resolve();

  /* ── הסרטון ── */

  /* וידאו חדש לדגימה, אף פעם לא זה של הצ'אט. נקרא בתוך הלחיצה עצמה,
     לפני כל await: אייפון מפענח פריימים לקפיצה בזמן רק אחרי play
     שהגיע ממחוות של המשתמש. */
  function primeVideo(url) {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous';
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.setAttribute('playsinline', '');
    v.setAttribute('muted', '');
    v.preload = 'auto';
    v.src = url;
    try {
      const p = v.play();
      if (p && p.then) p.then(() => v.pause()).catch(() => {});
    } catch (e) {}
    return v;
  }

  function aborted(signal) { return !!(signal && signal.aborted); }
  /* מאזין לביטול; מחזיר פונקציה שמסירה אותו */
  function onAbort(signal, fn) {
    if (!signal || typeof signal.addEventListener !== 'function') return () => {};
    signal.addEventListener('abort', fn);
    return () => signal.removeEventListener('abort', fn);
  }
  const macrotask = () => new Promise(r => setTimeout(r, 0));

  /* מחכה ל-loadeddata, עד 20 שניות */
  function videoReady(v, signal) {
    if (aborted(signal)) return Promise.reject(fail('aborted'));
    if (v.readyState >= 2) return Promise.resolve();
    return new Promise((res, rej) => {
      const done = (fn, x) => {
        clearTimeout(t);
        v.removeEventListener('loadeddata', ok);
        v.removeEventListener('error', bad);
        off();
        fn(x);
      };
      const ok = () => done(res);
      const bad = () => done(rej, fail('video'));
      const t = setTimeout(bad, 20000);
      v.addEventListener('loadeddata', ok);
      v.addEventListener('error', bad);
      const off = onAbort(signal, () => done(rej, fail('aborted')));
    });
  }

  /* קפיצה לזמן t. המאזינים נרשמים לפני ההצבה, אחרת seeked מהיר מתפספס.
     ממשיכים כש-seeked הגיע, ואם יש requestVideoFrameCallback — כשגם
     הפריים החדש הוצג, או 120ms אחרי seeked (דפדפן שלא קורא לו לווידאו
     מחוץ למסך). קפיצה שלא נגמרת תוך 10 שניות = הסרטון לא נטען.
     ביטול עוצר את ההמתנה מיד (ברשת איטית קפיצה מחכה הרבה). */
  function seekTo(v, t, signal) {
    return new Promise((res, rej) => {
      if (aborted(signal)) { rej(fail('aborted')); return; }
      const rvfc = typeof v.requestVideoFrameCallback === 'function';
      let seeked = false, framed = !rvfc, wait = null, id = null, over = false, off = () => {};
      const end = (fn, x) => {
        if (over) return;
        over = true;
        clearTimeout(wait); clearTimeout(guard);
        v.removeEventListener('seeked', onSeeked);
        v.removeEventListener('error', onError);
        off();
        if (id != null && typeof v.cancelVideoFrameCallback === 'function') { try { v.cancelVideoFrameCallback(id); } catch (e) {} }
        fn(x);
      };
      const onSeeked = () => {
        seeked = true;
        if (framed) end(res);
        else wait = setTimeout(() => end(res), 120);
      };
      const onError = () => end(rej, fail('video'));
      const guard = setTimeout(onError, 10000);
      v.addEventListener('seeked', onSeeked);
      v.addEventListener('error', onError);
      off = onAbort(signal, () => end(rej, fail('aborted')));
      if (rvfc) id = v.requestVideoFrameCallback(() => { id = null; framed = true; if (seeked) end(res); });
      v.currentTime = t;
    });
  }

  /* מחכה שהמעבר הקודם ייצא; ביטול באמצע ההמתנה יוצא מיד */
  function afterPrevious(prev, signal) {
    if (aborted(signal)) return Promise.reject(fail('aborted'));
    return new Promise((res, rej) => {
      const off = onAbort(signal, () => { off(); rej(fail('aborted')); });
      prev.then(() => { off(); res(); });
    });
  }

  function now() { return (typeof performance !== 'undefined' ? performance : Date).now(); }
  const r4 = x => Math.round(x * 1e4) / 1e4;
  const r3 = x => Math.round(x * 1e3) / 1e3;

  /* מעבר על הסרטון: דגימה כל 1/fps שנייה, זיהוי גוף בכל דגימה.
     onProgress(p, { slow }) כל 10 דגימות, ואז הפסקה קצרה כדי שהמסך
     יתעדכן וכפתור הביטול יגיע. מכשיר איטי (זמן הזיהוי הממוצע מעל
     slowStepMs ב-probeSteps הראשונות) → התחלה מחדש אחת בקצב slowFps.
     o.engine (לבדיקות): מנוע מוכן במקום loadEngine(). */
  function track(url, o) {
    const prev = _chain;
    const run = trackRun(url, o || {}, prev);
    _chain = prev.then(() => run.then(() => {}, () => {}));
    return run;
  }
  async function trackRun(url, o, prev) {
    const s = sampleCfg(o.cfg);
    const signal = o.signal;
    const onProgress = typeof o.onProgress === 'function' ? o.onProgress : () => {};
    const v = o.video || primeVideo(url);
    let cv = null;
    try {
      await afterPrevious(prev, signal);
      const eng = await (o.engine || loadEngine());
      if (aborted(signal)) throw fail('aborted');
      await videoReady(v, signal);
      if (!v.paused) v.pause();
      const duration = v.duration;
      if (!(duration > 0) || !isFinite(duration) || !v.videoWidth || !v.videoHeight) throw fail('video');
      const fs = frameSize(v.videoWidth, v.videoHeight, s.maxSide);
      cv = document.createElement('canvas');
      cv.width = fs.w; cv.height = fs.h;
      const g = cv.getContext('2d');

      let plan = planSampling(duration, s), slow = false, out = null;
      while (!out) {
        /* החלון של המעבר נתפס לפני הדגימה הראשונה, ולא בסופו: כל מה
           שמתחיל אחריו (התחלה מחדש בקצב איטי, הסרטון הבא) מקבל חותמות
           גבוהות מכל מה שהמעבר הזה ישלח */
        const base = tsBase;
        tsBase = base + Math.round(plan.seconds * 1000) + 1000;
        const frames = [];
        let spent = 0, detMs = 0, firstMs = 0, restart = false;
        for (let i = 0; i < plan.count; i++) {
          if (aborted(signal)) throw fail('aborted');
          const t = i / plan.fps, a = now();
          await seekTo(v, t, signal);
          /* בוטל בזמן הקפיצה: לא מציירים ולא שולחים עוד זיהוי למנוע */
          if (aborted(signal)) throw fail('aborted');
          g.drawImage(v, 0, 0, fs.w, fs.h);
          /* וידאו בלי הרשאת CORS "מלכלך" את הקנבס, ואז אי אפשר לקרוא אותו */
          if (i === 0) { try { g.getImageData(0, 0, 1, 1); } catch (e) { throw fail('cors', e); } }
          let res;
          const d0 = now();
          try { res = eng.landmarker.detectForVideo(cv, base + Math.round(t * 1000)); }
          catch (e) { dropEngine(eng); throw fail('engine', e); }
          const d = now() - d0;
          const p = res && res.landmarks && res.landmarks[0];
          frames.push({ t: r3(t), pts: p ? p.map(q => [r4(q.x), r4(q.y), r3(q.visibility || 0)]) : null });
          /* רק זמן הזיהוי קובע אם המכשיר איטי. הקפיצה בסרטון תלויה ברשת
             (ובחלק מהדפדפנים יש בה גם המתנה קבועה של 120ms), לא במכשיר.
             הדגימה הראשונה לא נספרת: הזיהוי הראשון כולל את חימום ה-GPU
             (שנייה ויותר גם במחשב מהיר), ובלי זה כל ניתוח ראשון בדף
             נופל לקצב האיטי */
          if (i > 0) { detMs += d; spent += now() - a; } else firstMs = Math.round(now() - a);
          if (!slow && i === s.probeSteps && plan.fps > s.slowFps && detMs / s.probeSteps > s.slowStepMs) {
            restart = true;
            break;
          }
          if ((i + 1) % 10 === 0) {
            onProgress((i + 1) / plan.count, { slow });
            await macrotask();
          }
        }
        if (restart) {
          slow = true;
          plan = planSampling(duration, Object.assign({}, s, { fps: s.slowFps }));
          onProgress(0, { slow });
          continue;
        }
        const k = frames.length > 1 ? frames.length - 1 : 0;
        /* stepMs: כל הדגימה (קפיצה + זיהוי), לדיווח בלבד. detectMs: הזיהוי */
        out = { frames, fps: plan.fps, aspect: fs.aspect, duration, clipped: plan.clipped, slow,
          delegate: eng.delegate, firstMs, stepMs: k ? Math.round(spent / k) : 0, detectMs: k ? Math.round(detMs / k) : 0 };
      }
      onProgress(1, { slow });
      return out;
    } finally {
      /* תמיד משחררים: וידאו שנשאר עם src מחזיק את הפענוח והזיכרון */
      try { v.pause(); } catch (e) {}
      try { v.removeAttribute('src'); v.load(); } catch (e) {}
      if (cv) cv.width = cv.height = 0;
    }
  }

  /* ── ציור השלד ──
     קווי הגוף מ-POSE_CONNECTIONS (נקודות 11–32, בלי הפנים), נקודות
     הצד הנבחר בצבע המותג. pts מנורמלות לפריים; w, h בפיקסלים. */
  const SIDE_PTS = { l: [11, 13, 15, 23, 25, 27, 29, 31], r: [12, 14, 16, 24, 26, 28, 30, 32] };
  /* סף הנראות לציור: אותו סף של הניתוח (FormCheck.CONFIG.track.minVis) */
  function visMin() { return conf('track').minVis; }
  function drawSkeleton(ctx, pts, w, h, o) {
    if (!pts) return;
    o = o || {};
    const conn = o.conn || [];
    const minVis = o.minVis != null ? o.minVis : visMin();
    const lw = o.lineWidth || Math.max(2, Math.round(Math.min(w, h) / 120));
    const ok = i => pts[i] && pts[i][2] >= minVis;
    const X = i => (o.x || 0) + pts[i][0] * w, Y = i => (o.y || 0) + pts[i][1] * h;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = lw;
    ctx.strokeStyle = o.line || 'rgba(255,255,255,0.85)';
    conn.forEach(([a, b]) => {
      if (!ok(a) || !ok(b)) return;
      ctx.beginPath(); ctx.moveTo(X(a), Y(a)); ctx.lineTo(X(b), Y(b)); ctx.stroke();
    });
    const hl = new Set(o.side ? SIDE_PTS[o.side] : []);
    for (let i = 11; i <= 32; i++) {
      if (!ok(i)) continue;
      ctx.beginPath();
      ctx.arc(X(i), Y(i), hl.has(i) ? lw * 1.6 : lw, 0, Math.PI * 2);
      ctx.fillStyle = hl.has(i) ? (o.accent || '#FF6B00') : 'rgba(255,255,255,0.9)';
      ctx.fill();
    }
    ctx.restore();
  }

  /* האם המכשיר יכול להקליט סרטון עם שלד: MediaRecorder עם mp4,
     ו-captureStream של קנבס. מחזיר את הפורמט, או null (ואז אין כפתור) */
  function recMime() {
    try {
      if (typeof MediaRecorder !== 'function' || typeof MediaRecorder.isTypeSupported !== 'function') return null;
      if (typeof HTMLCanvasElement === 'undefined' || typeof HTMLCanvasElement.prototype.captureStream !== 'function') return null;
      return pickRecMime(t => MediaRecorder.isTypeSupported(t));
    } catch (e) { return null; }
  }

  /* הכיתוב של הסרטון בצ'אט */
  function vidCaption(exercise) {
    const ex = String(exercise || '').trim();
    return ex ? '🎞 הסט שלך עם סימון התנועה: ' + ex : '🎞 הסט שלך עם סימון התנועה';
  }

  /* תווית בפינה הימנית העליונה (מונה החזרות בסרטון) */
  function drawLabel(ctx, text, w, h) {
    const fs = Math.max(14, Math.round(Math.min(w, h) / 20));
    ctx.save();
    ctx.font = '900 ' + fs + 'px Heebo, sans-serif';
    ctx.direction = 'rtl';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width, px = fs * 0.6, bh = fs * 1.7, m = fs * 0.6;
    const x1 = w - m, x0 = x1 - tw - px * 2;
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x0, m, tw + px * 2, bh, fs * 0.5);
    else ctx.rect(x0, m, tw + px * 2, bh);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.fillText(text, x1 - px, m + bh / 2 + 1);
    ctx.restore();
  }

  /* השלד ברגע t: בין שתי הדגימות שסביבו. מחוץ לטווח שנותח → null */
  function ptsAt(tr, t) {
    if (!tr || !tr.frames || !tr.frames.length || !(t >= 0)) return null;
    const x = t * tr.fps, a = Math.floor(x);
    if (a >= tr.frames.length) return null;
    const A = tr.frames[a], B = tr.frames[Math.min(a + 1, tr.frames.length - 1)];
    return lerpPts(A && A.pts, B && B.pts, x - a) || (A && A.pts) || null;
  }

  /* הזווית של המפרק הראשי, ליד המפרק. רק כשהזוויות אמינות (anglesOk) */
  function drawAngle(ctx, pts, w, h, r, aspect) {
    const FC = window.FormCheck;
    if (!pts || !FC || !r || !r.quality || !r.quality.anglesOk || !r.primary || !r.side) return;
    const J = FC.JOINTS[r.primary.joint], I = FC.IDX[r.side];
    if (!J || !I) return;
    const [a, b, c] = J.map(k => pts[I[k]]);
    if (!a || !b || !c || Math.min(a[2], b[2], c[2]) < visMin()) return;
    const ang = FC.angle(a, b, c, aspect);
    if (ang == null) return;
    const fs = Math.max(13, Math.round(Math.min(w, h) / 22));
    const text = Math.round(ang) + '°';
    ctx.save();
    ctx.font = '900 ' + fs + 'px Heebo, sans-serif';
    ctx.direction = 'ltr';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width, px = fs * 0.45;
    /* התווית בצד הרחוק מהגוף, ונשארת בתוך הפריים */
    let x = b[0] * w + (b[0] < 0.5 ? -(tw + px * 2 + fs * 0.6) : fs * 0.6);
    x = Math.max(2, Math.min(w - tw - px * 2 - 2, x));
    const y = Math.max(fs, Math.min(h - fs, b[1] * h));
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y - fs * 0.75, tw + px * 2, fs * 1.5, fs * 0.4);
    else ctx.rect(x, y - fs * 0.75, tw + px * 2, fs * 1.5);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.fillText(text, x + px, y + 1);
    ctx.restore();
  }

  /* ══ המסך של המאמן ══
     open(o), o = { url, exercise, day, clientName, female, brand, canSend,
     toast, upload, sendDoc, sendText }. מסך מלא מעל הצ'אט (z-index 99980;
     התצוגה של DocImage ב-99990 נפתחת מעליו). כלום לא נשלח בלי לחיצה של
     המאמן, וכל ממצא אפשר להוריד מהדוח לפני השליחה. */
  const ERR = {
    unsupported: 'המכשיר הזה לא תומך בניתוח. אפשר לפתוח את הצ\'אט במחשב או בטלפון חדש יותר.',
    network: 'מנוע הניתוח לא נטען. בדוק חיבור ונסה שוב.',
    engine: 'מנוע הניתוח לא עלה במכשיר הזה.',
    video: 'הסרטון לא נטען לניתוח.',
    cors: 'לא ניתן לקרוא את הסרטון לניתוח.',
  };
  const TXT = {
    title: 'ניתוח טכניקה',
    unknownEx: 'תרגיל לא מזוהה',
    famLabel: 'סוג התרגיל',
    famAuto: 'זיהוי אוטומטי',
    start: '▶ התחל ניתוח',
    startHint: 'הניתוח רץ על המכשיר שלך. הסרטון לא נשלח לשום מקום.',
    loading: 'טוען את מנוע הניתוח…',
    firstTime: 'בפעם הראשונה זו הורדה של כ-13MB.',
    tracking: p => 'מנתח את הסרטון… ' + p + '%',
    cancel: 'ביטול',
    slow: 'המכשיר איטי, הניתוח ממשיך בקצב דגימה נמוך יותר.',
    clipped: 'הסרטון ארוך מ-3 דקות. נותחו 3 הדקות הראשונות.',
    hScore: 'ציון', hSummary: 'סיכום', hFindings: 'מה ראינו', hReps: 'חזרה אחר חזרה', hNote: 'הערה למתאמן',
    scoreSub: 'הערכה אוטומטית. הציון הוא 100 פחות הסעיפים שברשימה.',
    inReport: 'בדוח', removed: 'הוסר מהדוח',
    info: 'לידיעה',
    noFindings: 'לא נמצאו חריגות בסט הזה.',
    notePh: 'מה לשפר בסט הבא (לא חובה)',
    keyFrames: 'לכלול בדוח שתי תמונות מהסרטון',
    report: '📄 דוח למתאמן',
    again: '🔁 נתח שוב',
    tips: 'טיפים לצילום',
    retake: '📨 שלח למתאמן איך לצלם',
    sendChat: 'שלח בצ\'אט',
    preparing: 'מכין דוח…',
    sentOk: 'ההודעה נשלחה ✓',
    sendFail: 'השליחה נכשלה, נסה שוב',
    reportFail: 'הדוח לא נוצר, נסה שוב',
    closeAsk: 'לסגור בלי לשלוח את הדוח?',
    capBottom: 'תחתית התנועה', capTop: 'שיא התנועה', capStart: 'נקודת ההתחלה',
    vidBtn: '🎞 סרטון עם שלד',
    vidProgress: p => 'מכין סרטון… ' + p + '%. השאר את המסך פתוח.',
    vidDone: 'הסרטון מוכן',
    vidSend: '💬 שלח למתאמן בצ\'אט',
    vidInterrupted: 'ההכנה נעצרה כי המסך נסגר. נסה שוב.',
    vidFail: 'הסרטון לא נוצר, נסה שוב',
    repOf: (n, c) => 'חזרה ' + n + ' מתוך ' + c,
  };

  /* פריימים שכבר נותחו, לפי כתובת, לכל חיי הדף (עד 5): פתיחה חוזרת של
     אותו סרטון מיידית, בלי הורדה ובלי מעבר נוסף */
  const TRACKED = new Map();
  function remember(url, tr) {
    TRACKED.delete(url);
    TRACKED.set(url, tr);
    while (TRACKED.size > 5) TRACKED.delete(TRACKED.keys().next().value);
  }

  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const pad2 = n => String(n).padStart(2, '0');

  function ensureCss() {
    if (document.getElementById('fc-css')) return;
    const st = document.createElement('style');
    st.id = 'fc-css';
    st.textContent = [
      '.fc-ov{position:fixed;inset:0;z-index:99980;background:#0a0a0a;color:#f2f2f2;direction:rtl;font-family:Heebo,sans-serif;display:flex;justify-content:center;',
      'padding:calc(10px + var(--sat,0px)) 12px calc(10px + var(--sab,0px));box-sizing:border-box;}',
      '.fc-ov *{box-sizing:border-box;}',
      '.fc-box{width:100%;max-width:560px;height:100%;display:flex;flex-direction:column;gap:10px;min-height:0;outline:none;}',
      '.fc-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex:none;}',
      '.fc-title{font-size:1.05rem;font-weight:900;color:var(--orange,#FF6B00);}',
      '.fc-sub{font-size:0.82rem;color:#bbb;margin-top:2px;}',
      '.fc-x{flex-shrink:0;width:40px;height:40px;border-radius:10px;cursor:pointer;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);color:#bbb;font-size:1rem;}',
      '.fc-body{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;gap:12px;padding-bottom:6px;}',
      '.fc-stage{position:relative;margin:0 auto;background:#000;border-radius:12px;overflow:hidden;flex:none;width:100%;height:40vh;}',
      '.fc-stage video{display:block;width:100%;height:100%;background:#000;}',
      '.fc-stage canvas{position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;}',
      '.fc-panel{display:flex;flex-direction:column;gap:12px;}',
      '.fc-btn{min-height:48px;border-radius:12px;font-family:inherit;font-weight:900;font-size:0.95rem;cursor:pointer;border:none;color:#fff;',
      'background:linear-gradient(135deg,var(--orange,#FF6B00),var(--orange2,#FF8C00));padding:8px 12px;width:100%;}',
      '.fc-btn2{min-height:44px;border-radius:12px;font-family:inherit;font-weight:800;font-size:0.9rem;cursor:pointer;padding:8px 12px;width:100%;',
      'background:rgba(var(--orange-rgb,255,107,0),0.12);border:1px solid rgba(var(--orange-rgb,255,107,0),0.5);color:var(--orange,#FF6B00);}',
      '.fc-btn:disabled,.fc-btn2:disabled{opacity:0.55;cursor:default;}',
      '.fc-row{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.fc-hint{font-size:0.76rem;color:#9a9fa5;text-align:center;line-height:1.5;}',
      '.fc-card{background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);border-radius:12px;padding:12px;}',
      '.fc-h{font-weight:900;font-size:0.9rem;color:var(--orange,#FF6B00);margin:0 0 8px;}',
      '.fc-lbl{display:flex;align-items:center;gap:8px;font-size:0.84rem;color:#ddd;}',
      '.fc-lbl select{flex:1;min-height:40px;border-radius:10px;background:#161616;color:#f2f2f2;border:1px solid rgba(255,255,255,0.18);font-family:inherit;font-size:0.88rem;padding:0 8px;}',
      '.fc-bar{height:8px;border-radius:4px;background:rgba(255,255,255,0.1);overflow:hidden;}',
      '.fc-bar i{display:block;height:100%;width:0;background:var(--orange,#FF6B00);transition:width .2s;}',
      '.fc-msg{font-size:0.9rem;font-weight:700;text-align:center;}',
      '.fc-notice{font-size:0.84rem;line-height:1.55;background:rgba(255,193,7,0.08);border:1px solid rgba(255,193,7,0.35);color:#f5dc8a;border-radius:12px;padding:10px 12px;}',
      '.fc-strip{position:relative;height:30px;direction:ltr;background:rgba(255,255,255,0.06);border-radius:8px;}',
      '.fc-seg{position:absolute;top:3px;bottom:3px;border-radius:6px;border:none;background:rgba(var(--orange-rgb,255,107,0),0.6);color:#fff;',
      'font-family:inherit;font-size:0.68rem;font-weight:900;cursor:pointer;padding:0;min-width:12px;overflow:hidden;}',
      '.fc-seg.p{background:rgba(255,193,7,0.75);color:#111;}',
      '.fc-ph{position:absolute;top:0;bottom:0;width:2px;background:#fff;left:0;pointer-events:none;}',
      '.fc-score{display:flex;align-items:center;gap:14px;}',
      '.fc-score svg{flex:none;}',
      '.fc-chips{display:flex;flex-wrap:wrap;gap:6px;}',
      '.fc-chips span{background:rgba(255,255,255,0.07);border-radius:999px;padding:5px 10px;font-size:0.8rem;}',
      '.fc-f{display:flex;gap:8px;align-items:flex-start;justify-content:space-between;padding:8px 0;border-top:1px solid rgba(255,255,255,0.08);}',
      '.fc-f:first-of-type{border-top:none;padding-top:0;}',
      '.fc-ft{font-size:0.86rem;line-height:1.5;}',
      '.fc-pt{display:block;font-size:0.74rem;color:#9a9a9a;margin-top:2px;}',
      '.fc-fn{display:block;font-size:0.74rem;color:#9a9fa5;margin-top:2px;line-height:1.45;}',
      '.fc-f.off .fc-ft{opacity:0.45;text-decoration:line-through;}',
      '.fc-tg{flex:none;border-radius:999px;padding:5px 10px;font-family:inherit;font-size:0.74rem;font-weight:800;cursor:pointer;',
      'background:rgba(var(--orange-rgb,255,107,0),0.14);border:1px solid rgba(var(--orange-rgb,255,107,0),0.5);color:var(--orange,#FF6B00);}',
      '.fc-f.off .fc-tg{background:transparent;border-color:rgba(255,255,255,0.2);color:#9a9a9a;}',
      '.fc-rep{display:flex;justify-content:space-between;gap:10px;width:100%;text-align:right;background:none;border:none;border-top:1px solid rgba(255,255,255,0.08);',
      'color:inherit;font-family:inherit;padding:7px 0;cursor:pointer;}',
      '.fc-rep:first-of-type{border-top:none;padding-top:0;}',
      '.fc-rep b{font-size:0.84rem;flex:none;}',
      '.fc-rep span{font-size:0.78rem;color:#bbb;}',
      '.fc-rep.p b{color:#f5dc8a;}',
      '.fc-ta{width:100%;min-height:84px;border-radius:10px;background:#161616;color:#f2f2f2;border:1px solid rgba(255,255,255,0.18);',
      'font-family:inherit;font-size:0.88rem;line-height:1.5;padding:8px 10px;resize:vertical;}',
      '.fc-chk{display:flex;align-items:center;gap:8px;font-size:0.84rem;cursor:pointer;}',
      '.fc-chk input{width:18px;height:18px;accent-color:var(--orange,#FF6B00);}',
      '.fc-disc{font-size:0.72rem;color:#8a8a8a;line-height:1.5;text-align:center;}',
      '.fc-tips summary{cursor:pointer;font-size:0.86rem;font-weight:800;color:#ddd;}',
      '.fc-ul{margin:8px 0 0;padding:0 18px 0 0;font-size:0.82rem;line-height:1.6;color:#ccc;}',
      '.fc-status{display:none;font-size:0.82rem;font-weight:700;color:#fff;text-align:center;background:rgba(255,255,255,0.08);border-radius:10px;padding:8px 10px;flex:none;}',
    ].join('');
    document.head.appendChild(st);
  }

  let _cur = null;   // המסך הפתוח (אחד בכל פעם)

  function open(o) {
    const FC = window.FormCheck, FG = window.FilmGuide;
    if (!o || !o.url || !FC) return null;
    if (_cur) _cur.close();
    ensureCss();

    const st = {
      phase: 'idle', tr: TRACKED.get(o.url) || null, result: null, removed: new Set(),
      note: '', keyFrames: true, sent: false, ac: null, err: null, busy: false, retakeOpen: false,
    };
    const fam0 = FG && FG.familyOf ? FG.familyOf(o.exercise || '') : null;
    st.familyId = fam0 ? fam0.id : 'auto';
    const accent = (() => {
      try { return getComputedStyle(document.documentElement).getPropertyValue('--orange').trim() || '#FF6B00'; }
      catch (e) { return '#FF6B00'; }
    })();

    const wrap = document.createElement('div');
    wrap.className = 'fc-ov';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', TXT.title);
    const sub = [String(o.exercise || '').trim() || TXT.unknownEx, String(o.day || '').trim()].filter(Boolean).join(' · ');
    wrap.innerHTML =
      '<div class="fc-box" tabindex="-1">' +
        '<div class="fc-top"><div><div class="fc-title">' + TXT.title + '</div><div class="fc-sub">' + esc(sub) + '</div></div>' +
          '<button type="button" class="fc-x" data-x aria-label="סגור">✕</button></div>' +
        '<div class="fc-body" data-body>' +
          '<div class="fc-stage" data-stage><video controls playsinline preload="metadata"></video><canvas></canvas></div>' +
          '<div class="fc-panel" data-panel></div>' +
        '</div>' +
        '<div class="fc-status" data-status aria-live="polite"></div>' +
      '</div>';
    document.body.appendChild(wrap);
    const box = wrap.querySelector('.fc-box');
    const stage = wrap.querySelector('[data-stage]');
    const vid = stage.querySelector('video');
    const cv = stage.querySelector('canvas');
    const panel = wrap.querySelector('[data-panel]');
    const statusEl = wrap.querySelector('[data-status]');
    /* בלי crossOrigin: על התצוגה מציירים קנבס נפרד ולא קוראים ממנה פיקסלים,
       כך שסרטון בלי הרשאת CORS עדיין מתנגן כאן */
    vid.setAttribute('playsinline', '');
    vid.playsInline = true;
    vid.src = o.url;

    let alive = true, loopId = null, statusT = null;
    const self = { close: () => close(), el: wrap };
    _cur = self;

    const say = msg => {
      statusEl.textContent = msg;
      statusEl.style.display = 'block';
      clearTimeout(statusT);
      statusT = setTimeout(() => { statusEl.style.display = 'none'; }, 5000);
      if (typeof o.toast === 'function') { try { o.toast(msg); } catch (e) {} }
    };

    /* ── הבמה: הווידאו בגודל שלו, והקנבס של השלד בדיוק מעליו ── */
    function layout() {
      if (!alive) return;
      const vw = vid.videoWidth, vh = vid.videoHeight;
      const availW = panel.clientWidth || wrap.clientWidth - 24;
      const maxH = Math.max(220, Math.round(window.innerHeight * 0.46));
      if (!vw || !vh) { stage.style.width = '100%'; stage.style.height = maxH + 'px'; return; }
      const sc = Math.min(availW / vw, maxH / vh);
      const w = Math.round(vw * sc), h = Math.round(vh * sc);
      stage.style.width = w + 'px';
      stage.style.height = h + 'px';
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      draw();
    }
    function draw() {
      if (!alive || !cv.width) return;
      const g = cv.getContext('2d');
      g.clearRect(0, 0, cv.width, cv.height);
      const t = vid.currentTime || 0;
      const ph = panel.querySelector('[data-ph]');
      if (ph && st.tr && st.tr.duration) ph.style.left = Math.min(100, t / st.tr.duration * 100) + '%';
      if (st.phase !== 'result' || !st.tr || !st.result) return;
      const pts = ptsAt(st.tr, t);
      if (!pts) return;
      const conn = (ENGINE_CONN || []);
      drawSkeleton(g, pts, cv.width, cv.height, { conn, side: st.result.side, accent });
      drawAngle(g, pts, cv.width, cv.height, st.result, st.tr.aspect);
    }
    function loop() {
      if (!alive) return;
      draw();
      if (typeof vid.requestVideoFrameCallback === 'function') loopId = { v: vid.requestVideoFrameCallback(loop) };
      else loopId = { r: requestAnimationFrame(loop) };
    }
    vid.addEventListener('loadedmetadata', layout);
    vid.addEventListener('seeked', draw);
    window.addEventListener('resize', layout);
    layout();
    loop();

    /* ── הפאנל לפי שלב ── */
    function famSelect(disabled) {
      const fams = (FG && FG.FAMILIES) || [];
      return '<label class="fc-lbl">' + TXT.famLabel + ' <select data-fam' + (disabled ? ' disabled' : '') + '>' +
        '<option value="auto"' + (st.familyId === 'auto' ? ' selected' : '') + '>' + TXT.famAuto + '</option>' +
        fams.map(f => '<option value="' + esc(f.id) + '"' + (st.familyId === f.id ? ' selected' : '') + '>' + esc(f.he) + '</option>').join('') +
        '</select></label>';
    }
    function tipsHtml(openIt) {
      const list = FG && FG.coachShort ? FG.coachShort() : [];
      return '<details class="fc-card fc-tips"' + (openIt ? ' open' : '') + '><summary>' + TXT.tips + '</summary>' +
        '<ul class="fc-ul">' + list.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></details>';
    }
    function bindFam() {
      const sel = panel.querySelector('[data-fam]');
      if (sel) sel.onchange = () => {
        if (st.busy) { sel.value = st.familyId; return; }
        st.familyId = sel.value;
        if (st.tr) { analyzeNow(); render(); }
      };
    }
    /* בזמן הכנת דוח, הקלטה או שליחה: "נתח שוב" ושינוי סוג התרגיל
       מושבתים, כי הם מחליפים את התוצאה שהפעולה עובדת עליה */
    function syncBusy() {
      panel.querySelectorAll('[data-fam],[data-again],[data-vid]').forEach(el => { el.disabled = !!st.busy; });
    }

    function render() {
      if (!alive) return;
      const p = st.phase;
      if (p === 'idle') {
        panel.innerHTML = famSelect(false) +
          '<button type="button" class="fc-btn" data-start>' + TXT.start + '</button>' +
          '<div class="fc-hint">' + TXT.startHint + '</div>' + tipsHtml(false);
        panel.querySelector('[data-start]').onclick = start;
        bindFam();
      } else if (p === 'loading' || p === 'tracking') {
        const first = p === 'loading' && !engineReady();
        panel.innerHTML = famSelect(true) +
          '<div class="fc-card" style="display:flex;flex-direction:column;gap:10px;">' +
            '<div class="fc-msg" data-msg>' + (p === 'loading' ? TXT.loading : TXT.tracking(0)) + '</div>' +
            '<div class="fc-bar"><i data-bar></i></div>' +
            (first ? '<div class="fc-hint">' + TXT.firstTime + '</div>' : '') +
            '<div class="fc-hint" data-slow style="display:none;">' + TXT.slow + '</div>' +
            '<button type="button" class="fc-btn2" data-cancel>' + TXT.cancel + '</button>' +
          '</div>';
        panel.querySelector('[data-cancel]').onclick = cancel;
      } else if (p === 'result') {
        renderResult();
      } else if (p === 'failed') {
        renderFailed();
      }
      requestAnimationFrame(layout);
    }

    function progress(frac, info) {
      if (!alive) return;
      if (st.phase === 'loading') { st.phase = 'tracking'; render(); }
      const pct = Math.max(0, Math.min(100, Math.round(frac * 100)));
      const m = panel.querySelector('[data-msg]'), b = panel.querySelector('[data-bar]'), s = panel.querySelector('[data-slow]');
      if (m) m.textContent = TXT.tracking(pct);
      if (b) b.style.width = pct + '%';
      if (s && info && info.slow) s.style.display = 'block';
    }

    function analyzeNow() {
      const tr = st.tr;
      st.result = FC.analyze({ frames: tr.frames, fps: tr.fps, aspect: tr.aspect, exercise: o.exercise || '', familyId: st.familyId });
      st.removed = new Set();
      st.phase = st.result.quality.tracked ? 'result' : 'failed';
      st.err = null;
    }

    /* "התחל ניתוח": הווידאו לדגימה נוצר ומנוגן כאן, בתוך הלחיצה ולפני כל
       await — אחרת אייפון לא מפענח פריימים לקפיצה בזמן */
    function start() {
      if (st.ac || st.busy) return;
      const v = stash(primeVideo(o.url));
      const ac = typeof AbortController === 'function' ? new AbortController() : { signal: { aborted: false }, abort() { this.signal.aborted = true; } };
      st.ac = ac;
      st.phase = 'loading';
      render();
      /* ריצה שבוטלה או שהמסך נסגר באמצעה לא נוגעת במצב */
      const mine = () => alive && st.ac === ac;
      (async () => {
        let handed = false, show = false;
        try {
          const eng = await loadEngine();
          ENGINE_CONN = eng.conn;
          if (!mine()) return;
          handed = true;   // מכאן track משחרר את הווידאו בעצמו
          const tr = await track(o.url, { video: v, signal: ac.signal, onProgress: (p, i) => { if (mine()) progress(p, i); } });
          remember(o.url, tr);
          if (!mine()) return;
          st.tr = tr;
          analyzeNow();
          show = true;
        } catch (e) {
          if (!mine()) return;
          const code = e && e.code;
          if (code === 'aborted') st.phase = 'idle';
          else { st.phase = 'failed'; st.err = ERR[code] ? code : 'engine'; st.result = null; }
          show = true;
        } finally {
          if (!handed) release(v);
          v.remove();
          const was = st.ac === ac;
          if (was) st.ac = null;
          if (show && was && alive) render();
        }
      })();
    }
    function release(v) {
      try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
      if (v !== vid) v.remove();
    }
    /* וידאו נסתר (דגימה, תמונות לדוח, הקלטה) יושב בתוך המסך ולא מנותק
       מהדף: אייפון מנגן ומפענח וידאו מנותק בצורה פחות צפויה */
    function stash(v) {
      v.style.cssText = 'position:absolute;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
      wrap.appendChild(v);
      return v;
    }
    function cancel() {
      /* הטעינה של המנוע לא נעצרת באמצע; התוצאה שלה פשוט לא תשמש */
      if (st.ac) { st.ac.abort(); st.ac = null; }
      st.phase = 'idle';
      render();
    }

    /* ── תוצאה ── */
    function scoreSvg(score) {
      const C = 2 * Math.PI * 44, off = C * (1 - Math.max(0, Math.min(100, score)) / 100);
      return '<svg viewBox="0 0 100 100" width="88" height="88" aria-hidden="true">' +
        '<circle cx="50" cy="50" r="44" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="8"/>' +
        '<circle data-arc cx="50" cy="50" r="44" fill="none" style="stroke:var(--orange,#FF6B00)" stroke-width="8" stroke-linecap="round" ' +
          'stroke-dasharray="' + C.toFixed(2) + '" stroke-dashoffset="' + off.toFixed(2) + '" transform="rotate(-90 50 50)"/>' +
        '<text data-num x="50" y="51" text-anchor="middle" dominant-baseline="middle" fill="#fff" font-size="28" font-weight="900" font-family="Heebo,sans-serif">' + score + '</text>' +
        '</svg>';
    }
    function pointsNote(f, hasScore) {
      if (f.info) return TXT.info;
      return hasScore && f.points > 0 ? FC.pointsText(f.points) : '';
    }
    function renderResult() {
      const r = st.result, tr = st.tr;
      const hasScore = r.score != null;
      const rs = FC.rescore(r, [...st.removed]);
      const dur = tr.duration || (tr.frames.length / tr.fps);
      const strip = '<div class="fc-strip" data-strip>' +
        r.reps.map(x => {
          const l = x.t0 / dur * 100, w = Math.max(0.8, (x.t1 - x.t0) / dur * 100);
          return '<button type="button" class="fc-seg' + (x.partial ? ' p' : '') + '" data-t="' + x.t0 + '" style="left:' + l.toFixed(2) + '%;width:' + w.toFixed(2) + '%;" ' +
            'aria-label="חזרה ' + x.n + '">' + x.n + '</button>';
        }).join('') + '<i class="fc-ph" data-ph></i></div>';
      const findings = r.findings.length
        ? r.findings.map(f => '<div class="fc-f' + (st.removed.has(f.id) ? ' off' : '') + '" data-f="' + esc(f.id) + '">' +
            '<div class="fc-ft">' + esc(f.text) + (pointsNote(f, hasScore) ? '<span class="fc-pt">' + esc(pointsNote(f, hasScore)) + '</span>' : '') +
              (f.coachNote ? '<span class="fc-fn">' + esc(f.coachNote) + '</span>' : '') + '</div>' +
            '<button type="button" class="fc-tg" data-tg>' + (st.removed.has(f.id) ? TXT.removed : TXT.inReport) + '</button></div>').join('')
        : '<div class="fc-ft">' + TXT.noFindings + '</div>';
      /* המפרק של התרגיל לא נעקב: לא נבדק כלום, ואין כרטיס "מה ראינו" */
      const unchecked = !r.findings.length && !!(r.notice && r.notice.id === 'no_joint');
      const reps = FC.repLines(r).map((l, i) => '<button type="button" class="fc-rep' + (l.partial ? ' p' : '') + '" data-t="' + r.reps[i].t0 + '">' +
        '<b>' + esc(l.title) + '</b><span>' + esc(l.note) + '</span></button>').join('');
      panel.innerHTML = famSelect(false) +
        (tr.clipped ? '<div class="fc-notice">' + TXT.clipped + '</div>' : '') +
        (tr.slow ? '<div class="fc-notice">' + TXT.slow + '</div>' : '') +
        strip +
        (hasScore ? '<div class="fc-card"><div class="fc-h">' + TXT.hScore + '</div><div class="fc-score">' + scoreSvg(rs.score) +
          '<div class="fc-hint" style="text-align:right;">' + TXT.scoreSub + '</div></div></div>' : '') +
        (r.notice ? '<div class="fc-notice">' + esc(r.notice.text) + '</div>' : '') +
        '<div class="fc-card"><div class="fc-h">' + TXT.hSummary + '</div><div class="fc-chips">' +
          FC.summaryLines(r).map(x => '<span>' + esc(x) + '</span>').join('') + '</div></div>' +
        (unchecked ? '' : '<div class="fc-card"><div class="fc-h">' + TXT.hFindings + '</div>' + findings + '</div>') +
        '<div class="fc-card"><div class="fc-h">' + TXT.hReps + '</div>' + reps + '</div>' +
        '<div class="fc-card"><div class="fc-h">' + TXT.hNote + '</div>' +
          '<textarea class="fc-ta" data-note placeholder="' + TXT.notePh + '">' + esc(st.note) + '</textarea></div>' +
        '<label class="fc-chk"><input type="checkbox" data-kf' + (st.keyFrames ? ' checked' : '') + '> ' + TXT.keyFrames + '</label>' +
        '<div class="fc-row"><button type="button" class="fc-btn" data-report style="grid-column:1/-1;">' + TXT.report + '</button>' +
          (canVideo() ? '<button type="button" class="fc-btn2" data-vid style="grid-column:1/-1;"' + (st.busy ? ' disabled' : '') + '>' + TXT.vidBtn + '</button>' : '') +
          '<button type="button" class="fc-btn2" data-again style="grid-column:1/-1;">' + TXT.again + '</button></div>' +
        '<div data-vidbox></div>' +
        '<div class="fc-disc">' + esc(FC.DISCLAIMER) + '</div>';
      bindFam();
      panel.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { try { vid.currentTime = +b.getAttribute('data-t'); } catch (e) {} }; });
      panel.querySelectorAll('[data-f]').forEach(row => {
        row.querySelector('[data-tg]').onclick = () => {
          const id = row.getAttribute('data-f');
          if (st.removed.has(id)) st.removed.delete(id); else st.removed.add(id);
          const off = st.removed.has(id);
          row.classList.toggle('off', off);
          row.querySelector('[data-tg]').textContent = off ? TXT.removed : TXT.inReport;
          updateScore();
        };
      });
      panel.querySelector('[data-note]').oninput = e => { st.note = e.target.value; };
      panel.querySelector('[data-kf]').onchange = e => { st.keyFrames = e.target.checked; };
      panel.querySelector('[data-report]').onclick = e => makeReport(e.currentTarget);
      panel.querySelector('[data-again]').onclick = again;
      const vb = panel.querySelector('[data-vid]');
      if (vb) vb.onclick = e => makeVideo(e.currentTarget);
      renderVid();
      syncBusy();
    }
    function updateScore() {
      const r = st.result;
      if (!r || r.score == null) return;
      const s = FC.rescore(r, [...st.removed]).score;
      const C = 2 * Math.PI * 44;
      const arc = panel.querySelector('[data-arc]'), num = panel.querySelector('[data-num]');
      if (arc) arc.setAttribute('stroke-dashoffset', (C * (1 - s / 100)).toFixed(2));
      if (num) num.textContent = String(s);
    }
    function again() {
      if (st.busy) return;
      TRACKED.delete(o.url);
      st.tr = null; st.result = null;
      start();
    }

    /* ── נכשל: ההודעה, הטיפים, והנחיות צילום למתאמן ── */
    function renderFailed() {
      const msg = st.err ? ERR[st.err] : (st.result && st.result.notice ? st.result.notice.text : ERR.engine);
      const retake = !st.err && o.canSend && typeof o.sendText === 'function';
      const canRetry = st.err !== 'unsupported';
      panel.innerHTML =
        (st.err ? '' : famSelect(false)) +
        '<div class="fc-notice">' + esc(msg) + '</div>' +
        (st.err ? '' : tipsHtml(true)) +
        (retake ? (st.retakeOpen
          ? '<div class="fc-card"><textarea class="fc-ta" data-rt style="min-height:190px;">' +
              esc(FG && FG.retakeMessage ? FG.retakeMessage(o.exercise || '', { female: !!o.female }) : '') + '</textarea>' +
              '<button type="button" class="fc-btn" data-rtsend style="margin-top:8px;">' + TXT.sendChat + '</button></div>'
          : '<button type="button" class="fc-btn" data-rtopen>' + TXT.retake + '</button>') : '') +
        (canRetry ? '<button type="button" class="fc-btn2" data-again>' + TXT.again + '</button>' : '');
      bindFam();
      const op = panel.querySelector('[data-rtopen]');
      if (op) op.onclick = () => { st.retakeOpen = true; render(); };
      const sn = panel.querySelector('[data-rtsend]');
      if (sn) sn.onclick = () => sendRetake(sn);
      const ag = panel.querySelector('[data-again]');
      if (ag) ag.onclick = st.err ? start : again;
    }
    async function sendRetake(btn) {
      if (st.busy) return;
      const ta = panel.querySelector('[data-rt]');
      const text = String(ta && ta.value || '').trim();
      if (!text) return;
      st.busy = true;
      btn.disabled = true;
      syncBusy();
      let ok = false;
      try { ok = await o.sendText(text); } catch (e) { ok = false; }
      st.busy = false;
      if (!alive) return;
      syncBusy();
      if (ok === true) { st.sent = true; btn.textContent = TXT.sentOk; say(TXT.sentOk); }
      else { btn.disabled = false; say(typeof ok === 'string' && ok ? ok : TXT.sendFail); }
    }

    /* ── הדוח ── */
    async function keyFrames(kv) {
      const r = st.result, tr = st.tr;
      if (!r.reps.length) return [];
      /* החזרה עם הטווח הגדול ביותר */
      const best = r.reps.reduce((a, b) => ((b.romPct || 0) > (a.romPct || 0) ? b : a), r.reps[0]);
      const capM = r.primary && r.primary.rest === 'min' ? TXT.capTop : TXT.capBottom;
      /* מימין לשמאל: ההתחלה ואז התחתית (או השיא), לפי סדר הזמן */
      const shots = [[best.t0, TXT.capStart], [best.tm, capM]];
      await videoReady(kv);
      try { kv.pause(); } catch (e) {}
      const fz = frameSize(kv.videoWidth, kv.videoHeight, 640);
      const out = [];
      for (const [t, caption] of shots) {
        await seekTo(kv, t);
        const c = document.createElement('canvas');
        c.width = fz.w; c.height = fz.h;
        const g = c.getContext('2d');
        g.drawImage(kv, 0, 0, fz.w, fz.h);
        const pts = ptsAt(tr, t);
        drawSkeleton(g, pts, fz.w, fz.h, { conn: ENGINE_CONN || [], side: r.side, accent });
        drawAngle(g, pts, fz.w, fz.h, r, tr.aspect);
        out.push({ canvas: c, caption });
      }
      return out;
    }
    /* המיתוג נטען ברקע מרגע הפתיחה (o.brand: אובייקט, הבטחה, או פונקציה
       שמחזירה אחד מהם). הדוח מחכה לו, כדי לא לצאת עם "Fit Journey" כשהמאמן
       לוחץ מהר, אבל לא יותר מ-CONFIG.ui.brandWaitMs */
    let lastBrand = null;
    async function makeReport(btn) {
      if (st.busy || !window.DocImage) return;
      st.busy = true;
      btn.disabled = true;
      syncBusy();
      /* הווידאו לתמונות נוצר בתוך הלחיצה (אייפון), לפני כל await */
      const kv = st.keyFrames ? stash(primeVideo(o.url)) : null;
      const brandP = brandWithin(o.brand, conf('ui').brandWaitMs, () => lastBrand, b => { lastBrand = b; });
      say(TXT.preparing);
      let images = [];
      try {
        if (kv) { try { images = await keyFrames(kv); } catch (e) { images = []; } }
        const brand = await brandP;
        if (!alive) return;
        const d = new Date();
        const spec = FC.reportSpec(st.result, brand, {
          removedIds: [...st.removed], images, note: st.note, dateText: d.toLocaleDateString('he-IL'),
        });
        const out = await window.DocImage.render(spec);
        if (!alive) return;
        /* "מכין דוח…" כבר לא רלוונטי — הדוח נפתח מעל */
        clearTimeout(statusT);
        statusEl.style.display = 'none';
        const female = !!o.female;
        const result = st.result;
        window.DocImage.openPreview({
          title: TXT.title,
          baseName: 'form-check-' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()),
          pages: out.pages, pdf: out.pdf,
          toast: o.toast, upload: o.upload,
          onSendChat: o.canSend && typeof o.sendDoc === 'function' ? async f => {
            const ok = await o.sendDoc(f.pages > 1 ? f.pdf : f.png, FC.chatCaption(result, { female }));
            if (ok === true) st.sent = true;
            return ok;
          } : null,
        });
      } catch (e) {
        if (alive) say(TXT.reportFail);
      } finally {
        if (kv) release(kv);
        images.forEach(im => { im.canvas.width = im.canvas.height = 0; });
        st.busy = false;
        if (alive) { btn.disabled = false; syncBusy(); }
      }
    }

    /* ── 🎞 סרטון עם שלד ──
       רק כשהמכשיר יודע להקליט mp4 מקנבס ורק למי ששולח. ההקלטה בזמן אמת:
       וידאו נסתר משלה (לתצוגה אין CORS, וקנבס "מלוכלך" לא מוקלט) מתנגן
       מושתק משנייה לפני החזרה הראשונה עד שנייה אחרי האחרונה, עד 90 שניות,
       ובכל פריים מצוירים עליו השלד, מונה החזרות והזווית. */
    function canVideo() { return !!o.canSend && typeof o.sendDoc === 'function' && !!recMime(); }
    function vidBoxHtml() {
      const v = st.vid;
      if (!v) return '';
      if (v.phase === 'rec') {
        return '<div class="fc-card" style="display:flex;flex-direction:column;gap:10px;">' +
          '<div class="fc-msg" data-vidmsg>' + TXT.vidProgress(v.pct || 0) + '</div>' +
          '<div class="fc-bar"><i data-vidbar style="width:' + (v.pct || 0) + '%;"></i></div></div>';
      }
      if (v.phase === 'int') return '<div class="fc-notice">' + TXT.vidInterrupted + '</div>';
      return '<div class="fc-card" style="display:flex;flex-direction:column;gap:10px;">' +
        '<div class="fc-msg">' + TXT.vidDone + '</div>' +
        '<video controls playsinline preload="metadata" src="' + v.url + '" style="display:block;width:100%;max-height:50vh;border-radius:10px;background:#000;"></video>' +
        (v.phase === 'sent'
          ? '<button type="button" class="fc-btn" disabled>' + TXT.sentOk + '</button>'
          : '<button type="button" class="fc-btn" data-vidsend>' + TXT.vidSend + '</button>') +
        '</div>';
    }
    function renderVid() {
      const box = panel.querySelector('[data-vidbox]');
      if (!box) return;
      box.innerHTML = vidBoxHtml();
      const sendBtn = box.querySelector('[data-vidsend]');
      if (sendBtn) sendBtn.onclick = () => sendVideo(sendBtn);
      syncBusy();
    }
    function vidPct(p) {
      if (!st.vid || st.vid.phase !== 'rec' || st.vid.pct === p) return;
      st.vid.pct = p;
      const m = panel.querySelector('[data-vidmsg]'), bar = panel.querySelector('[data-vidbar]');
      if (m) m.textContent = TXT.vidProgress(p);
      if (bar) bar.style.width = p + '%';
    }
    async function makeVideo(btn) {
      const mime = recMime();
      if (st.busy || !mime || !canVideo() || !st.result || !st.tr) return;
      st.busy = true;
      btn.disabled = true;
      /* בתוך הלחיצה, לפני כל await */
      const rv = stash(primeVideo(o.url));
      if (st.vid && st.vid.url) URL.revokeObjectURL(st.vid.url);
      st.vid = { phase: 'rec', pct: 0 };
      renderVid();
      const r = st.result, tr = st.tr;
      const span = r.span || { t0: 0, t1: tr.duration };
      const from = Math.max(0, span.t0 - 1);
      const to = Math.min(tr.duration, span.t1 + 1, from + 90);
      let cv2 = null, stream = null, interrupted = false, failed = null, stop = () => {}, watch = null;
      const onVis = () => { if (document.hidden) { interrupted = true; stop(); } };
      try {
        /* נסגר לפני שההקלטה התחילה (st.recStop עוד לא קיים): יוצאים, ולא
           מקליטים עד 90 שניות על וידאו שכבר לא בדף */
        await videoReady(rv);
        if (!alive) return;
        rv.pause();
        await seekTo(rv, from);
        if (!alive) return;
        const fz = frameSize(rv.videoWidth, rv.videoHeight, 720);
        cv2 = document.createElement('canvas');
        cv2.width = fz.w; cv2.height = fz.h;
        const g = cv2.getContext('2d');
        const paint = () => {
          g.drawImage(rv, 0, 0, fz.w, fz.h);
          const t = rv.currentTime, pts = ptsAt(tr, t);
          drawSkeleton(g, pts, fz.w, fz.h, { conn: ENGINE_CONN || [], side: r.side, accent });
          drawAngle(g, pts, fz.w, fz.h, r, tr.aspect);
          const n = r.reps.filter(x => x.t0 <= t).length;
          if (n) drawLabel(g, TXT.repOf(n, r.reps.length), fz.w, fz.h);
        };
        paint();
        stream = cv2.captureStream(30);
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1200000 });
        const chunks = [];
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        const stopped = new Promise(res => { rec.onstop = res; });
        let over = false, last = -1, lastAt = Date.now();
        stop = () => {
          if (over) return;
          over = true;
          clearInterval(watch);
          try { rv.pause(); } catch (e) {}
          if (rec.state !== 'inactive') rec.stop();
        };
        st.recStop = () => { interrupted = true; stop(); };
        document.addEventListener('visibilitychange', onVis);
        rv.addEventListener('ended', stop);
        /* וידאו שנתקע (רשת) — עוצרים אחרי 15 שניות בלי התקדמות */
        watch = setInterval(() => {
          if (rv.currentTime !== last) { last = rv.currentTime; lastAt = Date.now(); }
          else if (Date.now() - lastAt > 15000) { failed = 'video'; stop(); }
        }, 1000);
        rec.start(1000);
        rv.muted = true;
        rv.playbackRate = 1;
        await rv.play();
        const tick = () => {
          if (over) return;
          paint();
          vidPct(Math.max(0, Math.min(100, Math.round((rv.currentTime - from) / (to - from) * 100))));
          if (rv.currentTime >= to) { stop(); return; }
          if (typeof rv.requestVideoFrameCallback === 'function') rv.requestVideoFrameCallback(tick);
          else requestAnimationFrame(tick);
        };
        tick();
        await stopped;
        if (!alive) return;
        if (interrupted) { st.vid = { phase: 'int' }; return; }
        if (failed || !chunks.length) throw fail(failed || 'record');
        const type = mime.split(';')[0];
        const blob = new Blob(chunks, { type });
        const file = new File([blob], 'form-check-' + Date.now() + '.mp4', { type });
        st.vid = { phase: 'done', file, url: URL.createObjectURL(blob) };
      } catch (e) {
        if (!alive) return;
        st.vid = null;
        say(e && e.code === 'video' ? ERR.video : TXT.vidFail);
      } finally {
        stop();
        clearInterval(watch);
        document.removeEventListener('visibilitychange', onVis);
        st.recStop = null;
        if (stream) stream.getTracks().forEach(t => t.stop());
        release(rv);
        if (cv2) cv2.width = cv2.height = 0;
        st.busy = false;
        if (alive) renderVid();
      }
    }
    async function sendVideo(btn) {
      if (st.busy || !st.vid || !st.vid.file) return;
      st.busy = true;
      btn.disabled = true;
      syncBusy();
      let ok = false;
      try { ok = await o.sendDoc(st.vid.file, vidCaption(st.result && st.result.exercise)); } catch (e) { ok = false; }
      st.busy = false;
      if (!alive) return;
      syncBusy();
      if (ok === true) { st.sent = true; st.vid.phase = 'sent'; renderVid(); say(TXT.sentOk); }
      else { btn.disabled = false; say(typeof ok === 'string' && ok ? ok : TXT.sendFail); }
    }

    /* ── סגירה ── */
    function requestClose() {
      if (st.result && st.result.quality.tracked && !st.sent && !window.confirm(TXT.closeAsk)) return;
      close();
    }
    function close() {
      if (!alive) return;
      alive = false;
      if (st.ac) st.ac.abort();
      if (st.recStop) st.recStop();   // הקלטה באמצע נעצרת, והתוצאה לא נשמרת
      if (st.vid && st.vid.url) { try { URL.revokeObjectURL(st.vid.url); } catch (e) {} }
      if (loopId && loopId.v != null && typeof vid.cancelVideoFrameCallback === 'function') { try { vid.cancelVideoFrameCallback(loopId.v); } catch (e) {} }
      if (loopId && loopId.r != null) cancelAnimationFrame(loopId.r);
      clearTimeout(statusT);
      window.removeEventListener('resize', layout);
      document.removeEventListener('keydown', onKey);
      release(vid);
      cv.width = cv.height = 0;
      wrap.remove();
      if (_cur === self) _cur = null;
    }
    /* Esc סוגר — אבל לא כשתצוגת הדוח פתוחה מעל: היא נסגרת לבד */
    function onKey(e) {
      if (e.key !== 'Escape' || document.getElementById('doc-preview')) return;
      requestClose();
    }
    wrap.querySelector('[data-x]').onclick = requestClose;
    document.addEventListener('keydown', onKey);

    if (st.tr) analyzeNow();
    render();
    try { box.focus({ preventScroll: true }); } catch (e) {}
    return self;
  }
  /* קווי השלד מהמנוע שנטען (נשמרים גם לפתיחה חוזרת מהזיכרון) */
  let ENGINE_CONN = null;

  window.FormCheckUI = {
    MP_VERSION, MP_BASE, MP_MODEL,
    CONFIG_FALLBACK, planSampling, frameSize, pickRecMime, recMime, vidCaption, lerpPts, ptsAt, brandWithin,
    createEngine, loadEngine, engineReady, primeVideo, track, drawSkeleton, drawAngle,
    open, close: () => { if (_cur) _cur.close(); },
  };
})();
