/**
 * 스케줄 — 주일 외 예배(성탄절 등)를 관리자가 스케줄에서 빼기 (브라우저 시험)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-sched-evdel.js
 */
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-'.repeat(4);
process.env.NODE_ENV = 'test';
const path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const fails = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; fails.push(m); console.log('  ✗ ' + m + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };
const TEAM = 'Kairos';
const TABS = { '회원': [{ ID: 'm1', 이메일: 'lead@test', 이름: '김리더', 소속팀: TEAM, 역할: '팀원', 관리자여부: 'TRUE' }], '불가일정': [],
  '특별예배': [{ ID: 'XMAS1', 팀ID: TEAM, 이름: '성탄절', 날짜: require(path.join(ROOT, 'lib/weekUtil')).todayStr() }] };      // 오늘 — 다음 주일보다 앞이어도 보여야 함
const rowsOf = (tab) => (TABS[tab] = TABS[tab] || []);
const sheetsDbPath = require.resolve(path.join(ROOT, 'lib/sheetsDb'));
require.cache[sheetsDbPath] = { id: sheetsDbPath, filename: sheetsDbPath, loaded: true, exports: new Proxy({
  readAll: async (tab) => rowsOf(tab).map((r, i) => Object.assign({ __row: i + 2 }, r)),
  findWhere: async (tab, pred) => rowsOf(tab).find(pred) || null, findOne: async () => null,
  appendRow: async (tab, obj) => { rowsOf(tab).push(Object.assign({}, obj)); return {}; },
  appendRows: async (tab, objs) => { objs.forEach((o) => rowsOf(tab).push(Object.assign({}, o))); return {}; },
  updateRow: async (tab, row, obj) => { const t = rowsOf(tab); t[row - 2] = Object.assign({}, obj); delete t[row - 2].__row; return {}; },
  updateCells: async (tab, cells) => { const t = rowsOf(tab); cells.forEach((c) => { if (t[c.row - 2]) t[c.row - 2][c.header] = c.value; }); return {}; },
  deleteRow: async (tab, row) => { rowsOf(tab).splice(row - 2, 1); return {}; },
  deleteRows: async (tab, rows) => { rows.slice().sort((a, b) => b - a).forEach((row) => rowsOf(tab).splice(row - 2, 1)); return {}; },
  invalidate: () => {}, folderId: () => 'FOLDER', getSetting: async (k, f) => f,
}, { get: (t, k) => (k in t ? t[k] : async () => null) }) };
const gaPath = require.resolve(path.join(ROOT, 'lib/googleAuth'));
require.cache[gaPath] = { id: gaPath, filename: gaPath, loaded: true, exports: new Proxy({ serviceAuth: () => ({ getAccessToken: async () => ({ token: 'fake' }) }) }, { get: (t, k) => (k in t ? t[k] : () => ({})) }) };
const tcPath = require.resolve(path.join(ROOT, 'lib/teamContext'));
const realTc = require(tcPath);
require.cache[tcPath] = { id: tcPath, filename: tcPath, loaded: true, exports: Object.assign({}, realTc, { resolve: async () => ({ current: TEAM, teams: [TEAM], member: { 이름: '김리더', 이메일: 'lead@test' }, isAdmin: true }), teamSwitcher: () => '' }) };
const honPath = require.resolve(path.join(ROOT, 'lib/honorific'));
require.cache[honPath] = { id: honPath, filename: honPath, loaded: true, exports: new Proxy({ pastorSet: async () => new Set() }, { get: (t, k) => (k in t ? t[k] : () => '') }) };

(async () => {
  const { chromium } = require('playwright');
  const express = require('express');
  const app = express();
  app.use(express.urlencoded({ extended: true })); app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => { req.session = { uid: 'lead@test' }; next(); });
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(require(path.join(ROOT, 'routes/live')));
  app.use(require(path.join(ROOT, 'routes/schedule')));
  app.use(require(path.join(ROOT, 'routes/events')));
  const server = http.createServer(app); await new Promise((r) => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port;
  const br = await chromium.launch({ args: ['--no-sandbox'] });
  const errs = [];
  const ctx = await br.newContext({ viewport: { width: 1024, height: 1366 }, locale: 'ko-KR' });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(e.message));
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE + '/schedule?team=' + TEAM);
  await page.waitForFunction(() => typeof stDay === 'function' && window.ST && ST.rows && ST.rows.length, null, { timeout: 15000 }).catch(() => {});
  const key = await page.evaluate(() => { const r = (ST.rows || []).find((x) => x.event); return r ? r.key : ''; });
  ok(!!key, '스케줄에 성탄절 줄이 있음', key);
  // 연습일 창 — 시간은 목록에서
  await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate((k) => stPractice(k), key); await sleep(400);
  await page.selectOption('#prH', '05'); await page.selectOption('#prM', '30'); await page.fill('#prPlace', '소예배실');
  if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '-sheet.png' });
  ok(await page.evaluate(() => { const s = document.querySelector('.yc-sh') || document.body, r = [...document.querySelectorAll('#prH, #prM, #prPlace')].map((x) => x.getBoundingClientRect()); return r.every((x) => x.left >= 0 && x.right <= innerWidth && x.height >= 40); }), '연습 시간 두 칸이 폰 안에');
  await page.evaluate((k) => stPracSave(k, 'set'), key); await sleep(900); ok(rowsOf('연습일정').some((r) => r['비고'] === '오전 5시 30분 소예배실'), '연습 시간 · 장소 저장', rowsOf('연습일정'));
  await page.evaluate((k) => stPractice(k), key); await sleep(400); ok(await page.evaluate(() => el('prH').value + ':' + el('prM').value + ' ' + el('prPlace').value) === '05:30 소예배실', '다시 열면 그대로 골라져 있음');
  await page.evaluate(() => YC.close()); await page.setViewportSize({ width: 1024, height: 1366 }); await sleep(200);
  await page.evaluate((k) => stDay(k), key); await sleep(400);
  ok(await page.evaluate(() => !!document.querySelector('.s13-evdel button') && /스케줄에서 빼기/.test(document.querySelector('.s13-evdel button').textContent)), '날짜를 누른 창에 「이 날 스케줄에서 빼기」 (관리자)');
  await page.evaluate(() => document.querySelector('.s13-evdel button').click());
  await sleep(3000);
  ok(rowsOf('특별예배').length === 0, '특별예배에서 지워짐', rowsOf('특별예배'));
  ok(/\/schedule/.test(page.url()), '스케줄 화면으로 돌아옴', page.url());
  ok(errs.length === 0, '화면 오류 없음', errs);
  await br.close(); server.close();
  console.log('\n통과 ' + pass + ' · 실패 ' + fail); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
