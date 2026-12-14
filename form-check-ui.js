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

  /* הגדרות הדגימה: מ-FormCheck.CONFIG.sample כשהוא קיים, כדי שכל
     מספר יישב במקום אחד. מקבל גם את CONFIG כולו וגם את sample לבד. */
  const SAMPLE_FALLBACK = { fps: 10, slowFps: 6, slowStepMs: 150, probeSteps: 15, maxSeconds: 180, maxSide: 480 };
  function sampleCfg(cfg) {
    if (cfg && cfg.sample) return cfg.sample;
    if (cfg && cfg.fps) return cfg;
    const FC = typeof window !== 'undefined' && window.FormCheck;
    return (FC && FC.CONFIG && FC.CONFIG.sample) || SAMPLE_FALLBACK;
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
      catch (e2) { throw fail(typeof navigator !== 'undefined' && navigator.onLine === false ? 'network' : 'engine', e2); }
    }
    const conn = (vision.PoseLandmarker.POSE_CONNECTIONS || [])
      .filter(c => c.start >= 11 && c.end >= 11).map(c => [c.start, c.end]);
    return { vision, landmarker, delegate, conn };
  }

  /* מנוע אחד לכל חיי הדף. כישלון לא נשמר: הלחיצה הבאה מנסה שוב */
  let _engine = null, _engineReady = false;
  function loadEngine() {
    if (!_engine) {
      _engine = createEngine(u => import(u));
      _engine.then(() => { _engineReady = true; }, () => { _engine = null; });
    }
    return _engine;
  }
  function engineReady() { return _engineReady; }

  /* זיהוי שנכשל משאיר את הגרף של MediaPipe שבור לתמיד (גם חותמת זמן
     תקינה אחריו נדחית). זורקים את המנוע, והניסיון הבא בונה חדש */
  function dropEngine(eng) {
    _engine = null;
    _engineReady = false;
    try { eng.landmarker.close(); } catch (e) {}
  }

  /* detectForVideo דורש חותמות זמן עולות לכל חיי ה-landmarker, גם בין
     סרטונים וגם בהתחלה מחדש בקצב איטי. כל מעבר מקבל חלון משלו */
  let tsBase = 0;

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
  const macrotask = () => new Promise(r => setTimeout(r, 0));

  /* מחכה ל-loadeddata, עד 20 שניות */
  function videoReady(v, signal) {
    if (v.readyState >= 2) return Promise.resolve();
    return new Promise((res, rej) => {
      const done = (fn, x) => {
        clearTimeout(t);
        v.removeEventListener('loadeddata', ok);
        v.removeEventListener('error', bad);
        if (signal) signal.removeEventListener('abort', stop);
        fn(x);
      };
      const ok = () => done(res);
      const bad = () => done(rej, fail('video'));
      const stop = () => done(rej, fail('aborted'));
      const t = setTimeout(bad, 20000);
      v.addEventListener('loadeddata', ok);
      v.addEventListener('error', bad);
      if (signal) signal.addEventListener('abort', stop);
    });
  }

  /* קפיצה לזמן t. המאזינים נרשמים לפני ההצבה, אחרת seeked מהיר מתפספס.
     ממשיכים כש-seeked הגיע, ואם יש requestVideoFrameCallback — כשגם
     הפריים החדש הוצג, או 120ms אחרי seeked (דפדפן שלא קורא לו לווידאו
     מחוץ למסך). קפיצה שלא נגמרת תוך 10 שניות = הסרטון לא נטען. */
  function seekTo(v, t) {
    return new Promise((res, rej) => {
      const rvfc = typeof v.requestVideoFrameCallback === 'function';
      let seeked = false, framed = !rvfc, wait = null, id = null, over = false;
      const end = (fn, x) => {
        if (over) return;
        over = true;
        clearTimeout(wait); clearTimeout(guard);
        v.removeEventListener('seeked', onSeeked);
        v.removeEventListener('error', onError);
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
      if (rvfc) id = v.requestVideoFrameCallback(() => { id = null; framed = true; if (seeked) end(res); });
      v.currentTime = t;
    });
  }

  function now() { return (typeof performance !== 'undefined' ? performance : Date).now(); }
  const r4 = x => Math.round(x * 1e4) / 1e4;
  const r3 = x => Math.round(x * 1e3) / 1e3;

  /* מעבר על הסרטון: דגימה כל 1/fps שנייה, זיהוי גוף בכל דגימה.
     onProgress(p, { slow }) כל 10 דגימות, ואז הפסקה קצרה כדי שהמסך
     יתעדכן וכפתור הביטול יגיע. מכשיר איטי (זמן ממוצע לדגימה מעל
     slowStepMs ב-probeSteps הראשונות) → התחלה מחדש אחת בקצב slowFps. */
  async function track(url, o) {
    o = o || {};
    const s = sampleCfg(o.cfg);
    const signal = o.signal;
    const onProgress = typeof o.onProgress === 'function' ? o.onProgress : () => {};
    const v = o.video || primeVideo(url);
    let cv = null;
    try {
      const eng = await loadEngine();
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
        const base = tsBase, frames = [];
        let spent = 0, firstMs = 0, restart = false;
        try {
          for (let i = 0; i < plan.count; i++) {
            if (aborted(signal)) throw fail('aborted');
            const t = i / plan.fps, a = now();
            await seekTo(v, t);
            g.drawImage(v, 0, 0, fs.w, fs.h);
            /* וידאו בלי הרשאת CORS "מלכלך" את הקנבס, ואז אי אפשר לקרוא אותו */
            if (i === 0) { try { g.getImageData(0, 0, 1, 1); } catch (e) { throw fail('cors', e); } }
            let res;
            try { res = eng.landmarker.detectForVideo(cv, base + Math.round(t * 1000)); }
            catch (e) { dropEngine(eng); throw fail('engine', e); }
            const p = res && res.landmarks && res.landmarks[0];
            frames.push({ t: r3(t), pts: p ? p.map(q => [r4(q.x), r4(q.y), r3(q.visibility || 0)]) : null });
            /* הדגימה הראשונה לא נספרת: הזיהוי הראשון כולל את חימום ה-GPU
               (שנייה ויותר גם במחשב מהיר), ובלי זה כל ניתוח ראשון בדף
               נופל לקצב האיטי */
            if (i > 0) spent += now() - a; else firstMs = Math.round(now() - a);
            if (!slow && i === s.probeSteps && plan.fps > s.slowFps && spent / s.probeSteps > s.slowStepMs) {
              restart = true;
              break;
            }
            if ((i + 1) % 10 === 0) {
              onProgress((i + 1) / plan.count, { slow });
              await macrotask();
            }
          }
        } finally {
          tsBase = base + Math.round(plan.seconds * 1000) + 1000;
        }
        if (restart) {
          slow = true;
          plan = planSampling(duration, Object.assign({}, s, { fps: s.slowFps }));
          onProgress(0, { slow });
          continue;
        }
        out = { frames, fps: plan.fps, aspect: fs.aspect, duration, clipped: plan.clipped, slow,
          delegate: eng.delegate, firstMs, stepMs: frames.length > 1 ? Math.round(spent / (frames.length - 1)) : 0 };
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
  function drawSkeleton(ctx, pts, w, h, o) {
    if (!pts) return;
    o = o || {};
    const conn = o.conn || [];
    const minVis = o.minVis != null ? o.minVis : 0.5;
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

  window.FormCheckUI = {
    MP_VERSION, MP_BASE, MP_MODEL,
    planSampling, frameSize, pickRecMime, lerpPts,
    createEngine, loadEngine, engineReady, primeVideo, track, drawSkeleton,
  };
})();
