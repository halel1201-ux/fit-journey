/* ══════════════════════════════════════════════════════════════
   עורך התזונה — משותף לפאנל המאמן ולפאנל האדמין
   ══════════════════════════════════════════════════════════════
   הקובץ הזה נוצר אחרי ששני הפאנלים החזיקו עותקים נפרדים של אותו
   עורך, ואלה נפרדו: כל פיצ'ר שנוסף אצל המאמן — אופציות לארוחה,
   מיזוג ופיצול, סוג ארוחה, ממוצע האופציות בסכומים — פשוט לא היה
   קיים אצל האדמין, ותפריט עם אופציות הוצג שם חלקית ועם סכומים
   שגויים. מקור אחד מונע את זה מלכתחילה.

   הקובץ נשען על שמות שקיימים בשני הפאנלים: nutritionPlan,
   activeEmail, canEdit, toast, sb, esc, clients, allFoodItems,
   collapsedMeals, saveNutrition, requireEdit, findFood, ensureLibs.
   פאנל שחסר בו אחד מהם מספק אותו כשורה אחת לפני הטעינה.

   נטען כ-<script src> לפני הסקריפט הראשי של העמוד, כדי שההגדרות
   כאן יהיו זמינות בזמן שהעמוד מאתחל.
   ══════════════════════════════════════════════════════════════ */
  /* ── שורות שאינן ארוחה ──
     הסוכן נוהג להוסיף "סיכום יומי" או "סה״כ" כשורה במערך הארוחות.
     הפרומפט כבר אוסר את זה במפורש, אבל פרומפט הוא בקשה ולא ערובה —
     ואצל המתאמן זה הופיע כאריח לכל דבר: 0 קק"ל, "בחר וסמן", ואין
     מה לסמן בו.

     הסינון לפי שם ולא לפי תוכן, כי לפעמים השורה כן נושאת פריטים
     (סכומי היום כאילו היו מזון) ובדיקת "יש פריטים" לא תופסת אותה.
     מוחל גם בטעינה, כך שתפריטים שכבר נשמרו מתנקים בשמירה הבאה. */
  /* ── יעדי קלוריות לפי סוג יום ──
     המסד סיפר מה קורה בפועל: מתוך 18 תפריטים מתויגים, 15 מתייגים
     רק ארוחות של יום אימון ואפס משתמשים ב-target. כלומר אף מאמן
     לא בונה שלושה ימים נפרדים — הוא בונה בסיס ומוסיף ארוחות לימי
     אימון. לכן היעד כאן הוא הצהרה בלבד, והמספר שהמתאמן רואה
     ממשיך להיגזר מהארוחות עצמן ואינו יכול לסתור אותן. */
  let nutritionDayTargets = null;
  const DAY_KINDS = [['training', '🏋️ יום אימון'], ['rest', '😴 יום מנוחה'], ['target', '🎯 יום מסה']];

  /* אותו חישוב בדיוק כמו בצד המתאמן: המשותף ועוד של אותו יום. */
  function dayKcal(dt) {
    return Math.round((nutritionPlan || []).reduce((sum, m) => {
      const t = m.day_type || 'any';
      if (t !== 'any' && t !== dt) return sum;
      return sum + (m.items || []).reduce((a, i) => a + (+i.calories || 0), 0);
    }, 0));
  }

  /* ── מתג מטרה ליד סוכן התפריט ──
     חיטוב / מסה / ריקומפוזיציה. נבחר לפי המטרה בכרטיס הלקוח (אצל
     מתאמן עצמאי — בפרופיל שלו), ומה שמסומן בו הוא מה שהסוכן מקבל.
     בחירה ששונה מהכרטיס אינה משנה את הכרטיס: הכרטיס הוא המקור ושאר
     המערכת קוראת ממנו, ולכן כאן רק מוצגת אזהרה.
     פיק וויק ופאוורליפטינג אינם מטרה תזונתית — המתג נשאר ריק,
     והסוכן ממשיך לקבל את מה שבכרטיס, כמו קודם. */
  const NUTRI_GOALS = [['cut', '🔥 חיטוב'], ['mass', '💪 מסה'], ['recomp', '⚖️ ריקומפוזיציה']];
  const NUTRI_GOAL_HE = { cut: 'חיטוב', mass: 'מסה', recomp: 'ריקומפוזיציה', peak_week: 'פיק וויק', powerlifting: 'פאוורליפטינג' };
  let nutriGoal = null;        // null = עוד לא נקבע למתאמן הזה, נלקח מהכרטיס
  let _nutriGoalFor = null;    // המתאמן שהבחירה שייכת לו

  function nutriCardGoal() { return (document.getElementById('e-goal') || {}).value || ''; }
  function nutriGoalSource() { return (typeof selfMode !== 'undefined' && selfMode) ? 'הפרופיל שלך' : 'כרטיס הלקוח'; }

  function ensureGoalSwitchCss() {
    if (document.getElementById('goal-switch-css')) return;
    const s = document.createElement('style');
    s.id = 'goal-switch-css';
    s.textContent =
      '.goal-switch-wrap{margin-bottom:12px;}' +
      '.goal-switch-label{font-size:0.75rem;font-weight:700;color:var(--muted);margin-bottom:6px;}' +
      '.goal-switch{display:flex;gap:6px;}' +
      '.goal-opt{flex:1;padding:9px 6px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:rgba(255,255,255,0.03);' +
        'color:var(--muted);font-family:\'Heebo\',sans-serif;font-size:0.84rem;font-weight:800;cursor:pointer;transition:all 0.15s;white-space:nowrap;}' +
      '.goal-opt:hover{border-color:rgba(255,107,0,0.4);color:var(--white);}' +
      '.goal-opt.on{background:rgba(255,107,0,0.15);border-color:var(--orange);color:var(--orange);}' +
      '.goal-switch-hint{font-size:0.72rem;color:#8a8f95;margin-top:6px;min-height:16px;}' +
      '.goal-switch-hint.src{color:#4ade80;}' +
      '.goal-switch-hint.diff{color:#fbbf24;}';
    document.head.appendChild(s);
  }

  function renderGoalSwitch() {
    const wrap = document.getElementById('nutri-goal-wrap');
    if (!wrap) return;
    if (_nutriGoalFor !== activeEmail) { _nutriGoalFor = activeEmail; nutriGoal = null; }
    const card = nutriCardGoal();
    if (nutriGoal === null) nutriGoal = NUTRI_GOALS.some(g => g[0] === card) ? card : '';
    ensureGoalSwitchCss();
    const src = nutriGoalSource();
    const cardHe = NUTRI_GOAL_HE[card] || '';
    let hint, cls = '';
    if (nutriGoal && nutriGoal === card) { cls = 'src'; hint = '✓ לפי ' + src; }
    else if (nutriGoal && cardHe) {
      cls = 'diff';
      hint = '⚠️ ב' + (src === 'כרטיס הלקוח' ? 'כרטיס' : 'פרופיל') + ': ' + cardHe + ' · התפריט הזה ייבנה ל' + NUTRI_GOAL_HE[nutriGoal];
    }
    else if (nutriGoal) hint = 'אין מטרה ב' + src + ' — התפריט ייבנה ל' + NUTRI_GOAL_HE[nutriGoal];
    else hint = cardHe ? 'ב' + src + ': ' + cardHe + ' — בחר מטרה לתפריט' : 'בחר מטרה לתפריט';
    wrap.innerHTML = '<div class="goal-switch-label">🎯 מטרת התפריט</div>' +
      '<div class="goal-switch">' + NUTRI_GOALS.map(g =>
        '<button type="button" class="goal-opt' + (g[0] === nutriGoal ? ' on' : '') + '" data-goal="' + g[0] + '" ' +
        'onclick="setNutriGoal(\'' + g[0] + '\')">' + g[1] + '</button>').join('') + '</div>' +
      '<div class="goal-switch-hint ' + cls + '" id="nutri-goal-hint">' + hint + '</div>';
  }
  function setNutriGoal(g) { nutriGoal = g; renderGoalSwitch(); }
  /* הכרטיס השתנה — המתג חוזר לעקוב אחריו */
  function nutriGoalFromCard() { nutriGoal = null; renderGoalSwitch(); }
  /* מה שהסוכן מקבל. ריק = אין בחירה במתג, והקורא נופל לכרטיס. */
  function nutriGoalForBuild() { return nutriGoal || ''; }

  function setDayTarget(dt, val) {
    const n = parseInt(val, 10);
    nutritionDayTargets = nutritionDayTargets || {};
    if (n > 0) nutritionDayTargets[dt] = n; else delete nutritionDayTargets[dt];
    if (!Object.keys(nutritionDayTargets).length) nutritionDayTargets = null;
    nutriTouched();
    renderNutritionEditor();
  }

  /* מוצג רק כשיש ארוחות מתויגות. תפריט קבוע לא רואה כלום — לא
     שורה ריקה ולא שדות מיותרים. */
  function dayTargetsBar() {
    const used = DAY_KINDS.filter(k => (nutritionPlan || []).some(m => m.day_type === k[0]));
    if (!used.length) return '';
    const tg = nutritionDayTargets || {};
    const cells = used.map(function (kv) {
      const k = kv[0], sum = dayKcal(k), t = +tg[k] || 0;
      const gap = t ? Math.abs(t - sum) : 0;
      return '<div style="flex:1;min-width:150px;">' +
        '<label style="display:block;font-size:0.72rem;color:#aaa;margin-bottom:3px;">' + kv[1] + '</label>' +
        '<input type="number" min="0" step="50" value="' + (t || '') + '" placeholder="' + sum + '" ' +
        'onchange="setDayTarget(\'' + k + '\', this.value)" ' +
        'style="width:100%;padding:6px 9px;background:rgba(255,255,255,0.06);' +
        'border:1px solid rgba(255,255,255,0.14);border-radius:7px;color:#fff;' +
        'font-family:\'Heebo\',sans-serif;font-size:0.85rem;"/>' +
        '<div style="font-size:0.68rem;margin-top:3px;color:' + (gap > 100 ? '#f0b429' : '#6e7479') + ';">' +
        'בתפריט: ' + sum.toLocaleString() + ' קק"ל' +
        (gap > 100 ? ' · פער ' + gap.toLocaleString() : '') + '</div></div>';
    }).join('');
    return '<div style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.1);' +
      'border-radius:10px;padding:10px 12px;margin-bottom:10px;">' +
      '<div style="font-size:0.76rem;color:var(--muted);margin-bottom:8px;">' +
      '🎯 יעד קלוריות לכל סוג יום — לא חובה. ריק = המתאמן רואה את סכום הארוחות.</div>' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;">' + cells + '</div></div>';
  }

  const NON_MEAL_RE = /^\s*(?:סיכום|סה["'״׳]?כ|סך[\s-]?הכל|total|summary|סיכום יומי)/i;
  function stripNonMeals(plan) {
    if (!Array.isArray(plan)) return { plan: [], dropped: 0 };
    const kept = plan.filter(m => m && !NON_MEAL_RE.test(String(m.meal || '')));
    return { plan: kept, dropped: plan.length - kept.length };
  }

  /* סיווג המאקרו הדומיננטי של פריט. itemRole נשען עליו, ולכן הוא
     חייב לשבת כאן ולא בפאנל אחד בלבד. */
  function dominantMacro(item) {
    const p = +item.protein||0, c = +item.carbs||0, f = +item.fat||0;
    const kcal = p*4 + c*4 + f*9;
    if (kcal && (p*4)/kcal >= 0.30) return 'protein';
    return c >= f ? 'carbs' : 'fat';
  }

  function renderNutritionEditor() {
    renderGoalSwitch();   // לפני היציאה המוקדמת — גם לתפריט ריק יש סוכן
    if (typeof restoreNutriAiMode === 'function') restoreNutriAiMode();   // בורר רגילות/גמישות של המאמן
    syncVariableMenu();   // תפריט עם אופציות מדליק את הסוויץ' מעצמו
    const el = document.getElementById('nutrition-editor');
    if (!el) return;
    if (mcOk()) ensureSrcCss();
    if (!nutritionPlan.length) { el.innerHTML='<div style="color:#444;font-size:0.85rem;padding:8px 0;">אין ארוחות עדיין — לחץ + הוסף ארוחה</div>'; return; }

    const totCal  = planSum('calories');
    const totProt = planSum('protein');
    const totCarb = planSum('carbs');
    const totFat  = planSum('fat');
    const tgCal   = parseInt(document.getElementById('e-cal')?.value)  || 0;
    const tgProt  = parseInt(document.getElementById('e-prot')?.value) || 0;
    const tgCarb  = parseInt(document.getElementById('e-carb')?.value) || 0;
    const tgFat   = parseInt(document.getElementById('e-fat')?.value)  || 0;
    const pct = (v,t) => t ? Math.min(100, Math.round(v/t*100)) : (v>0?100:0);
    const KEYOF = { 'קלוריות':'calories', 'חלבון':'protein', 'פחמימה':'carbs', 'שומן':'fat' };
    const bar = (label, val, tg, color) => `
      <div style="margin-bottom:9px;" data-macro="${KEYOF[label]}">
        <div style="display:flex;justify-content:space-between;font-size:0.75rem;margin-bottom:4px;">
          <span style="font-weight:700;color:${color};">${label}</span>
          <span class="macro-val" style="color:#ccc;">${val}${label==='קלוריות'?'':' ג׳'}${tg ? ` <span style="color:#555;">/ ${tg}</span>` : ''}</span>
        </div>
        <div style="height:6px;background:rgba(255,255,255,0.07);border-radius:3px;overflow:hidden;">
          <div class="macro-fill" style="height:100%;width:${pct(val,tg)}%;background:${color};border-radius:3px;transition:width 0.3s;"></div>
        </div>
      </div>`;

    const macroBar = `
      <div id="nutri-macro-bar" style="background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.07);border-radius:12px;padding:14px 16px;margin-bottom:16px;position:relative;">
        <div id="nutri-save-chip" style="position:absolute;top:10px;left:14px;font-size:0.7rem;font-weight:800;color:#4ade80;opacity:0;transition:opacity .3s;">✓ נשמר</div>
        ${bar('קלוריות', totCal, tgCal, 'var(--orange)')}
        ${bar('חלבון',   totProt, tgProt, '#4ade80')}
        ${bar('פחמימה',  totCarb, tgCarb, '#60a5fa')}
        ${bar('שומן',    totFat,  tgFat,  '#facc15')}
        ${mcOk() && typeof MC.isFlex === 'function' ? daySplitLine() : ''}
      </div>`;

    const vmSwitch = `<div style="display:flex;align-items:center;gap:9px;margin-bottom:10px;padding:8px 12px;border-radius:10px;background:rgba(96,180,255,0.06);border:1px solid rgba(96,180,255,0.2);">
      <label style="display:flex;align-items:center;gap:7px;cursor:pointer;font-size:0.8rem;font-weight:700;color:#7ec8ff;">
        <input type="checkbox" ${variableMenu?'checked':''} onchange="toggleVariableMenu()"/> 🔀 תפריט משתנה</label>
      <span style="font-size:0.72rem;color:#777;">כמה אופציות לארוחה — המתאמן בוחר אחת ביום</span>
      ${mcOk() && legacyItems().length ? `<button class="btn-sm btn-outline" style="font-size:0.72rem;border-color:rgba(255,107,0,0.5);color:var(--orange);" title="כל החלופות הישנות בתפריט הופכות למקורות לבחירה עם כמויות שקולות" onclick="convertAllLegacy()">⚡ הפוך את כל החלופות</button>` : ''}
      ${mcOk() && nutritionPlan.length ? `<button class="btn-sm btn-outline" style="font-size:0.72rem;border-color:rgba(var(--orange-rgb,255,107,0),0.5);color:var(--orange);" title="בכל ארוחה: מקורות לבחירה בחלבון, בפחמימה ובשומן, בכמויות שקולות" onclick="fillAllChoices()">🔀 השלם מקורות לבחירה</button>` : ''}
      ${mcOk() && typeof MC.isFlex === 'function' && nutritionPlan.some(m => !m.mode) ? `<button class="btn-sm btn-outline" style="font-size:0.72rem;border-color:rgba(var(--orange-rgb,255,107,0),0.5);color:var(--orange);" title="כל ארוחה רגילה עם שני מקורות לפחות: טווח לכל מאקרו, והמתאמן משלב מקורות" onclick="convertMenuToFlex()">🎯 הפוך את התפריט לגמיש</button>` : ''}
      ${_mergeUndo ? `<button class="btn-sm btn-outline" style="margin-inline-start:auto;font-size:0.72rem;border-color:rgba(248,113,113,0.5);color:#f87171;" onclick="undoMerge()">↩ בטל איחוד</button>` : ''}
      ${(() => { const ks = mergeableKinds(); if (!ks.length) return '';
        const lbl = k => (MEAL_KINDS.find(x => x[0] === k) || [, k])[1];
        return `<span style="margin-inline-start:auto;display:flex;align-items:center;gap:6px;"><select id="merge-kind-sel" style="padding:4px 8px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,215,0,0.4);border-radius:6px;color:#fff;font-family:'Heebo',sans-serif;font-size:0.72rem;cursor:pointer;">${ks.map(k => `<option value="${k}">${lbl(k)}</option>`).join('')}</select><button class="btn-sm btn-outline" style="font-size:0.72rem;border-color:rgba(255,215,0,0.5);color:var(--gold);" title="מאחד את האופציות של סוג הארוחה שנבחר בלבד" onclick="autoMergeOptions(document.getElementById('merge-kind-sel').value)">🔀 אחד אופציות</button></span>`; })()}
      <button class="btn-sm btn-outline" style="${canAutoMerge() ? '' : 'margin-inline-start:auto;'}font-size:0.72rem;border-color:rgba(255,215,0,0.4);color:var(--gold);" onclick="openFoodAdd('')">➕ מוצר למאגר שלי</button>
    </div>`;
    el.innerHTML = macroBar + dayTargetsBar() + vmSwitch + nutritionPlan.map((meal,mi)=>`
      <div class="meal-block${collapsedMeals.has(mi)?' meal-collapsed':''}">
        <div class="meal-block-head">
          <button class="block-toggle" onclick="toggleMealCollapse(${mi})" title="הצג/הסתר ארוחה">▼</button>
          <input value="${esc(meal.meal)}" oninput="nutritionPlan[${mi}].meal=this.value;nutriTouched()" placeholder="שם ארוחה"/>
          <select onchange="nutritionPlan[${mi}].meal_type=this.value;nutriTouched();renderNutritionEditor()" title="סוג הארוחה — לפיו מתבצע איחוד האופציות, כדי שבוקר לא יתמזג עם צהריים" style="padding:4px 6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,215,0,0.28);border-radius:6px;color:#fff;font-family:'Heebo',sans-serif;font-size:0.72rem;cursor:pointer;flex-shrink:0;">
            <option value="" ${!mealKind(meal) ? 'selected' : ''}>סוג ארוחה…</option>
            ${MEAL_KINDS.map(([v,l]) => `<option value="${v}" ${mealKind(meal)===v?'selected':''}>${l}</option>`).join('')}
          </select>
          <select onchange="nutritionPlan[${mi}].day_type=this.value;nutriTouched()" title="סוג יום — נקבע איזה יום הארוחה מוצגת למתאמן" style="padding:4px 6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:6px;color:#fff;font-family:'Heebo',sans-serif;font-size:0.72rem;cursor:pointer;flex-shrink:0;">
            ${[['any','כל יום']].concat(DAY_KINDS).map(([v,l])=>`<option value="${v}" ${(meal.day_type||'any')===v?'selected':''}>${l}</option>`).join('')}
          </select>
          <div style="display:flex;gap:5px;">
            ${mi < nutritionPlan.length - 1 && !isFlexMeal(meal) && !isFlexMeal(nutritionPlan[mi + 1]) ? `<button class="btn-sm btn-outline" style="padding:4px 9px;font-size:0.75rem;border-color:rgba(255,215,0,0.45);color:var(--gold);" title="מזג את הארוחה הבאה לכאן כאופציה — המתאמן יבחר אחת" onclick="mergeMealDown(${mi})">🔗 מזג כאופציה</button>` : ''}
            ${(meal.variants||[]).length ? `<button class="btn-sm btn-outline" style="padding:4px 9px;font-size:0.75rem;border-color:rgba(248,113,113,0.45);color:#f87171;" title="מפצל את האופציות בחזרה לארוחות נפרדות" onclick="splitMealOptions(${mi})">⤴ פצל אופציות</button>` : ''}
            <button class="btn-sm btn-outline" style="padding:4px 9px;font-size:0.75rem;" onclick="copyMeal(${mi})">📋 העתק ארוחה</button>
            <button class="btn-sm btn-red" onclick="removeMeal(${mi})">הסר ארוחה</button>
          </div>
        </div>
        <div class="meal-body">
          ${mealModeHtml(mi, meal)}
          ${isFlexMeal(meal) ? flexStripHtml(mi, meal) : ''}
          <div class="nutri-header"><span>מזון</span><span>כמות</span><span>קל׳</span><span>חלבון</span><span>פחמימה</span><span>שומן</span><span></span></div>
          <div>${(meal.items||[]).map((item,ii)=>itemRow(mi,ii,item)).join('')}</div>
          <button class="add-link" onclick="addItem(${mi})">+ הוסף מזון</button>
          ${isFlexMeal(meal) ? '' : (variableMenu || meal.mode === 'fixed') ? variantBlock(mi, meal) : ''}
          ${meal.mode === 'fixed' ? '' : mealChipsBlock(mi, meal)}
        </div>
      </div>`).join('');
    if (mcOk() && typeof MC.isFlex === 'function' && nutritionPlan.some(isFlexMeal)) scheduleFlexAudit();
  }
  /* הצ'יפים שמתחת לארוחה. עם בחירת מקור כל צ'יפ מוסיף מקור לפריט
     המוביל של המאקרו; בלי הקובץ (מטמון ישן) — החלופות כמו קודם. */
  function mealChipsBlock(mi, meal) {
    if (!(meal.items || []).length) return '';
    if (!mcOk()) return `
          <div class="meal-alts">
            <div style="font-size:0.78rem;font-weight:700;color:#60b4ff;margin-bottom:8px;">חלופות לארוחה זו:</div>
            ${renderChipsRow(mi,'protein','חלבון')}
            ${renderChipsRow(mi,'carbs','פחמימה')}
            ${renderChipsRow(mi,'fat','שומן')}
          </div>`;
    const rows = srcChipsRow(mi, 'protein', 'חלבון') + srcChipsRow(mi, 'carbs', 'פחמימה') + srcChipsRow(mi, 'fat', 'שומן');
    if (!rows) return '';
    return `
          <div class="meal-alts">
            <div style="font-size:0.78rem;font-weight:700;color:#60b4ff;margin-bottom:8px;">הוסף מקור בלחיצה:</div>
            ${rows}
          </div>`;
  }
  function itemRow(mi, ii, item) {
    const exp=item._exp||false, unitName=item._unit||'גרם', qty=item._qty!=null?item._qty:(unitName==='גרם'?100:1);
    const units=getUnitsForFood(item.food), selUnit=units.find(u=>u.name===unitName)||units[0];
    const totalG=selUnit?Math.round(qty*selUnit.grams*10)/10:qty;
    const altOpen=item._altOpen||false, alts=item.alternatives||[];
    /* פריט עם מקורות לבחירה מקבל את פאנל המקורות. פריט עם חלופות
       ישנות (שמות בלבד) ממשיך לראות אותן כמו קודם, עם כפתור המרה. */
    const hasSrc = mcOk() && MC.hasChoices(item), nSrc = hasSrc ? MC.sources(item).length : 0;
    /* ארוחה גמישה: הכמות והערכים של שורה מובילה מחושבים מהטווחים, ולכן
       אינם להקלדה. ארוחה קבועה: אין בה בחירת מקורות. */
    const mealM = nutritionPlan[mi] || {};
    const ro = isFlexMeal(mealM) && flexLeadIdx(mealM).includes(ii);
    const roA = ro ? ' readonly tabindex="-1" class="fx-ro" title="מחושב מהטווחים של הארוחה"' : '';
    const noSrcBtn = mealM.mode === 'fixed' && !hasSrc && !alts.length;
    const legacyPanel = !mcOk() || (alts.length > 0 && !hasSrc);
    const unitPicker=exp?`
      <div style="background:rgba(255,107,0,0.06);border:1px solid rgba(255,107,0,0.2);border-radius:8px;padding:8px 12px;margin-top:4px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span style="font-size:0.8rem;color:var(--muted);">מידה:</span>
          <select onchange="setItemUnit(${mi},${ii},this.value)" style="padding:5px 8px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.14);border-radius:6px;color:#fff;font-family:'Heebo',sans-serif;font-size:0.82rem;outline:none;cursor:pointer;max-width:200px;">
            ${units.map(u=>`<option value="${esc(u.name)}" ${u.name===unitName?'selected':''}>${esc(u.name)}${u.grams!==1?' ('+u.grams+'g)':''}</option>`).join('')}
          </select>
          <span style="font-size:0.8rem;color:var(--muted);">×</span>
          <input type="number" min="0.1" step="0.1" value="${qty}" style="width:72px;padding:5px 8px;background:rgba(255,255,255,0.07);border:1px solid rgba(255,255,255,0.14);border-radius:6px;color:#fff;font-family:'Heebo',sans-serif;font-size:0.82rem;text-align:center;outline:none;" oninput="setItemQty(${mi},${ii},+this.value)"/>
          <span style="font-size:0.82rem;color:var(--orange);font-weight:700;">= ${totalG}g</span>
        </div>
      </div>`:'' ;
    const altPanel=!altOpen?'':!legacyPanel?srcPanelHtml(mi, ii):`
      <div style="background:rgba(96,180,255,0.04);border:1px solid rgba(96,180,255,0.2);border-radius:8px;padding:10px 12px;margin-top:5px;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:0.75rem;color:#60b4ff;font-weight:700;margin-bottom:8px;">🔄 חלופות לפריט זה:
          ${mcOk() ? `<button onclick="convertLegacyAlts(${mi},${ii})" title="כל חלופה הופכת למקור עם כמות שקולה, והמתאמן בוחר ביניהם" style="margin-inline-start:auto;padding:3px 10px;background:rgba(255,107,0,0.12);border:1px solid rgba(255,107,0,0.45);border-radius:6px;color:var(--orange);cursor:pointer;font-size:0.72rem;font-weight:800;font-family:'Heebo',sans-serif;">⚡ הפוך לבחירת מקור</button>` : ''}</div>
        ${alts.length?alts.map((a,ai)=>{
          const _af=findFood(a.name)||(a.food_id?allFoodItems.find(f=>f.id===a.food_id):null);
          const _eqG=(_af&&_af.calories&&item.calories)?Math.round(item.calories/_af.calories*100):null;
          const _qtyStr=_eqG?formatChipQty(a.name,item.calories)||(_eqG+'g'):null;
          /* register swap params in key-map so onclick is always safe */
          const _sk='sb'+(++_swapBtnSeq);
          _swapBtnMap[_sk]={mi,ii,afId:_af?_af.id:0,afName:a.name,eqG:_eqG||0};
          return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:5px;padding:6px 10px;background:rgba(255,255,255,0.03);border-radius:8px;border:1px solid rgba(255,255,255,0.05);">
            <span style="font-size:0.82rem;flex:1;color:#ccc;">${esc(a.name)}</span>
            ${_qtyStr?`<span style="font-size:0.75rem;color:var(--orange);font-weight:700;">${_qtyStr}</span>`:'<span style="font-size:0.72rem;color:#555;">?</span>'}
            ${_eqG?`<button onclick="showSwapPreviewKey('${_sk}')" style="padding:3px 10px;background:rgba(255,107,0,0.15);border:1px solid rgba(255,107,0,0.4);border-radius:6px;color:var(--orange);cursor:pointer;font-size:0.75rem;font-weight:700;font-family:'Heebo',sans-serif;white-space:nowrap;">החלף ↙</button>`:''}
            <button onclick="removeAlt(${mi},${ii},${ai})" style="padding:2px 7px;background:rgba(255,70,70,0.1);border:1px solid rgba(255,70,70,0.3);border-radius:4px;color:#ff7070;cursor:pointer;font-size:0.7rem;">✕</button>
          </div>`;
        }).join(''):'<div style="color:#555;font-size:0.78rem;margin-bottom:8px;">אין חלופות עדיין — חפש מאכל מהמאגר</div>'}
        <div style="position:relative;margin-top:6px;">
          <input type="text" id="alt-inp-${mi}-${ii}" placeholder="הוסף חלופה — חפש מאכל..." autocomplete="off"
            style="width:100%;padding:7px 10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;font-family:'Heebo',sans-serif;font-size:0.8rem;outline:none;"
            oninput="(typeof showAltSuggCoach==='function'?showAltSuggCoach:showAltSuggAdmin)(this,${mi},${ii})"
            onfocus="(typeof showAltSuggCoach==='function'?showAltSuggCoach:showAltSuggAdmin)(this,${mi},${ii})"
            onblur="setTimeout(typeof hideAltSuggCoach==='function'?hideAltSuggCoach:hideAltSuggAdmin,160)"/>
          <div id="alt-sugg-${mi}-${ii}" style="display:none;position:absolute;top:calc(100% + 2px);right:0;left:0;background:#1e1e1e;border:1px solid rgba(96,180,255,0.3);border-radius:8px;z-index:700;overflow:hidden;box-shadow:0 6px 20px rgba(0,0,0,0.7);max-height:340px;overflow-y:auto;"></div>
        </div>
      </div>`;
    return `<div style="margin-bottom:6px;">
      <div class="item-row" id="item-${mi}-${ii}">
        <div style="display:flex;align-items:center;gap:3px;min-width:0;">
          <input value="${esc(item.food)}" oninput="nutritionPlan[${mi}].items[${ii}].food=this.value;(typeof showFoodSuggCoach==='function'?showFoodSuggCoach:showFoodSuggAdmin)(this,${mi},${ii});nutriTouched()" onblur="setTimeout(typeof hideFoodSuggCoach==='function'?hideFoodSuggCoach:hideFoodSuggAdmin,160)" autocomplete="off" placeholder="מזון" style="flex:1;min-width:0;padding:6px 8px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.08);border-radius:6px;color:#fff;font-family:'Heebo',sans-serif;font-size:0.8rem;outline:none;"/>
          <button onclick="toggleItemExpand(${mi},${ii})" style="padding:3px 7px;background:${exp?'rgba(255,107,0,0.2)':'rgba(255,255,255,0.04)'};border:1px solid ${exp?'rgba(255,107,0,0.45)':'rgba(255,255,255,0.1)'};border-radius:5px;color:${exp?'var(--orange)':'#666'};cursor:pointer;font-size:0.65rem;flex-shrink:0;">${exp?'▲':'▼'}</button>
        </div>
        <div class="mi-cell"><label>כמות</label><input value="${esc(item.quantity)}" oninput="onQuantityInput(${mi},${ii},this.value)" placeholder="כמות"${roA}/></div>
        <div class="mi-cell"><label>קלוריות</label><input value="${item.calories||''}" oninput="nutritionPlan[${mi}].items[${ii}].calories=+this.value;nutriTouched()" placeholder="קל׳" type="number"${roA}/></div>
        <div class="mi-cell"><label>חלבון</label><input value="${item.protein||''}"  oninput="nutritionPlan[${mi}].items[${ii}].protein=+this.value;nutriTouched()"  placeholder="P"   type="number"${roA}/></div>
        <div class="mi-cell"><label>פחמימה</label><input value="${item.carbs||''}"    oninput="nutritionPlan[${mi}].items[${ii}].carbs=+this.value;nutriTouched()"    placeholder="C"   type="number"${roA}/></div>
        <div class="mi-cell"><label>שומן</label><input value="${item.fat||''}"      oninput="nutritionPlan[${mi}].items[${ii}].fat=+this.value;nutriTouched()"      placeholder="F"   type="number"${roA}/></div>
        ${noSrcBtn ? '' : hasSrc
          ? `<button onclick="toggleItemAlt(${mi},${ii})" style="padding:3px 7px;background:rgba(255,107,0,0.14);border:1px solid rgba(255,107,0,0.5);border-radius:5px;color:var(--orange);cursor:pointer;font-size:0.65rem;font-weight:800;flex-shrink:0;" title="${nSrc} מקורות לבחירת המתאמן">🔀 ${nSrc}</button>`
          : `<button onclick="toggleItemAlt(${mi},${ii})" style="padding:3px 7px;background:${altOpen||alts.length?'rgba(96,180,255,0.12)':'rgba(255,255,255,0.04)'};border:1px solid ${altOpen||alts.length?'rgba(96,180,255,0.4)':'rgba(255,255,255,0.1)'};border-radius:5px;color:${altOpen||alts.length?'#60b4ff':'#555'};cursor:pointer;font-size:0.65rem;flex-shrink:0;" title="${alts.length || !mcOk() ? 'הוסף חלופות' : 'מקורות לבחירת המתאמן'}">🔄${alts.length?' '+alts.length:''}</button>`}
        <button class="btn-sm btn-red" onclick="removeItem(${mi},${ii})">✕</button>
      </div>
      ${unitPicker}${altPanel}
    </div>`;
  }
  function toggleMealCollapse(mi) { collapsedMeals.has(mi)?collapsedMeals.delete(mi):collapsedMeals.add(mi); renderNutritionEditor(); }
  /* ═══ 🔀 תפריט משתנה — אופציות לארוחה ═══
     ארוחה יכולה לשאת כמה גרסאות, והמתאמן בוחר אחת ביום.

     המבנה נשמר תואם לאחור בכוונה: הבסיס נשאר ב-items כפי שהיה,
     והגרסאות הנוספות יושבות ב-variants. תפריט קיים בלי variants
     נטען ומוצג בדיוק כמו קודם, אצל המאמן ואצל המתאמן.

     ההמרה מתאימה לפי תפקיד הפריט ולא לפי קלוריות: מקור חלבון
     מוחלף כך שייתן את אותו חלבון. אי אפשר להתאים את שלושת המאקרו
     בהחלפת מזון אחד, ולכן מה שנשמר הוא מה שהפריט נועד לספק —
     והפער בקלוריות מוצג במפורש במקום להיעלם. */

  /* תפקיד הפריט. נשמר על הפריט כשהמאמן קובע ידנית; אחרת נגזר
     מהמאקרו, באותה לוגיקה של החלופות. */
  const itemRole = it => it.role || dominantMacro(it);
  const ROLE_LABEL = { protein: 'חלבון', carbs: 'פחמימה', fat: 'שומן' };

  const macroSum = items => (items || []).reduce((a, i) => ({
    calories: a.calories + (+i.calories || 0), protein: a.protein + (+i.protein || 0),
    carbs: a.carbs + (+i.carbs || 0), fat: a.fat + (+i.fat || 0),
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });

  /* כמה גרם מהמזון החדש נדרשים כדי לספק אותה כמות מהמאקרו המוביל.
     מחזיר null כשאין במזון את המאקרו הזה — למשל "אורז" כמקור חלבון,
     שהיה מייצר כמות אבסורדית. */
  /* סף צפיפות מינימלי למאקרו, כדי שמזון ייחשב מקור אמיתי שלו.
     תקרת גרמים לבדה לא הספיקה: אורז מכיל 2.7 גרם חלבון ל-100, ולכן
     2,296 גרם ממנו "נותנים" 62 גרם חלבון — מתחת לכל תקרה סבירה
     ועדיין תוצאה אבסורדית. אותם ספים משמשים את רשימת ההשלמה, כך
     שכל בחירה משם מצליחה. */
  const ROLE_MIN = { protein: 8, carbs: 15, fat: 8 };

  /* ── גרמים והתאמת מקור — עותק של macro-choice.js, כי העורך נטען גם בלעדיו ──
     gramsOfQuantity: "150 גרם", "1 כוס (150 גרם)", "2 כפות (30g)" → הגרמים;
     null כשאין גרמים בטקסט. מחיקת כל מה שאינו ספרה הפכה את "1 כוס
     (150 גרם)" ל-1150 גרם, ו-parseFloat הפך אותו ל-1. */
  function gramsOfQuantity(q) {
    const s = String(q || '');
    const m = s.match(/\(\s*(\d+(?:\.\d+)?)\s*(?:גרם|גר['׳]?|ג['׳]|gr|g)\s*\)/i) ||
              s.match(/^\s*(\d+(?:\.\d+)?)\s*(?:גרם|גר['׳]?|ג['׳]|gr|g)(?![\u0590-\u05FFA-Za-z])/i);
    return m ? +m[1] : null;
  }
  /* הגרמים של פריט בתפריט: מהטקסט, ואם אין בו גרמים ("2 כפות") — מהקלוריות
     שלו מול המאגר, שתמיד תואמות את מה שמוצג */
  function itemGrams(it, fd) {
    const g = gramsOfQuantity(it.quantity);
    if (g != null) return g;
    return (fd && +fd.calories > 0 && +it.calories > 0) ? Math.round(+it.calories / +fd.calories * 100) : 0;
  }
  /* מזון מתאים לקבוצה רק אם המאקרו שלה הוא עיקר הקלוריות שלו — אחרת קשיו
     ושקדים (18-25 גרם חלבון ל-100) נכנסו כמקורות חלבון */
  function foodFitsRole(food, role) {
    if (!food || (+food[role] || 0) < (ROLE_MIN[role] || 1)) return false;
    const k = { protein: (+food.protein || 0) * 4, carbs: (+food.carbs || 0) * 4, fat: (+food.fat || 0) * 9 };
    const kcal = k.protein + k.carbs + k.fat;
    if (!kcal) return false;
    if (role === 'protein') return k.protein / kcal >= 0.30;
    return k[role] >= Math.max(k.protein, k.carbs, k.fat);
  }

  function convertByRole(targetGrams100, sourceItem, newFood, role) {
    const per100 = +newFood[role] || 0;
    if (!foodFitsRole(newFood, role)) return null;
    const need = +sourceItem[role] || 0;
    if (need <= 0) return null;
    const grams = Math.round(need / per100 * 100);
    if (!isFinite(grams) || grams <= 0 || grams > 1500) return null;   // שפיות
    const f = grams / 100;
    return {
      food: newFood.name, quantity: `${grams} גרם`, role,
      calories: Math.round(newFood.calories * f),
      protein: Math.round(newFood.protein * f * 10) / 10,
      carbs: Math.round(newFood.carbs * f * 10) / 10,
      fat: Math.round(newFood.fat * f * 10) / 10,
    };
  }

  function variantsOf(m) { return m.variants || []; }
  function optionCount(m) { return 1 + variantsOf(m).length; }

  /* תפריטים ותיקים נבנו כארוחות נפרדות בשם "ארוחת בוקר — אופציה 2",
     כי לא הייתה אז אפשרות לאופציות. למתאמן הן נראות כשלוש ארוחות
     שצריך לאכול, במקום בחירה אחת מתוך שלוש. המיזוג כאן הופך אותן
     למבנה הנכון בלי להקליד מחדש — במקביל ל-🔗 של הסופר-סט. */
  const OPT_RE = /^(.*?)[\s]*[—\-–:(]+[\s]*אופצי[יה]?ה[\s]*(\d+)[\s)]*$/;
  /* ארוחה עם אופציות נספרה עד כה לפי items בלבד — כלומר רק אופציה 1,
     ושאר האופציות לא השפיעו על היעדים כלל. מכיוון שהמתאמן אוכל אופציה
     אחת ביום ולא את כולן, הערך הנכון לייצוג הארוחה הוא הממוצע על פני
     האופציות: כך היעד היומי משקף את מה שייצא בפועל, בלי תלות במה
     שנבחר. אופציות שנבנו נכון קרובות זו לזו ממילא, והממוצע פשוט
     מונע הטיה לטובת האופציה הראשונה. */
  function mealAvg(m, f) {
    const one = arr => (arr || []).reduce((a, i) => a + (+i[f] || 0), 0);
    const opts = [m.items || [], ...((m.variants || []).map(v => v.items || []))];
    return opts.reduce((a, it) => a + one(it), 0) / opts.length;
  }
  function planSum(f) {
    return Math.round(nutritionPlan.reduce((s, m) => s + mealAvg(m, f), 0));
  }

  /* איחוד לפי שם הבסיס לבדו שביר: "בוקר" ו"ארוחת בוקר" נחשבו שונים,
     ובכיוון השני שתי ארוחות שונות שקיבלו במקרה אותו שם היו מתמזגות.
     סוג הארוחה הוא שדה מפורש שהמאמן קובע, וההחלטה נשענת עליו.
     הניחוש מהשם קיים כדי שתפריטים ותיקים יעבדו בלי לתייג ידנית —
     אבל בחירה מפורשת תמיד גוברת עליו. */
  const MEAL_KINDS = [
    ['breakfast', '🌅 בוקר'], ['snack', '🥤 ביניים'], ['pre', '⚡ לפני אימון'],
    ['lunch', '🍽 צהריים'], ['post', '💪 אחרי אימון'], ['dinner', '🌙 ערב'],
    ['night', '😴 לילה'],
  ];
  function guessMealKind(name) {
    const t = String(name || '');
    if (/לפני\s*ה?אימון|pre[\s-]?workout/i.test(t)) return 'pre';
    if (/אחרי\s*ה?אימון|post[\s-]?workout/i.test(t)) return 'post';
    if (/לילה|לפני\s*ה?שינה/.test(t)) return 'night';
    if (/בוקר/.test(t)) return 'breakfast';
    if (/צהר/.test(t)) return 'lunch';
    if (/ערב/.test(t)) return 'dinner';
    if (/ביניים|נשנוש/.test(t)) return 'snack';
    return '';
  }
  const mealKind = m => m.meal_type || guessMealKind(m.meal);

  function mealBaseName(name) {
    const m = String(name || '').match(OPT_RE);
    return m ? m[1].trim() : String(name || '').trim();
  }
  function mealOptNum(name) {
    const m = String(name || '').match(OPT_RE);
    return m ? parseInt(m[2]) : null;
  }

  /* ממזג את הארוחה הבאה לתוך הנוכחית כאופציה נוספת. */
  function mergeMealDown(mi) {
    if (!requireEdit()) return;
    const a = nutritionPlan[mi], b = nutritionPlan[mi + 1];
    if (!a || !b) return;
    if (isFlexMeal(a) || isFlexMeal(b)) { toast('ארוחה גמישה לא ממוזגת כאופציה · אפשר להוסיף את המזון שלה כמקורות', 'err'); return; }
    if (a.mode === 'fixed' && (a.variants || []).length + 1 + (b.variants || []).length > 1) { toast('ארוחה קבועה: עד 2 אופציות', 'err'); return; }
    /* סוג היום נשמר על הארוחה ולא על האופציה. מיזוג של "יום אימון"
       עם "יום מנוחה" היה מוחק את ההבחנה בשקט, ולכן הוא נחסם. */
    if ((a.day_type || 'any') !== (b.day_type || 'any')) {
      toast('אי אפשר למזג ארוחות עם סוג יום שונה', 'err'); return;
    }
    /* ההגנה המרכזית: בוקר לא יתמזג עם צהריים גם בלחיצה ידנית. */
    const ka = mealKind(a), kb = mealKind(b);
    if (ka && kb && ka !== kb) {
      const lbl = k => (MEAL_KINDS.find(x => x[0] === k) || [, k])[1];
      toast(`אי אפשר למזג ${lbl(ka)} עם ${lbl(kb)} — סוג ארוחה שונה`, 'err'); return;
    }
    a.variants = a.variants || [];
    a.variants.push({
      label: 'אופציה ' + (a.variants.length + 2),
      items: JSON.parse(JSON.stringify(b.items || [])).map(i => ({ ...i, role: itemRole(i) })),
    });
    /* גם האופציות של הארוחה הנבלעת עוברות, אחרת מיזוג שני היה מוחק אותן */
    for (const v of (b.variants || [])) {
      a.variants.push({ label: 'אופציה ' + (a.variants.length + 2), items: v.items || [] });
    }
    a.meal = mealBaseName(a.meal);
    nutritionPlan.splice(mi + 1, 1);
    renderNutritionEditor(); nutriTouched();
    toast('מוזג — ' + (a.variants.length + 1) + ' אופציות ב' + a.meal, 'ok');
  }

  /* הכפתור מוצג רק כשיש באמת מה לאחד — שתי ארוחות מאותו סוג ואותו
     יום, או שמות "אופציה N" חוזרים. */
  /* אילו סוגי ארוחה יש להם שתי אופציות או יותר — כדי שהבורר יציג
     רק מה שבאמת ניתן לאחד. */
  function mergeableKinds() {
    const cnt = new Map();
    for (const m of nutritionPlan) {
      if (mealOptNum(m.meal) === null) continue;
      const k = mealKind(m) || mealBaseName(m.meal);
      const key = k + '|' + (m.day_type || 'any');
      cnt.set(key, (cnt.get(key) || 0) + 1);
    }
    const out = [];
    for (const [key, n] of cnt) if (n > 1) {
      const k = key.split('|')[0];
      if (!out.includes(k)) out.push(k);
    }
    return out;
  }

  function canAutoMerge() {
    const seen = new Map();
    for (const m of nutritionPlan) {
      if (mealOptNum(m.meal) === null) continue;
      const k = (mealKind(m) || mealBaseName(m.meal)) + '|' + (m.day_type || 'any');
      seen.set(k, (seen.get(k) || 0) + 1);
      if (seen.get(k) > 1) return true;
    }
    return false;
  }

  /* סורק את כל התפריט ומאחד לפי סוג הארוחה. */
  /* התפריט נשמר אוטומטית ואין היסטוריית גרסאות — לכן לפני איחוד
     נשמר עותק, וכפתור ביטול מוצג עד שהמאמן עוזב את המתאמן. */
  let _mergeUndo = null;
  function undoMerge() {
    if (!_mergeUndo) return;
    nutritionPlan = _mergeUndo;
    _mergeUndo = null;
    renderNutritionEditor(); nutriTouched();
    toast('האיחוד בוטל — התפריט הוחזר', 'ok');
  }

  /* הפעולה ההפוכה לאיחוד. מיזוג אינו מוחק מזון — הוא מעביר אותו
     ל-variants — ולכן אפשר תמיד לפרוש אותו בחזרה לארוחות נפרדות.
     זו גם דרך השחזור אם אוחדו ארוחות שלא היו אמורות להתאחד. */
  function splitMealOptions(mi) {
    if (!requireEdit()) return;
    const m = nutritionPlan[mi];
    const vars = m && m.variants || [];
    if (!vars.length) { toast('אין אופציות לפצל בארוחה הזו', 'err'); return; }
    if (!confirm(`הארוחה "${m.meal}" תפוצל ל-${vars.length + 1} ארוחות נפרדות.` +
                 String.fromCharCode(10,10) + 'כל אופציה תהפוך לארוחה בפני עצמה. להמשיך?')) return;
    const base = mealBaseName(m.meal);
    const made = [Object.assign({}, m, {
      meal: base + ' — אופציה 1', variants: undefined })];
    delete made[0].variants;
    vars.forEach((v, k) => {
      made.push({
        meal: base + ' — אופציה ' + (k + 2),
        meal_type: m.meal_type || undefined,
        day_type: m.day_type || 'any',
        items: JSON.parse(JSON.stringify(v.items || [])),
      });
    });
    nutritionPlan.splice(mi, 1, ...made);
    renderNutritionEditor(); nutriTouched();
    toast(made.length + ' ארוחות נפרדות ✓', 'ok');
  }

  /* המאמן בוחר במפורש איזה סוג ארוחה מאוחד. סריקה גורפת של כל
     התפריט הייתה מאחדת גם מה שלא התכוון, ולכן היעד נבחר ידנית. */
  function autoMergeOptions(onlyKind) {
    if (!requireEdit()) return;
    const groups = new Map();
    nutritionPlan.forEach((m, i) => {
      /* סוג הארוחה קודם לשם. כשהוא ידוע — נבחר או נוחש — הוא המפתח,
         ולכן "בוקר" ו"ארוחת בוקר" מתאחדים ובוקר לעולם לא מתמזג עם
         צהריים. בלי סוג נופלים לשם הבסיס כמקודם. */
      /* רק שם עם "אופציה N" מסמן כוונה למזג. הסוג (גם המנוחש)
         משמש לקיבוץ ולחסימת ערבוב — אך לא כטריגר, אחרת שתי ארוחות
         ביניים נפרדות היו מתמזגות לבחירה אחת. */
      if (mealOptNum(m.meal) === null) return;
      if (onlyKind && mealKind(m) !== onlyKind) return;   // רק הסוג שנבחר
      const kind = mealKind(m);
      const key = (kind || mealBaseName(m.meal)) + '|' + (m.day_type || 'any');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(i);
    });
    const merges = [...groups.values()].filter(g => g.length > 1);
    if (!merges.length) {
      toast('לא נמצאו ארוחות בשם "… אופציה 2" למיזוג', 'err'); return;
    }
    const total = merges.reduce((a, g) => a + g.length, 0);
    if (!confirm(merges.length + ' ארוחות ימוזגו מ-' + total + ' שורות.' +
                 String.fromCharCode(10,10) + 'המתאמן יראה ארוחה אחת ויבחר אופציה. להמשיך?')) return;

    /* בונים תפריט חדש במקום למחוק תוך כדי מעבר — מחיקה באמצע לולאה
       מזיזה את כל האינדקסים ומוחקת את הארוחה הלא נכונה. */
    _mergeUndo = JSON.parse(JSON.stringify(nutritionPlan));
    const consumed = new Set();
    const out = [];
    for (let i = 0; i < nutritionPlan.length; i++) {
      if (consumed.has(i)) continue;
      const m = nutritionPlan[i];
      const kind = mealKind(m);
      const key = (kind || mealBaseName(m.meal)) + '|' + (m.day_type || 'any');
      const group = groups.get(key);
      if (mealOptNum(m.meal) === null || (onlyKind && mealKind(m) !== onlyKind) ||
          !group || group.length < 2) { out.push(m); continue; }
      /* ארוחות ללא "אופציה N" בשם ממוינות לפי סדר הופעתן, אחרת
         mealOptNum מחזיר null והמיון היה הופך לא צפוי. */
      const sorted = [...group].sort((x, y) =>
        (mealOptNum(nutritionPlan[x].meal) ?? x) - (mealOptNum(nutritionPlan[y].meal) ?? y));
      const base = nutritionPlan[sorted[0]];
      base.meal = mealBaseName(base.meal);
      base.variants = base.variants || [];
      for (const idx of sorted.slice(1)) {
        const other = nutritionPlan[idx];
        base.variants.push({
          label: 'אופציה ' + (base.variants.length + 2),
          items: JSON.parse(JSON.stringify(other.items || [])).map(it => ({ ...it, role: itemRole(it) })),
        });
        for (const v of (other.variants || []))
          base.variants.push({ label: 'אופציה ' + (base.variants.length + 2), items: v.items || [] });
      }
      group.forEach(idx => consumed.add(idx));
      out.push(base);
    }
    nutritionPlan = out;
    renderNutritionEditor(); nutriTouched();
    toast(merges.length + ' ארוחות אוחדו — אפשר לבטל בכפתור ↩', 'ok');
  }

  function addVariant(mi) {
    const m = nutritionPlan[mi];
    if (isFlexMeal(m)) { toast('בארוחה גמישה אין אופציות מלאות · המתאמן משלב מקורות בכל שורה', 'err'); return; }
    if (m.mode === 'fixed' && (m.variants || []).length >= 1) { toast('ארוחה קבועה: עד 2 אופציות', 'err'); return; }
    m.variants = m.variants || [];
    /* הגרסה החדשה מתחילה כהעתק של הבסיס — כך המאמן מחליף רק את מה
       שהוא רוצה, במקום להקליד ארוחה שלמה מאפס. */
    m.variants.push({
      label: `אופציה ${optionCount(m) + 1}`,
      items: JSON.parse(JSON.stringify(m.items || [])).map(i => ({ ...i, role: itemRole(i) })),
    });
    renderNutritionEditor(); nutriTouched();
  }
  function removeVariant(mi, vi) {
    nutritionPlan[mi].variants.splice(vi, 1);
    if (!nutritionPlan[mi].variants.length) delete nutritionPlan[mi].variants;
    renderNutritionEditor(); nutriTouched();
  }

  /* החלפת מזון בתוך גרסה — הכמות מחושבת לפי תפקיד הפריט */
  function swapVariantItem(mi, vi, ii, foodName) {
    const m = nutritionPlan[mi];
    const v = m.variants[vi];
    const it = v.items[ii];
    const base = (m.items || [])[ii] || it;
    const role = itemRole(base);
    const name = String(foodName || '').trim();
    if (!name) return;

    const fd = findFood(name);
    const conv = fd ? convertByRole(null, base, fd, role) : null;
    if (conv) {
      /* קודם המזון החדש נשאר בלי מקורות, והקבוצה של האופציה פשוט נעלמה.
         עכשיו הוא מקבל קבוצה חדשה, באותו גודל של זו שהוחלפה. */
      const had = mcOk() ? Math.max(MC.sources(it).length, MC.sources(base).length) : 0;
      v.items[ii] = conv;
      if (had >= 2) topUpItems(v.items, had);
      renderNutritionEditor(); nutriTouched(); return;
    }

    /* המזון לא נמצא במאגר, או שאין בו את המאקרו הנדרש. קודם הקלט
       פשוט נזרק והשדה חזר לערכו הישן — מה שנראה כאילו הפיצ'ר לא
       שומר. עכשיו השם נשמר והמאקרו מתאפס לעריכה ידנית, כדי שאפשר
       יהיה להשתמש גם במזון שאינו במאגר. */
    v.items[ii] = { ...it, food: name, role, quantity: '', calories: 0, protein: 0, carbs: 0, fat: 0, manual: true };
    /* המזון הוחלף, ולכן המקורות של הפריט הקודם כבר לא שווי ערך לו */
    delete v.items[ii].choices; delete v.items[ii].eq;
    renderNutritionEditor(); nutriTouched();
    /* מזון שאינו במאגר — מציעים להוסיף אותו פעם אחת, ואז הוא זמין
       בכל תפריט עתידי במקום למלא אותו ידנית שוב ושוב. */
    if (!fd && confirm(`"${name}" אינו במאגר.

להוסיף אותו למאגר שלך עם ערכים תזונתיים?
כך הוא יהיה זמין בכל תפריט.`)) {
      openFoodAdd(name);
      return;
    }
    toast(fd ? `ל"${fd.name}" אין ${ROLE_LABEL[role]} — מלא כמות ידנית`
             : 'מלא כמות ומאקרו ידנית', 'err');
  }

  /* רשימת מקורות לפי מאקרו, להשלמה אוטומטית בשדה הגרסה.
     מסוננת למזונות שבאמת מספקים את המאקרו — כך שכל בחירה מהרשימה
     מצליחה בהמרה, ואי אפשר לבחור "אורז" כמקור חלבון. */
  const _roleListCache = {};
  function roleDatalist(role) {
    if (_roleListCache[role]) return _roleListCache[role];
    const min = ROLE_MIN[role] || 1;   // אותו סף של ההמרה, כדי שכל בחירה מהרשימה תצליח
    const opts = (allFoodItems || [])
      .filter(f => (+f[role] || 0) >= min && foodFitsRole(f, role))
      .sort((a, b) => (+b[role] || 0) - (+a[role] || 0))
      .slice(0, 300)
      .map(f => `<option value="${esc(f.name)}"></option>`).join('');
    _roleListCache[role] = `<datalist id="rl-${role}">${opts}</datalist>`;
    return _roleListCache[role];
  }

  /* סוגר את פער הקלוריות מול הבסיס ע"י כיוון מקור הפחמימה.
     נבחרה פחמימה ולא חלבון או שומן: היא הזולה ביותר מבחינה
     תזונתית לשינוי, ולא פוגעת ביעד החלבון שהוא העיקר. */
  function balanceVariant(mi, vi) {
    const m = nutritionPlan[mi];
    const v = m.variants[vi];
    const base = macroSum(m.items), cur = macroSum(v.items);
    const gap = base.calories - cur.calories;
    if (Math.abs(gap) < 5) { toast('האופציה כבר מאוזנת', 'ok'); return; }
    /* סדר עדיפות לאיזון: פחמימה, ואם אין — שומן. חלבון אחרון, כי
       הוא היעד שהכי חשוב לשמר. ארוחה בלי פחמימה היא תקינה לגמרי
       (ערב, לפני שינה), ולכן אין להיתקע בלעדיה. */
    const idx = ['carbs', 'fat', 'protein']
      .map(r => v.items.findIndex(i => itemRole(i) === r))
      .find(i => i >= 0);
    if (idx === undefined) { toast('אין פריט שניתן לאזן דרכו', 'err'); return; }
    const it = v.items[idx];
    const fd = findFood(it.food);
    if (!fd || !fd.calories) { toast('המזון לא נמצא במאגר', 'err'); return; }
    const curG = itemGrams(it, fd);
    const newG = Math.round(curG + gap / fd.calories * 100);
    if (newG <= 0) { toast('לא ניתן לאזן — הפער גדול מדי', 'err'); return; }
    const f = newG / 100;
    v.items[idx] = { ...it, quantity: `${newG} גרם`,
      calories: Math.round(fd.calories * f), protein: Math.round(fd.protein * f * 10) / 10,
      carbs: Math.round(fd.carbs * f * 10) / 10, fat: Math.round(fd.fat * f * 10) / 10 };
    renderNutritionEditor(); nutriTouched();
    toast('האופציה אוזנה ✓', 'ok');
  }

  /* הסוויץ' הגלובלי. נגזר מהנתונים ולא נשמר בנפרד: אם קיימת ולו
     ארוחה אחת עם אופציות — הוא דלוק, וכיבויו לא מוחק אותן. */
  /* שני מקורות למצב הסוויץ': סימון ידני, ונוכחות אופציות בנתונים.
     חישוב מהנתונים בלבד היה מכבה את הסימון הידני ברינדור הבא —
     כי בזמן הסימון עדיין אין אופציות — ולכן אי אפשר היה להדליק אותו
     בכלל. הידני נשמר בנפרד, וההצגה היא איחוד של השניים. */
  let variableMenu = false, _vmManual = false;
  function syncVariableMenu() {
    variableMenu = _vmManual || nutritionPlan.some(m => (m.variants || []).length);
  }
  function toggleVariableMenu() {
    _vmManual = !variableMenu;
    renderNutritionEditor();
  }

  function variantBlock(mi, meal) {
    const vars = variantsOf(meal);
    const base = macroSum(meal.items);
    const rows = vars.map((v, vi) => {
      const cur = macroSum(v.items);
      const gap = Math.round(cur.calories - base.calories);
      const pGap = Math.round((cur.protein - base.protein) * 10) / 10;
      return `<div style="border:1px solid rgba(96,180,255,0.22);border-radius:10px;padding:10px;margin-top:7px;background:rgba(96,180,255,0.03);">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:7px;flex-wrap:wrap;">
          <input value="${esc(v.label || '')}" oninput="nutritionPlan[${mi}].variants[${vi}].label=this.value;nutriTouched()"
            style="flex:1;min-width:90px;padding:4px 8px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#7ec8ff;font-family:'Heebo';font-size:0.78rem;font-weight:700;"/>
          <span style="font-size:0.72rem;color:#888;">${Math.round(cur.calories)} קל׳ · ${Math.round(cur.protein)}ח</span>
          ${Math.abs(gap) >= 5 ? `<span style="font-size:0.7rem;color:#f0a24b;font-weight:700;">${gap > 0 ? '+' : ''}${gap} קל׳</span>
            <button class="btn-sm btn-outline" style="font-size:0.64rem;padding:2px 8px;" onclick="balanceVariant(${mi},${vi})">אזן</button>` : ''}
          ${Math.abs(pGap) >= 2 ? `<span style="font-size:0.7rem;color:#f87171;font-weight:700;">${pGap > 0 ? '+' : ''}${pGap}ח</span>` : ''}
          ${fatExcess(meal, v) > 0.5 ? `<span style="font-size:0.7rem;color:#f0a24b;font-weight:700;">+${fatExcess(meal, v)}ש</span>
            <button class="btn-sm btn-outline" style="font-size:0.64rem;padding:2px 8px;border-color:rgba(240,162,75,0.4);color:#f0a24b;" onclick="trimFat(${mi},${vi})" title="קזז את עודף השומן ממקור השומן בארוחה">🔻 הורד שומן</button>` : ''}
          <button class="btn-sm btn-red" style="font-size:0.64rem;padding:2px 8px;" onclick="removeVariant(${mi},${vi})">✕</button>
        </div>
        ${(v.items || []).map((it, ii) => {
          const role = itemRole((meal.items || [])[ii] || it);
          return `<div style="display:flex;align-items:center;gap:6px;padding:3px 0;flex-wrap:wrap;">
            <span style="font-size:0.62rem;color:#666;min-width:44px;">${ROLE_LABEL[role]}</span>
            <input value="${esc(it.food || '')}" placeholder="מקור ${ROLE_LABEL[role]}" list="rl-${role}"
              onchange="swapVariantItem(${mi},${vi},${ii},this.value)"
              style="flex:2;min-width:100px;padding:4px 8px;background:rgba(255,255,255,0.05);border:1px solid ${it.manual?'rgba(240,162,75,0.5)':'rgba(255,255,255,0.12)'};border-radius:6px;color:#fff;font-family:'Heebo';font-size:0.76rem;"/>
            ${it.manual
              ? `<input value="${esc(it.quantity||'')}" placeholder="כמות"
                   oninput="nutritionPlan[${mi}].variants[${vi}].items[${ii}].quantity=this.value;nutriTouched()"
                   style="width:70px;padding:4px 6px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;font-family:'Heebo';font-size:0.72rem;"/>
                 <input type="number" value="${it.calories||''}" placeholder="קל׳"
                   oninput="nutritionPlan[${mi}].variants[${vi}].items[${ii}].calories=+this.value;nutriTouched()"
                   style="width:58px;padding:4px 6px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;font-family:'Heebo';font-size:0.72rem;"/>
                 <input type="number" value="${it[role]||''}" placeholder="${ROLE_LABEL[role]}"
                   oninput="nutritionPlan[${mi}].variants[${vi}].items[${ii}]['${role}']=+this.value;nutriTouched()"
                   style="width:58px;padding:4px 6px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;font-family:'Heebo';font-size:0.72rem;"/>`
              : `<span style="font-size:0.72rem;color:var(--gold);min-width:62px;">${esc(it.quantity || '—')}</span>
                 <span style="font-size:0.68rem;color:#777;">${Math.round(it.calories || 0)}קל׳</span>`}
            ${mcOk() && meal.mode !== 'fixed' ? (MC.hasChoices(it)
              ? `<button onclick="toggleVarItemSrc(${mi},${vi},${ii})" style="padding:3px 7px;background:rgba(var(--orange-rgb,255,107,0),0.14);border:1px solid rgba(var(--orange-rgb,255,107,0),0.5);border-radius:5px;color:var(--orange);cursor:pointer;font-size:0.65rem;font-weight:800;flex-shrink:0;" title="${MC.sources(it).length} מקורות לבחירת המתאמן באופציה הזאת">🔀 ${MC.sources(it).length}</button>`
              : `<button onclick="toggleVarItemSrc(${mi},${vi},${ii})" style="padding:3px 7px;background:rgba(255,255,255,0.04);border:1px solid rgba(255,255,255,0.1);border-radius:5px;color:#777;cursor:pointer;font-size:0.65rem;flex-shrink:0;" title="מקורות לבחירת המתאמן באופציה הזאת">🔀</button>`) : ''}
          </div>${mcOk() && it._altOpen ? srcPanelHtml(mi, ii, vi) : ''}`;
        }).join('')}
      </div>`;
    }).join('');

    return `<div style="margin-top:8px;">
      ${vars.length ? roleDatalist('protein') + roleDatalist('carbs') + roleDatalist('fat') : ''}
      ${vars.length ? `<div style="font-size:0.7rem;color:#7ec8ff;font-weight:700;">🔀 ${optionCount(meal)} אופציות — המתאמן יבחר אחת</div>` : ''}
      ${rows}
      ${(meal.items || []).length && !(meal.mode === 'fixed' && vars.length >= 1)
        ? `<button class="add-link" style="color:#7ec8ff;" onclick="addVariant(${mi})">+ הוסף אופציה</button>`
        : meal.mode === 'fixed' && vars.length ? '<div style="font-size:0.7rem;color:#8a8f95;margin-top:6px;">ארוחה קבועה: עד 2 אופציות</div>' : ''}
    </div>`;
  }

  /* עודף השומן של הגרסה מול הבסיס. מקור חלבון שמן יותר — פרגית
     במקום חזה עוף — מכניס שומן שלא היה, ואת זה מקזזים ממקור השומן
     הנפרד שבארוחה. */
  function fatExcess(m, v) {
    return Math.round((macroSum(v.items).fat - macroSum(m.items).fat) * 10) / 10;
  }

  function trimFat(mi, vi) {
    const m = nutritionPlan[mi], v = m.variants[vi];
    const excess = fatExcess(m, v);
    if (excess <= 0.5) { toast('אין עודף שומן באופציה הזו', 'ok'); return; }

    /* מקזזים ממקור השומן — לא מהחלבון שהוא היעד, ולא מהפחמימה
       שאינה מקור השומן. מדלגים על הפריט שהוחלף עצמו. */
    const idx = v.items.findIndex((i, k) => itemRole(i) === 'fat' && itemRole((m.items || [])[k] || i) === 'fat');
    if (idx < 0) { toast('אין מקור שומן נפרד לקיזוז — הפחת ידנית', 'err'); return; }

    const it = v.items[idx];
    const fd = findFood(it.food);
    if (!fd || !fd.fat) { toast('המזון לא נמצא במאגר', 'err'); return; }

    const curG = itemGrams(it, fd);
    const removeG = excess / fd.fat * 100;
    const newG = Math.round(curG - removeG);

    if (newG <= 4) {
      /* הקיזוז גדול ממקור השומן כולו — מסירים אותו לגמרי, וזה
         בדיוק מה שמאמן היה עושה: אין שמן בארוחה עם פרגית. */
      v.items.splice(idx, 1);
      renderNutritionEditor(); nutriTouched();
      toast(`"${it.food}" הוסר — השומן מגיע ממקור החלבון`, 'ok');
      return;
    }
    const f = newG / 100;
    v.items[idx] = { ...it, quantity: `${newG} גרם`,
      calories: Math.round(fd.calories * f), protein: Math.round(fd.protein * f * 10) / 10,
      carbs: Math.round(fd.carbs * f * 10) / 10, fat: Math.round(fd.fat * f * 10) / 10 };
    renderNutritionEditor(); nutriTouched();
    toast(`השומן הופחת ל-${newG} גרם ✓`, 'ok');
  }

  /* ═══ 🔀 בחירת מקור — פאנל המאמן ═══
     לכל פריט שהוא מקור של מאקרו (חזה עוף, אורז, טחינה) המאמן מוסיף
     2–3 מקורות נוספים, והמתאמן בוחר אחד מהם בכל ארוחה. הכמויות
     מחושבות לאותה כמות מהמאקרו של הקבוצה (macro-choice.js), ומה
     שהמאמן מקליד בעצמו ננעל ולא מחושב מחדש.

     הפאנל יושב במקום פאנל ה-🔄 של הפריט, שהיה עד עכשיו רשימת שמות
     בלבד: בלי כמות שקולה, בלי ערכים שמורים, ובלי שהמתאמן יראה אותה
     בכלל עד שלחץ על כפתור קטן. פריט עם חלופות ישנות ממשיך להציג
     אותן כמו קודם, עם כפתור המרה.

     הכול כאן ולא בפאנל המאמן, כדי שגם האדמין יקבל את זה. כל עזר
     שקיים רק בפאנל אחד (foodKosherType) נבדק לפני שימוש. */
  const mcOk = () => typeof MC === 'object' && !!MC;
  const SRC_COL = { protein: '#4ade80', carbs: '#60a5fa', fat: '#facc15' };   // צבעי סרגל המאקרו שלמעלה
  const SRC_NUM = ['①', '②', '③', '④'];
  const kosherFn = () => (typeof foodKosherType === 'function' ? foodKosherType : null);
  const pluralFn = () => (typeof unitDisplay === 'function' ? unitDisplay : null);
  const foodPool = () => (typeof getMergedFoodList === 'function' ? getMergedFoodList() : (allFoodItems || [])) || [];
  const srcR1 = v => Math.round((+v || 0) * 10) / 10;
  function srcSay(msg, type) { if (typeof toast === 'function') toast(msg, type || 'err'); }

  /* מידות ביתיות למזון — רק ספציפיות: מהטבלה (גם לפי תחילת השם, כמו
     formatChipQty), ואחרת מהמידות שבמאגר. בלי המידות הכלליות, שהיו
     מייצרות "6.5 כף לחם". */
  function householdUnitsFor(name) {
    const map = (typeof FOOD_UNITS_MAP !== 'undefined' && FOOD_UNITS_MAP) || {};
    let spec = map[name];
    if (!spec) {
      const k = Object.keys(map).find(x => String(name || '').startsWith(x));
      spec = k ? map[k] : null;
    }
    if (spec) return spec.filter(u => u.name !== 'גרם');
    const fd = (allFoodItems || []).find(f => f.name === name);
    const out = [];
    if (fd) {
      if (fd.unit_g)    out.push({ name: 'יחידה', grams: +fd.unit_g });
      if (fd.tbsp_g)    out.push({ name: 'כף',    grams: +fd.tbsp_g });
      if (fd.tsp_g)     out.push({ name: 'כפית',  grams: +fd.tsp_g });
      if (fd.cup_g)     out.push({ name: 'כוס',   grams: +fd.cup_g });
      if (fd.portion_g && !out.some(u => u.grams === +fd.portion_g)) out.push({ name: 'מנה', grams: +fd.portion_g });
    }
    return out;
  }
  /* לקריאת כמות שהמאמן הקליד ("2 כפות") מותרות גם המידות הכלליות —
     עדיף מספר סביר מאשר לבקש ממנו להקליד ערכים. */
  function qtyUnitsFor(name) {
    const own = householdUnitsFor(name);
    const all = typeof getUnitsForFood === 'function' ? (getUnitsForFood(name) || []) : [];
    return own.concat(all.filter(u => !own.some(o => o.name === u.name)));
  }
  function srcFood(name) {
    const fd = typeof findFood === 'function' ? findFood(name) : null;
    return fd && (+fd.calories > 0 || +fd.protein > 0) ? fd : null;
  }
  /* מה ש-syncChoices צריך כדי לבנות מקור מחדש */
  function srcLookup(name) {
    const fd = srcFood(name);
    return fd ? { food: fd, units: householdUnitsFor(fd.name), plural: pluralFn() } : null;
  }

  /* מזון לפי מה שהמאמן הקליד. findFood לוקח את ההתאמה הראשונה במאגר,
     ולכן "טונה" נתנה "טונה בשמן". כאן, מבין כל השמות שמכילים את המילה,
     עולה מי שבאמת מקור של המאקרו ודומה לבסיס — "טונה במים". */
  function resolveSourceFood(token, base, role) {
    const key = MC.norm(token);
    if (!key) return null;
    const pool = foodPool().filter(f => f && f.name && (+f.calories > 0 || +f.protein > 0));
    const exact = pool.find(f => MC.norm(f.name) === key);
    if (exact) return exact;
    const cands = pool.filter(f => MC.norm(f.name).includes(key));
    if (!cands.length) return srcFood(token);
    const score = f => (foodFitsRole(f, role) ? 4 : 0) +
      (MC.norm(f.name).startsWith(key) ? 2 : 0) +
      (typeof macroScore === 'function' ? macroScore(base, f) : 0);
    return cands.sort((a, b) => score(b) - score(a) || a.name.length - b.name.length)[0];
  }

  /* כל פונקציות המקורות מקבלות בסוף vi: האופציה המלאה שהפריט יושב בה
     (בלי vi = הארוחה עצמה). קודם רק items נגעו במקורות, ולכן תפריט עם
     אופציות קיבל בחירת מקור באופציה 1 בלבד. מזהי ה-DOM מקבלים -v<vi>. */
  const noVi = vi => vi === undefined || vi === null || vi === '';
  function optItems(mi, vi) {
    const m = nutritionPlan[mi] || {};
    return noVi(vi) ? (m.items || []) : (((m.variants || [])[vi] || {}).items || []);
  }
  const srcSid = (mi, ii, vi) => noVi(vi) ? `${mi}-${ii}` : `${mi}-${ii}-v${vi}`;
  const srcVa = vi => noVi(vi) ? '' : `,${vi}`;
  const srcItem = (mi, ii, vi) => optItems(mi, vi)[ii];
  const srcAt = (mi, ii, k, vi) => { const it = srcItem(mi, ii, vi); return it ? MC.sources(it)[k] : null; };
  /* פאנל המקורות של פריט באופציה (בבסיס זה toggleItemAlt של הפאנל) */
  function toggleVarItemSrc(mi, vi, ii) {
    const it = srcItem(mi, ii, vi);
    if (!it) return;
    it._altOpen = !it._altOpen;
    renderNutritionEditor();
  }

  /* ── הוספת מקור ──
     מחזיר true, או סיבה כשלא נוסף (להודעה המרוכזת של הוספה מרובה):
     full · dup · kosher · weak · missing · nobase */
  function addChoice(mi, ii, name, opts, vi) {
    opts = opts || {};
    if (!mcOk() || !requireEdit()) return false;
    const items = optItems(mi, vi), item = srcItem(mi, ii, vi);
    const raw = String(name || '').trim();
    if (!item || !raw) return false;
    if (!String(item.food || '').trim()) { if (!opts.quiet) srcSay('קודם ממלאים את המזון הראשי של השורה'); return 'nobase'; }
    /* פריט עם חלופות ישנות עובר קודם לבחירת מקור, כדי שלא יחזיק את
       שתי השיטות יחד — המתאמן היה רואה רק אחת מהן. */
    if ((item.alternatives || []).length && !MC.hasChoices(item)) convertItemLegacy(item, items);
    const srcs = MC.sources(item);
    if (srcs.length >= MC.MAX_SOURCES) { if (!opts.quiet) srcSay('עד 4 מקורות לבחירה'); return 'full'; }
    const role = itemRole(item);
    /* "2 ביצים + 100 גרם קוטג׳" הוא שילוב ולא מזון אחד: נכנס כמקור
       ידני שהמאמן ממלא, ולא מותאם בטעות למזון קצר מהמאגר. שם מדויק
       מהמאגר קודם לבדיקה, כי גם בו יש ספרות ("קוטג׳ 5% שומן"). */
    const exact = foodPool().find(f => f && f.name && MC.norm(f.name) === MC.norm(raw));
    const combo = !exact && (/\+/.test(raw) || /^\s*\d/.test(raw) || /\d\s*(?:גרם|גר['׳]?|g)(?![֐-׿A-Za-z])/i.test(raw));
    const fd = exact || (combo ? null : resolveSourceFood(raw, item, role));
    if (!fd && opts.noManual) return 'missing';
    const nm = fd ? fd.name : raw;
    if (srcs.some(s => MC.norm(s.food) === MC.norm(nm))) { if (!opts.quiet) srcSay(`"${nm}" כבר ברשימה`); return 'dup'; }
    const kt = kosherFn();
    if (MC.kosherClash(items, nm, kt, ii)) {
      if (opts.quiet) return 'kosher';
      const mine = kt(nm) === 'dairy' ? 'חלבי' : 'בשרי', other = kt(nm) === 'dairy' ? 'בשרי' : 'חלבי';
      /* לא חסימה: לא כל מתאמן שומר כשרות, והמאמן יודע את זה */
      if (!confirm(`"${nm}" ${mine}, ובארוחה הזאת יש מקור ${other}.` + String.fromCharCode(10, 10) +
                   'להוסיף בכל זאת? (מתאים רק למתאמן שלא שומר כשרות)')) return 'kosher';
    }
    let c;
    if (fd) {
      c = MC.buildChoice(item, fd, role, householdUnitsFor(fd.name), pluralFn());
      if (!c) {
        if (!opts.quiet) srcSay((+item[role] || 0) > 0
          ? `ב"${fd.name}" אין מספיק ${ROLE_LABEL[role]} כדי לשמש מקור ${ROLE_LABEL[role]}`
          : `בפריט הראשי אין ${ROLE_LABEL[role]} לחשב לפיו`);
        return 'weak';
      }
    } else {
      c = { food: nm, quantity: '', g: 0, calories: 0, protein: 0, carbs: 0, fat: 0, lock: true };
    }
    if (!MC.hasChoices(item)) item.eq = +item[role] || 0;
    item.role = role;
    item.choices = (item.choices || []).filter(x => x && String(x.food || '').trim()).concat([c]);
    item._altOpen = true;
    if (!opts.noRender) { renderNutritionEditor(); nutriTouched(); }
    if (!fd && !opts.quiet) srcSay(`"${nm}" לא במאגר · ממלאים כמות וערכים ידנית`);
    return true;
  }

  /* כמה מקורות בבת אחת: "טונה / שניצל / סלמון" ואנטר. מה שלא נמצא
     מדווח בהודעה אחת במקום להיכנס כשורה ריקה. */
  function addChoicesFromText(mi, ii, text, vi) {
    /* שם שלם מהמאגר לא מפוצל, גם אם יש בו פסיק ("…120 ג׳, תנובה") */
    if (mcOk() && foodPool().some(f => f && f.name && MC.norm(f.name) === MC.norm(text))) { addChoice(mi, ii, text, undefined, vi); return; }
    const parts = String(text || '').split(/\s*(?:\/|,|\sאו\s)\s*/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) return;
    if (parts.length === 1) { addChoice(mi, ii, parts[0], undefined, vi); return; }
    let added = 0;
    const why = { missing: [], kosher: [], weak: [], dup: [], full: [] };
    for (const p of parts) {
      const r = addChoice(mi, ii, p, { quiet: true, noRender: true, noManual: true }, vi);
      if (r === true) added++;
      else if (why[r]) why[r].push(p);
    }
    renderNutritionEditor(); nutriTouched();
    const notes = [];
    if (why.missing.length) notes.push('לא נמצאו במאגר: ' + why.missing.join(', '));
    if (why.weak.length)    notes.push('לא מקור מתאים: ' + why.weak.join(', '));
    if (why.kosher.length)  notes.push('מתנגשים בכשרות: ' + why.kosher.join(', '));
    if (why.full.length)    notes.push('אין מקום (עד 4): ' + why.full.join(', '));
    srcSay((added ? `✓ נוספו ${added} מקורות` : 'לא נוסף אף מקור') + (notes.length ? ' · ' + notes.join(' · ') : ''),
      notes.length ? 'err' : 'ok');
  }

  function removeChoice(mi, ii, k, vi) {
    const item = srcItem(mi, ii, vi), c = srcAt(mi, ii, k, vi);
    if (!item || !c || c.base) return;
    item.choices = (item.choices || []).filter(x => x !== c);
    if (!item.choices.length) { delete item.choices; delete item.eq; }
    renderNutritionEditor(); nutriTouched();
  }

  /* עריכה ידנית נועלת את המקור. כמות שמתפרשת לגרמים מחשבת את הערכים
     מהמאגר; אחרת המאמן מקליד גם אותם. בלי רינדור מחדש — רק השדות
     שהשתנו מתעדכנים, כדי שהסמן יישאר בשדה. */
  function setChoiceQty(mi, ii, k, val, vi) {
    const c = srcAt(mi, ii, k, vi);
    if (!c || c.base) return;
    c.quantity = val; c.lock = true;
    const fd = srcFood(c.food);
    const g = MC.qtyGrams(val, fd ? qtyUnitsFor(fd.name) : null, pluralFn());
    if (g) {
      c.g = Math.round(g);
      if (fd) {
        Object.assign(c, MC.macrosFor(fd, g));
        ['calories', 'protein', 'carbs', 'fat'].forEach(key => {
          const el = document.getElementById(`srcv-${srcSid(mi, ii, vi)}-${k}-${key}`);
          if (el) el.value = c[key] || '';
        });
      }
    }
    patchSrcMeta(mi, ii, k, vi);
    nutriTouched();
  }
  function setChoiceMacro(mi, ii, k, key, val, vi) {
    const c = srcAt(mi, ii, k, vi);
    if (!c || c.base) return;
    c[key] = +val || 0; c.lock = true;
    patchSrcMeta(mi, ii, k, vi);
    nutriTouched();
  }
  /* ↺ — חזרה לחישוב האוטומטי */
  function unlockChoice(mi, ii, k, vi) {
    const item = srcItem(mi, ii, vi), c = srcAt(mi, ii, k, vi);
    if (!item || !c || c.base) return;
    const fd = srcFood(c.food);
    const nc = fd && MC.buildChoice(item, fd, itemRole(item), householdUnitsFor(fd.name), pluralFn());
    if (!nc) { srcSay(fd ? `אי אפשר לחשב את "${c.food}" לפי ${ROLE_LABEL[itemRole(item)]}` : `"${c.food}" לא במאגר · נשאר ידני`); return; }
    item.choices = item.choices.map(x => x === c ? nc : x);
    renderNutritionEditor(); nutriTouched();
  }

  /* ⭐ ראשי — המקור הופך לבסיס, והבסיס הקודם לאחד המקורות.
     הבסיס הקודם נשמר בדיוק בכמות שלו (בלי עיגול מחדש), ולכן שתי
     לחיצות מחזירות את המצב המקורי. הוא אינו ננעל: כשהמאמן ישנה את
     הכמות של הבסיס החדש, גם הוא יזוז איתו. */
  function makePrimary(mi, ii, k, vi) {
    if (!requireEdit()) return;
    const item = srcItem(mi, ii, vi), c = srcAt(mi, ii, k, vi);
    if (!item || !c || c.base) return;
    const role = itemRole(item);
    const g = MC.qtyGrams(item.quantity, qtyUnitsFor(item.food), pluralFn());
    const old = { food: item.food || '', quantity: item.quantity || '',
      calories: +item.calories || 0, protein: +item.protein || 0, carbs: +item.carbs || 0, fat: +item.fat || 0 };
    if (g) old.g = Math.round(g);
    item.choices = item.choices.map(x => x === c ? old : x);
    item.food = c.food; item.quantity = c.quantity;
    item.calories = +c.calories || 0; item.protein = +c.protein || 0;
    item.carbs = +c.carbs || 0; item.fat = +c.fat || 0;
    delete item._unit; delete item._qty; item._exp = false;
    item.role = role; item.eq = +item[role] || 0;
    renderNutritionEditor(); nutriTouched();
  }

  /* לפי איזה מאקרו משווים. נחוץ למזון שהמאקרו הדומיננטי שלו לא חד —
     ביצים, סלמון, חמאת בוטנים. */
  function setSrcRole(mi, ii, role, vi) {
    const item = srcItem(mi, ii, vi);
    if (!item || !MC.ROLES.includes(role)) return;
    item.role = role;
    item.eq = -1;   // מכריח חישוב מחדש של כל מה שלא נעול
    const before = MC.sources(item).filter(s => !s.base && !s.lock);
    const n = MC.syncChoices(item, srcLookup);
    renderNutritionEditor(); nutriTouched();
    const bad = before.length - n;
    if (bad > 0) srcSay(`${bad} מקורות לא מתאימים כמקור ${ROLE_LABEL[role]} · כדאי להסיר או לערוך אותם`);
  }

  /* ── העתקה והדבקה של רשימת מקורות ──
     רשימת החלבון של הצהריים מגיעה לערב בשתי לחיצות. בהדבקה כל כמות
     מחושבת מחדש לפי הבסיס של הפריט שאליו מדביקים. */
  let _srcClip = null;
  function copySources(mi, ii, vi) {
    const item = srcItem(mi, ii, vi);
    if (!item || !MC.hasChoices(item)) return;
    _srcClip = MC.sources(item).filter(s => !s.base).map(s => JSON.parse(JSON.stringify(s)));
    renderNutritionEditor();
    srcSay(`📋 ${_srcClip.length} מקורות הועתקו · אפשר להדביק בכל פריט`, 'ok');
  }
  function pasteSources(mi, ii, vi) {
    const item = srcItem(mi, ii, vi);
    if (!item || !_srcClip || !_srcClip.length || !requireEdit()) return;
    let added = 0, skipped = 0;
    for (const c of _srcClip) {
      let r;
      if (c.lock && !srcFood(c.food)) {
        /* מקור ידני שאינו במאגר עובר כמו שהוא */
        if (MC.sources(item).length >= MC.MAX_SOURCES || MC.sources(item).some(s => MC.norm(s.food) === MC.norm(c.food))) r = 'skip';
        else {
          if (!MC.hasChoices(item)) { item.role = itemRole(item); item.eq = +item[item.role] || 0; }
          item.choices = (item.choices || []).concat([JSON.parse(JSON.stringify(c))]); r = true;
        }
      } else r = addChoice(mi, ii, c.food, { quiet: true, noRender: true, noManual: true }, vi);
      if (r === true) added++; else skipped++;
    }
    item._altOpen = true;
    renderNutritionEditor(); nutriTouched();
    srcSay(`✓ הודבקו ${added} מקורות` + (skipped ? ` · ${skipped} דולגו (כפילות, כשרות או מקום)` : ''), skipped && !added ? 'err' : 'ok');
  }

  /* ── המרת חלופות ישנות ──
     item.alternatives הן שמות בלבד. כל שם שנמצא במאגר הופך למקור עם
     כמות שקולה (עד 3), ואז השדה הישן נמחק — פריט מחזיק שיטה אחת. */
  function convertItemLegacy(item, siblings) {
    const alts = (item && item.alternatives) || [];
    if (!alts.length) return { added: 0, dropped: 0 };
    const role = itemRole(item), kt = kosherFn();
    const skip = (siblings || []).indexOf(item);
    const had = MC.hasChoices(item);
    let added = 0, dropped = 0;
    for (const a of alts) {
      const nm = String((a && (a.name || a.food)) || '').trim();
      const fd = srcFood(nm) || (a && a.food_id ? (allFoodItems || []).find(f => f.id === a.food_id) : null);
      const c = fd && MC.buildChoice(item, fd, role, householdUnitsFor(fd.name), pluralFn());
      if (!c || MC.sources(item).length >= MC.MAX_SOURCES ||
          MC.sources(item).some(s => MC.norm(s.food) === MC.norm(c.food)) ||
          MC.kosherClash(siblings, c.food, kt, skip)) { dropped++; continue; }
      item.choices = (item.choices || []).concat([c]);
      added++;
    }
    if (added) { item.role = role; if (!had) item.eq = +item[role] || 0; }
    delete item.alternatives;
    return { added, dropped };
  }
  function convertLegacyAlts(mi, ii, vi) {
    if (!mcOk() || !requireEdit()) return;
    if (!foodPool().length) { srcSay('מאגר המזון עוד נטען · נסו שוב בעוד רגע'); return; }
    const item = srcItem(mi, ii, vi);
    if (!item) return;
    const r = convertItemLegacy(item, optItems(mi, vi));
    item._altOpen = true;
    renderNutritionEditor(); nutriTouched();
    srcSay(`✓ ${r.added} מקורות לבחירה` + (r.dropped ? ` · ${r.dropped} חלופות לא הומרו (לא במאגר, כפילות או כשרות)` : ''), r.added ? 'ok' : 'err');
  }
  function legacyItems() {
    const out = [];
    (nutritionPlan || []).forEach(m => {
      [m.items || [], ...((m.variants || []).map(v => v.items || []))].forEach(list =>
        list.forEach(it => { if (it && (it.alternatives || []).length && !MC.hasChoices(it)) out.push({ it, list }); }));
    });
    return out;
  }
  function convertAllLegacy() {
    if (!mcOk() || !requireEdit()) return;
    if (!foodPool().length) { srcSay('מאגר המזון עוד נטען · נסו שוב בעוד רגע'); return; }
    const todo = legacyItems();
    if (!todo.length) return;
    if (!confirm(`החלופות של ${todo.length} פריטים יהפכו למקורות לבחירת המתאמן, עם כמויות שקולות.` +
                 String.fromCharCode(10, 10) + 'להמשיך?')) return;
    let added = 0, dropped = 0;
    for (const { it, list } of todo) { const r = convertItemLegacy(it, list); added += r.added; dropped += r.dropped; }
    renderNutritionEditor(); nutriTouched();
    srcSay(`✓ ${added} מקורות לבחירה ב-${todo.length} פריטים` + (dropped ? ` · ${dropped} לא הומרו` : ''), 'ok');
  }

  /* ── צ'יפים: "הוסף מקור בלחיצה" ──
     שלוש לחיצות = קבוצת חלבון שלמה. הצ'יפ מוסיף מקור לפריט המוביל של
     המאקרו, והכמות שמוצגת עליו היא הכמות השקולה שתיכנס בפועל. מאקרו
     שאין לו פריט מוביל בארוחה — אין לו שורה. */
  const _srcChipMap = {};
  let _srcChipSeq = 0;
  /* הצעה (צ'יפ או רשימה ריקה) נשארת באותה משפחה של הבסיס — בשר/דג
     לבשר/דג, חלבי לחלבי, כמו בגשר של הסוכן — ובאותו מצב בישול: ליד
     אורז מבושל לא מציעים אורז "לפני בישול", שהכמות שלו נראית כמו טעות.
     הקלדה מפורשת של המאמן אינה מסוננת כך. */
  function srcSuggestable(lead, f, kt) {
    const own = kt ? kt(lead.food || '') : null;
    if (own && kt(f.name) !== own) return false;
    return !/לפני בישול/.test(f.name) || /לפני בישול/.test(lead.food || '');
  }
  /* ── השלמת מקורות לבחירה ──
     בכל ארוחה עם פריט חלבון, פחמימה או שומן המתאמן בוחר בכל אחד מהם. הסוכן
     לא תמיד מחזיר את שלוש הרשימות (בתפריט של 03/12 הפחמימה חזרה ריקה בכל
     הארוחות), ולכן מה שחסר משלימים כאן ממקורות מוכרים מהמאגר: כמות שקולה,
     אותה כשרות, מקור אחד מכל סוג כדי שהרשימה תהיה מגוונת. */
  const SRC_STAPLES = {
    protein: ['חזה עוף', 'שייטל', 'פרגית', 'טונה במים', 'סלמון', 'אמנון', 'חזה הודו', 'בשר בקר', 'ביצה', 'ביצים', 'קוטג', 'יוגורט', 'גבינה לבנה', 'מעדן חלבון', 'טופו'],
    carbs:   ['אורז לבן', 'אורז מלא', 'אורז בסמטי', 'פסטה', 'בטטה', 'תפוח אדמה', 'קוסקוס', 'בורגול', 'קינואה', 'כוסמת', 'לחם מלא', 'לחם', 'פיתה', 'פריכיות', 'קוואקר', 'שיבולת שועל', 'טורטיה', 'לחמני', 'קרקר'],
    fat:     ['שמן זית', 'טחינה', 'אבוקדו', 'שקדים', 'אגוזי מלך', 'חמאת בוטנים', 'קשיו', 'פיסטוק', 'אגוזי לוז'],
  };
  const SRC_STAPLE_BAN = /קפוא|ברוטב|רוטב|ממולא|מטוגן|צ['׳]יפס|אבקת|שוקולד|מתוק|גלידה|עוגה|ממרח|סלט|חציל|עגבני|קרמל|בננה|תות|וניל|בטעם|סלק/;
  /* שם של מוצר ממותג ("..., תנובה", "GO") יורד בדירוג: המתאמן צריך "יוגורט", לא טעם מסוים של מותג */
  const SRC_BRANDY = /,|GO|תנובה|שטראוס|יטבתה|טרה|דנונה|אסם|ברמן|אנג['׳]ל|מולר|יופלה/;
  /* פחמימה של בוקר (לחם, פיתה, שיבולת שועל) מוחלפת בפחמימה של בוקר, ותוספת
     מבושלת (אורז, פסטה, תפוח אדמה) בתוספת מבושלת — לא קינואה במקום קוואקר */
  const CARB_FAMILY = { bread: ['לחם', 'פיתה', 'פריכיות', 'קוואקר', 'שיבולת שועל', 'טורטיה', 'לחמני', 'קרקר'],
                        side:  ['אורז', 'פסטה', 'בטטה', 'תפוח אדמה', 'קוסקוס', 'בורגול', 'קינואה', 'כוסמת'] };
  const carbFamilyOf = name => Object.keys(CARB_FAMILY).find(k => CARB_FAMILY[k].some(w => String(name || '').includes(w))) || null;
  const COOKED = /מבושל|לאחר בישול|אחרי בישול/, RAW = /לפני בישול|טרי/;
  /* כל אופציה של הארוחה היא רשימת items משלה, וכל אחת מקבלת קבוצות משלה:
     אופציה 2 בלי מקורות נראתה למאמן כאילו הבחירה "נעלמה". */
  function topUpChoices(meals, total) {
    let added = 0;
    for (const meal of meals || []) {
      if (meal && meal.mode === 'fixed') continue;   // ארוחה קבועה: בלי בחירת מקור
      for (const items of [meal.items || [], ...((meal.variants || []).map(v => v.items || []))]) added += topUpItems(items, total);
    }
    return added;
  }
  function topUpItems(items, total) {
    if (!mcOk()) return 0;
    const want = Math.min(MC.MAX_SOURCES, Math.max(0, +total || 0));
    if (want < 2) return 0;
    const kt = kosherFn();
    const pool = foodPool().filter(f => f && f.name && +f.calories > 0 && !SRC_STAPLE_BAN.test(f.name));
    let added = 0;
    {
      for (const role of MC.ROLES) {
        const li = MC.leadItemIdx(items, role);
        if (li < 0) continue;
        const lead = items[li];
        if (MC.sources(lead).length >= want) continue;
        const kwOf = name => SRC_STAPLES[role].find(w => MC.norm(name).startsWith(MC.norm(w)));
        const used = new Set(MC.sources(lead).map(s => MC.norm(s.food)));
        const usedKw = new Set(MC.sources(lead).map(s => kwOf(s.food)).filter(Boolean));
        const leadRaw = /לפני בישול/.test(lead.food || '');
        const cands = pool
          .map(f => ({ f, kw: kwOf(f.name) }))
          .filter(({ f, kw }) => kw && !usedKw.has(kw) && !used.has(MC.norm(f.name)) &&
            foodFitsRole(f, role) && srcSuggestable(lead, f, kt) &&
            !(leadRaw && /מבושל/.test(f.name)) &&
            !MC.kosherClash(items, f.name, kt, li))
          .filter(({ f }) => role !== 'carbs' || !carbFamilyOf(lead.food) || carbFamilyOf(f.name) === carbFamilyOf(lead.food))
          .map(x => Object.assign(x, { s: (typeof macroScore === 'function' ? macroScore(lead, x.f) : 0.5)
            + ((COOKED.test(lead.food || '') && COOKED.test(x.f.name)) || (RAW.test(lead.food || '') && RAW.test(x.f.name)) ? 0.12 : 0)
            - (SRC_BRANDY.test(x.f.name) ? 0.2 : 0) - x.f.name.length * 0.003
            + (SRC_STAPLES[role].length - SRC_STAPLES[role].indexOf(x.kw)) / SRC_STAPLES[role].length * 0.08 }))
          .sort((a, b) => b.s - a.s || a.f.name.length - b.f.name.length);
        for (const { f, kw } of cands) {
          if (MC.sources(lead).length >= want) break;
          if (usedKw.has(kw)) continue;
          const c = MC.buildChoice(lead, f, role, householdUnitsFor(f.name), pluralFn());
          if (!c) continue;
          if (!MC.hasChoices(lead)) lead.eq = +lead[role] || 0;
          lead.role = role;
          lead.choices = (lead.choices || []).concat([c]);
          usedKw.add(kw); added++;
        }
      }
    }
    return added;
  }
  /* הכפתור בראש העורך: משלים תפריט קיים בלי לבנות אותו מחדש */
  function fillAllChoices() {
    if (typeof requireEdit === 'function' && !requireEdit()) return;
    const n = topUpChoices(nutritionPlan, 3);
    if (!n) { toast('בכל הארוחות כבר יש מקורות לבחירה בחלבון, בפחמימה ובשומן', 'ok'); return; }
    renderNutritionEditor(); nutriTouched();
    toast(`נוספו ${n} מקורות לבחירה ✓`, 'ok');
  }
  function srcChipsRow(mi, role, label) {
    const items = (nutritionPlan[mi] || {}).items || [];
    const li = MC.leadItemIdx(items, role);
    if (li < 0) return '';
    const lead = items[li];
    if (MC.sources(lead).length >= MC.MAX_SOURCES) return '';
    const have = new Set(MC.sources(lead).map(s => MC.norm(s.food)));
    const kt = kosherFn();
    const thr = { protein: 10, carbs: 20, fat: 10 }[role];
    const chips = foodPool()
      .filter(f => f && f.name && +f.calories > 0 && (+f[role] || 0) > thr && foodFitsRole(f, role) && !have.has(MC.norm(f.name)) &&
                   srcSuggestable(lead, f, kt) && !MC.kosherClash(items, f.name, kt, li))
      .map(f => ({ f, s: typeof macroScore === 'function' ? macroScore(lead, f) : 0.5 }))
      .filter(x => x.s > 0.35)
      .sort((a, b) => b.s - a.s)
      .slice(0, 5)
      .map(({ f }) => {
        const c = MC.buildChoice(lead, f, role, householdUnitsFor(f.name), pluralFn());
        if (!c) return '';
        const key = 's' + (++_srcChipSeq);
        _srcChipMap[key] = { mi, ii: li, name: f.name };
        return `<span class="alt-pill" onclick="addChoiceFromChipKey('${key}')" title="מוסיף מקור ל${esc(lead.food)}">${esc(f.name)}<span style="pointer-events:none;color:var(--orange);font-size:0.72rem;"> · ${esc(c.quantity)}</span></span>`;
      }).join('');
    if (!chips) return '';
    return `<div class="meal-alts-row"><span class="alt-label" style="color:${SRC_COL[role]};">${label}:</span><span>${chips}</span></div>`;
  }
  function addChoiceFromChipKey(key) {
    const p = _srcChipMap[key];
    if (!p) return;
    if (addChoice(p.mi, p.ii, p.name) === true) srcSay('✓ ' + p.name + ' נוסף למקורות', 'ok');
  }
  /* צ'יפ מהקוד הישן של הפאנלים (addAltFromChip) מגיע לכאן */
  function addChoiceFromChip(mi, foodName, role) {
    const li = MC.leadItemIdx((nutritionPlan[mi] || {}).items || [], role);
    if (li < 0) { srcSay(`אין בארוחה מקור ${ROLE_LABEL[role] || ''} להוסיף לו`); return; }
    addChoice(mi, li, foodName);
  }

  /* ── חיפוש מקור ── רשימה נפתחת מתחת לשדה, כמו בחלופות. ריק = מקורות
     אמיתיים של המאקרו לפי דמיון לבסיס; עם טקסט = כל מה שמכיל אותו. */
  function showSrcSugg(input, mi, ii, vi) {
    const drop = document.getElementById(`src-sugg-${srcSid(mi, ii, vi)}`);
    const item = srcItem(mi, ii, vi);
    if (!drop || !item || !mcOk()) return;
    const raw = input.value;
    /* כמה שמות עם "/" — אין רשימה, אנטר מוסיף את כולם */
    if (/[\/,]|\sאו\s/.test(raw)) { drop.style.display = 'none'; return; }
    const q = MC.norm(raw), role = itemRole(item), kt = kosherFn();
    const items = optItems(mi, vi);
    const have = new Set(MC.sources(item).map(s => MC.norm(s.food)));
    const sc = f => (typeof macroScore === 'function' ? macroScore(item, f) : 0);
    let list = foodPool().filter(f => f && f.name && +f.calories > 0 && !have.has(MC.norm(f.name)));
    list = q ? list.filter(f => MC.norm(f.name).includes(q))
             : list.filter(f => foodFitsRole(f, role) && srcSuggestable(item, f, kt) &&
                                !MC.kosherClash(items, f.name, kt, ii) && sc(f) > 0.35);
    list = list.map(f => ({ f, s: sc(f) })).sort((a, b) => b.s - a.s).slice(0, q ? 40 : 12);
    if (!list.length) { drop.style.display = 'none'; return; }
    drop.innerHTML = '';
    drop.style.display = 'block';
    for (const { f } of list) {
      const c = MC.buildChoice(item, f, role, householdUnitsFor(f.name), pluralFn());
      const clash = MC.kosherClash(items, f.name, kt, ii);
      const el = document.createElement('div');
      el.className = 'src-sugg-row';
      el.innerHTML = `<span style="flex:1;font-weight:700;">${esc(f.name)}</span>` +
        (clash ? '<span style="color:#f0a24b;font-size:0.7rem;">כשרות</span>' : '') +
        (c ? `<span style="color:var(--orange);font-size:0.75rem;font-weight:700;">${esc(c.quantity)}</span>`
           : `<span style="color:#666;font-size:0.7rem;">לא מקור ${ROLE_LABEL[role]}</span>`);
      el.onmousedown = () => { hideSrcSugg(); addChoice(mi, ii, f.name, undefined, vi); };
      drop.appendChild(el);
    }
  }
  function hideSrcSugg() {
    document.querySelectorAll('[id^="src-sugg-"]').forEach(el => { el.style.display = 'none'; el.innerHTML = ''; });
  }

  /* הפרש הקלוריות והשומן מול המקור הראשון. רק המאקרו של הקבוצה
     משתווה, ולכן שניצל במקום חזה עוף מביא קלוריות — וזה מוצג כאן ולא
     מוסתר: כתום מעל 10%, אדום מעל 20%. מקור עם פחות קלוריות מוצג
     באפור — הוא לא אזהרה, רק מידע. */
  function srcDeltaHtml(base, c) {
    const dk = Math.round((+c.calories || 0) - (+base.calories || 0));
    const df = srcR1((+c.fat || 0) - (+base.fat || 0));
    if (Math.abs(dk) < 5 && Math.abs(df) < 2) return '';
    const pct = base.calories ? dk / base.calories : 0;
    const col = pct > 0.2 ? '#f87171' : pct > 0.1 ? '#f0a24b' : '#8a8f95';
    return `<span style="color:${col};font-weight:800;"><span dir="ltr">${dk > 0 ? '+' : ''}${dk}</span> קל׳` +
      (Math.abs(df) >= 2 ? ` · <span dir="ltr">${df > 0 ? '+' : ''}${df}</span> ג׳ שומן` : '') + ' מול הראשי</span>';
  }
  function srcMetaHtml(mi, ii, k, base, c) {
    const warn = (+c.g || 0) > 600 || (base.calories && (+c.calories || 0) > 1.6 * base.calories)
      ? '<span title="כמות גדולה במיוחד מול המקור הראשון · כדאי לבדוק">⚠️</span>' : '';
    return `${warn}${c.lock ? '<span title="הוקלד ידנית · לא מחושב מחדש כשהבסיס משתנה">🔒</span>' : ''}${srcDeltaHtml(base, c)}`;
  }
  /* ↺ מופיע רק על מקור נעול — חזרה לכמות המחושבת */
  const srcUnlockHtml = (mi, ii, k, c, vi) => c.lock
    ? `<button class="src-btn" onclick="unlockChoice(${mi},${ii},${k}${srcVa(vi)})" title="חזרה לכמות המחושבת">↺</button>` : '';
  function patchSrcMeta(mi, ii, k, vi) {
    const sid = srcSid(mi, ii, vi);
    const el = document.getElementById(`srcmeta-${sid}-${k}`);
    const item = srcItem(mi, ii, vi), c = srcAt(mi, ii, k, vi);
    if (el && item && c) el.innerHTML = srcMetaHtml(mi, ii, k, MC.sources(item)[0], c);
    const un = document.getElementById(`srcun-${sid}-${k}`);
    if (un && c) un.innerHTML = srcUnlockHtml(mi, ii, k, c, vi);
  }

  function ensureSrcCss() {
    if (document.getElementById('src-panel-css')) return;
    const s = document.createElement('style');
    s.id = 'src-panel-css';
    s.textContent =
      '.src-box{background:rgba(255,107,0,0.04);border:1px solid rgba(255,107,0,0.3);border-radius:10px;padding:10px 11px;margin-top:5px;}' +
      '.src-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}' +
      '.src-title{font-size:0.8rem;font-weight:800;color:var(--orange);}' +
      '.src-role{margin-inline-start:auto;display:flex;align-items:center;gap:5px;font-size:0.7rem;color:#999;}' +
      '.src-role select{padding:3px 6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.16);border-radius:6px;color:#fff;font-family:\'Heebo\',sans-serif;font-size:0.72rem;cursor:pointer;}' +
      '.src-sub{font-size:0.7rem;color:#8a8f95;margin:4px 0 8px;line-height:1.45;}' +
      '.src-row{padding:7px 9px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);margin-bottom:6px;}' +
      '.src-row.base{border-color:rgba(255,215,0,0.3);background:rgba(255,215,0,0.04);}' +
      '.src-r1{display:flex;align-items:center;gap:6px;min-width:0;}' +
      '.src-n{flex:none;font-size:0.95rem;line-height:1;color:var(--orange);}' +
      '.src-name{flex:1;min-width:0;font-size:0.82rem;font-weight:700;color:#eee;line-height:1.3;overflow-wrap:anywhere;}' +
      '.src-meta{display:flex;align-items:center;flex-wrap:wrap;gap:5px;font-size:0.7rem;margin-top:3px;padding-inline-start:22px;}' +
      '.src-meta:empty{display:none;}' +
      '.src-btn{flex:none;padding:2px 7px;min-height:24px;border-radius:6px;border:1px solid rgba(255,255,255,0.14);background:rgba(255,255,255,0.04);color:#bbb;cursor:pointer;font-size:0.72rem;font-family:\'Heebo\',sans-serif;}' +
      '.src-btn:hover{border-color:rgba(255,107,0,0.5);color:#fff;}' +
      '.src-btn.x{border-color:rgba(255,70,70,0.35);color:#ff7070;background:rgba(255,70,70,0.08);}' +
      '.src-tag{flex:none;font-size:0.64rem;font-weight:800;padding:1px 8px;border-radius:99px;color:var(--gold);border:1px solid rgba(255,215,0,0.4);}' +
      '.src-base-line{font-size:0.72rem;color:#aaa;margin-top:4px;}' +
      '.src-r2{display:flex;align-items:flex-end;gap:5px;flex-wrap:wrap;margin-top:6px;}' +
      '.src-r2 input{padding:5px 6px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.12);border-radius:6px;color:#fff;font-family:\'Heebo\',sans-serif;font-size:0.76rem;outline:none;text-align:center;}' +
      '.src-r2 input:focus{border-color:rgba(255,107,0,0.5);}' +
      '.src-r2 .q{flex:1 1 130px;min-width:0;text-align:right;}' +
      '.src-r2 label{display:flex;flex-direction:column;align-items:center;gap:1px;font-size:0.58rem;font-weight:800;color:#888;}' +
      '.src-r2 label.on{color:var(--orange);}' +
      '.src-r2 label input{width:54px;}' +
      '.src-add{position:relative;margin-top:2px;}' +
      '.src-add input{width:100%;padding:7px 10px;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.14);border-radius:6px;color:#fff;font-family:\'Heebo\',sans-serif;font-size:0.8rem;outline:none;}' +
      '.src-add input:focus{border-color:rgba(255,107,0,0.5);}' +
      '.src-sugg{display:none;position:absolute;top:calc(100% + 2px);right:0;left:0;background:#1e1e1e;border:1px solid rgba(255,107,0,0.35);border-radius:8px;z-index:700;max-height:320px;overflow-y:auto;box-shadow:0 6px 20px rgba(0,0,0,0.7);}' +
      '.src-sugg-row{display:flex;align-items:center;gap:8px;padding:8px 12px;cursor:pointer;font-size:0.8rem;color:#fff;border-bottom:1px solid rgba(255,255,255,0.04);}' +
      '.src-sugg-row:hover{background:rgba(255,107,0,0.08);}' +
      '.src-foot{display:flex;gap:6px;flex-wrap:wrap;margin-top:7px;}' +
      '.src-full{font-size:0.72rem;color:#8a8f95;padding:4px 0;}' +
      /* סוג הארוחה ופס הטווחים של ארוחה גמישה — בצבע המאמן */
      '.meal-mode{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 10px;}' +
      '.mm-seg{display:inline-flex;border:1px solid rgba(255,255,255,0.14);border-radius:9px;overflow:hidden;}' +
      '.mm-seg button{padding:6px 13px;min-height:32px;background:rgba(255,255,255,0.03);border:0;border-inline-start:1px solid rgba(255,255,255,0.1);color:#aaa;font-family:\'Heebo\',sans-serif;font-size:0.76rem;font-weight:800;cursor:pointer;}' +
      '.mm-seg button:first-child{border-inline-start:0;}' +
      '.mm-seg button.on{background:rgba(var(--orange-rgb,255,107,0),0.16);color:var(--orange);}' +
      '.mm-hint{font-size:0.7rem;color:#8a8f95;}' +
      '.fx-strip{border:1px solid rgba(var(--orange-rgb,255,107,0),0.35);background:rgba(var(--orange-rgb,255,107,0),0.04);border-radius:10px;padding:9px 11px;margin:0 0 10px;}' +
      '.fx-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:7px;}' +
      '.fx-title{font-size:0.8rem;font-weight:800;color:var(--orange);}' +
      '.fx-unit{margin-inline-start:auto;display:inline-flex;border:1px solid rgba(255,255,255,0.14);border-radius:8px;overflow:hidden;}' +
      '.fx-unit button{padding:4px 10px;min-height:28px;background:transparent;border:0;color:#999;font-family:\'Heebo\',sans-serif;font-size:0.72rem;font-weight:800;cursor:pointer;}' +
      '.fx-unit button.on{background:rgba(var(--orange-rgb,255,107,0),0.16);color:var(--orange);}' +
      '.fx-r{display:flex;align-items:center;gap:6px;margin:0 0 6px;flex-wrap:wrap;}' +
      '.fx-l{min-width:52px;font-size:0.76rem;font-weight:800;color:#ccc;}' +
      '.fx-r input{width:58px;padding:6px 6px;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.14);border-radius:7px;color:#fff;font-family:\'Heebo\',sans-serif;font-size:0.82rem;text-align:center;outline:none;}' +
      '.fx-r input:focus{border-color:var(--orange);}' +
      '.fx-dash,.fx-u{font-size:0.74rem;color:#999;}' +
      '.fx-tol{min-width:0;margin-inline-start:8px;}' +
      '.fx-quick{padding-bottom:6px;border-bottom:1px dashed rgba(255,255,255,0.1);}' +
      '.fx-calc{font-size:0.72rem;color:#9a9fa5;}' +
      '.fx-calc b{color:#e8eaed;}' +
      '.fx-note{font-size:0.74rem;color:#9a9fa5;margin:2px 0 6px;}' +
      '.fx-note.warn,.fx-a.warn{color:#f0b429;}' +
      '.fx-moved{margin:2px 0 6px;border-color:rgba(240,180,41,0.5);color:#f0b429;}' +
      '.fx-audit{margin-top:4px;font-size:0.74rem;}' +
      '.fx-a{font-weight:800;color:#9a9fa5;}' +
      '.fx-a.ok{color:#4ade80;}' +
      '.fx-bad{margin:5px 0 0;padding-inline-start:18px;color:#e8c27a;font-size:0.72rem;line-height:1.55;}' +
      '.fx-tip{font-size:0.7rem;color:#8a8f95;margin-top:4px;}' +
      '.fx-day{margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,0.07);font-size:0.74rem;color:#bbb;}' +
      '.item-row input.fx-ro{opacity:0.75;background:rgba(var(--orange-rgb,255,107,0),0.06)!important;cursor:default;}' +
      /* בטלפון: הכמות בשורה משלה, וארבעת הערכים בשורה אחת מתחתיה */
      '@media (max-width:768px){.src-r2 .q{flex:1 1 100%;}.src-r2 label{flex:1 1 0;min-width:0;}.src-r2 label input{width:100%;}}';
    document.head.appendChild(s);
  }

  /* תוכן הפאנל. יושב בתוך srcbox-mi-ii כדי שהסנכרון יחליף רק אותו,
     והשדה שהמאמן מקליד בו בשורת הבסיס לא יאבד פוקוס. */
  function srcBoxInner(mi, ii, vi) {
    const item = srcItem(mi, ii, vi);
    if (!item) return '';
    const sid = srcSid(mi, ii, vi), va = srcVa(vi);
    const role = itemRole(item);
    const srcs = MC.sources(item), base = srcs[0];
    const full = srcs.length >= MC.MAX_SOURCES;
    const roleSel = `<select onchange="setSrcRole(${mi},${ii},this.value${va})" title="המקורות מחושבים כך שייתנו את אותה כמות מהמאקרו הזה">` +
      MC.ROLES.map(r => `<option value="${r}" ${r === role ? 'selected' : ''}>${ROLE_LABEL[r]}</option>`).join('') + '</select>';
    const fmt = v => srcR1(v);
    const rows = srcs.map((s, k) => {
      if (k === 0) return `<div class="src-row base">
          <div class="src-r1"><span class="src-n">${SRC_NUM[0]}</span><span class="src-name">${esc(s.food)}</span><span class="src-tag">ראשי</span></div>
          <div class="src-base-line">${esc(s.quantity || '')} · ${Math.round(s.calories)} קל׳ · ${ROLE_LABEL[role]} ${fmt(s[role])}</div>
        </div>`;
      const cell = (key, lbl) => `<label class="${key === role ? 'on' : ''}">${lbl}<input type="number" id="srcv-${sid}-${k}-${key}" value="${s[key] || ''}" oninput="setChoiceMacro(${mi},${ii},${k},'${key}',this.value${va})"/></label>`;
      return `<div class="src-row">
          <div class="src-r1">
            <span class="src-n">${SRC_NUM[k] || (k + 1)}</span>
            <span class="src-name" title="${esc(s.food)}">${esc(s.food)}</span>
            <span id="srcun-${sid}-${k}">${srcUnlockHtml(mi, ii, k, s, vi)}</span>
            <button class="src-btn" onclick="makePrimary(${mi},${ii},${k}${va})" title="הפוך למקור הראשי">⭐</button>
            <button class="src-btn x" onclick="removeChoice(${mi},${ii},${k}${va})" title="הסר מקור">✕</button>
          </div>
          <div class="src-meta" id="srcmeta-${sid}-${k}">${srcMetaHtml(mi, ii, k, base, s)}</div>
          <div class="src-r2">
            <input class="q" value="${esc(s.quantity || '')}" placeholder="כמות, למשל 150 גרם" oninput="setChoiceQty(${mi},${ii},${k},this.value${va})"/>
            ${cell('calories', 'קל׳')}${cell('protein', 'חלבון')}${cell('carbs', 'פחמימה')}${cell('fat', 'שומן')}
          </div>
        </div>`;
    }).join('');
    const add = full ? '<div class="src-full">4 מקורות · זה המקסימום</div>' : `
      <div class="src-add">
        <input type="text" id="src-inp-${sid}" autocomplete="off" placeholder="הוסף מקור: חיפוש, או כמה יחד עם / ואנטר"
          oninput="showSrcSugg(this,${mi},${ii}${va})" onfocus="showSrcSugg(this,${mi},${ii}${va})" onblur="setTimeout(hideSrcSugg,160)"
          onkeydown="if(event.key==='Enter'){event.preventDefault();hideSrcSugg();addChoicesFromText(${mi},${ii},this.value${va});}"/>
        <div class="src-sugg" id="src-sugg-${sid}"></div>
      </div>`;
    const foot = (srcs.length > 1 ? `<button class="src-btn" onclick="copySources(${mi},${ii}${va})">📋 העתק מקורות</button>` : '') +
      (_srcClip && _srcClip.length && !full ? `<button class="src-btn" onclick="pasteSources(${mi},${ii}${va})">📥 הדבק ${_srcClip.length} מקורות</button>` : '');
    return `<div class="src-head">
        <span class="src-title">🔀 מקורות לבחירת המתאמן (${srcs.length}/${MC.MAX_SOURCES})</span>
        <span class="src-role">שווה ערך לפי ${roleSel}</span>
      </div>
      <div class="src-sub">${noVi(vi) && isFlexMeal(nutritionPlan[mi])
        ? 'ארוחה גמישה: הכמות של כל מקור נקבעת לפי הצירוף שהמתאמן בוחר, כך שהארוחה נשארת בטווחים. הכמות כאן היא שווה הערך, לגרסה ישנה של האפליקציה.'
        : srcs.length > 1
        ? `המתאמן בוחר אחד. הכמויות מחושבות לאותה כמות ${ROLE_LABEL[role]}, וההפרש בקלוריות מוצג ליד כל מקור.`
        : `מוסיפים 1–3 מקורות, והמתאמן בוחר אחד מהם בכל פעם. הכמות מחושבת לאותה כמות ${ROLE_LABEL[role]}.`}</div>
      ${rows}${add}${foot ? `<div class="src-foot">${foot}</div>` : ''}`;
  }
  function srcPanelHtml(mi, ii, vi) {
    return `<div class="src-box" id="srcbox-${srcSid(mi, ii, vi)}">${srcBoxInner(mi, ii, vi)}</div>`;
  }
  function refreshSrcBox(mi, ii, vi) {
    const el = document.getElementById(`srcbox-${srcSid(mi, ii, vi)}`);
    if (el) el.innerHTML = srcBoxInner(mi, ii, vi);
  }

  /* נקרא מ-nutriTouched בכל עריכה: מקור שהבסיס שלו זז נבנה מחדש.
     זול — פריט בלי מקורות יוצא מיד, ופריט שהבסיס שלו לא זז לא נוגעים
     בו. גם פריטים באופציות המלאות, שהעתיקו את המקורות מהבסיס. */
  function syncAllChoices() {
    if (!mcOk() || !Array.isArray(nutritionPlan)) return;
    nutritionPlan.forEach((m, mi) => {
      (m.items || []).forEach((it, ii) => { if (MC.syncChoices(it, srcLookup) > 0) refreshSrcBox(mi, ii); });
      (m.variants || []).forEach((v, vi) => (v.items || []).forEach((it, ii) => { if (MC.syncChoices(it, srcLookup) > 0) refreshSrcBox(mi, ii, vi); }));
    });
  }

  /* ═══ 🎯 ארוחה גמישה וארוחה קבועה — צד המאמן ═══
     לכל ארוחה שלושה סוגים (meal.mode):
       בלי mode — רגילה, כמו היום: מקורות שקולים ועד 3 אופציות מלאות.
       'flex'   — גמישה: טווח לכל מאקרו (meal.flex.t) ורשימת מקורות לכל שורה.
                  המתאמן משלב, והגרמים מחושבים לכל צירוף (MC.flexSolve).
       'fixed'  — קבועה: ארוחה אחת או שתיים שלמות, בלי בחירת מקורות.
     הטווחים נשמרים בגרמים. % מהיום הוא רק דרך להקליד אותם: היעדים היומיים
     נכתבים מחדש מסכומי התפריט (syncMenuToClientTargets), ולכן חישוב בזמן
     הצגה היה מעגלי. flex.base זוכר מול אילו יעדים חושב ה-%. */
  const isFlexMeal = m => mcOk() && typeof MC.isFlex === 'function' && MC.isFlex(m);
  const MODE_LABEL = [['', 'רגילה'], ['flex', 'גמישה'], ['fixed', 'קבועה']];
  /* היעדים היומיים מהכרטיס שעל המסך */
  function flexDaily() {
    const v = id => parseInt((document.getElementById(id) || {}).value, 10) || 0;
    return { protein: v('e-prot'), carbs: v('e-carb'), fat: v('e-fat') };
  }
  function flexLeadIdx(meal) {
    return isFlexMeal(meal) ? MC.flexRows(meal).rows.map(r => r.ii) : [];
  }

  function setMealMode(mi, mode) {
    if (!mcOk() || !requireEdit()) return;
    const m = nutritionPlan[mi];
    if (!m || (m.mode || '') === mode) return;
    if (mode === 'flex') {
      if (!MC.ROLES.some(r => MC.leadItemIdx(m.items || [], r) >= 0)) {
        srcSay('אין בארוחה מקור חלבון, פחמימה או שומן שאפשר לבנות ממנו שורה'); return;
      }
      if ((m.variants || []).length && !confirm('בארוחה גמישה אין אופציות מלאות: המתאמן משלב מקורות בכל שורה.' + String.fromCharCode(10, 10) +
          'להפוך את האופציות לאריחים? המזון של כל אופציה ייכנס כמקור לשורה שלו (עד 4 בשורה).')) return;
      if (m.mode === 'fixed') delete m.mode;
      MC.flexFromMeal(m, 12, srcLookup, kosherFn());
      renderNutritionEditor(); nutriTouched();
      srcSay('✓ הארוחה גמישה · הטווחים מכסים את כל הצירופים', 'ok');
      return;
    }
    if (mode === 'fixed') {
      if ((m.variants || []).length > 1) { srcSay('ארוחה קבועה: עד 2 אופציות. הסר אופציה כדי להמשיך'); return; }
      const lists = [m.items || [], ...((m.variants || []).map(v => v.items || []))];
      const withSrc = lists.some(l => l.some(it => MC.hasChoices(it)));
      if (withSrc && !confirm('בארוחה קבועה אין בחירת מקורות. להסיר את המקורות מהארוחה?')) return;
      lists.forEach(l => l.forEach(it => { delete it.choices; delete it.eq; it._altOpen = false; }));
      delete m.flex; m.mode = 'fixed';
      renderNutritionEditor(); nutriTouched();
      return;
    }
    /* חזרה לרגילה: המקורות נשארים, ומעכשיו הם שקולים כמו היום */
    delete m.mode; delete m.flex;
    renderNutritionEditor(); nutriTouched();
  }

  /* כל שינוי בארוחה גמישה: הצירוף של המקור הראשון נכתב לפריטים המובילים
     (זה מה שהסכומים, היעדים וגרסה ישנה של האפליקציה רואים), והשדות על
     המסך מתעדכנים בלי לצייר מחדש — כדי שהסמן לא יברח מהשדה. */
  function syncFlexMeals() {
    if (!mcOk() || typeof MC.flexApplyDefault !== 'function') return;
    let any = false;
    (nutritionPlan || []).forEach((m, mi) => {
      if (!isFlexMeal(m)) return;
      any = true;
      MC.flexApplyDefault(m, srcLookup);
      flexLeadIdx(m).forEach(ii => {
        const it = m.items[ii], row = document.getElementById(`item-${mi}-${ii}`);
        if (row) {
          const ins = row.querySelectorAll('input');
          [['quantity', 1], ['calories', 2], ['protein', 3], ['carbs', 4], ['fat', 5]].forEach(([k, i]) => {
            if (ins[i] && document.activeElement !== ins[i]) ins[i].value = it[k] || (k === 'quantity' ? '' : '');
          });
        }
        refreshSrcBox(mi, ii);
      });
    });
    if (any) scheduleFlexAudit();
  }

  function setFlexRange(mi, role, edge, val) {
    const m = nutritionPlan[mi];
    if (!isFlexMeal(m) || !MC.ROLES.includes(role)) return;
    /* ההקלדה משנה את הבסיס; מעליו הטווח מתרחב לבד עד שכל הצירופים נכנסים */
    const t = typeof MC.flexBase === 'function' ? MC.flexBase(m) : m.flex.t;
    const cur = Array.isArray(t[role]) ? t[role].slice() : [0, 0];
    const raw = String(val || '').trim(), n = Math.max(0, Math.round(+raw * 10) / 10);
    if (!raw) { delete t[role]; }
    else {
      cur[edge] = n;
      if (!cur[1 - edge]) cur[1 - edge] = n;
      if (cur[0] > cur[1]) cur.reverse();
      t[role] = cur;
    }
    m.flex.t = t; delete m.flex.fit;   // היעד החדש הוא הבסיס, והטווחים מחושבים ממנו
    delete m.flex.split;   // הקלדה בגרמים מבטלת את ה-% שממנו חושבו
    MC.flexApplyDefault(m, srcLookup);
    renderNutritionEditor(); nutriTouched();
  }
  /* גרמים ↔ % מהיום. במעבר ל-% האחוזים מחושבים מהטווחים הקיימים */
  function setFlexUnit(mi, unit) {
    const m = nutritionPlan[mi];
    if (!isFlexMeal(m)) return;
    if (unit === 'pct') {
      const d = flexDaily(), split = {}, base = typeof MC.flexBase === 'function' ? MC.flexBase(m) : m.flex.t;
      MC.ROLES.forEach(r => { const t = base[r]; if (Array.isArray(t) && d[r]) split[r] = Math.round((t[0] + t[1]) / 2 / d[r] * 100); });
      m.flex.split = split; m.flex.base = d;
    } else { delete m.flex.split; delete m.flex.base; }
    renderNutritionEditor(); nutriTouched();
  }
  /* role = 'all' ממלא את שלושת המאקרו (שדה מהיר), 'tol' = הרוחב ± */
  function setFlexPct(mi, role, val) {
    const m = nutritionPlan[mi];
    if (!isFlexMeal(m)) return;
    const f = m.flex, n = Math.max(0, Math.min(100, Math.round(+val * 10) / 10 || 0));
    f.split = f.split || {};
    if (role === 'tol') f.tol = Math.max(0, Math.min(40, Math.round(+val) || 0));
    else if (role === 'all') MC.flexRows(m).rows.forEach(r => { f.split[r.role] = n; });
    else if (n) f.split[role] = n; else delete f.split[role];
    flexApplyPct(m);
    renderNutritionEditor(); nutriTouched();
  }
  function flexApplyPct(m) {
    const d = flexDaily();
    m.flex.base = d;
    m.flex.t = MC.flexTargets(m.flex.split || {}, d, m.flex.tol);
    MC.flexApplyDefault(m, srcLookup);
  }
  /* היעדים בכרטיס זזו מאז שה-% חושב (יותר מ-3%) */
  function flexBaseMoved(m) {
    const f = m.flex || {}, b = f.base || {}, d = flexDaily();
    return !!f.split && Object.keys(f.split).some(r => (+b[r] || 0) && Math.abs((d[r] || 0) - b[r]) / b[r] > 0.03);
  }
  function refreshFlexPct(mi) {
    const m = nutritionPlan[mi];
    if (!isFlexMeal(m) || !m.flex.split) return;
    flexApplyPct(m);
    renderNutritionEditor(); nutriTouched();
    srcSay('✓ הטווחים עודכנו לפי היעדים היומיים', 'ok');
  }

  /* הכפתור בראש העורך: כל ארוחה רגילה עם שני מקורות מובילים לפחות הופכת
     לגמישה בלחיצה אחת. ארוחות עם אופציות — שאלה אחת לכולן. */
  function convertMenuToFlex() {
    if (!mcOk() || !requireEdit()) return;
    const cand = nutritionPlan.filter(m => !m.mode && MC.ROLES.filter(r => MC.leadItemIdx(m.items || [], r) >= 0).length >= 2);
    if (!cand.length) { srcSay('אין ארוחות רגילות עם שני מקורות לפחות (חלבון, פחמימה או שומן) להפוך', 'ok'); return; }
    const withOpts = cand.filter(m => (m.variants || []).length);
    let ok = true;
    if (withOpts.length) ok = confirm(`${cand.length} ארוחות יהפכו לגמישות. ב-${withOpts.length} מהן יש אופציות מלאות.` + String.fromCharCode(10, 10) +
      'להפוך את האופציות לאריחים? (ביטול: הארוחות עם האופציות יישארו רגילות)');
    let n = 0;
    cand.forEach(m => { if ((m.variants || []).length && !ok) return; MC.flexFromMeal(m, 12, srcLookup, kosherFn()); n++; });
    renderNutritionEditor(); nutriTouched();
    srcSay(`✓ ${n} ארוחות גמישות · הטווחים מכסים את כל הצירופים`, 'ok');
  }

  /* ── בדיקת הצירופים ── 300ms אחרי שינוי: כל הצירופים של כל ארוחה גמישה
     (עד 64), ומה שלא נכנס בטווחים מוצג למאמן לפני שהמתאמן נתקל בו. */
  let _flexAuditTimer = null;
  function scheduleFlexAudit() {
    clearTimeout(_flexAuditTimer);
    _flexAuditTimer = setTimeout(runFlexAudit, 300);
  }
  function flexAuditHtml(meal) {
    const a = MC.flexAudit(meal);
    if (!a.n) return '';
    if (!Object.keys(a.t || {}).length) return '<span class="fx-a warn">הגדר טווח לפחות למאקרו אחד</span>';
    const f = meal.flex || {};
    if (!a.bad.length && f.fit === JSON.stringify(f.t)) {
      /* הטווחים שחושבו מכל הצירופים — מה שהמתאמן רואה */
      const got = MC.ROLES.filter(r => Array.isArray(a.t[r])).map(r =>
        `<span style="color:${SRC_COL[r]};">${ROLE_LABEL[r]}</span> <b dir="ltr">${a.t[r][0]}–${a.t[r][1]}</b>`).join(' · ');
      return `<span class="fx-a ok">✓ טווחים לפי ${a.n === 1 ? 'הצירוף' : `כל ${a.n} הצירופים`}: ${got} ג׳</span>` +
        '<div class="fx-tip">אלה הטווחים שהמתאמן רואה, מהצירוף הנמוך עד הגבוה. השדות למעלה הם היעד שהכמויות מכוונות אליו.</div>';
    }
    if (!a.bad.length) return `<span class="fx-a ok">✓ ${a.n === 1 ? 'הצירוף בטווח' : `כל ${a.n} הצירופים בטווח`}</span>`;
    const short = MC.shortName || (x => x);
    const lines = a.bad.slice(0, 6).map(b => '<li>' + b.names.map(x => esc(short(x))).join(' + ') + ': ' +
      Object.keys(b.status).filter(r => b.status[r] !== 'ok').map(r => `${ROLE_LABEL[r]} ${srcR1(b.total[r])} (טווח <span dir="ltr">${a.t[r][0]}–${a.t[r][1]}</span>)`).join(', ') + '</li>').join('');
    return `<span class="fx-a warn">⚠ ${a.bad.length} מתוך ${a.n} צירופים חורגים מהטווחים</span><ul class="fx-bad">${lines}` +
      (a.bad.length > 6 ? `<li>ועוד ${a.bad.length - 6}</li>` : '') + '</ul>' +
      /* ארוחה מלפני החישוב האוטומטי: לחיצה אחת, ומעכשיו כל שינוי בה מחשב לבד */
      (typeof MC.flexFit === 'function' && canEdit
        ? `<button type="button" class="src-btn fx-moved" onclick="fitFlexMeal(${nutritionPlan.indexOf(meal)})">התאם את הטווחים לכל הצירופים</button>`
        : '<div class="fx-tip">אפשר להסיר את המקור שגורם לחריגה, או להרחיב את הטווח. המתאמן יראה את החריגה אם יבחר בצירוף כזה.</div>');
  }
  function fitFlexMeal(mi) {
    const m = nutritionPlan[mi];
    if (!isFlexMeal(m) || !requireEdit()) return;
    MC.flexApplyDefault(m, srcLookup);
    renderNutritionEditor(); nutriTouched();
    srcSay('✓ הטווחים הותאמו לכל הצירופים', 'ok');
  }
  function runFlexAudit() {
    (nutritionPlan || []).forEach((m, mi) => {
      const el = document.getElementById(`flexaudit-${mi}`);
      if (el && isFlexMeal(m)) el.innerHTML = flexAuditHtml(m);
    });
  }

  /* הפס של ארוחה גמישה: טווחים בגרמים או % מהיום, ובדיקת הצירופים */
  function flexStripHtml(mi, meal) {
    /* השדות = היעד (הבסיס). הטווחים שמחושבים ממנו מופיעים בשורת הבדיקה */
    const f = meal.flex, t = typeof MC.flexBase === 'function' ? MC.flexBase(meal) : (f.t || {}), pct = !!f.split, d = flexDaily();
    const rows = MC.flexRows(meal).rows.map(r => r.role);
    const roles = MC.ROLES.filter(r => rows.includes(r) || t[r]);
    const hasDaily = MC.ROLES.some(r => d[r]);
    const toggle = `<span class="fx-unit">${[['g', 'גרמים'], ['pct', '% מהיום']].map(([u, l]) =>
      `<button type="button" class="${(u === 'pct') === pct ? 'on' : ''}" onclick="setFlexUnit(${mi},'${u}')">${l}</button>`).join('')}</span>`;
    /* dir=ltr: בלי זה המקף הניטרלי הופך את "35–45" ל-"45–35" */
    const rangeTxt = r => Array.isArray(t[r]) ? `<span dir="ltr">${t[r][0]}–${t[r][1]}</span> ג׳` : 'בלי טווח';
    let body;
    if (!pct) {
      body = roles.map(r => `<div class="fx-r"><span class="fx-l" style="color:${SRC_COL[r]};">${ROLE_LABEL[r]}</span>` +
        `<input type="number" inputmode="decimal" min="0" value="${Array.isArray(t[r]) ? t[r][0] : ''}" aria-label="${ROLE_LABEL[r]} מינימום" onchange="setFlexRange(${mi},'${r}',0,this.value)"/>` +
        `<span class="fx-dash">–</span><input type="number" inputmode="decimal" min="0" value="${Array.isArray(t[r]) ? t[r][1] : ''}" aria-label="${ROLE_LABEL[r]} מקסימום" onchange="setFlexRange(${mi},'${r}',1,this.value)"/>` +
        `<span class="fx-u">ג׳</span></div>`).join('');
    } else if (!hasDaily) {
      body = '<div class="fx-note warn">הגדר יעדי מאקרו יומיים בכרטיס, ואז ה-% יהפוך לגרמים</div>';
    } else {
      const sp = f.split || {};
      const all = roles.every(r => sp[r] === sp[roles[0]]) ? (sp[roles[0]] || '') : '';
      body = `<div class="fx-r fx-quick"><span class="fx-l">לכל המאקרו</span><input type="number" inputmode="decimal" min="0" max="100" value="${all}" aria-label="אחוז אחד לכל המאקרו" onchange="setFlexPct(${mi},'all',this.value)"/><span class="fx-u">%</span>` +
        `<span class="fx-l fx-tol">±</span><input type="number" inputmode="numeric" min="0" max="40" value="${f.tol === undefined ? 12 : f.tol}" aria-label="רוחב הטווח באחוזים" onchange="setFlexPct(${mi},'tol',this.value)"/><span class="fx-u">%</span></div>` +
        roles.map(r => `<div class="fx-r"><span class="fx-l" style="color:${SRC_COL[r]};">${ROLE_LABEL[r]}</span>` +
          `<input type="number" inputmode="decimal" min="0" max="100" value="${sp[r] || ''}" aria-label="${ROLE_LABEL[r]} אחוז מהיום" onchange="setFlexPct(${mi},'${r}',this.value)"/><span class="fx-u">%</span>` +
          `<span class="fx-calc">${d[r] ? `מתוך ${d[r]} ג׳ → <b>${rangeTxt(r)}</b>` : 'אין יעד יומי'}</span></div>`).join('') +
        (flexBaseMoved(meal) ? `<button type="button" class="src-btn fx-moved" onclick="refreshFlexPct(${mi})">היעדים היומיים השתנו · עדכן טווחים</button>` : '');
    }
    return `<div class="fx-strip">
        <div class="fx-head"><span class="fx-title">🎯 טווחים לארוחה</span>${toggle}</div>
        ${body}
        <div class="fx-audit" id="flexaudit-${mi}"><span class="fx-a">בודק צירופים…</span></div>
      </div>`;
  }
  /* בורר הסוג, בראש כל ארוחה */
  function mealModeHtml(mi, meal) {
    if (!mcOk() || typeof MC.isFlex !== 'function') return '';
    const cur = meal.mode === 'flex' || meal.mode === 'fixed' ? meal.mode : '';
    const hint = cur === 'flex' ? 'טווח לכל מאקרו, והמתאמן משלב מקורות'
      : cur === 'fixed' ? 'ארוחה אחת או שתיים, בלי בחירת מקורות' : 'מקורות שקולים, ואופציות מלאות';
    return `<div class="meal-mode"><span class="mm-seg" role="group" aria-label="סוג הארוחה">${MODE_LABEL.map(([v, l]) =>
      `<button type="button" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}" onclick="setMealMode(${mi},'${v}')">${l}</button>`).join('')}</span>` +
      `<span class="mm-hint">${hint}</span></div>`;
  }
  /* שורת החלוקה בראש העורך: סכום ה-% של הארוחות שהוגדרו כך */
  function daySplitLine() {
    const ms = (nutritionPlan || []).filter(m => isFlexMeal(m) && m.flex.split);
    if (!ms.length) return '';
    const sum = r => Math.round(ms.reduce((a, m) => a + (+m.flex.split[r] || 0), 0));
    return `<div class="fx-day">חלוקת היום: ${MC.ROLES.map(r => `${ROLE_LABEL[r]} <b style="color:${Math.abs(sum(r) - 100) <= 2 ? '#4ade80' : '#f0b429'};">${sum(r)}%</b>`).join(' · ')}</div>`;
  }

  function addMeal()       { nutritionPlan.push({meal:'',items:[]}); renderNutritionEditor(); nutriTouched(); }
  function removeMeal(i)   { nutritionPlan.splice(i,1); renderNutritionEditor(); nutriTouched(); }
  function addItem(mi)     { nutritionPlan[mi].items.push({food:'',quantity:'',calories:0,protein:0,carbs:0,fat:0}); renderNutritionEditor(); nutriTouched(); }
  function removeItem(mi,ii) { nutritionPlan[mi].items.splice(ii,1); renderNutritionEditor(); nutriTouched(); }
  /* ⇊ מסנכרן את סכומי התפריט ליעדי המאקרו בכרטיס הלקוח.
     כשהתפריט נבנה — הערכים שלו הם היעד היומי בפועל, ולכן הם נכתבים
     גם לשדות הכרטיס וגם לבסיס הנתונים (בלי להמתין ל"שמור פרטים").
     בלי email/plan: המתאמן שעל המסך והתפריט שבעורך. תפריט של סוכן
     שסיים אחרי שהמאמן עבר למתאמן אחר נשלח עם המייל והתפריט שלו, ואז
     שדות הכרטיס שעל המסך — של מתאמן אחר — לא נוגעים. */
  async function syncMenuToClientTargets(silent, email, plan) {
    email = email || activeEmail;
    const onScreen = email === activeEmail;
    if (!email || !canEdit) return false;
    const sum = plan ? (f => Math.round(plan.reduce((s, m) => s + mealAvg(m, f), 0))) : (f => planSum(f));
    const t = { target_calories: sum('calories'), target_protein: sum('protein'),
                target_carbs: sum('carbs'),      target_fat: sum('fat') };
    if (!t.target_calories && !t.target_protein) return false;   // תפריט ריק — לא לאפס יעדים קיימים
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    if (onScreen) {
      set('e-cal', t.target_calories); set('e-prot', t.target_protein);
      set('e-carb', t.target_carbs);   set('e-fat', t.target_fat);
    }
    const { error } = await sb.from('clients').update(t).eq('email', email);
    if (error) { if (!silent) toast('שגיאה בעדכון היעדים: ' + error.message, 'err'); return false; }
    const c = clients.find(x => x.email === email);
    if (c) Object.assign(c, t);
    if (onScreen) refreshNutriTotals();
    if (!silent) toast(`יעדי הכרטיס עודכנו לפי התפריט ✓ (${t.target_calories} קל׳)`, 'ok');
    return true;
  }

  /* ── עריכת תפריט: עדכון חי + שמירה אוטומטית ──
     קודם העריכה עדכנה רק את האובייקט בזיכרון: סרגל המאקרו לא זז, ושום דבר
     לא נשמר עד לחיצה על "שמור תפריט" — ולכן שינויים "לא נקלטו".
     nutriTouched() מרענן את הסרגל בלי לרנדר מחדש (לא מאבד פוקוס) ומתזמן שמירה. */
  let _nutriSaveTimer = null;
  function refreshNutriTotals() {
    const box = document.getElementById('nutri-macro-bar'); if (!box) return;
    const sum = f => planSum(f);
    const TARGET = { calories:'e-cal', protein:'e-prot', carbs:'e-carb', fat:'e-fat' };
    const UNIT   = { calories:'', protein:' ג׳', carbs:' ג׳', fat:' ג׳' };
    box.querySelectorAll('[data-macro]').forEach(row => {
      const k = row.getAttribute('data-macro');
      const val = sum(k), tg = parseInt(document.getElementById(TARGET[k])?.value) || 0;
      const txt = row.querySelector('.macro-val'), fill = row.querySelector('.macro-fill');
      if (txt)  txt.innerHTML = `${val}${UNIT[k]}${tg ? ` <span style="color:#555;">/ ${tg}</span>` : ''}`;
      if (fill) fill.style.width = (tg ? Math.min(100, Math.round(val / tg * 100)) : (val > 0 ? 100 : 0)) + '%';
    });
  }
  /* השמירה המושהית קראה את activeEmail ואת nutritionPlan ברגע שירתה,
     ולא ברגע שנקבעה. מאמן שערך את רוני ופתח מתאמן אחר בתוך 1.2 שניות
     גרם לטיימר לכתוב את התוכנית של רוני על המתאמן החדש — ומבחינת
     המאמן זה נראה כאילו התוכנית "נמחקה".

     כאן נלכדים המייל והתוכנית ברגע העריכה, והשמירה מקבלת אותם
     במפורש. גם אם המסך התחלף בינתיים, מה שנכתב הוא בדיוק מה שהיה
     על המסך כשהמאמן הקליד, ואל המתאמן הנכון. */
  let _nutriPending = null;   // { email, plan } — עריכה שטרם נשמרה

  /* תבנית תפריט שהוחלה: היעדים עוברים לסכומים שלה רק כשהתפריט נשמר
     בפועל, ולא ברגע ההחלה — שם עוד כתוב "עדיין לא נשמר". מחזיק את
     המייל של המתאמן שהתבנית הוחלה עליו. */
  let _targetsOnSaveFor = null;

  function nutriTouched() {
    /* לפני הכול: מקורות לבחירה שהבסיס שלהם זז מתעדכנים, כדי שהעותק
       שנשמר כבר יכיל אותם מעודכנים */
    syncAllChoices();
    syncFlexMeals();
    refreshNutriTotals();
    if (!activeEmail || !canEdit) return;
    /* הטעינה של הכרטיס נכשלה: השמירה חסומה ממילא, ואין טעם לתזמן אותה */
    if (typeof planLoadBlocked === 'function' && planLoadBlocked(activeEmail, true)) return;
    clearTimeout(_nutriSaveTimer);
    _nutriPending = { email: activeEmail, plan: JSON.parse(JSON.stringify(nutritionPlan)) };
    _nutriSaveTimer = setTimeout(flushNutriSave, 1200);
  }

  /* שומרת מיד את מה שממתין, ומחזירה true גם כשאין מה לשמור.
     נקראת גם מהטיימר וגם לפני מעבר בין מתאמנים. */
  async function flushNutriSave() {
    clearTimeout(_nutriSaveTimer);
    const p = _nutriPending;
    _nutriPending = null;
    if (!p) return true;
    const ok = await saveNutritionFor(p.email, p.plan, true);
    const chip = document.getElementById('nutri-save-chip');
    if (chip && ok !== false) { chip.style.opacity = '1'; setTimeout(() => { chip.style.opacity = '0'; }, 1600); }
    return ok;
  }
  function hasUnsavedNutrition() { return !!_nutriPending; }

  /* שמירה אל מתאמן מפורש. כל מי שקורא לה מוסר את המייל ואת התוכנית,
     ולכן היא אינה תלויה במה שמוצג על המסך ברגע הריצה. */
  async function saveNutritionFor(email, plan, silent) {
    if (silent ? !canEdit : !requireEdit()) return false;
    if (!email) return false;
    /* הטעינה של הכרטיס נכשלה: מה שבעורך אינו מה ששמור, ושמירה הייתה
       דורסת אותו. planLoadBlocked קיים בפאנל המאמן בלבד. */
    if (typeof planLoadBlocked === 'function' && planLoadBlocked(email)) return false;
    /* אצל סגן זו הצעה, לא שמירה. השמירה האוטומטית (silent) מדוכאת
       בכוונה — אחרת כל הקלדה הייתה מייצרת הצעה חדשה ומציפה את הבכיר. */
    if (isDeputyFor(email)) {
      if (silent) return true;
      return proposeChange('nutrition_plan', plan,
        `${(plan || []).length} ארוחות`, false);
    }
    /* מתאמן עצמאי בעורך שלו: אין לו הרשאת כתיבה לטבלה, והשמירה עוברת
       דרך פעולות בשרת שכותבות רק לשורה של הקורא. */
    if (typeof selfMode !== 'undefined' && selfMode) return selfSaveNutrition(plan, silent);
    /* יעדי סוג היום שבמסך שייכים למתאמן שבמסך. תפריט שנשמר למתאמן אחר
       (סוכן שסיים אחרי מעבר כרטיס) לא דורס לו את היעדים שלו. גם לא בזמן
       שהכרטיס שלו עוד נטען (פאנל המאמן: activeEmail כבר שלו, main-area
       inert) — אז nutritionDayTargets עוד של הכרטיס הקודם. */
    const row = {client_email:email,plan:plan,updated_at:new Date().toISOString()};
    const mainEl = document.getElementById('main-area');
    if (email === activeEmail && !(mainEl && mainEl.inert)) row.day_targets = nutritionDayTargets;
    const { error } = await sb.from('nutrition_plans').upsert(row,{onConflict:'client_email'});
    /* התפריט מתבנית נשמר עכשיו בפועל — רק כאן היעדים עוברים אליו */
    if (!error && _targetsOnSaveFor && _targetsOnSaveFor === email) {
      _targetsOnSaveFor = null;
      await syncMenuToClientTargets(true, email, plan);
    }
    if (!silent) error ? toast('שגיאה בשמירה','err') : toast('תפריט נשמר ✓','ok');
    return !error;
  }

  /* שמירה ידנית — מה שעל המסך, למתאמן שעל המסך. */
  async function saveNutrition(silent) {
    _nutriPending = null;             // הידנית גוברת על מה שהמתין
    clearTimeout(_nutriSaveTimer);
    return saveNutritionFor(activeEmail, nutritionPlan, silent);
  }

  /* בונה את רשימת התרגילים לפרומפט של ה-AI.
     המאגר גדל ל-1,100+, ושליחת כולו מנפחת את הפרומפט (~9K טוקנים) ומפזרת את
     ה-AI על שרירים לא רלוונטיים. לכן: (1) אם המאמן ציין קבוצות שריר בבקשה —
     שולחים אותן במלואן ואת השאר מקוצצות; (2) בכל מקרה מגבילים לכל קבוצה,
     ומעדיפים תרגילים עם הדגמה + שם עברי (האיכותיים) בראש הרשימה. */
