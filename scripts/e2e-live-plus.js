/**
 * 라이브 악보 (2026-12-22) — 콘티 ↔ 악보 연결이 순서를 바꿔도 그대로 · 못 불러온 악보 다시 불러오기 · 송폼 고치기 → 콘티 · 마지막 저장 뒤 악보 PDF 자동 저장
 *   진짜 routes/live.js · conti.js · lib/realtime.js · public/worship 를 쓰고, 구글(시트 · 드라이브)만 가짜로
 *   NODE_PATH=$(npm root -g) node scripts/e2e-live-plus.js      (playwright 필요)
 */
process.env.SESSION_SECRET = 'test-secret-'.repeat(4); process.env.NODE_ENV = 'test'; process.env.TZ='America/Toronto';
const path = require('path'), http = require('http');
const ROOT = process.env.HUB || path.join(__dirname, '..');
const TEAM = 'Kairos', DATE = '2026-12-27';
const NAMES = ['내 영혼은 안전합니다', 'Way Maker', '주 은혜임을', 'Holy Forever', 'Amazing Grace'];
const fid = (i) => 'DRIVEFILE' + String(i).padStart(4, '0') + 'xxxxxxxxxx';
const DB = {
  '찬양콘티': NAMES.map((t, i) => ({ ID: 's' + i, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 구분: '콘티', 순서: String(i + 1), 제목: t, Key: ['G','E','A','C','D'][i], BPM: ['61','72','68','74','80'][i], 송폼: 'Intro-V1-C-V2-C-B×2-C-Out', 팀: '어노인팅', 유튜브: 'https://www.youtube.com/watch?v=abcdefghij' + i })),
  '악보저장소': NAMES.map((t, i) => ({ ID: 'r' + i, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 's' + i, 제목: t, 파일링크: 'https://drive.google.com/file/d/' + fid(i) + '/view', 쪽: '', 올린시각: '2026-10-0' + (i + 1) })),
  '녹음': [ { ID:'a1', 팀ID: TEAM, 날짜: DATE, 행사ID:'', 제목:'내 영혼은 안전합니다 연습', 링크:'https://drive.google.com/file/d/AUDIOFILE0001xxxxxxxx/view', 구분:'연습', 올린사람:'김리더', 올린시각:'2026-12-19T15:00:00Z' },
            { ID:'a2', 팀ID: TEAM, 날짜: DATE, 행사ID:'', 제목:'전체 연습 녹음', 링크:'https://drive.google.com/file/d/AUDIOFILE0002xxxxxxxx/view', 구분:'연습', 올린사람:'김리더', 올린시각:'2026-12-19T16:00:00Z' } ],
  '찬양편성': [['인도자','김리더'],['건반','이건반'],['음향','박음향']].map(([p,n])=>({팀ID:TEAM,날짜:DATE,행사ID:'',포지션:p,이름:n})),
};
const rows = (t) => (DB[t] = DB[t] || []);
const num = (t) => rows(t).map((r, i) => (r ? Object.assign({ __row: i + 2 }, r) : null)).filter(Boolean);
const p = require.resolve(path.join(ROOT, 'lib/sheetsDb'));
require.cache[p] = { id: p, filename: p, loaded: true, exports: new Proxy({
  readAll: async (t) => num(t), findWhere: async (t, f) => num(t).find(f) || null, findOne: async (t, c, v) => num(t).find((r) => String(r[c]) === String(v)) || null,
  appendRow: async (t, o) => { rows(t).push(Object.assign({}, o)); }, appendRows: async (t, a) => { a.forEach((o) => rows(t).push(Object.assign({}, o))); },
  updateRow: async (t, n, o) => { const x = Object.assign({}, o); delete x.__row; rows(t)[n - 2] = Object.assign({}, rows(t)[n - 2], x); }, deleteRow: async (t, n) => { rows(t).splice(n - 2, 1); },
  updateCells: async () => {}, invalidate: () => {}, getSetting: async (k, d) => d,
}, { get: (t, k) => (k in t ? t[k] : async () => null) }) };
const ga = require.resolve(path.join(ROOT, 'lib/googleAuth'));
require.cache[ga] = { id: ga, filename: ga, loaded: true, exports: new Proxy({ serviceAuth: () => ({ getAccessToken: async () => ({ token: 'fake' }) }) }, { get: (t, k) => (k in t ? t[k] : () => ({})) }) };
const USERS = { lead: { 이름: '김리더', 이메일: 'lead@test', 역할: '인도자' }, mem: { 이름: '이건반', 이메일: 'mem@test', 역할: '' } };
const tc = require.resolve(path.join(ROOT, 'lib/teamContext'));
require.cache[tc] = { id: tc, filename: tc, loaded: true, exports: { resolve: async (req) => ({ current: TEAM, teams: [TEAM], member: USERS[req.who] || USERS.lead, isAdmin: false }) } };
const PDFs = {}; const realFetch = global.fetch;
global.fetch = async (url, opt) => { const m = /drive\/v3\/files\/([^?/]+)\?alt=media/.exec(String(url)); if (m) { const b = PDFs[m[1]] || PDFs[fid(0)]; return new Response(b, { status: 200, headers: { 'content-type': /^AUDIO/.test(m[1]) ? 'audio/mpeg' : 'application/pdf', 'content-length': String(b.length) } }); } return realFetch(url, opt); };
async function sheetPdf(i) {
  const { PDFDocument, rgb, StandardFonts } = require(ROOT + '/node_modules/pdf-lib'); const fk = require(ROOT + '/node_modules/@pdf-lib/fontkit');
  const d = await PDFDocument.create(); d.registerFontkit(fk); const f = await d.embedFont(require('fs').readFileSync(ROOT + '/public/fonts/Pretendard-SemiBold-KR.ttf')); const s = await d.embedFont(StandardFonts.HelveticaBold);
  for (let p = 0; p < (i === 1 ? 2 : 1); p++) { const g = d.addPage([612, 792]); g.drawText(NAMES[i], { x: 60, y: 735, size: 22, font: f }); g.drawText('Key ' + ['G','E','A','C','D'][i], { x: 500, y: 738, size: 13, font: s });
    for (let r = 0; r < 7; r++) { const y = 670 - r * 90; for (let l = 0; l < 5; l++) g.drawLine({ start: { x: 50, y: y - l * 7 }, end: { x: 562, y: y - l * 7 }, thickness: .8 });
      for (let b = 0; b <= 4; b++) g.drawLine({ start: { x: 50 + b * 128, y }, end: { x: 50 + b * 128, y: y - 28 }, thickness: 1 });
      ['G', 'D/F#', 'Em7', 'C'].forEach((c, k) => { g.drawText(c, { x: 62 + k * 128, y: y + 9, size: 13, font: s }); for (let n = 0; n < 4; n++) { const ny = y - 7 * ((n * 2 + k + r) % 4) - 3; g.drawEllipse({ x: 78 + k * 128 + n * 28, y: ny, xScale: 4.4, yScale: 3.2, color: rgb(0, 0, 0) }); g.drawLine({ start: { x: 82 + k * 128 + n * 28, y: ny }, end: { x: 82 + k * 128 + n * 28, y: ny + 22 }, thickness: 1 }); } });
      g.drawText('나 의 영 혼 이 잠 잠 히   하 나 님 만 바 람 이 여', { x: 66, y: y - 46, size: 11, font: f }); } }
  return Buffer.from(await d.save());
}
async function start(port, hook) {
  for (let i = 0; i < NAMES.length; i++) PDFs[fid(i)] = await sheetPdf(i);
  const express = require(ROOT + '/node_modules/express'); const app = express();
  app.use(express.json({ limit: '20mb' }));
  app.use((req, res, next) => { const m = /(?:^|; )u=(\w+)/.exec(req.headers.cookie || ''); req.who = m ? m[1] : 'lead'; req.session = { uid: req.who }; next(); });
  app.use(express.static(path.join(ROOT, 'public')));
  const live = require(path.join(ROOT, 'routes/live')); app.use(live);
  if (hook) hook(app);
  const server = http.createServer(app), liveStore = require(path.join(ROOT, 'lib/liveStore'));
  const rt = require(path.join(ROOT, 'lib/realtime')).attach(server, { log: console.error, auth: (t) => require(path.join(ROOT, 'lib/liveAuth')).verify(t),
    loadAnno: (f, s, team) => liveStore.readLayer(team, f, s, '*'), saveAnno: (f, s, it, by, team) => liveStore.writeLayer(team, f, s, '*', it, by), onAnnoSaved: (x) => { if (start.onAnno) start.onAnno(x); } });
  live.setRealtime(rt); await liveStore.loadAnnos();
  await new Promise((r) => server.listen(port || 0, r));
  return { base: 'http://127.0.0.1:' + server.address().port, DB, rt, live, app, TEAM, DATE, fid, liveStore, server, NAMES };
};

const { chromium } = require('playwright'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (a, b, x) => { const c = typeof a === 'string' ? b : a, m = typeof a === 'string' ? a : b; if (!c) bad++; console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); };
(async () => {
  const ORIG = JSON.stringify(DB); const S = await start(0);
  console.log('■ 콘티 ↔ 악보 연결');
  await (async () => {
  const br = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await br.newContext({ viewport: { width: 1180, height: 820 } }); await ctx.addInitScript(() => localStorage.setItem('yn.pv.spread', '0'));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) errs.push(m.text()); });
  const open = async () => { await p.goto(S.base + '/conti/practice?team=Kairos&date=' + S.DATE); await p.waitForFunction(() => window.YNPractice && YNPractice.current() && YNPractice.current().perf().drawn, null, { timeout: 20000 }); await p.waitForFunction(() => /실시간|함께/.test(document.querySelector('.pv-chips').textContent)).catch(() => {}); await p.waitForTimeout(900); };
  // 곡 이름과 상관없는 파일 이름 — 연결은 "어느 곡에 붙였나" 로만 알 수 있게
  S.DB['악보저장소'].forEach((r, i) => { r.제목 = 'scan' + i; });
  await open();
  const flow = async () => { const out = []; await p.evaluate(() => { const P = YNPractice.current().P; }); for (let k = 0; k < 7; k++) { out.push(await p.evaluate(() => { const P = YNPractice.current().P; return (P.song() || {}).title + '=' + P.file().id.slice(9, 13) + '@' + P.page(); })); const b = out[out.length - 1]; await p.evaluate(() => YNPractice.current().next()); await p.waitForTimeout(500); } return out; };
  const want = (order) => { const o = []; order.forEach((i) => { o.push(S.NAMES[i] + '=000' + i + '@1'); if (i === 1) o.push(S.NAMES[i] + '=000' + i + '@2'); }); return o; };
  const uniq = (a) => a.filter((x, i) => i === 0 || a[i - 1] !== x);
  let f = uniq(await flow()); ok(JSON.stringify(f) === JSON.stringify(want([0, 1, 2, 3, 4])), '콘티 순서대로 넘어감', f);
  // 페이지 연결을 직접 정하고 순서를 바꿈
  await p.evaluate(() => { const P = YNPractice.current().P; P.cfgSet('map', P.sheets.find((s) => /0001/.test(s.id)).id, { 1: 1, 2: 1, t: { 1: 'Way Maker', 2: 'Way Maker' } }); }); await p.waitForTimeout(300);
  const ord = [3, 0, 4, 1, 2]; ord.forEach((i, n) => { S.DB['찬양콘티'][i].순서 = String(n + 1); });
  S.rt.broadcast(S.DATE, 'songs:changed', { by: 'x' }, S.TEAM); await p.waitForTimeout(1800);
  await p.evaluate(() => { const s = document.querySelector('.pv-songsel'); s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await p.waitForTimeout(900);
  f = uniq(await flow()); ok(JSON.stringify(f) === JSON.stringify(want(ord)), '열어 둔 채 콘티 순서를 바꿔도 곡 ↔ 악보가 그대로', f);
  await open(); f = uniq(await flow()); ok(JSON.stringify(f) === JSON.stringify(want(ord)), '새로 열어도 1번 곡부터 같은 연결', f);
  // 옛 화면(순번이 예전)에서 곡 정보를 고쳐도 다른 곡을 덮어쓰지 않음
  const before = S.DB['찬양콘티'].map((r) => r.송폼);
  await p.evaluate(() => { const P = YNPractice.current().P; const i = P.songs.findIndex((s) => s.title === 'Way Maker'); P.songs[i].seq = 1; P.saveSongInfo(i, { form: 'V-C-TEST' }); }); await p.waitForTimeout(600);
  ok(S.DB['찬양콘티'][1].송폼 === 'V-C-TEST' && [0, 2, 3, 4].every((i) => S.DB['찬양콘티'][i].송폼 === before[i]), '순번이 어긋나도 제목이 맞는 곡에만 저장', S.DB['찬양콘티'].map((r) => r.송폼));
  // 악보 불러오기 실패 → 스스로 다시
  const c2 = await br.newContext({ viewport: { width: 1180, height: 820 } }), q = await c2.newPage(); let hits = 0; q.on('pageerror', (e) => errs.push(e.message)); await c2.route('**/sheet/**', (r) => { hits++; return r.abort(); });
  await q.goto(S.base + '/conti/practice?team=Kairos&date=' + S.DATE); await q.waitForFunction(() => !!document.querySelector('.pv-lderr-b'), null, { timeout: 25000 }).catch(() => {});
  ok(await q.evaluate(() => !!document.querySelector('.pv-lderr-b')), '악보를 못 불러오면 「다시 불러오기」 단추');
  await c2.unroute('**/sheet/**'); await q.click('.pv-lderr-b').catch(() => {}); await q.waitForFunction(() => YNPractice.current().perf().drawn, null, { timeout: 8000 }).catch(() => {});
  ok(await q.evaluate(() => YNPractice.current().perf().drawn), '누르면 열림');
  ok(!errs.length, '오류 없음', errs.slice(0, 5));
  await br.close();
})();
  console.log('■ 송폼 · 악보 PDF 자동 저장');
  await (async () => {
   Object.assign(S.DB, JSON.parse(ORIG)); const ds = require(ROOT + '/lib/driveStore'); const ups = [], gone = [];
  ds.uploadPrivate = async (k, f) => { ups.push(f); return 'https://drive.google.com/file/d/SAVED' + ups.length + 'xxxxxxxx/view'; }; ds.removeByLink = (l) => gone.push(l);
  const conti = require(ROOT + '/routes/conti'); S.app.set('rtFlush', () => S.rt.flushAll());
  const auto = require(ROOT + '/lib/pkgAutoHub').create({ app: S.app, rt: S.rt, conti, delayMs: 2500 }); S.live.setPdfAuto(auto); start.onAnno = (x) => auto.touchRoom(x.team, x.room);
  const br = await chromium.launch({ args: ['--no-sandbox'] }); const p = await br.newPage({ viewport: { width: 1180, height: 820 } });
  await p.goto(S.base + '/conti/practice?team=Kairos&date=' + S.DATE); await p.waitForFunction(() => window.YNPractice && YNPractice.current() && YNPractice.current().perf().drawn, null, { timeout: 20000 }); await wait(900);
  await p.click('.pv-penbtn'); await p.click('[data-tool="hl"]'); const b = await p.locator('.pv-pagebox').first().boundingBox();
  await p.mouse.move(b.x + 60, b.y + 122); await p.mouse.down(); for (let i = 0; i < 20; i++) await p.mouse.move(b.x + 60 + i * 15, b.y + 122); await p.mouse.up();
  for (let i = 0; i < 40 && !auto.state().length; i++) await wait(250); ok('필기가 저장되면 시계가 걸림', auto.state().length === 1, JSON.stringify(auto.state().map((x) => x.key)));
  ok('기다리는 표시', /Kairos/.test(JSON.stringify(S.DB['설정'] || []))); ok('바로 만들지는 않음', ups.length === 0);
  await p.click('.pv-formbtn'); await p.click('.lp-fb [data-add="KeyUp"]').catch(() => p.click('.lp-fb [data-add="B"]')); await p.click('.lp-ff [data-k="save"]');
  ok('콘티 송폼이 바뀜', await (async () => { await wait(600); return S.DB['찬양콘티'][0]['송폼']; })() !== 'Intro-V1-C-V2-C-B×2-C-Out', S.DB['찬양콘티'][0]['송폼']);
  for (let i = 0; i < 60 && !(S.DB['확정PDF'] || []).length; i++) await wait(500);
  const row = (S.DB['확정PDF'] || [])[0]; ok('마지막 저장 뒤 PDF 가 저장됨', !!row, row && [row['확정자'], row['파일명'], ups[0] && ups[0].buffer.length].join(' · ')); await wait(300);
  ok('기다리는 표시 지움', !/Kairos/.test(JSON.stringify(S.DB['설정'] || [])));
  const r2 = await conti.autoPackage(S.app, 'Kairos', { date: S.DATE, event: '' }); ok('바뀐 것 없으면 다시 안 만듦', r2.saved === false, r2.why);
  S.DB['찬양콘티'][1]['Key'] = 'F'; const r3 = await conti.autoPackage(S.app, 'Kairos', { date: S.DATE, event: '' }); ok('바뀌면 같은 줄을 새것으로 (한 줄만)', r3.saved && S.DB['확정PDF'].length === 1 && gone.length === 1);
  const r4 = await conti.autoPackage(S.app, 'Kairos', { date: '2026-12-06', event: '' }); ok('지난 예배는 안 만듦', !r4.saved, r4.why);
  await br.close();
})();
  console.log(bad ? 'FAIL ' + bad : 'OK'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
