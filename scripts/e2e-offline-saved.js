/**
 * 오프라인 저장 — 저장한 예배가 앱을 껐다 켜도 열리는지 (느린 인터넷 · 서버 고장 · 인터넷 없음 · 보관함이 찼을 때) (브라우저 시험)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-offline-saved.js [화면 저장 폴더]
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

  console.log('■ 저장');
  await page.goto(BASE + '/conti?' + Q); await page.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await page.reload(); await sleep(500);
  const btn = page.locator('[data-off-save]').first();
  ok(await btn.isVisible() && /저장/.test(await btn.textContent()), '콘티 화면에 작은 저장 단추');
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '폰에서 옆으로 넘치지 않음');
  if (SHOT) await page.screenshot({ path: path.join(SHOT, 'off1.png') });
  await btn.click(); await page.waitForFunction(() => /저장됨/.test(document.querySelector('[data-off-save]').textContent), null, { timeout: 60000 }).catch(() => {});
  ok(/저장됨/.test(await btn.textContent()), '다 받으면 「저장됨」', await btn.textContent());
  await sleep(300); if (SHOT) await page.screenshot({ path: path.join(SHOT, 'off2.png') });
  await page.reload(); await sleep(600); ok(/저장됨/.test(await page.locator('[data-off-save]').first().textContent()), '다시 열어도 「저장됨」');
  await page.goto(BASE + '/conti?team=' + TEAM + '&date=' + plus(DATE, 7)); await sleep(500); ok(!/저장됨/.test(await page.locator('[data-off-save]').first().textContent()), '저장하지 않은 주는 「저장」 그대로');
  const home = await open('/'); ok(!home.err, '홈 열림', home.err); await home.p.close();

  console.log('■ 다른 화면 90개를 연 뒤 (보관함이 차서 밀려나는지)');
  await page.evaluate(async (a) => { for (let i = 1; i <= 90; i++) { const c = await caches.open('ph-pages-v1'); await c.put(location.origin + '/library?x=' + i, new Response('<html>x</html>', { headers: { 'Content-Type': 'text/html' } })); } }, 0);
  for (let i = 1; i <= 3; i++) await page.goto(BASE + '/conti?team=' + TEAM + '&date=' + plus(DATE, -7 * i));
  await sleep(500); await page.close();

  console.log('■ 인터넷이 아주 느림 (연결은 되는데 답이 없음)'); MODE = 'hang';
  let r = await open('/conti?' + Q); ok(!r.err && /Way Maker/.test(r.text) && r.ms < 8000, '저장한 콘티가 8초 안에 열림', [r.err, r.ms]); await r.p.close();
  console.log('■ 서버가 고장 (503)'); server.closeAllConnections(); MODE = '503';
  r = await open('/conti?' + Q); ok(!r.err && /Way Maker/.test(r.text), '저장한 콘티가 열림', [r.err, r.text.slice(0, 60)]); await r.p.close();

  console.log('■ 인터넷 없음 — 앱을 껐다 켬'); server.closeAllConnections(); await new Promise((x) => server.close(x));
  r = await open('/'); ok(!r.err && /Way Maker/.test(r.text), '시작 화면(/)', [r.err, r.text.slice(0, 80)]); if (SHOT) await r.p.screenshot({ path: path.join(SHOT, 'off3.png') }); await r.p.close();
  r = await open('/conti?team=' + TEAM); ok(!r.err && /Way Maker/.test(r.text), '콘티 메뉴 (날짜 없는 주소) → 저장한 콘티', [r.err, r.text.slice(0, 80)]); await r.p.close();
  r = await open('/conti?' + Q); ok(!r.err && /Way Maker/.test(r.text), '저장한 콘티', [r.err, r.text.slice(0, 80)]);
  ok(await r.p.evaluate(() => { const c = document.querySelector('.c2-live'); return !!c && getComputedStyle(c).backgroundColor === 'rgb(15, 26, 22)'; }), '모양(스타일)도 그대로'); if (SHOT) await r.p.screenshot({ path: path.join(SHOT, 'off4.png') });
  await r.p.click('.c2-live'); await sleep(500); ok(/\/conti\/practice/.test(r.p.url()) && await drawn(r.p), '콘티에서 라이브 악보를 눌러 악보가 그려짐', r.p.url()); await r.p.close();
  r = await open('/practice-conti?team=' + TEAM); ok(!r.err && /Way Maker|저장해 둔/.test(r.text), '금요 연습', [r.err, r.text.slice(0, 80)]); await r.p.close();
  r = await open('/conti?team=' + TEAM + '&date=' + plus(DATE, 70)); ok(!r.err && /저장해 둔/.test(r.text) && await r.p.locator('a[href*="' + DATE + '"]').count() > 0, '저장 안 한 화면 → 저장해 둔 예배 목록', [r.err, r.text.slice(0, 120)]); if (SHOT) await r.p.screenshot({ path: path.join(SHOT, 'off5.png') });
  if (!r.err && await r.p.locator('a[href*="/conti?"]').count()) { await r.p.locator('a[href*="/conti?"]').first().click(); await sleep(900); ok(/Way Maker/.test(await r.p.evaluate(() => document.body.innerText)), '목록에서 눌러 열림'); } await r.p.close();
  r = await open('/admin'); ok(!r.err && /저장해 둔/.test(r.text), '저장할 수 없는 화면(관리)도 브라우저 오류 대신 목록', [r.err, r.text.slice(0, 80)]); await r.p.close();
  console.log('■ 비행기 모드'); await ctx.setOffline(true);
  r = await open('/'); ok(!r.err && /인터넷이 없어서/.test(r.text) && await r.p.locator('.off-strip a').count() === 1, '맨 위에 안내 한 줄 + 저장해 둔 예배 링크', [r.err, r.text.slice(0, 80)]); if (SHOT) await r.p.screenshot({ path: path.join(SHOT, 'off6.png') });
  if (!r.err) { await r.p.locator('.off-strip a').first().click(); await sleep(1200); ok(/date=/.test(r.p.url()) && /Way Maker/.test(await r.p.evaluate(() => document.body.innerText)), '눌러서 저장한 콘티로', r.p.url());
    await r.p.locator('[data-off-save]').first().click(); await sleep(200); ok(await r.p.locator('[data-off-del]').isVisible(), '저장됨 → 지우기'); await r.p.click('[data-off-del]'); await sleep(600);
    ok(!/저장됨/.test(await r.p.locator('[data-off-save]').first().textContent()) && await r.p.evaluate((d) => caches.open('ph-pages-v1').then((c) => c.keys()).then((k) => !k.some((x) => x.url.includes(d))), DATE), '지우면 화면도 지워짐'); } await r.p.close();
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
