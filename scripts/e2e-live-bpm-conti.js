/**
 * 라이브 악보 「이 곡 BPM으로 저장」 → 물어보고 콘티 BPM 까지
 *   NODE_PATH=$(npm root -g) node scripts/e2e-live-bpm-conti.js [/tmp/그림]
 */
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-'.repeat(4);
process.env.NODE_ENV = 'test';
const path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const fails = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; fails.push(m); console.log('  ✗ ' + m + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };

/* ---------- 가짜 구글: 시트(메모리) · 서비스 인증 · 드라이브 내려받기 ---------- */
const TEAM = 'Kairos', DATE = '2030-01-06';
const NAMES = ['Way Maker', 'Holy Forever', 'Amazing Grace'];
const fid = (i) => 'DRIVEFILE' + String(i).padStart(4, '0') + 'xxxxxxxxxx';
const TABS = {
  '찬양콘티': NAMES.map((t, i) => ({ ID: 's' + i, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 구분: '콘티', 순서: String(i + 1), 제목: t, Key: 'G', BPM: '72', 송폼: 'V1-C', 유튜브: i === 0 ? 'https://www.youtube.com/watch?v=abcdefghijk' : '' })),
  '악보저장소': NAMES.map((t, i) => ({ ID: 'r' + i, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 's' + i, 제목: t, 파일링크: 'https://drive.google.com/file/d/' + fid(i) + '/view', 쪽: '', 올린시각: '2026-10-0' + (i + 1) })),
};
const sheetsDbPath = require.resolve(path.join(ROOT, 'lib/sheetsDb'));
require.cache[sheetsDbPath] = { id: sheetsDbPath, filename: sheetsDbPath, loaded: true, exports: new Proxy({
  readAll: async (tab) => (TABS[tab] || []).map((r, i) => Object.assign({ __row: i + 2 }, r)),
  findWhere: async (tab, pred) => (TABS[tab] || []).find(pred) || null,
  findOne: async () => null, appendRow: async () => ({}), updateRow: async (t, row, o) => { TABS[t][row - 2] = Object.assign({}, o); return {}; }, updateCells: async (t, cs) => { cs.forEach((c) => { if (TABS[t] && TABS[t][c.row - 2]) TABS[t][c.row - 2][c.header] = c.value; }); return {}; }, deleteRow: async () => ({}), invalidate: () => {},
}, { get: (t, k) => (k in t ? t[k] : async () => null) }) };
const gaPath = require.resolve(path.join(ROOT, 'lib/googleAuth'));
require.cache[gaPath] = { id: gaPath, filename: gaPath, loaded: true, exports: new Proxy({ serviceAuth: () => ({ getAccessToken: async () => ({ token: 'fake' }) }) }, { get: (t, k) => (k in t ? t[k] : () => ({})) }) };
const tcPath = require.resolve(path.join(ROOT, 'lib/teamContext'));
require.cache[tcPath] = { id: tcPath, filename: tcPath, loaded: true, exports: { resolve: async () => ({ current: TEAM, teams: [TEAM], member: { 이름: '김리더', 이메일: 'lead@test' }, isAdmin: false }) } };
const honPath = require.resolve(path.join(ROOT, 'lib/honorific'));
require.cache[honPath] = { id: honPath, filename: honPath, loaded: true, exports: new Proxy({ pastorSet: async () => new Set() }, { get: (t, k) => (k in t ? t[k] : () => '') }) };

let PDF = null;
const realFetch = global.fetch;
global.fetch = async (url, opt) => {
  const u = String(url);
  if (/googleapis\.com\/drive\/v3\/files\/[^?]+\?alt=media/.test(u)) { await sleep(30); return new Response(PDF, { status: 200, headers: { 'content-type': 'application/pdf', 'content-length': String(PDF.length) } }); }
  return realFetch(url, opt);
};

(async () => {
  const { chromium } = require('playwright');
  const { PDFDocument, rgb } = require('pdf-lib');
  const d = await PDFDocument.create();
  for (let p = 0; p < 3; p++) { const pg = d.addPage([612, 792]); for (let l = 0; l < 5; l++) pg.drawLine({ start: { x: 50, y: 640 - l * 6 }, end: { x: 560, y: 640 - l * 6 }, thickness: 1, color: rgb(0, 0, 0) }); }
  PDF = Buffer.from(await d.save());

  const express = require('express');
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => { req.session = { uid: 'lead@test' }; next(); });
  app.use(express.static(path.join(ROOT, 'public')));
  const live = require(path.join(ROOT, 'routes/live'));
  app.use(live);
  const server = http.createServer(app);
  const realtime = require(path.join(ROOT, 'lib/realtime')), liveAuth = require(path.join(ROOT, 'lib/liveAuth'));
  const rt = realtime.attach(server, { log: () => {}, auth: (t) => liveAuth.verify(t), loadAnno: () => [], saveAnno: () => true });
  live.setRealtime && live.setRealtime(rt);
  await new Promise((r) => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port;

  const br = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] }), errs = [], conti = (i) => TABS['찬양콘티'][i]['BPM'];
  const open = async (vp) => { const c = await br.newContext({ viewport: vp, locale: 'ko-KR' }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto(BASE + '/conti/practice?team=' + TEAM + '&date=' + DATE); await p.waitForFunction(() => window.YNPractice && YNPractice.current() && YNPractice.current().perf().drawn, null, { timeout: 15000 }); await sleep(600); return p; };
  const save = (p, bpm) => p.evaluate((b) => { const P = YNPractice.current().P; P.ensureTab('metro'); P.metroKey('bpm', b - P.curBpm()); return P.saveBpm(); }, bpm);
  const asked = (p) => p.evaluate(() => { const e = document.querySelector('.ak-bpmask'); return e ? e.textContent : ''; });
  const page = await open({ width: 1180, height: 820 }), other = await open({ width: 820, height: 1180 });
  console.log('■ 콘티와 다르면 물어봄');
  await save(page, 68); await sleep(300); let t = await asked(page); ok(/콘티 BPM도 바꿀까요/.test(t) && /72→68/.test(t) && /Way Maker/.test(t), '「72 → 68」 물어봄', t); ok(conti(0) === '72', '묻는 동안 콘티는 그대로');
  if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '-pad.png' });
  await page.click('.ak-bpmask [data-k="no"]'); await sleep(300); ok(conti(0) === '72' && !(await asked(page)), '「클릭만 저장」 → 콘티 그대로');
  await save(page, 68); await page.click('.ak-bpmask [data-k="yes"]'); await sleep(1200); ok(conti(0) === '68' && conti(1) === '72', '「콘티도 바꾸기」 → 그 곡의 콘티 BPM 만 68', TABS['찬양콘티'].map((x) => x['BPM'])); ok(!(await asked(page)), '창이 닫힘');
  ok(await other.evaluate(() => String(YNPractice.current().P.songs[0].bpm)) === '68', '다른 사람 화면에도 바로');
  await save(page, 68); await sleep(200); ok(!(await asked(page)), '콘티와 같으면 안 물어봄');
  console.log('■ 나만 보기 · 폰 · 실패');
  await page.evaluate(() => YNPractice.current().P.setLayer('mine')); await save(page, 90); await sleep(300); ok(!(await asked(page)) && conti(0) === '68', '「나만 보기」면 안 물어보고 콘티 그대로');
  const ph = await open({ width: 390, height: 844 }); await save(ph, 75); await sleep(300); if (process.argv[2]) await ph.screenshot({ path: process.argv[2] + '-phone.png' });
  ok(await ph.evaluate(() => [...document.querySelectorAll('.ak-bpmask button')].every((b) => { const r = b.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.height >= 44 && r.left >= 0 && r.right <= innerWidth && b.contains(e); })), '폰에서 두 단추 모두 누를 수 있음');
  await ph.route('**/api/worshipSongPatch', (r) => r.abort()); await ph.click('.ak-bpmask [data-k="yes"]'); await sleep(600); ok(/다시 하기/.test(await asked(ph)) && conti(0) === '68', '저장 실패 → 창이 남아 다시 할 수 있음', await asked(ph));
  await ph.unroute('**/api/worshipSongPatch'); await ph.click('.ak-bpmask [data-k="yes"]'); await sleep(1000); ok(conti(0) === '75', '다시 눌러 저장'); ok(!errs.length, '화면 오류 없음', errs);
  await br.close(); await rt.close(); server.close(); console.log('통과 ' + pass + ' · 실패 ' + fail); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
