/**
 * 폐회송(파송찬양) 연도별 — 새해 곡으로 바꿔 넣기 · 송구영신 두 곡 · 주일 외 찬양 골라 넣기
 *   NODE_PATH=$(npm root -g) node scripts/e2e-closing-years.js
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
  '설정': [{ 키: '폐회송:Kairos', 값: JSON.stringify({ 제목: '축복합니다', Key: 'G', 악보: [{ 제목: 'a', 링크: '/sheet/AAAAAAAAAAAA' }] }) }, { 키: '폐회송:Kairos:2027', 값: JSON.stringify({ 제목: '주의 은혜라', Key: 'D', 음원: [{ 제목: 'mp3', 링크: 'https://x/b.mp3' }] }) }],
  '찬양콘티': [{ ID: 'OLD', 팀ID: 'Kairos', 날짜: '2027-01-03', 행사ID: '', 구분: '폐회송', 순서: 1, 제목: '축복합니다' }],
  '악보저장소': [{ ID: 'FO', 팀ID: 'Kairos', 날짜: '2027-01-03', 행사ID: '', 곡ID: 'OLD', 제목: 'a', 파일링크: '/sheet/AAAAAAAAAAAA', 올린사람: '관리(폐회송 기본 악보)' }],
  '녹음': [],
  '특별예배': [{ ID: 'NYE', 팀ID: TEAM, 이름: '송구영신예배', 날짜: '2026-12-31' }, { ID: 'EV2', 팀ID: TEAM, 이름: '신년 특새', 날짜: '2027-01-05' }] };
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

(async () => {
  const express = require('express');
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.use((req, res, next) => { req.session = { uid: 'lead@test', email: 'lead@test' }; next(); });
  app.use(require(path.join(ROOT, 'routes/conti')));
  const server = http.createServer(app); await new Promise((r) => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port;
  const cl = (f) => rowsOf('찬양콘티').filter((r) => r['구분'] === '폐회송' && f(r)).map((r) => r['제목']);
  let r = await fetch(BASE + '/conti?team=Kairos&date=2027-01-03'); await r.text();
  ok(JSON.stringify(cl((x) => x['날짜'] === '2027-01-03' && !x['행사ID'])) === '["주의 은혜라"]', '2027 주일: 자동으로 들어가 있던 2026 곡 → 2027 곡', cl((x) => x['날짜'] === '2027-01-03'));
  ok(!rowsOf('악보저장소').some((f) => f['ID'] === 'FO') && rowsOf('녹음').some((x) => x['제목'].startsWith('주의 은혜라') && x['날짜'] === '2027-01-03'), '옛 기본 악보는 빠지고 2027 MP3가 참고 음원으로');
  r = await fetch(BASE + '/conti?team=Kairos&event=NYE'); const h = await r.text();
  ok(JSON.stringify(cl((x) => x['행사ID'] === 'NYE')) === '["축복합니다","주의 은혜라"]', '송구영신(12/31): 2026 · 2027 둘 다', cl((x) => x['행사ID'] === 'NYE'));
  r = await fetch(BASE + '/conti?team=Kairos&event=EV2'); const h2 = await r.text();
  ok(cl((x) => x['행사ID'] === 'EV2').length === 0 && /파송찬양 골라 넣기/.test(h2) && /2026년 · 축복합니다/.test(h2) && /2027년 · 주의 은혜라/.test(h2), '다른 주일 외 찬양: 자동으로 안 넣고 골라 넣기 단추');
  await fetch(BASE + '/conti/closing/add', { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'team=Kairos&event=EV2&date=2027-01-05&year=2027' });
  ok(JSON.stringify(cl((x) => x['행사ID'] === 'EV2')) === '["주의 은혜라"]', '골라 넣으면 들어감', cl((x) => x['행사ID'] === 'EV2'));
  const h3 = await (await fetch(BASE + '/conti?team=Kairos&event=EV2')).text();
  ok(!/2027년 · 주의 은혜라/.test(h3) && /2026년 · 축복합니다/.test(h3), '넣은 곡은 단추에서 빠짐');
  r = await fetch(BASE + '/conti?team=Kairos&date=2026-12-27'); await r.text();
  ok(JSON.stringify(cl((x) => x['날짜'] === '2026-12-27' && !x['행사ID'])) === '["축복합니다"]', '2026 주일은 2026 곡');
  // 송구영신에 이미 들어가 있는 폐회송 — 나중에 올린 MP3 도 붙음
  const cj = require(path.join(ROOT, 'lib/closingHymn')), nye = () => rowsOf('녹음').filter((x) => x['행사ID'] === 'NYE').map((x) => x['링크']);
  await cj.addAudio(TEAM, [{ 제목: 'x', 링크: 'https://x.test/late27.mp3' }], 2027); await require(path.join(ROOT, 'routes/conti')).backfillClosingAudio(TEAM, 2027);
  ok(nye().includes('https://x.test/late27.mp3'), '관리에서 MP3를 올리면 송구영신 콘티의 다음 해 폐회송에도', nye());
  await cj.addAudio(TEAM, [{ 제목: 'y', 링크: 'https://x.test/old26.mp3' }], 2026);
  const hn = await (await fetch(BASE + '/conti?team=Kairos&event=NYE')).text(); ok(nye().includes('https://x.test/old26.mp3') && (hn.match(/data-yp-mp3=/g) || []).length === 2, '전에 올려 둔 MP3도 콘티를 열면 붙고 ▶ 가 나옴', nye());
  await cj.addAudio(TEAM, [{ 제목: '새해 노래 (Inst.)', 링크: 'https://x.test/inst27.mp3' }], 2027); await require(path.join(ROOT, 'routes/conti')).backfillClosingAudio(TEAM, 2027);
  const ir = () => rowsOf('녹음').filter((x) => x['링크'] === 'https://x.test/inst27.mp3'); ok(ir().length && ir().every((x) => / · Inst$/.test(x['제목'])), 'Inst 파일은 이름이 「곡 · Inst」', ir().map((x) => x['제목']));
  ir().forEach((x) => { x['제목'] = x['제목'].replace(' · Inst', ''); }); await fetch(BASE + '/conti?team=Kairos&event=NYE'); ok(ir().every((x) => / · Inst$/.test(x['제목'])), '예전에 같은 이름으로 붙은 것도 열면 구분됨', ir().map((x) => x['제목']));
  // 예전에 머리말째 복사된 폐회송 악보 — 다음 해 곡으로 머리말 다시
  if (FILES['/sheet/AAAAAAAAAAAA']) {
    rowsOf('찬양콘티').push({ ID: 'C27', 팀ID: 'Kairos', 날짜: '2027-01-10', 행사ID: '', 구분: '폐회송', 순서: 1, 제목: '주의 은혜라', Key: 'D', 송폼: 'V-C' });
    rowsOf('악보저장소').push({ ID: 'F27', 팀ID: 'Kairos', 날짜: '2027-01-10', 행사ID: '', 곡ID: 'C27', 제목: 'a', 파일링크: '/sheet/AAAAAAAAAAAA', 올린사람: '관리(폐회송 기본 악보)' });
    await (await fetch(BASE + '/conti?team=Kairos&date=2027-01-10')).text();
    await require(path.join(ROOT, 'lib/sheetHeaders')).settle(Promise.resolve(), 20000).catch(() => {});
    await sleep(4000);
    const f = rowsOf('악보저장소').find((x) => x['ID'] === 'F27');
    ok(f && /^헤더\|/.test(f['메모'] || '') && f['파일링크'] !== '/sheet/AAAAAAAAAAAA', '머리말째 복사된 옛 악보 → 메모 달고 새 머리말로 다시 만듦', f);
    if (f && FILES[f['파일링크']]) require('fs').writeFileSync('/tmp/c27.pdf', FILES[f['파일링크']]);
  }
  console.log('통과 ' + pass + ' · 실패 ' + fail);
  server.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
