/**
 * 미디어팀 메일 — 요일 · 시간 바꾸기 · 미리보기 · 지금 보내기 · 토요일 아침 9시 주일 안내 (메일은 실제로 안 나감)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-media-mail.js [스크린샷 폴더]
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
  invalidate: () => {}, folderId: () => 'FOLDER', getSetting: async (k, f) => { const r = rowsOf('설정').find((x) => x['키'] === k); return r ? r['값'] : f; },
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

const MAILS = []; let MAIL_FAIL = false; { const p = require.resolve(path.join(ROOT, 'lib/mailer')); require.cache[p] = { id: p, filename: p, loaded: true, exports: { configured: () => true, send: async (m) => { if (MAIL_FAIL) throw new Error('x'); MAILS.push(m); } } }; }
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
  const mm = require(path.join(ROOT, 'lib/mediaMail')), SUN = mm.nextSunday(), day = (n) => plus(SUN, n - 7), set = (k) => (rowsOf('설정').find((r) => r['키'] === k) || {})['값'];
  rowsOf('찬양콘티').forEach((r) => { if (r['날짜'] === DATE) r['날짜'] = SUN; r['올린시각'] = '2026-01-01T00:00:00Z'; }); const old = '2026-01-01T00:00:00Z';
  for (const id of ['A', 'B', 'C', 'D']) { FILES['/sheet/MM' + id + 'MMMMMMMMMM'] = await mk([['S' + id]]); }
  TABS['악보저장소'] = ['A', 'B', 'C'].map((id) => ({ ID: 'S' + id, 팀ID: TEAM, 날짜: SUN, 행사ID: '', 곡ID: id, 제목: id, 파일링크: '/sheet/MM' + id + 'MMMMMMMMMM', 올린시각: old }));
  const at = (d, hour, minute) => mm.run({ today: day(d), dow: d % 7, hour, minute: minute || 0 }), rec = () => JSON.parse(set('미디어메일보냄:' + TEAM + ':' + SUN) || 'null'), patch = (o) => { rowsOf('설정').find((r) => r['키'] === '미디어메일보냄:' + TEAM + ':' + SUN)['값'] = JSON.stringify(Object.assign(rec(), o)); };
  const friday = new Date(day(5) + 'T18:05:00Z').toISOString();
  console.log('■ 자동 — 기본은 금요일 오후 1시 그대로');
  await at(4, 20); await at(5, 12, 59); ok(!MAILS.length, '금요일 1시 전에는 안 보냄'); let r = await at(5, 13); ok(!MAILS.length && /악보 없음/.test(JSON.stringify(r)), '악보가 다 안 올라왔으면 기다림', r);
  rowsOf('악보저장소').push({ ID: 'SD', 팀ID: TEAM, 날짜: SUN, 행사ID: '', 곡ID: 'D', 제목: 'D', 파일링크: '/sheet/MMDMMMMMMMMMM', 올린시각: old });
  await at(5, 13); ok(MAILS.length === 1 && MAILS[0].to === 'media@ynchurch.com' && !/변경/.test(MAILS[0].subject) && /금요일 오후 1시/.test(MAILS[0].html) && !/토요일 아침 9시/.test(MAILS[0].html) && /보낸 뒤 곡/.test(MAILS[0].html) && MAILS[0].attachments[0].content.length > 1000, '다 올라오면 보냄 (PDF 첨부)', MAILS.map((m) => m.subject)); await at(5, 14); ok(MAILS.length === 1, '두 번 안 감');
  console.log('■ 토요일 아침 9시 — 미디어팀에도 주일 안내'); patch({ at: friday });
  rowsOf('찬양콘티').find((x) => x['ID'] === 'A')['Key'] = 'E'; await at(6, 9); ok(MAILS.length === 1 && !rec().sunAt, '기본은 꺼짐 — 토요일 9시에 안 감'); rowsOf('설정').push({ 키: '미디어주일안내', 값: '켜짐' }); await at(6, 8, 50); ok(MAILS.length === 1, '9시 전에는 안 감'); MAIL_FAIL = true; await at(6, 9); MAIL_FAIL = false; ok(MAILS.length === 1 && !rec().sunAt, '못 보냈으면 보낸 것으로 치지 않음 (다음에 다시)'); await at(6, 9, 15);
  ok(MAILS.length === 2 && /^\[변경\]/.test(MAILS[1].subject) && /내일 주일/.test(MAILS[1].text) && /Way Maker — .*E/.test(MAILS[1].text) && !/악보 바뀜/.test(MAILS[1].text), '바뀐 곳을 표시해서 보냄 (머리말만 새로 만든 것은 악보 바뀜이 아님)', MAILS[1] && [MAILS[1].subject, MAILS[1].text.slice(0, 260)]); await at(6, 9, 30); ok(MAILS.length === 2, '한 번만');
  patch({ at: new Date(day(6) + 'T14:15:00Z').toISOString() }); await at(6, 18); ok(MAILS.length === 2 && rec().checkedAt, '저녁 6시 — 그 뒤 안 바뀌었으면 안 보냄'); patch({ checkedAt: '' }); rowsOf('찬양콘티').find((x) => x['ID'] === 'B')['BPM'] = '80'; await at(6, 18, 15); ok(MAILS.length === 3 && /Holy Forever — /.test(MAILS[2].text) && !/Way Maker — /.test(MAILS[2].text), '저녁 6시 — 또 바뀌었으면 그 바뀐 곳만');
  patch({ at: friday, sunAt: '', checkedAt: '' }); await at(6, 9); ok(MAILS.length === 4 && /^\[주일 안내\]/.test(MAILS[3].subject) && /바뀐 곳은 없어요/.test(MAILS[3].text), '안 바뀌었어도 토요일 안내는 감', MAILS[3] && MAILS[3].subject);
  const U = BASE + '/admin', M = '#media-mail ', shot = async (n) => { if (SHOT) await page.locator('#media-mail').screenshot({ path: path.join(SHOT, n + '.png') }); };
  console.log('■ 관리 화면'); ADMIN = true; page.on('dialog', (d) => { ok(/media@ynchurch\.com/.test(d.message()) && (/「송구영신/.test(d.message()) || /\n/.test(d.message())), '보내기 전 확인', d.message()); d.accept().catch(() => {}); });
  await page.goto(U); await page.evaluate(() => { for (let e = document.querySelector('#media-mail'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await shot('mm-390'); ok(/금요일 오후 1시/.test(await page.textContent(M)) && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '화면 · 옆으로 안 넘침');
  await page.selectOption(M + '[name=dow]', '4'); await page.selectOption(M + '[name=time]', '20:30'); await page.click(M + 'form[action$="/when"] button'); await page.waitForFunction(() => /목요일 오후 8시 30분/.test((document.querySelector('#media-mail .ph-li-title') || {}).textContent || '')); ok(set('미디어메일시간') === '4-20:30', '목요일 오후 8시 30분으로');
  TABS['설정'] = rowsOf('설정').filter((x) => !/^미디어메일보냄/.test(x['키'])); MAILS.length = 0; await at(4, 20); ok(!MAILS.length, '바꾼 시간 전'); await at(4, 20, 30); ok(MAILS.length === 1 && /목요일 오후 8시 30분/.test(MAILS[0].html), '바꾼 시간에 보냄');
  const pv = await (await fetch(U + '/media-mail/preview?team=' + TEAM)).text(), ps = await (await fetch(U + '/media-mail/preview?kind=sun&team=' + TEAM)).text(); ok(/메일 미리보기/.test(pv) && /첨부: .*페이지\)/.test(pv) && /Way Maker/.test(pv) && MAILS.length === 1, '미리보기 (안 보내짐)'); ok(/내일 주일/.test(ps) && /바뀐 곳은 없어요/.test(ps), '주일 안내 미리보기');
  await page.goto(U + '?rm=1'); await page.evaluate(() => { for (let e = document.querySelector('#media-mail'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await page.click(M + 'form[action$="/test"] button'); for (let i = 0; i < 60 && MAILS.length < 2; i++) await sleep(100); ok(MAILS[1] && MAILS[1].to === 'lead@test' && /^\[시험\]/.test(MAILS[1].subject), '나에게 시험 메일');
  await sleep(500); await page.goto(U + '?rm=2'); await page.evaluate(() => { for (let e = document.querySelector('#media-mail'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await page.click(M + 'form[action$="/now"] button'); for (let i = 0; i < 60 && MAILS.length < 3; i++) await sleep(100); ok(MAILS[2] && MAILS[2].to === 'media@ynchurch.com', '지금 보내기'); await sleep(300); ok(/지금 보내기/.test(set('미디어메일보냄:' + TEAM + ':' + SUN)), '보낸 기록');
  ok(mm.parseWhen('0-13:00') === null && mm.parseWhen('5-25:00') === null && mm.parseWhen('x') === null, '이상한 값은 안 받음');
  await fetch(U + '/media-mail/sunday', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'to=0' }); patch({ at: friday, sunAt: '' }); MAILS.length = 0; await at(6, 9); ok(!MAILS.length, '주일 안내만 끄기');
  console.log('■ [변경] 메일 칸'); const pc = async () => (await fetch(U + '/media-mail/preview?kind=chg&team=' + TEAM)).text();
  ok(/바뀐 곳이 없어요/.test(await pc()), '안 바뀌었으면 안 간다고 안내'); rowsOf('찬양콘티').find((x) => x['ID'] === 'C')['Key'] = 'D'; let cv = await pc(); ok(/제목: \[변경\]/.test(cv) && /Amazing Grace/.test(cv) && !MAILS.length, '바뀐 곳 미리보기 (안 보내짐)');
  const post = (b) => fetch(U + '/media-mail/change', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'to=' + b }); await post(0); patch({ checkedAt: '' }); await at(6, 18); ok(!MAILS.length && !/\[변경\]<\/b> 메일로/.test(await (await fetch(U + '/media-mail/preview?team=' + TEAM)).text()), '끄면 안 가고, 메일에도 약속하지 않음'); await post(1); await at(6, 18); ok(MAILS.length === 1 && /^\[변경\]/.test(MAILS[0].subject), '켜면 감');
  await page.setViewportSize({ width: 820, height: 1180 }); await page.goto(U); await page.evaluate(() => { for (let e = document.querySelector('#media-mail'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); await shot('mm-820');
  console.log('■ 주일 외 예배 — 콘티 화면 버튼으로'); MAILS.length = 0;
  rowsOf('특별예배').push({ ID: 'EVMAIL0001', 팀ID: TEAM, 날짜: SUN, 이름: "송구영신 '감사' 예배", 예배시간: '23:00' });       // 주일과 같은 날짜여도 섞이지 않게
  rowsOf('찬양콘티').push(song({ ID: 'EA', 날짜: SUN, 행사ID: 'EVMAIL0001', 순서: 1, 제목: '은혜 아니면' })); rowsOf('악보저장소').push({ ID: 'SEA', 팀ID: TEAM, 날짜: SUN, 행사ID: 'EVMAIL0001', 곡ID: 'EA', 제목: 'EA', 파일링크: '/sheet/MMAMMMMMMMMMM', 올린시각: old });
  rowsOf('찬양편성').push({ 팀ID: TEAM, 날짜: SUN, 행사ID: 'EVMAIL0001', 포지션: '인도자', 이름: '한인도' });
  const EU = BASE + '/conti?team=' + TEAM + '&event=EVMAIL0001', sunRec = set('미디어메일보냄:' + TEAM + ':' + SUN), press = async () => { await page.goto(EU + '&r=' + Math.random()); await page.evaluate(() => { document.querySelector('.c2-more').open = true; }); if (SHOT) await page.screenshot({ path: path.join(SHOT, 'mm-ev.png') }); const n0 = MAILS.length; await page.click('.cn-mediaform button'); for (let i = 0; i < 80 && MAILS.length === n0; i++) await sleep(100); await sleep(400); return MAILS[MAILS.length - 1] || {}; };
  for (let d = 1; d <= 7; d++) await at(d, 19); MAILS.length = 0;
  let em = await press(); if (SHOT) require('fs').writeFileSync(path.join(SHOT, 'mm-ev.html'), em.html || '');
  ok(MAILS.length === 1 && em.to === 'media@ynchurch.com' && /송구영신 '감사' 예배 찬양 콘티/.test(em.subject) && !/주일/.test(em.subject) && !/이번 주일/.test(em.text) && em.attachments[0].content.length > 1000, '버튼 → 예배 이름으로 메일 · PDF', [em.subject, em.text]);
  ok(/은혜 아니면/.test(em.html) && !/Way Maker/.test(em.html) && /인도자/.test(em.html) && !/드럼/.test(em.html) && /오후 11시/.test(em.html) && /event=EVMAIL0001/.test(em.html) && !/토요일|매주/.test(em.html), '그 예배의 곡 · 편성 · 시간만, 자동 메일 약속은 없음');
  ok(set('미디어메일보냄:' + TEAM + ':ev-EVMAIL0001') && set('미디어메일보냄:' + TEAM + ':' + SUN) === sunRec, '보낸 기록은 주일과 따로'); await page.goto(EU); ok(/보냄 ·/.test(await page.textContent('.cn-mediasent').catch(() => '')), '콘티에 보낸 때 표시');
  rowsOf('찬양콘티').find((x) => x['ID'] === 'EA')['Key'] = 'A'; em = await press(); ok(/^\[변경\]/.test(em.subject) && /Key/.test(em.html), '고치고 다시 누르면 [변경] 메일', em.subject);
  ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
