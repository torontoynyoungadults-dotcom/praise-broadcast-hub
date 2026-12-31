/**
 * 주일 외 예배 — 콘티가 다 올라오면 미디어팀 · 서는 사람에게 자동 메일 (실제로 안 나감)
 *   NODE_PATH=$(npm root -g) node scripts/e2e-event-mail.js [스크린샷 폴더]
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
const TABS = { '회원': [{ ID: 'm1', 이메일: 'lead@test', 이름: '김리더', 소속팀: TEAM, 역할: '팀원', 관리자여부: 'TRUE' }, ...['조혜성', '이베이스', '정불참'].map((이름, i) => ({ ID: 'x' + i, 이메일: 'x' + i + '@test', 이름, 소속팀: TEAM, 역할: '팀원' }))], '찬양팀': [{ 팀명: TEAM, 활성여부: 'TRUE' }], '녹음': [], '특별예배': [], '설정': [],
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

const MAILS = []; let MAIL_FAIL = false; { const p = require.resolve(path.join(ROOT, 'lib/mailer')); require.cache[p] = { id: p, filename: p, loaded: true, exports: { configured: () => true, send: async (m) => { if (MAIL_FAIL === true || MAIL_FAIL === m.to) throw new Error('x'); MAILS.push(m); } } }; }
(async () => {
  const { PDFDocument } = require('pdf-lib'), express = require('express');
  const d0 = await PDFDocument.create(); d0.addPage([612, 792]).drawText('sheet', { x: 60, y: 700 }); FILES['/sheet/EVSHEETAAAAA'] = FILES['/sheet/EVSHEETBBBBB'] = Buffer.from(await d0.save());
  const EV = 'evtest00001', D = '2030-01-08', T0 = Date.parse('2030-01-04T15:00:00Z'), iso0 = (h) => new Date(T0 + h * 36e5).toISOString();
  TABS['특별예배'] = [{ ID: EV, 팀ID: TEAM, 날짜: D, 이름: '신년 특별새벽기도회', 예배시간: '05:30' }];
  TABS['찬양콘티'] = [song({ ID: 'E1', 날짜: D, 행사ID: EV, 순서: 1, 제목: '은혜 아니면', 만든시각: iso0(-5) }), song({ ID: 'E2', 날짜: D, 행사ID: EV, 순서: 2, 제목: '주님의 사랑', 만든시각: iso0(-5) }), song({ ID: 'S1', 날짜: D, 순서: 1, 제목: '딴 예배 곡' })];
  TABS['악보저장소'] = [{ ID: 'F1', 팀ID: TEAM, 날짜: D, 행사ID: EV, 곡ID: 'E1', 제목: 'a', 파일링크: '/sheet/EVSHEETAAAAA', 올린시각: iso0(-3) }];
  TABS['찬양편성'] = [['인도자', '김리더'], ['드럼', '조혜성'], ['베이스', '정불참']].map(([포지션, 이름]) => ({ 팀ID: TEAM, 날짜: D, 행사ID: EV, 포지션, 이름 }));
  TABS['불가일정'] = [{ 팀ID: TEAM, 날짜: 'ev-' + EV, 이름: '정불참', 구분: '' }];
  const app = express(); app.use(express.urlencoded({ extended: true })); app.use((req, res, next) => { req.session = { uid: 'lead@test', email: 'lead@test' }; next(); }); app.use(express.static(path.join(ROOT, 'public')));
  app.use(require(path.join(ROOT, 'routes/conti'))); app.use(require(path.join(ROOT, 'routes/live'))); app.use(require(path.join(ROOT, 'routes/admin')));
  const server = http.createServer(app); await new Promise((r) => server.listen(0, r)); const BASE = 'http://127.0.0.1:' + server.address().port;
  const em = require(path.join(ROOT, 'lib/eventMail')), mm = require(path.join(ROOT, 'lib/mediaMail'));
  const at = async (today, hour, h) => { MAILS.length = 0; const r = await em.run({ today, hour, minute: 0, nowMs: T0 + h * 36e5 }); return Object.assign(r, { to: MAILS.map((m) => m.to).sort().join() }); };
  console.log('■ 콘티 · 악보가 다 올라올 때까지');
  let r = await at('2030-01-04', 10, 0); ok(!r.to && /악보 없음: 주님의 사랑/.test(JSON.stringify(r)), '악보가 하나라도 없으면 기다림', r);
  rowsOf('악보저장소').push({ ID: 'F2', 팀ID: TEAM, 날짜: D, 행사ID: EV, 곡ID: 'E2', 제목: 'b', 파일링크: '/sheet/EVSHEETBBBBB', 올린시각: iso0(0) });
  r = await at('2030-01-04', 10, 0.5); ok(!r.to, '마지막으로 올리고 1시간은 기다림', r); r = await at('2030-01-04', 23, 13); ok(!r.to, '한밤에는 안 보냄');
  MAIL_FAIL = 'x0@test'; r = await at('2030-01-04', 11, 1.5); MAIL_FAIL = false;
  ok(r.to === 'lead@test,media@ynchurch.com', '미디어팀 + 서는 사람 (불참 제외 · 한 명은 실패시켜 봄)', r); r = await at('2030-01-04', 11, 1.7); ok(r.to === 'x0@test', '실패한 사람에게만 다시', r); const m = MAILS[0];
  ok(/신년 특별새벽기도회/.test(m.subject) && /드럼으로 섬겨요/.test(m.html) && /은혜 아니면/.test(m.html) && !/딴 예배/.test(m.html) && /오전 5시 30분/.test(m.html) && m.attachments[0].content.length > 800, '그 예배 곡 · 내 자리 · 시간 · PDF 첨부', m.text);
  if (SHOT) require('fs').writeFileSync(path.join(SHOT, 'ev-person.html'), m.html);
  r = await at('2030-01-04', 14, 4); ok(!r.to, '두 번 안 감', r);
  rowsOf('찬양편성').push({ 팀ID: TEAM, 날짜: D, 행사ID: EV, 포지션: '베이스', 이름: '이베이스' }); r = await at('2030-01-05', 10, 24); ok(r.to === 'x1@test', '나중에 편성된 사람에게만 한 번', r);
  console.log('■ 바뀐 곳 — 전날 오후 6시');
  rowsOf('찬양콘티')[0]['Key'] = 'A'; r = await at('2030-01-07', 17, 79); ok(!r.to, '6시 전에는 기다림', r);
  r = await at('2030-01-07', 18, 80); ok(r.to === 'lead@test,media@ynchurch.com,x0@test,x1@test' && MAILS.every((x) => /^\[변경\]/.test(x.subject) && /Key/.test(x.html)), '모두에게 [변경] 메일', MAILS.map((x) => [x.to, x.subject])); r = await at('2030-01-07', 19, 81); ok(!r.to, '한 번만', r);
  r = await at('2030-01-08', 8, 94); ok(!r.length, '예배가 시작했으면 끝');
  console.log('■ 버튼으로 먼저 보낸 예배 · 끄기');
  const add = (id, day) => { rowsOf('특별예배').push({ ID: id, 팀ID: TEAM, 날짜: day, 이름: '부흥회' }); rowsOf('찬양콘티').push(song({ ID: id + 's', 날짜: day, 행사ID: id, 순서: 1, 제목: '새 노래', 만든시각: iso0(-9) })); rowsOf('악보저장소').push({ ID: id + 'f', 팀ID: TEAM, 날짜: day, 행사ID: id, 곡ID: id + 's', 제목: 'c', 파일링크: '/sheet/EVSHEETAAAAA', 올린시각: iso0(-9) }); rowsOf('찬양편성').push({ 팀ID: TEAM, 날짜: day, 행사ID: id, 포지션: '드럼', 이름: '조혜성' }); return rowsOf('특별예배')[rowsOf('특별예배').length - 1]; };
  const e2 = add('evtest00002', '2030-02-01'); await mm.sendNow(TEAM, '2030-02-01', '김리더', e2); r = await at('2030-01-20', 10, 400); ok(r.to === 'x0@test', '미디어팀에 이미 보냈으면 서는 사람에게만', r);
  r = await at('2030-01-31', 18, 664); ok(!r.to, '안 바뀌었으면 전날에도 안 감', r);
  add('evtest00003', '2030-03-01'); await em.setEnabled(false); r = await at('2030-02-20', 10, 1100); ok(!r.to, '끄면 안 감');
  console.log('■ 관리 화면');
  const br = await require('playwright').chromium.launch({ args: ['--no-sandbox'] }), page = await br.newPage({ viewport: { width: 390, height: 900 } }), errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const open = async () => { await page.goto(BASE + '/admin?r=' + Math.random()); await page.evaluate(() => { for (let e = document.querySelector('#event-mail'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; }); };
  await open(); ok(/꺼짐/.test(await page.textContent('#event-mail')), '꺼짐 표시'); await page.click('#event-mail form button'); await page.waitForFunction(() => /켜짐/.test((document.querySelector('#event-mail') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {}); ok(await em.enabled(), '켜기'); await open();
  ok(/신년 특별새벽기도회/.test(await page.textContent('#event-mail')) && /\[변경\] 메일을 보냈어요/.test(await page.textContent('#event-mail')) && /곧 보내요/.test(await page.textContent('#event-mail')), '예배마다 보낸 상태', await page.textContent('#event-mail'));
  if (SHOT) await page.locator('#event-mail').screenshot({ path: path.join(SHOT, 'ev-admin.png') });
  await page.evaluate(() => { for (let e = document.querySelector('form[action="/admin/times"]'); e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true; });
  const tf = page.locator('form[action="/admin/times"]').first(); ok(await tf.locator('[name="worship_h"]').inputValue() === '11' && await tf.locator('[name="worship_m"]').inputValue() === '15', '관리 기본 시간도 목록으로');
  if (SHOT) await tf.screenshot({ path: path.join(SHOT, 'times.png') });
  await tf.locator('[name="practice_h"]').selectOption('19'); await tf.locator('[name="practice_m"]').selectOption('00'); await tf.locator('button').click(); await sleep(900); { const t = await require(path.join(ROOT, 'lib/timeSettings')).get(TEAM); ok(t.practice === '19:00' && t.worship === '11:15' && t.rehearsal === '10:35', '관리에서 저장', t); }
  const pv = await (await fetch(BASE + '/admin/event-mail/preview?team=' + TEAM + '&id=evtest00003')).text(); ok(/메일 미리보기/.test(pv) && /미디어팀, 조혜성/.test(pv), '미리보기'); ok(!errs.length, '화면 오류 없음', errs);
  if (SHOT) { await page.setViewportSize({ width: 640, height: 900 }); await page.goto('file://' + path.join(SHOT, 'ev-person.html')); await page.screenshot({ path: path.join(SHOT, 'ev-person.png'), fullPage: true }); }
  await br.close(); console.log(`통과 ${pass} · 실패 ${fail}`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
