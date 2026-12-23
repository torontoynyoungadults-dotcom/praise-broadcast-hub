/**
 * 앱을 켜 둔 사이 업데이트가 올라갔을 때 — 새 내용에 옛 디자인이 섞이지 않는지 (lib/spa.js · public/js/spa.js) (브라우저 시험)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-app-update.js [화면 저장 폴더]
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
    song({ ID: 'A', 순서: 1, 제목: 'Way Maker', 팀: 'Sinach', Key: 'C-A', BPM: '162', 유튜브: 'https://youtu.be/dQw4w9WgXcQ' }), song({ ID: 'B', 순서: 2, 제목: 'Holy Forever', 팀: 'Bethel' }), song({ ID: 'C', 순서: 3, 제목: 'Amazing Grace' }), song({ ID: 'D', 순서: 4, 제목: 'Goodness of God' }),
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
  app.use(require(path.join(ROOT, 'routes/home'))); app.use(require(path.join(ROOT, 'routes/notices')));
  app.use(require(path.join(ROOT, 'routes/conti')));
  app.use(require(path.join(ROOT, 'routes/live')));
  let server = http.createServer(app); await new Promise((r) => server.listen(0, r)); const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT, { execSync } = require('child_process'), old = (f) => execSync('git show ed9054c:public/' + f, { cwd: ROOT }).toString();
  const br = await chromium.launch({ args: ['--no-sandbox'] });
  let VER = require(path.join(ROOT, 'lib/pageShell')).BUILD.split(' · ')[0]; app.get('/version.json', (q, r) => r.json({ b: VER }));
  const boxed = (p) => p.evaluate(() => { const k = document.querySelector('.c2-k'), a = document.querySelector('.c2-acts'), r = k.getBoundingClientRect(), q = a.getBoundingClientRect(); return { border: getComputedStyle(k).borderTopWidth, gap: q.left >= r.right || q.top >= r.bottom || q.bottom <= r.top ? 0 : Math.round(q.left - r.right) }; });
  const run = async (name, setup) => {
    const ctx = await br.newContext({ viewport: { width: 393, height: 852 }, serviceWorkers: 'block' }), p = await ctx.newPage(); await setup(ctx, p);
    await p.goto(BASE + '/library?team=' + TEAM).catch(() => {}); await p.goto(BASE + '/conti?team=' + TEAM + '&date=' + DATE); await p.evaluate(() => { window.__live = 1; });
    await ctx.unrouteAll(); if (name === 'new') await p.evaluate(() => { window.PH_BUILD = 'yesterday'; });
    await p.evaluate(() => { const a = document.createElement('a'); a.href = '/'; a.id = 'go'; a.textContent = 'home'; document.getElementById('ph-tabbody').prepend(a); }); await p.click('#go'); await p.waitForSelector('.h14-hi'); await sleep(500);
    const fresh = !await p.evaluate(() => window.__live), b = await boxed(p); if (SHOT) await p.screenshot({ path: path.join(SHOT, 'build-' + name + '.png'), fullPage: true });
    ok(fresh && b.border === '1px' && b.gap >= 0, (name === 'old' ? '그저께 버전을 켜 둔 앱' : '업데이트 전 버전을 켜 둔 앱') + ' — 탭을 누르면 화면째 새로 받아 새 디자인으로', [fresh, b]); return { ctx, p };
  };
  console.log('■ 앱을 켜 둔 사이 업데이트가 올라감');
  let x = await run('old', async (ctx) => { for (const f of ['js/spa.js', 'js/offline.js', 'css/v14.css']) await ctx.route('**/' + f + '*', (r) => r.fulfill({ body: old(f), contentType: /css$/.test(f) ? 'text/css' : 'application/javascript' })); }); await x.ctx.close();
  x = await run('new', async () => {});
  console.log('■ 같은 버전'); await x.p.evaluate(() => { window.__live = 1; }); await x.p.click('.h14-all'); await x.p.waitForSelector('.dh'); ok(await x.p.evaluate(() => window.__live === 1), '버전이 같으면 지금처럼 새로고침 없이 바로 바뀜'); const b = await boxed(x.p); ok(b.border === '1px' && b.gap >= 0, '콘티의 Key · BPM 도 안 겹침', b);
  console.log('■ 다시 돌아왔을 때'); const away = (min) => x.p.evaluate((m) => { const now = Date.now; let hid = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => hid }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hid ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange')); Date.now = () => now() + m * 60000; hid = false; document.dispatchEvent(new Event('visibilitychange')); }, min);
  await away(30); await sleep(800); ok(await x.p.evaluate(() => window.__live === 1), '업데이트가 없으면 그대로');
  VER = 'newver1'; await x.p.evaluate(() => { document.documentElement.classList.add('cn-editing'); }); await away(30); await sleep(800); ok(await x.p.evaluate(() => window.__live === 1 && !!document.querySelector('.ph-newver')), '콘티를 고치는 중이면 새로고침하지 않고 안내만');
  await x.p.reload(); await x.p.evaluate(() => { window.__live = 1; }); await away(30); await sleep(1500); ok(!await x.p.evaluate(() => window.__live), '업데이트가 있으면 저절로 새로 열림');
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
