/**
 * 라이브 악보를 닫으면 콘티가 바로 뜨는지 (서버가 느려도 · 안내 화면 없이) · 그 뒤 새 내용으로 바뀌는지
 *   NODE_PATH=$(npm root -g) node scripts/e2e-live-close.js
 */
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-'.repeat(4);
process.env.NODE_ENV = 'test';
const path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const fails = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; fails.push(m); console.log('  ✗ ' + m + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };
const TEAM = 'Kairos', SHOT = process.argv[2] || '';
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const plus = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const DATE = (() => { const d = new Date(); d.setHours(12); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7)); return iso(d); })();   // 다음 주일
const song = (o) => Object.assign({ 팀ID: TEAM, 날짜: DATE, 행사ID: '', 구분: '콘티', Key: 'G', BPM: '72', 송폼: 'V1-C', 유튜브: '', 팀: '' }, o);
const TABS = { '회원': [{ ID: 'm1', 이메일: 'lead@test', 이름: '김리더', 소속팀: TEAM, 역할: '팀원', 관리자여부: 'TRUE' }], '찬양팀': [{ 팀명: TEAM, 활성여부: 'TRUE' }], '녹음': [], '특별예배': [], '설정': [],
  '찬양콘티': [
    song({ ID: 'A', 순서: 1, 제목: 'Way Maker', 팀: 'Sinach' }), song({ ID: 'B', 순서: 2, 제목: 'Holy Forever', 팀: 'Bethel' }), song({ ID: 'C', 순서: 3, 제목: 'Amazing Grace' }), song({ ID: 'D', 순서: 4, 제목: 'Goodness of God' }),
    song({ ID: 'P1', 날짜: '2026-11-01', 순서: 1, 제목: '은혜', 팀: '마커스워십', Key: 'A' }), song({ ID: 'P2', 날짜: '2026-09-06', 순서: 2, 제목: '은혜', 팀: '마커스워십', Key: 'Bb' }), song({ ID: 'P3', 날짜: '2026-09-06', 순서: 1, 제목: '주님의 사랑', 팀: '어노인팅' })],
  '찬양편성': [['2026-11-01', '인도자', '강산'], ['2026-11-01', '드럼', '조혜성'], ['2026-11-01', '음향', '박음향'], ['2026-09-06', '인도자', '김리더'], ['2026-09-06', '드럼', '조혜성'], [DATE, '인도자', '김리더'], [DATE, '드럼', '조혜성'], [DATE, '베이스', '이베이스'], [DATE, '음향', '박음향']].map((x, i) => ({ ID: 'l' + i, 팀ID: TEAM, 날짜: x[0], 포지션: x[1], 이름: x[2], 행사ID: '' })),
  '악보저장소': [{ ID: 'OWN', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 'D', 제목: 'gog', 파일링크: '/sheet/OWNOWNOWNOWN' }] };
const rowsOf = (tab) => (TABS[tab] = TABS[tab] || []);
const sheetsDbPath = require.resolve(path.join(ROOT, 'lib/sheetsDb'));
require.cache[sheetsDbPath] = { id: sheetsDbPath, filename: sheetsDbPath, loaded: true, exports: new Proxy({
  readAll: async (tab) => rowsOf(tab).map((r, i) => Object.assign({ __row: i + 2 }, r)),
  findWhere: async (tab, pred) => rowsOf(tab).find(pred) || null, findOne: async (tab, c, v) => rowsOf(tab).find((r) => r[c] === v) || null,
  appendRow: async (tab, obj) => { rowsOf(tab).push(Object.assign({}, obj)); return {}; },
  appendRows: async (tab, objs) => { objs.forEach((o) => rowsOf(tab).push(Object.assign({}, o))); return {}; },
  updateRow: async (tab, row, obj) => { const t = rowsOf(tab); t[row - 2] = Object.assign({}, obj); delete t[row - 2].__row; return {}; },
  updateCells: async (tab, cells) => { const t = rowsOf(tab); cells.forEach((c) => { if (t[c.row - 2]) t[c.row - 2][c.header] = c.value; }); return {}; },
  deleteRow: async (tab, row) => { rowsOf(tab).splice(row - 2, 1); return {}; },
  deleteRows: async (tab, rows) => { rows.slice().sort((a, b) => b - a).forEach((row) => rowsOf(tab).splice(row - 2, 1)); return {}; },
  invalidate: () => {}, folderId: () => 'FOLDER', getSetting: async (k, f) => f,
}, { get: (t, k) => (k in t ? t[k] : async () => null) }) };
const FILES = {};
const fbPath = require.resolve(path.join(ROOT, 'lib/fileBytes'));
require.cache[fbPath] = { id: fbPath, filename: fbPath, loaded: true, exports: { get: async (l) => FILES[l] || null } };
const dsPath = require.resolve(path.join(ROOT, 'lib/driveStore'));
require.cache[dsPath] = { id: dsPath, filename: dsPath, loaded: true, exports: new Proxy({ uploadPublic: async (f, file) => { const l = '/sheet/NEW' + Object.keys(FILES).length + 'XXXXXXXX'; FILES[l] = file.buffer; return l; } }, { get: (t, k) => (k in t ? t[k] : async () => '') }) };
const gaPath = require.resolve(path.join(ROOT, 'lib/googleAuth'));
require.cache[gaPath] = { id: gaPath, filename: gaPath, loaded: true, exports: new Proxy({ serviceAuth: () => ({ getAccessToken: async () => ({ token: 'fake' }) }) }, { get: (t, k) => (k in t ? t[k] : () => ({})) }) };
const tcPath = require.resolve(path.join(ROOT, 'lib/teamContext'));
const realTc = require(tcPath);
require.cache[tcPath] = { id: tcPath, filename: tcPath, loaded: true, exports: Object.assign({}, realTc, { resolve: async () => ({ current: TEAM, teams: [TEAM], member: { 이름: '김리더', 이메일: 'lead@test' }, isAdmin: true }), teamSwitcher: () => '' }) };
const honPath = require.resolve(path.join(ROOT, 'lib/honorific'));
require.cache[honPath] = { id: honPath, filename: honPath, loaded: true, exports: new Proxy({ pastorSet: async () => new Set() }, { get: (t, k) => (k in t ? t[k] : (...a) => (k === 'forPos' || k === 'forTeam' ? String(a[1] || '') : '')) }) };

(async () => {
  const { chromium } = require('playwright'), { PDFDocument, StandardFonts } = require('pdf-lib'), express = require('express');
  const mk = async (pages) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.HelveticaBold); pages.forEach((ls) => { const p = d.addPage([612, 792]); ls.forEach((t, i) => p.drawText(t, { x: 60, y: 720 - i * 30, size: 20, font: f })); for (let s = 0; s < 6; s++) for (let l = 0; l < 5; l++) p.drawLine({ start: { x: 50, y: 560 - s * 80 - l * 7 }, end: { x: 560, y: 560 - s * 80 - l * 7 } }); }); return Buffer.from(await d.save()); };
  // 표지(목차) · Holy Forever 2장 · Way Maker 1장 · Amazing Grace 2장 — 콘티 순서와 다르게
  const PACK = await mk([['Way Maker', 'Holy Forever', 'Amazing Grace'], ['Holy Forever'], ['page two'], ['1. Way Maker'], ['Amazing Grace'], ['last']]);
  const SCAN = await mk([[], [], [], []]);
  const app = express();
  app.use(express.urlencoded({ extended: true })); app.use(express.json());
  app.use((req, res, next) => { req.session = { uid: 'lead@test', email: 'lead@test' }; next(); });
  let MODE = '';
  app.get('/sheet/:id', (req, res, next) => { if (MODE) return next(); const b = FILES['/sheet/' + req.params.id]; b ? res.type('pdf').send(b) : res.status(404).end(); });
  app.use((req, res, next) => { if (MODE === 'hang') return; if (MODE === '503') return res.status(503).send('bad gateway'); next(); });
  let SLOW = 0; app.use((req, res, next) => (SLOW && req.path === '/conti' ? setTimeout(next, SLOW) : next()));
  app.post('/api/:fn', (req, res, next) => (/^worship/.test(req.params.fn) ? res.json({ ok: true, result: req.params.fn === 'worshipCfgLoad' ? { team: [], mine: [] } : { songs: {}, team: [], mine: [], sheets: [] } }) : next()));
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(require(path.join(ROOT, 'routes/home')));
  app.use(require(path.join(ROOT, 'routes/conti')));
  app.use(require(path.join(ROOT, 'routes/live')));
  let server = http.createServer(app); await new Promise((r) => server.listen(0, r)); const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT, Q = 'team=' + TEAM + '&date=' + DATE;
  FILES['/sheet/OWNOWNOWNOWN'] = PACK;
  const br = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' });
  let page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
  const open = async (url, ms) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(url + ' ' + e.message)); const t = Date.now(); let err = ''; try { await p.goto(BASE + url, { timeout: ms || 20000, waitUntil: 'domcontentloaded' }); } catch (e) { err = String(e.message).split('\n')[0]; } await sleep(700);
    const text = err ? '' : await p.evaluate(() => document.body.innerText); return { p, err, ms: Date.now() - t, text }; };
  const drawn = (p) => p.waitForFunction(() => window.YNPractice && YNPractice.current() && YNPractice.current().perf().drawn, null, { timeout: 15000 }).then(() => true, () => false);
  await page.goto(BASE + '/conti?' + Q); await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await page.reload(); await sleep(500);
  const live = async () => { await page.goto(BASE + '/conti/practice?' + Q); await drawn(page); }, shut = () => page.evaluate(() => { const t = Date.now(); YNPractice.current().close(); return { view: !!document.querySelector('.pv'), msg: /돌아가는 중/.test(document.body.innerText) }; });
  await live(); await sleep(2500);                                                     // 콘티를 미리 받아 둠
  SLOW = 1500; let t = Date.now(); const s = await shut(); await page.waitForSelector('.cn-songs'); const ms = Date.now() - t;
  ok(!s.msg && s.view, '닫는 순간 안내 글 없이 보던 악보 그대로', s); ok(ms < 1000, '서버가 1.5초 걸려도 콘티는 바로 (' + ms + 'ms)');
  ok(page.url() === BASE + '/conti?' + Q, '주소는 그대로', page.url()); ok(await page.evaluate(() => !document.documentElement.hasAttribute('data-held')), '표시 지움');
  await page.evaluate(() => { window.__same = document.querySelector('.cn-songs'); }); await sleep(3500); ok(await page.evaluate(() => document.contains(window.__same)), '달라진 게 없으면 화면을 다시 그리지 않음');
  SLOW = 0; await live(); await sleep(2500); rowsOf('찬양콘티').find((r) => r['ID'] === 'A')['제목'] = 'New Title'; SLOW = 800;
  await shut(); await page.waitForSelector('.cn-songs'); ok(/Way Maker/.test(await page.textContent('.cn-songs')), '먼저 받아 둔 콘티'); await page.waitForFunction(() => /New Title/.test(document.querySelector('.cn-songs').textContent), null, { timeout: 8000 }); ok(true, '그 사이 바뀐 곡은 곧 저절로 새로');
  await page.evaluate(async () => { const c = await caches.open('ph-pages-v1'); for (const k of await c.keys()) await c.delete(k); }); SLOW = 0; await live(); SLOW = 3500; await page.evaluate(async () => { const c = await caches.open('ph-pages-v1'); for (const k of await c.keys()) await c.delete(k); });
  await shut(); await sleep(2300); ok(true, '받아 둔 게 없으면 서버에서'); await page.waitForSelector('.cn-songs', { timeout: 9000 }); ok(page.url() === BASE + '/conti?' + Q, '느려도 결국 콘티로', page.url());
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
