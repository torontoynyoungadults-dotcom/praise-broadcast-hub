/**
 * 주일 외 예배 추가 · 고치기에서 연습 날짜 정하기 (routes/events.js) (브라우저 시험)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-events-practice.js [화면 저장 폴더]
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
let ADMIN = true;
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
require.cache[tcPath] = { id: tcPath, filename: tcPath, loaded: true, exports: Object.assign({}, realTc, { resolve: async () => ({ current: TEAM, teams: [TEAM], member: { 이름: '김리더', 이메일: 'lead@test' }, isAdmin: ADMIN }), teamSwitcher: () => '' }) };
const honPath = require.resolve(path.join(ROOT, 'lib/honorific'));
require.cache[honPath] = { id: honPath, filename: honPath, loaded: true, exports: new Proxy({ pastorSet: async () => new Set() }, { get: (t, k) => (k in t ? t[k] : (...a) => (k === 'forPos' || k === 'forTeam' ? String(a[1] || '') : '')) }) };

const dh = require(path.join(ROOT, 'lib/dateHead'));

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
  app.post('/api/:fn', (req, res, next) => (/^worship/.test(req.params.fn) ? res.json({ ok: true, result: req.params.fn === 'worshipCfgLoad' ? { team: [], mine: [] } : { songs: {}, team: [], mine: [], sheets: [] } }) : next()));
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(require(path.join(ROOT, 'routes/home'))); app.use(require(path.join(ROOT, 'routes/events'))); app.use(require(path.join(ROOT, 'routes/notices')));
  app.use(require(path.join(ROOT, 'routes/conti')));
  app.use(require(path.join(ROOT, 'routes/live')));
  let server = http.createServer(app); await new Promise((r) => server.listen(0, r)); const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT, D = plus(DATE, 11), P1 = plus(D, -2), P2 = plus(D, -5), ev = () => rowsOf('특별예배'), pr = () => rowsOf('연습일정').filter((r) => /^ev-/.test(r['대상']));
  const md = (d) => Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10));
  const br = await chromium.launch({ args: ['--no-sandbox'] }), ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', serviceWorkers: 'block' });
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
  const U = BASE + '/events?team=' + TEAM, A = '.e13-add form ', E = '.e13-edit form.e14-form ', text = async () => (await page.textContent('#ph-tabbody')).replace(/\s+/g, ' '), shot = async (n) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, n + '.png'), fullPage: true }); };
  const send = async (q) => { await page.click(q + 'button[type=submit]'); await sleep(900); };

  console.log('■ 추가할 때 연습 날짜'); await page.goto(U); await page.click('.e13-add > summary');
  await page.fill(A + '[name="이름"]', '신년 예배'); await page.fill(A + '[name="날짜"]', D); await page.locator(A + '[name="날짜"]').dispatchEvent('change');
  ok(await page.getAttribute(A + '[name="연습날짜"]', 'max') === D && await page.getAttribute(A + '[name="연습날짜"]', 'min') === plus(D, -28), '고를 수 있는 날 = 4주 전 ~ 당일');
  await page.fill(A + '[name="연습날짜"]', P1); await page.selectOption(A + '[name="예배시간_h"]', '05'); await page.selectOption(A + '[name="예배시간_m"]', '30'); ok(await page.isDisabled(A + '[name="리허설시간_m"]'), '시를 안 고르면 분 칸 잠김'); await page.selectOption(A + '[name="연습시간_h"]', '19'); await page.fill(A + '[name="연습장소"]', '본당'); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '폰에서 옆으로 넘치지 않음'); await shot('ev-add'); await send(A);
  ok(ev().length === 1 && pr().length === 1 && pr()[0]['대상'] === 'ev-' + ev()[0]['ID'] && pr()[0]['날짜'] === P1 && pr()[0]['비고'] === '오후 7시 본당', '예배와 연습일이 함께 저장', pr());
  ok((await text()).includes('연습 ' + md(P1)) && (await text()).includes('오후 7시 본당'), '카드에 연습 날짜 · 장소'); await shot('ev-list');

  ok(ev()[0]['예배시간'] === '05:30' && ev()[0]['리허설시간'] === '' && (await text()).includes('예배 오전 5시 30분'), '새벽 5시 30분이 오전으로', ev()[0]);
  { rowsOf('찬양편성').push({ 팀ID: TEAM, 날짜: D, 행사ID: ev()[0]['ID'], 포지션: '드럼', 이름: '김리더' }); const cal = async () => (await fetch(BASE + '/cal/serve?team=' + TEAM + '&key=ev-' + ev()[0]['ID'] + '&kind=sun&to=ics')).text(), D8 = D.replace(/-/g, ''); let c = await cal();
    ok(c.includes('DTSTART;TZID=America/Toronto:' + D8 + 'T053000') && c.includes('T070000'), '캘린더도 오전 5시 30분', c.slice(-700)); ev()[0]['예배시간'] = ''; c = await cal(); ok(c.includes('DTSTART;VALUE=DATE:' + D8) && !c.includes('T111500'), '시간을 안 정하면 하루 종일 일정 (주일 시간으로 안 들어감)', c.slice(-700)); ev()[0]['예배시간'] = '05:30'; }
  console.log('■ 고치기'); await page.goto(U); await page.click('.e13-edit summary'); await shot('ev-edit'); ok(await page.inputValue(E + '[name="연습날짜"]') === P1, '지금 연습 날짜가 채워져 있음');
  ok(await page.inputValue(E + '[name="예배시간_h"]') === '05' && await page.inputValue(E + '[name="예배시간_m"]') === '30' && await page.inputValue(E + '[name="연습시간_h"]') === '19' && await page.inputValue(E + '[name="연습장소"]') === '본당', '지금 시간이 골라져 있음'); const n0 = pr()[0]['ID']; await send(E); ok(pr().length === 1 && pr()[0]['ID'] === n0, '안 바꾸고 저장하면 그대로');
  await page.goto(U); await page.click('.e13-edit summary'); await page.fill(E + '[name="연습날짜"]', P2); await send(E); ok(pr().length === 1 && pr()[0]['날짜'] === P2, '날짜 바꾸기', pr());
  await page.goto(U); await page.click('.e13-edit summary'); await page.check(E + '[name="연습없음"]'); ok(await page.isDisabled(E + '[name="연습날짜"]'), '「따로 연습하지 않아요」 → 칸 잠김'); await send(E); ok(/연습 없음/.test(await text()), '연습 없음', pr());
  await page.goto(U); await page.click('.e13-edit summary'); await page.uncheck(E + '[name="연습없음"]'); await page.fill(E + '[name="연습날짜"]', ''); await send(E); ok(pr().length === 0 && /연습 미정/.test(await text()), '비우면 연습 미정', pr());

  console.log('■ 그 밖에'); const post = (b) => fetch(BASE + '/events/add', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(b) });
  let r = await post({ team: TEAM, 이름: '부흥회', 날짜: D, 연습칸: '1', 연습날짜: plus(D, 3) }); ok(/prac=no/.test(r.headers.get('location') || '') && ev().length === 2 && pr().length === 0, '예배 뒤 날짜는 막고 안내', r.headers.get('location'));
  ADMIN = false; await post({ team: TEAM, 이름: '몰래', 날짜: D, 연습칸: '1', 연습날짜: P1 }); ok(ev().length === 2 && pr().length === 0, '관리자가 아니면 추가 안 됨'); await page.goto(U); ok(!await page.locator('.e14-form').count(), '추가 칸도 안 보임');
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
