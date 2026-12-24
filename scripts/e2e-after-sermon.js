/**
 * 설교 후 찬양 안내 — 기본 말 · 그 주만 바꾸기 · 카톡 글 · 변경기록
 *   NODE_PATH=$(npm root -g) node scripts/e2e-after-sermon.js [스크린샷 폴더]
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
  const U = BASE + '/conti?team=' + TEAM + '&date=' + DATE, R = '.c2-aft ', shot = async (n) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, n + '.png'), fullPage: true }); };
  const say = async () => (await page.textContent(R + '.c2-aftw')).replace(/\s+/g, ' ').trim(), saved = () => rowsOf('설정').filter((r) => /^설교후:/.test(r['키'])), kakao = () => page.evaluate(() => (document.querySelector('[data-cn-kakaotxt]') || {}).value || ''), fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.goto(U); ok(await say() === '찬송가기도 반주는 마지막 곡 「Goodness of God」', '기본 — 찬송가 · 기도 반주는 마지막 곡 (제목까지)', await say()); ok(/\[설교 후\] 찬송가 · 기도 반주는 마지막 곡 「Goodness of God」/.test(await kakao()), '카톡 글에도', (await kakao()).slice(-120)); await shot('aft-1');
  await page.click(R + 'summary'); ok(await page.locator(R + 'input[type=text]').isHidden(), '적는 칸은 「직접 적기」 때만'); await page.check(R + 'input[value=last]'); await shot('aft-2'); ok(await fits(), '펼쳐도 옆으로 안 넘침');
  await page.click(R + 'button'); await page.waitForFunction(() => /부른 뒤 기도/.test((document.querySelector('.c2-aftw') || {}).textContent || '')); ok(saved().length === 1 && saved()[0]['키'].endsWith(DATE), '마지막 곡 부르고 기도 — 이 주만 저장', await say());
  await page.click(R + 'summary'); await page.check(R + 'input[value=text]'); await page.fill(R + 'input[type=text]', '은혜 <1절> 부르고 기도'); await shot('aft-3'); await page.click(R + 'button'); await page.waitForFunction(() => /은혜/.test((document.querySelector('.c2-aftw') || {}).textContent || '')); ok(await say() === '은혜 <1절> 부르고 기도', '다른 곡 · 직접 적기', await say());
  await page.goto(U.replace(DATE, '2027-01-10')); ok(/^찬송가/.test(await say()), '다른 주는 그대로 기본'); await page.goto(U);
  ok(rowsOf('콘티변경기록').filter((r) => r['곡'] === '설교 후 찬양' && r['항목'] === '안내').length === 2, '변경기록에 남음');
  await page.goto(BASE + '/conti/history?team=' + TEAM + '&date=' + DATE); ok(/설교 후 찬양/.test(await page.textContent('body')), '변경기록 화면'); await page.goto(U);
  await page.click(R + 'summary'); await page.check(R + 'input[value=""]'); await page.click(R + 'button'); await page.waitForFunction(() => /찬송가/.test((document.querySelector('.c2-aftw') || {}).textContent || '')); ok(!saved().length, '기본으로 되돌리기');
  rowsOf('찬양콘티').push({ ID: 'F', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 구분: '결단', 순서: 1, 제목: 'After Song' }); await page.goto(U); ok(await page.locator(R).count() === 0 && !/\[설교 후\]/.test(await kakao()), '설교 후 곡을 올리면 기본 말 대신 그 곡');
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
