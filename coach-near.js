/* ══ 📍 מאמן באזור שלי ══
   למתאמן עצמאי אין מאמן. הוא בוחר עיר, ורואה קודם מאמנים מהעיר, אחריהם מהאזור,
   ואחריהם מי שמלווה אונליין. הפנייה בווצאפ, עם הודעה מוכנה. העיר נשמרת רק במכשיר.

   בצד המאמן: settings() במסך המיתוג. מאמן מופיע רק אם הדליק בעצמו (coach_listing).
   המסכים משתמשים בחלון ובעיצוב של התוספים (supplements-ui.js). */
(function () {
  const REGIONS = Object.freeze([
    ['גוש דן', ['תל אביב', 'רמת גן', 'גבעתיים', 'בני ברק', 'חולון', 'בת ים', 'אור יהודה', 'קריית אונו', 'גבעת שמואל', 'פתח תקווה', 'ראש העין', 'יהוד', 'אזור']],
    ['השרון', ['הרצליה', 'רמת השרון', 'הוד השרון', 'כפר סבא', 'רעננה', 'נתניה', 'כפר יונה', 'טייבה', 'טירה', 'קלנסווה', 'קדימה צורן', 'אבן יהודה']],
    ['השפלה', ['ראשון לציון', 'נס ציונה', 'רחובות', 'יבנה', 'גדרה', 'לוד', 'רמלה', 'מודיעין', 'שוהם', 'באר יעקב', 'קריית עקרון', 'גן יבנה']],
    ['ירושלים והסביבה', ['ירושלים', 'בית שמש', 'מעלה אדומים', 'מבשרת ציון', 'גבעת זאב', 'אפרת', 'ביתר עילית']],
    ['חיפה והקריות', ['חיפה', 'קריית אתא', 'קריית ביאליק', 'קריית ים', 'קריית מוצקין', 'נשר', 'טירת כרמל', 'עתלית']],
    ['חדרה והסביבה', ['חדרה', 'פרדס חנה כרכור', 'אור עקיבא', 'קיסריה', 'זכרון יעקב', 'בנימינה', 'אום אל פחם', 'חריש']],
    ['הגליל והצפון', ['נהריה', 'עכו', 'כרמיאל', 'מעלות תרשיחא', 'צפת', 'טבריה', 'קריית שמונה', 'נצרת', 'נוף הגליל', 'עפולה', 'יקנעם', 'מגדל העמק', 'בית שאן', 'שפרעם', 'סחנין', 'טמרה', 'קצרין']],
    ['אשדוד, אשקלון והנגב המערבי', ['אשדוד', 'אשקלון', 'קריית גת', 'קריית מלאכי', 'שדרות', 'נתיבות', 'אופקים']],
    ['הדרום', ['באר שבע', 'דימונה', 'ערד', 'ירוחם', 'מצפה רמון', 'רהט', 'אילת', 'להבים', 'עומר', 'מיתר']],
    ['יהודה ושומרון', ['אריאל', 'קרני שומרון', 'אלפי מנשה', 'קריית ארבע', 'אורנית']],
  ]);
  const ALL = REGIONS.flatMap(r => r[1]);
  const regionOf = city => (REGIONS.find(r => r[1].includes(city)) || [''])[0];
  const MAX = 12;

  /* 972501234567, או ריק */
  function waNumber(p) {
    let d = String(p || '').replace(/\D/g, '');
    if (d.startsWith('0')) d = '972' + d.slice(1);
    return d.length >= 11 && d.length <= 15 ? d : '';
  }
  /* near: city / area / online. מי שלא מתאים לא מוצג */
  function rank(list, city) {
    const reg = regionOf(city), at = c => (c.cities || []).includes(city) ? 0 : reg && (c.cities || []).some(x => regionOf(x) === reg) ? 1 : c.online ? 2 : 9;
    return (list || []).filter(c => waNumber(c.phone)).map((c, i) => ({ ...c, near: ['city', 'area', 'online'][at(c)], o: at(c), i })).filter(c => c.near).sort((a, b) => a.o - b.o || a.i - b.i);
  }
  function text(c, o) {
    const first = String(c.name || '').trim().split(/\s+/)[0], hi = /^[א-ת]{2,}$/.test(first) ? 'היי ' + first + ', ' : 'היי, ';
    return hi + 'מצאתי אותך באפליקציית Fit Journey. אני מ' + o.city + ' ואשמח לשמוע על ליווי.' + (o.name ? '\n\n' + o.name : '');
  }

  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CSS = `.cn-s{ display:block; width:100%; height:50px; margin:4px 0 14px; padding:0 14px; border-radius:15px; border:1px solid rgba(255,255,255,.16); background:#17181b; color:#fff; font:700 16px/1.2 'Heebo',sans-serif; color-scheme:dark; }
.cn-c{ display:grid; grid-template-columns:58px minmax(0,1fr); gap:13px; align-items:center; } .cn-l{ width:58px; height:58px; border-radius:17px; background:rgba(255,255,255,.08) center/cover no-repeat; display:grid; place-items:center; font-size:22px; font-weight:900; color:var(--sp-l); } .cn-c b{ display:block; font-size:17px; font-weight:900; overflow-wrap:anywhere; } .cn-c span{ display:block; font-size:13.5px; line-height:1.45; color:#c6c8ce; overflow-wrap:anywhere; }
.cn-t{ display:inline-block; margin-bottom:3px; padding:3px 10px; border-radius:99px; background:rgba(var(--orange-rgb,255,107,0),.18); color:var(--sp-l); font-size:12px; font-weight:800; font-style:normal; } .cn-w{ width:100%; margin-top:12px; } .cn-ch{ display:flex; flex-wrap:wrap; gap:7px; margin:8px 0 12px; } .cn-ch button{ min-height:36px; padding:0 13px; border-radius:99px; border:1px solid rgba(255,255,255,.2); background:rgba(255,255,255,.07); color:#fff; font:700 13.5px/1 'Heebo',sans-serif; cursor:pointer; }
.cn-sw{ display:flex; align-items:center; gap:11px; padding:10px 0; font-size:14.5px; font-weight:700; color:#fff; cursor:pointer; } .cn-sw input{ width:21px; height:21px; accent-color:var(--orange,#ff6b00); flex:none; } .cn-sw small{ display:block; font-size:12.5px; font-weight:500; color:#a8abb3; }`;
  function css() { window.SuppUI.css(); if (document.getElementById('cn-css')) return; const s = document.createElement('style'); s.id = 'cn-css'; s.textContent = CSS; document.head.appendChild(s); }
  const options = (sel, first) => `<option value="">${first}</option>` + REGIONS.map(r => `<optgroup label="${h(r[0])}">${r[1].map(c => `<option${c === sel ? ' selected' : ''}>${h(c)}</option>`).join('')}</optgroup>`).join('');
  const KEY = 'fj_city', saved = () => { try { const c = localStorage.getItem(KEY); return ALL.includes(c) ? c : ''; } catch (e) { return ''; } };
  /* הלוגו נכנס ל-CSS: רק כתובת https תקינה, בלי תווים שיכולים לצאת מהמירכאות */
  function logo(u) { try { const x = new URL(u); return x.protocol === 'https:' ? x.href.replace(/['"()\\]/g, encodeURIComponent).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29') : ''; } catch (e) { return ''; } }

  /* ══ המסך של העצמאי ══  o: { load() → Promise<רשימה או null>, name } */
  function open(o) {
    css();
    const me = window.SuppUI.shell('מאמן באזור שלי', `<p class="sp-hint" style="margin-top:4px;font-size:14px;">רוצה ליווי אישי? בוחרים עיר, ופונים למאמן ישר בווצאפ.</p><select class="cn-s" aria-label="העיר שלי">${options(saved(), 'באיזו עיר?')}</select><div data-l></div>`);
    const box = me.ov.querySelector('[data-l]'), sel = me.ov.querySelector('select'); let list, bad = false, shown = [];
    const TAG = { city: 'בעיר שלך', area: 'באזור שלך', online: 'אונליין, מכל מקום' };
    function draw() {
      const city = sel.value; shown = []; if (!city) { box.innerHTML = ''; return; }
      if (bad) { box.innerHTML = '<p class="sp-hint">הרשימה לא נטענה. כדאי לבדוק את החיבור ולנסות שוב.</p><button type="button" class="sp-b" data-again>ניסיון נוסף</button>'; return; }
      if (!list) { box.innerHTML = '<p class="sp-hint">טוען...</p>'; return; }
      shown = rank(list, city); const close = shown.some(c => c.near !== 'online');
      box.innerHTML = (close ? '' : `<p class="sp-hint" style="font-size:14px;">עוד אין ברשימה מאמן מ${h(city)}.${shown.length ? ' אלה מאמנים שמלווים אונליין:' : ' מאמנים חדשים מצטרפים, שווה לחזור ולבדוק.'}</p>`)
        + shown.map((c, i) => { const l = logo(c.logo_url); return `<div class="sp-row"><div class="cn-c"><div class="cn-l"${l ? ` style="background-image:url('${h(l)}')"` : ''}>${l ? '' : h(String(c.name || '?').trim().charAt(0))}</div><div><i class="cn-t">${TAG[c.near]}</i><b>${h(c.name)}</b>${c.tagline ? `<span>${h(c.tagline)}</span>` : ''}${(c.cities || []).length ? `<span>${h(c.cities.join(', '))}</span>` : ''}</div></div><button type="button" class="sp-b p cn-w" data-i="${i}">הודעה בווצאפ</button></div>`; }).join('')
        + (shown.length ? '<p class="sp-hint">הליווי והמחיר מסוכמים ישירות מול המאמן.</p>' : '');
    }
    function load() { bad = false; list = null; draw(); o.load().then(x => { list = x; bad = !x; }, () => { bad = true; }).then(() => { if (me.ov.isConnected) draw(); }); }
    sel.onchange = () => { try { localStorage.setItem(KEY, sel.value); } catch (e) { } draw(); };
    box.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-again')) { load(); return; } const c = shown[+b.dataset.i]; if (c) window.open('https://wa.me/' + waNumber(c.phone) + '?text=' + encodeURIComponent(text(c, { city: sel.value, name: o.name })), '_blank'); };
    load(); me.ov.querySelector('.sp-x').focus({ preventScroll: true });
  }

  /* ══ אצל המאמן, במסך המיתוג ══  o: { row: { active, online, cities }, phone() → המספר שלו, save(row) → Promise<bool> } */
  function settings(el, o) {
    if (!el) return;
    css(); el.classList.add('sp');
    const r = { active: !!o.row.active, online: !!o.row.online, cities: (o.row.cities || []).filter(c => ALL.includes(c)) };
    el.innerHTML = `<label class="cn-sw"><input type="checkbox" data-k="active"${r.active ? ' checked' : ''}><span>להציג אותי למתאמנים עצמאיים<small>השם, הלוגו ומספר הטלפון שלך יופיעו להם באפליקציה, והם יפנו אליך בווצאפ.</small></span></label>
      <div data-more><label class="cn-sw"><input type="checkbox" data-k="online"${r.online ? ' checked' : ''}><span>ליווי אונליין<small>תופיע גם למי שגר רחוק, אחרי המאמנים מהאזור שלו.</small></span></label>
      <div class="cn-ch"></div><select class="cn-s" aria-label="הוספת עיר">${options('', 'הוספת עיר')}</select></div>
      <p class="sp-err" role="alert"></p><button type="button" class="sp-b p" data-save style="width:100%">שמירה</button>`;
    const q = s => el.querySelector(s), err = q('.sp-err');
    function draw() { q('[data-more]').style.display = r.active ? '' : 'none'; q('.cn-ch').innerHTML = r.cities.map(c => `<button type="button" data-c="${h(c)}" aria-label="הסרת ${h(c)}">${h(c)} ✕</button>`).join(''); q('.cn-ch').style.display = r.cities.length ? '' : 'none'; q('select').disabled = r.cities.length >= MAX; }
    el.onchange = e => { err.textContent = ''; const k = e.target.dataset.k; if (k) r[k] = e.target.checked; else if (e.target.matches('select')) { const c = e.target.value; if (c && !r.cities.includes(c) && r.cities.length < MAX) r.cities.push(c); e.target.value = ''; } draw(); };
    el.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.c) { r.cities = r.cities.filter(c => c !== b.dataset.c); draw(); return; }
      if (!b.hasAttribute('data-save')) return;
      if (r.active && !waNumber(o.phone())) { err.textContent = 'כדי להופיע צריך קודם לשמור למעלה מספר טלפון תקין.'; return; }
      if (r.active && !r.online && !r.cities.length) { err.textContent = 'צריך לבחור לפחות עיר אחת, או לסמן ליווי אונליין.'; return; }
      b.disabled = true; b.textContent = 'שומר...'; let ok = false; try { ok = await o.save({ active: r.active, online: r.online, cities: r.cities }); } catch (x) { ok = false; }
      b.disabled = false; b.textContent = ok ? 'נשמר ✓' : 'שמירה'; if (!ok) err.textContent = 'השמירה לא הצליחה. כדאי לנסות שוב.'; else setTimeout(() => { if (b.isConnected) b.textContent = 'שמירה'; }, 2500);
    };
    draw();
  }

  window.CoachNear = Object.freeze({ REGIONS, ALL, MAX, regionOf, waNumber, rank, text, logo, open, settings });
})();
