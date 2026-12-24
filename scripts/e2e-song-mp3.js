/**
 * 올려 둔 MP3(참고 음원)를 콘티 · 홈에서 바로 듣기 + 관리에서 폐회송 연도 추가
 *   NODE_PATH=$(npm root -g) node scripts/e2e-song-mp3.js [스크린샷 폴더]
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
  const rec = (id, title, n) => ({ ID: id, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 구분: '참고', 제목: title, 링크: BASE + '/t/' + n + '.wav', 올린사람: '김리더', 올린시각: '' });
  rowsOf('녹음').push(rec('R1', 'Way Maker', 'a'), rec('R2', 'Amazing Grace', 'b'), rec('R3', 'Amazing Grace 2', 'c'), rec('R4', 'Goodness of God', 'gone'));
  const openA = async () => { await page.click(A + '[data-cn-playat]'); await page.click(H + '[data-yp="alt"]'); };
  const U = BASE + '/conti?team=' + TEAM + '&date=' + DATE, shot = async (n) => { if (SHOT) await page.screenshot({ path: path.join(SHOT, n + '.png'), fullPage: true }); };
  const au = (f) => page.evaluate((s) => { const a = document.querySelector('[data-yp-host] audio'); return new Function('a', 'return ' + s)(a); }, f), fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const A = '#song-A ', H = A + '[data-yp-host] ', P = '#song-C ', G = P + '[data-yp-host] ';
  console.log('■ 콘티 — MP3 ▶');
  await page.goto(U);
  ok(await page.locator(A + '.c2-acts [data-yp-mp3]').count() === 1 && await page.locator(P + '[data-yp-audio]').count() === 1 && await page.locator('#song-B [data-yp-mp3]').count() === 0 && await page.evaluate(() => document.querySelector('#song-B [data-cn-playat]').innerHTML === document.querySelector('#song-C [data-yp-audio]').innerHTML), 'MP3 곡도 유튜브 곡과 똑같은 ▶ 하나');
  ok(await page.locator('.c2-ref').count() === 0 && await fits(), '예전 「참고 음원 N개」 줄은 단추로 바뀜 · 옆으로 안 넘침'); await shot('mp3-list');
  await openA(); await page.waitForFunction(() => { const a = document.querySelector('[data-yp-host] audio'); return a && !a.paused && a.currentTime > 0.2; });
  ok(await page.locator(H + '.yp-video').count() === 0 && /Way Maker/.test(await page.textContent(H + '[data-yp-now]')) && await page.getAttribute(A + '[data-cn-playat]', 'aria-expanded') === 'true', '곡 아래에 플레이어가 열리고 바로 재생');
  await page.click(H + '[data-yp="fwd"]'); await sleep(200); ok(await au('a.currentTime') > 10, '10초 앞으로'); await page.click(H + '[data-yp-rate="0.75"]'); ok(await au('a.playbackRate') === 0.75, '빠르기');
  await page.locator(H + '.yp-bar input').fill('500'); await page.locator(H + '.yp-bar input').dispatchEvent('change'); await sleep(200); ok(Math.abs(await au('a.currentTime') - 20) < 1.5, '재생 막대로 옮기기', await au('a.currentTime'));
  await page.click(H + '[data-yp="a"]'); await au('(a.currentTime = 26, 1)'); await sleep(300); await page.click(H + '[data-yp="b"]'); await au('(a.currentTime = 25.9, 1)'); await sleep(700); ok(await au('a.currentTime') < 24, 'A–B 반복', await au('a.currentTime')); await shot('mp3-play');
  await page.click(H + '[data-yp="clear"]'); await page.click(H + '[data-yp="one"]'); await au('(a.currentTime = 39.6, 1)'); await sleep(1500); ok(await au('!a.paused && a.currentTime < 5'), '한 곡 반복');
  await page.click(H + '[data-yp="play"]'); await sleep(250); ok(await au('a.paused'), '멈춤');
  await page.click(H + '[data-yp="alt"]'); await page.waitForSelector(H + '.yp-video'); ok(await page.locator(H + 'audio').count() === 0, '「유튜브」를 누르면 MP3는 멈추고 영상으로');
  await page.click(H + '[data-yp="alt"]'); await page.waitForSelector(H + 'audio', { state: 'attached' }); ok(await page.evaluate(() => window.__yt.every((p) => p.dead)), '다시 MP3 로');
  await page.click(P + '[data-yp-audio]'); await page.waitForSelector(G + '.yp-list'); ok(await page.locator(G + '[data-yp-i]').count() === 2 && await page.locator('audio[src]').count() === 1, 'MP3가 두 개면 골라 듣기 · 앞 곡은 닫힘');
  await page.click(G + '[data-yp-i="1"]'); await page.waitForFunction(() => /\/t\/c\.wav/.test(document.querySelector('[data-yp-host] audio').src)); ok(true, '두 번째 MP3');
  await page.click(G + '[data-as-open]'); await sleep(500); ok(await au('a ? a.paused : true'), '「키 바꿔 듣기」를 열면 이 재생은 멈춤'); await shot('mp3-key');
  await page.goto(U); await page.click('#song-D [data-yp-audio]'); await page.waitForFunction(() => /재생하지 못했어요/.test(document.querySelector('#song-D [data-yp-msg]').textContent)); ok(true, '없는 파일이면 안내');
  // 원곡 + Inst — 유튜브도 있는 곡(A)
  rowsOf('녹음').push(rec('R7', 'Way Maker · Inst', 'inst')); await page.goto(U); await page.click(A + '[data-cn-playat]'); await page.waitForSelector(H + '.yp-tracks');
  const tk = () => page.locator(H + '.yp-tracks li').allTextContents(); ok((await tk()).length === 3 && /유튜브/.test((await tk())[0]) && /1Way Maker$/.test((await tk())[1]) && /Way Maker · Inst/.test((await tk())[2]), '▶ 를 누르면 유튜브 · 원곡 · Inst 가 모두 보임', await tk()); await shot('tracks-yt');
  await page.click(H + '[data-yp-tr="1"]'); await page.waitForFunction(() => /inst\.wav/.test((document.querySelector('[data-yp-host] audio') || {}).src || '')); ok(/지금/.test((await tk())[2]) && !/지금/.test((await tk())[0]), 'Inst 를 누르면 바로 Inst'); await shot('tracks-mp3'); ok(await fits(), '옆으로 안 넘침');
  await page.click(H + '[data-yp-i="0"]'); await page.waitForFunction(() => /\/a\.wav/.test(document.querySelector('[data-yp-host] audio').src)); await page.click(H + '.yp-tracks [data-yp="alt"]'); await page.waitForSelector(H + '.yp-video'); ok(true, '원곡 → 유튜브로 다시');
  rowsOf('녹음').splice(rowsOf('녹음').findIndex((r) => r['ID'] === 'R7'), 1);
  rowsOf('녹음').push(Object.assign(rec('R9', 'Holy Forever', 'old'), { 날짜: '2026-11-01' })); await page.goto(U); ok(await page.locator('#song-B [data-yp-mp3]').count() === 1, '다른 날 올린 같은 곡 MP3도 여기서 들음');
  console.log('■ 홈 · 넓은 화면');
  await page.goto(BASE + '/'); ok(await page.locator(P + '[data-yp-audio]').count() === 1 && await fits(), '홈에도 ▶'); const lined = () => page.evaluate(() => { const r = [...document.querySelectorAll('.h14-songs .c2-row')], x = r.map((e) => Math.round(e.querySelector('.c2-k').getBoundingClientRect().right)); return new Set(x).size === 1 && r.every((e) => { const k = e.querySelector('.c2-k').getBoundingClientRect(), a = e.querySelector('.c2-acts').firstElementChild; return !a || a.getBoundingClientRect().left >= k.right - 1; }); });
  ok(await lined(), '홈 — Key · BPM 칸이 줄마다 나란히'); rowsOf('악보저장소').push({ ID: 'S3', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 'A', 제목: 'wm', 파일링크: '/sheet/OWNOWNOWNOWN' }); await page.reload(); ok(await page.locator(A + '.c2-acts > *').count() === 2 && await lined() && await fits(), '유튜브 · MP3 · 악보가 다 있어도 나란히'); await shot('mp3-home3'); await openA(); await page.waitForSelector(H + 'audio', { state: 'attached' }); await sleep(300); await shot('mp3-home'); ok(await fits(), '홈에서 열어도 옆으로 안 넘침');
  for (const w of [360, 820, 1440]) { await page.setViewportSize({ width: w, height: 900 }); await page.goto(U); await openA(); await sleep(400); ok(await fits(), w + ' 화면'); await shot('mp3-' + w); }
  console.log('■ 레코딩 — 참고 음원 탭');
  await page.setViewportSize({ width: 820, height: 1180 }); rowsOf('녹음').push(rec('RX', '어느 곡도 아닌 파일', 'loose')); rowsOf('녹음').splice(rowsOf('녹음').findIndex((r) => r['ID'] === 'R9'), 1); await page.goto(BASE + '/conti/listen?team=' + TEAM + '&date=' + DATE + '&kind=' + encodeURIComponent('참고'));
  const L = '.ls14-ref '; ok(await page.locator(L + '[data-song]').count() >= 5 && await page.locator('.ls13-song').count() === 0, '콘티 곡마다 한 줄 · 「여기서 시작」 없음');
  await page.click(L + P + '[data-yp-audio]'); await page.waitForFunction(() => /\/t\/[bc]\.wav/.test((document.querySelector('[data-yp-host] audio') || {}).src || '')); ok(/Amazing Grace/.test(await page.textContent(G + '[data-yp-now]')), 'MP3 곡을 누르면 그 곡 MP3');
  await page.click(L + '#song-B [data-cn-playat]'); await page.waitForSelector('#song-B .yp-video'); const vb = await page.locator('#song-B .yp-video').boundingBox(); ok(/Holy Forever/.test(await page.textContent('#song-B [data-yp-now]')) && await page.locator('audio[src]').count() === 0, '유튜브만 있는 곡을 누르면 그 곡 유튜브 · 앞 곡은 멈춤'); ok(vb.width <= 357 && vb.height >= 199, '영상은 작게', vb); await shot('ref-tab');
  await page.click(L + '#song-A .c2-t b'); await page.waitForSelector(H + '.yp-video'); ok(await page.locator('#song-B .yp-video').count() === 0, '곡 이름을 눌러도 재생');
  ok(/그 밖의 음원/.test(await page.textContent(L)) && /어느 곡도 아닌 파일/.test(await page.textContent(L)), '곡과 안 맞는 파일은 따로'); for (const wd of [360, 1440]) { await page.setViewportSize({ width: wd, height: 900 }); ok(await fits(), wd + ' 화면'); }
  console.log('■ 관리 — 폐회송 연도 추가');
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(BASE + '/admin'); const Y = '.ch-yadd ';
  const now = new Date().getFullYear(), far = now + 3, near = now + 2; const box = page.locator('.ch-year', { has: page.locator('summary b', { hasText: new RegExp('^' + far + '년$') }) });
  ok(await box.count() === 0, far + '년은 아직 없음'); await page.click(Y + 'summary'); const opts = await page.locator(Y + 'option').allTextContents(); ok(opts[0] === near + '년' && opts.length >= 8, '앞으로의 해를 고름', opts); await shot('admin-add');
  await page.selectOption(Y + 'select', String(far)); await page.fill(Y + '[name="제목"]', '새 노래'); await page.fill(Y + '[name="Key"]', 'E'); await page.click(Y + 'button[type=submit]'); await box.waitFor();
  ok(rowsOf('설정').some((r) => r['키'] === '폐회송:' + TEAM + ':' + far && /새 노래/.test(r['값'])) && await box.evaluate((e) => e.open), far + '년이 저장되고 그 칸이 펼쳐짐 (악보 · MP3 올리기)'); ok(await box.locator('input[type=file]').count() === 2 && await fits(), '그 해에도 악보 · MP3'); await shot('admin-year');
  const ch = require(path.join(ROOT, 'lib/closingHymn')); ok((await ch.get(TEAM, far + '-01-10'))['제목'] === '새 노래' && !(await ch.get(TEAM, near + '-01-10')), '그 해부터 그 곡 (앞 해에는 영향 없음)');
  await page.click(Y + 'summary').catch(() => {}); ok(!(await page.locator(Y + 'option').allTextContents()).includes(far + '년'), '추가한 해는 목록에서 빠짐');
  await box.locator('.ch-ydel button').click(); await box.waitFor({ state: 'detached' }); ok(!rowsOf('설정').some((r) => r['키'] === '폐회송:' + TEAM + ':' + far), '잘못 넣은 해는 지우기');
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
