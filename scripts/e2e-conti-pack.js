/**
 * 콘티 — ① 올리기: 이전 콘티에서 가져오기(곡별 · 찬양팀별 · Key별 · 날짜별 · 멤버 겹침) / 새로운 곡 만들기   ② 이미 올린 묶음 악보(여러 곡 PDF)의 곡별 페이지 연결 (브라우저 시험)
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
  const edit = async () => { if (!await page.evaluate(() => document.documentElement.classList.contains('cn-editing'))) await page.locator('[data-c2-edit]').first().click(); };
  await page.goto(URL0);

  console.log('■ 올리기');
  ok(!await page.locator('.v13-addbtn:visible').count() && !await page.locator('[data-c2-pen]:visible').count(), '볼 때는 고치는 단추가 안 보임');
  await edit();
  ok(!/여러 곡 악보 한 파일로|한꺼번에/.test(await page.content()), '여러 곡 한 번에 올리기는 없어짐');
  await page.click('.v13-addbtn');
  ok(await page.locator('[data-ci-way]:visible').count() === 2 && !await page.locator('[data-a13-p]:visible').count(), '올리기 → 두 가지만 보임');
  await shot('[data-v13-add]', 'ways');
  await page.click('[data-ci-way=new]'); ok(await page.locator('[data-a13-p=new] input[name="제목"]').first().isVisible(), '새로운 곡 만들기 → 예전 폼');
  await page.click('[data-ci-way=past]'); await page.waitForSelector('.ci-song');
  const L = '[data-ci-list] ', txt = () => page.textContent('[data-ci-list]');
  ok(await page.locator(L + '.ci-song').count() === 2 && /이번에 서는 멤버 3명/.test(await page.textContent('[data-ci-today]')), '곡별: 같은 곡은 한 줄 · 오늘 멤버 3명(음향 제외)');
  await page.locator(L + '.ci-song summary').first().click(); await sleep(200);
  let t = await txt();
  ok(/은혜/.test(t) && await page.locator('.ci-occ').count() === 2 && /1\/3명 겹침/.test(t) && /2\/3명 겹침/.test(t), '펼치면 부른 날마다 멤버 겹침', t);
  ok(/드럼 조혜성/.test(t) && !/박음향/.test(t) && await page.locator('.ci-occ').first().locator('.same').count() === 1, '섰던 멤버 · 오늘도 서는 사람 표시', t);
  await shot('[data-v13-add]', 'song');
  await page.selectOption('[data-ci-sort]', 'same'); await page.locator(L + '.ci-song', { hasText: '은혜' }).locator('summary').click(); await sleep(200);
  ok(/2026\.09\.06/.test(await page.locator(L + '.ci-song[open] .ci-occ').first().textContent()), '많이 겹치는 순 → 9/6 이 먼저');
  await page.selectOption('[data-ci-sort]', 'recent');
  await page.click('[data-ci-view=team]'); t = await txt(); ok(/마커스워십1곡/.test(t) && /어노인팅1곡/.test(t), '찬양팀별', t);
  await page.locator(L + '.ci-grp summary', { hasText: '마커스' }).click(); await page.locator(L + '.ci-song summary').first().click(); await sleep(200); await sleep(200); ok(await page.locator('.ci-occ').count() === 2, '찬양팀 → 곡 → 부른 날');
  await shot('[data-v13-add]', 'team');
  await page.click('[data-ci-view=key]'); t = await txt(); ok(/Key G1곡.*Key A1곡.*Key Bb1곡/.test(t), 'Key별 (음 순서)', t);
  await page.click('[data-ci-view=day]'); await page.locator(L + '.ci-song summary').nth(1).click(); await sleep(200); await page.click('[data-cn-pickall]');
  ok(/2곡 가져오기/.test(await page.textContent('[data-ci-go]')), '날짜별 → 이 콘티 모두 고르기 2곡');
  await shot('[data-v13-add]', 'day');
  await page.locator('[data-ci-drop]', { hasText: '주님의' }).click();
  await page.click('[data-ci-view=song]'); await page.fill('[data-cn-isearch]', '마커스'); t = await txt();
  ok(/은혜/.test(t) && !/주님의 사랑/.test(t) && await page.locator('.ci-occ input:checked').count() === 1, '찬양팀 이름으로 찾기 · 고른 것은 그대로', t);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '폰에서 옆으로 넘치지 않음');
  await page.click('[data-ci-go]'); await sleep(1500);
  const got = rowsOf('찬양콘티').find((r) => r['날짜'] === DATE && r['제목'] === '은혜');
  ok(got && got['Key'] === 'Bb' && !rowsOf('찬양콘티').some((r) => r['날짜'] === DATE && r['제목'] === '주님의 사랑'), '고른 날(Key Bb)의 곡만 가져옴', got);
  if (got) rowsOf('찬양콘티').splice(rowsOf('찬양콘티').indexOf(got), 1);

  console.log('■ 이미 올린 묶음 악보 → 곡별 페이지');
  const pack = (id, buf) => { FILES['/sheet/' + id] = buf; rowsOf('악보저장소').push({ ID: id, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: '', 제목: id, 파일링크: '/sheet/' + id }); };
  pack('PACKAPACKAPACKA', PACK);
  const F = '.cn-packitem:last-of-type .cn-packedit form ';
  const vals = () => page.$$eval(F + '[data-cn-pages]', (a) => a.map((x) => x.value));
  const openPack = async () => { await page.goto(URL0); await edit(); await page.click('.cn-pack > summary'); await page.locator('.cn-packedit > summary').last().click(); await page.waitForSelector(F + '.cn-splitth'); await sleep(800); };
  await openPack();
  let v = await vals();
  ok(JSON.stringify(v) === '["4","2-3","5-6",""]', '목차는 건너뛰고 순서가 달라도 페이지를 찾음 · 악보 있는 곡은 비워 둠', v);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '폰에서 옆으로 넘치지 않음');
  await shot('.cn-pack', 'pack');
  const t0 = Date.now(); await page.click(F + '[data-cn-splitgo]');
  await page.waitForSelector('.cn-topmsg'); console.log('    저장까지 ' + (Date.now() - t0) + 'ms');
  ok(/3곡에 페이지를 연결/.test(await page.textContent('.cn-topmsg')), '저장 한 번으로 3곡 연결');
  await sleep(4000);
  const files = (id) => rowsOf('악보저장소').filter((r) => r['곡ID'] === id);
  const PL = async (id) => (await PDFDocument.load(FILES[files(id)[0]['파일링크']])).getPageCount();
  ok(['A', 'B', 'C'].every((id) => files(id).length === 1 && !files(id)[0]['쪽'] && /헤더/.test(files(id)[0]['메모'])), '뒤에서 곡마다 머리말 악보로 바뀜', files('B'));
  ok(await PL('A') === 1 && await PL('B') === 2 && await PL('C') === 2, '곡마다 그 페이지만 들어 있음');
  ok(files('D').length === 1, '이미 악보가 있는 곡은 그대로');
  if (SHOT) require('fs').writeFileSync(path.join(SHOT, 'B.pdf'), FILES[files('B')[0]['파일링크']]);

  console.log('■ 다시 연결 · 스캔 악보 · 되돌리기');
  const keep = files('A')[0]['ID'];
  await openPack(); const E = F;
  await page.fill(E + 'input[name="쪽_C"]', '5'); await page.click(E + '[data-cn-splitgo]'); await page.waitForSelector('.cn-topmsg'); await sleep(3000);
  ok(await PL('C') === 1 && files('A')[0]['ID'] === keep, '고친 곡만 새로 만들고 나머지는 그대로');
  pack('SCANBSCANBSCANB', SCAN); await openPack();
  for (const p of [1, 2, 4]) await page.click(F + '[data-p="' + p + '"]');
  v = await vals(); ok(JSON.stringify(v) === '["1","2-3","4",""]', '스캔 악보: 시작 페이지만 순서대로 누르면 됨', v);
  await page.uncheck(F + 'input[name=header]'); await page.click(F + '[data-cn-splitgo]'); await page.waitForSelector('.cn-topmsg'); await sleep(500);
  const raw = files('B').find((r) => r['쪽'] === '2-3'); ok(raw && !raw['메모'], '머리말 끄면 원본 파일 + 페이지로만 연결', files('B'));
  const lg = rowsOf('콘티변경기록').filter((r) => r['종류'] === '악보추가').pop(); const before = rowsOf('악보저장소').length;
  await fetch(BASE + '/conti/history/undo', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ team: TEAM, id: lg['ID'], date: DATE }) });
  ok(rowsOf('악보저장소').length === before - 3, '변경기록에서 한 번에 되돌림 (3곡)', [before, rowsOf('악보저장소').length]);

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
  await page.setViewportSize({ width: 1100, height: 900 }); await page.goto(BASE + '/conti?team=Kairos&date=2027-02-07'); await page.waitForSelector('[data-ci-way]:visible');
  ok(true, '곡이 없는 콘티는 두 가지가 처음부터 보임'); await page.click('[data-ci-way=past]'); await page.waitForSelector('.ci-song'); await page.locator('.ci-song summary').first().click(); await shot('[data-v13-add]', 'wide');
  const pg = await fetch(BASE + '/practice-conti?team=Kairos'); ok(pg.status === 200, '연습 콘티 화면도 열림', pg.status);
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); server.close();
  console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
