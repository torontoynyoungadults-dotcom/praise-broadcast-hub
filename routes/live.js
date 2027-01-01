/**
 * 라이브 악보 — church-app(청년부 앱, yntoronto.2026 v6)의 "라이브 악보" 화면을 그대로 옮긴 것.
 * ------------------------------------------------------------
 * 화면 코드(public/worship/*.js · hub.css · cues/ · vendor/pdfjs …)는 church-app 파일을 한 글자도 바꾸지 않고 가져왔고,
 * 여기서는 그 화면이 부르는 서버 쪽 약속을 church-app 과 똑같이 맞춰 줍니다.
 *
 *   GET  /conti/practice?team=&date=  (또는 &event=행사ID)   라이브 악보 화면 (YNPractice.open 을 바로 엶)
 *   GET  /sheet/:id                    악보 파일 (같은 출처여야 필기 · PDF 저장이 됨) — 드라이브는 그대로 흘려보내고, 다른 주소는 대신 받아 줌
 *   GET  /audio/:id                    팀 녹음 (키 바꿔 듣기) — 드라이브 녹음만
 *   POST /api/worshipTimerGet · worshipTimerCmd                예배 타이머 (웹소켓이 막혔을 때의 대체 통로, lib/realtime.js 와 같은 상태)
 *   POST /api/worshipAnnoLoad · worshipAnnoSaveMine            필기 읽기 · 나만 보기 필기 저장
 *   POST /api/worshipCfgLoad · worshipCfgSave                  페이지↔곡 연결 · 곡별 클릭 · 나만 보는 곡 정보 · 따라가기
 *   POST /api/worshipSongsOf · worshipSongPatch                곡 목록 다시 받기 · BPM/송폼/유튜브 링크 고치기 ('찬양콘티' 그 줄)
 *   모든 /api/* 는 church-app 처럼 { args:[token, …] } → { ok, result } | { ok:false, error } 입니다.
 */
const express = require('express');
const sheetsDb = require('../lib/sheetsDb');
const pageShell = require('../lib/pageShell');
const { THEME_BOOT } = require('../lib/themeBoot');
const teamContext = require('../lib/teamContext');
const week = require('../lib/weekUtil');
const liveStore = require('../lib/liveStore');
const contiLog = require('../lib/contiLog');
const honorific = require('../lib/honorific');
const nas = require('../lib/nas');
const pageSpec = require('../lib/pageSpec');
const pdfPart = require('../lib/pdfPart');
const guestAccess = require('../lib/guestAccess');
const liveAuth = require('../lib/liveAuth');
const sheetHeaders = require('../lib/sheetHeaders');
const closingNotes = require('../lib/closingNotes');
const insSheets = require('../lib/insSheets');
const session = require('../lib/session');
const guestLink = require('../lib/guestLink');
const guestDayLink = require('../lib/guestDayLink');
const hubApi = require('../lib/hubApi');
const { serviceAuth } = require('../lib/googleAuth');
const r2 = require('../lib/r2');
const { canonicalPosition, ALL_POSITIONS } = require('../lib/positions');

const router = express.Router();
const esc = pageShell.esc;
/* 라이브 악보 화면 파일(public/worship/*)의 내용 지문 — 파일이 바뀌면 주소(?v=)가 저절로 바뀌어 브라우저가 새로 받음.
 * (예전에는 'ca865-1' 고정이라, 음표 도구 · Verse 4 콜아웃 같은 새 기능을 올려도 브라우저가 옛 파일을 계속 썼음) */
const LIVE_V = (() => {
  try {
    const dir = require('path').join(__dirname, '..', 'public', 'worship'), h = require('crypto').createHash('sha1');
    require('fs').readdirSync(dir).filter((f) => /\.(js|css)$/.test(f)).sort().forEach((f) => { h.update(f); h.update(require('fs').readFileSync(require('path').join(dir, f))); });
    return h.digest('hex').slice(0, 10);
  } catch (e) { return String(Date.now()); }
})();

const ytForm = require('../lib/ytForm');
const liveMsg = require('../lib/liveMsg');
let rt = null;                           // server.js 가 realtime 을 붙인 뒤 넣어 줌
function setRealtime(x) { rt = x; }
closingNotes.setLive(() => rt);

/* ================================================================ 화면 */
async function requireTeam(req, res, next) {
  if (!req.session) return res.redirect('/');
  const ctx = await teamContext.resolve(req);
  if (!ctx) return res.redirect('/logout');
  req.ctx = ctx;
  next();
}

/** 악보 · 녹음 파일 — 로그인한 팀원, 또는 방송팀 보기 링크로 라이브 악보를 연 브라우저(ph_bview 쿠키 · 그 팀 것만) */
const VIEW_COOKIE = 'ph_bview';
const DAY_COOKIE = 'ph_gview';
async function fileAccess(req, res, next) {
  let ctx = null;
  if (req.session) ctx = await teamContext.resolve(req).catch(() => null);
  let viewTeam = null, day = null;
  try {
    const ck = session.parseCookies(req);
    const d = session.verifyState(ck[VIEW_COOKIE], liveAuth.MAX_AGE_MS);
    if (d && d.k === 'bview' && d.t) viewTeam = await guestLink.teamOf(d.t);       // 링크를 새로 바꾸면 바로 막힘
    const g = session.verifyState(ck[DAY_COOKIE], liveAuth.MAX_AGE_MS);
    if (g && g.k === 'gview' && g.t) day = await guestDayLink.resolve(g.t);        // 객원 공유 링크 — 그 날의 파일만
  } catch (e) { viewTeam = null; day = null; }
  if (!ctx && !viewTeam && !day) return req.session ? res.redirect('/logout') : res.status(401).send('로그인이 필요합니다.');
  const extra = [viewTeam, day && day.team].filter(Boolean);
  req.ctx = ctx ? Object.assign({}, ctx, { teams: ctx.teams.concat(extra.filter((t) => !ctx.teams.includes(t))) }) : { teams: extra };
  req.dayLink = !ctx && !viewTeam && day ? day : null;                             // 로그인도 방송팀 링크도 없이 객원 링크만 — 그 날 파일로 한정
  next();
}
/** 객원 공유 링크만으로 열었다면, 이 파일(악보 · 녹음 줄)이 그 날 것인지 */
const inDay = (req, row) => !req.dayLink || (row && row['팀ID'] === req.dayLink.team && liveStore.inScope(row, req.dayLink.scope));
/** 방송팀 보기 링크로 연 브라우저에 파일 열람 쿠키를 심음 */
/** 객원 공유 링크(/g/<열쇠>)로 연 브라우저에 그 날 파일 열람 쿠키를 심음 */
function grantDay(res, token) { session.setCookie(res, DAY_COOKIE, session.signState({ k: 'gview', t: token }), liveAuth.MAX_AGE_MS); }
function grantView(res, token) { session.setCookie(res, VIEW_COOKIE, session.signState({ k: 'bview', t: token }), liveAuth.MAX_AGE_MS); }

function sheetName(s, songTitle) {
  const t = String(s['제목'] || '').trim() || '악보';
  return songTitle && t.indexOf(songTitle) < 0 ? `${songTitle} — ${t}` : t;
}

/** 이 예배(범위)의 악보 · 곡 · 녹음 — church-app 허브의 openPractice() 가 만들던 것과 같은 모양 */
/** who = { ins: 내 악기들, want: 콕 집어 연 악보 id } — 없으면(인쇄용 PDF · 방송팀 · 공유 링크) 모두가 보는 기본 악보만 */
async function liveData(team, scope, extraId, who) {
  // 지난 콘티의 묶음 악보에서 곡만 가져왔으면 — 그 곡 페이지만 떼어 낸 악보로 바꾼 뒤 엶 (처음 한 번만 · 다른 곡이 함께 보이지 않게)
  if (sheetHeaders.looseRows(await sheetsDb.readAll('악보저장소'), team, scope).length) await sheetHeaders.settle(sheetHeaders.queue(team, scope), 10000);
  await closingNotes.inherit(team, scope);                                       // 폐회송 — 지난 예배에 쓴 필기를 이어서
  const [songRows, sheetRows, recRows] = await Promise.all([sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('악보저장소'), sheetsDb.readAll('녹음')]);
  const room = liveStore.roomOf(scope);
  const songs = await liveStore.songsOf(team, room);
  const { conti, fin, closing } = liveStore.orderedSongs(songRows, team, scope);      // 콘티 화면과 같은 순서
  const ordered = conti.concat(fin).concat(closing);
  const titleById = new Map(ordered.map((r) => [r['ID'], String(r['제목'] || '')]));
  const orderById = new Map(ordered.map((r, i) => [r['ID'], i]));
  const sheets = sheetRows.filter((s) => s['팀ID'] === team && liveStore.inScope(s, scope) && s['파일링크'] && (insSheets.sees(s, who && who.ins) || (who && who.want && liveStore.sheetIdOf(team, s['파일링크']) === who.want)))
    .map((s) => ({ s, ins: insSheets.of(s) ? 1 : 0, ord: s['곡ID'] && orderById.has(s['곡ID']) ? orderById.get(s['곡ID']) : 1000, at: String(s['올린시각'] || '') }))
    .sort((a, b) => a.ord - b.ord || a.ins - b.ins || a.s.__row - b.s.__row);      // 같은 곡 안에서는 콘티 화면의 악보 순서(줄 순서) 그대로 — 올린 시각이 아님
  // 같은 파일(악보 id)은 한 번만 — 대표 줄은 "쪽"이 없는 줄(패키지 · 곡 전체 악보) 우선. 곡별로 저장해 둔 쪽 범위(쪽)는 쪽 ↔ 곡 연결의 기본값(map)으로
  const byFile = new Map();
  sheets.forEach((x) => { const id = liveStore.sheetIdOf(team, x.s['파일링크']); (byFile.get(id) || byFile.set(id, []).get(id)).push(x.s); });
  const list = [];
  const cutFrom = new Set(sheets.map((x) => (x.s['곡ID'] && !String(x.s['쪽'] || '').trim() ? (sheetHeaders.parse(x.s) || {}).src : '')).filter(Boolean));   // 곡마다 잘라 머리말을 단 묶음 원본
  byFile.forEach((rows, id) => {
    if (rows.every((r) => !r['곡ID']) && cutFrom.has(rows[0]['파일링크'])) return;                      // 곡별 악보로 이미 다 보임 — 묶음 원본을 맨 뒤에 또 보이지 않게
    const rep = rows.find((r) => !String(r['쪽'] || '').trim()) || rows[0];
    const whole = !String(rep['쪽'] || '').trim();
    const map = {};
    rows.forEach((r) => {
      const idx = orderById.get(r['곡ID']);
      if (idx == null) return;
      pageSpec.specToRanges(r['쪽']).forEach(([a]) => { map[a] = idx; });                       // 그 곡 쪽 범위의 첫 쪽부터 그 곡
    });
    const item = { id, name: whole ? sheetName(rep, titleById.get(rep['곡ID']) || '') : sheetName(rep, '') };
    if (Object.keys(map).length) item.map = map;
    if (insSheets.of(rep)) item.ins = insSheets.label(rep['악기']);
    // 콘티 화면에서 이 곡에 붙여 올린 악보(쪽 범위 없이 파일 통째) — 라이브 악보가 곡에 바로 묶음.
    // 한 곡에 악보가 2개 이상이면 모두 그 곡의 악보로 이어서 넘김 (예전엔 둘째부터 「대체 악보」로 보고 건너뛰었음)
    if (whole && rep['곡ID'] && orderById.has(rep['곡ID'])) { item.song = orderById.get(rep['곡ID']); item.songId = rep['곡ID']; item.songT = titleById.get(rep['곡ID']) || ''; }      // 번호는 콘티 순서가 바뀌면 달라지므로 곡 ID · 제목도 함께
    list.push(item);
  });
  // 라이브러리에서 연 악보 — 이 예배에 걸려 있지 않은 악보(라이브러리에만 올린 것 · 다른 주의 것)도 맨 앞에 끼워 넣음
  if (extraId) {
    const xr = sheetRows.find((s) => s['팀ID'] === team && String(s['ID'] || '') === String(extraId) && s['파일링크']);
    const xid = xr ? liveStore.sheetIdOf(team, xr['파일링크']) : '';
    if (xr && !list.some((x) => x.id === xid)) list.unshift({ id: xid, name: sheetName(xr, '') });
  }
  // 참고 음원은 곡에 붙는 것 — 다른 날짜(연습 콘티 · 지난 주일)에 올린 것도 함께 보냄. 이 날짜 것이 먼저, 나머지는 최근 날짜부터 (라이브 악보는 같은 제목 중 앞의 것을 고름)
  const recs = recRows.filter((r) => r['팀ID'] === team && (liveStore.inScope(r, scope) || String(r['구분'] || '') === '참고'))
    .map((r) => ({ r, own: liveStore.inScope(r, scope) ? 1 : 0 })).sort((a, b) => b.own - a.own || String(b.r['날짜'] || '').localeCompare(String(a.r['날짜'] || ''))).map((x) => x.r)
    .map((r) => ({ play: nas.playUrl(r['링크']) || (liveStore.audioIdOf(r['링크']) ? '/audio/' + liveStore.audioIdOf(r['링크']) : ''), r })).filter((x) => x.play)      // 드라이브(NAS) 녹음도
    .map(({ play, r }) => ({ title: String(r['제목'] || '녹음'), play, kind: String(r['구분'] || ''), by: String(r['올린사람'] || '') }));
  // files — 인쇄용 PDF(routes/conti.js)가 라이브 악보와 같은 순서 · 같은 악보로 만들 때 씀. pages: 곡별 쪽만 걸어 둔 묶음이면 그 쪽들, songAt: 쪽 → 곡 번호
  const files = list.map((x) => {
    const rows = byFile.get(x.id) || [], part = rows.length && rows.every((r) => String(r['쪽'] || '').trim() && r['곡ID']);
    return { link: rows[0] ? rows[0]['파일링크'] : '', pages: part ? rows.map((r) => String(r['쪽']).trim()).join(',') : '', song: x.song, songAt: x.map || null };
  }).filter((x) => x.link);
  return { room, songs, sheets: list, recs, files };
}

async function eventFor(team, id) {
  if (!id) return null;
  const rows = await sheetsDb.readAll('특별예배');
  return rows.find((r) => r['팀ID'] === team && r['ID'] === id) || null;
}

/** 라이브러리(곡 · 악보 / 악보 파일)에서 악보를 열 때 — 그 악보가 걸린 예배의 라이브 악보로, 그 악보 · 그 페이지부터.
 *  라이브러리에만 올린 악보(날짜 없음)는 저장소 날짜(없으면 이번 주)의 라이브 악보에 끼워 넣어 엶 (lib=). 닫으면 라이브러리로 */
router.get('/library/live', requireTeam, async (req, res) => {
  const team = req.ctx.current;
  const id = String(req.query.id || '').trim();
  const row = id ? (await sheetsDb.readAll('악보저장소')).find((r) => r['팀ID'] === team && String(r['ID'] || '') === id && r['파일링크']) : null;
  const v = /^(repo|date|file|rec|song|stats)$/.test(String(req.query.v || '')) ? String(req.query.v) : '';
  if (!row) return res.redirect(`/library?team=${encodeURIComponent(team)}${v ? '&v=' + v : ''}`);
  const qs = new URLSearchParams({ team });
  const isDate = (x) => /^\d{4}-\d{2}-\d{2}$/.test(String(x || ''));
  if (row['행사ID'] && await eventFor(team, row['행사ID'])) qs.set('event', row['행사ID']);
  else qs.set('date', isDate(row['날짜']) ? row['날짜'] : (isDate(row['저장소날짜']) ? row['저장소날짜'] : week.normalizeDate('')));
  qs.set('sheet', liveStore.sheetIdOf(team, row['파일링크']));
  qs.set('lib', id);                                                       // 그 예배에 없는 악보여도 목록에 끼워 넣도록
  const first = pageSpec.specPages(pageSpec.cleanSpec(row['쪽']))[0];
  if (first > 1) qs.set('page', String(first));
  qs.set('from', 'library'); if (v) qs.set('v', v);
  res.redirect('/conti/practice?' + qs.toString());
});

router.get(['/conti/practice', '/conti/live'], requireTeam, async (req, res) => {
  const ctx = req.ctx;
  const team = ctx.current;
  if (!team) return res.redirect('/conti');
  const ev = await eventFor(team, String(req.query.event || '').trim());
  const date = ev ? ev['날짜'] : week.normalizeDate(req.query.date);
  let back = ev ? `/conti?team=${encodeURIComponent(team)}&event=${encodeURIComponent(ev['ID'])}` : `/conti?team=${encodeURIComponent(team)}&date=${encodeURIComponent(date)}`;
  if (req.query.from === 'library') {                                     // 라이브러리에서 열었으면 닫을 때 라이브러리(보던 칸)로
    const v = String(req.query.v || '');
    back = `/library?team=${encodeURIComponent(team)}${/^(repo|date|file|rec|song|stats)$/.test(v) ? '&v=' + v : ''}`;
  }
  if (guestAccess.isGuest(ctx.member)) await guestAccess.prime(ctx.member, team);     // 객원 멤버 — 이 방(서는 날)을 소켓이 알도록
  return renderLive(req, res, { team, ev, date, back, member: ctx.member, isAdmin: ctx.isAdmin, ro: false, extraId: String(req.query.lib || '').trim() });
});

/** 라이브 악보 화면 — 로그인한 팀원(고칠 수 있음)과 방송팀 보기 링크(읽기 전용, routes/guest.js)가 함께 씀 */
async function renderLive(req, res, o) {
  const { team, ev, date, back } = o;
  const scope = { event: ev ? ev['ID'] : '', date };
  const who = o.ro || o.day || !o.member ? null : { ins: await insSheets.mineOf(team, scope, o.member['이름']), want: String(req.query.sheet || '').trim() };
  const d = await liveData(team, scope, o.extraId, who);

  if (!d.sheets.length) {
    const content = `<div class="ph-card"><h2 class="ph-h2">라이브 악보</h2>
      <p class="ph-sub">열 수 있는 악보가 없어요. 먼저 예배콘티에서 악보(PDF · 사진)를 올려주세요.</p>
      <a class="ph-btn" href="${esc(back)}">← 예배콘티로</a></div>`;
    return res.type('html').send(await pageShell.render(content, { title: `${team} 라이브 악보` }));
  }

  const start = String(req.query.sheet || '').trim();
  /* 2026-12-31 — 내 「나만 보는 악보」 목록도 화면과 함께 (예전: 악보를 연 뒤 따로 물어 늦게 나타났음). 늦으면 기다리지 않고 화면이 나중에 물음 */
  const mineP = (o.ro || o.day || !o.member) ? null : Promise.race([
    ytForm.mySheets({ team, email: o.member['이메일'], name: o.member['이름'] }, d.room).then((r) => r.sheets, () => null),
    new Promise((r) => setTimeout(() => r(null), 600)),
  ]);
  const [pastors, lineup, mySheets] = await Promise.all([honorific.pastorSet(team), lineupOf(team, scope), mineP]);      // v9.9 — 나란히 (예전: 하나씩 기다림)
  const boot = {
    token: o.day ? liveAuth.mintDay(team, d.room, o.day.token) : (o.ro ? liveAuth.mintView(team, d.room) : liveAuth.mint(o.member, team, o.isAdmin)), room: d.room, me: o.day ? '객원' : (o.ro ? '방송팀' : String(o.member['이름'] || '')), ro: !!o.ro, guest: !!o.day,
    pastors: Array.from(new Set(Array.from(pastors).concat(lineup.filter((x) => honorific.isLeadPos(x.pos)).map((x) => x.name)))),       // 그날 인도자 자리에 선 사람은 객원이어도 "OOO 목사"
    lineup, lineupPos: lineupByPos(lineup), roomLabel: ev ? String(ev['이름'] || '') : week.labelKo(date),
    mySheets: mySheets || undefined,
    sheets: d.sheets, songs: d.songs, recs: d.recs, start: d.sheets.some((s) => s.id === start) ? start : '', back,      // 악보를 콕 집어 연 게 아니면 비워 둠 → 화면이 1번 곡에 고른 악보로 엶
    startPage: d.sheets.some((s) => s.id === start) ? Math.max(1, Math.min(999, parseInt(req.query.page, 10) || 1)) : 1,   // 곡별로 나눈 악보 — 패키지의 그 곡 첫 페이지부터
  };
  const v = `?v=${LIVE_V}`;
  const title = `${team} · ${ev ? ev['이름'] : week.labelKo(date)} 라이브 악보`;
  /* v9.9 — 첫 악보 · PDF 도구를 화면 스크립트와 나란히 바로 받기 시작 (예전: 스크립트 15개를 다 읽은 뒤에야 받기 시작) ·
     실시간 연결도 rt.js 를 읽자마자 미리 (__RT_PRE__ — 방송팀 보기 링크는 제외) · 서버는 이 예배의 악보를 모두 미리 받아 둠 */
  const startSheet = d.sheets.find((s) => s.id === boot.start) || d.sheets[0];
  const early = (startSheet && /^[A-Za-z0-9_-]{10,}$/.test(startSheet.id) ? `<link rel="preload" href="/sheet/${encodeURIComponent(startSheet.id)}" as="fetch" crossorigin="anonymous">\n` : '') +
    '<link rel="preload" href="/vendor/pdfjs/pdf.min.js" as="script">\n<link rel="prefetch" href="/vendor/pdfjs/pdf.worker.min.js">\n';      // 악보는 거의 PDF — 사진 악보뿐이어도 7일 보관이라 부담 적음
  warmLive(team, d.sheets.map((s) => s.id));
  res.set('Cache-Control', 'no-store');
  res.type('html').send(`<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>:where(html, body, *){touch-action:manipulation}</style>
<meta name="theme-color" content="#0B1B3F">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="application-name" content="YN찬양팀Hub">
<meta name="apple-mobile-web-app-title" content="YN찬양팀Hub">
<title>${esc(title)}</title>
<link rel="manifest" href="/site.webmanifest">
<link rel="icon" href="/icons/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<script>document.documentElement.setAttribute('data-theme','light');</script>
${early}<link rel="stylesheet" href="/worship/live-base.css${v}">
<link rel="stylesheet" href="/worship/hub.css${v}">
<link rel="stylesheet" href="/worship/live-glass.css${v}">
<link rel="stylesheet" href="/worship/live-head.css${v}">
<link rel="stylesheet" href="/worship/toolpop.css${v}">
<link rel="stylesheet" href="/worship/live-ark.css${v}">
<link rel="stylesheet" href="/worship/live-ark-hub.css${v}">
<link rel="stylesheet" href="/worship/live-1222.css${v}">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css" media="print" onload="this.media='all'">
<style>
  html, body { min-height: 100%; }
  .lv-fallback { font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; max-width: 520px; margin: 18vh auto 0; padding: 0 20px; text-align: center; }
  .lv-fallback a { color: #D6B97F; font-weight: 700; }
</style>
</head>
<body>
<div class="lv-fallback" id="lvFallback"><p>라이브 악보를 여는 중…</p><p><a href="${esc(back)}">← 예배콘티로 돌아가기</a></p></div>
<script>window.__LIVE__ = ${JSON.stringify(boot).replace(/</g, '\\u003c')};</script>
<script>(function(){var P={};((window.__LIVE__||{}).pastors||[]).forEach(function(n){P[n]=1});
window.YNHon={name:function(n){n=String(n||'');return P[n.trim()]?n+' 목사':n},say:function(n){n=String(n||'');return P[n.trim()]?n+' 목사가':n+' 님이'}};})();</script>
${o.ro ? '' : `<script>window.__RT_PRE__ = ${JSON.stringify({ token: boot.token, room: boot.room }).replace(/</g, '\\u003c')};</script>\n`}<script defer src="/socket.io/socket.io.js"></script>
<script defer src="/worship/rt.js${v}"></script>
<script defer src="/worship/icons.js${v}"></script>
<script defer src="/worship/icons-plus.js${v}"></script>
<script defer src="/vendor/qrcode.js${v}"></script>
<script defer src="/worship/formb.js${v}"></script>
<script defer src="/worship/wakelock.js${v}"></script>
<script defer src="/worship/metro.js${v}"></script>
<script defer src="/worship/pitch.js${v}"></script>
<script defer src="/worship/harmony-core.js${v}"></script>
<script defer src="/worship/omr.js${v}"></script>
<script defer src="/worship/chord-view.js${v}"></script>
<script defer src="/worship/harmony-ui.js${v}"></script>
<script defer src="/worship/ytform.js${v}"></script>
<script defer src="/worship/ytplayer.js${v}"></script>
<script defer src="/worship/timer.js${v}"></script>
<script defer src="/worship/anno.js${v}"></script>
<script defer src="/worship/toolpop.js${v}"></script>
<script defer src="/worship/mainstage.js${v}"></script>
<script defer src="/worship/songpick.js${v}"></script>
<script defer src="/worship/practice-panels.js${v}"></script>
<script defer src="/worship/claude-ui.js${v}"></script>
<script defer src="/worship/clickdock.js${v}"></script>
<script defer src="/worship/liveusage.js${v}"></script>
<script defer src="/worship/liveplus.js${v}"></script>
<script defer src="/worship/liveark.js${v}"></script>
<script defer src="/worship/practice.js${v}"></script>
<script defer src="/js/offline.js${v}"></script>
<script defer src="/js/live-boot.js${v}"></script>
${pageShell.BUILD_HTML}
</body>
</html>`);
}

/** 이 예배의 편성 (포지션 · 이름) — 요청 메시지의 "싱어 이름" · 받는 사람 고르기에 씀 */
/** 라이브 악보 Ark 의 「함께 · 오늘 함께하는 팀」 · 메시지 받는 곳 — church-app 과 같은 모양 [{ key, label, bcast, names }] (포지션 순서대로) */
function lineupByPos(lineup) {
  const BCAST = new Set(['음향', 'PPT', '방송총괄']);
  const order = ALL_POSITIONS.concat(lineup.map((x) => x.pos).filter((p) => !ALL_POSITIONS.includes(p)));
  const out = [];
  order.forEach((pos) => {
    const names = lineup.filter((x) => x.pos === pos).map((x) => x.name);
    if (!names.length || out.some((o) => o.label === pos)) return;
    out.push({ key: pos === '기도인도' ? 'pray' : pos, label: pos, bcast: BCAST.has(pos), names });
  });
  return out;
}
async function lineupOf(team, scope) {
  const rows = await sheetsDb.readAll('찬양편성');
  const out = [], seen = new Set();
  rows.filter((r) => r['팀ID'] === team && liveStore.inScope(r, scope)).forEach((r) => {
    const pos = canonicalPosition(String(r['포지션'] || '').trim()), name = String(r['이름'] || '').trim();
    if (!pos || !name || seen.has(pos + '|' + name)) return;
    seen.add(pos + '|' + name); out.push({ pos, name });
  });
  return out;
}

/* ================================================================ 방송팀 화면
 * 악보 없이 "지금 곡 (제목 · Key · BPM · 버전) + 송폼 전체 순서 + 콘티 순서 + 요청 메시지" 만 아주 크게.
 * 지금 곡 · 송폼 위치는 라이브 악보의 페이지 컨트롤(nav) · 리드 상태(lead: 콜아웃한 송폼 칸)를 실시간으로 따라가고, 화면에서 직접 바꿀 수도 있습니다.
 * 로그인한 팀원(/conti/stage)과 방송팀 보기 링크(/b/<열쇠>/stage, 읽기 전용 토큰)가 함께 씁니다. */
router.get('/conti/stage', requireTeam, async (req, res) => {
  const ctx = req.ctx;
  const team = ctx.current;
  if (!team) return res.redirect('/conti');
  const ev = await eventFor(team, String(req.query.event || '').trim());
  const date = ev ? ev['날짜'] : week.normalizeDate(req.query.date);
  const back = ev ? `/conti?team=${encodeURIComponent(team)}&event=${encodeURIComponent(ev['ID'])}` : `/conti?team=${encodeURIComponent(team)}&date=${encodeURIComponent(date)}`;
  if (guestAccess.isGuest(ctx.member)) await guestAccess.prime(ctx.member, team);
  return renderStage(req, res, { team, ev, date, back, member: ctx.member, isAdmin: ctx.isAdmin, ro: false });
});

/** 방송팀 화면의 곡 목록 — 곡마다 연결된 악보(곡별로 저장한 페이지 범위 포함) + 이 예배에 올린 악보 전체 (악보 보기 · 새 악보 알림에 씀) */
async function stageSongs(team, scope) {
  const room = liveStore.roomOf(scope);
  const [songs, songRows, sheetRows] = await Promise.all([liveStore.songsOf(team, room), sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('악보저장소')]);
  const { conti, fin, closing } = liveStore.orderedSongs(songRows, team, scope);
  const ordered = conti.concat(fin).concat(closing);
  const files = insSheets.common(sheetRows).filter((x) => x['팀ID'] === team && liveStore.inScope(x, scope) && x['파일링크']);
  ordered.forEach((r, i) => {
    if (!songs[i]) return;
    const seen = new Set();
    songs[i].sheets = files.filter((x) => x['곡ID'] && x['곡ID'] === r['ID']).map((x) => ({ id: liveStore.sheetIdOf(team, x['파일링크']), pages: pageSpec.specPages(pageSpec.cleanSpec(x['쪽'])), name: String(x['제목'] || '') }))
      .filter((x) => { const k = x.id + '|' + x.pages.join(','); if (!x.id || seen.has(k)) return false; seen.add(k); return true; });
  });
  const all = [];
  files.forEach((x) => { const id = liveStore.sheetIdOf(team, x['파일링크']); if (id && !all.some((y) => y.id === id)) all.push({ id, name: String(x['제목'] || '악보') }); });
  return { songs, all };
}

async function renderStage(req, res, o) {
  const { team, ev, date, back } = o;
  const scope = { event: ev ? ev['ID'] : '', date };
  const room = liveStore.roomOf(scope);
  const [st, lineup] = await Promise.all([stageSongs(team, scope), lineupOf(team, scope)]);
  const songs = st.songs, allSheets = st.all;
  const label = ev ? String(ev['이름'] || '주일 외 찬양') : week.labelKo(date);
  const boot = {
    token: o.day ? liveAuth.mintDay(team, room, o.day.token) : (o.ro ? liveAuth.mintView(team, room) : liveAuth.mint(o.member, team, o.isAdmin)), room, me: o.day ? '객원' : (o.ro ? '방송팀' : String(o.member['이름'] || '')), ro: !!o.ro,
    team, label, date, songs, lineup, back, sheets: allSheets, guide: pageShell.GUIDE_ON ? o.guide || '/guide#stage' : '',
  };
  const v = `?v=${LIVE_V}`;
  res.set('Cache-Control', 'no-store');
  res.type('html').send(`<!doctype html>
<html lang="ko" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>:where(html, body, *){touch-action:manipulation}</style>
<meta name="theme-color" content="#060C1C">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="application-name" content="YN찬양팀Hub">
<meta name="apple-mobile-web-app-title" content="YN찬양팀Hub">
<meta name="robots" content="noindex">
<title>${esc(team)} · ${esc(label)} 방송팀 화면</title>
<link rel="manifest" href="/site.webmanifest">
<link rel="icon" href="/icons/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css">
<link rel="stylesheet" href="/worship/stage.css${v}">
</head>
<body class="st-body">
<div class="st-fallback" id="stFallback"><p>방송팀 화면을 여는 중…</p><p><a href="${esc(back)}">← 예배콘티로 돌아가기</a></p></div>
<script>window.__STAGE__ = ${JSON.stringify(boot).replace(/</g, '\\u003c')};</script>
<script defer src="/socket.io/socket.io.js"></script>
<script defer src="/worship/formb.js${v}"></script>
<script defer src="/worship/wakelock.js${v}"></script>
<script defer src="/worship/rt.js${v}"></script>
<script defer src="/worship/stage.js${v}"></script>
</body>
</html>`);
}

/* ================================================================ 악보 · 녹음 파일 */
const BYTES = new Map();                         // id → { buf, type, at } — 최근 악보 몇 개는 메모리에 (church-app 의 memory:true)
const BYTES_MAX = 24, BYTES_ONE_MAX = 30 * 1024 * 1024, BYTES_TOTAL_MAX = 96 * 1024 * 1024;     // v9.9 — 8개 → 24개 (전체 96MB 안에서) · 한 예배 악보를 모두 기억
let bytesTotal = 0;
function bytesPut(id, rec) {
  if (rec.buf.length > BYTES_ONE_MAX) return;
  const old = BYTES.get(id); if (old) bytesTotal -= old.buf.length;
  BYTES.delete(id); BYTES.set(id, rec); bytesTotal += rec.buf.length;
  while ((BYTES.size > BYTES_MAX || bytesTotal > BYTES_TOTAL_MAX) && BYTES.size > 1) { const k = BYTES.keys().next().value; bytesTotal -= BYTES.get(k).buf.length; BYTES.delete(k); }
}
/* v9.9 — 같은 악보를 여럿이 동시에 열어도 드라이브에서는 한 번만 · 라이브 악보 화면을 열 때 이 예배의 악보를 둘씩 나란히 미리 받아 둠 */
const BYTES_LOADING = new Map(), WARMING = new Set();
function warmLive(team, ids) {
  try {
    const todo = Array.from(new Set(ids || [])).filter((id) => liveStore.FILE_RE.test(String(id)) && !BYTES.has(id) && !WARMING.has(id)).slice(0, 16);
    if (!todo.length) return;
    todo.forEach((id) => WARMING.add(id));
    (async () => {
      let rows = [];
      try { rows = await sheetsDb.readAll('악보저장소'); } catch (e) { todo.forEach((id) => WARMING.delete(id)); return; }
      let i = 0;
      const lane = async () => {
        while (i < todo.length) {
          const id = todo[i++];
          try { const hit = rows.find((s) => s['팀ID'] === team && s['파일링크'] && liveStore.sheetIdOf(team, s['파일링크']) === id); if (hit) await sheetBytes(id, hit); }
          catch (e) { /* 미리 받기는 덤 */ } finally { WARMING.delete(id); }
        }
      };
      await Promise.all([lane(), lane()]);
    })();
  } catch (e) { /* 덤 */ }
}
async function driveFetch(id, range) {
  const { token } = await serviceAuth().getAccessToken();
  const headers = { Authorization: 'Bearer ' + token };
  if (range) headers.Range = range;
  return fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(id) + '?alt=media&supportsAllDrives=true', { headers });
}
function pipeWeb(res, r, cacheControl) {
  res.status(r.status);
  ['content-type', 'content-length', 'content-range', 'accept-ranges', 'etag', 'last-modified'].forEach((h) => { const v = r.headers.get(h); if (v) res.setHeader(h, v); });
  if (!r.headers.get('accept-ranges')) res.setHeader('accept-ranges', 'bytes');
  res.setHeader('cache-control', cacheControl);
  const { Readable } = require('stream');
  Readable.fromWeb(r.body).on('error', () => res.end()).pipe(res);
}

/** 악보 한 개의 바이트 — 메모리 캐시 → 드라이브 / 외부 주소. 실패하면 { status, msg } 를 던짐 */
async function sheetBytes(id, hit) {
  const cached = BYTES.get(id);
  if (cached) { BYTES.delete(id); BYTES.set(id, cached); return cached; }
  if (BYTES_LOADING.has(id)) return BYTES_LOADING.get(id);
  const p = sheetBytesLoad(id, hit);
  BYTES_LOADING.set(id, p);
  const done = () => { BYTES_LOADING.delete(id); };
  p.then(done, done);
  return p;
}
async function sheetBytesLoad(id, hit) {
  if (r2.enabled()) {                                       // R2 에 있으면 거기서 (옮겨 둔 예전 악보 · 새로 올린 악보). 서버가 받는 쪽(들어오는 트래픽)이라 Render 대역폭에 안 잡힘
    let got = null;
    try { got = await r2.getBuffer(id); } catch (e) { console.error('[R2 악보 읽기 실패]', id, e && e.message); }
    if (got) { const rec = { buf: got.buf, type: got.type }; bytesPut(id, rec); return rec; }
  }
  if (liveStore.appSheetIdOf(hit['파일링크'])) throw Object.assign(new Error('원본 악보를 불러오지 못했습니다.'), { status: 404 });      // R2 에만 있는 악보인데 R2 에서 못 찾음 (드라이브 폴백 없음)
  const driveId = liveStore.driveIdOf(hit['파일링크']);
  const r = driveId ? await driveFetch(driveId) : await fetch(hit['파일링크'], { redirect: 'follow' });
  if (!r.ok || !r.body) throw Object.assign(new Error('원본 악보를 불러오지 못했습니다.'), { status: r.status === 404 ? 404 : 502 });
  const rec = { buf: Buffer.from(await r.arrayBuffer()), type: r.headers.get('content-type') || 'application/octet-stream' };
  bytesPut(id, rec);
  return rec;
}
async function sheetRowFor(req, id) {
  const rows = await sheetsDb.readAll('악보저장소');
  return rows.find((s) => req.ctx.teams.includes(s['팀ID']) && s['파일링크'] && liveStore.sheetIdOf(s['팀ID'], s['파일링크']) === id && inDay(req, s)) || null;
}

router.get('/sheet/:id', fileAccess, async (req, res) => {
  const id = String(req.params.id || '');
  if (!liveStore.FILE_RE.test(id)) return res.status(404).send('not found');
  try {
    const hit = (await sheetRowFor(req, id)) || (await ytForm.mineRowFor(req.ctx, id));      // v9.6 — 나만 보는 악보는 올린 본인만
    if (!hit) return res.status(404).send('not found');
    if (r2.direct()) {                                      // R2_DIRECT=1 — 로그인 · 권한 확인은 여기서 하고, 파일은 브라우저가 R2 에서 바로 받음 (Render 대역폭 0)
      let meta = null;
      try { meta = await r2.head(id); } catch (e) { console.error('[R2 확인 실패 — 서버가 대신 보냄]', id, e && e.message); }
      if (meta) {
        res.set('Cache-Control', 'private, no-store');
        return res.redirect(302, await r2.signedUrl(id, { type: meta.type, name: hit['제목'] }));
      }
    }
    const rec = await sheetBytes(id, hit);
    res.set({ 'Content-Type': rec.type, 'Content-Length': String(rec.buf.length), 'Cache-Control': 'private, max-age=600' });
    res.send(rec.buf);
  } catch (e) {
    console.error('[악보 파일]', id, e && e.message);
    if (!res.headersSent) res.status(e && e.status || 502).send('원본 악보를 불러오지 못했습니다.');
  }
});

/** 패키지 악보에서 한 곡의 페이지만 담은 PDF — /sheet/<악보id>/part?p=3-5,8 (곡별 악보로 저장해 둔 줄을 열 때). PDF 가 아니거나 페이지가 맞지 않으면 원본 그대로 */
const PARTS = new Map(), PARTS_MAX = 40;
router.get('/sheet/:id/part', fileAccess, async (req, res) => {
  const id = String(req.params.id || '');
  if (!liveStore.FILE_RE.test(id)) return res.status(404).send('not found');
  const spec = pageSpec.cleanSpec(req.query.p);
  try {
    const hit = await sheetRowFor(req, id);
    if (!hit) return res.status(404).send('not found');
    const rec = await sheetBytes(id, hit);
    let out = null;
    if (spec && pdfPart.isPdf(rec.buf)) {
      const key = id + '|' + spec + '|' + rec.buf.length;
      out = PARTS.get(key) || null;
      if (!out) {
        out = await pdfPart.extract(rec.buf, spec);
        if (out) { PARTS.set(key, out); while (PARTS.size > PARTS_MAX) PARTS.delete(PARTS.keys().next().value); }
      }
    }
    const name = String(req.query.n || hit['제목'] || '악보').replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 80) || '악보';
    res.set({
      'Content-Type': out ? 'application/pdf' : rec.type, 'Content-Length': String((out || rec.buf).length), 'Cache-Control': 'private, max-age=600',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(name + (out ? ' (' + spec + '페이지)' : ''))}${out || /pdf/i.test(rec.type) ? '.pdf' : ''}`,
    });
    res.send(out || rec.buf);
  } catch (e) {
    console.error('[악보 일부]', id, e && e.message);
    if (!res.headersSent) res.status(e && e.status || 502).send('악보를 불러오지 못했습니다.');
  }
});

/** 드라이브 녹음을 R2 에 복사해 둡니다 ("읽을 때 옮기기") — 같은 파일은 한 번에 하나만, 한 번에 한 파일씩, 너무 큰 파일은 건너뜀 (R2_COPY_MAX_MB, 기본 120) */
const audioCopying = new Set(), audioCopyFailed = new Map();
let audioCopyBusy = false;
const audioCopyQueue = [];
function copyAudioToR2(id) {
  if (audioCopying.has(id)) return;
  const failedAt = audioCopyFailed.get(id);
  if (failedAt && Date.now() - failedAt < 6 * 3600 * 1000) return;        // 안 되는 파일은 6시간 동안 다시 시도하지 않음
  audioCopying.add(id); audioCopyQueue.push(id);
  runAudioCopy();
}
async function runAudioCopy() {
  if (audioCopyBusy) return;
  audioCopyBusy = true;
  const max = Math.max(1, Number(process.env.R2_COPY_MAX_MB) || 120) * 1048576;
  while (audioCopyQueue.length) {
    const id = audioCopyQueue.shift();
    try {
      if (await r2.head(id, 'audio')) continue;                            // 이미 있음
      const r = await driveFetch(id);
      if (!r.ok) throw new Error('드라이브 ' + r.status);
      const len = Number(r.headers.get('content-length')) || 0;
      if (len > max) { audioCopyFailed.set(id, Date.now()); console.log('[녹음 R2 복사] 건너뜀(너무 큼) ' + id + ' ' + (len / 1048576).toFixed(0) + 'MB'); try { r.body && r.body.cancel(); } catch (e) { /* 무시 */ } continue; }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > max) { audioCopyFailed.set(id, Date.now()); continue; }
      await r2.put(id, buf, r.headers.get('content-type') || 'audio/mpeg', 'audio');
      console.log('[녹음 R2 복사] ' + id + ' ' + (buf.length / 1048576).toFixed(1) + 'MB');
    } catch (e) {
      audioCopyFailed.set(id, Date.now());
      console.error('[녹음 R2 복사 실패]', id, e && e.message);
    } finally { audioCopying.delete(id); }
  }
  audioCopyBusy = false;
}

router.get('/audio/:id', fileAccess, async (req, res) => {
  const id = String(req.params.id || '');
  if (!liveStore.FILE_RE.test(id)) return res.status(404).send('not found');
  try {
    const rows = await sheetsDb.readAll('녹음');
    const hit = rows.find((r) => req.ctx.teams.includes(r['팀ID']) && liveStore.audioIdOf(r['링크']) === id && inDay(req, r));
    if (!hit) return res.status(404).send('not found');
    // 공개 보기 쿠키로 팀을 추가한 경우를 제외하고, 실제 로그인 멤버십으로 R2 음원 접근을 확인합니다.
    if (liveStore.appAudioIdOf(hit['링크'])) {
      const memberCtx = req.session ? await teamContext.resolve(req).catch(() => null) : null;
      if ((!memberCtx || !memberCtx.teams.includes(hit['팀ID'])) && !req.dayLink) return res.status(403).send('팀원 로그인이 필요합니다.');
    }
    if (r2.enabled()) {                                     // R2 에 있으면 (새로 올린 녹음 · 옮겨 둔 예전 녹음)
      let meta = null;
      try { meta = await r2.head(id, 'audio'); } catch (e) { console.error('[R2 녹음 확인 실패]', id, e && e.message); }
      if (meta) {
        if (r2.direct() && !req.query.pass && String(req.query.download || '') !== '1') {               // V892 — ?pass=1 (키 바꿔 듣기)은 같은 주소로 전달: R2 로 보내면 브라우저가 Web Audio 소리를 막음 · R2_DIRECT=1 — 권한 확인은 여기서, 파일은 브라우저가 R2 에서 바로 (Render 대역폭 0)
          res.set('Cache-Control', 'private, no-store');
          return res.redirect(302, await r2.signedUrl(id, { type: meta.type, name: hit['제목'], kind: 'audio' }));
        }
        const s = await r2.getStream(id, 'audio', req.headers.range);       // 아니면 서버가 R2 에서 받아 그대로 (Range 지원)
        if (s && s.status === 416) return res.status(416).end();
        if (s) {
          if (String(req.query.download || '') === '1') {
            const name = String(hit['제목'] || '녹음').replace(/[\\/:*?\"<>|\r\n]+/g, ' ').trim().slice(0, 80) || '녹음';
            const ext = /mpeg|mp3/i.test(s.type) ? '.mp3' : /wav/i.test(s.type) ? '.wav' : /mp4|m4a/i.test(s.type) ? '.m4a' : '';
            res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name + ext)}`);
          } else res.set('Content-Disposition', 'inline');
          res.status(s.partial ? 206 : 200);
          res.set({ 'Content-Type': s.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' });
          if (s.length != null) res.set('Content-Length', String(s.length));
          if (s.range) res.set('Content-Range', s.range);
          if (s.etag) res.set('ETag', s.etag);
          s.body.on('error', () => res.end()); res.on('close', () => { try { s.body.destroy(); } catch (e) { /* 이미 닫힘 */ } });
          return s.body.pipe(res);
        }
      }
    }
    if (liveStore.appAudioIdOf(hit['링크'])) return res.status(404).send('not found');      // R2 에만 있는 녹음인데 못 찾음 (드라이브 폴백 없음)
    const r = await driveFetch(id, req.headers.range);
    if (!r.ok && r.status !== 206) return res.status(r.status).send('drive error');
    if (String(req.query.download || '') === '1') res.set('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(String(hit['제목'] || '녹음').slice(0, 80) + '.mp3')}`);
    if (r2.enabled() && r2.handles('음원')) copyAudioToR2(id);         // 처음 열린 드라이브 녹음 — 뒤에서 R2 에 복사 → 다음부터는 R2 에서 (R2_DIRECT=1 이면 서버를 안 거침)
    pipeWeb(res, r, 'private, max-age=3600');
  } catch (e) {
    console.error('[녹음 파일]', id, e && e.message);
    if (!res.headersSent) res.status(500).send('error');
  }
});

/* ================================================================ /api/* (church-app 의 callServer 약속) */
function timerRoute(kind) {
  return (req, res) => {
    const args = Array.isArray(req.body && req.body.args) ? req.body.args : [];
    res.set('Cache-Control', 'no-store');
    if (!rt) return res.json({ ok: false, error: '실시간 서버가 준비되지 않았습니다.' });
    try { res.json(rt.timerHttp(kind, args)); } catch (e) {
      console.error('[worshipTimer]', kind, e && e.message);
      res.json({ ok: false, error: (e && e.message) || '처리하지 못했습니다.' });
    }
  };
}
router.post('/api/worshipTimerGet', timerRoute('get'));
router.post('/api/worshipTimerCmd', timerRoute('cmd'));

const splitChains = new Map();
function serialSplit(key, fn) {
  const prev = splitChains.get(key) || Promise.resolve();
  const job = prev.catch(() => {}).then(fn);
  splitChains.set(key, job);
  return job.finally(() => { if (splitChains.get(key) === job) splitChains.delete(key); });
}

const HARM_OWNER = '#화음';
const HARM_MAX = liveStore._internals.CHUNK * 10;   // 40만 글자
function harmClean(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('화음 형식이 올바르지 않습니다.');
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const ov = obj(data.ov);
  const out = { pages: obj(data.pages), ov: { alto: obj(ov.alto), tenor: obj(ov.tenor) }, use: obj(data.use), orig: String(data.orig || 'auto').slice(0, 12) };
  if (JSON.stringify(out).length > HARM_MAX) throw new Error('화음 자료가 너무 큽니다. 쓰지 않는 페이지의 분석을 지운 뒤 다시 저장해주세요.');
  return out;
}

const FNS = {
  /** 필기 읽기 → { team, mine, me, canEdit } (mineOnly 면 team: null — 실시간 서버에서 따로 받음) */
  async worshipAnnoLoad(u, file, scope, mineOnly) {
    await liveStore.loadAnnos();
    return { team: mineOnly ? null : liveStore.readLayer(u.team, file, scope, '*'), mine: liveStore.readLayer(u.team, file, scope, u.name), me: u.name, canEdit: !!u.canEdit };
  },
  /** 나만 보기 필기 저장 */
  async worshipAnnoSaveMine(u, file, scope, items) {
    if (!Array.isArray(items)) throw new Error('필기 형식이 올바르지 않습니다.');
    if (JSON.stringify(items).length > liveStore._internals.CHUNK * 4) throw new Error('필기가 너무 많습니다. 일부를 지운 뒤 저장해주세요.');
    await liveStore.loadAnnos();
    liveStore.writeLayer(u.team, file, scope, u.name, items, u.name);
    return { ok: true, n: items.length };
  },
  /** 2026-10-31 — 다른 분이 팀으로 쓴 필기를 그분의 「나만 보기」로 (팀장 · 인도자만). 더하기만 — 팀 층에서 빼는 것은 화면이 실시간으로 */
  async worshipAnnoGiveMine(u, file, scope, author, items) {
    if (!u.canEdit) throw new Error('다른 분 필기는 팀장 · 인도자만 그분만 보이게 할 수 있습니다.');
    author = String(author || '').trim();
    if (!author || author === '*' || author.charAt(0) === '#') throw new Error('필기를 쓴 사람을 알 수 없습니다.');
    if (!Array.isArray(items)) throw new Error('필기 형식이 올바르지 않습니다.');
    items = items.filter((it) => it && typeof it === 'object' && it.id && String(it.by || '').trim() === author);
    if (!items.length) return { ok: true, n: 0 };
    await liveStore.loadAnnos();
    const cur = liveStore.readLayer(u.team, file, scope, author).slice(), have = new Set(cur.map((it) => it && it.id));
    items.forEach((it) => { if (!have.has(it.id)) cur.push(it); });
    if (JSON.stringify(cur).length > liveStore._internals.CHUNK * 4) throw new Error('그분의 나만 보기 필기가 너무 많아 옮기지 못했습니다.');
    liveStore.writeLayer(u.team, file, scope, author, cur, u.name);
    return { ok: true, n: items.length };
  },
  /** 연습 화면을 열 때 — 팀 설정 · 내 설정 · 최신 곡 목록 */
  async worshipCfgLoad(u, room) {
    const [team, mine, songs] = await Promise.all([liveStore.cfgRead(u.team, room, '*'), liveStore.cfgRead(u.team, room, u.name), liveStore.songsOf(u.team, room)]);
    return { team, mine, songs, me: u.name, canEdit: !!u.canEdit };
  },
  /** 설정 하나 저장 — team 층은 팀 모두에게 실시간 전달 */
  async worshipCfgSave(u, room, layer, kind, key, value, cid) {
    kind = String(kind || '');
    layer = layer === 'mine' ? 'mine' : 'team';
    if (layer === 'team') {
      if (!u.canEdit) throw new Error('팀 전체에 공유되는 설정은 팀장 · 인도자만 바꿀 수 있습니다. ("나만 보기" 를 켜면 내 설정으로 저장됩니다)');
      if (kind === 'song') throw new Error('곡 정보는 "곡 정보 저장" 으로 바꿔주세요.');
      if (kind === 'follow') throw new Error('따라가기 설정은 나만 저장할 수 있습니다.');
    }
    const clean = await liveStore.cfgSave(u.team, room, layer === 'team' ? '*' : u.name, kind, key, value, u.name);
    key = liveStore._internals.cfgKey(kind, key);
    if (layer === 'team' && rt) rt.broadcast(room, 'cfg', { kind, key, value: clean, by: u.name, cid: String(cid || '').slice(0, 40), layer: 'team' }, u.team);
    return { ok: true, layer, kind, key, value: clean, by: u.name };
  },
  /** 라이브 악보에서 정한 "페이지 ↔ 곡" 을 곡별 악보로 저장 — byIdx = { '곡 번호(0부터)': [페이지, 페이지, …] }.
   *  이 예배의 그 악보 파일(패키지)을 곡마다 "곡ID + 페이지 범위" 줄로 저장해 두면, 콘티 · 라이브러리에서 곡 악보로 쓰이고
   *  다른 주 콘티로 곡을 가져올 때 페이지 범위도 함께 따라가며 라이브 악보에서 페이지 ↔ 곡이 자동으로 연결됩니다. 다시 저장하면 이전 저장을 바꿔 놓습니다. */
  async worshipSheetSplit(u, room, fileId, byIdx) {
    if (!u.canEdit) throw new Error('곡별 악보 저장은 팀장 · 인도자만 할 수 있습니다.');
    const scope = liveStore.scopeOfRoom(room);
    fileId = String(fileId || '').trim();
    if (!fileId || !byIdx || typeof byIdx !== 'object') throw new Error('저장할 내용이 없습니다.');
    return serialSplit(u.team + '\u0001' + room, async () => {
      const [songRows, sheetRows] = await Promise.all([sheetsDb.readAll('찬양콘티', { fresh: true }), sheetsDb.readAll('악보저장소', { fresh: true })]);
      const { conti, fin, closing } = liveStore.orderedSongs(songRows, u.team, scope);
      const ordered = conti.concat(fin).concat(closing);
      const here = sheetRows.filter((r) => r['팀ID'] === u.team && liveStore.inScope(r, scope) && r['파일링크'] && liveStore.sheetIdOf(u.team, r['파일링크']) === fileId);
      const src = here.find((r) => !String(r['쪽'] || '').trim()) || here[0];
      if (!src) throw new Error('이 예배에서 그 악보를 찾지 못했습니다. 화면을 새로 열어주세요.');
      const plan = [];
      Object.keys(byIdx).forEach((k) => {
        const i = Number(k), row = Number.isInteger(i) ? ordered[i] : null, pages = pageSpec.cleanPages(byIdx[k]);
        if (row && pages.length) plan.push({ i, row, pages, spec: pageSpec.pagesToSpec(pages) });
      });
      if (!plan.length) throw new Error('곡에 연결된 페이지가 없습니다. 먼저 "이 페이지부터 곡 선택" 으로 페이지를 곡에 연결해주세요.');
      plan.sort((a, b) => a.i - b.i);
      // 이 파일의 이전 곡별 저장(페이지 있는 줄)은 지우고 새로
      const olds = here.filter((r) => String(r['쪽'] || '').trim()).sort((a, b) => b.__row - a.__row);
      for (const r of olds) await sheetsDb.deleteRow('악보저장소', r.__row);
      const base = Date.now().toString(36);
      for (let n = 0; n < plan.length; n++) {
        const p = plan[n];
        await sheetsDb.appendRow('악보저장소', {
          'ID': 'F' + base + n + Math.random().toString(36).slice(2, 4), '팀ID': u.team, '날짜': src['날짜'] || '', '행사ID': src['행사ID'] || '', '제목': String(src['제목'] || '악보'),
          '파일링크': src['파일링크'], '올린사람': u.name, '올린시각': new Date().toISOString(), '곡ID': p.row['ID'],
          'Key': String(p.row['Key'] || ''), 'BPM': String(p.row['BPM'] || ''), '인도자': '', '쪽수': p.pages.length, '메모': '', '저장소날짜': '', '쪽': p.spec,
        });
      }
      songsChanged(u.team, scope, 'saveSheetSplit');
      return { ok: true, replaced: olds.length, songs: plan.map((p) => ({ title: String(p.row['제목'] || ''), pages: p.spec })) };
    });
  },
  async worshipSongsOf(u, room) { return { songs: await liveStore.songsOf(u.team, room) }; },
  /** 2026-11 Ark — 라이브 악보 메시지 (찬양팀 전체 · 방송팀 · 나). 방송팀 앞 메시지는 방송팀 화면에도 요청 카드로 */
  async liveMsgSend(u, room, msg) {
    return liveMsg.send(u, room, msg, {
      live: (r, item) => { if (rt) rt.broadcast(r, 'livemsg', item, u.team); },
      stage: (r, m) => { if (rt && rt.stageMsg) rt.stageMsg(r, u.team, m); },
    });
  },
  async liveMsgList(u, room) { return liveMsg.list(u, room); },
  /** v9.6 — 유튜브 송폼 태그 (팀 · 영상마다 · 팀원 누구나 저장) */
  async worshipYtFormGet(u, vid) { return ytForm.get(u.team, vid); },
  async worshipYtFormSave(u, vid, title, tags, baseAt) { return ytForm.save(u.team, u.name, vid, title, tags, baseAt); },
  /** v9.6 — 라이브 악보 "나만 보는 악보" (올린 본인에게만) */
  async worshipMySheets(u, room) { return ytForm.mySheets(u, room); },
  async worshipMySheetAdd(u, room, fileName, dataUrl) { return ytForm.mySheetAdd(u, room, fileName, dataUrl); },
  async worshipMySheetDel(u, room, fileId) { return ytForm.mySheetDel(u, room, fileId); },
  /** 예배 중에 악보를 올리거나 지웠을 때 — 열린 라이브 악보(악보 목록) · 방송팀 화면(곡별 악보)이 다시 받아 감 (songs:changed 알림 뒤) */
  async worshipLiveSheets(u, room) {
    const scope = liveStore.scopeOfRoom(String(room || ''));
    const [d, st] = await Promise.all([liveData(u.team, scope, '', { ins: u.ro || u.gday ? [] : await insSheets.mineOf(u.team, scope, u.name) }), stageSongs(u.team, scope)]);
    return { sheets: d.sheets, stage: st };
  },
  /** V865 — 화음 탭 팀 공유: 악보 파일마다 한 층(범위 'song' · 소유 '#화음')에 { data, at, by } (church-app worship2.js 와 같은 약속) */
  async worshipHarmLoad(u, file) {
    await liveStore.loadAnnos();
    const it = liveStore.readLayer(u.team, file, 'song', HARM_OWNER)[0] || null;
    return { data: it ? it.data : null, at: it ? it.at : 0, by: it ? it.by : '', canEdit: !!u.canEdit };
  },
  async worshipHarmSave(u, file, data) {
    if (!u.canEdit) throw new Error('팀 화음 저장은 팀장 · 인도자만 할 수 있습니다. (여기서 고친 것은 이 기기에만 저장됩니다)');
    const clean = harmClean(data);
    await liveStore.loadAnnos();
    const at = Date.now();
    liveStore.writeLayer(u.team, file, 'song', HARM_OWNER, [{ data: clean, at, by: u.name }], u.name);
    return { ok: true, at, by: u.name };
  },
  /** 곡 정보(BPM · 송폼 · 유튜브 링크) 일부만 고치기 — 예배콘티의 그 곡 줄이 바뀝니다. 팀 모두에게 실시간 전달 */
  async worshipSongPatch(u, room, kind, seq, patch, cid) {
    if (!u.canEdit) throw new Error('곡 정보는 팀장 · 인도자만 바꿀 수 있습니다.');
    const r = await liveStore.songPatch(u.team, room, kind, seq, patch);
    // 라이브 악보에서 고친 것도 콘티 변경기록에 (예전엔 남지 않아서 송폼이 언제 · 누가 바꿨는지 알 수 없었어요)
    try {
      const { before, after, scope } = r.song; delete r.song.before; delete r.song.after; delete r.song.scope;
      if (after['구분'] !== '폐회송') contiLog.log(contiLog.editEntries(u.team, u.name, scope, before, after, { data: { via: '라이브 악보' } })).catch(() => {});
    } catch (e) { console.error('[라이브 곡 정보 기록 실패]', e && e.message); }
    if (rt) rt.broadcast(room, 'song', { kind: r.song.kind, seq: r.song.seq, title: r.song.title, patch: r.patch, by: u.name, cid: String(cid || '').slice(0, 40) }, u.team);
    pdfTouch(u.team, room);
    sheetHeaders.queue(u.team, liveStore.scopeOfRoom(room), songsChanged);   // BPM · 송폼이 바뀌면 머리말 악보도 뒤에서 새로 (끝나면 열린 화면에 알림)
    return { ok: true, song: r.song, patch: r.patch, by: u.name };
  },
};

/* ================================================================ v12 악보 화질 보정
 * 브라우저(public/worship/sheetfix.js)가 사진 · 스캔 악보를 보정한 PDF 를 보내면 새 파일로 올리고, 이 파일을 쓰는 악보저장소 줄을 모두 새 링크로,
 * 필기(팀 · 사람마다 · 화음)는 새 파일로 복사합니다 — 쪽 수 · 쪽 모양이 같아서 0~1 비율 필기가 그대로 맞습니다.
 * 원본은 지우지 않고 '악보보정' 탭에 남겨 되돌릴 수 있게 합니다. 되돌릴 때도 원본을 새 파일로 다시 올려(옛 ID 를 다시 쓰지 않음) 실시간 필기 캐시가 꼬이지 않게 합니다.
 * 머리말을 단 악보(메모의 헤더 기록)는 곡 정보가 바뀌면 원본에서 다시 만들어져 보정이 사라지므로 받지 않습니다. */
const FIX_TAB = '악보보정';
function fixUser(token) {
  const u = liveAuth.verify(token);
  if (u.ro || u.guest || !u.canEdit) throw new Error('악보 화질 보정은 팀원만 할 수 있어요.');
  return u;
}
async function fixRowsOf(team, fileId) {
  const rows = await sheetsDb.readAll('악보저장소', { fresh: true });
  return rows.filter((r) => r['팀ID'] === team && r['파일링크'] && liveStore.sheetIdOf(team, r['파일링크']) === fileId);
}
async function fixReg(team, fileId) {
  return (await sheetsDb.readAll(FIX_TAB, { fresh: true })).find((r) => r['팀ID'] === team && r['새파일'] === fileId) || null;
}
async function pdfPageCount(buf) {
  if (buf.slice(0, 5).toString('latin1') !== '%PDF-') return 1;                         // 사진 악보 = 한 쪽
  const { PDFDocument } = require('pdf-lib');
  return (await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false })).getPageCount();
}
function fixNotify(team, rows) {
  const seen = new Set();
  rows.forEach((r) => { const sc = r['행사ID'] ? { event: r['행사ID'] } : { date: r['날짜'] }, k = JSON.stringify(sc); if (seen.has(k)) return; seen.add(k); songsChanged(team, sc, 'saveSheetSplit'); });
}
function fixFlushAnno() { try { if (rt) rt.flushAll(); } catch (e) { console.error('[필기 먼저 저장 실패]', e && e.message); } }
const fixFail = (res, e) => { if (!(e && e.message && /[가-힣]/.test(e.message))) console.error('[악보 화질 보정]', e); res.status(400).json({ ok: false, msg: (e && e.message && /[가-힣]/.test(e.message)) ? e.message : '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.' }); };

router.post('/live/sheetfix/info', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const b = req.body || {}, u = fixUser(b.token), file = String(b.file || '').trim();
    const rows = await fixRowsOf(u.team, file);
    if (!rows.length) throw new Error('이 악보를 찾지 못했어요. 악보를 다시 열어 주세요.');
    const reg = await fixReg(u.team, file);
    const headed = !reg && rows.some((r) => { const h = sheetHeaders.parse(r); return !!(h && h.header); });
    res.json({ ok: true, fixed: !!reg, headed });
  } catch (e) { fixFail(res, e); }
});
router.post('/live/sheetfix', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const b = req.body || {}, u = fixUser(b.token), file = String(b.file || '').trim();
    const rows = await fixRowsOf(u.team, file);
    if (!rows.length) throw new Error('이 악보를 찾지 못했어요. 악보를 다시 열어 주세요.');
    if (await fixReg(u.team, file)) throw new Error('이미 화질 보정을 한 악보예요. 원본으로 되돌린 뒤 다시 해 주세요.');
    if (rows.some((r) => { const h = sheetHeaders.parse(r); return !!(h && h.header); })) throw new Error('머리말을 단 악보는 먼저 「자르기·헤더」에서 원본으로 되돌린 뒤 보정하고, 머리말을 다시 달아 주세요.');
    const out = Buffer.from(String(b.pdf || ''), 'base64');
    if (out.length < 100 || out.slice(0, 5).toString('latin1') !== '%PDF-') throw new Error('보정한 파일이 PDF 가 아니에요. 다시 해 주세요.');
    if (out.length > 20 * 1024 * 1024) throw new Error('보정한 파일이 20MB 를 넘어요. 곡별로 나눈 뒤 보정해 주세요.');
    const cur = await sheetBytes(file, rows[0]);
    const [nNew, nOld] = await Promise.all([pdfPageCount(out), pdfPageCount(cur.buf)]);
    if (nNew !== nOld) throw new Error(`보정한 파일의 쪽 수(${nNew})가 원본(${nOld})과 달라요. 다시 해 주세요.`);
    const oldLink = rows[0]['파일링크'];
    const link = await sheetHeaders.uploadPdf(rows[0]['제목'] || '악보', out);
    const newId = liveStore.sheetIdOf(u.team, link);
    fixFlushAnno(); await liveStore.loadAnnos();
    liveStore.copyAnnos(u.team, file, newId);                                     // 쪽 모양이 같으니 필기 · 화음 그대로
    const memo = rows.map((r) => { const h = sheetHeaders.parse(r); return { row: r.__row, memo: h ? String(r['메모'] || '') : null }; });
    await sheetsDb.appendRow(FIX_TAB, { 'ID': require('crypto').randomBytes(6).toString('hex'), '팀ID': u.team, '새파일': newId, '원래링크': oldLink, '줄': JSON.stringify(memo), '보정시각': new Date().toISOString(), '보정자': u.name });
    const cells = [];
    rows.forEach((r) => {
      cells.push({ row: r.__row, header: '파일링크', value: link });
      if (sheetHeaders.parse(r)) cells.push({ row: r.__row, header: '메모', value: '' });   // 자르기 · 나누기 기록 → 이제 보정한 파일이 원본 (되돌리면 다시 살아남)
    });
    await sheetsDb.updateCells('악보저장소', cells);
    fixNotify(u.team, rows);
    res.json({ ok: true, fileId: newId, pages: nNew });
  } catch (e) { fixFail(res, e); }
});
router.post('/live/sheetfix/revert', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const b = req.body || {}, u = fixUser(b.token), file = String(b.file || '').trim();
    const reg = await fixReg(u.team, file);
    if (!reg) throw new Error('화질 보정을 한 악보가 아니에요.');
    const rows = await fixRowsOf(u.team, file);
    let buf = await require('../lib/fileBytes').get(reg['원래링크']);
    if (!buf) throw new Error('원본 악보를 불러오지 못했어요. 잠시 뒤 다시 해 주세요.');
    if (buf.slice(0, 5).toString('latin1') !== '%PDF-') buf = Buffer.from(await require('../lib/sheetSearch').imagesToPdf([buf]));
    const link = await sheetHeaders.uploadPdf((rows[0] && rows[0]['제목']) || '악보', buf);
    const newId = liveStore.sheetIdOf(u.team, link);
    fixFlushAnno(); await liveStore.loadAnnos();
    liveStore.copyAnnos(u.team, file, newId);
    let memo = []; try { memo = JSON.parse(reg['줄'] || '[]'); } catch (e) { memo = []; }
    const cells = [];
    rows.forEach((r) => {
      cells.push({ row: r.__row, header: '파일링크', value: link });
      const m = memo.find((x) => x && x.row === r.__row);
      if (m && m.memo) cells.push({ row: r.__row, header: '메모', value: m.memo });
    });
    if (cells.length) await sheetsDb.updateCells('악보저장소', cells);
    await sheetsDb.deleteRow(FIX_TAB, reg.__row);
    fixNotify(u.team, rows);
    res.json({ ok: true, fileId: newId });
  } catch (e) { fixFail(res, e); }
});

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** V873 — 라이브 악보 Claude AI: 정해진 계정만 (lib/claudeAi.js 가 토큰의 이메일 · 이름으로 확인) — 키는 서버 환경 변수에만 */
const claudeAi = require('../lib/claudeAi');
/* V1310 — 라이브 악보 사용 기록: 화면이 30초마다 보내는 "보는 중" 신호 · 앱 관리자만 보는 기록 (lib/liveUsageStore.js) */
const liveUsage = require('../lib/liveUsageStore');
router.post('/api/liveUsageBeat', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const args = Array.isArray(req.body && req.body.args) ? req.body.args : [];
  try { res.json({ ok: true, result: await liveUsage.beat(args[0], args[1]) }); }
  catch (e) { res.json({ ok: false, error: (e && e.message) || String(e) }); }
});
router.post('/api/liveUsageList', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const args = Array.isArray(req.body && req.body.args) ? req.body.args : [];
  try { res.json({ ok: true, result: await liveUsage.list(args[0], args[1]) }); }
  catch (e) { if (!(e && e.message && /[가-힣]/.test(e.message))) console.error('[liveUsageList]', e); res.json({ ok: false, error: (e && e.message) || String(e) }); }
});
router.post('/api/worshipClaude', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const args = Array.isArray(req.body && req.body.args) ? req.body.args : [];
  try {
    const u = liveAuth.verify(args[0]);
    res.json({ ok: true, result: await claudeAi.run(u, String(args[1] || ''), args[2] && typeof args[2] === 'object' ? args[2] : {}) });
  } catch (e) {
    if (!(e && e.message && /[가-힣]/.test(e.message))) console.error('[worshipClaude]', e);
    res.json({ ok: false, error: (e && e.message) || String(e) });
  }
});
router.post('/api/:fn', async (req, res) => {
  const fn = req.params.fn;
  const args = Array.isArray(req.body && req.body.args) ? req.body.args : [];
  res.set('Cache-Control', 'no-store');
  // 라이브 악보(FNS) + 스케줄표 · 라이브러리(lib/hubApi.js) — 둘 다 church-app callServer 약속
  const table = own(FNS, fn) ? FNS : (own(hubApi.FNS, fn) ? hubApi.FNS : null);
  if (!table) return res.json({ ok: false, error: '알 수 없는 요청입니다: ' + fn });
  try {
    const u = liveAuth.verify(args[0]);
    const rest = args.slice(1);
    if (u.ro) {                                           // 방송팀 보기 링크 — 그 예배의 악보 · 필기 · 곡 정보 읽기만
      const RO_OK = { worshipAnnoLoad: -1, worshipCfgLoad: 0, worshipSongsOf: 0, worshipHarmLoad: -1, worshipLiveSheets: 0, worshipYtFormGet: -1, liveMsgList: 0 };
      if (!own(RO_OK, fn)) throw new Error('방송팀 보기 링크는 읽기 전용입니다.');
      if (RO_OK[fn] >= 0 && String(rest[RO_OK[fn]] || '') !== u.room) throw new Error('이 링크로는 해당 예배의 라이브 악보만 볼 수 있습니다.');
    }
    if (u.guest) {                                        // 객원 멤버 — 서는 날의 라이브 악보 · 필기 · 설정과 스케줄 보기만
      await guestAccess.ensure(u);
      const ROOM_AT = { worshipAnnoLoad: 1, worshipAnnoSaveMine: 1, worshipCfgLoad: 0, worshipCfgSave: 0, worshipSongsOf: 0, worshipLiveSheets: 0, worshipSongPatch: 0, worshipSheetSplit: 0 };
      if (own(ROOM_AT, fn)) { if (!guestAccess.roomOk(u, rest[ROOM_AT[fn]])) throw new Error('객원 멤버는 스케줄에 서는 날만 열 수 있습니다.'); }
      else if (!['worshipSchedule', 'setMyUnavailableMany', 'removeMyUnavailable', 'worshipHarmLoad', 'worshipYtFormGet'].includes(fn)) throw new Error('객원 멤버는 쓸 수 없는 기능입니다.');
    }
    if (fn === 'worshipRepoSongUse') rest.length = 4, rest.push((team, sc) => songsChanged(team, sc, 'saveWorshipSongs'));   // 콘티에 곡을 넣으면 열린 라이브 악보에 알림
    const result = await table[fn](u, ...rest);
    res.json({ ok: true, result });
  } catch (e) {
    if (!(e && e.message && /[가-힣]/.test(e.message))) console.error('[' + fn + ']', e);
    res.json({ ok: false, error: (e && e.message) || String(e) });
  }
});

/** 악보 PDF 자동 저장 (lib/pkgAuto.js) — 라이브 악보 · 콘티가 저장될 때마다 그 콘티의 2시간 시계를 다시 0으로 */
let pdfAuto = null;
function pdfTouch(team, room) { try { if (pdfAuto && team && room) pdfAuto.touch(String(team).trim() + '|' + String(room).replace(/~.*$/, '')); } catch (e) { /* 덤 */ } }

/** 예배콘티에서 곡을 저장 · 삭제하면 열려 있는 라이브 악보가 곡 목록을 다시 받도록 (church-app 의 songs:changed) */
function songsChanged(team, scope, fn) {
  pdfTouch(team, liveStore.roomOf(scope));
  try { if (rt) rt.broadcast(liveStore.roomOf(scope), 'songs:changed', { t: Date.now(), fn: fn || '' }, String(team || '').trim()); } catch (e) { /* 알림은 덤 */ }
}

module.exports = router;
module.exports.setRealtime = setRealtime;
module.exports.setPdfAuto = (a) => { pdfAuto = a; };
module.exports.songsChanged = songsChanged;
module.exports.FNS = FNS;
module.exports.renderLive = renderLive;
module.exports.liveData = liveData;
module.exports.renderStage = renderStage;
module.exports.grantView = grantView;
module.exports.grantDay = grantDay;
module.exports.liveData = liveData;
