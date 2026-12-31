/**
 * 2026-12-31 — ① 두 페이지 보기: 크기가 다른 악보(PDF · 큰 사진 · 작은 사진)도 양쪽 모두 자기 칸에 맞음
 *              ② 나만 보는 악보: 고르자마자 열림(올리기는 뒤에서) · 다시 열면 처음부터 목록에 있음
 *   node scripts/e2e-live-mine-fast.js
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
  '악보저장소': NAMES.map((t, i) => ({ ID: 'r' + i, 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 's' + i, 제목: t, 파일링크: 'https://drive.google.com/file/d/' + fid(i) + '/view', 쪽: '', 올린시각: '2026-10-0' + (i + 1) })),
};
const sheetsDbPath = require.resolve(path.join(ROOT, 'lib/sheetsDb'));
require.cache[sheetsDbPath] = { id: sheetsDbPath, filename: sheetsDbPath, loaded: true, exports: new Proxy({
  appendRow: async (tab, r) => { (TABS[tab] = TABS[tab] || []).push(Object.assign({}, r)); },
  deleteRow: async (tab, n) => { TABS[tab].splice(n - 2, 1); },
  readAll: async (tab) => (TABS[tab] || []).map((r, i) => Object.assign({ __row: i + 2 }, r)),
  findWhere: async (tab, pred) => (TABS[tab] || []).find(pred) || null,
  findOne: async () => null, updateRow: async () => ({}), invalidate: () => {},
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
  if (m) { await sleep(30); const PDF = PDFS[m[1]] || PDFS[fid(0)]; return new Response(PDF, { status: 200, headers: { 'content-type': PDF[0] === 0x25 ? 'application/pdf' : 'image/jpeg', 'content-length': String(PDF.length) } }); }
  return realFetch(url, opt);
};

(async () => {
  const { chromium } = require('playwright');
  const { PDFDocument, rgb } = require('pdf-lib');
  const br = await chromium.launch({ args: ['--no-sandbox'] });
  const pdf = async (n) => { const d = await PDFDocument.create(); for (let p = 0; p < n; p++) d.addPage([612, 792]).drawRectangle({ x: 60, y: 60, width: 490, height: 670, color: rgb(0.8, 0.85, 0.9) }); return Buffer.from(await d.save()); };
  const maker = await br.newPage();
  const photo = async (w, h) => Buffer.from(await maker.evaluate(([W, H]) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#9bb'; g.fillRect(W * 0.1, H * 0.1, W * 0.8, H * 0.8); return c.toDataURL('image/jpeg', 0.8).split(',')[1]; }, [w, h]), 'base64');
  PDFS[fid(0)] = await pdf(1); PDFS[fid(1)] = await photo(2480, 3508); PDFS[fid(2)] = await pdf(2);
  let nUp = 0; const driveStore = require(path.join(ROOT, 'lib/driveStore'));
  driveStore.uploadPrivate = async (sub, f) => { const id = 'MINEFILE' + String(++nUp).padStart(4, '0') + 'xxxxxxxxxx'; PDFS[id] = f.buffer; return 'https://drive.google.com/uc?export=download&id=' + id; };
  driveStore.removeByLink = async () => {};

  const express = require('express');
  const app = express();
  app.use(express.json({ limit: '30mb' }));
  app.use((req, res, next) => { req.session = { uid: 'lead@test' }; next(); });
  app.use(express.static(path.join(ROOT, 'public')));
  const live = require(path.join(ROOT, 'routes/live'));
  const CFG = [], NOTES = [];
  app.post('/api/:fn', (req, res, next) => {                                   // 필기 · 설정은 메모리로, 나만 보는 악보는 진짜 서버 코드로
    const fn = req.params.fn, a = (req.body && req.body.args) || [];
    if (fn === 'worshipCfgSave') CFG.push(a); if (fn === 'worshipAnnoSaveMine') NOTES.push(a);
    if (/^worship(Anno|Cfg|SongsOf)/.test(fn)) return res.json({ ok: true, result: fn === 'worshipCfgLoad' ? { team: [], mine: [] } : fn === 'worshipAnnoLoad' ? { team: [], mine: [], me: 'lead', canEdit: true } : { ok: true } });
    next();
  });
  app.use(live);
  const server = http.createServer(app);
  const realtime = require(path.join(ROOT, 'lib/realtime')), liveAuth = require(path.join(ROOT, 'lib/liveAuth'));
  const rt = realtime.attach(server, { log: () => {}, auth: (t) => liveAuth.verify(t), loadAnno: () => [], saveAnno: () => true });
  live.setRealtime && live.setRealtime(rt);
  await new Promise((r) => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port;


  const ctx = await br.newContext({ viewport: { width: 1400, height: 900 }, locale: 'ko-KR' });
  await ctx.addInitScript(() => { try { ['form', 'metro'].forEach((k) => localStorage.setItem('yn.pv.show.' + k, '0')); localStorage.setItem('yn.pv.side', '0'); } catch (e) {} });
  const page = await ctx.newPage(); const errs = [], served = [], asks = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (x) => { asks.push(x.message()); x.dismiss(); });
  page.on('request', (r) => { const m = /\/sheet\/(.+)$/.exec(r.url()); if (m) served.push(decodeURIComponent(m[1])); });
  await page.route('**/api/worshipMySheetAdd', async (r) => { await sleep(5000); return r.continue(); });
  const wait = (fn, a, ms) => page.waitForFunction(fn, a, { timeout: ms || 8000 }).then(() => true, () => false);
  const open = async () => { await page.goto(BASE + '/conti/practice?team=' + TEAM + '&date=' + DATE); return wait(() => window.YNPractice && YNPractice.current() && YNPractice.current().perf().drawn, null, 15000); };
  ok(await open(), '라이브 악보가 그려짐');

  console.log('■ 두 페이지 보기 — 크기가 다른 악보');
  await page.evaluate(() => YNPractice.current().P.setLayout('computer')); await sleep(400);
  if (!(await page.evaluate(() => YNPractice.current().perf().spread))) { await page.evaluate(() => document.querySelector('.pv-spreadbtn').click()); await sleep(500); }
  for (const nm of ['PDF | 큰 사진', '큰 사진 | PDF']) {
    await wait(() => document.querySelector('.pv-pagebox2').style.display !== 'none' && document.querySelector('.pv-loading').style.display === 'none'); await sleep(400);
    const v = await page.evaluate(() => { const q = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.right, r.width, r.height]; }; return { st: q('.pv-stage'), a: q('.pv-pagebox'), b: q('.pv-pagebox2') }; });
    ok(v.a[0] >= v.st[0] - 1 && v.b[1] <= v.st[1] + 1 && v.b[2] > 100 && Math.abs(v.a[2] - v.b[2]) < 60, nm + ' — 양쪽 모두 화면 안 · 비슷한 크기', v);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '/hub-spread-' + nm.length + nm[0] + '.png' });
    await page.evaluate(() => YNPractice.current().next()); await sleep(700);
  }
  await page.evaluate(() => document.querySelector('.pv-spreadbtn').click()); await sleep(400);

  console.log('■ 나만 보는 악보 — 고르자마자');
  await page.evaluate(() => { const s = document.querySelector('.pv-sheetsel'); s.value = '__mineadd'; s.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('.pv-mp-songsel').value = '1'; });
  const t0 = Date.now(); await page.setInputFiles('.pv-mineinput', { name: '내 파트.pdf', mimeType: 'application/pdf', buffer: await pdf(3) });
  const drew = await wait(() => { const c = YNPractice.current(), f = c.P.file(); return f.name === '내 파트' && c.perf().drawn && document.querySelector('.pv-loading').style.display === 'none'; });
  ok(drew && Date.now() - t0 < 2500 && !(TABS['개인악보'] || []).length, '올리기가 끝나기 전에 바로 열림 (' + (Date.now() - t0) + 'ms)');
  await page.evaluate(() => YNPractice.close()); await sleep(200);
  ok(asks.some((x) => /아직 저장하는 중/.test(x)) && await page.evaluate(() => !!YNPractice.current()), '저장 중에 닫으려 하면 한 번 물어봄 (취소하면 그대로)', asks);
  ok(await wait(() => { const f = YNPractice.current().P.file(); return f.name === '내 파트' && !f.up && f.id[0] !== '~'; }, null, 12000), '뒤에서 저장되면 진짜 번호로 · 보던 화면 그대로');
  const id = await page.evaluate(() => YNPractice.current().P.file().id); await sleep(1500);
  ok((TABS['개인악보'] || []).length === 1 && !served.includes(id) && !served.some((x) => x[0] === '~'), '저장 1개 · 다시 내려받지 않음', served);
  ok(CFG.some((a) => a.includes('sheetsong') && a.includes(id)) && !JSON.stringify(CFG).includes('~local') && !JSON.stringify(NOTES).includes('~local'), '붙인 곡도 저장 · 임시 번호는 서버로 안 감');

  console.log('■ 다시 열 때');
  await page.goto(BASE + '/conti/practice?team=' + TEAM + '&date=' + DATE, { waitUntil: 'commit' });
  ok(await wait(() => window.YNPractice && YNPractice.current(), null, 15000) && await page.evaluate(() => YNPractice.current().P.sheets.filter((x) => x.mine).length) === 1, '라이브 악보를 열자마자 내 악보가 목록에');
  ok(await page.evaluate(() => (window.__LIVE__.mySheets || []).length) === 1, '화면과 함께 목록이 옴');
  await wait(() => YNPractice.current().perf().drawn); ok(await page.evaluate(() => !YNPractice.current().P.file().mine), '처음 열리는 악보는 그대로 팀 악보');
  ok(errs.length === 0, '화면 오류 없음', errs);
  await br.close(); await rt.close(); server.close();
  console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
