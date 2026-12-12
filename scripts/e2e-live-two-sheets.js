/**
 * 라이브 악보 — 한 곡에 악보 파일이 2개(악보 2장)일 때 둘 다 그 곡의 악보로 이어서 넘어가는지 (브라우저 시험)
 *   예전엔 둘째 파일을 「대체 악보」로 보고 건너뛰거나(이름에 곡 제목이 있을 때), 「콘티 밖」 맨 뒤로 보냈음(이름이 다를 때)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-live-two-sheets.js
 */
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-'.repeat(4);
process.env.NODE_ENV = 'test';
const path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const fails = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; fails.push(m); console.log('  ✗ ' + m + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };

/* ---------- 가짜 구글: 시트(메모리) · 서비스 인증 · 드라이브 내려받기 ---------- */
const TEAM = 'Kairos', DATE = '2026-10-11';
const NAMES = ['Way Maker', 'Holy Forever', 'Amazing Grace'];
const fid = (i) => 'DRIVEFILE' + String(i).padStart(4, '0') + 'xxxxxxxxxx';
const TABS = {
  '찬양콘티': NAMES.map((t, i) => ({ ID: 's' + i, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 구분: '콘티', 순서: String(i + 1), 제목: t, Key: 'G', BPM: '72', 송폼: 'V1-C', 유튜브: i === 0 ? 'https://www.youtube.com/watch?v=abcdefghijk' : '' })),
  '악보저장소': [
    { ID: 'r0', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 's0', 제목: 'Way Maker', 파일링크: 'https://drive.google.com/file/d/' + fid(0) + '/view', 쪽: '', 올린시각: '2026-10-01' },
    { ID: 'r0b', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 's0', 제목: 'scan 2', 파일링크: 'https://drive.google.com/file/d/' + fid(3) + '/view', 쪽: '', 올린시각: '2026-10-01' },
    { ID: 'r1', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 's1', 제목: 'Holy Forever', 파일링크: 'https://drive.google.com/file/d/' + fid(1) + '/view', 쪽: '', 올린시각: '2026-10-02' },
    { ID: 'r1b', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 's1', 제목: 'Holy Forever (2)', 파일링크: 'https://drive.google.com/file/d/' + fid(4) + '/view', 쪽: '', 올린시각: '2026-10-02' },
    { ID: 'r2', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 's2', 제목: 'Amazing Grace', 파일링크: 'https://drive.google.com/file/d/' + fid(2) + '/view', 쪽: '', 올린시각: '2026-10-03' },
  ],
};
const sheetsDbPath = require.resolve(path.join(ROOT, 'lib/sheetsDb'));
require.cache[sheetsDbPath] = { id: sheetsDbPath, filename: sheetsDbPath, loaded: true, exports: new Proxy({
  readAll: async (tab) => (TABS[tab] || []).map((r, i) => Object.assign({ __row: i + 2 }, r)),
  findWhere: async (tab, pred) => (TABS[tab] || []).find(pred) || null,
  findOne: async () => null, appendRow: async () => ({}), updateRow: async () => ({}), deleteRow: async () => ({}), invalidate: () => {},
}, { get: (t, k) => (k in t ? t[k] : async () => null) }) };
const gaPath = require.resolve(path.join(ROOT, 'lib/googleAuth'));
require.cache[gaPath] = { id: gaPath, filename: gaPath, loaded: true, exports: new Proxy({ serviceAuth: () => ({ getAccessToken: async () => ({ token: 'fake' }) }) }, { get: (t, k) => (k in t ? t[k] : () => ({})) }) };
const tcPath = require.resolve(path.join(ROOT, 'lib/teamContext'));
require.cache[tcPath] = { id: tcPath, filename: tcPath, loaded: true, exports: { resolve: async () => ({ current: TEAM, teams: [TEAM], member: { 이름: '김리더', 이메일: 'lead@test' }, isAdmin: false }) } };
const honPath = require.resolve(path.join(ROOT, 'lib/honorific'));
require.cache[honPath] = { id: honPath, filename: honPath, loaded: true, exports: new Proxy({ pastorSet: async () => new Set() }, { get: (t, k) => (k in t ? t[k] : () => '') }) };

let PDFS = {};
const realFetch = global.fetch;
global.fetch = async (url, opt) => {
  const u = String(url);
  const m = /googleapis\.com\/drive\/v3\/files\/([^?]+)\?alt=media/.exec(u);
  if (m) { await sleep(30); const PDF = PDFS[m[1]] || PDFS[fid(0)]; return new Response(PDF, { status: 200, headers: { 'content-type': 'application/pdf', 'content-length': String(PDF.length) } }); }
  return realFetch(url, opt);
};

(async () => {
  const { chromium } = require('playwright');
  const { PDFDocument, rgb } = require('pdf-lib');
  /* 파일 3개: ① 1페이지 (왼쪽 가운데 큰 검은 네모) ② 1페이지 (오른쪽 가운데 큰 검은 네모) ③ 3페이지 */
  const mk = async (n, box) => { const d = await PDFDocument.create(); for (let p = 0; p < n; p++) { const pg = d.addPage([612, 792]); for (let l = 0; l < 5; l++) pg.drawLine({ start: { x: 50, y: 640 - l * 6 }, end: { x: 560, y: 640 - l * 6 }, thickness: 1, color: rgb(0, 0, 0) }); if (box) pg.drawRectangle({ x: box === 'L' ? 60 : 380, y: 300, width: 170, height: 170, color: rgb(0, 0, 0) }); } return Buffer.from(await d.save()); };
  PDFS[fid(0)] = await mk(1, 'L'); PDFS[fid(3)] = await mk(1, 'R'); PDFS[fid(1)] = await mk(1, 'L'); PDFS[fid(4)] = await mk(1, 'R'); PDFS[fid(2)] = await mk(2, null);

  const express = require('express');
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((req, res, next) => { req.session = { uid: 'lead@test' }; next(); });
  app.use(express.static(path.join(ROOT, 'public')));
  const live = require(path.join(ROOT, 'routes/live'));
  app.post('/api/:fn', (req, res, next) => (/^worship(Anno|Cfg|MySheets|SongsOf)/.test(req.params.fn) ? res.json({ ok: true, result: req.params.fn === 'worshipCfgLoad' ? { team: [], mine: [] } : req.params.fn === 'worshipMySheets' ? { sheets: [] } : req.params.fn === 'worshipSongsOf' ? [] : { team: [], mine: [] } }) : next()));
  app.use(live);
  const server = http.createServer(app);
  const realtime = require(path.join(ROOT, 'lib/realtime')), liveAuth = require(path.join(ROOT, 'lib/liveAuth'));
  const rt = realtime.attach(server, { log: () => {}, auth: (t) => liveAuth.verify(t), loadAnno: () => [], saveAnno: () => true });
  live.setRealtime && live.setRealtime(rt);
  await new Promise((r) => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port;


  console.log('■ 두 페이지 보기 — 파일이 여러 개로 나뉘어 있어도 이어서');
  const br = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'ko-KR' });
  await ctx.addInitScript(() => { try { localStorage.setItem('yn.pv.show.form', '0'); localStorage.setItem('yn.pv.show.metro', '0'); localStorage.setItem('yn.pv.side', '0'); localStorage.setItem('yn.pv.spread', '1'); } catch (e) {} });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE + '/conti/practice?team=' + TEAM + '&date=' + DATE);
  ok(await page.waitForFunction(() => window.YNPractice && YNPractice.current() && YNPractice.current().perf().drawn, null, { timeout: 15000 }).then(() => true, () => false), '라이브 악보가 그려짐');
  await page.evaluate(() => YNPractice.current().P.setLayout('tablet')); await sleep(500);
  if (await page.evaluate(() => YNPractice.current().perf().spread)) { await page.evaluate(() => document.querySelector('.pv-spreadbtn') && document.querySelector('.pv-spreadbtn').click()); await sleep(500); }
  const st = () => page.evaluate(() => { const p = YNPractice.current().perf(); return { sheet: p.sheet, page: p.page, song: p.song, pos: (document.querySelector('.ak-pos') || {}).textContent || '' }; });
  const waitS = async (pred, ms) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await st(); if (pred(v)) return v; await sleep(120); } return v; };
  console.log('■ 한 곡에 악보 2개 — 둘 다 그 곡의 악보로 이어서');
  let v = await st();
  ok(v.sheet === 0 && /곡 1\/3 · 악보 1\/2/.test(v.pos), '처음: 1번 곡의 첫 악보 (악보 1/2)', v);
  await page.evaluate(() => YNPractice.current().next()); v = await waitS((x) => x.sheet === 1, 5000);
  ok(v.sheet === 1 && /곡 1\/3 · 악보 2\/2/.test(v.pos), '다음 → 같은 곡의 둘째 악보 (이름이 곡 제목과 달라도 · 악보 2/2)', v);
  await page.evaluate(() => YNPractice.current().next()); v = await waitS((x) => x.sheet === 2, 5000);
  ok(v.sheet === 2 && /곡 2\/3 · 악보 1\/2/.test(v.pos), '다음 → 2번 곡 첫 악보', v);
  await page.evaluate(() => YNPractice.current().next()); v = await waitS((x) => x.sheet === 3, 5000);
  ok(v.sheet === 3 && /곡 2\/3 · 악보 2\/2/.test(v.pos), '다음 → 2번 곡 둘째 악보 (제목이 같아도 대체 악보로 건너뛰지 않음)', v);
  await page.evaluate(() => YNPractice.current().next()); v = await waitS((x) => x.sheet === 4, 5000);
  ok(v.sheet === 4 && /곡 3\/3/.test(v.pos), '다음 → 3번 곡', v);
  await page.evaluate(() => YNPractice.current().prev()); await sleep(300); await page.evaluate(() => YNPractice.current().prev()); v = await waitS((x) => x.sheet === 2, 5000);
  ok(v.sheet === 2, '이전 두 번 → 2번 곡 첫 악보로 돌아옴', v);
  ok(errs.length === 0, '화면 오류 없음', errs);
  await br.close(); await rt.close(); server.close();
  console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
