/* ══ 🖨️ מסמך כתמונה ו-PDF — משותף למאמן (coach.html) ולמתאמן (dashboard.html) ══
   רשימת בדיקות דם וקבלה צריכות לצאת כקובץ אמיתי — תמונה (PNG) או
   PDF — שאפשר לשלוח בוואטסאפ או לשמור, בדפדפן, באייפון ובאנדרואיד.
   בלי פלאגין חדש באפליקציה ובלי ספרייה: כל מסמך מצויר כאן ישר על
   קנבס (עברית מימין לשמאל, Heebo, לוגו המאמן), וה-PDF נבנה ביד
   מתמונות ה-JPEG של העמודים (PDF מינימלי, תמונה לכל עמוד).

   החלק הטהור (פריסה, עטיפת שורות, בניית ה-PDF, בחירת הכפתורים) נבדק
   ב-tests/doc-image.test.mjs בלי דפדפן. לכן שום דבר כאן לא נוגע
   ב-document בזמן הטעינה. */
(function () {
  const HEB = /[֐-׿]/;

  /* עטיפה חמדנית לפי רווחים. מילה שרחבה מהשורה לבדה (קישור, מספר
     ארוך בלי רווח) נשברת לפי תווים — אחרת היא נחתכת בקצה הדף.
     שורה חדשה בטקסט נשמרת (הערות בקבלה). */
  function wrapLines(text, maxW, measure) {
    const paras = String(text == null ? '' : text).split(/\r?\n/);
    const out = [];
    paras.forEach(par => {
      const s = par.replace(/\s+/g, ' ').trim();
      if (!s) { out.push(''); return; }
      let cur = '';
      for (const w of s.split(' ')) {
        const tryLine = cur ? cur + ' ' + w : w;
        if (measure(tryLine) <= maxW) { cur = tryLine; continue; }
        if (cur) { out.push(cur); cur = ''; }
        if (measure(w) <= maxW) { cur = w; continue; }
        let part = '';
        for (const ch of Array.from(w)) {
          if (part && measure(part + ch) > maxW) { out.push(part); part = ch; }
          else part += ch;
        }
        cur = part;
      }
      if (cur) out.push(cur);
    });
    /* שורות ריקות בקצוות לא תופסות מקום; טקסט ריק לגמרי → [''] */
    while (out.length > 1 && out[out.length - 1] === '') out.pop();
    while (out.length > 1 && out[0] === '') out.shift();
    return out.length ? out : [''];
  }

  /* כיוון לכל שורה בנפרד: "ALT (GPT)" בכיוון ימין-לשמאל היה מציג את
     הסוגריים הפוכים. שורה בלי אות עברית — משמאל לימין. */
  function dirOf(text) { return HEB.test(String(text || '')) ? 'rtl' : 'ltr'; }

  function parseHex(hex) {
    const s = String(hex || '').trim().replace('#', '');
    const full = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
  }

  /* מאמן שבחר צבע כהה (כחול נייבי, שחור) היה מקבל כותרות שלא רואים
     על הרקע הכהה. מתחת לבהירות 0.1 (ניגוד של פחות מ-3:1 מול שחור) מערבבים 55% לבן; שאר הצבעים נשארים כמו שהמאמן בחר. */
  function readableOn(hex) {
    const rgb = parseHex(hex);
    if (!rgb) return hex;
    const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    if (L >= 0.1) return hex;
    return '#' + rgb.map(c => Math.round(c + (255 - c) * 0.55).toString(16).padStart(2, '0')).join('');
  }

  function rgba(hex, a) {
    const rgb = parseHex(hex) || [128, 128, 128];
    return 'rgba(' + rgb.join(',') + ',' + a + ')';
  }

  /* פריסה לעמודות ולעמודים. blocks = [{ h, keepNext }] בפיקסלים.
     מחזיר pages[עמוד][עמודה][אינדקס בלוק]. עמודה 0 היא הימנית.
     כותרת חלק (keepNext) לא נשארת לבד בתחתית: אם היא והפריט שאחריה
     לא נכנסים — שתיהן עוברות לעמודה הבאה. בלוק גבוה מעמודה שלמה
     מקבל עמודה ריקה משלו, כך שהלולאה תמיד מתקדמת. */
  function flowOnce(blocks, idx, colH) {
    const columns = [];
    let col = [], used = 0;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      const h = blocks[i].h;
      if (col.length) {
        let need = h;
        if (blocks[i].keepNext && k + 1 < idx.length) need += blocks[idx[k + 1]].h;
        if (used + need > colH) { columns.push(col); col = []; used = 0; }
      }
      col.push(i);
      used += h;
    }
    if (col.length) columns.push(col);
    return columns;
  }

  function flowColumns(blocks, o) {
    const cols = Math.max(1, (o && o.cols) || 1);
    const colH = (o && o.colH) || 1;
    if (!blocks || !blocks.length) return [];
    const columns = flowOnce(blocks, blocks.map((_, i) => i), colH);
    const pages = [];
    for (let i = 0; i < columns.length; i += cols) pages.push(columns.slice(i, i + cols));
    /* איזון של העמוד האחרון בלבד: בלי זה רשימה קצרה ממלאת עמודה
       ימנית אחת עד הסוף ומשאירה את השמאלית כמעט ריקה */
    const last = pages[pages.length - 1];
    const idx = [].concat(...last);
    if (cols === 2 && idx.length > 1) {
      const T = idx.reduce((s, i) => s + blocks[i].h, 0);
      const tallest = Math.max(...idx.map(i => blocks[i].h));
      for (let L = Math.max(Math.ceil(T / 2), tallest); L <= colH; L += 10) {
        const c = flowOnce(blocks, idx, L);
        if (c.length <= 2) { pages[pages.length - 1] = c; break; }
      }
    }
    return pages;
  }

  /* PDF מינימלי ביד: תמונת JPEG לכל עמוד (DCTDecode — ה-JPEG נכנס
     כמו שהוא, בלי לפענח). בתים בלבד, בלולאת charCode, כדי שיעבוד
     בכל דפדפן ובבדיקות. רוחב העמוד A4 ‏(595.28pt), הגובה לפי התמונה. */
  function buildPdf(pages) {
    const parts = [];
    let len = 0;
    const offsets = [];
    const bytes = s => {
      const b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
      parts.push(b); len += b.length;
    };
    const raw = b => { parts.push(b); len += b.length; };
    const obj = (num, body) => { offsets[num] = len; bytes(num + ' 0 obj\n' + body + '\nendobj\n'); };

    const n = pages.length;
    const size = 3 + 3 * n;
    bytes('%PDF-1.4\n%');
    raw(new Uint8Array([0xFF, 0xFF, 0xFF, 0xFF]));   // סימן שהקובץ בינארי
    bytes('\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + pages.map((_, i) => (3 + 3 * i) + ' 0 R').join(' ') + '] /Count ' + n + ' >>');
    pages.forEach((p, i) => {
      const P = 3 + 3 * i, C = 4 + 3 * i, I = 5 + 3 * i;
      const PH = (595.28 * p.h / p.w).toFixed(2);
      obj(P, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 ' + PH + '] /Resources << /XObject << /Im0 ' + I +
        ' 0 R >> >> /Contents ' + C + ' 0 R >>');
      const content = 'q 595.28 0 0 ' + PH + ' 0 0 cm /Im0 Do Q';
      obj(C, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
      offsets[I] = len;
      bytes(I + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>\nstream\n');
      raw(p.jpeg);
      bytes('\nendstream\nendobj\n');
    });
    const xref = len;
    let x = 'xref\n0 ' + size + '\n0000000000 65535 f \n';
    for (let k = 1; k < size; k++) x += String(offsets[k]).padStart(10, '0') + ' 00000 n \n';
    bytes(x);
    bytes('trailer\n<< /Size ' + size + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    const out = new Uint8Array(len);
    let at = 0;
    parts.forEach(b => { out.set(b, at); at += b.length; });
    return out;
  }

  /* אילו כפתורים מוצגים, לפי מה שהמכשיר יודע לעשות:
     - שיתוף קבצים קיים (אייפון, אנדרואיד בדפדפן) → שתף כתמונה / כ-PDF.
     - בדפדפן (לא באפליקציה) → גם שמירה רגילה.
     - באפליקציית האנדרואיד אין שיתוף ואין הורדה: הקובץ עולה ונפתח
       בכרום בקישור רגיל. תמונה רק כשיש עמוד אחד.
     - שליחה בצ'אט כשהמסך שפתח את המסמך יודע לשלוח. */
  function pickActions(env) {
    const e = env || {};
    const a = [];
    if (e.shareImg) a.push('share-img');
    if (e.sharePdf) a.push('share-pdf');
    if (!e.native) a.push('save-img', 'save-pdf');
    if (e.native && !e.shareImg && e.hasUpload) {
      a.push('open-pdf');
      if (e.pages === 1) a.push('open-img');
    }
    if (e.hasChat) a.push('chat');
    return a;
  }

  /* ══ מכאן: ציור בדפדפן ══ */
  /* עשרה עמודים: הרשימה הארוכה ביותר שהעורך מאפשר נכנסת בפחות.
     אם בכל זאת נחתך — העמוד האחרון אומר זאת (TRUNC_NOTE) */
  const A4 = { w: 1240, h: 1754, maxPages: 10 };
  const TRUNC_NOTE = 'הרשימה המלאה באפליקציה';
  const M = 70, GUT = 50, LOGO = 150;
  const font = (w, px) => w + ' ' + px + 'px Heebo, Arial, sans-serif';
  const ICON = 'icon-512.png';

  /* fonts.ready לא טוען משקל שעוד לא הופיע בדף, ולכן מבקשים כל משקל
     במפורש (גם עברית וגם לטינית). אחרי 3 שניות ממשיכים בכל מקרה:
     עדיף מסמך בגופן גיבוי מאשר מסמך שלא נוצר. */
  function ensureFonts() {
    try {
      if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return Promise.resolve();
      const all = Promise.all([400, 700, 900].map(w =>
        document.fonts.load(w + ' 32px Heebo', 'אבג Abc 123').catch(() => null)));
      return Promise.race([all, new Promise(r => setTimeout(r, 3000))]).then(() => {}, () => {});
    } catch (e) { return Promise.resolve(); }
  }

  /* כמו loadShareLogo בדף המתאמן: crossOrigin, ובדיקה על קנבס של
     פיקסל אחד. לוגו בלי הרשאת CORS "מלכלך" את הקנבס ואז toBlob נכשל,
     וכל המסמך איתו. ‎cors=1‎: עותק שנשמר בזיכרון בלי CORS (הלוגו בסרגל
     העליון) נכשל כאן בספארי. */
  function loadLogo(url) {
    if (!url || typeof Image === 'undefined') return Promise.resolve(null);
    return new Promise(res => {
      const img = new Image();
      let done = false;
      const fin = v => { if (!done) { done = true; res(v); } };
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        let t = null;
        try {
          t = document.createElement('canvas'); t.width = t.height = 1;
          const tc = t.getContext('2d'); tc.drawImage(img, 0, 0, 1, 1); tc.getImageData(0, 0, 1, 1);
          fin(img.naturalWidth ? img : null);
        } catch (e) { fin(null); }
        finally { if (t) t.width = t.height = 0; }
      };
      img.onerror = () => fin(null);
      setTimeout(() => fin(null), 4000);
      img.src = /^(data|blob):/i.test(url) ? url : url + (url.includes('?') ? '&' : '?') + 'cors=1';
    });
  }

  /* הלוגו של המאמן נכשל → האייקון של האפליקציה, פעם אחת → בלי לוגו.
     fallback=false (header.logoFallback: false): בלי האייקון — בקבלה
     של מאמן לא מופיע הסמל של Fit Journey במקום הלוגו שלו. */
  async function resolveLogo(url, fallback) {
    if (!url) return null;
    const img = await loadLogo(url);
    if (img || url === ICON || fallback === false) return img;
    return loadLogo(ICON);
  }

  function themeOf(spec) {
    const t = spec.theme || {};
    const fg = t.fg || '#f2f2f2', accent = t.accent || '#FF6B00', muted = t.muted || '#9a9a9a';
    return {
      bg: t.bg || '#0a0a0a', fg, accent, muted,
      headBg: t.headBg || null, headFg: t.headFg || (t.headBg ? '#ffffff' : accent), headMuted: t.headMuted || muted,
      rule: t.rule || accent,
      boxBg: t.boxBg || rgba(accent, 0.08), boxBorder: t.boxBorder || rgba(accent, 0.45), boxFg: t.boxFg || fg,
      amountBg: t.amountBg || rgba(accent, 0.08), amountBorder: t.amountBorder || accent, amountFg: t.amountFg || accent,
      badge: t.badge || '#c0392b',
    };
  }

  /* כל שורה נכתבת עם הכיוון שלה; היישור תמיד בפיקסלים מוחלטים.
     בשורה עברית, אחרי כל רצף לטיני בא סימן RLM (לא נראה ולא תופס רוחב):
     בלעדיו "הופק מ-Fit Journey · 14.12.2026" הוצג עם המקף צמוד לתאריך,
     כי מה שבא אחרי הרצף הלטיני נצמד אליו. */
  const LATIN_RUN = /[A-Za-z][A-Za-z0-9]*(?:[ .\/&'+-]+[A-Za-z0-9]+)*/g;
  function put(ctx, s, x, y, f, color, align) {
    const dir = dirOf(s);
    if (dir === 'rtl') s = s.replace(LATIN_RUN, '$&‏');
    ctx.font = f;
    ctx.fillStyle = color;
    if ('direction' in ctx) ctx.direction = dir;
    ctx.textAlign = align || 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(s, x, y);
  }

  function measurer(ctx, f) { return s => { ctx.font = f; return ctx.measureText(s).width; }; }

  function ellipsize(line, maxW, measure) {
    let s = line;
    while (s && measure(s + '…') > maxW) s = Array.from(s).slice(0, -1).join('');
    return s.trim() + '…';
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* הכותרת: טקסט מימין, לוגו משמאל, קו בצבע המותג מתחת. חוזרת בכל עמוד. */
  function layoutHeader(mc, spec, th, W, logo) {
    const hd = spec.header || {};
    const textW = W - 2 * M - (logo ? LOGO + 36 : 0);
    const rows = [];
    let y = 0;
    const add = (lines, f, color, lh, gapBefore) => {
      if (!lines.length) return;
      if (rows.length) y += gapBefore || 0;
      rows.push({ lines, f, color, lh, y });
      y += lines.length * lh;
    };
    if (hd.kicker) add(wrapLines(hd.kicker, textW, measurer(mc, font(400, 24))).slice(0, 2), font(400, 24), th.headMuted, 34);
    if (hd.title) {
      let f = font(900, 58), lh = 68;
      let tl = wrapLines(hd.title, textW, measurer(mc, f));
      if (tl.length > 1) { f = font(900, 44); lh = 54; tl = wrapLines(hd.title, textW, measurer(mc, f)); }
      if (tl.length > 2) tl = [tl[0], ellipsize(tl[1], textW, measurer(mc, f))];
      add(tl, f, th.headFg, lh, 4);
    }
    let badge = null;
    if (hd.badge && hd.badge.text) {
      const bt = wrapLines(hd.badge.text, textW - 40, measurer(mc, font(900, 26)));
      const bs = hd.badge.sub ? wrapLines(hd.badge.sub, textW - 40, measurer(mc, font(400, 20))) : [];
      const mw = Math.max(...bt.map(measurer(mc, font(900, 26))), ...bs.map(measurer(mc, font(400, 20))));
      y += 12;
      badge = { bt, bs, y, w: Math.min(textW, mw + 40), h: bt.length * 36 + bs.length * 28 + 20 };
      y += badge.h;
    }
    if (hd.subtitle) add(wrapLines(hd.subtitle, textW, measurer(mc, font(700, 24))), font(700, 24), th.headBg ? th.headFg : th.fg, 34, 10);
    (hd.lines || []).filter(Boolean).forEach((l, i) =>
      add(wrapLines(l, textW, measurer(mc, font(400, 21))), font(400, 21), th.headMuted, 30, i ? 0 : 6));
    const textH = y;
    const h = Math.max(230, textH + 80, logo ? LOGO + 80 : 0);
    const top = Math.round((h - textH) / 2);
    return { h, rows, badge, top, textR: W - M, logo };
  }

  function drawHeader(ctx, H, th, W) {
    if (th.headBg) { ctx.fillStyle = th.headBg; ctx.fillRect(0, 0, W, H.h); }
    if (H.logo) {
      const img = H.logo;
      const ar = img.naturalWidth / img.naturalHeight;
      const x = M, y = Math.round((H.h - LOGO) / 2);
      const s = Math.min(LOGO / img.naturalWidth, LOGO / img.naturalHeight);
      const w = img.naturalWidth * s, h = img.naturalHeight * s;
      ctx.save();
      /* לוגו כמעט ריבועי מקבל פינות מעוגלות וטבעת, כמו אייקון;
         לוגו רחב (שם + סמל) מוצג כמו שהוא, בלי מסגרת שתחתוך אותו */
      const square = ar > 0.8 && ar < 1.25;
      if (square) { roundRect(ctx, x, y, LOGO, LOGO, 28); ctx.clip(); }
      ctx.drawImage(img, x + (LOGO - w) / 2, y + (LOGO - h) / 2, w, h);
      ctx.restore();
      if (square) {
        ctx.save();
        roundRect(ctx, x, y, LOGO, LOGO, 28);
        ctx.lineWidth = 2; ctx.strokeStyle = rgba(th.accent, 0.45); ctx.stroke();
        ctx.restore();
      }
    }
    H.rows.forEach(r => r.lines.forEach((l, k) => put(ctx, l, H.textR, H.top + r.y + k * r.lh + r.lh / 2, r.f, r.color)));
    if (H.badge) {
      const b = H.badge, by = H.top + b.y;
      ctx.save();
      roundRect(ctx, H.textR - b.w, by, b.w, b.h, 10);
      ctx.lineWidth = 3; ctx.strokeStyle = th.badge; ctx.stroke();
      ctx.restore();
      b.bt.forEach((l, k) => put(ctx, l, H.textR - 20, by + 10 + k * 36 + 18, font(900, 26), th.badge));
      b.bs.forEach((l, k) => put(ctx, l, H.textR - 20, by + 10 + b.bt.length * 36 + k * 28 + 14, font(400, 20), th.badge));
    }
    ctx.fillStyle = th.rule;
    ctx.fillRect(0, H.h, W, th.headBg ? 6 : 2);
  }

  /* מדידת כל בלוק לרוחב העמודה: הגובה קובע את הפריסה, והשורות
     העטופות נשמרות לציור, כך שמה שנמדד הוא בדיוק מה שמצויר */
  function measureBlock(mc, b, colW) {
    const m = f => measurer(mc, f);
    switch (b.t) {
      case 'section': {
        const lines = wrapLines(b.text, colW, m(font(900, 30)));
        return { b, lines, h: 18 + lines.length * 40 + 10, keepNext: true };
      }
      case 'item': {
        const tw = colW - 26;
        const lines = wrapLines(b.text, tw, m(font(700, 27)));
        const notes = b.note ? wrapLines(b.note, tw, m(font(400, 21))) : [];
        return { b, lines, notes, h: lines.length * 38 + notes.length * 30 + 10, keepNext: !!b.keepNext };
      }
      case 'kv': {
        const pairs = (b.pairs || []).filter(p => p);
        const n = Math.max(1, pairs.length);
        const cw = (colW - (n - 1) * 30) / n;
        const cells = pairs.map(p => ({
          label: wrapLines(p[0], cw, m(font(700, 20))),
          value: wrapLines(p[1], cw, m(font(700, 28))),
          sub: p[2] ? wrapLines(p[2], cw, m(font(400, 20))) : [],
        }));
        const ch = Math.max(0, ...cells.map(c => c.label.length * 30 + c.value.length * 38 + c.sub.length * 28));
        return { b, cells, cw, h: ch + 30, keepNext: !!b.keepNext };
      }
      case 'para': {
        const pad = b.box ? 22 : 0;
        const f = b.box ? font(400, 24) : font(700, 28), lh = b.box ? 36 : 38;
        const label = b.label ? wrapLines(b.label, colW, m(font(700, 20))) : [];
        const lines = wrapLines(b.text, colW - 2 * pad, m(f));
        return { b, label, lines, f, lh, pad, h: label.length * 30 + lines.length * lh + 2 * pad + 30, keepNext: !!b.keepNext };
      }
      case 'amount': {
        const iw = colW - 52;
        const pre = (b.lines || []).filter(Boolean).map(l => wrapLines(l, iw, m(font(400, 22)))).flat();
        const label = b.label ? wrapLines(b.label, iw, m(font(400, 22))) : [];
        const foot = b.foot ? wrapLines(b.foot, iw, m(font(400, 20))) : [];
        const boxH = 26 + pre.length * 34 + 80 + label.length * 32 + foot.length * 30 + 22;
        return { b, pre, label, foot, boxH, h: boxH + 30, keepNext: !!b.keepNext };
      }
      /* עד שלוש תמונות זו לצד זו (שני פריימים מהסרטון בדוח ניתוח
         הטכניקה), כל אחת עם כיתוב מתחתיה. בלי תמונות — גובה 0 */
      case 'image': {
        const imgs = (b.images || []).filter(Boolean).slice(0, 3);
        if (!imgs.length) return { b, h: 0 };
        const n = imgs.length;
        const cw = (colW - (n - 1) * 24) / n;
        const imgH = b.h || 520;
        const cells = imgs.map(im => ({ canvas: im.canvas || null,
          caption: im.caption ? wrapLines(im.caption, cw, m(font(400, 20))) : [] }));
        const capLines = Math.max(0, ...cells.map(c => c.caption.length));
        return { b, cells, cw, imgH, h: imgH + capLines * 28 + 30, keepNext: !!b.keepNext };
      }
      default:
        return { b, h: 0 };
    }
  }

  function drawBlock(ctx, L, xr, y, colW, th) {
    const b = L.b;
    switch (b.t) {
      case 'section':
        L.lines.forEach((l, k) => put(ctx, l, xr, y + 18 + k * 40 + 20, font(900, 30), th.accent));
        ctx.fillStyle = rgba(th.accent, 0.35);
        ctx.fillRect(xr - colW, y + 18 + L.lines.length * 40 + 2, colW, 1.5);
        break;
      case 'item': {
        ctx.fillStyle = th.accent;
        ctx.beginPath(); ctx.arc(xr - 8, y + 19, 5.5, 0, Math.PI * 2); ctx.fill();
        L.lines.forEach((l, k) => put(ctx, l, xr - 26, y + 19 + k * 38, font(700, 27), th.fg));
        const ny = y + L.lines.length * 38;
        L.notes.forEach((l, k) => put(ctx, l, xr - 26, ny + 13 + k * 30, font(400, 21), th.muted));
        break;
      }
      case 'kv':
        L.cells.forEach((c, i) => {
          const x = xr - i * (L.cw + 30);
          let cy = y;
          c.label.forEach(l => { put(ctx, l, x, cy + 15, font(700, 20), th.muted); cy += 30; });
          c.value.forEach(l => { put(ctx, l, x, cy + 19, font(700, 28), th.fg); cy += 38; });
          c.sub.forEach(l => { put(ctx, l, x, cy + 14, font(400, 20), th.muted); cy += 28; });
        });
        break;
      case 'para': {
        let cy = y;
        L.label.forEach(l => { put(ctx, l, xr, cy + 15, font(700, 20), th.muted); cy += 30; });
        if (b.box) {
          const bh = L.lines.length * L.lh + 2 * L.pad;
          ctx.save();
          roundRect(ctx, xr - colW, cy, colW, bh, 14);
          ctx.fillStyle = th.boxBg; ctx.fill();
          ctx.lineWidth = 2; ctx.strokeStyle = th.boxBorder; ctx.stroke();
          ctx.restore();
        }
        L.lines.forEach((l, k) => put(ctx, l, xr - L.pad, cy + L.pad + k * L.lh + L.lh / 2, L.f, b.box ? th.boxFg : th.fg));
        break;
      }
      case 'amount': {
        const cx = xr - colW / 2;
        ctx.save();
        roundRect(ctx, xr - colW, y, colW, L.boxH, 16);
        ctx.fillStyle = th.amountBg; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = th.amountBorder; ctx.stroke();
        ctx.restore();
        let cy = y + 26;
        L.pre.forEach(l => { put(ctx, l, cx, cy + 17, font(400, 22), th.muted, 'center'); cy += 34; });
        put(ctx, String(b.value == null ? '' : b.value), cx, cy + 40, font(900, 64), th.amountFg, 'center'); cy += 80;
        L.label.forEach(l => { put(ctx, l, cx, cy + 16, font(400, 22), th.muted, 'center'); cy += 32; });
        L.foot.forEach(l => { put(ctx, l, cx, cy + 15, font(400, 20), th.muted, 'center'); cy += 30; });
        break;
      }
      /* התמונה הראשונה מימין (מסמך מימין לשמאל). כל קנבס נכנס לתא
         בשלמותו (contain) וממורכז, עם פינות מעוגלות. קנבס חסר או בגודל
         0 לא מצויר בכלל — גם לא הכיתוב שלו — ולא מפיל את המסמך */
      case 'image':
        L.cells.forEach((c, i) => {
          const cv = c.canvas;
          const w = cv && cv.width, h = cv && cv.height;
          if (!(w > 0 && h > 0)) return;
          const x0 = xr - (i + 1) * L.cw - i * 24;
          const s = Math.min(L.cw / w, L.imgH / h);
          const dw = w * s, dh = h * s;
          const dx = x0 + (L.cw - dw) / 2, dy = y + (L.imgH - dh) / 2;
          ctx.save();
          try {
            roundRect(ctx, dx, dy, dw, dh, 14);
            ctx.clip();
            ctx.drawImage(cv, dx, dy, dw, dh);
          } catch (e) { /* קנבס פגום: בלי התמונה הזו */ }
          ctx.restore();
          c.caption.forEach((l, k) => put(ctx, l, x0 + L.cw / 2, y + L.imgH + 12 + k * 28 + 14, font(400, 20), th.muted, 'center'));
        });
        break;
    }
  }

  /* השוליים התחתונים: הסתייגות עטופה, קו, ושורה עם התאריך ומספר העמוד */
  function layoutFooter(mc, spec, W) {
    const ft = spec.footer || {};
    const note = ft.note ? wrapLines(ft.note, W - 2 * M, measurer(mc, font(400, 20))) : [];
    const h = (note.length ? note.length * 28 + 14 : 0) + 1 + 14 + 26 + 46;
    return { note, h, left: ft.left || '', pageNumbers: !!ft.pageNumbers };
  }

  /* more: המסמך נחתך אחרי maxPages. בעמוד האחרון ההודעה תופסת את
     מקום "הופק מ-…" (שמופיע בכל שאר העמודים), כך שאין חפיפה */
  function drawFooter(ctx, F, y, n, total, th, W, more) {
    let cy = y;
    F.note.forEach(l => { put(ctx, l, W - M, cy + 14, font(400, 20), th.muted); cy += 28; });
    if (F.note.length) cy += 14;
    ctx.fillStyle = rgba(th.muted, 0.35);
    ctx.fillRect(M, cy, W - 2 * M, 1);
    cy += 15 + 13;
    if (F.pageNumbers) {
      put(ctx, 'עמוד ' + n + ' מתוך ' + total, W - M, cy, font(400, 18), th.muted);
      if (more) put(ctx, TRUNC_NOTE, M, cy, font(700, 20), th.accent, 'left');
      else if (F.left) put(ctx, F.left, M, cy, font(400, 18), th.muted, 'left');
    } else if (more) {
      put(ctx, TRUNC_NOTE, W / 2, cy, font(700, 20), th.accent, 'center');
    } else if (F.left) {
      put(ctx, F.left, W / 2, cy, font(400, 18), th.muted, 'center');
    }
  }

  function dataUrlBytes(url) {
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  /* קנבס → Blob. toBlob שלא עונה (קורה בזיכרון נמוך ובדפדפנים ישנים)
     או מחזיר null לא תוקע את המסמך: אחרי ms (ברירת מחדל 10 שניות)
     עוברים ל-toDataURL. SecurityError (קנבס "מלוכלך") עולה הלאה, כדי
     ש-render יצייר שוב בלי הלוגו. */
  async function canvasBlob(cv, type, ms) {
    let b = null;
    try {
      b = await new Promise((res, rej) => {
        const t = setTimeout(() => res(null), ms == null ? 10000 : ms);
        try { cv.toBlob(x => { clearTimeout(t); res(x || null); }, type); }
        catch (e) { clearTimeout(t); rej(e); }
      });
    } catch (e) {
      if (e && e.name === 'SecurityError') throw e;
      b = null;
    }
    return b || new Blob([dataUrlBytes(cv.toDataURL(type))], { type });
  }

  async function draw(spec, logo) {
    const th = themeOf(spec);
    const W = spec.width || A4.w;
    const a4 = spec.page !== 'auto';
    const cols = spec.columns === 2 ? 2 : 1;
    const colW = cols === 2 ? (W - 2 * M - GUT) / 2 : W - 2 * M;
    const mcv = document.createElement('canvas');
    const mc = mcv.getContext('2d');
    const H = layoutHeader(mc, spec, th, W, logo);
    const F = layoutFooter(mc, spec, W);
    const contentTop = H.h + (th.headBg ? 6 : 2) + 30;
    const L = (spec.blocks || []).map(b => measureBlock(mc, b, colW)).filter(x => x.h > 0);
    const colH = a4 ? A4.h - contentTop - F.h - 24 : Math.max(1, L.reduce((s, x) => s + x.h, 0));
    let pages = flowColumns(L, { colH, cols });
    if (!pages.length) pages = [[[]]];
    const truncated = a4 && pages.length > A4.maxPages;
    if (truncated) pages = pages.slice(0, A4.maxPages);
    const colUsed = c => c.reduce((s, i) => s + L[i].h, 0);
    const out = [];
    for (let pi = 0; pi < pages.length; pi++) {
      const page = pages[pi];
      const used = Math.max(0, ...page.map(colUsed));
      const PH = a4 ? A4.h : contentTop + used + 24 + F.h;
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = PH;
      /* אחרי הייצוא הקנבס מתאפס: עמוד A4 הוא כ-9MB זיכרון, ועשרה כאלה
         באייפון סוגרים את הדף. אף אחד לא קורא את הקנבס אחר כך (התצוגה
         והשיתוף עובדים מה-PNG), ולכן הוא גם לא נשמר בתוצאה. */
      try {
        const ctx = cv.getContext('2d');
        ctx.fillStyle = th.bg; ctx.fillRect(0, 0, W, PH);
        drawHeader(ctx, H, th, W);
        page.forEach((col, ci) => {
          const xr = W - M - ci * (colW + GUT);
          let y = contentTop;
          col.forEach(i => { drawBlock(ctx, L[i], xr, y, colW, th); y += L[i].h; });
        });
        drawFooter(ctx, F, PH - F.h, pi + 1, pages.length, th, W, truncated && pi === pages.length - 1);
        /* קנבס "מלוכלך" (לוגו בלי CORS) זורק כאן SecurityError */
        const jpeg = dataUrlBytes(cv.toDataURL('image/jpeg', 0.92));
        const png = await canvasBlob(cv, 'image/png');
        out.push({ png, jpeg, w: W, h: PH });
      } finally { cv.width = cv.height = 0; }
    }
    mcv.width = mcv.height = 0;
    const pdf = new Blob([buildPdf(out)], { type: 'application/pdf' });
    return { pages: out, pdf, truncated };
  }

  /* מסמך → עמודים (PNG + JPEG) ו-PDF. לוגו שעבר את הבדיקה ובכל זאת
     לכלך את הקנבס → ציור חוזר אחד בלי לוגו, כדי שהמסמך ייצא תמיד. */
  async function render(spec) {
    await ensureFonts();
    const hd = spec.header || {};
    const logo = await resolveLogo(hd.logoUrl, hd.logoFallback !== false);
    try { return await draw(spec, logo); }
    catch (e) {
      if (logo && e && e.name === 'SecurityError') return draw(spec, null);
      throw e;
    }
  }

  /* ══ תצוגה לפני שיתוף ══
     בנוי כמו openSharePreview בדף המתאמן: המסמך נפתח בתוך האפליקציה,
     ומתחתיו רק הכפתורים שהמכשיר באמת יודע לבצע (pickActions).
     הקבצים נבנים מראש: navigator.share נקרא ראשון בלחיצה, בלי await
     לפניו, אחרת אייפון מאבד את מחוות הלחיצה ודוחה את השיתוף.
     הודעות מוצגות גם בתוך החלון: הטוסט של הדף יושב מתחתיו ולא נראה. */
  const LABELS = {
    'share-img': '📤 שתף כתמונה', 'share-pdf': '📄 שתף כ-PDF',
    'save-img': '⬇ שמור תמונה', 'save-pdf': '⬇ הורד PDF',
    'open-img': '🌐 פתח תמונה בדפדפן', 'open-pdf': '🌐 פתח PDF בדפדפן',
    'chat': '💬 שלח למתאמן בצ\'אט',
  };
  let _ov = null;

  function closePreview() {
    const w = _ov;
    if (!w) return;
    _ov = null;
    (w._urls || []).forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
    document.removeEventListener('keydown', w._onKey);
    w.remove();
  }

  function openPreview(o) {
    closePreview();
    const pages = o.pages || [];
    const base = String(o.baseName || 'document').replace(/[^A-Za-z0-9._-]/g, '-') || 'document';
    const multi = pages.length > 1;
    const imgFiles = pages.map((p, i) => new File([p.png], base + (multi ? '-' + (i + 1) : '') + '.png', { type: 'image/png' }));
    const pdfFile = new File([o.pdf], base + '.pdf', { type: 'application/pdf' });
    const can = files => { try { return !!(navigator.canShare && navigator.canShare({ files })); } catch (e) { return false; } };
    const C = window.Capacitor;
    const native = !!(C && C.isNativePlatform && C.isNativePlatform());
    const shareImg = can(imgFiles), sharePdf = can([pdfFile]);
    const acts = pickActions({ shareImg, sharePdf, native, pages: pages.length,
      hasUpload: typeof o.upload === 'function', hasChat: typeof o.onSendChat === 'function' });
    const urls = pages.map(p => URL.createObjectURL(p.png));
    const pdfUrl = URL.createObjectURL(o.pdf);
    const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const title = esc(o.title || 'מסמך');

    const wrap = document.createElement('div');
    wrap.id = 'doc-preview';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', o.title || 'מסמך');
    wrap._urls = urls.concat(pdfUrl);
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(0,0,0,0.92);display:flex;justify-content:center;' +
      'padding:calc(12px + var(--sat,0px)) 14px calc(12px + var(--sab,0px));box-sizing:border-box;direction:rtl;font-family:Heebo,sans-serif;';
    const btn = 'min-height:48px;border-radius:12px;font-family:Heebo,sans-serif;font-weight:900;font-size:0.92rem;cursor:pointer;' +
      'display:flex;align-items:center;justify-content:center;text-align:center;padding:8px 10px;box-sizing:border-box;text-decoration:none;';
    const primary = btn + 'border:none;color:#fff;background:linear-gradient(135deg,var(--orange,#FF6B00),var(--orange2,#FF8C00));';
    const second = btn + 'background:rgba(var(--orange-rgb,255,107,0),0.12);border:1px solid rgba(var(--orange-rgb,255,107,0),0.5);color:var(--orange,#FF6B00);';
    const hideHint = native && !shareImg;   // באפליקציית האנדרואיד לחיצה ארוכה לא שומרת
    /* שני כפתורים בשורה; הצ'אט, וכפתור שנשאר לבד, ברוחב מלא */
    const pairs = acts.filter(a => a !== 'chat');
    const full = a => a === 'chat' || (pairs.length % 2 === 1 && a === pairs[pairs.length - 1]);
    wrap.innerHTML =
      '<div data-box tabindex="-1" style="width:100%;max-width:440px;height:100%;display:flex;flex-direction:column;gap:10px;outline:none;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex:none;">' +
          '<b style="font-size:1rem;color:var(--orange,#FF6B00);">' + title + '</b>' +
          '<button type="button" data-x aria-label="סגור" style="flex-shrink:0;width:40px;height:40px;border-radius:10px;cursor:pointer;' +
            'background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);color:#bbb;font-size:1rem;">✕</button>' +
        '</div>' +
        '<div data-scroll style="flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column;">' +
          /* margin:auto ממרכז עמוד קצר בלי לחתוך את ראש הגלילה כשיש כמה עמודים */
          '<div style="margin:auto 0;display:flex;flex-direction:column;gap:10px;">' +
          urls.map((u, i) => '<img src="' + u + '" alt="' + title + (multi ? ' · עמוד ' + (i + 1) : '') + '" style="display:block;width:100%;height:auto;' +
            'border-radius:10px;border:1px solid rgba(255,255,255,0.14);-webkit-touch-callout:default;user-select:auto;"/>').join('') +
          '</div>' +
        '</div>' +
        (hideHint ? '' : '<div style="font-size:0.74rem;color:#9a9fa5;text-align:center;flex:none;">אפשר גם ללחוץ לחיצה ארוכה על התמונה ולשמור</div>') +
        '<div data-status aria-live="polite" style="display:none;font-size:0.82rem;font-weight:700;color:#fff;text-align:center;flex:none;' +
          'background:rgba(255,255,255,0.08);border-radius:10px;padding:8px 10px;"></div>' +
        '<div data-acts style="display:grid;grid-template-columns:1fr 1fr;gap:8px;flex:none;">' +
          acts.map(a => '<button type="button" data-a="' + a + '" style="' + (a.indexOf('share') === 0 ? primary : second) +
            (full(a) ? 'grid-column:1/-1;' : '') + '">' + LABELS[a] + '</button>').join('') +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    _ov = wrap;
    const mine = () => _ov === wrap;

    /* "מכין מסמך…" של הדף כבר לא רלוונטי — המסמך כאן */
    ['dash-toast', 'toast'].forEach(id => {
      const t = document.getElementById(id);
      if (t) { clearTimeout(t._timer); clearTimeout(t._hide); t.style.opacity = ''; t.classList.remove('show'); if (id === 'dash-toast') t.style.opacity = '0'; }
    });
    const statusEl = wrap.querySelector('[data-status]');
    let statusT = null;
    const say = msg => {
      statusEl.textContent = msg; statusEl.style.display = 'block';
      clearTimeout(statusT); statusT = setTimeout(() => { statusEl.style.display = 'none'; }, 5000);
      if (typeof o.toast === 'function') { try { o.toast(msg); } catch (e) {} }
    };

    wrap.onclick = e => { if (e.target === wrap) closePreview(); };
    wrap.querySelector('[data-x]').onclick = closePreview;
    wrap._onKey = e => { if (e.key === 'Escape') closePreview(); };
    document.addEventListener('keydown', wrap._onKey);

    const share = files => {
      try {
        navigator.share({ files }).catch(e => { if (!e || e.name !== 'AbortError') say('השיתוף לא נפתח · אפשר לשמור את הקובץ ולשתף ממנו'); });
      } catch (e) { say('השיתוף לא נפתח · אפשר לשמור את הקובץ ולשתף ממנו'); }
    };
    const download = (url, name) => {
      const a = document.createElement('a');
      a.href = url; a.download = name; a.rel = 'noopener';
      a.setAttribute('data-no-viewer', '');
      document.body.appendChild(a); a.click(); a.remove();
    };
    /* אפליקציית האנדרואיד: אין שיתוף ואין הורדה. לחיצה ראשונה מעלה
       את הקובץ, והכפתור מתחלף בקישור רגיל שנפתח בכרום (קישור חיצוני
       עם target=_blank יוצא מהאפליקציה). data-no-viewer חובה: אחרת
       img-viewer.js תופס את הקישור לתמונה ופותח אותו כאן בפנים. */
    const openStep = async (el, file, isPdf) => {
      if (el._busy) return;
      el._busy = true;
      const label = el.textContent;
      el.textContent = 'מעלה…'; el.disabled = true;
      let url = null;
      try { url = await o.upload(file); } catch (e) { url = null; }
      if (!mine()) return;
      if (!url) { el.textContent = label; el.disabled = false; el._busy = false; say('ההעלאה נכשלה, נסה שוב'); return; }
      const a = document.createElement('a');
      a.href = isPdf ? url + (url.includes('?') ? '&' : '?') + 'download=' + encodeURIComponent(file.name) : url;
      a.target = '_blank'; a.rel = 'noopener';
      a.setAttribute('data-no-viewer', '');
      /* שני הקישורים יכולים להופיע זה ליד זה — הסמל מבדיל ביניהם */
      a.textContent = (isPdf ? '📄 ' : '🖼 ') + 'הקובץ מוכן · לחץ לפתיחה';
      a.style.cssText = el.style.cssText + 'font-size:0.84rem;';
      el.replaceWith(a);
    };
    const sendChat = async el => {
      if (el._busy) return;
      el._busy = true; el.disabled = true;
      const label = el.textContent;
      el.textContent = 'שולח…';
      /* true = נשלח. מחרוזת = סירוב עם הסבר (למשל המתאמן התחלף), שמוצג כאן */
      let ok = false;
      try { ok = await o.onSendChat({ png: imgFiles[0], pngs: imgFiles, pdf: pdfFile, pages: pages.length }); } catch (e) { ok = false; }
      if (!mine()) return;
      if (ok === true) { el.textContent = 'נשלח בצ\'אט ✓'; say('נשלח בצ\'אט ✓'); }
      else { el.textContent = label; el.disabled = false; el._busy = false; say(typeof ok === 'string' && ok ? ok : 'ההעלאה נכשלה, נסה שוב'); }
    };
    wrap.querySelectorAll('[data-a]').forEach(el => {
      const a = el.getAttribute('data-a');
      el.onclick = () => {
        if (a === 'share-img') share(imgFiles);
        else if (a === 'share-pdf') share([pdfFile]);
        else if (a === 'save-img') imgFiles.forEach((f, i) => setTimeout(() => download(urls[i], f.name), i * 400));
        else if (a === 'save-pdf') download(pdfUrl, pdfFile.name);
        else if (a === 'open-pdf') openStep(el, pdfFile, true);
        else if (a === 'open-img') openStep(el, imgFiles[0], false);
        else if (a === 'chat') sendChat(el);
      };
    });
    try { wrap.querySelector('[data-box]').focus({ preventScroll: true }); } catch (e) {}
    return wrap;
  }

  window.DocImage = {
    wrapLines, dirOf, readableOn, rgba, flowColumns, buildPdf, pickActions,
    ensureFonts, loadLogo, resolveLogo, canvasBlob, render, openPreview, closePreview,
    measureBlock, drawBlock,   // חשופים לבדיקות בלבד
  };
})();
