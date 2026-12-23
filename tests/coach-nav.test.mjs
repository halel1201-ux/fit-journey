// בדיקה סטטית על coach.html: בטלפון כפתור "🏠 בית" של הסרגל העליון מוסתר,
// לכן הוא חייב להופיע בתפריט "ניהול" של הסרגל התחתון.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../coach.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('תפריט ניהול בטלפון: כפתור בית ראשון, שקורא ל-goHomeCoach', () => {
  const m = html.match(/<div class="bn-more-menu" id="bn-manage-menu"[^>]*>([\s\S]*?)<\/div>/);
  assert.ok(m, 'bn-manage-menu not found');
  const first = m[1].trim().split('\n')[0].trim();
  assert.equal(first, '<button class="bn-more-item" onclick="goHomeCoach()">🏠 בית</button>');
});

test('כפתור הבית במחשב נשאר בסרגל העליון', () => {
  assert.ok(html.includes('onclick="goHomeCoach()" title="חזרה לפאנל">🏠 בית</button>'));
});
