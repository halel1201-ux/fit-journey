/* ══ 🎨 האווטאר: הציור ══
   כל דמות מורכבת כאן, בקנבס, מתמונות מוכנות (img/avatar) שרונדרו מאותו
   מודל, ולכן כל שילוב של עור, שיער, זקן, משקפיים ומבנה גוף נכון בפיקסל:
     light / dark   האדם בלי שיער, על עור בהיר ועל עור כהה
     parts          גיליון אחד עם כל התספורות, הזקנים, הגבות, המשקפיים והעיניים
   גוון העור וצבע השיער הם עקומות צבע מ-avatar-data.js. צורת הפנים היא
   מתיחה קלה לרוחב של שורות הראש, אחרי שהכול כבר מורכב.

   תצוגות: sm ו-lg = הגוף מלפנים ומאחור, למפת השרירים. p = דיוקן. */
(function () {
  const DIR = 'img/avatar/';
  const data = () => window.AVATAR_DATA;

  /* ── תמונות ── טעינה אחת לכל קובץ. טעינה שנכשלה לא נזכרת */
  const imgs = {};
  function image(name) {
    if (!imgs[name]) imgs[name] = new Promise((ok, bad) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => { delete imgs[name]; bad(new Error('avatar image: ' + name)); };
      im.src = DIR + name + '.webp';
    });
    return imgs[name];
  }
  /* הגדולות תופסות הרבה זיכרון אחרי הפענוח, ולא נשארות אחרי שהמפה נסגרת.
     drop('sm') אחרי הקיר: שם נטענים כל מבני הגוף */
  function drop(size) { Object.keys(imgs).forEach(k => { if (k.includes('-' + size + '-')) delete imgs[k]; }); }

  /* עקומה של 33 נקודות → טבלה של 256 לכל ערוץ, אחת אחרי השנייה */
  const tables = new WeakMap();
  function table(curve) {
    if (!curve) return null;
    let t = tables.get(curve); if (t) return t;
    t = new Uint8ClampedArray(768);
    curve.forEach((c, k) => { const n = c.length - 1; for (let v = 0; v < 256; v++) { const x = v / 255 * n, i = Math.min(n - 1, x | 0); t[k * 256 + v] = c[i] + (c[i + 1] - c[i]) * (x - i); } });
    tables.set(curve, t); return t;
  }

  /* גבות כהות מעט מהשיער. לבנות נראות כמו איפור */
  const BROWS = { blond: 'light', grey: 'dark' };

  /* צורת הפנים: כמה להרחיב כל שורה. v: 0 = הקודקוד, 1 = הסנטר */
  const bump = (v, c, w) => Math.exp(-Math.pow((v - c) / w, 2));
  const FACES = {
    round: v => 1 + 0.075 * bump(v, 0.68, 0.30),
    square: v => 1 + 0.085 * bump(v, 0.88, 0.20) + 0.012 * bump(v, 0.3, 0.4),
    long: v => 1 - 0.055 * (v < 0 ? bump(v, 0, 0.35) : v > 0.95 ? bump(v, 0.95, 0.12) : 1),
  };
  function warp(d, w, h, head, face) {
    const f = FACES[face]; if (!f) return;
    const [cx, top, chin, hw] = head, H = chin - top, x0 = Math.max(0, Math.floor(cx - hw * 2.2)), x1 = Math.min(w, Math.ceil(cx + hw * 2.2)), n = x1 - x0;
    if (n < 4 || H < 4) return;
    const row = new Uint8ClampedArray(n * 4);
    for (let y = Math.max(0, Math.floor(top - H * 0.45)), e = Math.min(h, Math.ceil(chin + H * 0.35)); y < e; y++) {
      const s = f((y - top) / H); if (Math.abs(s - 1) < 0.002) continue;
      const o = (y * w + x0) * 4; row.set(d.subarray(o, o + n * 4));
      for (let i = 0; i < n; i++) {
        const u = x0 + i - cx, a = Math.abs(u) / hw, q = Math.max(0, Math.min(1, (2.1 - a) / 0.9)), k = q * q * (3 - 2 * q);
        const p = Math.max(0, Math.min(n - 1.001, i + (u / s - u) * k)), j = p | 0, t = p - j;
        for (let c = 0; c < 3; c++) d[o + i * 4 + c] = row[j * 4 + c] * (1 - t) + row[j * 4 + 4 + c] * t;
      }
    }
  }

  /* הדמות כפיקסלים: { w, h, data, occ }.
     view: 'sm' | 'lg' | 'p'.  o.width: רוחב התוצאה, ו-o.rect: [x, y, רוחב, גובה]
     חלק מהתמונה (רק לדיוקן).  o.skin: בגוף, אילו פיקסלים הם עור (מהמפה).
     occ: כמה השיער מכסה, כדי שהזהב של הגב לא יידלק מעליו */
  async function paint(look, view, o) {
    o = o || {};
    const D = data(), id = look.sex + '-' + look.build, B = D.bodies[id][view], tone = D.skin[look.skin], H = c => ({ t: table(D.hair[c]), mono: c === 'grey' }), hair = H(look.haircol);
    const names = [`${id}-${view}-${tone.ref}`, `${id}-${view}-parts`].concat(view === 'p' ? [`${id}-p-skin`] : []);
    const [im, sheet, mask] = await Promise.all(names.map(image));
    const R = o.rect || [0, 0, B.w, B.h], s = (o.width || R[2]) / R[2], w = Math.round(R[2] * s), h = Math.round(R[3] * s);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high';
    const at = () => c.setTransform(s, 0, 0, s, -R[0] * s, -R[1] * s), off = () => c.setTransform(1, 0, 0, 1, 0, 0);
    at(); c.drawImage(im, 0, 0, B.w, B.h); off();
    const out = c.getImageData(0, 0, w, h), d = out.data, lut = table(tone.lut);
    if (lut) {
      let m = o.skin, st = 1;
      if (mask) { at(); c.drawImage(mask, 0, 0, B.w, B.h); off(); m = c.getImageData(0, 0, w, h).data; st = 4; }
      for (let i = 0, j = 0, n = w * h; i < n; i++, j += 4) {
        const k = m[i * st]; if (!k) continue;
        const a = k / 255, b = 1 - a;
        d[j] = d[j] * b + lut[d[j]] * a; d[j + 1] = d[j + 1] * b + lut[256 + d[j + 1]] * a; d[j + 2] = d[j + 2] * b + lut[512 + d[j + 2]] * a;
      }
    }
    /* מלמטה למעלה. העיניים מצוירות רק בדיוקן: בגוף הן שני פיקסלים */
    const list = [['eyes_' + look.eyes, null], ['brows', H(BROWS[look.haircol] || look.haircol)], ['hair_' + look.hair, hair], ['beard_' + look.beard, hair]].concat(look.glasses ? [['glasses', null]] : []);
    let occ = null;
    for (const [name, tint] of list) for (const [sx, sy, tw, th, dx, dy] of B.parts[name] || []) {
      const x0 = Math.max(0, Math.floor((dx - R[0]) * s) - 1), y0 = Math.max(0, Math.floor((dy - R[1]) * s) - 1), x1 = Math.min(w, Math.ceil((dx + tw - R[0]) * s) + 1), y1 = Math.min(h, Math.ceil((dy + th - R[1]) * s) + 1);
      if (x1 <= x0 || y1 <= y0) continue;
      off(); c.clearRect(x0, y0, x1 - x0, y1 - y0); at(); c.drawImage(sheet, sx, sy, tw, th, dx, dy, tw, th); off();
      const q = c.getImageData(x0, y0, x1 - x0, y1 - y0).data, cover = view !== 'p' && name.startsWith('hair_');
      if (cover && !occ) occ = new Uint8Array(w * h);
      for (let y = y0, i = 0; y < y1; y++) for (let x = x0, j = (y * w + x0) * 4; x < x1; x++, i += 4, j += 4) {
        const A = q[i + 3]; if (!A) continue;
        const a = A / 255, b = 1 - a;
        if (tint && tint.t) {
          /* אפור: מהבהירות בלבד, אחרת שאריות של חום הופכות לכחול */
          const g = tint.mono ? (q[i] * 0.3 + q[i + 1] * 0.5 + q[i + 2] * 0.2) | 0 : -1, t = tint.t;
          d[j] = d[j] * b + t[g < 0 ? q[i] : g] * a; d[j + 1] = d[j + 1] * b + t[256 + (g < 0 ? q[i + 1] : g)] * a; d[j + 2] = d[j + 2] * b + t[512 + (g < 0 ? q[i + 2] : g)] * a;
        }
        else { d[j] = d[j] * b + q[i] * a; d[j + 1] = d[j + 1] * b + q[i + 1] * a; d[j + 2] = d[j + 2] * b + q[i + 2] * a; }
        if (cover && A > occ[j >> 2]) occ[j >> 2] = A;
      }
    }
    B.heads.forEach(p => warp(d, w, h, [(p[0] - R[0]) * s, (p[1] - R[1]) * s, (p[2] - R[1]) * s, p[3] * s], look.face));
    return { w, h, data: d, image: out, occ };
  }

  /* דיוקן על קנבס. close: רק הפנים (לעיגול הקטן). ציור חדש שהתחיל בינתיים מנצח.
     true = צויר, false = ציור חדש החליף אותו, null = התמונות לא נטענו */
  function portrait(cv, look, o) {
    o = o || {};
    const me = cv._av = (cv._av || 0) + 1, D = data(), id = look.sex + '-' + look.build, B = D && D.bodies[id] && D.bodies[id].p;
    if (!B) return Promise.resolve(null);
    const p = B.heads[0], H = p[2] - p[1], side = H * 1.62, rect = o.close ? [p[0] - side / 2, p[1] - H * 0.36, side, side] : null;
    return paint(look, 'p', { width: o.width, rect }).then(r => {
      if (cv._av !== me) return false;
      cv.width = r.w; cv.height = r.h; cv.getContext('2d').putImageData(r.image, 0, 0); return true;
    }).catch(() => null);
  }

  window.AvatarArt = Object.freeze({ image, paint, portrait, drop, warp, table });
})();
