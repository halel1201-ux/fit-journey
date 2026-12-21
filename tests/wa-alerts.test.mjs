// התראת וואטסאפ למאמן: הודעה של מתאמן באפליקציה שלא נענתה X דקות → וואטסאפ למאמן,
// והתשובה שלו בוואטסאפ חוזרת לצ'אט באפליקציה. כאן נבדקת הלוגיקה הטהורה בלבד
// (בלי רשת ובלי מסד): supabase/functions/wa-escalate/logic.ts ו-wa-inbound/logic.ts.
// מספרי הטלפון כאן מומצאים — הריפו ציבורי.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  sunsetUTC, isShabbat, normalizePhone, pickAlerts, closedAlertIds, waitedText, templatePayload,
  isSystemMessage, ESCALATION_REPLY_PREFIX, SYSTEM_TRAINEE_PREFIXES, SYSTEM_COACH_PREFIXES, LOOKBACK_MS,
} from '../supabase/functions/wa-escalate/logic.ts';
import {
  parseInbound, resolveAlert, verifySignature, verifyCodeIn, SILENT_TYPES, STICKY_MS,
} from '../supabase/functions/wa-inbound/logic.ts';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// ── שבת ─────────────────────────────────────────────────────────────
test('sunsetUTC: ירושלים, 25/12/2026, בערך 14:42 UTC (16:42 שעון ישראל)', () => {
  const s = sunsetUTC(2026, 12, 25);
  const mins = s.getUTCHours() * 60 + s.getUTCMinutes();
  assert.ok(Math.abs(mins - (14 * 60 + 42)) <= 6, `sunset ${s.toISOString()}`);
});

test('isShabbat: חורף — מ-40 דקות לפני השקיעה בשישי עד 50 דקות אחרי השקיעה בשבת', () => {
  assert.equal(isShabbat(new Date('2026-12-24T12:00:00Z')), false); // חמישי
  assert.equal(isShabbat(new Date('2026-12-25T13:30:00Z')), false); // שישי 15:30
  assert.equal(isShabbat(new Date('2026-12-25T14:30:00Z')), true);  // שישי 16:30
  assert.equal(isShabbat(new Date('2026-12-25T21:00:00Z')), true);  // שישי בלילה
  assert.equal(isShabbat(new Date('2026-12-26T10:00:00Z')), true);  // שבת בצהריים
  assert.equal(isShabbat(new Date('2026-12-26T15:00:00Z')), true);  // שבת 17:00
  assert.equal(isShabbat(new Date('2026-12-26T16:00:00Z')), false); // מוצ"ש 18:00
  assert.equal(isShabbat(new Date('2026-12-27T08:00:00Z')), false); // ראשון
});

test('isShabbat: קיץ (שעון קיץ)', () => {
  assert.equal(isShabbat(new Date('2026-06-26T15:30:00Z')), false); // שישי 18:30
  assert.equal(isShabbat(new Date('2026-06-26T16:30:00Z')), true);  // שישי 19:30
  assert.equal(isShabbat(new Date('2026-06-27T17:20:00Z')), true);  // שבת 20:20
  assert.equal(isShabbat(new Date('2026-06-27T18:00:00Z')), false); // מוצ"ש 21:00
});

// ── טלפון ───────────────────────────────────────────────────────────
test('normalizePhone: מספר ישראלי בכל כתיב → ספרות עם 972', () => {
  for (const raw of ['050-123-4567', '0501234567', '+972 50 123 4567', '972501234567', '+972-50-1234567', '00972501234567'])
    assert.equal(normalizePhone(raw), '972501234567', raw);
  assert.equal(normalizePhone('12'), null);
  assert.equal(normalizePhone(''), null);
  assert.equal(normalizePhone(null), null);
  assert.equal(normalizePhone('abc'), null);
});

// ── מי מקבל התראה ──────────────────────────────────────────────────
const NOW = new Date('2026-12-21T12:00:00Z');
const ago = min => new Date(NOW.getTime() - min * 60000).toISOString();
const C = 'coach@x.com', A = 'a@x.com', B = 'b@x.com';
const tm = (id, client, min, extra = {}) => ({ id, client_email: client, sender_email: client, is_ai_reply: false, content: 'שאלה ' + id, created_at: ago(min), ...extra });
const cm = (id, client, min, extra = {}) => ({ id, client_email: client, sender_email: C, is_ai_reply: false, content: 'תשובה', created_at: ago(min), ...extra });
const ai = (id, client, min, content = 'סבבה, תעשה 3 סטים') => cm(id, client, min, { is_ai_reply: true, content });
const URGENT = 'שאלה חשובה, סימנתי אותה למאמן ויחזור אליך בהקדם 🙏 אם זה דחוף — פנה לגורם מקצועי.';
const pick = (messages, alerts = [], minutes = 30) => pickAlerts({ coachEmail: C, messages, alerts, now: NOW, minutes });

test('pickAlerts: הודעה שמחכה 40 דקות בלי תשובה → התראה אחת', () => {
  const r = pick([tm('m1', A, 40)]);
  assert.equal(r.length, 1);
  assert.equal(r[0].client_email, A);
  assert.equal(r[0].message.id, 'm1');
  assert.equal(r[0].pending, 1);
  assert.equal(r[0].urgent, false);
});

test('pickAlerts: עוד לא עברו 30 דקות → אין התראה', () => {
  assert.deepEqual(pick([tm('m1', A, 20)]), []);
});

test('pickAlerts: המאמן ענה → אין התראה', () => {
  assert.deepEqual(pick([tm('m1', A, 40), cm('r1', A, 10)]), []);
});

test('pickAlerts: מאמן משנה (שולח שאינו המתאמן) נחשב תשובה', () => {
  assert.deepEqual(pick([tm('m1', A, 40), { ...cm('r1', A, 10), sender_email: 'deputy@x.com' }]), []);
});

test('pickAlerts: תשובה רגילה של המאמן האוטומטי נחשבת תשובה', () => {
  assert.deepEqual(pick([tm('m1', A, 40), ai('r1', A, 38)]), []);
});

test('pickAlerts: תשובת "דחוף" של המאמן האוטומטי לא נחשבת תשובה, וההתראה מסומנת דחופה', () => {
  const r = pick([tm('m1', A, 40), ai('r1', A, 38, URGENT)]);
  assert.equal(r.length, 1);
  assert.equal(r[0].message.id, 'm1');
  assert.equal(r[0].urgent, true);
});

test('pickAlerts: תשובת "דחוף" עם מירכאות בהתחלה (כמו שהמודל לפעמים מחזיר) מזוהה', () => {
  assert.ok(URGENT.startsWith(ESCALATION_REPLY_PREFIX));
  const r = pick([tm('m1', A, 40), ai('r1', A, 38, '"' + URGENT + '"')]);
  assert.equal(r.length, 1);
  assert.equal(r[0].urgent, true);
});

test('pickAlerts: אחרי "דחוף", תשובה רגילה של המאמן האוטומטי לא סוגרת — רק בן אדם', () => {
  const r = pick([tm('m1', A, 60), ai('r1', A, 58, URGENT), tm('m2', A, 50), ai('r2', A, 48)]);
  assert.equal(r.length, 1);
  assert.equal(r[0].message.id, 'm1');
  assert.equal(r[0].pending, 2);
  assert.equal(r[0].urgent, true);
  assert.deepEqual(pick([tm('m1', A, 60), ai('r1', A, 58, URGENT), cm('r2', A, 10)]), []);
});

test('pickAlerts: כבר נשלחה התראה על הסבב הזה → לא שולחים שוב (גם כשהיא עוד pending)', () => {
  for (const status of ['pending', 'sent', 'answered', 'unknown'])
    assert.deepEqual(pick([tm('m1', A, 40)], [{ client_email: A, status, created_at: ago(5) }]), [], status);
});

test('pickAlerts: כמה הודעות ממתינות → התראה אחת על הראשונה, עם הספירה', () => {
  const r = pick([tm('m1', A, 50), tm('m2', A, 45), tm('m3', A, 2)]);
  assert.equal(r.length, 1);
  assert.equal(r[0].message.id, 'm1');
  assert.equal(r[0].pending, 3);
});

test('pickAlerts: סבב חדש אחרי שהמאמן ענה → התראה חדשה למרות התראה ישנה', () => {
  const r = pick(
    [tm('m1', A, 300), cm('r1', A, 200), tm('m2', A, 40)],
    [{ client_email: A, status: 'answered', created_at: ago(250) }],
  );
  assert.equal(r.length, 1);
  assert.equal(r[0].message.id, 'm2');
});

test('pickAlerts: הודעה משישי בצהריים עוד מתריעה במוצאי שבת (48 שעות), ישנה מזה לא', () => {
  assert.equal(LOOKBACK_MS, 48 * 3600 * 1000);
  assert.equal(pick([tm('m1', A, 30 * 60)]).length, 1);
  assert.deepEqual(pick([tm('m1', A, 49 * 60)]), []);
});

test('pickAlerts: שיחה של המאמן עם עצמו לא נספרת', () => {
  assert.deepEqual(pick([{ ...tm('m1', C, 40) }]), []);
});

test('pickAlerts: שליחה שנכשלה — מנסים שוב, אבל לא יותר מ-3 פעמים', () => {
  const f = n => Array.from({ length: n }, () => ({ client_email: A, status: 'failed', created_at: ago(5) }));
  assert.equal(pick([tm('m1', A, 40)], f(2)).length, 1);
  assert.deepEqual(pick([tm('m1', A, 40)], f(3)), []);
});

test('pickAlerts: כמה מתאמנים — כל אחד לחוד, לפי סדר ההמתנה', () => {
  const r = pick([tm('m1', A, 40), tm('m2', B, 90), cm('r', B, 100)]);
  assert.deepEqual(r.map(x => x.client_email), [B, A]);
});

test('pickAlerts: זמן ההמתנה של המאמן נלקח בחשבון', () => {
  assert.deepEqual(pick([tm('m1', A, 40)], [], 60), []);
  assert.equal(pick([tm('m1', A, 40)], [], 15).length, 1);
});

// ── הודעות אוטומטיות של המערכת ─────────────────────────────────────
test('הודעות מערכת: שקילות שבועית ויציאה מהקפאה לא מעוררות התראה', () => {
  assert.deepEqual(pick([tm('m1', A, 40, { content: '⚖️ שקילות השבוע — דנה\n72.4 ק"ג' })]), []);
  assert.deepEqual(pick([tm('m1', A, 40, { content: '☀️ הפשרתי את הליווי' })]), []);
  // אבל הודעה אמיתית אחריהן כן
  const r = pick([tm('m1', A, 50, { content: '⚖️ שקילות השבוע — דנה' }), tm('m2', A, 40)]);
  assert.equal(r[0].message.id, 'm2');
  assert.equal(r[0].pending, 1);
});

test('הודעות מערכת: תזכורת או הודעת חידוש בשם המאמן לא נחשבות תשובה', () => {
  for (const content of ['⏳ הליווי שלך מסתיים בעוד 3 ימים', '⚖️ הגיע הזמן לעדכון השבועי', '🎫 נשארו לך רק 2 אימונים', '🎉 התפנה מקום! ביום ראשון'])
    assert.equal(pick([tm('m1', A, 40), cm('r1', A, 10, { content })]).length, 1, content);
});

test('הודעות מערכת: אותו טקסט מהצד השני, או מהמאמן האוטומטי, הוא לא הודעת מערכת', () => {
  assert.equal(isSystemMessage(cm('x', A, 1, { content: '☀️ הפשרתי את הליווי' })), false);
  assert.equal(isSystemMessage(tm('x', A, 1, { content: '⏳ ' })), false);
  assert.equal(isSystemMessage(ai('x', A, 1, '⏳ עוד רגע')), false);
});

test('הודעות מערכת: כל קידומת עדיין קיימת במקור שלה (שינוי נוסח שם יכשיל כאן)', () => {
  const sources = {
    '⚖️ שקילות השבוע': 'supabase/migrations/2026-08-25_weekly_weigh_ins.sql',
    '☀️ הפשרתי את הליווי': 'dashboard.html',
    '⚖️ הגיע הזמן לעדכון השבועי': 'supabase/functions/checkin-reminder/index.ts',
    '⏳ ': 'supabase/functions/renewal-nudge/index.ts',
    '🔒 הגישה למסלול העצמאי': 'supabase/functions/renewal-nudge/index.ts',
    '📅 חודש חדש בליווי התחיל': 'supabase/functions/renewal-nudge/index.ts',
    '🎫 ': 'supabase/functions/renewal-nudge/index.ts',
    '🎉 התפנה מקום!': 'supabase/migrations/2026-07-09_studio_waitlist.sql',
  };
  assert.deepEqual([...SYSTEM_TRAINEE_PREFIXES, ...SYSTEM_COACH_PREFIXES].sort(), Object.keys(sources).sort());
  for (const [prefix, file] of Object.entries(sources)) assert.ok(read(file).includes(prefix), `${prefix} → ${file}`);
  assert.ok(read('supabase/functions/autopilot/index.ts').includes(URGENT), 'escalation reply text in autopilot');
});

// ── סגירת התראות שנענו באפליקציה ───────────────────────────────────
test('closedAlertIds: המאמן ענה באפליקציה אחרי ההתראה → נסגרת; תשובה אוטומטית או הודעת מערכת → לא', () => {
  const alerts = [{ id: 1, client_email: A, status: 'sent', created_at: ago(30) },
                  { id: 2, client_email: B, status: 'sent', created_at: ago(30) },
                  { id: 3, client_email: A, status: 'answered', created_at: ago(30) }];
  const msgs = [tm('m1', A, 70), cm('r1', A, 10), tm('m2', B, 70), ai('r2', B, 10), cm('r3', B, 5, { content: '⏳ הליווי מסתיים' })];
  assert.deepEqual(closedAlertIds({ coachEmail: C, messages: msgs, alerts }), [1]);
  // תשובה שקדמה להתראה לא סוגרת אותה
  assert.deepEqual(closedAlertIds({ coachEmail: C, messages: [cm('r0', A, 40)], alerts }), []);
});

test('waitedText: כמה זמן חיכו, בעברית', () => {
  const m = n => n * 60000;
  assert.equal(waitedText(m(35)), '35 דקות');
  assert.equal(waitedText(m(60)), 'שעה');
  assert.equal(waitedText(m(119)), 'שעה');
  assert.equal(waitedText(m(125)), 'שעתיים');
  assert.equal(waitedText(m(5 * 60 + 10)), '5 שעות');
  assert.equal(waitedText(m(30 * 60)), 'יותר מיום');
});

// ── גוף ההודעה ל-Kapso ─────────────────────────────────────────────
test('templatePayload: תבנית בעברית עם שם, זמן ההמתנה ותצוגה מקדימה בלי שורות חדשות', () => {
  const p = templatePayload({ to: '972500000000', templateName: 'coach_unanswered_msg', clientName: 'יוסי', waited: '35 דקות', message: { content: 'שורה 1\n\nשורה 2\t  סוף', file_name: null }, pending: 1 });
  assert.equal(p.messaging_product, 'whatsapp');
  assert.equal(p.to, '972500000000');
  assert.equal(p.type, 'template');
  assert.equal(p.template.name, 'coach_unanswered_msg');
  assert.equal(p.template.language.code, 'he');
  const params = p.template.components[0].parameters.map(x => x.text);
  assert.deepEqual(params, ['יוסי', '35 דקות', 'שורה 1 שורה 2 סוף']);
});

test('templatePayload: קובץ, כמה הודעות, דחוף, וקיצור טקסט ארוך בלי לחתוך אימוג\'י', () => {
  const p1 = templatePayload({ to: '9725', templateName: 't', clientName: '', waited: 'שעה', message: { content: null, file_name: 'גב.jpg' }, pending: 3 });
  const [name, , prev] = p1.template.components[0].parameters.map(x => x.text);
  assert.equal(name, 'מתאמן');
  assert.equal(prev, '📎 גב.jpg (ועוד 2 הודעות)');
  const p2 = templatePayload({ to: '9725', templateName: 't', clientName: 'דנה', waited: 'שעה', message: { content: 'א'.repeat(500) }, pending: 1 });
  assert.ok(p2.template.components[0].parameters[2].text.length <= 200);
  const p3 = templatePayload({ to: '9725', templateName: 't', clientName: 'דנה', waited: 'שעה', message: { content: 'כאב בכתף' }, pending: 1, urgent: true });
  assert.equal(p3.template.components[0].parameters[2].text, '🚨 כאב בכתף');
  const p4 = templatePayload({ to: '9725', templateName: 't', clientName: 'דנה', waited: 'שעה', message: { content: '💪'.repeat(300) }, pending: 1 });
  const t4 = p4.template.components[0].parameters[2].text;
  assert.ok(t4.length <= 200);
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(t4), 'no lone surrogate');
});

// ── הודעה נכנסת מ-Kapso ────────────────────────────────────────────
const PH = '972500000000';
const inMsg = (over = {}) => ({
  message: { id: 'wamid.IN1', type: 'text', from: PH, text: { body: 'תעשה 4 סטים' }, context: { id: 'wamid.ALERT1' }, kapso: { direction: 'inbound' }, ...over },
  conversation: { phone_number: PH },
  phone_number_id: '123',
});

test('parseInbound: הודעה בודדת, כולל המספר העסקי שאליו נשלחה', () => {
  assert.deepEqual(parseInbound(inMsg()), [{ id: 'wamid.IN1', from: PH, type: 'text', text: 'תעשה 4 סטים', contextId: 'wamid.ALERT1', phoneNumberId: '123' }]);
});

test('parseInbound: מעטפת של כמה הודעות, ומספר מהשיחה כשאין from', () => {
  const r = parseInbound({ batch: true, data: [inMsg(), inMsg({ id: 'wamid.IN2', from: undefined, context: undefined })] });
  assert.equal(r.length, 2);
  assert.equal(r[1].from, PH);
  assert.equal(r[1].contextId, null);
  assert.equal(r[1].phoneNumberId, '123');
});

test('parseInbound: הודעה יוצאת או גוף לא תקין → מדלגים', () => {
  assert.deepEqual(parseInbound(inMsg({ kapso: { direction: 'outbound' } })), []);
  assert.deepEqual(parseInbound(null), []);
  assert.deepEqual(parseInbound({ foo: 1 }), []);
});

test('parseInbound: תמונה → type image בלי טקסט; תגובת אימוג\'י מסומנת כשקטה', () => {
  const [m] = parseInbound(inMsg({ type: 'image', text: undefined, image: { id: 'x' } }));
  assert.equal(m.type, 'image');
  assert.equal(m.text, '');
  const [r] = parseInbound(inMsg({ type: 'reaction', text: undefined, reaction: { emoji: '👍' } }));
  assert.ok(SILENT_TYPES.includes(r.type));
});

test('verifyCodeIn: "FJ 123456" בכל כתיב סביר, ולא מספרים אחרים', () => {
  for (const t of ['FJ 123456', 'fj 123456', 'FJ-123456', 'FJ123456', '  FJ 123456  ', 'קוד: FJ 123456'])
    assert.equal(verifyCodeIn(t), '123456', t);
  for (const t of ['123456', 'FJ 12345', 'FJ 1234567', 'XFJ 123456', '', null])
    assert.equal(verifyCodeIn(t), null, String(t));
});

const AL = (id, wamid, client, status, min) => ({ id, wamid, client_email: client, coach_email: C, status, created_at: ago(min) });
const res = (inb, o = {}) => resolveAlert(inb, { quoted: null, recent: [], lastReplyAt: null, now: NOW, ...o });

test('resolveAlert: "השב" על התראה → ההתראה הזאת, גם אם כבר נענתה ויש אחרות פתוחות', () => {
  const quoted = AL(1, 'wamid.ALERT1', A, 'answered', 300);
  assert.equal(res({ contextId: 'wamid.ALERT1' }, { quoted, recent: [AL(2, 'w2', B, 'sent', 20)] }).alert.id, 1);
});

test('resolveAlert: בלי "השב" לא נשלח לאף מתאמן — גם כשיש רק התראה פתוחה אחת', () => {
  const r = res({ contextId: null }, { recent: [AL(2, 'w2', B, 'sent', 20)] });
  assert.equal(r.alert, undefined);
  assert.equal(r.reason, 'hint');
});

test('resolveAlert: ציטוט של משהו שלא מזוהה → לא נשלח', () => {
  const r = res({ contextId: 'wamid.other' }, { recent: [AL(2, 'w2', B, 'sent', 20)] });
  assert.equal(r.alert, undefined);
  assert.equal(r.reason, 'hint');
});

test('resolveAlert: מסבירים רק כשנראה שהוא ניסה לענות; אחרת שותקים (הוא כותב לעסק על משהו אחר)', () => {
  assert.equal(STICKY_MS, 15 * 60000);
  assert.equal(res({ contextId: null }).reason, 'none');
  assert.equal(res({ contextId: null }, { recent: [AL(1, 'w1', A, 'answered', 30), AL(2, 'w2', B, 'failed', 30)] }).reason, 'none');
  assert.equal(res({ contextId: null }, { lastReplyAt: ago(5) }).reason, 'hint');
  assert.equal(res({ contextId: null }, { lastReplyAt: ago(20) }).reason, 'none');
});

test('verifySignature: HMAC-SHA256 hex על הגוף הגולמי', async () => {
  const body = JSON.stringify(inMsg());
  const sig = createHmac('sha256', 'sekret').update(body).digest('hex');
  assert.equal(await verifySignature(body, sig, 'sekret'), true);
  assert.equal(await verifySignature(body, sig.toUpperCase(), 'sekret'), true);
  assert.equal(await verifySignature(body + ' ', sig, 'sekret'), false);
  assert.equal(await verifySignature(body, null, 'sekret'), false);
  assert.equal(await verifySignature(body, 'zz' + sig.slice(2), 'sekret'), false);
  assert.equal(await verifySignature(body, sig, ''), false);
});

// ── בלי סודות ובלי מספרי טלפון פרטיים בריפו הציבורי ────────────────
test('קוד הפונקציות והמיגרציה לא מכילים מפתחות או מספרי טלפון', () => {
  for (const p of ['supabase/functions/wa-escalate/index.ts', 'supabase/functions/wa-escalate/logic.ts',
                   'supabase/functions/wa-inbound/index.ts', 'supabase/functions/wa-inbound/logic.ts',
                   'supabase/migrations/2026-12-21_wa_alerts.sql']) {
    const s = read(p);
    assert.ok(!/sb_secret_|sk-ant-|eyJhbGciOi/.test(s), p + ': secret-looking string');
    assert.ok(!/05\d[-\s]?\d{3}[-\s]?\d{4}|9725\d{8}/.test(s), p + ': phone number');
  }
});

test('wa-escalate: רק המתזמן עם מפתח השרת, בשבת לא שולחים, ורק למספר מאומת', () => {
  const s = read('supabase/functions/wa-escalate/index.ts');
  assert.match(s, /Authorization'\) !== `Bearer \$\{SERVICE_KEY\}`/);
  assert.match(s, /isShabbat\(/);
  assert.match(s, /to !== s\.verified_phone/);
  assert.match(s, /\.not\('verified_phone', 'is', null\)/);
});

test('wa-escalate: תופסים את הסבב (pending) לפני השליחה, עם הגבלת זמן לבקשה, והחדשות קודם', () => {
  const s = read('supabase/functions/wa-escalate/index.ts');
  const iClaim = s.indexOf("status: 'pending'");
  const iSend = s.indexOf('await sendTemplate(');
  assert.ok(iClaim > 0 && iSend > iClaim, 'claim before send');
  assert.match(s, /cErr\?\.code !== '23505'/);
  assert.match(s, /AbortSignal\.timeout\(/);
  assert.match(s, /order\('created_at', \{ ascending: false \}\)\.limit\(1000\)/);
  assert.match(s, /closedAlertIds\(/);
  assert.match(s, /DAILY_CAP/);
  assert.match(s, /waited: waitedText\(/);
});

test('wa-escalate: רק מתאמנים של המאמן, בלי כפולות אחרי timeout, ושורה תקועה משתחררת', () => {
  const s = read('supabase/functions/wa-escalate/index.ts');
  assert.match(s, /from\('clients'\)\.select\('email, name'\)\.eq\('coach_email', s\.coach_email\)/);
  assert.match(s, /\.filter\(m => nameOf\.has\(m\.client_email\)\)/);
  assert.match(s, /return \{ status: 'unknown', wamid: null/);
  assert.match(s, /res\.status >= 400 && res\.status < 500 \? 'failed' : 'unknown'/);
  assert.match(s, /update\(\{ status: r\.status, wamid: r\.wamid, error: r\.error \}\)/);
  const iStale = s.indexOf("error: 'stale pending'");
  assert.ok(iStale > 0 && iStale < s.indexOf("from('wa_alerts').select("), 'stale pending released before reading alerts');
});

test('wa-inbound: חתימה לפני כל דבר, עונים 200 מיד, ורק למספר העסקי שלנו', () => {
  const s = read('supabase/functions/wa-inbound/index.ts');
  const iSig = s.indexOf('verifySignature(');
  const iParse = s.indexOf('parseInbound(body)');
  assert.ok(iSig > 0 && iParse > iSig, 'signature before parse');
  assert.match(s, /EdgeRuntime\.waitUntil\(work\)/);
  assert.match(s, /inb\.phoneNumberId !== PHONE_ID/);
  assert.match(s, /SILENT_TYPES\.includes\(inb\.type\)/);
  assert.match(s, /wa_alert_replies/);
});

test('wa-inbound: לא עונים לאנשים זרים — רק לקוד אימות, ל"השב" מוכר, או למי שבאמצע תשובה', () => {
  const s = read('supabase/functions/wa-inbound/index.ts');
  assert.ok(!/notVerified|ambiguous/.test(s), 'no reply to an unverified number without a code');
  assert.match(s, /if \(r\.reason === 'hint'\) await replyText\(inb\.from, TXT\.hint/);
  assert.match(s, /old && inb\.contextId && await findQuoted\(inb\.contextId, old\.coach_email\)/);
  // סוג ההודעה נבדק רק אחרי שזוהתה ההתראה
  assert.ok(s.indexOf('resolveAlert(inb') < s.indexOf('TXT.textOnly'));
});

test('wa-inbound: תשובה נשמרת רק ממספר מאומת, ואימות כותב verified_phone רק כשהקוד תואם', () => {
  const s = read('supabase/functions/wa-inbound/index.ts');
  assert.match(s, /r\.enabled && r\.phone === inb\.from && r\.verified_phone === inb\.from/);
  assert.match(s, /r\.phone === inb\.from && r\.verify_code === code/);
  assert.match(s, /\.eq\('coach_email', row\.coach_email\)\.eq\('verify_code', code\)/);
  // ההודעה נשמרת אחרי שזוהתה ההתראה, ואם השמירה נכשלה המאמן יודע
  assert.ok(s.indexOf('resolveAlert(') < s.indexOf("from('messages').insert("));
  assert.match(s, /TXT\.saveFailed/);
});

test('מיגרציה: הגדרות בטבלה נפרדת עם RLS — הטלפון לא נחשף לכל משתמש מחובר', () => {
  const s = read('supabase/migrations/2026-12-21_wa_alerts.sql');
  assert.match(s, /create table if not exists public\.coach_wa_settings/i);
  assert.match(s, /alter table public\.coach_wa_settings enable row level security/i);
  assert.match(s, /alter table public\.wa_alerts enable row level security/i);
  assert.match(s, /alter table public\.wa_alert_replies enable row level security/i);
  assert.ok(!/alter table public\.coaches add/i.test(s), 'no phone column on coaches (co_sel is readable by every logged-in user)');
  assert.match(s, /minutes[^\n]*default 30/i);
});

test('מיגרציה: הדפדפן לא יכול לסמן מספר כמאומת, ורק מאמן יכול ליצור הגדרות', () => {
  const s = read('supabase/migrations/2026-12-21_wa_alerts.sql');
  const grants = s.match(/GRANT (INSERT|UPDATE) \(([^)]*)\) ON public\.coach_wa_settings TO authenticated/g) || [];
  assert.equal(grants.length, 2);
  for (const g of grants) assert.ok(!/verified/.test(g), g);
  assert.ok(!/GRANT[^;]*(INSERT|UPDATE)[^;(]*ON public\.coach_wa_settings TO authenticated/.test(s), 'no table-wide write grant');
  assert.match(s, /REVOKE ALL ON public\.coach_wa_settings FROM anon, authenticated/);
  assert.match(s, /EXISTS \(SELECT 1 FROM public\.coaches c WHERE c\.email = \(auth\.jwt\(\) ->> 'email'\)\)/);
  assert.match(s, /UNIQUE INDEX IF NOT EXISTS coach_wa_settings_verified_phone_uq/);
});

test('מיגרציה: סבב אחד = התראה אחת גם בריצות חופפות', () => {
  const s = read('supabase/migrations/2026-12-21_wa_alerts.sql');
  assert.match(s, /UNIQUE INDEX IF NOT EXISTS wa_alerts_round_uq\s+ON public\.wa_alerts \(coach_email, client_email, trigger_message_id\) WHERE status <> 'failed'/);
  assert.match(s, /'pending', 'sent', 'answered', 'failed', 'unknown'/);
  assert.match(s, /from_phone text/);
});

// ── כרטיס ההגדרות בפאנל המאמן ──────────────────────────────────────
test('coach.html: כרטיס התראת וואטסאפ — מוצג בלובי, שומר לטבלה הנפרדת, ונעלם אם אין טבלה', () => {
  const s = read('coach.html');
  assert.match(s, /<div id="wa-alert-settings-card"/);
  assert.match(s, /renderReferralSettings\(\);\n\s*renderWaAlertSettings\(\);/);
  assert.match(s, /from\('coach_wa_settings'\)\.upsert\(/);
  assert.match(s, /onConflict: 'coach_email'/);
  assert.match(s, /if \(error\) \{ box\.innerHTML = ''; return; \}/);
  assert.match(s, /const minutes = data\?\.minutes \|\| 30;/);
  assert.ok(!/from\('coaches'\)[^\n]*wa_alert/.test(s), 'no alert settings on coaches');
});

test('coach.html: נרמול המספר בדפדפן זהה לשרת', async () => {
  const s = read('coach.html');
  const src = s.slice(s.indexOf('function waAlertPhone(raw)'), s.indexOf('async function renderWaAlertSettings()'));
  const vm = await import('node:vm');
  const ctx = {};
  vm.runInNewContext(src + ';this.waAlertPhone=waAlertPhone;this.waAlertPhoneLocal=waAlertPhoneLocal;', ctx);
  for (const raw of ['050-123-4567', '+972 50 123 4567', '972501234567', '00972501234567', '', 'abc', '12'])
    assert.equal(ctx.waAlertPhone(raw), normalizePhone(raw), raw);
  assert.equal(ctx.waAlertPhoneLocal('972501234567'), '0501234567');
  assert.equal(ctx.waAlertPhoneLocal(null), '');
});

async function loadCard() {
  const s = read('coach.html');
  const start = s.indexOf('const WA_ALERT_MINUTES');
  const src = s.slice(start, s.indexOf('/* 🤝 COACH-BRINGS-COACH', start));
  const els = {};
  const el = id => (els[id] ??= { id, innerHTML: '', value: '', checked: false, style: {}, textContent: '' });
  const state = { row: { data: null, error: null }, upserted: null };
  const sb = { from: t => ({
    select: () => ({ eq: () => ({ maybeSingle: async () => state.row }) }),
    upsert: async (p, o) => { state.upserted = { t, p: JSON.parse(JSON.stringify(p)), o: JSON.parse(JSON.stringify(o)) }; return { error: null }; },
  }) };
  const ctx = { sb, coachEmail: 'c@x.com', esc: x => String(x), requireEdit: () => true, setTimeout: () => {},
                crypto: globalThis.crypto, document: { getElementById: el } };
  const vm = await import('node:vm');
  vm.runInNewContext(src + ';this.r=renderWaAlertSettings;this.s=saveWaAlertSettings;', ctx);
  return { ctx, els, el, state, html: () => els['wa-alert-settings-card'].innerHTML };
}

test('coach.html: הכרטיס מציג את ההגדרות השמורות, ושמירה שולחת מספר מנורמל עם קוד אימות', async () => {
  const { ctx, el, els, state, html } = await loadCard();
  state.row = { data: { enabled: true, phone: '972501234567', minutes: 60, verify_code: null, verified_phone: '972501234567' }, error: null };
  await ctx.r();
  assert.match(html(), /value="0501234567"/);
  assert.match(html(), /<option value="60" selected>שעה<\/option>/);
  assert.match(html(), /id="wa-alert-enabled" checked/);
  assert.match(html(), /✅ המספר 0501234567 מאומת/);
  assert.ok(!/wa\.me/.test(html()));

  state.row = { data: null, error: null };
  await ctx.r();
  assert.match(html(), /<option value="30" selected>חצי שעה<\/option>/);

  state.row = { data: null, error: { message: 'relation does not exist' } };
  await ctx.r();
  assert.equal(html(), '');

  // מספר חדש → קוד אימות חדש בן 6 ספרות
  Object.assign(el('wa-alert-enabled'), { checked: true });
  Object.assign(el('wa-alert-phone'), { value: '050-123-4567' });
  Object.assign(el('wa-alert-minutes'), { value: '30' });
  await ctx.s();
  assert.equal(state.upserted.t, 'coach_wa_settings');
  const { verify_code, updated_at, ...rest } = state.upserted.p;
  assert.match(verify_code, /^\d{6}$/);
  assert.ok(updated_at);
  assert.deepEqual(rest, { coach_email: 'c@x.com', enabled: true, phone: '972501234567', minutes: 30 });
  assert.deepEqual(state.upserted.o, { onConflict: 'coach_email' });

  state.upserted = null;
  Object.assign(el('wa-alert-phone'), { value: '' });
  await ctx.s();
  assert.equal(state.upserted, null);
  assert.equal(els['wa-alert-status'].textContent, 'כדי להפעיל צריך מספר וואטסאפ');

  Object.assign(el('wa-alert-phone'), { value: '12' });
  await ctx.s();
  assert.equal(state.upserted, null);
  assert.match(els['wa-alert-status'].textContent, /המספר לא נראה תקין/);
});

test('coach.html: מספר שמחכה לאימות — קישור וואטסאפ עם הקוד, ושמירה חוזרת שומרת על אותו קוד', async () => {
  const { ctx, el, state, html } = await loadCard();
  state.row = { data: { enabled: true, phone: '972501234567', minutes: 30, verify_code: '042917', verified_phone: null }, error: null };
  await ctx.r();
  assert.match(html(), /נשאר לאמת את המספר/);
  assert.match(html(), /href="https:\/\/wa\.me\/972586931163\?text=FJ%20042917"/);
  assert.match(html(), /FJ 042917/);

  Object.assign(el('wa-alert-enabled'), { checked: true });
  Object.assign(el('wa-alert-phone'), { value: '0501234567' });
  Object.assign(el('wa-alert-minutes'), { value: '60' });
  await ctx.s();
  assert.equal(state.upserted.p.verify_code, '042917');

  // החליף מספר → קוד חדש
  Object.assign(el('wa-alert-phone'), { value: '0521234567' });
  await ctx.s();
  assert.match(state.upserted.p.verify_code, /^\d{6}$/);
  assert.equal(state.upserted.p.phone, '972521234567');
});

test('coach.html: מספר מאומת — שמירה בלי קוד; זמן שלא בתפריט נשמר כמו שהוא', async () => {
  const { ctx, el, state, html } = await loadCard();
  state.row = { data: { enabled: false, phone: '972501234567', minutes: 45, verify_code: null, verified_phone: '972501234567' }, error: null };
  await ctx.r();
  assert.match(html(), /<option value="45" selected>45 דקות<\/option>/);
  Object.assign(el('wa-alert-enabled'), { checked: true });
  Object.assign(el('wa-alert-phone'), { value: '0501234567' });
  Object.assign(el('wa-alert-minutes'), { value: '45' });
  await ctx.s();
  assert.equal(state.upserted.p.verify_code, null);
  assert.equal(state.upserted.p.minutes, 45);
});
