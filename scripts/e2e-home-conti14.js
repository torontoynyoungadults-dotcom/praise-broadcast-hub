/**
 * 홈 · 콘티 (2026-12) — 주일 외 예배도 내 차례에 · 홈 공지사항 · 유튜브 바로 열기 · 레코딩 추가하기 · PDF = 표지 + 라이브 악보 · 화면 너비 (서버 + 브라우저 시험)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-home-conti14.js [화면 저장 폴더]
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
    song({ ID: 'A', 순서: 1, 제목: 'Way Maker', 팀: 'Sinach' }), song({ ID: 'B', 순서: 2, 제목: 'Holy Forever', 팀: 'Bethel' }), song({ ID: 'C', 순서: 3, 제목: 'Amazing Grace' }), song({ ID: 'D', 순서: 4, 제목: 'Goodness of God' }),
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
  const BASE = 'http://127.0.0.1:' + PORT, get = async (u) => { const r = await fetch(BASE + u, { redirect: 'manual' }); return { s: r.status, t: await r.text() }; };
  const post = (u, b) => fetch(BASE + u, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(b) });

  console.log('■ 홈 — 주일 외 예배도 내 차례');
  let h = (await get('/')).t; ok(h.includes(dh.ko(DATE) + ' 주일'), '다음 차례 = 주일');
  const EVD = plus(DATE, -1) > iso(new Date()) ? plus(DATE, -1) : iso(new Date());
  rowsOf('특별예배').push({ ID: 'EV', 팀ID: TEAM, 날짜: EVD, 이름: '송구영신 예배', 예배시간: '23:00', 리허설시간: '21:30' });
  rowsOf('찬양편성').push({ ID: 'eva', 팀ID: TEAM, 날짜: EVD, 행사ID: 'EV', 포지션: '피아노', 이름: '김리더' }); rowsOf('찬양콘티').push(song({ ID: 'EVS', 날짜: EVD, 행사ID: 'EV', 순서: 1, 제목: 'Midnight Song', 유튜브: 'https://youtu.be/dQw4w9WgXcQ' }));
  h = (await get('/')).t; const card = h.slice(h.indexOf('class="h14-card"'), h.indexOf('id="notice"'));
  ok(card.includes(dh.ko(EVD) + ' 송구영신 예배') && /피아노/.test(card) && /Midnight Song/.test(card) && /23:00/.test(card) && /event=EV/.test(card), '먼저 오는 송구영신 예배가 카드에 (곡 · 시간 · 링크)', card.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 200));
  ok(new RegExp('h14-row[^>]*date=' + DATE).test(h), '주일은 「그다음 내 차례」 로');

  console.log('■ 공지사항'); ADMIN = false;
  await post('/notices', { team: TEAM, back: 'home', 구분: '공지', 제목: '주차 안내', 내용: '1층에 주차해 주세요 <b>' }); h = (await get('/')).t;
  ok(/주차 안내/.test(h) && /1층에 주차해 주세요 &lt;b&gt;/.test(h), '관리자가 아니어도 올리고 홈에 보임');
  rowsOf('공지및모임').push({ ID: 'N2', 팀ID: TEAM, 구분: '공지', 제목: '남의 글', 내용: 'x', 올린사람: '박다른', 올린시각: new Date().toISOString() });
  const mineId = rowsOf('공지및모임')[0]['ID']; await post('/notices/delete', { team: TEAM, id: 'N2', back: 'home' }); ok(rowsOf('공지및모임').length === 2, '남의 글은 못 지움');
  await post('/notices/delete', { team: TEAM, id: mineId, back: 'home' }); ok(rowsOf('공지및모임').length === 1 && rowsOf('공지및모임')[0]['ID'] === 'N2', '내 글은 지움'); ADMIN = true;

  console.log('■ 콘티 — 유튜브 · 나눔 · 레코딩');
  const c = (await get('/conti?team=' + TEAM + '&event=EV')).t; ok(/class="c2-q" href="https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ" target="_blank"/.test(c), '유튜브 단추 → 유튜브로 바로');
  ok(!/v13-share|팀에게 남길 말/.test(c), '나눔 없음');
  rowsOf('녹음').push({ ID: 'R1', 팀ID: TEAM, 날짜: plus(DATE, -7), 행사ID: '', 구분: '연습', 제목: '지난 연습', 링크: 'https://example.com/a.mp3', 올린사람: 'x', 올린시각: '1' });
  let l = await get('/conti/listen?team=' + TEAM + '&date=' + DATE); ok(l.s === 200 && /레코딩 추가하기/.test(l.t) && !/지난 연습/.test(l.t) && !/ls13-tabs/.test(l.t), '이번 주 레코딩이 없으면 추가하기만', l.s);
  l = await get('/conti/listen?team=' + TEAM + '&date=' + plus(DATE, -7)); ok(/지난 연습/.test(l.t), '레코딩이 있는 주는 그대로 들림');

  console.log('■ PDF 악보 = 표지 + 라이브 악보');
  const { degrees } = require('pdf-lib'); const rot = await PDFDocument.create(); const rp = rot.addPage([792, 612]); rp.drawText('ROTATED', { x: 60, y: 300, size: 40 }); rp.setRotation(degrees(90)); const ROT = Buffer.from(await rot.save());
  FILES['/sheet/AAAAAAAAAAAA'] = PACK; FILES['/sheet/OWNOWNOWNOWN'] = ROT; rowsOf('악보저장소').unshift({ ID: 'SA', 팀ID: TEAM, 날짜: DATE, 행사ID: '', 곡ID: 'B', 제목: 'hf', 파일링크: '/sheet/AAAAAAAAAAAA', 쪽: '' });
  const pr = await fetch(BASE + '/conti/package.pdf?team=' + TEAM + '&date=' + DATE), buf = Buffer.from(await pr.arrayBuffer()), pdf = await PDFDocument.load(buf);
  ok(pr.status === 200 && pdf.getPageCount() === 1 + 6 + 1, '표지 1 + 악보 7쪽 (자르기 · 머리말 추가 없음)', pdf.getPageCount());
  ok(pdf.getPages().every((p) => p.getWidth() === 612 && p.getHeight() === 792), '모두 레터 세로'); if (SHOT) require('fs').writeFileSync(path.join(SHOT, 'pkg.pdf'), buf);

  console.log('■ 너비'); const br = await chromium.launch({ args: ['--no-sandbox'] });
  for (const [W, H] of [[1440, 900], [1180, 820], [820, 1180], [390, 844]]) {
    const ctx = await br.newContext({ viewport: { width: W, height: H }, serviceWorkers: 'block' }), p = await ctx.newPage(), rs = [];
    for (const u of ['/', '/conti?team=' + TEAM + '&date=' + DATE]) { await p.goto(BASE + u); rs.push(await p.evaluate(() => { const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; }; return { nav: r('.ph-hubnav-in'), top: r('.h14-card, .c2-top'), band: r('.h14-hi, .v13-bigdate'), over: document.documentElement.scrollWidth - innerWidth }; })); if (SHOT) await p.screenshot({ path: path.join(SHOT, 'w' + W + (u === '/' ? 'h' : 'c') + '.png'), fullPage: true }); }
    ok(rs.every((x) => x.band[0] <= 0 && x.band[1] >= W && x.over <= 0) && rs[1].nav[0] === rs[1].top[0] && rs[1].nav[1] === rs[1].top[1] && rs[0].nav[0] === rs[0].top[0], W + 'px — 짙은 띠는 꽉 차고 메뉴와 본문 끝이 같음', rs); await ctx.close();
  }
  await br.close(); console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
