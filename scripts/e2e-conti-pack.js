/**
 * 콘티 — ① 이전 콘티에서 가져오기: 곡 제목 · 원곡팀 검색 + 그 날 섰던 멤버   ② 여러 곡이 든 PDF 하나 올리고 곡별 페이지 연결 (브라우저 시험)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-conti-pack.js [화면 저장 폴더]
 */
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-'.repeat(4);
process.env.NODE_ENV = 'test';
const path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const fails = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; fails.push(m); console.log('  ✗ ' + m + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };
const TEAM = 'Kairos', DATE = '2026-12-27', SHOT = process.argv[2] || '';
const song = (o) => Object.assign({ 팀ID: TEAM, 날짜: DATE, 행사ID: '', 구분: '콘티', Key: 'G', BPM: '72', 송폼: 'V1-C', 유튜브: '', 팀: '' }, o);
const TABS = { '회원': [{ ID: 'm1', 이메일: 'lead@test', 이름: '김리더', 소속팀: TEAM, 역할: '팀원', 관리자여부: 'TRUE' }], '찬양팀': [{ 팀명: TEAM, 활성여부: 'TRUE' }], '녹음': [], '특별예배': [], '설정': [],
  '찬양콘티': [
    song({ ID: 'A', 순서: 1, 제목: 'Way Maker', 팀: 'Sinach' }), song({ ID: 'B', 순서: 2, 제목: 'Holy Forever', 팀: 'Bethel' }), song({ ID: 'C', 순서: 3, 제목: 'Amazing Grace' }), song({ ID: 'D', 순서: 4, 제목: 'Goodness of God' }),
    song({ ID: 'P1', 날짜: '2026-11-01', 순서: 1, 제목: '은혜', 팀: '마커스워십', Key: 'A' }), song({ ID: 'P2', 날짜: '2026-09-06', 순서: 2, 제목: '은혜', 팀: '마커스워십', Key: 'Bb' }), song({ ID: 'P3', 날짜: '2026-09-06', 순서: 1, 제목: '주님의 사랑', 팀: '어노인팅' })],
  '찬양편성': [['2026-11-01', '인도자', '강산'], ['2026-11-01', '드럼', '조혜성'], ['2026-11-01', '음향', '박음향'], ['2026-09-06', '인도자', '김리더']].map((x, i) => ({ ID: 'l' + i, 팀ID: TEAM, 날짜: x[0], 포지션: x[1], 이름: x[2], 행사ID: '' })),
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
  app.get('/sheet/:id', (req, res) => { const b = FILES['/sheet/' + req.params.id]; b ? res.type('pdf').send(b) : res.status(404).end(); });
  app.use(express.static(path.join(ROOT, 'public')));
  app.use(require(path.join(ROOT, 'routes/conti')));
  app.use(require(path.join(ROOT, 'routes/live')));
  const server = http.createServer(app); await new Promise((r) => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port, URL0 = BASE + '/conti?team=Kairos&date=' + DATE;
  const br = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', serviceWorkers: 'block' });
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
  const shot = async (sel, n) => { if (SHOT) await page.locator(sel).first().screenshot({ path: path.join(SHOT, n + '.png') }); };
  await page.goto(URL0);

  console.log('■ 이전 콘티 검색');
  await page.click('.v13-addbtn'); await page.click('.a13-tabs button:nth-child(3)');
  await page.fill('[data-cn-isearch]', '마커스');
  let t = await page.textContent('[data-cn-ifound]');
  ok(/은혜/.test(t) && !/주님의 사랑/.test(t) && await page.locator('.cn-iocc').count() === 2, '원곡팀 「마커스」 → 은혜, 부른 날 2번', t);
  ok(/드럼 조혜성/.test(t) && /인도자/.test(t) && !/박음향/.test(t), '그 날 섰던 멤버가 보임 (음향 제외)', t);
  await shot('[data-cn-import]', 'search');
  await page.fill('[data-cn-isearch]', '주님의'); ok(/어노인팅/.test(await page.textContent('[data-cn-ifound]')), '곡 제목으로도 찾음');
  await page.fill('[data-cn-isearch]', '마커스'); await page.locator('.cn-iocc input').nth(1).check();
  await page.click('[data-cn-import] button[type=submit]'); await sleep(1500);
  const got = rowsOf('찬양콘티').find((r) => r['날짜'] === DATE && r['제목'] === '은혜');
  ok(got && got['Key'] === 'Bb', '고른 날(Key Bb)의 곡을 가져옴', got);
  if (got) rowsOf('찬양콘티').splice(rowsOf('찬양콘티').indexOf(got), 1);

  console.log('■ PDF 하나 → 곡별 페이지');
  await page.goto(URL0); await page.click('.cn-pack > summary');
  const vals = () => page.$$eval('.cn-pack > form [data-cn-pages]', (a) => a.map((x) => x.value));
  const F = '.cn-pack > form ';
  await page.setInputFiles(F + 'input[type=file]', { name: 'pack.pdf', mimeType: 'application/pdf', buffer: PACK });
  await page.waitForSelector(F + '.cn-splitth'); await sleep(800);
  let v = await vals();
  ok(JSON.stringify(v) === '["4","2-3","5-6",""]', '목차는 건너뛰고 순서가 달라도 페이지를 찾음 · 악보 있는 곡은 비워 둠', v);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '폰에서 옆으로 넘치지 않음');
  await shot('.cn-pack', 'pack');
  const t0 = Date.now(); await page.click(F + '[data-cn-splitgo]');
  await page.waitForSelector('.cn-topmsg'); console.log('    저장까지 ' + (Date.now() - t0) + 'ms');
  ok(/3곡에 페이지를 연결/.test(await page.textContent('.cn-topmsg')), '올리기 한 번으로 3곡 연결');
  await sleep(4000);
  const files = (id) => rowsOf('악보저장소').filter((r) => r['곡ID'] === id);
  const PL = async (id) => (await PDFDocument.load(FILES[files(id)[0]['파일링크']])).getPageCount();
  ok(['A', 'B', 'C'].every((id) => files(id).length === 1 && !files(id)[0]['쪽'] && /헤더/.test(files(id)[0]['메모'])), '뒤에서 곡마다 머리말 악보로 바뀜', files('B'));
  ok(await PL('A') === 1 && await PL('B') === 2 && await PL('C') === 2, '곡마다 그 페이지만 들어 있음');
  ok(files('D').length === 1, '이미 악보가 있는 곡은 그대로');
  if (SHOT) require('fs').writeFileSync(path.join(SHOT, 'B.pdf'), FILES[files('B')[0]['파일링크']]);

  console.log('■ 다시 연결 · 스캔 악보 · 되돌리기');
  const keep = files('A')[0]['ID'];
  await page.goto(URL0); await page.click('.cn-pack > summary'); await page.click('.cn-packedit > summary');
  const E = '.cn-packedit form '; await page.waitForSelector(E + '.cn-splitth'); await sleep(300);
  await page.fill(E + 'input[name="쪽_C"]', '5'); await page.click(E + '[data-cn-splitgo]'); await page.waitForSelector('.cn-topmsg'); await sleep(3000);
  ok(await PL('C') === 1 && files('A')[0]['ID'] === keep, '고친 곡만 새로 만들고 나머지는 그대로');
  await page.click('.cn-pack > summary').catch(() => {});
  await page.goto(URL0); await page.click('.cn-pack > summary');
  await page.setInputFiles(F + 'input[type=file]', { name: 'scan.pdf', mimeType: 'application/pdf', buffer: SCAN });
  await page.waitForSelector(F + '.cn-splitth'); await sleep(500);
  for (const p of [1, 2, 4]) await page.click(F + '[data-p="' + p + '"]');
  v = await vals(); ok(JSON.stringify(v) === '["1","2-3","4",""]', '스캔 악보: 시작 페이지만 순서대로 누르면 됨', v);
  await page.uncheck(F + 'input[name=header]'); await page.click(F + '[data-cn-splitgo]'); await page.waitForSelector('.cn-topmsg'); await sleep(500);
  const raw = files('B').find((r) => r['쪽'] === '2-3'); ok(raw && !raw['메모'], '머리말 끄면 원본 파일 + 페이지로만 연결', files('B'));
  const lg = rowsOf('콘티변경기록').filter((r) => r['종류'] === '악보추가').pop(); const before = rowsOf('악보저장소').length;
  await fetch(BASE + '/conti/history/undo', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ team: TEAM, id: lg['ID'], date: DATE }) });
  ok(rowsOf('악보저장소').length === before - 4, '변경기록에서 한 번에 되돌림 (파일 + 3곡)', [before, rowsOf('악보저장소').length]);

  console.log('■ 지난 콘티의 묶음 악보에서 곡만 가져왔을 때 — 라이브 악보에 그 곡 페이지만');
  FILES['/sheet/OLDPACKOLDPACK'] = PACK;
  rowsOf('찬양콘티').push(song({ ID: 'OS', 날짜: '2026-12-06', 순서: 1, 제목: 'Old Song' }), song({ ID: 'OS2', 날짜: '2026-12-06', 순서: 2, 제목: 'Other Song' }));
  rowsOf('악보저장소').push({ ID: 'OP', 팀ID: TEAM, 날짜: '2026-12-06', 곡ID: '', 제목: 'old pack', 파일링크: '/sheet/OLDPACKOLDPACK', 쪽: '' }, { ID: 'OSF', 팀ID: TEAM, 날짜: '2026-12-06', 곡ID: 'OS', 제목: 'old pack', 파일링크: '/sheet/OLDPACKOLDPACK', 쪽: '2-3' });
  const EMPTY = '2026-12-13'; rowsOf('찬양콘티').push(song({ ID: 'NS', 날짜: EMPTY, 순서: 1, 제목: 'Old Song' })); rowsOf('악보저장소').push({ ID: 'NSF', 팀ID: TEAM, 날짜: EMPTY, 곡ID: 'NS', 제목: 'old pack', 파일링크: '/sheet/OLDPACKOLDPACK', 쪽: '2-3' });   // 이미 가져와 둔 콘티 (고치기 전)
  const ls = require(path.join(ROOT, 'lib/liveStore')); await ls.loadAnnos(); ls.writeLayer(TEAM, ls.sheetIdOf(TEAM, '/sheet/OLDPACKOLDPACK'), 'song', '*', [{ id: 'n1', t: 'pen', pg: 3 }, { id: 'n2', t: 'pen', pg: 5 }], 'x');
  const lv = await fetch(BASE + '/conti/practice?team=Kairos&date=' + EMPTY), lh = await lv.text();
  const ns = rowsOf('악보저장소').find((r) => r['ID'] === 'NSF');
  ok(lv.status === 200 && !ns['쪽'] && ns['파일링크'] !== '/sheet/OLDPACKOLDPACK' && (await PDFDocument.load(FILES[ns['파일링크']])).getPageCount() === 2, '이미 가져온 콘티도 라이브 악보를 열면 그 곡 2페이지만', ns);
  ok(lh.includes(ls.sheetIdOf(TEAM, ns['파일링크'])) && !lh.includes('OLDPACKOLDPACK'), '라이브 악보 목록에 묶음 파일이 없음');
  const an = ls.readLayer(TEAM, ls.sheetIdOf(TEAM, ns['파일링크']), 'song', '*'); ok(an.length === 1 && an[0].pg === 2, '그 페이지의 필기만 따라옴 (3페이지 → 2페이지)', an);
  const osf = rowsOf('악보저장소').find((r) => r['ID'] === 'OSF'); ok(osf['쪽'] === '2-3', '지난 콘티의 묶음 악보는 그대로');
  const pg = await fetch(BASE + '/practice-conti?team=Kairos'); ok(pg.status === 200, '연습 콘티 화면도 열림', pg.status);
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); server.close();
  console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
