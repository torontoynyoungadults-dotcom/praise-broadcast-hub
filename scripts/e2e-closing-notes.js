/**
 * 폐회송 — 관리에서 저장한 송폼이 앞으로의 콘티 · 악보 머리말까지 · 지난 예배 필기가 다음 예배로 이어짐
 *   NODE_PATH=$(npm root -g) node scripts/e2e-closing-notes.js
 */
process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret-'.repeat(4);
process.env.NODE_ENV = 'test';
const path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const fails = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; fails.push(m); console.log('  ✗ ' + m + (x !== undefined ? ' → ' + JSON.stringify(x) : '')); } };
const TEAM = 'Kairos';
const TABS = { '회원': [{ ID: 'm1', 이메일: 'lead@test', 이름: '김리더', 소속팀: TEAM, 역할: '팀원', 관리자여부: 'TRUE' }], '불가일정': [],
  '찬양팀': [{ 팀명: 'Kairos', 활성여부: 'TRUE' }],
  '설정': [{ 키: '폐회송:Kairos', 값: JSON.stringify({ 제목: '참된교회', Key: 'C', 악보: [{ 제목: 'a', 링크: '/sheet/HEADEDAAAAAA', 원본: '/sheet/SOURCEAAAAAA' }] }) }],
  '찬양콘티': [], '악보저장소': [], '녹음': [], '찬양주석': [], '악보필기': [], '콘티댓글': [],
  '특별예배': [{ ID: 'NYE001', 팀ID: TEAM, 이름: '성탄예배', 날짜: '2030-01-10' }] };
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
const FILES = { '/sheet/AAAAAAAAAAAA': require('fs').existsSync('/tmp/a.pdf') ? require('fs').readFileSync('/tmp/a.pdf') : null };
const fbPath = require.resolve(path.join(ROOT, 'lib/fileBytes'));
require.cache[fbPath] = { id: fbPath, filename: fbPath, loaded: true, exports: { get: async (l) => FILES[l] || null } };
const dsPath = require.resolve(path.join(ROOT, 'lib/driveStore'));
require.cache[dsPath] = { id: dsPath, filename: dsPath, loaded: true, exports: new Proxy({ uploadPublic: async (f, file) => { const l = '/sheet/NEW' + Object.keys(FILES).length + 'XXXXXXXX'; FILES[l] = file.buffer; return l; } }, { get: (t, k) => (k in t ? t[k] : async () => '') }) };
const gaPath = require.resolve(path.join(ROOT, 'lib/googleAuth'));
require.cache[gaPath] = { id: gaPath, filename: gaPath, loaded: true, exports: new Proxy({ serviceAuth: () => ({ getAccessToken: async () => ({ token: 'fake' }) }) }, { get: (t, k) => (k in t ? t[k] : () => ({})) }) };
const tcPath = require.resolve(path.join(ROOT, 'lib/teamContext'));
const realTc = require(tcPath);
require.cache[tcPath] = { id: tcPath, filename: tcPath, loaded: true, exports: Object.assign({}, realTc, { resolve: async () => ({ current: TEAM, teams: [TEAM], member: { 이름: '김리더', 이메일: 'lead@test' }, isAdmin: true }), teamSwitcher: () => '' }) };
const honPath = require.resolve(path.join(ROOT, 'lib/honorific'));
require.cache[honPath] = { id: honPath, filename: honPath, loaded: true, exports: new Proxy({ pastorSet: async () => new Set() }, { get: (t, k) => (k in t ? t[k] : () => '') }) };

const { PDFDocument } = require('pdf-lib');
(async () => {
  { const d = await PDFDocument.create(), g = d.addPage([612, 792]); for (let i = 0; i < 8; i++) for (let k = 0; k < 5; k++) g.drawLine({ start: { x: 60, y: 650 - i * 70 - k * 6 }, end: { x: 550, y: 650 - i * 70 - k * 6 } }); FILES['/sheet/SOURCEAAAAAA'] = FILES['/sheet/SOURCEBBBBBB'] = FILES['/sheet/HEADEDAAAAAA'] = Buffer.from(await d.save()); }
  const express = require('express');
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => { req.session = { uid: 'lead@test', email: 'lead@test' }; next(); });
  app.use(require(path.join(ROOT, 'routes/conti'))); app.use(require(path.join(ROOT, 'routes/admin')));
  const server = http.createServer(app); await new Promise((r) => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port;

  const S = require(path.join(ROOT, 'lib/liveStore')), H = require(path.join(ROOT, 'lib/sheetHeaders')), N = require(path.join(ROOT, 'lib/closingNotes')), W1 = '2030-01-06', W2 = '2030-01-13', W3 = '2030-01-20';
  const sc = (d) => ({ event: '', date: d }), open = async (d) => { await (await fetch(BASE + '/conti?team=Kairos&date=' + d)).text(); await H.queue(TEAM, sc(d)); };
  const song = (d) => rowsOf('찬양콘티').find((r) => r['날짜'] === d && !r['행사ID'] && r['구분'] === '폐회송'), sheet = (d) => rowsOf('악보저장소').find((f) => f['곡ID'] === song(d)['ID']), file = (d) => S.sheetIdOf(TEAM, sheet(d)['파일링크']);
  const post = async (u, o) => (await fetch(BASE + u, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(Object.assign({ team: TEAM, year: '2026' }, o)) })).status, settle = async () => { for (const d of [W1, W2, W3]) await H.queue(TEAM, sc(d)); };
  const sigNow = (d) => H.parse(sheet(d)).sig, has = (d, o) => S.readLayer(TEAM, file(d), 'song', o || '*').map((x) => x.id).sort().join();
  const pen = (id, y, x) => ({ id, t: 'pen', pg: 1, c: '#ff5a1f', w: 0.003, p: [x || 0.2, y, 0.4, y + 0.02], by: '김리더', ts: 1 }), put = (d, items, o, scope) => S.writeLayer(TEAM, file(d), scope || 'song', o || '*', items, '김리더');
  console.log('■ 필기 이어 쓰기');
  await open(W1); await open(W2); ok(file(W1) !== file(W2), '주일마다 악보 파일이 따로');
  await S.loadAnnos(); put(W1, [pen('aaaaaa1', 0.5), pen('aaaaaa2', 0.6)]); put(W1, [pen('mmmmmm1', 0.3)], '박건반'); put(W1, [pen('dddddd1', 0.3)], '*', W1);
  await N.inherit(TEAM, sc(W2)); ok(has(W2) === 'aaaaaa1,aaaaaa2' && has(W2, '박건반') === 'mmmmmm1', '다음 주일에 팀 필기 · 나만 보기 필기', [has(W2), has(W2, '박건반')]);
  ok(!S.readLayer(TEAM, file(W2), W1, '*').length && !S.readLayer(TEAM, file(W2), W2, '*').length, '「이 날만」 필기는 안 이어짐');
  put(W2, [pen('aaaaaa2', 0.6), pen('bbbbbb1', 0.7)]); put(W1, [pen('aaaaaa1', 0.5), pen('aaaaaa2', 0.65), pen('aaaaaa3', 0.8)]); await N.inherit(TEAM, sc(W2));
  ok(has(W2) === 'aaaaaa2,aaaaaa3,bbbbbb1' && S.readLayer(TEAM, file(W2), 'song', '*').find((x) => x.id === 'aaaaaa2').p[1] === 0.65, '앞 주일에 더 쓴 것 · 고친 것은 이어지고, 다음 주일에 지운 것은 안 돌아옴', has(W2)); ok(has(W1) === 'aaaaaa1,aaaaaa2,aaaaaa3', '앞 주일은 그대로');
  await open(W3); ok(has(W3) === 'aaaaaa2,aaaaaa3,bbbbbb1', '그 다음 주일을 처음 열어도 바로 나옴', has(W3));
  N.setLive(() => ({ flushAll() {}, rooms: new Map([['r', { team: TEAM, layers: new Map([['k', { file: file(W3) }]]) }]]) })); put(W2, S.readLayer(TEAM, file(W2), 'song', '*').concat([pen('cccccc1', 0.4)])); await N.inherit(TEAM, sc(W3)); ok(!/cccccc1/.test(has(W3)), '누가 열어 둔 악보는 건드리지 않음'); N.setLive(() => null); await N.inherit(TEAM, sc(W3)); ok(/cccccc1/.test(has(W3)), '닫은 뒤 열면 이어짐');
  console.log('■ 관리에서 송폼 저장 → 콘티 · 머리말');
  const f0 = file(W1), y0 = S.readLayer(TEAM, f0, 'song', '*')[0].p[1]; song(W3)['Key'] = 'D';
  await post('/admin/closing-hymn', { 제목: '참된교회', Key: 'C', 송폼: 'Intro-V-C-C', BPM: '62' }); await settle();
  ok([W1, W2, W3].every((d) => song(d)['송폼'] === 'Intro-V-C-C' && song(d)['BPM'] === '62'), '이미 들어가 있던 주일들에도 송폼 · BPM'); ok(song(W3)['Key'] === 'D', '그 주만 따로 고친 Key는 그대로'); ok(file(W1) !== f0, '악보 머리말을 새로 만듦');
  const y1 = S.readLayer(TEAM, file(W1), 'song', '*')[0].p[1]; ok(has(W1) === 'aaaaaa1,aaaaaa2,aaaaaa3' && y1 > y0 + 0.02 && y1 < y0 + 0.08, '필기도 남고, 머리말이 커진 만큼 악보를 따라 내려감', [y0, y1]);
  const def = JSON.parse(rowsOf('설정')[0]['값']); ok(def['악보'][0]['링크'] !== '/sheet/HEADEDAAAAAA', '관리에 올려 둔 악보의 머리말도 새로');
  if (process.argv[2]) { require('fs').writeFileSync(process.argv[2] + '/w1.pdf', FILES[sheet(W1)['파일링크']]); require('fs').writeFileSync(process.argv[2] + '/def.pdf', FILES[def['악보'][0]['링크']]); }
  const ad = await (await fetch(BASE + '/admin?chy=2026')).text(); ok(/다르게 적힌 콘티가 있어요 — 1\/20 \(Key\)/.test(ad), '관리에 다르게 적힌 콘티 안내'); await post('/admin/closing-hymn/apply', {}); await settle(); ok(song(W3)['Key'] === 'C' && !/다르게 적힌/.test(await (await fetch(BASE + '/admin?chy=2026')).text()), '「모두 맞추기」');
  song(W2)['송폼'] = ''; await open(W2); await H.queue(TEAM, sc(W2)); ok(song(W2)['송폼'] === 'Intro-V-C-C', '전에 안 들어온 송폼(빈 칸)은 콘티를 열면 채워짐');
  console.log('■ 악보를 다시 올리면');
  const C = require(path.join(ROOT, 'lib/closingHymn')), keep = file(W1); await C.addSheets(TEAM, [{ 제목: 'b', 링크: '/sheet/HEADEDBBBBBB', 원본: '/sheet/SOURCEBBBBBB' }], 2026); await require(path.join(ROOT, 'routes/conti')).syncClosingSheets(TEAM, 2026);
  ok(rowsOf('악보저장소').filter((f) => f['곡ID'] === song(W1)['ID']).length === 2 && has(W1), '하나 더 올려도 있던 악보 · 필기는 그대로'); await C.removeSheet(TEAM, 0, 2026); await require(path.join(ROOT, 'routes/conti')).syncClosingSheets(TEAM, 2026); await settle();
  ok(rowsOf('악보저장소').filter((f) => f['곡ID'] === song(W1)['ID']).length === 1 && H.parse(sheet(W1)).src === '/sheet/SOURCEBBBBBB' && sigNow(W1) && !has(W1), '바꿔 올리면 새 악보 · 필기는 처음부터', has(W1));
  await S.drain(); ok(rowsOf('찬양주석').some((r) => r['소유'].startsWith('#이어')), '시트에 저장됨');
  console.log(`\n통과 ${pass} · 실패 ${fail}`); if (fail) console.log('실패:', fails.join(' | ')); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
