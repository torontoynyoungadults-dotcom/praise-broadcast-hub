/**
 * PDF 악보 창 — 누르면 바로 창이 뜨고 진행률 · 미리보기 · 오류 안내가 나오는지 (아이패드 크기)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-pkg-window.js [스크린샷 폴더]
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
    song({ ID: 'A', 순서: 1, 제목: 'Way Maker', 팀: 'Sinach', 유튜브: 'https://youtu.be/dQw4w9WgXcQ', 송폼: 'Intro-V1-C-V2-C-B-C' }), song({ ID: 'B', 순서: 2, 제목: 'Holy Forever', 팀: 'Bethel', 유튜브: 'https://youtu.be/abcdefghijk' }), song({ ID: 'C', 순서: 3, 제목: 'Amazing Grace' }), song({ ID: 'D', 순서: 4, 제목: 'Goodness of God' }),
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
  app.use(require(path.join(ROOT, 'routes/live'))); app.use(require(path.join(ROOT, 'routes/admin')));
  const SR = 8000, N = SR * 40, wav = Buffer.alloc(44 + N * 2); wav.write('RIFF', 0); wav.writeUInt32LE(36 + N * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(SR, 24); wav.writeUInt32LE(SR * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(N * 2, 40);
  const WAV = path.join(require('os').tmpdir(), 'song-mp3-test.wav'); require('fs').writeFileSync(WAV, wav); app.get('/t/:n.wav', (req, res) => (req.params.n === 'gone' ? res.status(404).end() : res.sendFile(WAV)));
  let server = http.createServer(app); await new Promise((r) => server.listen(0, r)); const PORT = server.address().port;
  const BASE = 'http://127.0.0.1:' + PORT, FAKE = () => {
    window.__yt = [];
    function P(el, o) { const f = document.createElement('div'); f.style.cssText = 'background:#223;color:#fff;display:grid;place-items:center'; f.textContent = 'VIDEO'; el.replaceWith(f); this.f = f; this.o = o; this.vid = o.videoId; this.t = 0; this.s = -1; this.r = 1; this.at = Date.now(); window.__yt.push(this); setTimeout(() => { o.events.onReady({}); this.playVideo(); }, 30); }
    P.prototype = { getCurrentTime() { if (this.s === 1) { const n = Date.now(); this.t += (n - this.at) / 1000 * this.r; this.at = n; } return this.t; }, seekTo(t) { this.t = t; this.at = Date.now(); }, set(s) { this.getCurrentTime(); this.s = s; this.at = Date.now(); this.o.events.onStateChange({ data: s }); },
      playVideo() { this.set(1); }, pauseVideo() { this.set(2); }, getPlayerState() { return this.s; }, getDuration() { return 200; }, loadVideoById(v) { this.vid = v; this.t = 0; this.r = 1; this.set(1); }, setPlaybackRate(r) { this.getCurrentTime(); this.r = r; }, getPlaybackRate() { return this.r; }, destroy() { this.dead = true; } };
    window.YT = { Player: P };
  };
  const br = await chromium.launch({ args: ['--no-sandbox'] }), ctx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', serviceWorkers: 'block' }); await ctx.addInitScript(FAKE);
  const page = await ctx.newPage(), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => d.accept());
  const Q = 'team=' + TEAM + '&date=' + DATE, shot = async (n) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, n + '.png') }); };
  const seen = () => page.waitForFunction(() => { const c = document.querySelector('.pkp-page canvas'); return c && c.width > 100 && document.querySelector('.pkp-msg').hidden; }, null, { timeout: 20000 }).then(() => true, () => false);
  for (const [w, h, name] of [[820, 1180, '아이패드'], [1180, 820, '아이패드 가로'], [390, 844, '폰']]) for (const url of ['/conti?' + Q, '/']) {
    await page.setViewportSize({ width: w, height: h }); await page.goto(BASE + url); const b = page.locator('[data-pkg-open]').first(); if (!await b.count()) { ok(url === '/', name + ' ' + url + ' — 단추 없음'); continue; }
    await b.click(); ok(await page.locator('.pkp-back.on').count() === 1, `${name} ${url === '/' ? '홈' : '콘티'} — 누르면 바로 창이 뜸`); ok(await seen(), '  PDF 미리보기가 그려짐'); ok(await page.locator('[data-pkp="dl"]').isEnabled(), '  다운로드 켜짐'); await shot('pkg-' + w);
    await page.click('[data-pkp="close"]'); ok(await page.locator('.pkp-back.on').count() === 0, '  닫힘');
  }
  await page.goto(BASE + '/conti?' + Q); await page.evaluate(() => caches.delete('ph-pkg-v1')); await page.route(/package\/saved/, (r) => r.fulfill({ json: { saved: false } })); await page.route(/package\/start/, (r) => r.fulfill({ status: 500, body: 'x' })); await page.locator('[data-pkg-open]').first().click(); await page.waitForFunction(() => /만들지 못했어요/.test(document.querySelector('.pkp-msg').textContent), null, { timeout: 8000 }); ok(true, '못 만들면 멈추지 않고 안내');
  await page.unroute(/package\/start/); await page.unroute(/package\/saved/);
  console.log('■ 빠르게 — 만들어 둔 것 다시 쓰기 · 미리 만들기');
  const P = require(path.join(ROOT, 'lib/pkgPdf')), fb = require(path.join(ROOT, 'lib/fileBytes')), real = fb.get, noise = require('crypto'); const F = {};
  for (const [i, id] of ['A', 'B', 'C', 'D'].entries()) {
    const d = await PDFDocument.create(), g = d.addPage([612, 792]); for (let k = 0; k < 40; k++) g.drawLine({ start: { x: 60, y: 700 - k * 15 }, end: { x: 550, y: 700 - k * 15 } });
    F['/sheet/PKGTEST' + id + '0000'] = await P.buildSongSheet({ kind: '콘티', no: i + 1, title: '곡' + id, team: '', key: 'G', bpm: '70', form: 'V-C' }, { buf: Buffer.from(await d.save()), crop: '0,0,1,1' }, null);
    rowsOf('악보저장소').push({ ID: 'PK' + id, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: id, 제목: 's' + id, 파일링크: '/sheet/PKGTEST' + id + '0000' });
  }
  fb.get = async (l) => { if (F[l]) await sleep(400); return F[l] || real(l); };
  let builds = 0; const lg = console.log; console.log = (...x) => { if (/^\[PDF 패키지\]/.test(String(x[0]))) builds++; else lg(...x); };
  const api = async (u) => page.evaluate(async (x) => { const r = await fetch(x); return r.headers.get('content-type').includes('json') ? r.json() : r.status; }, BASE + u);
  await page.goto(BASE + '/conti?' + Q); await page.waitForResponse(/package\/warm/, { timeout: 8000 }); for (let i = 0; i < 40 && !builds; i++) await sleep(200); ok(builds === 1, '콘티를 보고 있으면 서버가 미리 만들어 둠', builds);
  let t = Date.now(); await page.locator('[data-pkg-open]').first().click(); await page.waitForFunction(() => { const c = document.querySelector('.pkp-page canvas'); return c && c.width > 100; }); const first = Date.now() - t; ok(await seen(), '모두 그려짐'); ok(first < 1500 && builds === 1, '누르면 바로 첫 장 (' + first + 'ms · 새로 만들지 않음)'); const n0 = await page.locator('.pkp-page').count(); ok(n0 >= 5, '표지 + 악보', n0); await page.waitForFunction(() => !document.querySelector('[data-pkp="dl"]').disabled);
  await page.evaluate(() => { const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { window.__dl = this.download; return c.call(this); }; });
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-pkp="dl"]')]); const got = require('fs').readFileSync(await dl.path()), pd = await PDFDocument.load(got); ok(pd.getPageCount() === n0 && /콘티 2.*\.pdf$/.test(await page.evaluate(() => window.__dl)), '다운로드한 파일도 온전 · 이름', [pd.getPageCount(), await page.evaluate(() => window.__dl), got.length]); ok(got.length < 3.2e6, '글꼴이 겹쳐 들어가지 않음', got.length);
  const st = await api('/conti/package/start?' + Q); ok(st.done === true && builds === 1, '또 만들어도 바로 끝남', st);
  const rg = await page.evaluate(async (u) => { const r = await fetch(u, { headers: { Range: 'bytes=0-99' } }); return [r.status, r.headers.get('content-range'), (await r.arrayBuffer()).byteLength]; }, BASE + '/conti/package.pdf?team=' + TEAM + '&job=' + st.id); ok(rg[0] === 206 && rg[2] === 100, '조각으로 받기', rg);
  rowsOf('찬양콘티').find((r) => r['ID'] === 'A')['Key'] = 'E'; const s2 = await api('/conti/package/start?' + Q); for (let i = 0; i < 60 && !(await api('/conti/package/status?id=' + s2.id)).done; i++) await sleep(100); ok(builds === 2, '콘티가 바뀌면 새로 만듦', builds);
  const both = await Promise.all([api('/conti/package/start?anno=0&' + Q), api('/conti/package/start?anno=0&' + Q)]); for (let i = 0; i < 60 && !(await api('/conti/package/status?id=' + both[1].id)).done; i++) await sleep(100); ok(builds === 3, '두 사람이 같이 눌러도 한 번만', builds); console.log = lg;
  console.log('■ 다른 기기 · 앱을 껐다 켜도');
  const ds = require(path.join(ROOT, 'lib/driveStore')); let up = 0; try { ds.uploadPrivate = async (f, file) => { up++; const l = '/sheet/SAVEDPKG' + String(up).padStart(4, '0'); F[l] = file.buffer; return l; }; ds.removeByLink = async () => {}; } catch (e) { /* 못 바꾸면 아래에서 실패로 */ }
  console.log = (...x) => { if (/^\[PDF 패키지\]/.test(String(x[0]))) builds++; else lg(...x); };
  const router_reset = () => require(path.join(ROOT, 'routes/conti'))._pkgForget(), row = () => rowsOf('확정PDF').find((r) => r['날짜'] === DATE);
  const openIt = async () => { await page.goto(BASE + '/conti?' + Q); const t0 = Date.now(); await page.locator('[data-pkg-open]').first().click(); await page.waitForFunction(() => { const c = document.querySelector('.pkp-page canvas'); return c && c.width > 100; }); const ms = Date.now() - t0; await page.waitForFunction(() => !document.querySelector('[data-pkp="dl"]').disabled, null, { timeout: 20000 }); await sleep(300); return ms; };
  rowsOf('찬양콘티').find((r) => r['ID'] === 'A')['Key'] = 'F'; builds = 0; await openIt(); for (let i = 0; i < 30 && !row(); i++) await sleep(100); ok(builds === 1 && row() && row()['확정자'] === '자동 저장' && up === 1, '한 명이 만들면 저장소에 저장', [builds, up]);
  const other = await br.newContext({ viewport: { width: 390, height: 844 } }), p2 = await other.newPage(); router_reset(); await p2.goto(BASE + '/conti?' + Q); await p2.locator('[data-pkg-open]').first().click(); await p2.waitForFunction(() => { const b = document.querySelector('[data-pkp="dl"]'); return b && !b.disabled; }, null, { timeout: 20000 }); ok(builds === 1 && /저장된 PDF/.test(await p2.textContent('.pkp-sv')), '다른 기기 · 서버 메모리가 비어도 — 새로 만들지 않고 저장된 것', builds); await other.close();
  let reqs = 0; page.on('request', (q) => { if (/package\.pdf/.test(q.url())) reqs++; }); const again = await openIt(); ok(reqs === 0 && builds === 1, '같은 기기에서 다시 열면 내려받지도 않음 (' + again + 'ms)', [reqs, builds]); ok(/저장된 PDF/.test(await page.textContent('.pkp-sv')), '최신인 것을 확인');
  rowsOf('찬양콘티').find((r) => r['ID'] === 'A')['Key'] = 'B'; await openIt(); await page.waitForFunction(() => /확정하기|저장된/.test(document.querySelector('.pkp-sv').textContent)); await sleep(500); ok(builds === 2, '콘티가 바뀌었으면 새것으로 바뀜', builds); for (let i = 0; i < 30 && up < 2; i++) await sleep(100); ok(up === 2 && rowsOf('확정PDF').filter((r) => r['날짜'] === DATE).length === 1, '저장소 것도 새것 한 벌');
  await page.goto(BASE + '/conti?' + Q); await page.route(/package\/(saved|start)/, (r) => r.abort()); await page.locator('[data-pkg-open]').first().click(); await page.waitForFunction(() => /인터넷 연결이 없어/.test(document.querySelector('.pkp-sv').textContent) && document.querySelector('.pkp-page canvas')); ok(true, '인터넷이 끊겨도 기기에 있는 PDF'); console.log = lg;
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
