/**
 * 악기별 폐회송 악보 — 맡은 악기만 기본 악보와 함께 봄
 *   NODE_PATH=$(npm root -g) node scripts/e2e-ins-sheets.js [/tmp/그림]
 */
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-'.repeat(4);
process.env.NODE_ENV = 'test';
const path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const fails = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; fails.push(m); console.log('  ✗ ' + m + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };
const TEAM = 'Kairos';
const DATE = '2030-01-06';
const TABS = { '회원': [['m1', 'lead@test', '김리더', '인도자', 'TRUE'], ['m2', 'bass@test', '박베이스', '베이스', ''], ['m3', 'key@test', '이건반', '건반', ''], ['m4', 'sub@test', '최대타', '드럼', '']].map(([ID, 이메일, 이름, 역할, 관리자여부]) => ({ ID, 이메일, 이름, 소속팀: 'Kairos', 역할, 관리자여부 })),
  '찬양팀': [{ 팀명: 'Kairos', 활성여부: 'TRUE' }],
  '설정': [{ 키: '폐회송:Kairos', 값: JSON.stringify({ 제목: '축복합니다', Key: 'G', 악보: [{ 제목: '축복합니다', 링크: '/sheet/BASEAAAAAAAA' }] }) }],
  '찬양콘티': [['s1', '콘티', 'Way Maker'], ['s2', '콘티', 'Holy Forever']].map(([ID, 구분, 제목], i) => ({ ID, 팀ID: 'Kairos', 날짜: DATE, 행사ID: '', 구분, 순서: i + 1, 제목, Key: 'G' })),
  '악보저장소': [['f1', 's1', 'Way Maker', '/sheet/SONGAAAAAAAA'], ['f2', 's2', 'Holy Forever', '/sheet/SONGBBBBBBBB']].map(([ID, 곡ID, 제목, 파일링크]) => ({ ID, 팀ID: 'Kairos', 날짜: DATE, 행사ID: '', 곡ID, 제목, 파일링크 })),
  '찬양편성': [['베이스', '박베이스'], ['인도자', '김리더'], ['베이스', '최대타']].map(([포지션, 이름], i) => ({ ID: 'a' + i, 팀ID: 'Kairos', 날짜: DATE, 포지션, 이름, 행사ID: '' })) };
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
  invalidate: () => {}, folderId: () => 'FOLDER', getSetting: async (k, f) => { const r = rowsOf('설정').find((x) => x['키'] === k); return r ? r['값'] : f; },
}, { get: (t, k) => (k in t ? t[k] : async () => null) }) };
const FILES = {};
const fbPath = require.resolve(path.join(ROOT, 'lib/fileBytes'));
require.cache[fbPath] = { id: fbPath, filename: fbPath, loaded: true, exports: { get: async (l) => FILES[l] || null } };
const dsPath = require.resolve(path.join(ROOT, 'lib/driveStore'));
require.cache[dsPath] = { id: dsPath, filename: dsPath, loaded: true, exports: new Proxy({ uploadPublic: async (f, file) => { const l = '/sheet/NEW' + Object.keys(FILES).length + 'XXXXXXXX'; FILES[l] = file.buffer; return l; }, uploadPrivate: async (f, file) => { const l = '/sheet/SRC' + Object.keys(FILES).length + 'XXXXXXXX'; FILES[l] = file.buffer; return l; } }, { get: (t, k) => (k in t ? t[k] : async () => '') }) };
const gaPath = require.resolve(path.join(ROOT, 'lib/googleAuth'));
require.cache[gaPath] = { id: gaPath, filename: gaPath, loaded: true, exports: new Proxy({ serviceAuth: () => ({ getAccessToken: async () => ({ token: 'fake' }) }) }, { get: (t, k) => (k in t ? t[k] : () => ({})) }) };
const tcPath = require.resolve(path.join(ROOT, 'lib/teamContext'));
const realTc = require(tcPath);
require.cache[tcPath] = { id: tcPath, filename: tcPath, loaded: true, exports: Object.assign({}, realTc, { resolve: async (req) => ({ current: TEAM, teams: [TEAM], member: rowsOf('회원').find((m) => m['이메일'] === req.session.email), isAdmin: req.session.email === 'lead@test' }), teamSwitcher: () => '' }) };
const honPath = require.resolve(path.join(ROOT, 'lib/honorific'));
require.cache[honPath] = { id: honPath, filename: honPath, loaded: true, exports: new Proxy({ pastorSet: async () => new Set() }, { get: (t, k) => (k in t ? t[k] : () => '') }) };

(async () => {
  const { PDFDocument } = require('pdf-lib'), mk = async (n) => { const d = await PDFDocument.create(); for (let p = 0; p < n; p++) { const pg = d.addPage([612, 792]); for (let l = 0; l < 5; l++) pg.drawLine({ start: { x: 50, y: 640 - l * 6 }, end: { x: 560, y: 640 - l * 6 } }); pg.drawText('sheet ' + n, { x: 60, y: 660 }); } return Buffer.from(await d.save()); };
  for (const l of ['/sheet/BASEAAAAAAAA', '/sheet/SONGAAAAAAAA', '/sheet/SONGBBBBBBBB']) FILES[l] = await mk(1);
  const express = require('express'), app = express();
  app.use(express.urlencoded({ extended: true })); app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => { const m = /who=(\w+)/.exec(req.headers.cookie || ''); req.session = { uid: 'x', email: (m ? m[1] : 'lead') + '@test' }; next(); });
  app.use(express.static(path.join(ROOT, 'public')));
  app.get('/sheet/:id', (req, res) => { const b = FILES['/sheet/' + req.params.id]; b ? res.type('application/pdf').send(b) : res.status(404).end(); });
  const live = require(path.join(ROOT, 'routes/live')), conti = require(path.join(ROOT, 'routes/conti'));
  app.use(require(path.join(ROOT, 'routes/admin'))); app.use(conti); app.use(live);
  const server = http.createServer(app), realtime = require(path.join(ROOT, 'lib/realtime')), liveAuth = require(path.join(ROOT, 'lib/liveAuth'));
  const rt = realtime.attach(server, { log: () => {}, auth: (t) => liveAuth.verify(t), loadAnno: () => [], saveAnno: () => true }); live.setRealtime && live.setRealtime(rt);
  await new Promise((r) => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port, scope = { event: '', date: DATE }, H = require(path.join(ROOT, 'lib/sheetHeaders'));
  const get = (who, u) => fetch(BASE + u, { headers: { cookie: 'who=' + who } }).then((r) => r.text());
  const cr = () => rowsOf('악보저장소').filter((f) => !/^f\d$/.test(f['ID']));
  const settle = async () => { await H.settle(H.queue(TEAM, scope), 20000); await sleep(300); };
  const upload = async (name, ins) => { const fd = new FormData(); fd.append('team', TEAM); fd.append('year', '2026'); [].concat(ins || []).forEach((x) => fd.append('악기', x)); fd.append('파일', new Blob([await mk(2)], { type: 'application/pdf' }), name + '.pdf'); return fetch(BASE + '/admin/closing-hymn/sheet', { method: 'POST', redirect: 'manual', body: fd, headers: { cookie: 'who=lead' } }); };
  const insOf = async (name) => { const I = require(path.join(ROOT, 'lib/insSheets')); return I.mineOf(TEAM, scope, name); };
  const seen = async (name) => (await live.liveData(TEAM, scope, '', { ins: await insOf(name) })).sheets.filter((s) => s.song === 2).map((s) => s.ins || '기본').join('+');

  console.log('■ 악기별 악보를 안 올렸을 때');
  await get('lead', '/conti?team=Kairos&date=' + DATE); await settle();
  ok(await seen('박베이스') === '기본' && await seen('김리더') === '기본', '모두 기본 악보만', await seen('박베이스'));

  console.log('■ 베이스 · 건반 악보를 올리면');
  await upload('축복합니다', ['베이스']); await upload('축복합니다', ['피아노', '신디']); await settle();
  ok(cr().length === 3 && cr().map((f) => f['악기'] || '').sort().join('|') === '|베이스|피아노,신디', '이미 만들어진 앞으로의 콘티에도 악기 표시와 함께 들어감', cr());
  ok(await seen('박베이스') === '기본+베이스', '베이스: 기본 + 베이스 악보', await seen('박베이스'));
  ok(await seen('이건반') === '기본+피아노 · 신디', '편성에 없는 건반: 회원 역할로 기본 + 건반 악보', await seen('이건반'));
  ok(await seen('최대타') === '기본+베이스', '역할은 드럼이지만 그날 베이스를 맡음 → 베이스 악보', await seen('최대타'));
  ok(await seen('김리더') === '기본', '인도자: 기본 악보만', await seen('김리더'));
  ok((await live.liveData(TEAM, scope)).files.length === 3, '모두가 받는 PDF: 기본 악보만');
  ok(cr().filter((f) => f['악기']).every((f) => { const p = H.parse(f); return p && p.header && !p.cont; }), '악기 악보도 제 머리말을 가짐 (둘째 장 취급 안 함)', cr().map((f) => H.parse(f)));
  const cards = (h) => (h.match(/<div class="cn-sv[^"]*" data-cn-sv[^>]*>/g) || []).filter((x) => /축복합니다/.test(x)), vis = (h) => cards(h).filter((x) => !/c2-ed/.test(x)).length;
  const hb = await get('bass', '/conti?team=Kairos&date=' + DATE), hl = await get('lead', '/conti?team=Kairos&date=' + DATE);
  ok(vis(hb) === 2 && vis(hl) === 1 && cards(hl).length === 3, '콘티 화면도 같게 · 고치기 때는 모두 보임', [vis(hb), vis(hl), cards(hl).length]);

  console.log('■ 볼 사람 바꾸기');
  const link0 = cr().find((f) => f['악기'] === '베이스')['파일링크'], cj = require(path.join(ROOT, 'lib/closingHymn'));
  const setIns = async (idx, ins) => { const l = await cj.getSheets(TEAM, 2026, true); return fetch(BASE + '/admin/closing-hymn/sheet/ins', { method: 'POST', redirect: 'manual', headers: { cookie: 'who=lead', 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams([['team', TEAM], ['year', '2026'], ['idx', idx], ['링크', l[idx]['링크']]].concat(ins.map((x) => ['악기', x]))) }); };
  await setIns(1, ['드럼']); ok(await seen('박베이스') === '기본' && cr().some((f) => f['악기'] === '드럼' && /드럼/.test(f['제목']) && !/베이스/.test(f['제목'])), '베이스 → 드럼', cr().map((f) => [f['제목'], f['악기']]));
  await setIns(1, ['베이스']); await settle(); ok(cr().find((f) => f['악기'] === '베이스')['파일링크'] === link0, '되돌려도 파일은 그대로 (필기 유지)');

  console.log('■ 라이브 악보 — 페이지 컨트롤 따라가기');
  const br = await require('playwright').chromium.launch({ args: ['--no-sandbox'] }), errs = [];
  const open = async (who, u, vp) => { const c = await br.newContext({ viewport: vp || { width: 1200, height: 900 }, locale: 'ko-KR' }); await c.addCookies([{ name: 'who', value: who, url: BASE }]); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(who + ': ' + e.message)); await p.goto(BASE + u); return p; };
  const U = '/conti/practice?team=Kairos&date=' + DATE, L = await open('lead', U), B = await open('bass', U);
  for (const p of [L, B]) await p.waitForFunction(() => window.YNPractice && YNPractice.current() && YNPractice.current().perf().drawn, null, { timeout: 15000 });
  const n = (p) => p.evaluate(() => YNPractice.current().P.sheets.length), at = (p) => p.evaluate(() => { const P = YNPractice.current(), s = P.perf(), f = P.P.sheets[s.sheet]; return (f.songT || '') + '/' + (f.ins || '기본'); });
  const until = async (p, w) => { const t0 = Date.now(); let v; do { v = await at(p); if (v === w) break; await sleep(100); } while (Date.now() - t0 < 5000); return v; };
  ok(await n(L) === 3 && await n(B) === 4, '악보 목록: 인도자 3 · 베이스 4', [await n(L), await n(B)]);
  for (const p of [L, B]) await p.waitForFunction(() => { const r = YNPractice.current().P.rt(); return r && r.state === 'online'; }, null, { timeout: 8000 });
  ok(await L.evaluate(() => YNPractice.current().P.rt().claim(true).then(() => 'ok', (e) => String(e.message))) === 'ok', '인도자가 페이지 컨트롤');
  const go = async (dir, k, w) => { for (let i = 0; i < k; i++) { await L.evaluate((d) => YNPractice.current()[d](), dir); await sleep(700); } return until(L, w); };
  await go('next', 2, '축복합니다/기본');
  ok(await until(B, '축복합니다/기본') === '축복합니다/기본', '컨트롤이 폐회송으로 → 베이스도 폐회송', await at(B));
  await B.evaluate(() => YNPractice.current().next()); ok(await until(B, '축복합니다/베이스') === '축복합니다/베이스', '베이스가 넘기면 자기 악보', await at(B));
  await L.evaluate(() => { const r = YNPractice.current().P.rt(), P = YNPractice.current().P; return r.call('nav', { file: P.sheets[2].id, page: 1, song: 2, zoom: 1, sy: 0.2 }); }); await sleep(700); ok(await at(B) === '축복합니다/베이스', '같은 곡 안에서는 자기 악보에 머묾', await at(B));
  await go('prev', 2, 'Way Maker/기본'); ok(await until(B, 'Way Maker/기본') === 'Way Maker/기본', '다음 곡으로 넘어가면 따라감', await at(B));
  await B.close(); const B2 = await open('bass', U); await B2.waitForFunction(() => window.YNPractice && YNPractice.current() && YNPractice.current().perf().drawn);
  if (process.argv[2]) await B2.screenshot({ path: process.argv[2] + '-live.png' });

  console.log('■ 관리 화면');
  for (const w of [1100, 390]) {
    const A = await open('lead', '/admin?chy=2026', { width: w, height: 900 }); await A.evaluate(() => { document.querySelectorAll('details').forEach((d) => { if (d.querySelector('.ch-ins') && !d.matches('.ch-insed')) d.open = true; }); const e = document.querySelectorAll('.ch-insed')[1]; if (e) e.open = true; });
    const box = A.locator('.ch-year').first(); await A.evaluate(() => { let p = document.querySelector('.ch-year'); while (p) { if (p.hidden) p.hidden = false; if (getComputedStyle(p).display === 'none') p.style.display = 'block'; p = p.parentElement; } });
    ok(await A.evaluate(() => document.querySelectorAll('.ch-year .ch-who').length) === 3, w + 'px: 악보마다 볼 사람 표시');
    ok(await A.evaluate(() => { const y = document.querySelector('.ch-year'); return y.scrollWidth <= y.clientWidth + 1; }), w + 'px: 옆으로 안 넘침');
    if (process.argv[2]) await box.screenshot({ path: process.argv[2] + '-admin' + w + '.png' });
  }
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); await rt.close(); server.close(); console.log('통과 ' + pass + ' · 실패 ' + fail); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
