/**
 * 앱 안 유튜브 연습 플레이어 (public/js/ytprac.js + public/worship/ytform.js) — 곡 줄 ▶ · 더 보기 이어 듣기 · 송폼 태그 · 구간/A–B/한 곡 반복 · 빠르기 (브라우저 시험, 가짜 유튜브)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-ytform-conti.js [화면 저장 폴더]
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
  app.use(require(path.join(ROOT, 'routes/live')));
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
  const yt = (f, a) => page.evaluate(([src, x]) => { const p = window.__yt[window.__yt.length - 1]; return new Function('p', 'x', 'return (' + src + ')')(p, x); }, [f, a]), at = (t) => yt('(p.pauseVideo(), p.seekTo(x), 1)', t);
  const U = BASE + '/conti?team=' + TEAM + '&date=' + DATE, S = '#song-A ', H = S + '[data-yp-host] ', shot = async (n) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, n + '.png'), fullPage: true }); };
  await page.goto(U); const modes = await page.locator('.dh-mode a').allTextContents(); ok(modes.join() === '예배,연습', '「예배 | 연습」', modes);

  console.log('■ 곡 줄의 ▶ → 앱 안에서 그 곡 영상');
  await page.click(S + '[data-cn-playat]'); await page.waitForSelector(H + '.ytf-head');
  ok(await yt('p.vid') === 'dQw4w9WgXcQ' && ctx.pages().length === 1, '새 창 없이 곡 바로 아래에서 재생'); ok(/Way Maker/.test(await page.textContent(H + '[data-yp-now]')) && /G · 72 BPM/.test(await page.textContent(H + '[data-yp-key]')), '제목 · Key · BPM');
  await page.waitForSelector(H + '[data-a="edit"]'); await page.click(H + '[data-a="edit"]');
  const pal = await page.locator(H + '[data-add]').allTextContents(); ok(pal.join() === 'Intro,V1,C,V2,B', '태그 단추 = 이 곡 송폼', pal);
  for (const [t, k] of [[0, 'Intro'], [12, 'V1'], [33.3, 'C']]) { await at(t); await page.click(H + '[data-add="' + k + '"]'); } await shot('yp-edit');
  await page.click(H + '[data-a="save"]'); await page.waitForFunction(() => /저장했어요/.test(document.querySelector('#song-A .ytf').textContent)); ok(rowsOf('유튜브송폼').length === 1 && /V1/.test(JSON.stringify(rowsOf('유튜브송폼')[0])), '태그 저장 (팀 공유)');
  await page.click(H + '.ytf-chip:nth-child(3)'); ok(Math.abs(await yt('p.getCurrentTime()') - 33.3) < 1, 'C 를 누르면 그 부분부터');
  await page.click(H + '.ytf-chip:nth-child(2)'); await page.click(H + '[data-a="loop"]'); await yt('(p.seekTo(33.25), p.playVideo(), 1)'); await sleep(700); ok(await yt('p.getCurrentTime()') < 14, '구간 반복 — V1 끝에서 V1 처음으로', await yt('p.getCurrentTime()'));
  await page.click(H + '[data-yp-rate="0.75"]'); ok(await yt('p.r') === 0.75, '빠르기 0.75배');
  await at(50); await page.click(H + '[data-yp="a"]'); await at(55); await page.click(H + '[data-yp="b"]'); await yt('(p.seekTo(54.95), 1)'); await sleep(600); let t = await yt('p.getCurrentTime()'); ok(t >= 50 && t < 52 && /0:50 – 0:55/.test(await page.textContent(H + '[data-yp-ab]')), 'A–B 반복', t);
  ok(await page.locator(H + '[data-a="loop"].on').count() === 0, 'A–B 를 켜면 구간 반복은 꺼짐'); await shot('yp-song');
  await page.click(H + '[data-yp="clear"]'); await at(20); await page.click(H + '[data-yp="fwd"]'); ok(await yt('p.getCurrentTime()') === 30, '10초 앞으로'); await page.click(H + '[data-yp="play"]'); ok(await yt('p.s') === 1, '재생 단추');
  await page.click(H + '[data-yp="one"]'); await yt('(p.seekTo(200), p.set(0), 1)'); ok(await yt('p.getCurrentTime()') < 2 && await yt('p.s') === 1, '한 곡 반복'); 
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '폰에서 옆으로 넘치지 않음');
  await page.click('#song-B [data-cn-playat]'); await page.waitForSelector('#song-B .ytf-head'); ok(await page.evaluate(() => window.__yt.length === 2 && window.__yt[0].dead && document.querySelector('#song-A [data-yp-host]').hidden), '다른 곡을 열면 앞의 것은 닫힘');
  await sleep(200); ok(await yt('p.r') === 0.75, '빠르기는 다음 곡에도 그대로'); await page.click('#song-B [data-yp="close"]'); ok(await page.evaluate(() => window.__yt[1].dead && !YNYtPrac.isOpen()), '닫기');

  console.log('■ 더 보기 → 콘티 전체 이어서');
  await page.click('.c2-more > summary'); await page.click('[data-yp-all]'); const Q = '.c2-top [data-yp-host] '; await page.waitForSelector(Q + '.ytf-chip'); ok(await page.locator(Q + '.ytf-chip').count() === 3, '저장한 태그가 여기서도 보임'); await shot('yp-all');
  await yt('(p.set(0), 1)'); await page.waitForFunction(() => window.__yt[2].vid === 'abcdefghijk'); ok(/Holy Forever/.test(await page.textContent(Q + '[data-yp-now]')), '한 곡이 끝나면 다음 곡으로');
  await page.click(Q + '[data-yp-i="0"]'); ok(await yt('p.vid') === 'dQw4w9WgXcQ', '목록에서 골라 듣기');
  await yt('(p.o.events.onError({}), 1)'); ok(/유튜브에서 열기/.test(await page.textContent(Q + '[data-yp-msg]')), '막힌 영상이면 안내');
  await page.goto(BASE + '/conti?team=' + TEAM + '&date=' + DATE + '#yt'); await page.waitForSelector(Q + '.yp-video'); ok(true, '홈 안내(#yt) → 바로 펼쳐짐');
  await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(U); await page.click(S + '[data-cn-playat]'); await page.waitForSelector(H + '.ytf-chip'); await sleep(400); await shot('yp-pc'); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '컴퓨터 화면');
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(BASE + '/'); await page.click('#song-A [data-cn-playat]'); await page.waitForSelector(H + '.ytf-chip'); await sleep(300); await shot('yp-home'); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '홈에서도 열림');
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
