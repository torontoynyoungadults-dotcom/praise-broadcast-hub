/**
 * 예배콘티 — church-app의 예배콘티를 가져오되:
 *  - "이주의 말씀"(성경구절) 기능은 뺌
 *  - "가사도구"는 뺌
 *  - 녹음은 유지하지만 드라이브 폴더 자동 스캔/자동링크는 빼고, 직접 업로드 또는 링크 입력으로 대체
 *  - church-app처럼 "주일 편성"(이번 주 포지션 배정)도 콘티 화면 안에 바로 둠 (더 상세한 여러 주 보기·
 *    "안 되는 날"은 스케줄표 화면에 — 같은 찬양편성 시트를 함께 씀)
 * 로그인 없이 보는 공개 링크(팀+주차 단위, 읽기 전용)도 이 파일에서 함께 처리합니다.
 */
const express = require('express');
const upload = require('../lib/upload');
const { prefixOf } = require('../lib/prefix');
const sheetsDb = require('../lib/sheetsDb');
const driveStore = require('../lib/driveStore');
const pageShell = require('../lib/pageShell');
const dateHead = require('../lib/dateHead');
const teamContext = require('../lib/teamContext');
const week = require('../lib/weekUtil');
const spa = require('../lib/spa');
const avatar = require('../lib/avatar');
const honorific = require('../lib/honorific');
const nas = require('../lib/nas');
const shortNames = require('../lib/shortName');
const guestGate = require('../lib/guestGate');
const guestAccess = require('../lib/guestAccess');
const { POSITION_GROUPS, POSITION_ROWS, ALL_POSITIONS, canonicalPosition } = require('../lib/positions');
const { orderOf } = require('../lib/songKind');
const { positionIconSvg } = require('../lib/positionIcons');
const rosterPicker = require('../lib/rosterPicker');
const schedLog = require('../lib/scheduleLog');
const contiLog = require('../lib/contiLog');
const afterSermon = require('../lib/afterSermon');
// public/worship/formb.js(church-app)를 그대로 옮긴 파일 — Node에서도 그대로 동작(UMD)하므로 서버 쪽 "보기 좋게" 표시에도 재사용
const YNForm = require('../public/js/formb.js');

const ui = require('../lib/uiIcons');
const posIcons13 = require('../lib/posIcons13');
const prac = require('../lib/practice');
const kakaoLib = require('../lib/kakao');
const youtube = require('../lib/youtube');
const sheetSearch = require('../lib/sheetSearch');
const pkgPdf = require('../lib/pkgPdf');
const pkgWorker = require('../lib/pkgWorker');
const sendPdfFile = require('../lib/sendPdf');
const fileBytes = require('../lib/fileBytes');
const pageSpec = require('../lib/pageSpec');
const sheetHeaders = require('../lib/sheetHeaders');
const pkgDrive = require('../lib/pkgDrive');
const liveStore = require('../lib/liveStore');
const ytForm = require('../lib/ytForm');
const soundSetup = require('../lib/soundSetup');
const guestLink = require('../lib/guestLink');
const guestDayLink = require('../lib/guestDayLink');
const timeSettings = require('../lib/timeSettings');
const recIngest = require('../lib/recIngest');
const closingHymn = require('../lib/closingHymn');
const insSheets = require('../lib/insSheets');
const practiceView = require('../lib/practiceView');
const notify = require('../lib/notify');
const router = express.Router();

/** 곡이 바뀌면 열려 있는 라이브 악보에 알림 (church-app 의 songs:changed) — server.js 가 routes/live.js 의 함수를 넣어 줌 */
let liveNotify = () => {};
function setLiveNotify(fn) { if (typeof fn === 'function') liveNotify = fn; }
const esc = pageShell.esc;

async function requireTeam(req, res, next) {
  if (!req.session) return res.redirect('/');
  const ctx = await teamContext.resolve(req);
  if (!ctx) return res.redirect('/logout');
  if (!ctx.teams.length) {
    return spa.send(req, res,
      `${pageShell.hubNav('conti', '')}<div class="ph-card"><p class="ph-sub">아직 소속된 찬양팀이 없어요. 관리자에게 문의해주세요.</p><a class="ph-btn" href="/">← 허브로</a></div>`,
      { title: '예배콘티' },
    );
  }
  req.ctx = ctx;
  next();
}

/** 날짜 모드(보통 주일)인지, 행사 모드(주일 외 찬양 하나에 묶인 완전히 별도 콘티)인지.
 * 행사ID가 있으면 행사 모드 — 같은 날짜라도 주일예배와 콘티·편성·악보·녹음·댓글이 전혀 섞이지 않습니다. */
/** 콘티 변경 기록에 남길 이름 (lib/contiLog.js) */
const whoName = (req) => String((req.ctx && req.ctx.member && req.ctx.member['이름']) || '');
function scopeFrom(b) {
  return { event: String((b && (b.event || b['행사ID'])) || '').trim(), date: week.normalizeDate(b && b.date) };
}
function inScope(row, scope) {
  return scope.event ? row['행사ID'] === scope.event : (row['날짜'] === scope.date && !row['행사ID']);
}
/** 새 행을 만들 때 공통으로 넣는 날짜·행사ID 칸 */
function scopeFields(scope) { return { '날짜': scope.date, '행사ID': scope.event || '' }; }
/** 폼에 넣는 숨은 입력 — date는 항상, event는 행사 모드일 때만 */
function scopeHidden(scope) { return `<input type="hidden" name="date" value="${esc(scope.date)}">${scope.event ? `<input type="hidden" name="event" value="${esc(scope.event)}">` : ''}`; }
/** 이미 저장된 행(r)을 근거로 그 행이 속한 화면으로 돌아가는 숨은 입력 — scope를 몰라도 행 자신의 날짜·행사ID로 충분 */
function rowHidden(r) { return `<input type="hidden" name="date" value="${esc(r['날짜'])}">${r['행사ID'] ? `<input type="hidden" name="event" value="${esc(r['행사ID'])}">` : ''}`; }
function contiUrl(team, scope) {
  const qs = new URLSearchParams({ team });
  if (scope.event) qs.set('event', scope.event); else qs.set('date', scope.date);
  return `/conti?${qs.toString()}`;
}
/** 콘티에 곡이 올라왔다고 팀에 알림 (모아서 한 번 · 실패해도 저장에는 영향 없음) */
function tellSong(req, team, scope, title) {
  try { notify.contiSongAdded(team, scope, title, String(req.ctx.member['이름'] || ''), String(req.ctx.member['이메일'] || '')); } catch (e) { console.error('[콘티 알림 예약 실패]', e && e.message); }
}
/** 한 곡에 악보가 여러 개일 때 순서 — 시트의 줄 순서 (▲▼ 로 바꾸면 줄 내용을 서로 바꿈 · 라이브 악보와 같은 순서) */
const sheetOrder = (a, b) => (a.__row || 0) - (b.__row || 0);
function backTo(req, res, team, scope) {
  const back = String((req.body && req.body.back) || '');
  if (/^\/practice-conti\?[^\s<>"]*$/.test(back)) return spa.redirect(req, res, back);      // 연습 콘티에서 고쳤으면 그 화면으로
  spa.redirect(req, res, contiUrl(team, scope));
}
/** 연습 콘티 화면의 폼에 "돌아올 곳"을 넣어 줌 — 예배 콘티와 같은 폼 · 같은 저장을 그대로 쓰고, 저장 뒤에는 연습 콘티로 */
function withBack(html, back) {
  const hid = `<input type="hidden" name="back" value="${esc(back)}">`;
  return html.replace(/(<form\b[^>]*\bmethod="post"[^>]*>)/g, `$1${hid}`);
}

/* ---------- 주일 편성 (church-app의 "이 주의 편성" — 이번 주 포지션 배정) ---------- */
async function teamRoster(team) {
  const members = await sheetsDb.readAll('회원');
  return members.filter((m) => String(m['소속팀'] || '').split(',').map((s) => s.trim()).includes(team)).map((m) => m['이름']).filter(Boolean);
}

/** 주일 편성 이름 아래 — 마이크 라인 · 인이어 번호 작은 배지 (직접 그린 선 아이콘 + 번호) */
const IO_ICON = {
  mic: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.6" y="1.6" width="4.8" height="8" rx="2.4"/><path d="M3.4 7.6a4.6 4.6 0 0 0 9.2 0M8 12.2v2.4"/></svg>',
  iem: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.2 9.6a3.3 3.3 0 1 1 3.9-3.2c0 1.6-1.4 2-1.4 3.4 0 1.5-1 2.6-2.4 2.6"/><circle cx="6.4" cy="6.5" r="1" class="k"/><path d="M11.6 4.2c.9.9 1.4 2 1.4 3.3s-.5 2.4-1.4 3.3"/></svg>',
};
function ioBadges(parts) {
  if (!parts || !parts.length) return '';
  return `<span class="lu-io">${parts.map((p) => `<span class="lu-b ${p.k}" title="${p.k === 'mic' ? '마이크 라인' : '인이어'} ${esc(p.v)}">${IO_ICON[p.k]}<i>${p.k === 'mic' ? 'MIC' : 'IEM'}</i><b>${esc(p.v)}</b></span>`).join('')}</span>`;
}
function lineupCell(scope, team, posKey, names, roster, infoMap, snd) {
  const rosterObjs = Object.keys(infoMap).map((n) => ({ 이름: n, 역할: infoMap[n].역할, 객원: !!infoMap[n].객원 }));   // 객원은 팀원 선택에서 추천에 안 넣고 따로 모음
  const lead = honorific.isLeadPos(posKey);       // 인도자 칸에 들어간 이름은 누구든(객원 포함) "OOO 목사"
  const isP = (n) => lead || honorific.isPastorRoles((infoMap[n] || {}).역할);       // 목회자: 칩에는 "윤 목사", 그 밖에는 "윤정환 목사"
  const shortOf = shortNames.shortFn(Object.keys(infoMap).filter((n) => !honorific.isPastorRoles((infoMap[n] || {}).역할)));       // 같은 이름이면 조희 · 김희 처럼 성을 붙임
  const chipName = (n) => (isP(n) ? honorific.withTitle(n) : n);       // V13 — 시안처럼 이름 전체       // 목회자 · 인도자는 항상 "윤정환 목사"(줄이지 않음)
  const chip = (n) => `<span class="ph-namechip${roster.indexOf(n.이름) === -1 ? ' guest' : ''}${isP(n.이름) ? ' pastor' : ''}" title="${esc(isP(n.이름) ? honorific.withTitle(n.이름) : n.이름)}">${avatar.avatarHtml(n.이름, infoMap[n.이름] || {}, 'md', { noBadge: true })}<span class="ph-chipname">${esc(chipName(n.이름))}</span>${ioBadges(soundSetup.partsFor(snd, posKey, n.이름))}</span>`;
  const chips = names.length ? names.map(chip).join('') : '<span class="ph-namechip none"><span class="ph-dash">—</span></span>';
  const assignedRows = names.map((n) => `<div class="ph-assignedrow">${avatar.avatarHtml(n.이름, infoMap[n.이름] || {}, 'sm', { noBadge: true })}<span>${esc(isP(n.이름) ? honorific.withTitle(n.이름) : n.이름)}</span>
      <form method="post" action="/conti/lineup/unassign">
        <input type="hidden" name="__row" value="${n.__row}"><input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}
        <button type="submit" aria-label="빼기">${ui.icon('close')} 빼기</button>
      </form></div>`).join('');
  return `<details class="ph-poscell">
    <summary class="ph-possummary">
      <span class="ph-pos-head"><span class="ph-posicon">${posIcons13.icon(posKey)}</span><span class="ph-poslabel">${esc(({ 인도자: '인도', 어쿠기타: '어쿠' })[posKey] || posKey)}</span></span>
      <span class="ph-posnames">${chips}</span>
    </summary>
    <div class="ph-posbody">
      ${assignedRows ? `<div class="ph-posassigned">${assignedRows}</div>` : ''}
      <form method="post" action="/conti/lineup/assign" class="ph-assignform">
        <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<input type="hidden" name="포지션" value="${esc(posKey)}">
        ${rosterPicker.pickerFields(rosterObjs, posKey)}
        <button type="submit">추가</button>
      </form>
    </div>
  </details>`;
}

/** 이번 주(또는 이 행사)의 포지션 배정(byPos)과 팀 명단(roster) — 주일 편성 카드와 @태그 칩이 함께 씁니다 */
async function weekAssignments(team, scope) {
  const [assignRows, roster, infoMap] = await Promise.all([sheetsDb.readAll('찬양편성'), teamRoster(team), avatar.teamInfoMap(team)]);
  const rows = assignRows.filter((r) => r['팀ID'] === team && inScope(r, scope));
  const byPos = {};
  rows.forEach((r) => { const p = canonicalPosition(r['포지션']); (byPos[p] = byPos[p] || []).push({ 이름: r['이름'], __row: r.__row }); });
  return { byPos, roster, infoMap };
}

async function lineupCard(team, scope, byPos, roster, infoMap, eventName, isAdmin) {
  // 스케줄표의 "카드" 보기와 같은 모양 — 머리(날짜) + 3칸 격자 한 장. 칸을 누르면 그 칸이 한 줄 전체로 펼쳐져 배정 · 해제 (스케줄표 카드보다 글씨 · 사진을 조금 크게)
  // 줄마다 한 묶음 — 싱어 4칸 / 드럼 · 베이스 · 일렉 / 피아노 · 신디 · 어쿠기타 / 음향 · PPT · 방송총괄 (12칸 격자에서 4칸 줄은 3씩, 3칸 줄은 4씩)
  const snd = await soundSetup.get(team).catch(() => null);
  const cells = POSITION_ROWS.filter((row) => !row.includes('음향')).map((row) => row.map((k) => lineupCell(scope, team, k, byPos[k] || [], roster, infoMap, snd).replace('<details class="ph-poscell"', `<details class="ph-poscell lu-w${row.length}"`)).join('')).join('');
  const head = scope.event
    ? `<b>${esc(week.shortKo(scope.date, true))}</b>${eventName ? `<span class="lu-evn">${esc(eventName)}</span>` : ''}`
    : `<b>${esc(week.shortKo(scope.date, true))}</b>`;
  return `<div class="ph-card lu-card">
    <div class="v13-sechead"><h2 class="ph-h2">섬기는 이</h2>${scope.event ? '' : `<a href="/schedule?team=${encodeURIComponent(team)}">스케줄표 ›</a>`}</div>
    <div class="lu${scope.event ? ' ev' : ''}">
      <div class="lu-head">${head}<span class="lu-hint">칸을 누르면 바로 배정해요</span></div>
      <div class="lu-grid">${cells}</div>
      ${(() => { const g = Object.keys(infoMap).filter((n) => infoMap[n].객원 && Object.values(byPos).some((l) => (l || []).some((x) => x.이름 === n))); return g.length ? `<p class="lu-guests">객원 · ${esc(g.join(', '))}</p>` : ''; })()}
    </div>
    <p class="ph-sub" style="margin-top:10px;">${[`<a href="/sound?team=${encodeURIComponent(team)}">마이크 · 인이어 번호 →</a>`, isAdmin ? `<a href="/roster?team=${encodeURIComponent(team)}">팀원관리 →</a>` : '', scope.event ? '' : `<a href="/schedule?team=${encodeURIComponent(team)}">스케줄표에서 여러 주 한눈에 보기 →</a>`].filter(Boolean).join(' · ')}</p>
  </div>`;
}

/* ---------- 주일 외 서는 날(성탄절 · 송구영신예배 · 특별새벽기도 · 부흥회 · 철야기도회 등) ----------
 * 목록 카드·추가/삭제는 이제 별도 메뉴(routes/events.js, "행사" 탭)에서 관리합니다.
 * 여기서는 (1) 콘티 화면에서 "그 행사"(event= 쿼리)의 이름·날짜를 찾고, (2) 어떤 날짜에 행사가
 * 함께 있는지(주일예배 화면에 "행사도 있어요" 안내를 보여주려고) 조회하는 용도로만 씁니다. */
async function specialServices(team) {
  const rows = await sheetsDb.readAll('특별예배');
  return rows.filter((r) => r['팀ID'] === team).sort((a, b) => a['날짜'].localeCompare(b['날짜']));
}

async function specialServiceById(team, id) {
  if (!id) return null;
  const row = await sheetsDb.findOne('특별예배', 'ID', id);
  return (row && row['팀ID'] === team) ? row : null;
}

/* ---------- 조회(읽기) 공통 — 로그인 화면과 공개 화면이 함께 씁니다 ---------- */
async function loadWeek(team, scope) {
  await honorific.prime(team);                                            // 목사 호칭(댓글 · 올린 사람)을 위해
  const [songs, sheets, recs, comments] = await Promise.all([
    sheetsDb.readAll('찬양콘티'),
    sheetsDb.readAll('악보저장소'),
    sheetsDb.readAll('녹음'),
    sheetsDb.readAll('콘티댓글'),
  ]);
  const mine = (rows) => rows.filter((r) => r['팀ID'] === team && inScope(r, scope));
  const list = mine(songs);
  const order = (a, b) => Number(a['순서'] || 0) - Number(b['순서'] || 0);
  return {
    conti: list.filter((r) => r['구분'] !== '결단' && r['구분'] !== '폐회송').sort(order),
    final: list.filter((r) => r['구분'] === '결단').sort(order),
    closing: list.filter((r) => r['구분'] === '폐회송').sort(order),
    after: await afterSermon.get(team, scope),                             // 설교 후 찬양 안내 (기본: 찬송가 · 기도 반주는 마지막 곡)
    sheets: mine(sheets),
    recs: mine(recs),
    // 다른 날짜에 올린 참고 음원(MP3) — 제목이 똑같은 곡이면 여기서도 들음 (라이브 악보와 같은 규칙, 최근 것부터)
    pastRefs: recs.filter((r) => r['팀ID'] === team && r['구분'] === '참고' && !inScope(r, scope)).sort((a, b) => String(b['날짜'] || '').localeCompare(String(a['날짜'] || ''))),
    comments: mine(comments).sort((a, b) => String(a['작성시각']).localeCompare(String(b['작성시각']))),
  };
}

/** 악기별 악보 — 기본 악보를 앞에, 내 악기가 아닌 것은 _other 표시 (「콘티 고치기」 때만 보임) */
async function markOther(w, team, scope, name) {
  if (!w.sheets.some((f) => insSheets.of(f))) return;
  const ins = await insSheets.mineOf(team, scope, name);
  w.sheets = w.sheets.filter((f) => !insSheets.of(f)).concat(w.sheets.filter((f) => insSheets.of(f)).map((f) => (insSheets.sees(f, ins) ? f : Object.assign({}, f, { _other: 1 }))));
}

/** 폐회송 — "관리"에서 정해 둔 기본값을 이번 주 콘티에 아직 없으면 자동으로 넣어 둡니다.
 *  한 번 들어간 뒤로는(이미 있으면) 다시 넣지 않아서, 그 주만 따로 고쳐도(또는 1년에 한 번 바뀌어도) 다음 주엔 다시 기본값으로 돌아옵니다.
 *  주일 외 찬양(행사)은 순서가 달라질 수 있어 자동으로 넣지 않습니다. */
/** 폐회송 참고 음원을 그 주 녹음 탭에 (이미 같은 링크가 있으면 건너뜀). 참고 음원은 제목으로 곡을 찾으니 제목 = 폐회송 제목 */
/** 참고 음원 이름 — 한 곡에 여러 개(원곡 · Inst)일 때 구분되게 「곡 제목 · Inst」 (앞은 늘 곡 제목 — 곡과 잇는 규칙이 제목이라). name = 파일 이름이나 적은 이름 */
function trackTitle(song, name) {
  const t = String(song || '').trim(), raw = String(name || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || !raw || raw === '참고 음원' || refNorm(raw) === refNorm(t)) return t;
  const k = /(^|[^a-z])inst(rumental)?([^a-z]|$)|반주/i.test(raw) ? 'Inst' : /(^|[^a-z])mr([^a-z]|$)/i.test(raw) ? 'MR' : '';
  if (k) return t + ' · ' + k;
  const rest = (raw.toLowerCase().startsWith(t.toLowerCase()) ? raw.slice(t.length) : raw).replace(/^[\s·\-(\[]+|[\s·\-)\]]+$/g, '');
  return rest ? (t + ' · ' + rest.slice(0, 40)).slice(0, 120) : t;
}
const trackSong = (title) => String(title || '').split(' · ')[0];
async function addClosingAudio(team, scope, title, list) {
  if (!list || !list.length || !title) return 0;
  const have = new Set((await sheetsDb.readAll('녹음', { fresh: true })).filter((r) => r['팀ID'] === team && inScope(r, scope) && r['구분'] === '참고').map((r) => String(r['링크'])));
  let n = 0;
  for (const a of list) {
    if (have.has(a['링크'])) continue;
    await sheetsDb.appendRow('녹음', { 'ID': 'R' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), '팀ID': team, ...scopeFields(scope),
      '구분': '참고', '제목': trackTitle(title, a['제목']), '링크': a['링크'], '올린사람': '관리(폐회송 참고 음원)', '올린시각': new Date().toISOString() });
    n++;
  }
  return n;
}
/** 관리에서 폐회송 MP3 를 올리면 — 그 해에 폐회송이 이미 들어가 있는 오늘 이후 주일들에도 바로 붙임 */
async function backfillClosingAudio(team, year) {
  const today = week.todayStr();
  const rows = (await sheetsDb.readAll('찬양콘티', { fresh: true })).filter((r) => r['팀ID'] === team && r['구분'] === '폐회송' && String(r['날짜'] || '') >= today);
  const def = await closingHymn.get(team, year), list = await closingHymn.getAudio(team, year);
  let n = 0;
  for (const r of rows) {
    const event = String(r['행사ID'] || ''), scope = { event, date: String(r['날짜']) };
    // 주일은 그 해 값을 쓰는 주일만 · 주일 외 찬양(송구영신 등)은 날짜와 상관없이 그 해 곡이 들어가 있으면 (12/31 에 다음 해 곡도 있음)
    if (event ? !def || String(r['제목'] || '') !== def['제목'] : (await closingHymn.resolveYear(team, scope.date)) !== Number(year)) continue;
    n += await addClosingAudio(team, scope, String(r['제목'] || ''), list);
  }
  return n;
}
router.backfillClosingAudio = backfillClosingAudio;

/** 이미 들어가 있는 폐회송인데 관리에서 올린 MP3 가 이 팀 녹음 어디에도 없으면 붙임 (예전에 행사 콘티에는 안 붙던 것도 열 때 채워짐) */
async function healClosingAudio(team, scope, mine) {
  if (!mine.length || String(scope.date || '') < week.todayStr()) return;
  let have = null;
  for (const y of await closingHymn.yearsSet(team)) {
    const d = await closingHymn.get(team, y); if (!d || !mine.some((r) => String(r['제목'] || '') === d['제목'])) continue;
    const list = await closingHymn.getAudio(team, y, true); if (!list.length) continue;
    have = have || new Set((await sheetsDb.readAll('녹음')).filter((r) => r['팀ID'] === team && r['구분'] === '참고').map((r) => String(r['링크'])));
    // 예전에 곡 제목만으로 붙인 것 — 관리에 적힌 이름으로 구분 (원곡 · Inst)
    const fix = (await sheetsDb.readAll('녹음')).filter((r) => r['팀ID'] === team && r['구분'] === '참고' && r['올린사람'] === '관리(폐회송 참고 음원)' && r['제목'] === d['제목'])
      .map((r) => { const a = list.find((x) => x['링크'] === r['링크']); return { row: r.__row, header: '제목', value: a ? trackTitle(d['제목'], a['제목']) : '' }; }).filter((c) => c.value && c.value !== d['제목']);
    if (fix.length) await sheetsDb.updateCells('녹음', fix);
    const miss = list.filter((a) => !have.has(a['링크']));
    if (miss.length) { await addClosingAudio(team, scope, d['제목'], miss); miss.forEach((a) => have.add(a['링크'])); }
  }
}

/** 폐회송 한 곡을 그 주(또는 행사)에 넣음 — 그 해 기본값(제목 등) + 기본 악보 + 참고 음원(MP3). 넣은 곡 ID */
async function insertClosing(team, scope, year, order) {
  const def = await closingHymn.get(team, year);
  if (!def) return '';
  const sid = 'C' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
  await sheetsDb.appendRow('찬양콘티', {
    'ID': sid, '팀ID': team, ...scopeFields(scope), '구분': '폐회송', '순서': order || 1,
    '제목': def['제목'], '팀': def['팀'], 'Key': def['Key'], '유튜브': def['유튜브'], '송폼': def['송폼'], 'BPM': def['BPM'], '비고': def['비고'],
    '만든시각': new Date().toISOString(),
  });
  // 관리에서 올려 둔 폐회송(파송찬양) 참고 음원(MP3) — 이 주의 참고 음원으로 (라이브 악보에서 키 바꿔 듣기)
  await addClosingAudio(team, scope, def['제목'], await closingHymn.getAudio(team, year));
  // "관리"에서 미리 올려 둔 기본 악보가 있으면 그대로 복사해 이 곡(sid)에 묶어 둡니다 — 머리말은 이 곡 정보로 다시 (메모 → sheetHeaders)
  await addClosingSheets(team, scope, sid, await closingHymn.getSheets(team, year));
  return sid;
}
const CH_SHEET_BY = '관리(폐회송 기본 악보)';
/** 폐회송 기본 악보 한 개 → 그 주 악보 줄의 메모 (sheetHeaders 가 그 주 곡 정보로 머리말을 새로 달게. 지문(g)을 비워 두어 곧바로 다시 만듦)
 *  원본을 보관한 것은 원본에서, 예전에 머리말째 올린 것은 머리말 아래만 잘라서 */
async function closingSheetMemo(f) {
  if (f['원본']) return sheetHeaders.encode({ src: f['원본'], spec: '', crop: f['자르기'] || '', header: true, sig: '', priv: true });
  try {
    const buf = await require('../lib/fileBytes').get(f['링크']);
    const crop = buf && await pkgPdf.isHeadedSheet(buf) ? await require('../lib/sheetCrop').headerCut(buf) : '';
    return sheetHeaders.encode({ src: f['링크'], spec: '', crop, header: true, sig: '' });
  } catch (e) { console.error('[폐회송 악보 머리말 준비 실패]', e.message); return ''; }
}
/** 악기별 악보는 이름에 악기를 붙여 어디서나 구분되게 — 「축복합니다 (베이스)」 */
const insTitle = (f) => { const t = String(f['제목'] || '악보'), l = insSheets.label(f['악기']); return l && !t.includes(l) ? `${t} (${l})` : t; };
async function addClosingSheets(team, scope, sid, list) {
  for (const f of list || []) {
    await sheetsDb.appendRow('악보저장소', {
      'ID': 'F' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4), '팀ID': team, ...scopeFields(scope),
      '제목': insTitle(f), '악기': f['악기'] || '', '파일링크': f['링크'], '올린사람': CH_SHEET_BY, '올린시각': new Date().toISOString(), '곡ID': sid, '메모': await closingSheetMemo(f),
    });
  }
  if ((list || []).length) sheetHeaders.queue(team, scope, liveNotify);
}
/** 관리에서 폐회송 기본 악보를 올리거나 지우면 — 그 해 곡이 들어가 있는 오늘 이후 주일(과 행사)의 자동 악보를 새 목록으로 바꿈 */
async function syncClosingSheets(team, year) {
  const today = week.todayStr();
  const def = await closingHymn.get(team, year);
  if (!def || (await closingHymn.resolveYear(team, year)) !== Number(year)) return 0;
  const songs = (await sheetsDb.readAll('찬양콘티', { fresh: true })).filter((r) => r['팀ID'] === team && r['구분'] === '폐회송' && r['제목'] === def['제목'] && String(r['날짜'] || '') >= today);
  const srcOf = (f) => (sheetHeaders.parse(f) || {}).src || f['파일링크'], want = (await closingHymn.getSheets(team, year)).map((f) => ({ f, src: f['원본'] || f['링크'] }));
  const ids = new Set(songs.map((r) => String(r['ID']))), have = (await sheetsDb.readAll('악보저장소', { fresh: true })).filter((f) => f['팀ID'] === team && ids.has(String(f['곡ID'])) && String(f['올린사람'] || '') === CH_SHEET_BY);
  const old = have.filter((f) => !want.some((x) => x.src === srcOf(f)));      // 그대로 있는 악보는 두고(필기도 그대로) 빠진 것 · 새것만
  // 악기만 바꾼 악보 — 파일 · 필기는 그대로 두고 악기 칸과 이름만
  const cells = []; have.forEach((f) => { const x = want.find((y) => y.src === srcOf(f)); if (x && insSheets.of(f) !== insSheets.clean(x.f['악기'])) cells.push({ row: f.__row, header: '악기', value: x.f['악기'] || '' }, { row: f.__row, header: '제목', value: insTitle(x.f) }); });
  if (cells.length) await sheetsDb.updateCells('악보저장소', cells);
  if (old.length) await sheetsDb.deleteRows('악보저장소', old.map((f) => f.__row));
  for (const r of songs) {
    const scope = { event: String(r['행사ID'] || ''), date: String(r['날짜'] || '') }, here = (f) => String(f['곡ID']) === String(r['ID']);
    const add = want.filter((x) => !have.some((f) => here(f) && srcOf(f) === x.src)).map((x) => x.f);
    if (cells.length && !add.length) { liveNotify(team, scope, 'saveSheets'); sheetHeaders.queue(team, scope, liveNotify); }
    if (add.length) await addClosingSheets(team, scope, r['ID'], add); else if (old.some(here)) sheetHeaders.queue(team, scope, liveNotify);
  }
  return songs.length;
}
router.syncClosingSheets = syncClosingSheets;
const CH_COLS = ['팀', 'Key', 'BPM', '송폼', '유튜브', '비고'], tv = (v) => String(v == null ? '' : v).trim();
/** 이 해의 폐회송이 들어가 있는 오늘 이후 콘티의 곡 줄 — 주일은 그 해 값을 쓰는 주일만, 주일 외 찬양은 제목이 같으면 */
async function closingRowsOf(team, year, titles) {
  const out = [], rows = (await sheetsDb.readAll('찬양콘티', { fresh: true })).filter((r) => r['팀ID'] === team && r['구분'] === '폐회송' && String(r['날짜'] || '') >= week.todayStr() && titles.includes(tv(r['제목'])));
  for (const r of rows) if (r['행사ID'] || (await closingHymn.resolveYear(team, r['날짜'])) === Number(year)) out.push(r);
  return out;
}
/** 관리의 폐회송 곡 정보(Key · BPM · 송폼 …)를 이미 들어가 있는 앞으로의 콘티에 → 머리말 악보도 새로.
 *  비어 있거나 예전 기본값(prev) 그대로인 칸만 바꿈 — 그 주만 따로 고친 값은 둠 (force 면 모두). ids 를 주면 그 곡 줄만 */
async function syncClosingInfo(team, year, { prev, force, ids } = {}) {
  const def = await closingHymn.get(team, year);
  if (!def || (await closingHymn.resolveYear(team, year)) !== Number(year)) return 0;
  const cells = [], scopes = new Map(), renamed = prev && prev['제목'] !== def['제목'];
  let rows = await closingRowsOf(team, year, renamed ? [def['제목'], prev['제목']] : [def['제목']]);
  if (ids) rows = rows.filter((r) => ids.includes(String(r['ID'])));
  for (const r of rows) {
    const was = renamed && tv(r['제목']) === prev['제목'], n0 = cells.length;
    if (was) cells.push({ row: r.__row, header: '제목', value: def['제목'] });
    CH_COLS.forEach((k) => { const v = tv(r[k]), d = tv(def[k]); if (v !== d && (force || was || !v || (prev && v === tv(prev[k])))) cells.push({ row: r.__row, header: k, value: d }); });
    if (cells.length === n0) continue;
    const scope = { event: String(r['행사ID'] || ''), date: String(r['날짜'] || '') }; scopes.set(scope.event || scope.date, scope);
    if (was) {
      const recs = (await sheetsDb.readAll('녹음', { fresh: true })).filter((x) => x['팀ID'] === team && inScope(x, scope) && x['구분'] === '참고' && x['올린사람'] === '관리(폐회송 참고 음원)' && trackSong(x['제목']) === prev['제목']);
      if (recs.length) await sheetsDb.updateCells('녹음', recs.map((x) => ({ row: x.__row, header: '제목', value: def['제목'] + String(x['제목']).slice(prev['제목'].length) })));
    }
  }
  if (!cells.length) return 0;
  // 머리말 높이가 바뀌어도 이미 쓴 필기가 악보에 맞게 옮겨지도록, 바꾸기 전 자리를 적어 둠
  const [allSongs, allSheets] = await Promise.all([sheetsDb.readAll('찬양콘티', { fresh: true }), sheetsDb.readAll('악보저장소', { fresh: true })]);
  for (const scope of scopes.values()) {
    const songs = allSongs.filter((r) => r['팀ID'] === team && inScope(r, scope)), closing = new Set(songs.filter((r) => r['구분'] === '폐회송').map((r) => r['ID']));
    const memo = await sheetHeaders.notePlaces(songs, allSheets.filter((f) => f['팀ID'] === team && closing.has(f['곡ID'])));
    if (memo.length) await sheetsDb.updateCells('악보저장소', memo);
  }
  await sheetsDb.updateCells('찬양콘티', cells);
  scopes.forEach((scope) => { liveNotify(team, scope, 'saveWorshipSong'); sheetHeaders.queue(team, scope, liveNotify); });
  return scopes.size;
}
router.syncClosingInfo = syncClosingInfo;
/** 관리 화면 — 기본값과 다르게 적혀 있는 앞으로의 콘티 [{ date, cols }] */
router.closingDiffs = async function (team, year) {
  const def = await closingHymn.get(team, year); if (!def) return [];
  return (await closingRowsOf(team, year, [def['제목']])).map((r) => ({ date: String(r['날짜']), cols: CH_COLS.filter((k) => tv(r[k]) !== tv(def[k])) })).filter((x) => x.cols.length);
};
/** 예전에 메모 없이 복사된 폐회송 악보(머리말이 옛 곡으로 박혀 있음) — 오늘 이후 것은 메모를 달아 이 곡 정보로 머리말을 다시 */
async function fixClosingSheetHeaders(team, scope, closingRows) {
  if (String(scope.date || '') < week.todayStr()) return;
  const ids = new Set(closingRows.map((r) => String(r['ID'])));
  const rows = (await sheetsDb.readAll('악보저장소')).filter((f) => f['팀ID'] === team && ids.has(String(f['곡ID'])) && String(f['올린사람'] || '') === CH_SHEET_BY && !String(f['메모'] || '').trim() && f['파일링크']);
  if (!rows.length) return;
  const cells = [];
  for (const f of rows) { const m = await closingSheetMemo({ 링크: f['파일링크'] }); if (m) cells.push({ row: f.__row, header: '메모', value: m }); }
  if (cells.length) { await sheetsDb.updateCells('악보저장소', cells); sheetHeaders.queue(team, scope, liveNotify); }
}
/** 자동으로 넣은 폐회송 곡과 그 악보 · 참고 음원을 뺌 (새해 곡으로 바꿀 때) */
async function removeAutoClosing(team, scope, row) {
  const sheets = (await sheetsDb.readAll('악보저장소', { fresh: true })).filter((f) => f['팀ID'] === team && String(f['곡ID']) === String(row['ID']) && String(f['올린사람'] || '') === '관리(폐회송 기본 악보)');
  if (sheets.length) await sheetsDb.deleteRows('악보저장소', sheets.map((f) => f.__row));
  const recs = (await sheetsDb.readAll('녹음', { fresh: true })).filter((r) => r['팀ID'] === team && inScope(r, scope) && r['구분'] === '참고' && (String(r['제목']) === String(row['제목']) || String(r['제목']).startsWith(row['제목'] + ' · ')) && String(r['올린사람'] || '') === '관리(폐회송 참고 음원)');
  if (recs.length) await sheetsDb.deleteRows('녹음', recs.map((r) => r.__row));
  const cur = (await sheetsDb.readAll('찬양콘티', { fresh: true })).find((r) => String(r['ID']) === String(row['ID']) && r['팀ID'] === team);
  if (cur) await sheetsDb.deleteRow('찬양콘티', cur.__row);
}
/** 새벽기도(특별새벽기도 · 새벽예배 · 특새) — 이름으로 알아봄. 주일처럼 그 날짜가 있는 해의 폐회송이 기본 (오늘 이후 것만) */
const isDawn = (eventRow) => /새벽|특새/.test(String((eventRow && eventRow['이름']) || ''));
/** 행사 콘티에서 폐회송을 일부러 뺐으면 다시 저절로 넣지 않음 */
const noClosingKey = (team, scope) => `폐회송뺌:${team}:ev-${scope.event}`;
async function closingRemoved(team, scope) { const k = noClosingKey(team, scope); return (await sheetsDb.readAll('설정')).some((r) => r['키'] === k); }
async function markClosingRemoved(team, scope, on) {
  const k = noClosingKey(team, scope), row = (await sheetsDb.readAll('설정', { fresh: true })).find((r) => r['키'] === k);
  if (on && !row) await sheetsDb.appendRow('설정', { '키': k, '값': '1', '설명': '이 예배에서는 폐회송을 직접 뺌 — 자동으로 다시 넣지 않음' });
  if (!on && row) await sheetsDb.deleteRow('설정', row.__row);
}

/** 송구영신(12/31) — 그 해와 다음 해 폐회송을 둘 다 */
const isNewYearEve = (scope, eventRow) => /-12-31$/.test(String(scope.date || '')) || /송구영신/.test(String((eventRow && eventRow['이름']) || ''));

/** 폐회송 — "관리"에서 정해 둔 기본값을 이번 주 콘티에 아직 없으면 자동으로 넣어 둡니다.
 *  · 주일: 그 해 폐회송 한 곡. 해마다 다름 (2027년을 안 정했으면 2026년 곡).
 *    오늘 이후 주일에 앞 해 곡이 자동으로 들어가 있는데 그 해 곡을 새로 정했으면 → 새 곡으로 바꿔 넣음 (그 주에서 직접 고친 곡은 그대로)
 *  · 송구영신(12/31 행사): 그 해와 다음 해 폐회송을 둘 다 (2026 · 2027)
 *  · 새벽기도(행사): 그 날짜가 있는 해의 폐회송 한 곡
 *  · 그 밖의 주일 외 찬양(행사): 자동으로 넣지 않음 — 콘티 화면에서 이미 있는 폐회송 중에 골라 넣음 (closingPickerHtml) */
async function ensureClosingHymn(team, scope, eventRow) {
  try {
    const rows = await sheetsDb.readAll('찬양콘티', { fresh: true });
    const mine = rows.filter((r) => r['팀ID'] === team && inScope(r, scope) && r['구분'] === '폐회송');
    if (mine.length && String(scope.date || '') >= week.todayStr() && mine.some((r) => ['Key', 'BPM', '송폼'].some((k) => !tv(r[k])))) {      // 예전에 관리에서 나중에 적은 송폼 등이 안 들어온 것 — 빈 칸만 채움
      for (const y of await closingHymn.yearsSet(team)) await syncClosingInfo(team, y, { ids: mine.map((r) => String(r['ID'])) });
    }
    if (mine.length) { await fixClosingSheetHeaders(team, scope, mine); await healClosingAudio(team, scope, mine); }
    if (scope.event) {
      const nye = isNewYearEve(scope, eventRow), dawn = !nye && isDawn(eventRow) && String(scope.date || '') >= week.todayStr();
      if (dawn && mine.length === 1) {                            // 새해 곡을 나중에 정했으면 새 곡으로 — 직접 골라 넣은 곡은 그대로
        const d = await closingHymn.get(team, scope.date);
        if (!d || mine[0]['제목'] === d['제목'] || (await sheetsDb.readAll('콘티변경기록')).some((x) => x['팀ID'] === team && String(x['곡ID']) === String(mine[0]['ID']))) return;
        const olds = []; for (const y of await closingHymn.yearsSet(team)) { const o = await closingHymn.get(team, y); if (o) olds.push(o['제목']); }
        if (olds.includes(mine[0]['제목'])) { await removeAutoClosing(team, scope, mine[0]); await insertClosing(team, scope, scope.date, 1); }
        return;
      }
      if (mine.length || !(nye || dawn) || await closingRemoved(team, scope)) return;
      if (dawn) { if (await closingHymn.get(team, scope.date)) await insertClosing(team, scope, scope.date, 1); return; }
      const y = closingHymn.yearOf(scope.date);
      const a = await closingHymn.get(team, y), b = await closingHymn.get(team, y + 1);
      if (a) await insertClosing(team, scope, y, 1);
      if (b && (!a || b['제목'] !== a['제목'])) await insertClosing(team, scope, y + 1, 2);
      return;
    }
    const def = await closingHymn.get(team, scope.date);          // 그 주일이 있는 해의 폐회송 (2027년을 안 정했으면 2026년)
    if (!def) return;
    if (!mine.length) { await insertClosing(team, scope, scope.date, 1); return; }
    // 새해 곡을 나중에 정한 경우 — 앞 해 곡이 자동으로 들어가 있던 앞으로의 주일만 새 곡으로
    if (mine.length === 1 && String(scope.date) >= week.todayStr() && mine[0]['제목'] !== def['제목']) {
      const others = new Set();
      for (const y of await closingHymn.yearsSet(team)) { const d = await closingHymn.get(team, y); if (d && d['제목'] !== def['제목']) others.add(d['제목']); }
      if (others.has(mine[0]['제목'])) { await removeAutoClosing(team, scope, mine[0]); await insertClosing(team, scope, scope.date, 1); }
    }
  } catch (e) { console.error('[폐회송 자동 추가 실패]', e.message); }
}

/** 주일 외 찬양(행사) 콘티 — 이미 정해 둔 폐회송(해마다) 중에 골라 넣기. 이미 들어간 곡은 빼고 보여 줌 */
async function closingPickerHtml(team, scope, w) {
  if (!scope.event) return '';
  try {
    const have = new Set((w.closing || []).map((r) => String(r['제목'] || '')));
    const opts = [];
    for (const y of await closingHymn.yearsSet(team)) { const d = await closingHymn.get(team, y); if (d && !opts.some((o) => o.t === d['제목'])) opts.push({ y, t: d['제목'], k: d['Key'] || '' }); }
    const left = opts.filter((o) => !have.has(o.t));
    if (!left.length) return '';
    const h = `<input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}`;
    return `<div class="cn-chpick"><span class="cn-lab">파송찬양 골라 넣기 <small>관리에서 정해 둔 해마다의 폐회송 — 악보 · MP3도 같이 들어가요</small></span><div class="cn-chpick-row">${left.map((o) => `<form method="post" action="/conti/closing/add">${h}<input type="hidden" name="year" value="${o.y}"><button type="submit" class="cn-mini">+ ${o.y}년 · ${esc(o.t)}${o.k ? ` <small>${esc(o.k)}</small>` : ''}</button></form>`).join('')}</div></div>`;
  } catch (e) { return ''; }
}
router.post('/conti/closing/add', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  if (req.ctx.teams.includes(team) && !guestAccess.isGuest(req.ctx.member)) {
    try {
      const y = Number(b.year) || closingHymn.yearOf(scope.date);
      const def = await closingHymn.get(team, y);
      const rows = (await sheetsDb.readAll('찬양콘티', { fresh: true })).filter((r) => r['팀ID'] === team && inScope(r, scope) && r['구분'] === '폐회송');
      if (def && !rows.some((r) => r['제목'] === def['제목'])) {
        const sid = await insertClosing(team, scope, y, rows.length + 1);
        if (sid && scope.event) await markClosingRemoved(team, scope, false);
        if (sid) { contiLog.log(contiLog.addEntry(team, whoName(req), scope, Object.assign({ 'ID': sid, '구분': '폐회송' }, def))).catch(() => {}); liveNotify(team, scope, 'saveWorshipSongs'); sheetHeaders.queue(team, scope, liveNotify); }
      }
    } catch (e) { console.error('[파송찬양 골라 넣기 실패]', e.message); }
  }
  backTo(req, res, team, scope);
});

/* 솔로 칸은 없앴습니다 (입력 · 표시 모두). 시트의 '솔로' 열은 옛 기록 때문에 그대로 두고 새로 적지 않습니다. */

/* ---------- 송폼 빌더 — church-app처럼 칩을 눌러 Intro-V1-C-... 순서를 조립 (public/js/formb.js가 그림) ---------- */
function songFormBuilderHtml(current, uid) {
  const inputId = `ph-sform-${esc(uid)}`;
  return `<div class="ph-field">
    <label>송폼</label>
    <input type="text" id="${inputId}" name="송폼" class="ph-songform-value" value="${esc(current || '')}" placeholder="송폼 (예: V1-C-V2-C-B-C)">
    <details class="ph-sfbuilder">
      <summary>송폼 빌더</summary>
      <div class="ph-sfb" data-ph-sfb-host data-ph-sfb-input="${inputId}">
        <p class="ph-sub">빌더를 불러오는 중…</p>
      </div>
    </details>
  </div>`;
}

/** 유튜브 — 링크 칸 + "유튜브에서 찾기": 새 창이 아니라 이 칸 바로 밑에 검색 결과가 펼쳐지고, 미리보기를 보고 고르면 링크가 들어갑니다
 *  (public/js/conti-tools.js 가 붙임 · 서버는 /conti/youtube 가 검색) */
function youtubeFieldHtml(current) {
  return `<div class="cn-yt" data-cn-yt>
    <div class="cn-ytrow">
      <input type="text" name="유튜브" value="${esc(current || '')}" placeholder="유튜브 링크 붙여넣기 (선택)" inputmode="url" autocomplete="off" data-cn-ytlink>
      <button type="button" class="cn-mini cn-ytbtn" data-cn-ytopen aria-expanded="false">${ui.icon('search')} 유튜브에서 찾기</button>
    </div>
    <div class="cn-ytpick" data-cn-ytpick></div>
    <div class="cn-ytpanel" data-cn-ytpanel hidden></div>
  </div>`;
}

/** @태그 — 설명 칸에 포지션/멤버 이름을 빠르게 넣는 칩 (church-app의 "@일렉 · @피아노 · @홍길동") + 지금 누가 받는지 미리보기 */
function atTagsHtml(roster, byPos) {
  byPos = byPos || {};
  const slotsForJs = {};
  const posChips = ALL_POSITIONS.filter((p) => !['음향', 'PPT', '방송총괄'].includes(p)).map((p) => {
    const who = (byPos[p] || []).map((n) => n.이름 || n).filter(Boolean);
    slotsForJs[p] = who;
    return `<button type="button" class="cn-chip${who.length ? '' : ' off'}" data-attag="@${esc(p)}" title="${esc(who.length ? who.join(', ') : '이번 주 배정 없음')}">@${esc(p)}</button>`;
  }).join('');
  const peopleChips = (roster || []).map((n) => `<button type="button" class="cn-chip name" data-attag="@${esc(n)}">@${esc(n)}</button>`).join('');
  return `<div class="cn-mention" data-ph-attags data-ph-attag-slots='${esc(JSON.stringify(slotsForJs))}' data-ph-attag-roster='${esc(JSON.stringify(roster || []))}'>
    <div class="cn-chips"><span class="cn-chips-t">@ 태그</span>${posChips}${peopleChips}</div>
    <div class="cn-pvs" data-ph-attag-preview></div>
  </div>`;
}

/** 설명 글 → 안전한 HTML — @태그(@일렉 · @이름)는 배지로, 줄바꿈은 CSS(pre-wrap)가 살림 */
function noteHtml(text, tagSet) {
  const out = []; let at = 0; const t = String(text || '');
  const re = /(^|[^A-Za-z0-9_])@([A-Za-z0-9가-힣_]+)/g; let m;
  while ((m = re.exec(t))) {
    const start = m.index + m[1].length;
    out.push(esc(t.slice(at, start)));
    // 포지션 · 팀원 이름 중 가장 긴 앞부분을 배지로 (뒤에 조사가 붙어도 "@일렉은" → 배지 + 은)
    const raw = m[2]; let hit = '';
    (tagSet || []).forEach((n) => { if (raw.startsWith(n) && n.length > hit.length) hit = n; });
    const len = hit ? hit.length : raw.length;
    out.push(`<span class="cn-mt${hit ? '' : ' cn-mt-none'}">@${esc(raw.slice(0, len))}</span>`);
    at = start + 1 + len; re.lastIndex = at;
  }
  out.push(esc(t.slice(at)));
  return out.join('');
}

/** 송폼 — 글자 한 줄 "Intro 4마디 › V1 › C ×2 › …" (길면 다음 줄로). 간주는 흐리게, 전조는 금색 글자 */
function formChips(form) {
  const toks = form ? YNForm.parse(form) : [];
  if (!toks.length) return form ? `<p class="cn-ftext">${esc(form)}</p>` : '';
  const one = (t) => {
    if (t.k === 'KeyUp') return 'Key ↑';
    const code = t.k === 'C(Voice)' ? 'C (Voice)' : t.k;
    return code + (t.bars ? ` (${t.bars}마디)` : '') + (t.rep > 1 ? ` ×${t.rep}` : '');
  };
  const INST = /^(intro|itld|interlude|inst|out|outro|end|ending)/i;
  const kind = (t) => (t.k === 'KeyUp' ? 'key' : INST.test(t.k) ? 'inst' : 'voc');
  const label = (t) => (t.k === 'KeyUp' ? 'Key ↑' : t.k === 'C(Voice)' ? 'C' : t.k);
  const small = (t) => [t.k === 'C(Voice)' ? 'Voice' : '', t.bars ? `${t.bars}마디` : '', t.rep > 1 ? `×${t.rep}` : ''].filter(Boolean).join(' ');
  const flat = toks.map(one).join(' › ');
  const parts = toks.map((t) => `<span class="cn-fl cn-fl-${kind(t)}">${esc(label(t))}${small(t) ? ` <small>${esc(small(t))}</small>` : ''}</span>`);
  return `<p class="cn-ftext cn-fline" aria-label="송폼 ${esc(flat)}"><span aria-hidden="true">${parts.join('<i class="cn-fl-sep"> › </i>')}</span></p>`;
}

/** 방송팀 보기용 큰 송폼 — 순서 번호 · 큼직한 글씨 · 색 구분. 순서(송폼)가 방송에서 가장 중요해서 한눈에 읽히게 */
function formBig(form) {
  const toks = form ? YNForm.parse(form) : [];
  if (!toks.length) return form ? `<div class="cn-bigform"><span class="cn-bf cn-bf-etc"><b>${esc(form)}</b></span></div>` : '<div class="cn-bigform"><span class="cn-bf-none">송폼 없음</span></div>';
  const cls = (k) => (/^V\d?$/.test(k) ? 'v' : /^PC\d?$/.test(k) ? 'pc' : /^C\d?$/.test(k) ? 'c' : /^B\d?$/.test(k) ? 'b' : /^(Intro|Out|Itld|Inst|Coda|End)$/.test(k) ? 'io' : 'etc');
  return `<ol class="cn-bigform" aria-label="송폼 순서">${toks.map((t, i) => {
    const ko = t.custom ? '' : YNForm.label(t.k, 'ko');
    return `<li class="cn-bf cn-bf-${cls(t.k)}"><span class="cn-bf-n">${i + 1}</span><b>${esc(t.k)}</b>${ko && ko !== t.k ? `<i>${esc(ko)}</i>` : ''}${t.rep > 1 ? `<em>×${t.rep}</em>` : ''}${t.bars ? `<small>${t.bars}마디</small>` : ''}</li>`;
  }).join('')}</ol>`;
}

/** 이 악보를 라이브 악보 화면에서 바로 열어 필기 — 라이브 악보와 똑같은 필기 도구 · 저장(팀 공유 / 나만 보기)을 그대로 씀.
 *  필기는 (팀 · 악보 파일 · 예배) 마다 저장되므로 콘티 화면에서 연 필기와 라이브 악보에서 연 필기는 같은 것 */
function annoHref(f) {
  const qs = new URLSearchParams({ team: f['팀ID'] });
  if (f['행사ID']) qs.set('event', f['행사ID']); else qs.set('date', f['날짜']);
  qs.set('sheet', liveStore.sheetIdOf(f['팀ID'], f['파일링크']));
  return `/conti/practice?${qs.toString()}`;
}
/** 이미 올린 곡 악보 — 자르기 · 머리말 다시 적용 단추 (public/js/sheethdr.js 가 자르기 창을 엶) */
function reformatBtn(f) {
  if (!f || !f['파일링크'] || !f['곡ID']) return '';
  const src = reformatSource(f);
  const qs = new URLSearchParams({ team: f['팀ID'], row: String(f.__row) });
  if (f['행사ID']) qs.set('event', f['행사ID']); else qs.set('date', f['날짜']);
  return `<button type="button" class="ph-annolink" data-sheet-reformat data-team="${esc(f['팀ID'])}" data-date="${esc(f['날짜'])}" data-event="${esc(f['행사ID'] || '')}" data-row="${f.__row}"
    data-src="/conti/sheets/source?${esc(qs.toString())}" data-crop="${esc(src.crop)}" data-header="${src.header ? 1 : 0}" data-headed="${src.headed ? 1 : 0}" data-name="${esc(f['제목'] || '악보')}"
    title="이 악보의 가장자리를 쪽마다 자르고, 인쇄용 PDF처럼 머리말을 달아요">${ui.icon('page')} 자르기·헤더</button>`;
}
function annoLink(f) {
  if (!f || !f['파일링크']) return '';
  return `<a class="ph-annolink" href="${esc(annoHref(f))}" title="라이브 악보에서 이 악보에 필기">${ui.icon('pencil')} 필기</a>`;
}

/** 한 곡에 악보가 여러 개일 때 순서 바꾸기 ◀ ▶ (올린 순서 = 보이는 순서 · 맨 앞 악보가 정식 머리말) */
function moveBtns(f, i, n) {
  const one = (dir, ok, glyph, label) => (ok ? `<form method="post" action="/conti/sheets/move" style="display:inline;"><input type="hidden" name="__row" value="${f.__row}"><input type="hidden" name="team" value="${esc(f['팀ID'])}">${rowHidden(f)}<input type="hidden" name="dir" value="${dir}"><button class="ph-row-mv" type="submit" title="${label}" aria-label="${label}">${glyph}</button></form>` : '');
  return one('up', i > 0, '▲', '위로') + one('down', i < n - 1, '▼', '아래로');
}
/** 화면에서 바로 펼쳐 볼 악보 주소 — 이 앱 주소(/sheet/<id>)로 열어야 권한 확인 · R2 를 거침. 곡별 쪽이 정해져 있으면 그 쪽만 */
function sheetViewSrc(f) {
  const spec = String(f['쪽'] || '').trim();
  if (spec) return liveStore.openHref(f['팀ID'], f['파일링크'], spec, f['제목']);
  return '/sheet/' + liveStore.sheetIdOf(f['팀ID'], f['파일링크']);
}
/** onsubmit="confirm('…')" 안에 넣을 이름 — 따옴표 · 줄바꿈 · 역슬래시를 빼고 HTML 로도 안전하게 */
const jsq = (v) => esc(String(v == null ? '' : v).replace(/['"\\\r\n`]/g, ' ').slice(0, 80));
const CHEV = '<svg class="cn-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
/** 곡 카드 아래 — [악보 보기 N] 단추 하나. 누르면 이 곡에 붙은 악보가 화면에 쭉 펼쳐지고(쪽마다 그림),
 *  악보마다 머리줄에 필기 · 자르기·헤더 · 순서 · 빼기. 악보가 없으면 "+ 이 곡 악보 올리기"만.
 *  opts.tools: 고칠 수 없는 화면(연습 콘티)에서도 필기 단추는 보이게 */
function songSheetsHtml(s, sheets, editable, extra, opts) {
  const mine = (sheets || []).filter((f) => f['곡ID'] === s['ID']);
  const tools = editable || (opts && opts.tools), nMine = mine.filter((f) => !f._other).length;
  const files = mine.map((f, i) => {
    const pages = f['쪽'] || (splitOrigin(f) || {}).spec || '';
    const open = liveStore.openHref(f['팀ID'], f['파일링크'], f['쪽'], s['제목'] || f['제목']);
    const del = editable ? `<form method="post" action="/conti/sheets/delete" class="cn-svdel c2-ed" onsubmit="return confirm('악보를 지울까요?\\n\\n「${jsq(f['제목'] || '악보')}」\\n\\n지운 악보는 변경기록에서 되돌릴 수 있어요.')">
      <input type="hidden" name="__row" value="${f.__row}"><input type="hidden" name="team" value="${esc(f['팀ID'])}">${rowHidden(f)}
      <button class="cn-svdelbtn" type="submit" title="이 악보를 콘티에서 지워요 (변경기록에서 되돌릴 수 있어요)">악보 삭제</button></form>` : '';
    return `<div class="cn-sv${f._other ? ' c2-ed' : ''}" data-cn-sv data-src="${esc(sheetViewSrc(f))}" data-name="${esc(f['제목'] || '악보')}">
      <div class="cn-svh">
        <a class="cn-svt" href="${esc(open)}" target="_blank" rel="noopener" title="새 창에서 열기">${ui.icon('page')}<b>${esc(f['제목'] || '악보')}</b>${pages ? `<small>${esc(pages)}페이지</small>` : ''}${!f._other && nMine > 1 ? `<small>${i + 1}/${nMine}</small>` : ''}</a>${del}
        <span class="cn-svacts">${tools ? annoLink(f) + `<span class="c2-ed">${reformatBtn(f)}</span>` : ''}${editable && mine.length > 1 ? `<span class="c2-ed">${moveBtns(f, i, mine.length)}</span>` : ''}</span>
      </div>
      <div class="cn-svpages" data-cn-svpages><p class="cn-svwait">악보 불러오는 중…</p></div>
    </div>`;
  }).join('');
  const addForm = editable ? `<details class="ph-add ph-songsheet-add">
    <summary>+ 이 곡 악보 올리기</summary>
    <form method="post" action="/conti/sheets" enctype="multipart/form-data" class="ph-inlineform">
      <input type="hidden" name="team" value="${esc(s['팀ID'])}">${rowHidden(s)}
      <input type="hidden" name="곡ID" value="${esc(s['ID'])}">
      <input type="file" name="파일" accept=".pdf,image/*" multiple>
      <input type="text" name="제목" placeholder="제목 (비워 두면 파일 이름이 제목이 돼요)">
      <input type="text" name="링크" placeholder="또는 링크 직접 입력 (파일 대신)">
      <input type="hidden" name="header" value="1" data-sheet-hdr><p class="ph-hdrchk ph-hdrauto">${ui.icon('page')} 올리면 악보 영역만 자동으로 잘라서 맨 위에 제목 · 원곡팀 · KEY · BPM · 송폼 머리말을 달아요 <small>(잘린 곳이 이상하면 「자르기 조정」으로 직접 맞추거나, 올린 뒤 「자르기·헤더」에서 다시 할 수 있어요)</small></p>
      <button type="button" class="ph-btn" data-sheet-hdr-crop hidden>${ui.icon('page')} 자르기 조정</button><input type="hidden" name="crop" value="">
      <button class="ph-btn pri" type="submit">올리기</button>
    </form>
    <button type="button" class="ph-btn" data-sheet-search data-team="${esc(s['팀ID'])}" data-song="${esc(s['ID'])}" data-date="${esc(s['날짜'])}" data-event="${esc(s['행사ID'] || '')}" data-q="${esc(s['제목'] || '')}">${ui.icon('search')} 웹에서 악보 찾기</button>
  </details>` : '';
  if (opts && opts.split) {                                       // 곡 줄 아이콘으로 여는 화면 — 단추 없이 펼칠 칸만 (고치는 단추는 .c2-ed)
    const add = addForm.replace('ph-songsheet-add"', `ph-songsheet-add c2-ed${mine.length ? '' : ' need'}"`).replace('<summary>+ 이 곡 악보 올리기</summary>', `<summary>${mine.length ? '악보 더 올리기' : '악보가 없어요. 올리기'}</summary>`);
    if (!mine.length) return add ? `<div class="ph-songsheets c2-sheets">${add}</div>` : '';
    return `<div class="ph-songsheets c2-sheets">${editable ? `<div class="c2-sheetline c2-ed"><button type="button" data-cn-svopen aria-expanded="false">악보 ${mine.length}개 보기 · 지우기</button>${add}</div>` : ''}<div class="cn-svpanel" data-cn-svpanel hidden>${files}<button type="button" class="cn-svfold" data-cn-svclose>${CHEV}<span>악보 접기</span></button></div></div>`;
  }
  if (!mine.length && !addForm && !extra) return '';
  const btn = mine.length ? `<button type="button" class="cn-svbtn" data-cn-svopen aria-expanded="false">${ui.icon('page')}<span>악보 보기</span><b>${mine.length}</b>${CHEV}</button>` : '';
  const fold = `<button type="button" class="cn-svfold" data-cn-svclose>${CHEV}<span>악보 접기</span></button>`;
  const panel = mine.length ? `<div class="cn-svpanel" data-cn-svpanel hidden>${files}${addForm}${fold}</div>` : '';
  return `<div class="ph-songsheets"><div class="cn-acts">${btn}${mine.length ? '' : addForm}${extra || ''}</div>${panel}</div>`;
}

const YT_MARK = '<svg class="cn-ytmark" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.6" y="5.2" width="18.8" height="13.6" rx="4.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10.2 9.4v5.2l4.6-2.6z" fill="currentColor"/></svg>';
/** 그 콘티 곡들을 유튜브 재생목록 하나로 여는 주소 (유튜브가 만들어 주는 임시 재생목록 · 최대 50곡) — 링크 있는 곡이 없으면 '' */
function ytOpenUrl(w) {
  const ids = [];
  [].concat(w.conti || [], w.final || [], w.closing || []).forEach((s) => { const id = youtube.idOf(s['유튜브']); if (id && !ids.includes(id)) ids.push(id); });
  return !ids.length ? '' : ids.length === 1 ? 'https://www.youtube.com/watch?v=' + ids[0] : 'https://www.youtube.com/watch_videos?video_ids=' + ids.slice(0, 50).join(',');
}
/** 앱 안 연습 플레이어(public/js/ytprac.js)에 넘기는 한 곡 — 송폼(f)은 태그 단추를 그 곡 송폼에 적힌 것으로 만들 때 씀 */
function ytItem(s, k, n) {
  return { id: youtube.idOf(s['유튜브']), t: String(s['제목'] || '').trim() || '제목 없음', k, n: n || 0, f: String(s['송폼'] || ''), key: String(s['Key'] || '').replace(/\s*-+>\s*/g, '→').trim(), bpm: String(s['BPM'] || '').trim() };
}
/** 콘티 전체를 앱 안에서 이어 들으며 연습 — 더 보기의 단추 */
function ytAllBtn(w, team) {
  const seen = new Set();
  const items = [].concat((w.conti || []).map((s, i) => ytItem(s, '콘티', i + 1)), (w.final || []).map((s) => ytItem(s, '설교 후')), (w.closing || []).map((s) => ytItem(s, '폐회송'))).filter((x) => x.id && !seen.has(x.id) && seen.add(x.id));
  return items.length ? `<button type="button" class="cn-mini cn-ytall" data-yp-all="${esc(JSON.stringify(items))}" data-team="${esc(team)}" aria-expanded="false">${YT_MARK}<span>유튜브 연습 · 송폼 태그</span></button>` : '';
}

/** 카카오톡 콘티 요약 글 — 부를 이름(목회자 · 인도자는 "OOO 목사")으로 채운 한 예배 자료 (예배 콘티 · 연습 콘티 같이 씀) */
function kakaoFor({ date, scope, eventRow, pinfo, w, byPos, infoMap }) {
  const honor = (n, pos) => honorific.forPos(pos, n, honorific.isPastorRoles((infoMap[n] || {}).역할));
  const slotNames = {}; Object.keys(byPos).forEach((k) => { slotNames[k] = byPos[k].map((x) => honor(x.이름, k)); });
  return kakaoLib.kakaoText({
    date, event: scope.event && eventRow ? { name: eventRow['이름'] } : null, practice: pinfo && pinfo.p && pinfo.p.date && !pinfo.p.none ? pinfo.p : null, slots: slotNames,
    songs: w.conti.map((r) => ({ title: r['제목'], team: r['팀'], key: r['Key'], form: kakaoLib.formText(r['송폼']), note: r['비고'], link: r['유튜브'] })),
    finals: w.final.map((r) => ({ title: r['제목'], key: r['Key'], link: r['유튜브'] })),
    after: w.conti.length && afterSermon.visible(w.after, w.final.length) ? afterSermon.text(w.after, lastTitle(w)) : '',
    closings: w.closing.map((r) => ({ title: r['제목'], key: r['Key'], link: r['유튜브'] })),
  });
}

/** 가장 많이 쓰는 것 — 라이브 악보 · 유튜브 · PDF 악보 · 레코딩 (콘티 · 연습 · 홈이 같이 씀) */
/** 콘티 맨 위 도구 상자 — 예배 콘티 · 연습 콘티가 같이 씀.
 *  ① 라이브 악보(주) · 방송팀 화면  ② 인쇄용 PDF · 카톡 요약 · 오프라인  ③ 유튜브 이어 듣기 · 유튜브에서 한 번에 열기
 *  카톡 · 오프라인 · 이어 듣기 단추는 가장 가까운 .ph-card 안의 칸을 찾아 쓰므로, 한 화면에 여러 개(연습 콘티) 있어도 따로 동작 */
function quickHtml({ team, scope, date, eventRow, w }) {
  const q = scope.event ? 'event=' + encodeURIComponent(scope.event) : 'date=' + encodeURIComponent(date);
  const base = `team=${encodeURIComponent(team)}&${q}`;
  const has = w.conti.length || w.final.length || w.closing.length;
  const yt = ytOpenUrl(w);                                       // 누르면 유튜브 재생목록이 바로 열려 이어서 재생됨
  const b = (attrs, ic, t, off) => `<button type="button" class="c2-q" ${off ? 'disabled' : attrs}>${ic}<b>${t}</b></button>`;
  return `<div class="c2-quick"><a class="c2-live ph-livebtn" href="/conti/practice?${base}" title="라이브 악보 — 필기 · 클릭 · 함께 보기 화면을 엽니다">라이브 악보</a>
      ${yt ? `<a class="c2-q" href="${esc(yt)}" target="_blank" rel="noopener" aria-label="유튜브 재생목록 열기 — 이 콘티 곡을 이어서 재생">${IC2.yt}<b>유튜브</b></a>` : b('', IC2.yt, '유튜브', true)}
      ${b(`data-pkg-open data-href="/conti/package.pdf?${esc(base)}" data-title="${esc(scope.event && eventRow ? eventRow['이름'] : week.shortKo(date, true))} 인쇄용 PDF"`, IC2.sheet, 'PDF 악보', !has)}
      <a class="c2-q" href="/conti/listen?${esc(base)}">${IC2.head}<b>레코딩</b></a></div>`;
}
/** 오프라인 저장 — 작은 단추. 상태(저장 · 받는 중 % · 저장됨) · 안내 칸은 public/js/offline.js 가 그림. pd = 연습 화면(그날 콘티 모두) */
function offSaveHtml({ team, scope, date, pd }) {
  return `<button type="button" class="off-save" data-off-save data-team="${esc(team)}" data-date="${esc(date)}" data-event="${esc(scope.event || '')}"${pd ? ` data-pd="${esc(pd)}"` : ''} aria-label="오프라인 저장 — 인터넷 없이도 열리게">${I2('<path d="M12 4.5v10M7.8 10.6l4.2 4.2 4.2-4.2M5.5 19h13"/>', 18)}<span><i>오프라인 </i>저장</span></button>`;
}
function contiToolbox({ team, scope, date, eventRow, w, kakao, stage, media, pd }) {
  const q = scope.event ? 'event=' + encodeURIComponent(scope.event) : 'date=' + encodeURIComponent(date);
  const liveHref = `/conti/practice?team=${encodeURIComponent(team)}&${q}`;
  const nSheets = new Set(w.sheets.filter((s) => s['파일링크']).map((s) => s['파일링크'])).size;
  const liveBtn = `<a class="ph-btn pri ph-livebtn" href="${liveHref}" title="라이브 악보 — 필기 · 클릭 · 함께 보기 화면을 엽니다">${ui.icon('note')} 라이브 악보<small>${nSheets ? `악보 ${nSheets}개 · ` : ''}필기 · 클릭 · 함께 보기</small></a>`;
  const stageBtn = stage ? `<a class="ph-btn ph-stagebtn" href="${liveHref.replace('/conti/practice?', '/conti/stage?')}" title="방송팀 화면 — 지금 곡 · 송폼 · 콜아웃 위치 · 찬양팀 요청을 크게 봅니다">${ui.icon('media')} 방송팀 화면<small>지금 곡 · 송폼 · 요청 메시지 크게</small></a>` : '';
  const has = w.conti.length || w.final.length || w.closing.length;
  const pkgHref = `/conti/package.pdf?team=${encodeURIComponent(team)}&${q}`;
  const pkgBtn = has ? `<button type="button" class="cn-mini cn-pkgbtn" data-pkg-open data-href="${esc(pkgHref)}" data-title="${esc(scope.event && eventRow ? eventRow['이름'] : week.shortKo(date, true))} 인쇄용 PDF" title="표지 + 곡별 머리말 + 악보 · US Letter 흑백 인쇄용 PDF — 미리보고 다운로드">${ui.icon('download')} 인쇄용 PDF 패키지</button>` : '';
  const kakaoBtn = w.conti.length ? `<button type="button" class="cn-mini cn-kakaobtn" data-cn-kakao>${ui.icon('clipboard')} 카카오톡 콘티 요약 복사</button>` : '';
  const offBtn = `<button type="button" class="cn-mini cn-offbtn" data-cn-offopen data-team="${esc(team)}" data-date="${esc(date)}" data-event="${esc(scope.event)}" aria-expanded="false">${ui.icon('download')} 오프라인용 다운로드</button>`;
  // 이 콘티 곡 전체를 유튜브(앱)에서 재생목록으로 — 화면을 꺼도 계속 들을 수 있음. 도구 줄에 따로 한 칸
  const ytUrl = ytOpenUrl(w);
  const ytOpenBtn = ytUrl ? `<a class="cn-mini cn-ytopen" href="${esc(ytUrl)}" target="_blank" rel="noopener" title="이 콘티 곡 전체를 유튜브 재생목록으로 열어요 (유튜브 앱 · 화면을 꺼도 계속)">${YT_MARK}<span>유튜브 재생목록</span></a>` : '';
  // 미디어팀에 메일 보내기 (콘티 + 악보 PDF 첨부) — 주일 외 예배는 자동 메일이 없어서 이 버튼으로만 · 손님 링크 제외
  const mediaBtn = media && has ? `<form method="post" action="/conti/media-mail" class="cn-mediaform" onsubmit="return confirm('미디어팀(${esc(media.to)})에 ${scope.event ? `「${jsq(eventRow && eventRow['이름'] || '이 예배')}」` : '이 주일'} 콘티와 악보 PDF를 보낼까요?${media.last ? '\\n\\n이미 ' + esc(media.last) + '에 보냈어요. 바뀐 곳이 있으면 [변경] 메일로 가요.' : ''}')"><input type="hidden" name="team" value="${esc(team)}"><input type="hidden" name="date" value="${esc(date)}">${scope.event ? `<input type="hidden" name="event" value="${esc(scope.event)}">` : ''}<button type="submit" class="cn-mini">${ui.icon('send')} 미디어팀에 메일 보내기</button>${media.last ? `<small class="cn-mediasent">보냄 · ${esc(media.last)}</small>` : ''}</form>` : '';
  if (stage) return `${quickHtml({ team, scope, date, eventRow, w, liveHref, pkgHref })}
    <div class="c2-under"><!--v13-pline-->${offSaveHtml({ team, scope, date, pd })}<details class="c2-more"><summary>더 보기</summary><div class="cn-toolrow">${ytAllBtn(w, team)}${stageBtn}${kakaoBtn}${mediaBtn}</div>${w.conti.length && kakao ? `<details class="cn-kakaopv" data-cn-kakaopv><summary>카톡에 붙여 넣을 글 미리보기</summary><textarea readonly rows="12" data-cn-kakaotxt aria-label="카카오톡 콘티 요약">${esc(kakao)}</textarea></details>` : ''}</details></div>
    <div class="off-panel" data-off-panel hidden></div>
    <div class="yp" data-yp-host hidden></div>
    <div class="cn-offpanel" data-cn-offpanel hidden></div>
    <p class="ph-msg cn-toolmsg" data-cn-toolmsg role="status"></p>`;
  return `<div class="ph-livebtns${stage ? '' : ' one'}">${liveBtn}${stageBtn}</div>
    <div class="cn-toolrow">${pkgBtn}${kakaoBtn}${offBtn}${mediaBtn}</div>
    <div class="cn-offpanel" data-cn-offpanel hidden></div>
    ${w.conti.length && kakao ? `<details class="cn-kakaopv" data-cn-kakaopv><summary>카톡에 붙여 넣을 글 미리보기</summary><textarea readonly rows="12" data-cn-kakaotxt aria-label="카카오톡 콘티 요약">${esc(kakao)}</textarea></details>` : ''}
    <p class="ph-msg cn-toolmsg" data-cn-toolmsg role="status"></p>`;
}

/** 곡 카드 — 청년부 앱처럼: ① 순서 · 제목 · Key · BPM ② 원곡팀 · 유튜브 ③ 송폼 ④ 설명 */
/** V892 — 곡마다 참고 음원 (녹음 '구분' = 참고, 제목 = 곡 제목) — 제목이 같거나 서로 포함하면 그 곡의 것 */
function refNorm(t) { return String(t || '').toLowerCase().replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[\s_\-\.\(\)\[\]·,]/g, ''); }
function refsOfSong(refs, title) {
  const nt = refNorm(title); if (!nt) return [];
  return (refs || []).filter((r) => { const nr = refNorm(r['제목']); return nr && (nr === nt || nr.indexOf(nt) >= 0 || (nr.length >= 2 && nt.indexOf(nr) >= 0)); });
}
function songRefHtml(s, refs, editable, back, listOnly) {
  const mine = refsOfSong(refs, s['제목']);
  const up = `<form method="post" action="/conti/recordings" enctype="multipart/form-data" class="cn-refup">
      <input type="hidden" name="team" value="${esc(s['팀ID'])}">${rowHidden(s)}<input type="hidden" name="구분" value="참고"><input type="hidden" name="제목" value="${esc(s['제목'] || '')}">${back ? `<input type="hidden" name="back" value="${esc(back)}">` : ''}
      <label class="cn-mini" title="이 곡의 참고 음원(MP3)을 올리면 라이브 악보에서 유튜브 옆 「참고 음원」 으로, 바꾼 키로 들을 수 있어요">${ui.icon('headphones')} ${mine.length ? '참고 음원 하나 더' : '참고 음원 MP3 올리기'}
        <input type="file" name="파일" accept="audio/*,.mp3,.m4a,.wav,.aac" hidden onchange="if(this.files.length){this.form.querySelector('label').classList.add('busy');this.form.submit();}"></label>
    </form>`;
  const ks = (r) => { const src = recSrc(r); return src ? `<button type="button" class="cn-mini cn-refks" data-as-open data-src="${esc(src)}" data-title="${esc(s['제목'] || '')}" data-key="${esc(s['Key'] || '')}">${ui.icon('headphones')} 키 바꿔 듣기</button>` : ''; };
  if (listOnly) return `<div class="ph-list">${mine.map((r) => recItem(r, false, null) + ks(r)).join('')}</div>`;
  return `<div class="cn-sec cn-sec-ref"><span class="cn-lab">참고 음원 <small>여기서도 · 라이브 악보에서도 키를 바꿔 들을 수 있어요</small></span>${mine.length ? `<div class="ph-list">${mine.map((r) => recItem(r, editable, null) + ks(r)).join('')}</div>` : ''}${up}</div>`;
}
/* ---------- 곡 한 줄 (2026-12) — 순서 · 제목 · Key · BPM · 송폼은 늘 보이고, 듣기 · 악보는 작은 아이콘. 고치는 것(.c2-ed)은 「콘티 고치기」 때만 ---------- */
const I2 = (d, s) => `<svg width="${s || 22}" height="${s || 22}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC2 = {
  play: I2('<circle cx="12" cy="12" r="8.6"/><path d="M10.2 8.6v6.8l5.4-3.4z" fill="currentColor"/>', 23),
  yt: I2('<rect x="2.8" y="5.4" width="18.4" height="13.2" rx="3.4"/><path d="M10.2 9.2v5.6l4.8-2.8z" fill="currentColor"/>', 23),
  sheet: I2('<path d="M6 3.6h8.4L18.6 8v12.4H6z"/><path d="M14.2 3.8V8.2h4.2M9 12h6.6M9 15.6h6.6"/>'),
  head: I2('<path d="M4.4 14.4v-2a7.6 7.6 0 0 1 15.2 0v2"/><rect x="3.6" y="13.6" width="4" height="6.4" rx="1.6"/><rect x="16.4" y="13.6" width="4" height="6.4" rx="1.6"/>', 23),
  pen: I2('<path d="M5 19l1-4L16.2 4.8l3 3L9 18z"/><path d="M14 7l3 3"/>', 21),
  grip: I2('<path d="M5 8.5h14M5 12h14M5 15.5h14"/>', 21),
};
/** 다른 날짜에 올린 같은 곡 음원 — 가장 최근에 올린 날짜 것 모두 (원곡 · Inst) */
function pastTracks(refs, nt) {
  const m = nt ? (refs || []).filter((r) => (refNorm(r['제목']) === nt || refNorm(trackSong(r['제목'])) === nt) && recSrc(r)) : [];
  const seen = new Set(); return m.filter((r) => r['날짜'] === m[0]['날짜'] && !seen.has(r['링크']) && seen.add(r['링크']));
}
function songCard(s, o) {
  if (o.bigForm) return songCardWide(s, o);                                   // 방송팀 보기 전용 화면(routes/guest.js)은 예전 모양 그대로
  const { editable, roster, byPos, sheets, tagSet, index, kind, jumps, refs, back, changed, mini } = o;
  const isFinal = kind === '결단', isClosing = kind === '폐회송', side = isFinal || isClosing;
  const title = String(s['제목'] || '').trim() || '(제목 없음)', keyT = String(s['Key'] || '').replace(/\s*-+>\s*/g, '→').trim(), bpm = String(s['BPM'] || '').trim();
  const mine = (sheets || []).filter((f) => f['곡ID'] === s['ID'] && !f._other);
  const yt = s['유튜브'] ? ytLinkOf(s['유튜브']) : '', vid = youtube.idOf(s['유튜브']);
  // 듣기는 단추 하나 — 유튜브가 있으면 영상, MP3만 있으면 MP3, 둘 다 있으면 플레이어 안에서 「유튜브 | MP3」 로 바꿈 (public/js/ytprac.js)
  const rfAll = refsOfSong(refs, s['제목']), own = rfAll.filter((r) => recSrc(r)), nt = refNorm(s['제목']);
  const au = own.length ? own : pastTracks(o.pastRefs, nt), rf = mini ? [] : rfAll.filter((r) => !recSrc(r));
  const auJ = au.length ? esc(JSON.stringify(au.map((r, i) => ({ id: recSrc(r), t: au.filter((x) => String(x['제목']) === String(r['제목'])).length > 1 ? `${r['제목']} · 트랙 ${i + 1}` : au.length > 1 ? String(r['제목'] || title) : title, k: '', key: keyT, bpm })))) : '';
  const play = vid ? `<button type="button" class="c2-i c2-view" data-cn-playat="${esc(vid)}" data-team="${esc(s['팀ID'])}" data-yp-item="${esc(JSON.stringify(ytItem(s, isFinal ? '설교 후' : isClosing ? '폐회송' : '콘티', side ? 0 : index)))}"${auJ ? ` data-yp-mp3="${auJ}"` : ''} aria-expanded="false" aria-label="${esc(title)} 영상 보며 연습" title="영상 보며 연습">${IC2.play}</button>`
    : auJ ? `<button type="button" class="c2-i c2-view" data-yp-audio data-yp-mp3="${auJ}" aria-expanded="false" aria-label="${esc(title)} 듣기" title="듣기">${IC2.play}</button>`
    : yt ? `<a class="c2-i c2-view" href="${esc(yt)}" target="_blank" rel="noopener" aria-label="${esc(title)} 듣기" title="듣기">${IC2.play}</a>` : '';
  const sheetBtn = mine.length ? `<button type="button" class="c2-i c2-view" data-cn-svopen aria-expanded="false" aria-label="${esc(title)} 악보 보기" title="악보 보기${mine.length > 1 ? ` (${mine.length}개)` : ''}">${IC2.sheet}</button>` : '';
  const ed = editable && !mini ? `<button type="button" class="c2-i c2-ed" data-c2-pen aria-expanded="false" aria-label="${esc(title)} 고치기" title="곡 정보 고치기">${IC2.pen}</button>${side ? '' : `<button type="button" class="c2-i c2-ed c2-grip" data-cn-grip aria-label="끌어서 순서 바꾸기 (위·아래 방향키로도 옮겨요)" title="끌어서 순서 바꾸기">${IC2.grip}</button>`}` : '';
  const jp = jumps && jumps[s['ID']];
  const jump = jp && !mini ? `<button type="button" class="c2-jump c2-view" data-rp-jump="${esc(jp.src)}" data-rp-t="${jp.t}" data-rp-song="${esc(title)}" data-rp-kind="${esc(jp.kind || '')}" title="${jp.kind} ${jp.video ? '영상' : '녹음'} — 이 곡 시작(${mmss(jp.t)})부터 재생">${jp.kind} ${jp.video ? '영상' : '녹음'} ${mmss(jp.t)}부터</button>` : '';
  return `<div class="cn-song c2${mini ? ' mini' : ''}${side ? ' side' : ''}" id="song-${esc(s['ID'])}" data-song="${esc(s['ID'])}">
    <div class="c2-row">
      <span class="c2-no${side ? '' : ' cn-no'}">${side ? '' : esc(index)}</span>
      <span class="c2-t">${side ? `<small>${isFinal ? '설교 후' : '폐회송'}</small>` : ''}<b>${esc(title)}</b>${changedChip(changed && changed[s['ID']])}${s['팀'] && !mini ? `<i>${esc(s['팀'])}</i>` : ''}</span>
      <span class="c2-k">${keyT || bpm ? `<b><small>Key</small> ${esc(keyT || '–')}</b><b><small>BPM</small> ${esc(bpm || '–')}</b>` : ''}</span>
      ${mini ? '' : `<div class="c2-f">${s['송폼'] ? formChips(s['송폼']) : ''}</div>`}
      <span class="c2-acts">${play}${sheetBtn}${ed}</span>
      ${!mini && (s['비고'] || jump) ? `<div class="c2-n">${s['비고'] ? noteHtml(s['비고'], tagSet) : ''}${jump}</div>` : ''}
    </div>
    ${vid || au.length ? '<div class="yp" data-yp-host hidden></div>' : ''}
    ${mini ? sheetPanelHtml(s, sheets, false) : sheetPanelHtml(s, sheets, editable)}
    ${rf.length ? `<details class="c2-ref"><summary>참고 음원 ${rf.length}개</summary>${songRefHtml(s, rf, false, back, true)}</details>` : ''}
    ${editable && !mini ? songEditHtml(s, { roster, byPos, back, isClosing, refs }) : ''}
  </div>`;
}
/** 악보 — 아이콘을 누르면 펼쳐지는 칸(쪽마다 그림). 지우기 · 자르기 · 순서는 고칠 때만 · 악보가 없으면 고칠 때 「악보가 없어요. 올리기」 */
function sheetPanelHtml(s, sheets, editable) {
  const html = songSheetsHtml(s, sheets, editable, '', { split: true });
  return html;
}
/** 곡 정보 고치기 — 연필을 누르면 열림 (제목 · 원곡팀 · Key · BPM · 송폼 · 유튜브 · 설명 · 지난 콘티에서 가져오기 · 참고 음원 · 삭제) */
function songEditHtml(s, { roster, byPos, back, isClosing, refs }) {
  return `<details class="ph-row-edit cn-edit c2-ed">
      <summary>곡 정보 고치기</summary>
      <form method="post" action="/conti/songs/edit" class="ph-inlineform">
        <input type="hidden" name="__row" value="${s.__row}">
        <input type="hidden" name="team" value="${esc(s['팀ID'])}">${rowHidden(s)}
        <input type="hidden" name="ID" value="${esc(s['ID'])}"><input type="hidden" name="만든시각" value="${esc(s['만든시각'] || '')}">
        <input type="hidden" name="구분" value="${esc(s['구분'])}"><input type="hidden" name="순서" value="${esc(s['순서'])}">
        <input type="hidden" name="_base" value="${esc(JSON.stringify({ '제목': s['제목'] || '', '팀': s['팀'] || '', 'Key': s['Key'] || '', 'BPM': s['BPM'] || '', '송폼': s['송폼'] || '', '유튜브': s['유튜브'] || '', '비고': s['비고'] || '' }))}">${back ? `<input type="hidden" name="back" value="${esc(back)}">` : ''}
        <input type="text" name="제목" value="${esc(s['제목'])}" placeholder="곡 제목" required>
        <div class="ph-inline3">
          <input type="text" name="팀" value="${esc(s['팀'] || '')}" placeholder="원곡팀">
          <input type="text" name="Key" value="${esc(s['Key'] || '')}" placeholder="Key">
          <input type="text" name="BPM" value="${esc(s['BPM'] || '')}" placeholder="BPM" inputmode="numeric">
        </div>
        ${songFormBuilderHtml(s['송폼'], `s${s.__row}`)}
        <div class="ph-field"><label>유튜브</label>${youtubeFieldHtml(s['유튜브'])}</div>
        <label>설명</label>
        <textarea name="비고" rows="3" placeholder="간주 · 전조 · 반복 등 — 세션을 부르려면 @일렉 · @피아노 · @홍길동">${esc(s['비고'] || '')}</textarea>
        ${atTagsHtml(roster, byPos)}
        <button class="ph-btn pri" type="submit">저장</button>
      </form>
      <form method="post" action="/conti/songs/delete" onsubmit="return confirm('이 곡을 지울까요?')">
        <input type="hidden" name="__row" value="${s.__row}">
        <input type="hidden" name="team" value="${esc(s['팀ID'])}">${rowHidden(s)}
        <button class="ph-row-del" type="submit" style="width:100%;" title="삭제">${ui.icon('close')} 이 곡 삭제</button>
      </form>
      ${isClosing ? '' : `<details class="cn-pull" data-cn-pull data-id="${esc(s['ID'])}" data-title="${esc(s['제목'] || '')}">
        <summary>${ui.icon('folder')} 지난 콘티에서 송폼 · 유튜브 · 악보 가져오기</summary>
        <template data-cn-pullhidden><input type="hidden" name="team" value="${esc(s['팀ID'])}">${rowHidden(s)}<input type="hidden" name="target" value="${esc(s['ID'])}">${back ? `<input type="hidden" name="back" value="${esc(back)}">` : ''}</template>
        <input type="search" class="cn-pullq" value="${esc(s['제목'] || '')}" placeholder="곡 제목으로 찾기" data-cn-pullq autocomplete="off">
        <div class="cn-pulllist" data-cn-pulllist><p class="ph-sub">불러오는 중…</p></div>
      </details>`}
      ${songRefHtml(s, refs, true, back)}
    </details>`;
}
function songCardWide(s, { editable, roster, byPos, sheets, tagSet, index, kind, bigForm, jumps, sheetTools, refs, back, changed }) {
  const isFinal = kind === '결단';
  const isClosing = kind === '폐회송';
  const yt = s['유튜브'] ? ytLinkOf(s['유튜브']) : '';
  const bpm = String(s['BPM'] || '').trim();
  const edit = '';                                                         // 이 화면은 읽기 전용
  const jp = jumps && jumps[s['ID']];                                        // 녹음 · 영상에서 이 곡이 시작하는 곳부터
  const jumpBtn = jp ? `<button type="button" class="cn-recjump" data-rp-jump="${esc(jp.src)}" data-rp-t="${jp.t}" data-rp-song="${esc(s['제목'] || '')}" data-rp-kind="${esc(jp.kind || '')}" title="${jp.kind} ${jp.video ? '영상' : '녹음'} — 이 곡 시작(${mmss(jp.t)})부터 재생">${ui.icon(jp.video ? 'play' : 'headphones')}<span>${jp.video ? '영상' : '녹음'} ${mmss(jp.t)}</span></button>` : '';
  const keyCell = s['Key'] ? `<span class="cn-cell key"><i>KEY</i><b>${esc(String(s['Key']).replace(/\s*-+>\s*/g, '→'))}</b></span>` : '';
  const bpmCell = bpm ? `<span class="cn-cell bpm"><i>BPM</i><svg class="cn-metro" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l3.5 18h-13z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 15l5-9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><b>${esc(bpm)}</b></span>` : '';
  const ytBtn = yt ? `<a class="cn-cell cn-ytlink yt" href="${esc(yt)}" target="_blank" rel="noopener" title="유튜브 영상" aria-label="유튜브 영상">${YT_MARK}</a>` : '';
  const vid = youtube.idOf(s['유튜브']);                                      // 이 곡부터 바로 듣기 — 위 "유튜브 이어 듣기" 플레이어를 이 곡에서 시작 (public/js/conti-tools.js)
  const playCell = vid ? `<button type="button" class="cn-cell cn-playhere" data-cn-playat="${esc(vid)}" aria-label="${esc((s['제목'] || '이 곡') + ' 바로 듣기')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg><b>듣기</b></button>` : '';
  const info = keyCell + bpmCell + playCell;                                              // V13 — 위 오른쪽은 Key · BPM 만, 유튜브 · 녹음은 아래 줄로
  return `<div class="cn-song${isFinal ? ' fin' : ''}${isClosing ? ' clo' : ''}" id="song-${esc(s['ID'])}" data-song="${esc(s['ID'])}">
    <div class="cn-shead">
      <span class="cn-no">${isFinal ? ui.icon('cross') : isClosing ? ui.icon('pray') : esc(index)}</span>
      <span class="cn-tb"><span class="cn-ti">${esc(s['제목'] || '(제목 없음)')}${changedChip(changed && changed[s['ID']])}</span>${s['팀'] ? `<span class="cn-team">${esc(s['팀'])}</span>` : ''}</span>
      ${info ? `<div class="cn-info" aria-label="곡 정보">${info}</div>` : ''}
      ${editable && !isFinal && !isClosing ? `<button type="button" class="cn-grip" data-cn-grip aria-label="끌어서 순서 바꾸기 (위·아래 방향키로도 옮겨요)" title="끌어서 순서 바꾸기"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="3.5" r="1.3"/><circle cx="10.5" cy="3.5" r="1.3"/><circle cx="5.5" cy="8" r="1.3"/><circle cx="10.5" cy="8" r="1.3"/><circle cx="5.5" cy="12.5" r="1.3"/><circle cx="10.5" cy="12.5" r="1.3"/></svg></button>` : ''}
    </div>
    ${s['송폼'] ? `<div class="cn-sec cn-sec-form"><span class="cn-lab">송폼</span>${bigForm ? formBig(s['송폼'] || '') : formChips(s['송폼'] || '')}</div>` : ''}
    ${s['비고'] ? `<div class="cn-snote">${noteHtml(s['비고'], tagSet)}</div>` : ''}
    ${songSheetsHtml(s, sheets, editable, ytBtn.replace('</a>', '<span>유튜브</span></a>') + jumpBtn + edit, { tools: sheetTools })}
    ${songRefHtml(s, refs, editable, back)}
  </div>`;
}
/** 방송팀(PPT) 보기 전용 링크 칸 — 링크가 있으면 보여 주고 복사, 관리자는 만들기 · 새로 바꾸기 */
function guestPanel(req, team, scope, token, isAdmin, open) {
  if (!token && !isAdmin) return '';
  const url = token ? `${req.protocol}://${req.get('host')}${prefixOf(req)}/b/${token}` : '';
  const form = (label, confirmMsg, cls) => `<form method="post" action="/conti/guest-link" class="cn-glform"${confirmMsg ? ` onsubmit="return confirm('${confirmMsg}')"` : ''}>
      <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<button class="cn-mini${cls || ''}" type="submit">${label}</button></form>`;
  return `<details class="cn-guestlink"${token && !open ? '' : ' open'}>
    <summary>${ui.icon('link')} 방송팀 보기 링크</summary>
    <p class="ph-sub">로그인 없이 <b>예배 콘티 · 스케줄표</b> 두 화면만 볼 수 있는 링크예요. 고칠 수는 없고 댓글만 남길 수 있어요.</p>
    ${token ? `<div class="cn-glrow"><input type="text" readonly value="${esc(url)}" aria-label="방송팀 보기 링크" onfocus="this.select()">
        <button type="button" class="cn-mini" data-cn-copy="${esc(url)}">${ui.icon('clipboard')} 복사</button></div>
      <p class="ph-msg cn-toolmsg" data-cn-copymsg role="status"></p>` : '<p class="ph-sub">아직 만들지 않았어요.</p>'}
    ${isAdmin ? (token ? form('새 링크로 바꾸기', '새 링크로 바꾸면 예전 링크는 바로 쓸 수 없어요. 바꿀까요?') : form('링크 만들기', '', ' ph-pri')) : ''}
  </details>`;
}
/** 객원 공유 링크 칸 — 이 날 스케줄에 객원(팀원 명단에 없거나 객원 멤버)이 있으면 나타남. 로그인 없이 그날 콘티 · 라이브 악보 · 녹음을 팀원처럼 */
function guestDayNames(byPos, roster, infoMap) {
  const set = new Set();
  Object.keys(byPos || {}).forEach((k) => (byPos[k] || []).forEach((x) => {
    const n = String(x['이름'] || '').trim();
    if (n && (roster.indexOf(n) === -1 || (infoMap[n] && infoMap[n].객원))) set.add(n);
  }));
  return Array.from(set);
}
function guestDayPanel(req, team, scope, token, names, isAdmin, open) {
  const url = token ? `${req.protocol}://${req.get('host')}${prefixOf(req)}/g/${token}` : '';
  const form = (label, confirmMsg, cls) => `<form method="post" action="/conti/guest-day-link" class="cn-glform"${confirmMsg ? ` onsubmit="return confirm('${confirmMsg}')"` : ''}>
      <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<button class="cn-mini${cls || ''}" type="submit">${label}</button></form>`;
  const none = !names.length;       // 객원으로 보이는 분이 없는 날 — 관리자가 필요할 때 직접 만들 수 있게 접어서 둠
  return `<details class="cn-guestlink cn-guestday"${open && !none ? ' open' : ''}>
    <summary>${ui.icon('link')} 객원 공유 링크 <small>· ${none ? '직접 만들기' : esc(names.join(', '))}</small></summary>
    <p class="ph-sub">${none ? '이 날 편성에는 객원으로 등록된 분이 없어요. 팀원 명단에 있는 분을 객원처럼 부를 때도 쓸 수 있어요. ' : '객원이 서는 날이에요. '}이 링크를 보내면 <b>로그인 없이 이 날의 콘티 · 라이브 악보 · 녹음</b>을 팀원처럼 쓸 수 있어요. 다른 날이나 다른 메뉴는 열리지 않아요.</p>
    ${token ? `<div class="cn-glrow"><input type="text" readonly value="${esc(url)}" aria-label="객원 공유 링크" onfocus="this.select()">
        <button type="button" class="cn-mini" data-cn-copy="${esc(url)}">${ui.icon('clipboard')} 복사</button></div>
      <p class="ph-msg cn-toolmsg" data-cn-copymsg role="status"></p>` : (none && isAdmin ? '<p class="ph-sub">아직 만들지 않았어요.</p>' : '<p class="ph-sub">링크를 만들지 못했어요. 잠시 뒤 다시 열어 주세요.</p>')}
    ${isAdmin ? (token ? form('새 링크로 바꾸기', '새 링크로 바꾸면 예전 링크는 바로 쓸 수 없어요. 바꿀까요?') : (none ? form('링크 만들기', '', ' ph-pri') : '')) : ''}
  </details>`;
}
const ytLinkOf = (link) => { link = String(link || '').trim(); return /^[A-Za-z0-9_-]{11}$/.test(link) ? 'https://youtu.be/' + link : link; };
/** 링크는 http(s) 만 걸어 줍니다 (javascript: 같은 주소 방지) */
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');

/* ---------- 이전 콘티에서 가져오기 (곡 입력 위쪽) ---------- */
const DOW_KO = ['주일', '월', '화', '수', '목', '금', '토'];
const fmtDay = (d) => { const x = new Date(d + 'T12:00:00'); return `${x.getMonth() + 1}월 ${x.getDate()}일(${DOW_KO[x.getDay()]})`; };
const songNorm = (t) => String(t || '').toLowerCase().replace(/[\s\-_.·,!?'"()\[\]]/g, '');
/** 「이전 콘티에서 가져오기」 자료 — 이 예배(scope) 말고 우리 팀이 부른 모든 곡(부른 날마다 한 줄)과 그날 섰던 멤버, 그리고 오늘 이 콘티에 서는 멤버.
 *  곡별 · 찬양팀별 · Key별 · 날짜별 묶기와 멤버 겹침 계산은 화면(public/js/conti-tools.js importRender)에서 */
const BAND_SKIP = new Set(['음향', 'PPT', '방송총괄']);
async function historyFor(team, scope) {
  const [songs, evs, assigns, sheets] = await Promise.all([sheetsDb.readAll('찬양콘티'), specialServices(team), sheetsDb.readAll('찬양편성'), sheetsDb.readAll('악보저장소')]);
  const evName = new Map(evs.map((e) => [e['ID'], e['이름']]));
  const nSheets = new Map();
  sheets.forEach((f) => { if (f['팀ID'] === team && f['곡ID'] && f['파일링크']) nSheets.set(f['곡ID'], (nSheets.get(f['곡ID']) || 0) + 1); });
  const keyOf = (r) => (r['행사ID'] ? 'ev-' + r['행사ID'] : String(r['날짜']));
  const days = {}, list = [], have = [];
  songs.forEach((r) => {
    if (r['팀ID'] !== team || r['구분'] === '폐회송' || !String(r['제목'] || '').trim()) return;
    if (inScope(r, scope)) { if (r['구분'] !== '결단') have.push(songNorm(r['제목'])); return; }
    if (scope.date && String(r['날짜'] || '') > scope.date) return;                       // 「이전」 콘티만 — 미리 짜 둔 뒤 날짜는 뺌
    const k = keyOf(r);
    if (!days[k]) days[k] = { d: String(r['날짜'] || ''), e: r['행사ID'] ? (evName.get(r['행사ID']) || '주일 외 찬양') : '', m: [] };
    list.push({ id: r['ID'], t: String(r['제목']).trim(), n: songNorm(r['제목']), tm: String(r['팀'] || '').trim(), k: String(r['Key'] || '').trim(), b: String(r['BPM'] || '').trim(), f: kakaoLib.formText(r['송폼']) || '',
      y: r['유튜브'] ? 1 : 0, s: nSheets.get(r['ID']) || 0, x: r['구분'] === '결단' ? 1 : 0, o: Number(r['순서'] || 0), D: k });
  });
  const ORDER = [].concat(...POSITION_ROWS), today = [];
  assigns.forEach((r) => {
    const name = String(r['이름'] || '').trim(), pos = canonicalPosition(String(r['포지션'] || '').trim());
    if (r['팀ID'] !== team || !name || BAND_SKIP.has(pos)) return;
    const to = inScope(r, scope) ? today : (days[keyOf(r)] || {}).m;
    if (to) to.push([pos, name, honorific.forPos(pos, name, false)]);
  });
  const byPos = (a, b) => (ORDER.indexOf(a[0]) + 1 || 99) - (ORDER.indexOf(b[0]) + 1 || 99);
  today.sort(byPos); Object.values(days).forEach((d) => d.m.sort(byPos));
  return { songs: list.slice(-4000), days, today, have };
}
router.get('/conti/songs/history.json', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const team = String(req.query.team || req.ctx.current).trim();
  if (!req.ctx.teams.includes(team)) return res.status(403).json({ ok: false });
  try { res.json(Object.assign({ ok: true }, await historyFor(team, scopeFrom(req.query)))); }
  catch (e) { console.error('[이전 콘티 목록 실패]', e.message); res.status(500).json({ ok: false }); }
});
function importHtml(team, scope, kind) {
  const qs = new URLSearchParams({ team }); if (scope.event) qs.set('event', scope.event); qs.set('date', scope.date || '');
  const view = (v, t, on) => `<button type="button" role="tab" data-ci-view="${v}" aria-selected="${on}">${t}</button>`;
  return `<form method="post" action="/conti/songs/import" class="ci cn-importform" data-cn-import data-src="/conti/songs/history.json?${esc(qs.toString())}">
      <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<input type="hidden" name="구분" value="${kind}">
      <div class="ci-views" role="tablist" aria-label="보기">${view('song', '곡별', true)}${view('team', '찬양팀별', false)}${view('key', 'Key별', false)}${view('day', '날짜별', false)}</div>
      <div class="ci-find"><input type="search" class="cn-isearch" placeholder="곡 제목이나 찬양팀 이름으로 찾기" aria-label="곡 제목이나 찬양팀 이름으로 찾기" data-cn-isearch autocomplete="off">
        <select data-ci-sort aria-label="순서"><option value="recent">최근에 부른 순</option><option value="count">많이 부른 순</option><option value="same">이번 멤버와 많이 겹치는 순</option></select></div>
      <div class="ci-today" data-ci-today></div>
      <div class="ci-list" data-ci-list aria-live="polite"><p class="ph-sub">이전 콘티를 불러오는 중…</p></div>
      <div class="ci-picked" data-ci-picked hidden></div>
      <div class="a13-bar ci-bar"><div class="ci-opts"><label><input type="checkbox" name="악보" value="1" checked> 악보도 함께</label><label><input type="checkbox" name="설명" value="1"> 설명도 함께</label></div>
        <button class="a13-go" type="submit" data-ci-go disabled>곡을 골라 주세요</button></div>
    </form>`;
}

/** 설교 후 찬양 — "콘티 마지막 곡과 같아요" 체크하면 오늘 콘티에서 골라 그대로 가져옴 */
function sameAsHtml(team, scope, conti) {
  if (!conti.length) return '';
  const last = conti[conti.length - 1];
  return `<form method="post" action="/conti/songs/import" class="cn-same" data-cn-same>
    <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<input type="hidden" name="구분" value="결단"><input type="hidden" name="악보" value="1">
    <label class="cn-samechk"><input type="checkbox" data-cn-sametoggle><span>콘티 마지막 곡과 같아요</span><em>${esc(last['제목'])}</em></label>
    <div class="cn-samebody" hidden>
      <p class="ph-sub">오늘 콘티에서 한 곡을 골라 그대로 가져옵니다 (Key · 송폼 · 유튜브 · 악보까지).</p>
      ${conti.map((r, i) => `<label class="cn-ichk"><input type="radio" name="곡" value="${esc(r['ID'])}"${r === last ? ' checked' : ''}><span class="t"><b>${i + 1}</b>${esc(r['제목'])}</span><span class="m">${esc([r['Key'], r['BPM'] && `${r['BPM']}BPM`].filter(Boolean).join(' · '))}</span></label>`).join('')}
      <button class="ph-btn pri" type="submit">설교 후 찬양으로 넣기</button>
    </div>
  </form>`;
}

const ADD_IC = {
  yt: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#C6A664" stroke-width="1.3" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5.5" width="19" height="13"></rect><path d="M10 9.5v5l4.5-2.5z" fill="#C6A664"></path></svg>',
  up: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#17201C" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4M7.5 8.5L12 4l4.5 4.5M4.5 19.5h15"></path></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="M20 20l-4.2-4.2"></path></svg>',
  link: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"></path></svg>',
  plus: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#C6A664" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>',
};
/** 한 곡 올리기 폼 (디자인 "찬양 올리기") — pick=true 면 "어디에 넣을까요" (콘티 · 설교 후 찬양 · 폐회송) 를 고름 */
function addOneForm(kind, team, scope, roster, byPos, pick) {
  const uid = `new${kind === '결단' ? 'f' : kind === '폐회송' ? 'x' : 'c'}`;
  const lbl = kind === '결단' ? '설교 후 찬양' : kind === '폐회송' ? '폐회송' : '콘티';
  const sec = (t, extra) => `<div class="a13-sh"><h3>${t}</h3><span></span>${extra || ''}</div>`;
  return `<form method="post" action="/conti/songs" enctype="multipart/form-data" class="a13-form">
      <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}
      ${pick ? `<fieldset class="a13-kind"><legend>어디에 넣을까요</legend><div>
        ${[['콘티', '콘티'], ['결단', '설교 후 찬양'], ['폐회송', '폐회송']].map(([v, t]) => `<label><input type="radio" name="구분" value="${v}"${v === kind ? ' checked' : ''}>${t}</label>`).join('')}
      </div></fieldset>` : `<input type="hidden" name="구분" value="${kind}">`}
      <div class="a13-title"><label for="a13t-${uid}">찬양 제목 <b>*</b></label>
        <input id="a13t-${uid}" type="text" name="제목" placeholder="찬양 제목" required autocomplete="off">
        <small>라이브러리에 있는 곡이면 Key · 송폼 · 악보가 자동으로 채워져요</small></div>
      <div class="a13-meta">
        <label><span>원곡팀</span><input type="text" name="팀" placeholder="예: 마커스"></label>
        <label><span>Key</span><input class="num" type="text" name="Key" placeholder="G"></label>
        <label><span>BPM</span><input class="num" type="text" name="BPM" inputmode="numeric" placeholder="72"></label>
      </div>
      <div class="a13-yt">${youtubeFieldHtml('')}
        <small>찬양 제목만 있어도 찾아요 · 원곡팀을 넣으면 더 정확해져요 · 골라 두면 여기에 영상이 붙어요</small></div>
      <section class="a13-sec">${sec('송폼')}
        <input type="text" id="ph-sform-${esc(uid)}" name="송폼" class="ph-songform-value a13-sfin" value="" placeholder="송폼 직접 (예: V1-C-V2-C-B-C)">
        <div class="ph-sfb a13-sfb" data-ph-sfb-host data-ph-sfb-input="ph-sform-${esc(uid)}"></div>
      </section>
      <section class="a13-sec">${sec('악보', '<em>선택</em>')}
        <label class="a13-drop">${ADD_IC.up}<b>PDF · 사진 올리기</b><small data-a13-files>여러 장 가능 · 순서는 올린 뒤 바꿀 수 있어요</small>
          <input type="file" name="파일" accept=".pdf,image/*" multiple onchange="var s=this.parentNode.querySelector('[data-a13-files]');if(s)s.textContent=this.files.length?Array.prototype.map.call(this.files,function(f){return f.name}).join(' · '):'여러 장 가능 · 순서는 올린 뒤 바꿀 수 있어요'"></label>
        <div class="a13-two">
          <button type="button" data-sheet-search data-pick="1">${ADD_IC.search}웹에서 악보 찾기</button>
          <button type="button" onclick="var i=this.closest('.a13-sec').querySelector('.a13-link');i.hidden=!i.hidden;if(!i.hidden)i.focus()">${ADD_IC.link}링크로 넣기</button>
          <span class="ss-picked" hidden></span>
        </div>
        <input class="a13-link" type="text" name="링크" placeholder="악보 링크 (파일 대신)" hidden>
      </section>
      <section class="a13-sec">${sec('설명')}
        <textarea name="비고" rows="3" placeholder="간주 · 전조 · 반복 등" aria-label="설명"></textarea>
        ${atTagsHtml(roster, byPos)}
      </section>
      <div class="a13-bar">
        <button type="button" class="a13-cancel" onclick="var w=this.closest('[data-v13-add]');var b=w&&w.closest('.ph-card')&&w.closest('.ph-card').querySelector('.v13-addbtn');if(b)b.click();else{var d=this.closest('details');if(d)d.open=false}">취소</button>
        <button type="submit" class="a13-go">${ADD_IC.plus}<span>${pick ? '콘티에 추가' : lbl + ' 넣기'}</span></button>
      </div>
    </form>`;
}

/** 콘티에 곡 올리기 — 「이전 콘티에서 가져오기」 · 「새로운 곡 만들기」 두 가지 중 하나를 고름. open: 아직 곡이 없으면 처음부터 펼쳐 둠 */
function songForm(kind, team, scope, roster, byPos, open) {
  const label = kind === '결단' ? '설교 후 찬양' : kind === '폐회송' ? '폐회송' : '콘티';
  if (kind !== '콘티') {
    return `<div class="v13-addwrap"><details class="ph-add a13-mini"><summary>+ ${label} 올리기</summary>${addOneForm(kind, team, scope, roster, byPos, false)}</details></div>`;
  }
  const way = (v, ic, t, sub) => `<button type="button" role="tab" aria-selected="false" data-ci-way="${v}">${ic}<b>${t}</b><small>${sub}</small></button>`;
  return `<div class="v13-addwrap a13" data-v13-add${open ? '' : ' hidden'}>
  <div role="tablist" aria-label="올리는 방법" class="ci-ways">${way('past', ui.icon('folder'), '이전 콘티에서 가져오기', '전에 부른 곡을 Key · 송폼 · 악보까지')}${way('new', ui.icon('pencil'), '새로운 곡 만들기', '제목부터 새로 적어 올리기')}</div>
  <div data-a13-p="past" hidden class="a13-imp">${importHtml(team, scope, kind)}</div>
  <div data-a13-p="new" hidden>${addOneForm(kind, team, scope, roster, byPos, true)}</div>
  </div>`;
}
const lastTitle = (w) => (w.conti.length ? String(w.conti[w.conti.length - 1]['제목'] || '') : '');
/** 「설교 후」 줄 — 기본 안내(찬송가 · 기도 반주는 마지막 곡)와 그 자리에서 바꾸기 */
function afterRow(team, scope, w) {
  const n = w.after || { m: '' }, last = lastTitle(w), now = afterSermon.words(n, last), def = afterSermon.words({ m: '' }, last), lst = afterSermon.words({ m: 'last' }, last);
  const opt = (v, main, sub) => `<label><input type="radio" name="m" value="${v}"${n.m === v ? ' checked' : ''}><span><b>${esc(main)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span></label>`;
  return `<div class="c2-none c2-aft"><span>설교 후</span><details><summary><span class="c2-aftw"><b>${esc(now.main)}</b>${now.sub ? `<small>${esc(now.sub)}</small>` : ''}</span><i>바꾸기</i></summary>
      <form method="post" action="/conti/after-sermon" class="c2-aftf"><input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}
        ${opt('', def.main + ' (기본)', def.sub)}${opt('last', lst.main, lst.sub)}${opt('text', '다른 곡 · 직접 적기', '')}
        <input type="text" name="t" value="${esc(n.t || '')}" maxlength="${afterSermon.MAX}" placeholder="예: 은혜 1절 부르고 기도" aria-label="설교 후 찬양 직접 적기">
        <button class="ph-btn pri" type="submit">저장</button>
        ${w.final.length ? '' : '<p>악보나 유튜브까지 넣을 곡이면 「콘티 고치기」의 「설교 후 찬양 올리기」로 올려 주세요.</p>'}
      </form></details></div>`;
}
/** 「찬양」 카드 — 곡 목록 하나에 콘티 · 설교 후 · 폐회송까지. 올리기 · 변경기록 · 순서 · 고치기는 「콘티 고치기」 를 눌렀을 때만 */
function songsCard({ team, scope, w, songCtx, roster, byPos, histHref, chPick }) {
  const empty = !w.conti.length, one = (x, kind) => songCard(x, Object.assign({ index: 1, kind }, songCtx));
  const none = (t) => `<div class="c2-none"><span>${t}</span><em>아직 안 정했어요</em></div>`;
  return `<div class="ph-card top-accent c2-card" data-c2="${esc(team + '|' + (scope.event || scope.date))}">
    <div class="c2-head"><h2 class="ph-h2">찬양${empty ? '' : ` ${w.conti.length}곡`}</h2><button type="button" data-c2-edit aria-pressed="false">콘티 고치기</button></div>
    <div class="c2-tools${empty ? '' : ' c2-ed'}">${addBtn(empty)}<a class="c2-tool c2-ed" href="${esc(histHref)}" title="누가 · 언제 · 무엇을 바꿨는지 · 되돌리기">변경기록</a></div>
    ${songForm('콘티', team, scope, roster, byPos, empty)}
    ${w.conti.length > 1 ? `<form method="post" action="/conti/songs/reorder" class="cn-rbar" data-cn-rbar hidden>
      <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<input type="hidden" name="ids" value="" data-cn-rids>
      <p class="cn-rhint">순서를 바꿨어요. 저장할까요?</p>
      <div class="cn-rbtns"><button type="button" class="cn-mini" data-cn-rcancel>취소</button><button type="submit" class="cn-mini pri">순서 저장</button></div>
    </form>` : ''}
    <div class="cn-songs" data-cn-sortable>${empty ? '<p class="ph-sub cn-empty">아직 곡이 없어요. 인도자가 곡을 올리면 알림으로 알려 드려요.</p>' : w.conti.map((x, i) => songCard(x, Object.assign({ index: i + 1, kind: '콘티' }, songCtx))).join('')}</div>
    <div class="c2-after">${w.final.map((x) => one(x, '결단')).join('')}${afterSermon.visible(w.after, w.final.length) ? afterRow(team, scope, w) : ''}${w.closing.length ? w.closing.map((x) => one(x, '폐회송')).join('') : none('폐회송')}</div>
    <div class="c2-ed c2-afteradd">${w.final.length ? '' : sameAsHtml(team, scope, w.conti) + songForm('결단', team, scope, roster, byPos, false)}${chPick || ''}${w.closing.length ? '' : songForm('폐회송', team, scope, roster, byPos, false)}${packBox(team, scope, w)}</div>
  </div>`;
}
const addBtn = (open) => `<button type="button" class="v13-addbtn" aria-expanded="${!!open}" onclick="var w=this.closest('.ph-card').querySelector('[data-v13-add]');if(!w)return;w.hidden=!w.hidden;this.setAttribute('aria-expanded',String(!w.hidden));this.textContent=w.hidden?'곡 추가':'닫기';if(!w.hidden)w.scrollIntoView({block:'nearest'})">${open ? '닫기' : '곡 추가'}</button>`;

function sheetItem(s, editable) {
  return `<div class="ph-list-item">
    <div class="ph-li-main"><a class="ph-li-link strong" href="${esc(s['파일링크'])}" target="_blank" rel="noopener">${ui.icon('page')} ${esc(s['제목'] || '악보')}</a>
      <div class="ph-li-sub">${esc(honorific.forTeam(s['팀ID'], s['올린사람'] || ''))}</div></div>
    ${editable ? annoLink(s) : ''}
    ${editable ? `<form method="post" action="/conti/sheets/delete" onsubmit="return confirm('악보를 지울까요?\\n\\n「${jsq(s['제목'] || '악보')}」\\n\\n지운 악보는 변경기록에서 되돌릴 수 있어요.')">
      <input type="hidden" name="__row" value="${s.__row}">
      <input type="hidden" name="team" value="${esc(s['팀ID'])}">${rowHidden(s)}
      <button class="ph-row-del" type="submit" title="삭제" aria-label="삭제">${ui.icon('close')}</button>
    </form>` : ''}
  </div>`;
}

/** 패키지 악보 한 개를 곡별로 나누는 칸 — PDF 의 쪽을 곡마다 정해 두면 그 쪽 범위가 곡(곡ID)에 묶여 저장돼, 다른 주 콘티에 그 곡을 넣을 때 악보가 따라와요.
 *  (쪽을 자동으로 찾는 일은 public/js/conti-tools.js [data-cn-split] 가 PDF 글자에서 곡 제목을 찾아 채워 줌 — 고칠 수 있음) */
/** 머리말 · 자르기를 적용해 다시 만든 곡 악보 줄 — 메모에 원본 링크 · 쪽 · 자르기 · 머리말 여부를 남겨 둠 (lib/sheetHeaders.js).
 *  (화면의 "저장됨" 표시 · 다시 나누기 · 인쇄용 PDF 가 원본을 그대로 쓰는 데 씀) → { spec, link(원본), crop, header } | null */
function splitOrigin(row) {
  const h = sheetHeaders.parse(row);
  return h ? { spec: h.spec, link: h.src, crop: h.crop, header: h.header } : null;
}

/** 이 묶음 악보(link)에서 곡마다 지금 연결된 페이지 → { 곡ID: { spec, header, row } } */
function packLinks(link, songIds, sheets) {
  const out = {};
  (sheets || []).forEach((f) => {
    if (!songIds.has(f['곡ID'])) return;
    const o = splitOrigin(f);
    if (o ? o.link === link && o.spec : f['파일링크'] === link && f['쪽']) out[f['곡ID']] = { spec: o ? o.spec : pageSpec.cleanSpec(f['쪽']), header: !!(o && o.header), row: f };
  });
  return out;
}
/** 이미 올린 묶음 악보(여러 곡이 든 PDF)의 곡별 페이지를 다시 정하는 칸 (public/js/conti-tools.js mountSplit) */
function packForm(team, scope, songs, sheets, s) {
  const ids = new Set(songs.map((g) => g.id));
  const saved = packLinks(s['파일링크'], ids, sheets);
  const has = Object.keys(saved).length > 0;
  const own = new Set((sheets || []).filter((f) => f['곡ID'] && !(saved[f['곡ID']] && saved[f['곡ID']].row === f)).map((f) => f['곡ID']));   // 따로 올린 악보가 이미 있는 곡 — 자동으로 채우지 않음
  const header = !has || Object.keys(saved).some((k) => saved[k].header);
  return `<form method="post" action="/conti/sheets/split" class="cn-splitform" data-cn-split data-has="${has ? 1 : 0}" data-src="/sheet/${esc(liveStore.sheetIdOf(team, s['파일링크']))}">
      <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<input type="hidden" name="파일링크" value="${esc(s['파일링크'])}">
      <p class="ph-sub cn-splithint" data-cn-splithint role="status">악보를 읽는 중…</p>
      <div data-cn-splitbody>
        <div class="cn-splitrows">${songs.map((g, i) => `<label class="cn-splitrow" data-cn-splitrow><span class="cn-splitn">${g.kind === '결단' ? '설교 후' : g.kind === '폐회송' ? '폐회송' : i + 1}</span><span class="cn-splitt">${esc(g.title)}${own.has(g.id) ? '<small>악보 있음</small>' : ''}</span><input type="text" inputmode="text" name="쪽_${esc(g.id)}" data-cn-pages="${esc(g.title)}"${own.has(g.id) ? ' data-own="1"' : ''} value="${esc((saved[g.id] || {}).spec || '')}" placeholder="페이지" maxlength="40" autocomplete="off" aria-label="${esc(g.title)} 페이지"></label>`).join('')}</div>
        <p class="ph-sub cn-splittip">곡을 고르고 아래에서 그 곡이 <b>시작하는 페이지</b>를 누르세요. 다음 곡 앞까지 알아서 이어져요. (직접 적어도 돼요 — 예: 2-3)</p>
        <div class="cn-splitthumbs" data-cn-splitthumbs></div>
        <label class="ph-hdrchk cn-splithdr"><input type="checkbox" name="header" value="1"${header ? ' checked' : ''}> 자르고 머리말 달기 <small>곡마다 악보 영역만 잘라 제목 · KEY · BPM · 송폼을 달아요. 끄면 원본 페이지 그대로 보여요.</small></label>
        <div class="cn-splitbtns"><button type="button" class="cn-mini" data-cn-splitauto>제목으로 다시 찾기</button><button class="ph-btn pri" type="submit" data-cn-splitgo >페이지 연결 저장</button></div>
      </div>
    </form>`;
}
/** 이미 올린 묶음 악보가 있을 때만 — 곡별 페이지 다시 연결 · 삭제 */
function packBox(team, scope, w) {
  const songs = [].concat(w.conti.map((r) => ({ r, kind: '콘티' })), w.final.map((r) => ({ r, kind: '결단' })), w.closing.map((r) => ({ r, kind: '폐회송' })))
    .map((x) => ({ id: x.r['ID'], title: String(x.r['제목'] || '').trim() || '제목 없음', kind: x.kind }));
  const ids = new Set(songs.map((g) => g.id));
  const packs = (w.sheets || []).filter((f) => !f['곡ID'] && f['파일링크']);
  if (!songs.length || !packs.length) return '';
  return `<details class="ph-add cn-pack">
    <summary>${ui.icon('page')} 묶음 악보 ${packs.length}개</summary>
    ${packs.map((f) => { const n = Object.keys(packLinks(f['파일링크'], ids, w.sheets)).length; return `<div class="cn-packitem">${sheetItem(f, true)}
      <details class="cn-packedit" data-cn-splitbox><summary>곡별 페이지 ${n ? `다시 연결 · ${n}곡 연결됨` : '연결하기'}</summary>${packForm(team, scope, songs, w.sheets, f)}</details></div>`; }).join('')}
  </details>`;
}

/** 패키지(콘티 전체) 악보 — 특정 곡(곡ID)에 안 묶인 것들만. 방송팀 보기 전용 화면(routes/guest.js)에서 씀. 콘티 화면은 packBox */
function packageSheetsCard(team, scope, sheets, editable) {
  const pkg = (sheets || []).filter((s) => !s['곡ID']);
  return `<div class="ph-card">
    <h2 class="ph-h2">악보</h2>
    <div class="ph-list">${pkg.length ? pkg.map((s) => sheetItem(s, editable)).join('') : '<p class="ph-sub">아직 올라온 패키지 악보가 없어요.</p>'}</div>
  </div>`;
}

function commentItem(c) {
  return `<div class="ph-list-item"><div class="ph-li-main">
    <div class="ph-li-title">${esc(honorific.forTeam(c['팀ID'], c['이름'] || '익명'))}</div>
    <div class="ph-li-note">${esc(c['내용'] || '')}</div>
  </div></div>`;
}

/** '녹음' 카드의 "NAS 열기" 주소 — NAS_OPEN_URL (비우면 숨김) · 없으면 QuickConnect 주소. 새 창으로 NAS 화면이 열려서 파일이 앱(Render)을 거치지 않아요 */
function nasOpenUrl() {
  const v = process.env.NAS_OPEN_URL;
  if (v != null) return /^https?:\/\//i.test(v.trim()) ? v.trim() : '';
  return 'https://' + (process.env.NAS_QUICKCONNECT_ID || 'youngnakmedia') + '.quickconnect.to';
}
/** NAS 로그인 안내 글 — Render 환경변수 NAS_LOGIN_HINT (예: 아이디: praise3 · 비밀번호: …). 코드 · 저장소에는 비밀번호를 두지 않고, 객원 멤버에게는 보이지 않아요 */
function nasLoginHint() { return String(process.env.NAS_LOGIN_HINT || '').trim().slice(0, 200); }
/** 녹음의 재생 주소 — 드라이브에 올린 파일은 이 앱 주소(/audio/<id>, 되감기 · 빠르기 조절 가능), 그 밖의 링크는 그대로. 유튜브 링크는 오디오 파일이 아니라서 '' */
function recSrc(r) {
  const link = String(r['링크'] || '');
  const nasUrl = nas.playUrl(link);                        // 드라이브(미디어팀 NAS)에서 연결한 녹음 — /drive/file (Range 지원)
  if (nasUrl) return nasUrl;
  const id = liveStore.audioIdOf(link);
  if (id) return '/audio/' + id;
  if (!/^https?:\/\//i.test(link) || youtube.idOf(link) || /^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be)\//i.test(link)) return '';
  return link;
}
/** 녹음 한 줄 아래 작은 글 — 드라이브 파일은 "드라이브" 표시 (영상은 녹음 플레이어 안에서 화면까지 보임) */
function recExtra(r, src) {
  const p = nas.pathOfLink(r['링크']);
  if (p) {
    const name = p.split('/').pop(), kind = nas.kindOf(name);
    return ` · 드라이브${kind === 'video' ? ' · 영상' : ''}`;
  }
  return src ? ` · <a class="ph-li-link" href="${esc(r['링크'])}" target="_blank" rel="noopener">새 창</a>${/^\/audio\//.test(src) ? ` · <a class="ph-li-link" href="${esc(src)}?download=1">다운로드</a>` : ''}` : ' · 유튜브 등 링크는 새 창에서 열려요';
}
/** 녹음의 곡 시작 위치 — '녹음'.구간 JSON [{t, id, k}] (시간순 · 최대 60개) */
function cleanMarks(v) {
  let a = v;
  if (typeof a === 'string') { try { a = JSON.parse(a || '[]'); } catch (e) { a = []; } }
  const out = [];
  (Array.isArray(a) ? a : []).forEach((x) => {
    if (!x || typeof x !== 'object') return;
    const t = Math.round(Number(x.t) * 10) / 10;
    if (!Number.isFinite(t) || t < 0 || t > 36000) return;
    out.push({ t, id: String(x.id == null ? '' : x.id).slice(0, 40), k: String(x.k == null ? '' : x.k).replace(/[\r\n]/g, ' ').trim().slice(0, 60) });
  });
  out.sort((a2, b2) => a2.t - b2.t);
  return out.slice(0, 60);
}
const mmss = (t) => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0'); };
/** 이 예배의 곡 목록 — 녹음 플레이어에서 곡 위치를 찍을 때 고르는 목록 */
const songsForMarks = (w) => [].concat(w.conti, w.final, w.closing).map((x) => ({ id: String(x['ID'] || ''), k: String(x['제목'] || '제목 없음') }));
/** 곡 카드의 "▶ 영상 3:25" — 곡 ID → 그 곡이 시작하는 녹음 위치 (예배 녹음 · 영상을 먼저) */
function songJumps(recs) {
  const out = {};
  const rank = (r) => (r['구분'] === '예배' ? 0 : 2) + (nas.kindOf(String(nas.pathOfLink(r['링크']) || r['링크'] || '').split('/').pop()) === 'video' ? 0 : 1);
  recs.slice().sort((a, b) => rank(a) - rank(b)).forEach((r) => {
    const src = recSrc(r); if (!src) return;
    const video = nas.kindOf(String(nas.pathOfLink(r['링크']) || '').split('/').pop()) === 'video';
    cleanMarks(r['구간']).forEach((m) => { if (m.id && !out[m.id]) out[m.id] = { src, t: m.t, video, kind: r['구분'] === '예배' ? '예배' : '연습' }; });
  });
  return out;
}
function recItem(r, editable, songs) {
  const src = recSrc(r), title = String(r['제목'] || '녹음');
  const marks = cleanMarks(r['구간']);
  const data = src ? ` data-rp-id="${esc(r['ID'] || '')}" data-rp-team="${esc(r['팀ID'] || '')}" data-rp-marks="${esc(JSON.stringify(marks))}"${songs ? ` data-rp-songs="${esc(JSON.stringify(songs))}"` : ''}${editable ? ' data-rp-edit="1"' : ''}` : '';
  const chips = src && marks.length ? `<div class="rp-marks-row">${marks.map((m) => `<button type="button" class="rp-mark" data-rp-pick data-rp-t="${m.t}" title="${esc(m.k)} — ${mmss(m.t)} 부터">${esc(m.k || '곡')} <b>${mmss(m.t)}</b></button>`).join('')}</div>` : '';
  return `<div class="ph-list-item rp-item"${src ? ` data-rp-src="${esc(src)}" data-rp-title="${esc(title)}" data-rp-by="${esc(honorific.forTeam(r['팀ID'], r['올린사람'] || ''))}"${data}` : ''}>
    ${src ? `<button type="button" class="rp-playbtn" data-rp-pick title="재생" aria-label="${esc(title)} 재생"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg></button>` : ''}
    <div class="ph-li-main">${src ? `<button type="button" class="rp-name" data-rp-pick>${esc(title)}</button>` : `<a class="ph-li-link strong" href="${esc(r['링크'])}" target="_blank" rel="noopener">${ui.icon('headphones')} ${esc(title)}</a>`}
      <div class="ph-li-sub">${esc(honorific.forTeam(r['팀ID'], r['올린사람'] || ''))}${recExtra(r, src)}</div>${chips}</div>
    ${editable ? `<form method="post" action="/conti/recordings/delete" onsubmit="return confirm('녹음을 지울까요?\\n\\n「${jsq(title)}」\\n\\n지운 녹음은 변경기록에서 되돌릴 수 있어요.')">
      <input type="hidden" name="__row" value="${r.__row}">
      <input type="hidden" name="team" value="${esc(r['팀ID'])}">${rowHidden(r)}
      <button class="ph-row-del" type="submit" title="삭제" aria-label="삭제">${ui.icon('close')}</button>
    </form>` : ''}
  </div>`;
}

/* ================= 연습일 — 이 예배(주일 · 행사)를 언제 연습하는지 (스케줄표에서 정함 · lib/practice.js) ================= */
const DOW = ['주일', '월', '화', '수', '목', '금', '토'];
const mdDow = (d) => { const x = new Date(d + 'T12:00:00'); return `${x.getMonth() + 1}월 ${x.getDate()}일(${DOW[x.getDay()]})`; };
async function practiceInfo(team, scope, date) {
  const rows = (await sheetsDb.readAll('연습일정')).filter((r) => r['팀ID'] === team);
  const key = scope.event ? 'ev-' + scope.event : date;
  const ts = await timeSettings.get(team);
  const p = prac.practiceFor(key, date, rows, timeSettings.practiceNote(ts));
  const together = [];
  if (p.date && !p.none) {
    const evs = await specialServices(team);
    const cands = [];
    for (let i = 0; i <= 42; i++) {
      const d = prac.addDays(p.date, i);
      if (new Date(d + 'T12:00:00').getDay() === 0) cands.push({ key: d, date: d, name: '' });
    }
    evs.forEach((e) => { if (e['날짜'] >= p.date && e['날짜'] <= prac.addDays(p.date, 42)) cands.push({ key: 'ev-' + e['ID'], date: e['날짜'], name: e['이름'] }); });
    cands.forEach((c) => {
      if (c.key === key) return;
      const q = prac.practiceFor(c.key, c.date, rows);
      if (!q.none && q.date === p.date) together.push(c.name ? c.name : `${Number(c.date.slice(5, 7))}/${Number(c.date.slice(8, 10))} 주일`);
    });
  }
  return { p, together };
}
/** V13 — 연습 한 줄: "연습 · 11/6 금 · 오후 6:30 · 본당 · 마침" (noDate면 날짜 빼고) */
function practiceLine(team, info, noDate) {
  const { p } = info;
  const href = `/practice-conti?team=${encodeURIComponent(team)}`;
  let txt;
  if (p.none) txt = '이 예배는 연습이 없어요';
  else if (p.unset || !p.date) txt = '연습일 미정';
  else {
    const d = new Date(p.date + 'T12:00:00');
    const dd = `${d.getMonth() + 1}/${d.getDate()} ${'일월화수목금토'[d.getDay()]}`;
    txt = [noDate ? '' : dd, p.note || ''].filter(Boolean).join(' · ');
  }
  const done = p.date && p.date < week.todayStr();
  return `<a class="v13-pline" href="${href}"><span class="k">연습</span><span class="t">${esc(txt)}</span>${done ? '<span class="s">마침</span>' : ''}</a>`;
}
function practiceCard(team, info) {
  const { p, together } = info;
  const href = `/schedule?team=${encodeURIComponent(team)}`;
  let main;
  if (p.none) main = '<span class="ph-pr-none">이 예배는 연습이 없어요</span>';
  else if (p.unset || !p.date) main = '<span class="ph-pr-none">연습일이 아직 정해지지 않았어요</span>';
  else main = `<b>${esc(mdDow(p.date))}</b>${p.note ? `<span class="ph-pr-note">${esc(p.note)}</span>` : ''}`;
  return `<div class="ph-card ph-practicecard">
    <div class="ph-pr-row">
      <span class="ph-pr-ic">${ui.icon('metronome')}</span>
      <div class="ph-pr-main"><span class="ph-pr-label">연습일</span>${main}
        ${together.length ? `<span class="ph-pr-with">같은 날 함께 연습 · ${together.map(esc).join(' · ')}</span>` : ''}</div>
      <a class="ph-pr-edit" href="${href}">스케줄표에서 바꾸기 ${ui.icon('next')}</a>
    </div>
  </div>`;
}

/* ================= 로그인 화면 ================= */
/* ---------- 새로 바뀐 것 알림 (lib/contiLog.js) — 내가 마지막으로 본 뒤 다른 사람이 콘티에서 바꾼 것 ---------- */
const CHG_TZ = 'America/Toronto';
function chgWhen(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const f = (o) => new Intl.DateTimeFormat('ko-KR', Object.assign({ timeZone: CHG_TZ }, o)).format(d);
  return f({ month: 'numeric', day: 'numeric' }).replace(/\s/g, '') + ' ' + f({ hour: 'numeric', minute: '2-digit' });
}
function chgWhat(i) {
  const song = `<b>${esc(i.song)}</b>`;
  if (i.kind === '추가') return `${song} 곡이 <b class="cn-in">추가</b>됐어요${i.field && i.field !== '콘티' ? ` <span class="cn-chgk">${esc(i.field)}</span>` : ''}`;
  if (i.kind === '삭제') return `<s class="cn-out">${esc(i.song)}</s> 곡이 <b class="cn-out">빠졌어요</b>${i.field && i.field !== '콘티' ? ` <span class="cn-chgk">${esc(i.field)}</span>` : ''}`;
  if (i.kind === '수정') return `${song} · <span class="cn-chgk">${esc(i.field)}</span> ${i.before ? `<s class="cn-out">${esc(i.before)}</s>` : '<s class="cn-out">비어 있음</s>'} → ${i.after ? `<b class="cn-in">${esc(i.after)}</b>` : '<b class="cn-in">비움</b>'}`;
  if (i.kind === '순서') return `곡 <b>순서</b>가 바뀌었어요 <span class="cn-chgnow">지금: ${esc(i.after)}</span>`;
  if (i.kind === '악보추가') return `${song} · <span class="cn-chgk">악보</span> <b class="cn-in">${esc(i.after || '악보')}</b> 올라왔어요`;
  if (i.kind === '악보삭제') return `${song} · <span class="cn-chgk">악보</span> <s class="cn-out">${esc(i.before || '악보')}</s> 지웠어요`;
  return `${song} ${esc(i.kind)}`;
}
function changeCard(chg, team) {
  const items = (chg && chg.items) || [];
  if (!items.length) return '';
  const shown = items.slice().reverse().slice(0, 10);            // 새 것부터
  return `<div class="ph-card cn-chg" role="status" aria-live="polite">
    <div class="cn-chg-h"><span class="cn-chg-badge">${items.length}</span><b>콘티에 바뀐 게 있어요</b><small>${chg.first ? '지난 7일' : '마지막으로 본 뒤'}</small></div>
    <ul class="cn-chg-list">${shown.map((i) => `<li><span class="cn-chg-w">${chgWhat(i)}</span><span class="cn-chg-by">${esc(honorific.forTeam(team, i.by))} · ${esc(chgWhen(i.at))}</span></li>`).join('')}</ul>
    ${items.length > shown.length ? `<p class="cn-chg-more">그 밖에 ${items.length - shown.length}건 더 있어요</p>` : ''}
    ${chg.histHref ? `<p class="cn-chg-more"><a href="${esc(chg.histHref)}">전체 변경기록 · 되돌리기 →</a></p>` : ''}
  </div>`;
}
/** 곡마다 "새 곡 / 수정" 표시를 달기 위해 — 곡ID → { add, fields } */
function changedSongs(chg) {
  const m = {};
  ((chg && chg.items) || []).forEach((i) => {
    if (!i.songId || !['추가', '수정', '악보추가'].includes(i.kind)) return;
    const c = m[i.songId] || (m[i.songId] = { add: false, fields: [], diffs: {} });
    if (i.kind === '추가') c.add = true;
    else {
      const f = i.kind === '악보추가' ? '악보' : i.field;
      if (!c.fields.includes(f)) c.fields.push(f);
      if (f === 'Key' || f === 'BPM') { const d = c.diffs[f] || (c.diffs[f] = { b: String(i.before || ''), a: '' }); d.a = String(i.after || ''); }   // 여러 번 바꿨으면 처음 → 마지막
    }
  });
  return m;
}
/** 곡 제목 옆 표시 — "새 곡" · "Key G→A" · "BPM 72→76" · "송폼 · 악보 바뀜" (내가 마지막으로 본 뒤) */
function changedChip(c) {
  if (!c) return '';
  if (c.add) return '<em class="cn-newchip" title="내가 마지막으로 본 뒤 새로 들어온 곡">새 곡</em>';
  const sh = (v) => String(v || '').replace(/\s*-+>\s*/g, '→').trim() || '없음';
  const parts = c.fields.map((f) => (c.diffs[f] ? `${f} ${sh(c.diffs[f].b)}→${sh(c.diffs[f].a)}` : f));
  const txt = parts.length === 1 && c.diffs[c.fields[0]] ? parts[0] : `${parts.join(' · ')} 바뀜`;
  return `<em class="cn-newchip" title="${esc('내가 마지막으로 본 뒤 바뀐 곳: ' + parts.join(', '))}">${esc(txt.length > 28 ? txt.slice(0, 27) + '…' : txt)}</em>`;
}

/** 메뉴의 "예배 콘티" 탭에 붙일 숫자 — 다가오는 주일 콘티에서 아직 못 본 변경 개수 (확인 시각은 건드리지 않음) */
router.get('/conti/changes.json', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json({ ok: true, n: await contiLog.count(req.ctx.current, whoName(req), week.normalizeDate(null)) }); }
  catch (e) { res.json({ ok: true, n: 0 }); }
});

router.get('/conti', requireTeam, async (req, res) => {
  const ctx = req.ctx;
  const team = ctx.current;

  // event= 쿼리가 있고 실제로 이 팀의 주일 외 찬양면 "행사 모드" — 같은 날짜라도 주일예배와 완전히 분리된
  // 콘티·편성·악보·녹음·댓글. 없거나 못 찾으면 보통 때처럼 날짜 모드.
  // 연습이 있는 날에는 「콘티」 메뉴가 「연습」 부터 열림 (날짜를 골라 들어온 것이 아닐 때만)
  if (!req.query.date && !req.query.event && !guestAccess.isGuest(ctx.member)) {
    const t = week.todayStr();
    try { if ((await practiceView.groups(team, t, t)).some((g) => g.date === t && g.targets.length)) return spa.redirect(req, res, `/practice-conti?team=${encodeURIComponent(team)}&pd=${t}`); } catch (e) { /* 주일 콘티로 */ }
  }
  const eventRow = await specialServiceById(team, String(req.query.event || '').trim());
  const date = eventRow ? eventRow['날짜'] : week.normalizeDate(req.query.date);
  const scope = { event: eventRow ? eventRow['ID'] : '', date };

  await ensureClosingHymn(team, scope, eventRow);
  const w = await loadWeek(team, scope);
  await markOther(w, team, scope, whoName(req));
  const chPick = await closingPickerHtml(team, scope, w);
  const chg = await contiLog.changesSince(team, whoName(req), contiLog.keyOf(scope)).catch(() => ({ first: false, items: [] }));   // 내가 마지막으로 본 뒤 바뀐 것 (보면 확인 시각이 갱신됨)

  const allAssignRows = (await sheetsDb.readAll('찬양편성')).filter((r) => r['팀ID'] === team);
  const evs = (await specialServices(team)).map((e) => ({ id: e['ID'], name: String(e['이름'] || '주일 외 찬양'), date: e['날짜'] }));
  const { byPos, roster, infoMap } = await weekAssignments(team, scope);
  const lineup = await lineupCard(team, scope, byPos, roster, infoMap, scope.event ? eventRow['이름'] : '', ctx.isAdmin);
  const pinfo = await practiceInfo(team, scope, date);
  const practice = practiceLine(team, pinfo, false);
  const meName = String(ctx.member['이름'] || '').trim();
  const myPos = Object.keys(byPos || {}).filter((k) => (byPos[k] || []).some((x) => String(x['이름'] || '').trim() === meName));
  const isGuestM = guestAccess.isGuest(ctx.member);
  // 날짜 띠 — 주일과 주일 외 찬양을 날짜 순서대로 한 줄로 (lib/dateHead.js)
  const cq = (d) => `/conti?team=${encodeURIComponent(team)}&date=${encodeURIComponent(d)}`, eq = (id) => `/conti?team=${encodeURIComponent(team)}&event=${encodeURIComponent(id)}`;
  const mineKeys = new Set(allAssignRows.filter((r) => String(r['이름'] || '').trim() === meName).map((r) => (r['행사ID'] ? 'ev-' + r['행사ID'] : String(r['날짜']))));
  const sun0 = scope.event ? prac.addDays(date, -dateHead.dowOf(date)) : date, days = [];
  for (let i = -8; i <= 8; i++) { const d = week.shiftWeek(sun0, i); days.push({ date: d, href: cq(d), label: '주일', me: mineKeys.has(d), key: d }); }
  evs.filter((e) => prac.isDate(e.date) && e.date >= days[0].date && e.date <= days[days.length - 1].date).forEach((e) => days.push({ date: e.date, href: eq(e.id), label: dateHead.shortEv(e.name), full: e.name, ev: true, me: mineKeys.has('ev-' + e.id), key: 'ev-' + e.id }));
  days.sort((a, b) => a.date.localeCompare(b.date) || (a.ev ? 1 : 0) - (b.ev ? 1 : 0));
  const evCal = {}; evs.filter((e) => prac.isDate(e.date)).forEach((e) => (evCal[e.date] = evCal[e.date] || []).push({ h: eq(e.id), n: e.name, me: mineKeys.has('ev-' + e.id) ? 1 : 0 }));
  const meCal = {}; mineKeys.forEach((k) => { if (prac.isDate(k)) meCal[k] = 1; });
  const head = dateHead.render({ mode: 'sun', items: days, cur: days.findIndex((d) => d.key === (scope.event ? 'ev-' + scope.event : date)), sub: [scope.event ? eventRow['이름'] : '', dateHead.away(date) || '지난 예배'].filter(Boolean).join(' · '), me: myPos.join(' · '),
    sunHref: scope.event ? eq(scope.event) : cq(date), pracHref: isGuestM ? '' : `/practice-conti?team=${encodeURIComponent(team)}${pinfo.p && pinfo.p.date && !pinfo.p.none ? '&pd=' + encodeURIComponent(pinfo.p.date) : ''}`,
    cal: { base: `/conti?team=${encodeURIComponent(team)}&date=`, me: meCal, ev: evCal }, calLink: isGuestM ? '' : `/events?team=${encodeURIComponent(team)}` });
  const tagSet = ALL_POSITIONS.concat(roster).sort((a, b) => b.length - a.length);
  const markSongs = songsForMarks(w);                                     // 녹음 플레이어 — 곡 시작 위치 찍기
  const songCtx = { editable: true, roster, byPos, sheets: w.sheets, tagSet, jumps: songJumps(w.recs), refs: w.recs.filter((r) => r['구분'] === '참고'), pastRefs: w.pastRefs, changed: changedSongs(chg) };
  const kakao = kakaoFor({ date, scope, eventRow, pinfo, w, byPos, infoMap });
  const media = await mediaInfo(ctx, team, scope);

  const content = `
  ${pageShell.hubNav('conti', team)}
  ${pageShell.hero({ barOnly: true })}
  ${head}
  ${req.query.msg ? `<p class="ph-msg cn-topmsg" role="status">${esc(String(req.query.msg).slice(0, 200))}</p>` : ''}
  ${(() => {
    const switcher = teamContext.teamSwitcher(ctx, { keep: scope.event ? { event: scope.event } : { date } });
    return `<div class="ph-card cn-toolcard c2-top">${switcher}${contiToolbox({ team, scope, date, eventRow, w, kakao, stage: true, media }).replace('<!--v13-pline-->', practice)}</div>`;
  })()}
  ${changeCard(Object.assign({}, chg, { histHref: histUrl(team, scope) }), team)}
  ${songsCard({ team, scope, w, songCtx, roster, byPos, histHref: histUrl(team, scope), chPick })}
  ${lineup}
  ${recsCard(w, team, scope, markSongs, 'cn-recs', { admin: !!(req.ctx && req.ctx.isAdmin && !guestAccess.isGuest(req.ctx.member)) })}
  `;
  spa.send(req, res, content, { title: scope.event ? `${team} ${eventRow['이름']}` : `${team} 예배콘티` });
});

/* ================= 연습 콘티 — 연습일 기준으로 묶어 보기 (한 번에 2주치를 연습하면 그 날짜에 두 콘티가 함께) ================= */
/**
 * 스케줄표에서 "캘린더에 추가" — 내가 서는 예배 하나의 연습(kind=prac) 또는 예배 당일(kind=sun)을 따로.
 *  ?team&key(주일 날짜 · ev-ID)&kind=prac|sun&to=google|ics  →  구글이면 구글 캘린더로 보내고, ics 면 캘린더 파일
 */
/** 내가 서는 예배(주일 · 행사) 당일 일정 — 리허설 모임부터 예배 끝(시작 + 1시간 30분)까지 */
function serveEvent(team, t, st, ts, evRow, base) {
  const isEv = !!t.event, tname = practiceView.targetName(t);
  const evW = timeSettings.parse(evRow && evRow['예배시간']), evR = timeSettings.parse(evRow && evRow['리허설시간']), allDay = isEv && !evW && !evR;      // 주일 외 예배에 주일 시간을 쓰지 않음
  const worship = evW || (isEv ? evR : ts.worship) || '00:00';
  const meet = evR || (isEv ? '' : ts.rehearsal) || worship;
  const [h, m] = worship.split(':').map(Number), em = Math.min(23 * 60 + 59, h * 60 + m + 90);
  const end = `${String(Math.floor(em / 60)).padStart(2, '0')}:${String(em % 60).padStart(2, '0')}`;
  const url = base + contiUrl(team, { event: t.event, date: t.date });
  return { title: `${team} ${isEv ? t.name : '주일예배'} 찬양${st.pos.length ? ' (' + st.pos.join(' · ') + ')' : ''}`, date: t.date, time: allDay ? '' : meet, end: allDay ? '' : end, allDay, place: ts.place || '',
    details: [allDay ? '예배 시간은 아직 안 정했어요' : isEv && !evW ? `리허설 모임 ${timeSettings.fmt(meet)} · 예배 시간은 아직 안 정했어요` : meet !== worship ? `리허설 모임 ${timeSettings.fmt(meet)} · 예배 ${timeSettings.fmt(worship)}` : `예배 ${timeSettings.fmt(worship)}`, st.pos.length ? '내 포지션: ' + st.pos.join(' · ') : '', '콘티: ' + url].filter(Boolean).join('\n'),
    url, alarm: `${tname} 찬양`, uid: `serve-${t.key}-${team.replace(/[^A-Za-z0-9가-힣]/g, '')}@praise-broadcast-hub` };
}

/** 나의 스케줄 — 앞으로 (기본 3개월) 내가 서는 주일 · 행사와 그 연습일. 스케줄표의 "나의 스케줄" 창이 읽음.
 *  id = 'sun:<예배키>' | 'prac:<연습 날짜>' (한 금요일에 2주치를 연습하면 연습은 한 번) */
async function mySchedule(req, months) {
  const team = req.ctx.current, me = String(req.ctx.member['이름'] || '').trim();
  const today = week.todayStr();
  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  const r = await scheduleOf(team, me, today, prac.addDays(today, Math.round(30.5 * months)), base);
  r.items.forEach((it) => { delete it.ev; });
  let gcal = { avail: false };
  try { gcal = await require('../lib/calSync').status(String(req.ctx.member['이메일'] || req.session.email || ''), team); } catch (e) { /* 없음 */ }
  return Object.assign(r, { feed: feedUrls(team, me, base), gcal });
}
/** 이 사람이 [from, to] 에 서는 주일 · 행사와 연습 — 화면 목록 · 캘린더 구독(ics) 이 같이 씀. it.ev = 캘린더 일정 */
async function scheduleOf(team, me, today, to, base) {
  const rm = require('../lib/practiceReminder');
  const [assignAll, offAll, evs, ts, gs, songRows, recRows, members] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), specialServices(team), timeSettings.get(team), practiceView.groups(team, today, to),
    sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('녹음'), rm.teamMembers(team)]);
  const A = assignAll.filter((r) => r['팀ID'] === team), O = offAll.filter((r) => r['팀ID'] === team);
  const pastors = new Set(members.filter((m) => honorific.isPastorRoles(m['역할'])).map((m) => String(m['이름']).trim()));
  const short = String(team).replace(/\s+/g, '');
  const B = String(base || '').replace(/\/+$/, '');
  /* 캘린더 일정 내용 — 안내 메일과 같은 순서: 시간 · 장소 / 내 포지션 / 콘티 곡 / 함께 서는 분 / (주일) 연습 녹음 / 유튜브 전곡 / 링크 */
  const songLines = (sg) => sg.conti.map((x, i) => `${i + 1}. ${x.title}${x.key ? ` (${x.key})` : ''}${x.team ? ` - ${x.team}` : ''}`)
    .concat(sg.final.map((x) => `✝ ${x.title}${x.key ? ` (${x.key})` : ''}`), sg.closing.map((x) => `♪ ${x.title}${x.key ? ` (${x.key})` : ''}`));
  const block = (t, mode) => {
    const sg = rm.songsOf(songRows, team, t), lu = rm.lineupOf(t, A, O, mode), sl = songLines(sg);
    return { sg, text: [`[${practiceView.targetName(t)} 콘티]`].concat(sl.length ? sl : ['아직 곡이 없어요'], lu.length ? ['', '함께 서는 분: ' + rm.lineupText(lu, pastors)] : []).join('\n') };
  };
  const dd = (d) => { const x = new Date(d + 'T12:00:00'); return `${x.getMonth() + 1}/${x.getDate()}(${DOW[x.getDay()]})`; };
  const out = [];
  const targets = [];
  for (let d = today; d <= to; d = prac.addDays(d, 1)) if (new Date(d + 'T12:00:00').getDay() === 0) targets.push({ key: d, date: d, event: '', name: '' });
  evs.filter((e) => prac.isDate(e['날짜']) && e['날짜'] >= today && e['날짜'] <= to).forEach((e) => targets.push({ key: 'ev-' + e['ID'], date: e['날짜'], event: String(e['ID']), name: String(e['이름'] || '주일 외 찬양'), row: e }));
  targets.forEach((t) => {
    const st = practiceView.standing(me, t, A, O);
    if (!st.pos.length) return;
    const offSun = O.some((r) => String(r['날짜']) === t.key && String(r['이름'] || '').trim() === me && String(r['구분'] || '').trim() !== '연습');
    const ev = serveEvent(team, t, st, ts, t.row || null, base);
    {
      const b = block(t, 'sun'), yt = rm.ytPlaylist([b.sg]), recs = rm.practiceRecs(recRows, team, t);
      const q = t.event ? 'event=' + encodeURIComponent(t.event) : 'date=' + encodeURIComponent(t.date);
      ev.title = `${short} ${t.event ? t.name : '주일'} - ${st.pos.join(' · ')}`;
      ev.details = [ev.details.split('\n')[0] + (ts.place ? ' · ' + ts.place : ''), '내 포지션: ' + st.pos.join(' · '), '', b.text]
        .concat(recs.length ? ['', '연습 녹음:'].concat(recs.map((r) => `· ${r.title} ${r.url}`)) : [])
        .concat(['', yt ? '유튜브로 전곡 듣기: ' + yt : '', '예배 콘티: ' + B + `/conti?team=${encodeURIComponent(team)}&${q}`, '라이브 악보: ' + B + `/conti/practice?team=${encodeURIComponent(team)}&${q}`].filter((x, i) => x !== '' || i === 0))
        .join('\n');
    }
    out.push({ id: 'sun:' + t.key, kind: 'sun', date: t.date, time: ev.time, title: t.event ? `${t.name}` : `${practiceView.md(t.date)} 주일`,
      detail: `${t.event ? '주일 외 찬양' : '3부 예배'} · ${st.pos.join(' · ')}${ev.time ? ' · ' + timeSettings.fmt(ev.time) + ' 모임' : ''}`, off: offSun, google: practiceView.googleCalUrl(ev), ev });
  });
  gs.forEach((g) => {
    const mine = g.targets.map((t) => Object.assign({ t }, practiceView.standing(me, t, A, O))).filter((x) => x.pos.length);
    if (!mine.length) return;
    const ev = practiceView.calEvent(team, g, mine.map((x) => ({ name: practiceView.targetName(x.t), pos: x.pos })), base);
    ev.uid = `practice-${g.date}-${team.replace(/[^A-Za-z0-9가-힣]/g, '')}@praise-broadcast-hub`;
    {
      const pos = Array.from(new Set([].concat(...mine.map((x) => x.pos))));
      const blocks = mine.map((x) => block(x.t, 'prac')), yt = rm.ytPlaylist(blocks.map((b) => b.sg));
      ev.title = `${short} 연습 - ${pos.join(' · ')}`;
      ev.details = [`${dd(g.date)} ${timeSettings.fmt(g.time)}${g.place ? ' · ' + g.place : ''}`, '내 포지션: ' + pos.join(' · ')]
        .concat(...blocks.map((b) => ['', b.text]))
        .concat(['', yt ? '유튜브로 전곡 듣기: ' + yt : null, '연습 콘티: ' + B + `/practice-conti?team=${encodeURIComponent(team)}&pd=${encodeURIComponent(g.date)}`].filter((x) => x != null))
        .join('\n');
      ev.alarm = `${short} 연습`;
    }
    const dd2 = new Date(g.date + 'T12:00:00');
    out.push({ id: 'prac:' + g.date, kind: 'prac', date: g.date, time: g.time, title: `${practiceView.md(g.date)} ${dd2.getDay() === 0 ? '주일' : DOW[dd2.getDay()] + '요일'} 연습`,
      detail: [timeSettings.fmt(g.time), g.place, mine.map((x) => practiceView.targetName(x.t)).join(' · ') + ' 콘티'].filter(Boolean).join(' · '),
      off: mine.every((x) => x.off), google: practiceView.googleCalUrl(ev), ev });
  });
  out.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === 'prac' ? -1 : 1));
  return { team, me, items: out };
}
router.get('/cal/mine', requireTeam, async (req, res) => {
  try { res.set('Cache-Control', 'private, no-store'); res.json({ ok: true, result: await mySchedule(req, Math.min(6, Math.max(1, Number(req.query.months) || 3))) }); }
  catch (e) { console.error('[나의 스케줄]', e && e.message); res.status(500).json({ ok: false, error: '불러오지 못했어요.' }); }
});
/* ---------- 구글 캘린더 연동 (lib/calSync.js) — 연동 시작 · 지금 넣기 · 해제 */
const myEmail = (req) => String(req.ctx.member['이메일'] || (req.session && req.session.email) || '').trim().toLowerCase();
router.get('/cal/google/connect', requireTeam, (req, res) => {
  const calSync = require('../lib/calSync');
  if (!calSync.available()) return res.status(400).type('text').send('구글 캘린더 연동이 아직 설정되지 않았어요. 관리자에게 문의해 주세요.');
  res.redirect(calSync.connectUrl(require('../lib/session'), myEmail(req), req.ctx.current));
});
router.post('/cal/google/sync', requireTeam, async (req, res) => {
  try { const r = await require('../lib/calSync').syncOne(myEmail(req), req.ctx.current); res.json(r && !r.error ? { ok: true, result: r } : { ok: false, error: (r && r.error) || '연동되어 있지 않아요.' }); }
  catch (e) { console.error('[구글 캘린더 지금 넣기]', e && e.message); res.status(500).json({ ok: false, error: '넣지 못했어요.' }); }
});
router.post('/cal/google/disconnect', requireTeam, async (req, res) => {
  try { await require('../lib/calSync').disconnect(myEmail(req), req.ctx.current); res.json({ ok: true }); }
  catch (e) { console.error('[구글 캘린더 해제]', e && e.message); res.status(500).json({ ok: false, error: '해제하지 못했어요.' }); }
});
/* ---------- 캘린더 구독 (자동 연동) — 캘린더 앱이 몇 시간마다 이 주소를 다시 읽어서, 스케줄이 바뀌면 캘린더도 바뀜.
 * 캘린더 앱은 로그인을 못 하므로 (팀 · 이름) 서명으로 확인. 지난 2주 ~ 앞으로 6개월, 불가로 표시한 날은 빠짐 */
function feedSig(team, name) {
  return require('crypto').createHmac('sha256', String(process.env.SESSION_SECRET || 'dev')).update(['feed', team, name].join('|')).digest('hex').slice(0, 24);
}
function feedUrls(team, name, base) {
  const q = new URLSearchParams({ team, n: name, s: feedSig(team, name) }).toString();
  const https = String(base || '').replace(/\/+$/, '') + '/cal/feed.ics?' + q;
  const webcal = https.replace(/^https?:\/\//, 'webcal://');
  return {
    https, webcal,
    google: 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(webcal),
    outlook: 'https://outlook.live.com/calendar/0/addfromweb?url=' + encodeURIComponent(https) + '&name=' + encodeURIComponent(`영락 ${String(team).replace(/\s+/g, '')} · ${name}`),
  };
}
router.get('/cal/feed.ics', async (req, res) => {
  const team = String(req.query.team || ''), name = String(req.query.n || '');
  if (!team || !name || String(req.query.s || '') !== feedSig(team, name)) return res.status(403).type('text').send('링크가 올바르지 않아요.');
  try {
    const today = week.todayStr(), base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
    const r = await scheduleOf(team, name, prac.addDays(today, -14), prac.addDays(today, 183), base);
    const evs = r.items.filter((it) => !it.off).map((it) => it.ev);
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900', 'Content-Disposition': 'inline; filename="schedule.ics"' });
    res.send(practiceView.icsText(evs, { name: `영락 ${team.replace(/\s+/g, '')} · ${name}`, refresh: 'PT3H' }));
  } catch (e) { console.error('[캘린더 구독]', e && e.message); res.status(500).type('text').send('잠시 후 다시 시도해 주세요.'); }
});
/** 나의 스케줄에서 고른 일정들을 캘린더 파일 하나로 — ?ids=sun:2026-10-25,prac:2026-10-23 (아이폰 · 맥 캘린더 · 구글 캘린더 가져오기) */
router.get('/cal/mine.ics', requireTeam, async (req, res) => {
  const team = req.ctx.current, me = String(req.ctx.member['이름'] || '').trim();
  const want = new Set(String(req.query.ids || '').split(',').map((x) => x.trim()).filter(Boolean).slice(0, 60));
  if (!want.size) return res.status(400).type('text').send('넣을 일정을 골라 주세요.');
  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  const today = week.todayStr();
  const r = await scheduleOf(team, me, prac.addDays(today, -31), prac.addDays(today, 200), base);
  const evs = r.items.filter((it) => want.has(it.id)).map((it) => it.ev);
  if (!evs.length) return res.status(404).type('text').send('넣을 일정이 없어요.');
  evs.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': `attachment; filename="my-schedule-${evs[0].date}.ics"` });
  res.send(practiceView.icsText(evs));
});

router.get('/cal/serve', requireTeam, async (req, res) => {
  const team = req.ctx.current, key = String(req.query.key || '').trim(), kind = req.query.kind === 'prac' ? 'prac' : 'sun';
  const isEvKey = /^ev-/.test(key);
  const evRow = isEvKey ? await specialServiceById(team, key.slice(3)) : null;
  if (isEvKey ? !evRow : !prac.isDate(key)) return res.status(400).type('text').send('날짜를 확인해주세요.');
  const t = isEvKey ? { key, date: evRow['날짜'], event: String(evRow['ID']), name: String(evRow['이름'] || '주일 외 찬양') } : { key, date: key, event: '', name: '' };
  const me = String(req.ctx.member['이름'] || '').trim();
  const [assignAll, offAll, pracAll, ts] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), sheetsDb.readAll('연습일정'), timeSettings.get(team)]);
  const A = assignAll.filter((r) => r['팀ID'] === team), O = offAll.filter((r) => r['팀ID'] === team);
  const st = practiceView.standing(me, t, A, O);
  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  const tname = practiceView.targetName(t);
  let ev;
  if (kind === 'prac') {
    const p = prac.practiceFor(key, t.date, pracAll.filter((r) => r['팀ID'] === team), timeSettings.practiceNote(ts));
    if (p.none || p.unset || !p.date) return res.status(404).type('text').send('이 예배는 연습일이 정해지지 않았어요.');
    const w = practiceView.whenOf(p.note, ts);
    ev = practiceView.calEvent(team, { date: p.date, time: w.time, place: w.place, targets: [t] }, st.pos.length ? [{ name: tname, pos: st.pos }] : null, base);
  } else {
    ev = serveEvent(team, t, st, ts, evRow, base);
  }
  try {                                                                  // 나의 스케줄과 같은 제목 · 내용 (3부찬양팀 연습 - 포지션 · 콘티 · 함께 서는 분 …)
    const pd = kind === 'prac' ? ev.date : t.date;
    const r = await scheduleOf(team, me, prac.addDays(pd, -1), prac.addDays(t.date, 1), base);
    const hit = r.items.find((it) => it.id === (kind === 'prac' ? 'prac:' + ev.date : 'sun:' + key));
    if (hit) ev = hit.ev;
  } catch (e) { /* 그대로 */ }
  if (req.query.to === 'google') return res.redirect(practiceView.googleCalUrl(ev));
  res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="${kind === 'prac' ? 'practice' : 'worship'}-${t.date}.ics"` });
  res.send(practiceView.icsText(ev));
});

/** 메일 속 "아이폰 캘린더" 링크 — 로그인 없이 (서명으로 확인) */
router.get('/practice-cal.ics', async (req, res) => {
  const team = String(req.query.team || ''), pd = String(req.query.pd || ''), name = String(req.query.n || '');
  const reminder = require('../lib/practiceReminder');
  if (!team || !prac.isDate(pd) || !name || String(req.query.s || '') !== reminder.calSig(team, pd, name)) return res.status(403).type('text').send('링크가 올바르지 않아요.');
  const g = (await practiceView.groups(team, pd, pd))[0];
  if (!g) return res.status(404).type('text').send('그 날짜에 정해진 연습이 없어요.');
  const [assignAll, offAll] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정')]);
  const A = assignAll.filter((r) => r['팀ID'] === team), O = offAll.filter((r) => r['팀ID'] === team);
  const mine = g.targets.map((t) => Object.assign({ t }, practiceView.standing(name, t, A, O))).filter((x) => x.pos.length && !x.off).map((x) => ({ name: practiceView.targetName(x.t), pos: x.pos }));
  const ev = practiceView.calEvent(team, g, mine, process.env.BASE_URL || `${req.protocol}://${req.get('host')}`);
  res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="practice-${pd}.ics"` });
  res.send(practiceView.icsText(ev));
});

/** 연습 일정 .ics — 아이폰 · 맥 캘린더에 바로 추가 (내가 서는 콘티 이름 · 내 포지션을 적음) */
router.get('/practice-conti/calendar.ics', requireTeam, async (req, res) => {
  const team = req.ctx.current, pd = String(req.query.pd || '');
  if (!prac.isDate(pd)) return res.status(400).type('text').send('날짜를 확인해주세요.');
  const g = (await practiceView.groups(team, pd, pd))[0];
  if (!g) return res.status(404).type('text').send('그 날짜에 정해진 연습이 없어요.');
  const me = String(req.ctx.member['이름'] || '').trim();
  const [assignAll, offAll] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정')]);
  const A = assignAll.filter((r) => r['팀ID'] === team), O = offAll.filter((r) => r['팀ID'] === team);
  const mine = g.targets.map((t) => Object.assign({ t }, practiceView.standing(me, t, A, O))).filter((x) => x.pos.length && !x.off)
    .map((x) => ({ name: practiceView.targetName(x.t), pos: x.pos }));
  const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
  const ev = practiceView.calEvent(team, g, mine, base);
  res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, no-store',
    'Content-Disposition': `inline; filename="practice-${pd}.ics"` });
  res.send(practiceView.icsText(ev));
});

/**
 * 연습 콘티를 처음 열 때 보여 줄 연습 — 지난 연습은 다음 연습이 있는 주(월요일)가 올 때까지 그대로 보여 줍니다.
 *  예) 11/6(금) 연습 → 다음 연습 11/20(금): 11/15(일)까지는 11/6 연습, 11/16(월)부터 11/20 연습.
 *  지난 연습의 예배가 모두 지났으면(그 사이 연습이 더 멀리 있어도) 다음 연습으로 넘어갑니다.
 */
function defaultPractice(gs, today) {
  const next = gs.find((g) => g.date >= today);
  const past = gs.filter((g) => g.date < today), last = past[past.length - 1] || null;
  if (!next) return last;
  if (!last) return next;
  const nextMon = prac.addDays(next.date, -((new Date(next.date + 'T12:00:00').getDay() + 6) % 7));
  if (today >= nextMon) return next;
  return last.targets.some((t) => t.date >= today) ? last : next;
}
/** 한 연습에 여러 콘티(2주치)가 있으면 다가오는 예배를 먼저 — 11/8 이 지나면 11/15 콘티가 맨 위로 (지난 것은 뒤로) */
function upcomingFirst(targets, today) {
  const up = targets.filter((t) => t.date >= today), done = targets.filter((t) => t.date < today);
  return up.concat(done);
}

/** V13 — 말씀 후 줄: 라벨 | 제목 · 원곡팀 · 송폼 | 키 (♩ BPM) */
function afterRowsHtml(w) {
    const keyTxt = (x) => esc(String(x['Key'] || '').replace(/\s*-+>\s*/g, '→'));
    const formLine = (x) => String(x['송폼'] || '').split(/[\s,>›-]+/).filter(Boolean).join(' › ');
    const lastC = w.conti[w.conti.length - 1];
    const same = (x) => lastC && String(lastC['제목'] || '').trim() && String(lastC['제목'] || '').trim() === String(x['제목'] || '').trim();
    const row = (label, x) => (x
      ? `<div class="v13-arow"><span class="l">${label}</span><span class="m"><b>${esc(x['제목'] || '(제목 없음)')}</b><small>${same(x) ? '콘티 마지막 곡과 같아요' : esc([x['팀'], formLine(x)].filter(Boolean).join(' · '))}</small></span><span class="k"><b>${keyTxt(x)}</b>${x['BPM'] ? `<small>♩ ${esc(x['BPM'])}</small>` : ''}</span></div>`
      : `<div class="v13-arow"><span class="l">${label}</span><span class="m"><small class="none">미정</small></span><span class="k"></span></div>`);
    return row('설교 후 찬양', w.final[0]) + w.final.slice(1).map((x) => row('', x)).join('')
      + row('폐회송', w.closing[0]) + w.closing.slice(1).map((x) => row('', x)).join('');
}

/** 녹음 올리기 (파일 · 링크) — 콘티의 녹음 칸 · 레코딩 화면이 같이 씀 */
function recUploadHtml(team, scope, o) {
  return `<details class="r13-up"${o && o.open ? ' open' : ''}>
      <summary><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#C6A664" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M4.5 19.5h15"/></svg><span>${esc((o && o.label) || '녹음 올리기')}</span><small>파일 · 링크</small></summary>
      <form method="post" action="/conti/recordings" enctype="multipart/form-data" class="a13-form r13-form" data-rec-form>
        <input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}${o && o.back ? `<input type="hidden" name="back" value="${esc(o.back)}">` : ''}
        <fieldset class="a13-kind"><legend>어떤 녹음인가요</legend><div>
          <label><input type="radio" name="구분" value="연습" checked>연습</label><label><input type="radio" name="구분" value="예배">예배</label><label><input type="radio" name="구분" value="참고">참고 음원</label>
        </div></fieldset>
        <label class="a13-drop"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#17201C" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg><b>녹음 · 영상 파일 고르기</b><small data-a13-files>MP3 · M4A · WAV · MP4 · 영상도 (최대 800MB)</small>
          <input type="file" name="파일" accept="audio/*,video/mp4,.m4a,.mp3,.wav,.aac" onchange="var s=this.parentNode.querySelector('[data-a13-files]');if(s)s.textContent=this.files.length?this.files[0].name+' · '+Math.round(this.files[0].size/1048576)+'MB':'MP3 · M4A · WAV · MP4 · 영상도 (최대 800MB)'"></label>
        <div class="a13-title"><label>제목 <small style="display:inline;color:#5C6660;">비워 두면 파일 이름 · 링크 제목으로</small></label>
          <input type="text" name="제목" placeholder="예: 11/6 연습 전체" autocomplete="off"></div>
        <details class="r13-alt"><summary>파일 대신 링크로</summary>
          <input class="a13-link" type="text" name="링크" placeholder="유튜브 · 드라이브 · 음원 주소">
          <input class="a13-link" type="text" name="R2경로" placeholder="R2 파일 경로 (예: 녹음/2026-11-01/찬양.mp3) — 앱 대역폭 안 씀" autocomplete="off">
        </details>
        <div class="a13-bar r13-bar"><button type="submit" class="a13-go"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#C6A664" stroke-width="1.6" stroke-linecap="square" aria-hidden="true"><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5M4.5 19.5h15"/></svg><span>올리기</span></button></div>
      </form>
      <a class="r13-kakao" href="/share/ios"><b>카톡에서 바로 올리기</b><small>안드로이드: 녹음 파일 → 공유 → YN찬양팀Hub · 아이폰: 단축어 한 번 만들기 ›</small></a>
    </details>`;
}
/** V13 — 녹음 3칸(연습 · 예배 · 참고 음원). 예배 콘티 · 연습 콘티가 같이 씀 */
function recsCard(w, team, scope, markSongs, recId, opt) {
  opt = opt || {};
  return `
  <div class="ph-card v13-recs"${recId ? ` id="${recId}"` : ''}>
    <div class="v13-sechead"><h2 class="ph-h2">녹음</h2></div>
    ${(() => {
      const pr = w.recs.filter((r) => r['구분'] !== '예배' && r['구분'] !== '참고'), wr = w.recs.filter((r) => r['구분'] === '예배'), rf = w.recs.filter((r) => r['구분'] === '참고');
      const lq = (k) => `/conti/listen?team=${encodeURIComponent(team)}&${scope.event ? 'event=' + encodeURIComponent(scope.event) : 'date=' + encodeURIComponent(scope.date)}&kind=${encodeURIComponent(k)}`;
      const cell = (i, t, sub) => `<a class="v13-rc" href="${lq(['연습', '예배', '참고'][i])}"><b>${t}</b><small>${sub}</small></a>`;
      return `<div class="v13-rcs">${cell(0, '연습', pr.length ? pr.length + '개' : '아직 없음')}${cell(1, '예배', wr.length ? wr.length + '개' : '예배 후')}${cell(2, '참고 음원', rf.length ? rf.length + '곡' : '아직 없음')}</div>`;
    })()}
    <details class="v13-more v13-recall"><summary>녹음 목록 · 고치기 · 지우기</summary>
    <div class="v13-rp" data-v13-rp="0"><div class="ph-list">${w.recs.filter((r) => r['구분'] !== '예배' && r['구분'] !== '참고').length ? w.recs.filter((r) => r['구분'] !== '예배' && r['구분'] !== '참고').map((r) => recItem(r, true, markSongs)).join('') : '<p class="ph-sub">아직 없어요.</p>'}</div></div>
    <div class="v13-rp" data-v13-rp="1"><div class="ph-list">${w.recs.filter((r) => r['구분'] === '예배').length ? w.recs.filter((r) => r['구분'] === '예배').map((r) => recItem(r, true, markSongs)).join('') : '<p class="ph-sub">아직 없어요.</p>'}</div></div>
    <div class="v13-rp" data-v13-rp="2"><p class="ph-sub">곡 MP3 — 라이브 악보에서 유튜브 옆 「참고 음원」 으로, 바꾼 키로 들려줘요</p><div class="ph-list">${w.recs.filter((r) => r['구분'] === '참고').length ? w.recs.filter((r) => r['구분'] === '참고').map((r) => recItem(r, true, null)).join('') : '<p class="ph-sub">아직 없어요. 제목을 콘티 곡 이름과 같게 올려 주세요 (비워 두면 파일 이름).</p>'}</div></div>
    </details>
    ${nasOpenUrl() ? `<p class="ph-sub" style="margin:-4px 0 10px;"><a class="ph-li-link" href="${esc(nasOpenUrl())}" target="_blank" rel="noopener">NAS 열기 ↗</a> — 옛 녹음 · 영상은 NAS 화면에서 직접 찾아 들어요 (앱 대역폭을 쓰지 않아요).${nasLoginHint() && opt.admin ? `<br><span class="ph-sub">${esc(nasLoginHint())}</span>` : ''}</p>` : ''}
    ${recUploadHtml(team, scope)}
  </div>
  `;
}

router.get('/practice-conti', requireTeam, async (req, res) => {
  const ctx = req.ctx;
  const team = ctx.current;
  const isGuest = guestAccess.isGuest(ctx.member);
  const today = week.todayStr();
  let gs = await practiceView.groups(team, prac.addDays(today, -21), prac.addDays(today, 56));
  if (isGuest) {                                                         // 객원 멤버는 서는 예배만
    for (const g of gs) {
      const ok = [];
      for (const t of g.targets) if (await guestAccess.canSee(ctx.member, team, { event: t.event, date: t.date })) ok.push(t);
      g.targets = ok;
    }
    gs = gs.filter((g) => g.targets.length);
  }
  const want = prac.isDate(req.query.pd) ? String(req.query.pd) : '';
  const cur = gs.find((g) => g.date === want) || defaultPractice(gs, today);
  if (cur) cur.targets = upcomingFirst(cur.targets, today);
  const q = (d) => `/practice-conti?team=${encodeURIComponent(team)}&pd=${encodeURIComponent(d)}`;
  const me = String(ctx.member['이름'] || '').trim();

  let body;
  if (!cur) {
    body = `<div class="ph-card"><p class="ph-sub">지난 3주 · 앞으로 8주 안에 정해진 연습이 없어요. 연습일은 <a href="/schedule?team=${encodeURIComponent(team)}">스케줄표</a>에서 정해요.</p></div>`;
  } else {
    const [assignAll, offAll, infoMap] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), avatar.teamInfoMap(team)]);
    const A = assignAll.filter((r) => r['팀ID'] === team), O = offAll.filter((r) => r['팀ID'] === team);
    // 날짜 띠 — 연습 날만 (lib/dateHead.js)
    const dd0 = Math.round((new Date(cur.date + 'T12:00:00') - new Date(today + 'T12:00:00')) / 86400000);
    const posOf = (t) => ALL_POSITIONS.filter((p) => A.some((r) => (t.event ? r['행사ID'] === t.event : (!r['행사ID'] && r['날짜'] === t.date)) && String(r['이름'] || '').trim() === me && canonicalPosition(String(r['포지션'] || '').trim()) === p));
    const items = gs.map((g) => ({ date: g.date, href: q(g.date), label: dateHead.DOW[dateHead.dowOf(g.date)], full: '연습', me: g.targets.some((t) => posOf(t).length) }));
    const only = {}, t0 = cur.targets[0]; items.forEach((x) => { only[x.date] = { h: x.href, n: '연습', me: x.me ? 1 : 0 }; });
    const myP = []; cur.targets.forEach((t) => posOf(t).forEach((p) => { if (!myP.includes(p)) myP.push(p); }));
    const head = dateHead.render({ mode: 'prac', items, cur: gs.indexOf(cur), sub: [dd0 < 0 ? '마친 연습' : dateHead.away(cur.date), cur.note || '시간 · 장소 미정'].filter(Boolean).join(' · '), me: cur.targets.length > 1 ? '' : myP.join(' · '),
      sunHref: t0 ? `/conti?team=${encodeURIComponent(team)}&${t0.event ? 'event=' + encodeURIComponent(t0.event) : 'date=' + encodeURIComponent(t0.date)}` : `/conti?team=${encodeURIComponent(team)}`, pracHref: q(cur.date), cal: { only } });
    const pnote = cur.targets.length > 1 ? '<span class="v13-pline"><span class="t">이 날 두 콘티를 함께 연습해요</span></span>'.replace('두 콘티', cur.targets.length === 2 ? '두 주일 콘티' : `콘티 ${cur.targets.length}개`) : '<span class="v13-pline"></span>';
    const cards = [];
    const tabInfo = [];
    for (const t of cur.targets) {
      const scope = { event: t.event, date: t.date };
      const eventRow = t.event ? await specialServiceById(team, t.event) : null;
      await ensureClosingHymn(team, scope, eventRow);
      const w = await loadWeek(team, scope);
      const chPick = await closingPickerHtml(team, scope, w);
      const { byPos, roster, infoMap: wInfo } = await weekAssignments(team, scope);
      const pinfo = await practiceInfo(team, scope, t.date);
      const tagSet = ALL_POSITIONS.concat(roster).sort((a, b) => b.length - a.length);
      const chg = await contiLog.changesSince(team, me, contiLog.keyOf(scope)).catch(() => ({ first: false, items: [] }));   // 주일 콘티와 같은 "바뀐 게 있어요" (보면 확인 처리)
      const hHref = histUrl(team, scope, { back: q(cur.date) });
      const songCtx = { editable: true, roster, byPos, sheets: w.sheets, tagSet, jumps: songJumps(w.recs), refs: w.recs.filter((r) => r['구분'] === '참고'), pastRefs: w.pastRefs, back: q(cur.date), changed: changedSongs(chg) };
          // 이 연습에 오는 사람 — 편성된 사람 중 '연습 불참'(또는 둘 다 불참)이 아닌 사람
      const inT = (r) => (t.event ? r['행사ID'] === t.event : (!r['행사ID'] && r['날짜'] === t.date));
      const offNames = new Set(O.filter((r) => String(r['날짜']) === t.key && String(r['구분'] || '').trim() !== '예배').map((r) => String(r['이름'] || '').trim()));
      const people = [];
      ALL_POSITIONS.forEach((p) => A.filter((r) => inT(r) && canonicalPosition(String(r['포지션'] || '').trim()) === p).forEach((r) => {
        const n = String(r['이름'] || '').trim(); if (!n) return;
        const ex = people.find((x) => x.name === n); if (ex) { if (!ex.pos.includes(p)) ex.pos.push(p); return; }
        people.push({ name: n, pos: [p], off: offNames.has(n) });
      }));
      const chip = (x) => `<span class="pc-person${x.off ? ' off' : ''}${x.name === me ? ' me' : ''}" title="${esc(x.pos.join(' · '))}${x.off ? ' — 연습 불참' : ''}">${avatar.avatarHtml(x.name, infoMap[x.name] || {}, 'sm', { noBadge: true })}<span class="pc-pn">${esc(honorific.isPastorRoles((infoMap[x.name] || {}).역할) || x.pos.some((p) => honorific.isLeadPos(p)) ? honorific.withTitle(x.name) : x.name)}</span><span class="pc-pp">${esc(x.pos.join(' · '))}</span></span>`;
      const coming = people.filter((x) => !x.off), away = people.filter((x) => x.off);
      const contiHref = contiUrl(team, scope);
      const kakao = kakaoFor({ date: t.date, scope, eventRow, pinfo, w, byPos, infoMap: wInfo });
      const tIdx = cards.length;
      tabInfo.push({ i: tIdx, name: practiceView.targetName(t), date: t.date, mine: (people.find((x) => x.name === me) || {}).pos || null, away: !!(people.find((x) => x.name === me && x.off)) });
      const lineupT = await lineupCard(team, scope, byPos, roster, wInfo, t.event ? t.name : '', ctx.isAdmin);
      cards.push(withBack(`<section class="pc-target" id="pc-t-${tIdx}" aria-label="${esc(practiceView.targetName(t))} 콘티"${tIdx === 0 ? '' : ' hidden'}>
        <div class="ph-card cn-toolcard c2-top">${contiToolbox({ team, scope, date: t.date, eventRow, w, kakao, stage: true, media: await mediaInfo(ctx, team, scope), pd: cur.date })}</div>
        ${changeCard(Object.assign({}, chg, { histHref: hHref }), team)}
        ${songsCard({ team, scope, w, songCtx, roster, byPos, histHref: hHref, chPick })}
        ${lineupT.replace(/<\/div>\s*$/, `${away.length ? `<p class="lu-guests pc-away">연습 불참 · ${esc(away.map((x) => x.name).join(', '))}</p>` : ''}</div>`)}
        ${recsCard(w, team, scope, songsForMarks(w), '', { admin: !!(ctx.isAdmin && !isGuest) })}
      </section>`, q(cur.date)));
    }
    // V13 — 같은 날 연습하는 주일이 둘 이상이면 위에 주일 탭 (한 번에 한 주일 콘티만)
    const tabs = cards.length > 1 ? `<nav class="pc-tabs" role="tablist" aria-label="함께 연습하는 주일">${tabInfo.map((x) => `<button type="button" role="tab" data-pc-tab="${x.i}" class="${x.i === 0 ? 'on' : ''}" aria-selected="${x.i === 0}" onclick="var n=this.closest('.pc-tabs'),i=this.getAttribute('data-pc-tab');n.querySelectorAll('[data-pc-tab]').forEach(function(a){var on=a.getAttribute('data-pc-tab')===i;a.classList.toggle('on',on);a.setAttribute('aria-selected',String(on));});document.querySelectorAll('.pc-target').forEach(function(x){x.hidden=x.id!=='pc-t-'+i;});try{history.replaceState(history.state,'','#pc-t-'+i);}catch(e){}"><b>${Number(x.date.slice(5, 7))}.${x.date.slice(8, 10)} ${esc(x.name.replace(/^\d+월 \d+일\s*/, '').replace(/^\d+\/\d+\s*/, ''))}</b><small>${x.away ? '나 불가' : x.mine ? '나 ' + esc(x.mine.join(' · ')) : '나 쉼'}</small></button>`).join('')}</nav>` : '';
    body = head + tabs + cards.join('').split('<!--v13-pline-->').join(pnote);
  }

  const content = `
  ${pageShell.hubNav('practice', team)}
  ${pageShell.hero({ barOnly: true })}
  ${teamContext.teamSwitcher(ctx, {}) ? `<div class="ph-card">${teamContext.teamSwitcher(ctx, {})}</div>` : ''}
  ${body}`;
  spa.send(req, res, content, { title: `${team} 연습 콘티` });
});

/* 라이브 악보(/conti/practice)는 routes/live.js 로 옮겼습니다 — church-app 의 라이브 악보를 그대로 씁니다. */

/** PDF 악보 — 표지(연습 일시 · 멤버 · 콘티 · 유튜브 QR) + 라이브 악보와 똑같은 악보. US Letter */
/** 커버에 찍는 시간 — 주일은 관리의 기본값, 주일 외 찬양은 그 행사에 적은 값 */
async function timesFor(team, eventRow) {
  if (eventRow) return { worship: timeSettings.fmt(eventRow['예배시간']), rehearsal: timeSettings.fmt(eventRow['리허설시간']) };
  const ts = await timeSettings.get(team);
  return { worship: timeSettings.fmt(ts.worship), rehearsal: timeSettings.fmt(ts.rehearsal) };
}
/** 라이브 악보에 쓴 팀 필기(「곡에 계속」 + 「이 날짜만」, 나만 보기는 빼고) → { 쪽번호: [항목] } · 없으면 null */
function teamAnnos(team, scope, link) {
  try {
    const id = liveStore.sheetIdOf(team, link);
    const items = liveStore.readLayer(team, id, 'song', '*').concat(liveStore.readLayer(team, id, liveStore.roomOf(scope), '*'));
    if (!items.length) return null;
    const by = {};
    items.forEach((it) => { const pg = Number(it.pg) || 1; (by[pg] = by[pg] || []).push(it); });
    return by;
  } catch (e) { return null; }
}
async function buildPackageNow(req, onProgress) {
  {
    const t0 = Date.now();
    const team = req.ctx.current;
    const eventRow = await specialServiceById(team, String(req.query.event || '').trim());
    const date = eventRow ? eventRow['날짜'] : week.normalizeDate(req.query.date);
    const scope = { event: eventRow ? eventRow['ID'] : '', date };
    await ensureClosingHymn(team, scope, eventRow);
    await require('../lib/closingNotes').inherit(team, scope);
    const w = await loadWeek(team, scope);
    const { byPos, infoMap } = await weekAssignments(team, scope);
    const pinfo = await practiceInfo(team, scope, date);
    const honor = (n, pos) => honorific.forPos(pos, n, honorific.isPastorRoles((infoMap[n] || {}).역할));       // 인도자 자리는 누구든 "OOO 목사"
    const members = ALL_POSITIONS.map((k) => ({ pos: k, names: (byPos[k] || []).map((x) => honor(x.이름, k)) })).filter((m) => m.names.length);
    const annoOn =String(req.query.anno) !== '0';                // 라이브 악보 필기도 넣기 (기본) — ?anno=0 이면 악보만
    if (annoOn) { try { const fl = req.app.get('rtFlush'); if (fl) fl(); } catch (e) { /* 실시간 필기 먼저 저장 — 안 되면 저장된 것까지만 */ } try { await liveStore.loadAnnos(); } catch (e) { /* 필기 없이 */ } }
    const annosOf = (link) => (annoOn ? teamAnnos(team, scope, link) : null);
    // 악보 — 라이브 악보와 똑같은 파일 · 순서 · 쪽 (routes/live.js liveData). 자르거나 머리말을 새로 달지 않고, 앞에 표지만 붙임
    onProgress(0.02, '악보 받는 중');
    const live = (await require('./live').liveData(team, scope)).files;
    let fetchedN = 0;
    const files = (await Promise.all(live.map((f) => fileBytes.get(f.link).catch(() => null).then((buf) => { fetchedN++; onProgress(0.02 + 0.28 * (fetchedN / live.length), '악보 받는 중 (' + fetchedN + '/' + live.length + ')'); return buf ? { buf, pages: f.pages, song: f.song, songAt: f.songAt, annos: annosOf(f.link) } : null; })))).filter(Boolean);
    const all = [].concat(w.conti.map((s, i) => ({ s, kind: '콘티', no: i + 1 })), w.final.map((s) => ({ s, kind: '결단', no: 1 })), w.closing.map((s) => ({ s, kind: '폐회송', no: 1 })));
    const songs = all.map((x) => ({ no: x.no, kind: x.kind, title: String(x.s['제목'] || '').trim(), team: String(x.s['팀'] || '').trim(), key: String(x.s['Key'] || '').trim(), bpm: String(x.s['BPM'] || '').trim(),
      form: kakaoLib.formText(x.s['송폼']), note: String(x.s['비고'] || '').trim() }));
    const ids = []; all.forEach((x) => { const id = youtube.idOf(x.s['유튜브']); if (id && ids.indexOf(id) === -1) ids.push(id); });
    const qrUrl = ids.length === 1 ? 'https://youtu.be/' + ids[0] : ids.length ? 'https://www.youtube.com/watch_videos?video_ids=' + ids.slice(0, 50).join(',') : '';
    const tFetched = Date.now();
    const pr = pinfo.p && (pinfo.p.none || pinfo.p.date) ? pinfo.p : null;
    const times = await timesFor(team, eventRow);
    const pdf = await pkgWorker.build({
      church: process.env.CHURCH_NAME || '토론토영락교회', team, date, eventName: eventRow ? String(eventRow['이름'] || '') : '',
      title: eventRow ? String(eventRow['이름'] || '') + ' 찬양 콘티' : '주일예배 찬양 콘티',
      practice: pr ? { date: pr.date, note: pr.note, none: pr.none } : null, times, members, songs, files, qrUrl, qrCount: ids.length, annos: annoOn, onProgress,
    });
    console.log(`[PDF 패키지] ${team} ${date} — 악보 받기 ${tFetched - t0}ms · 만들기 ${Date.now() - tFetched}ms · ${(pdf.length / 1024) | 0}KB`);
    const name = `${team} 콘티 ${date}${eventRow ? ' ' + eventRow['이름'] : ''}`.replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim();
    const sig = pkgSig({ w, members, pr, times, title: eventRow ? String(eventRow['이름'] || '') : '', date, team, scope });
    return { pdf, name, sig, date, event: scope.event };
  }
}

/**
 * 악보 PDF — 바뀐 것이 없으면(지문이 같으면) 만들어 둔 것을 바로. 지금 만드는 중이면 그것을 같이 기다림.
 * 서버 메모리에 최근 몇 개만 (합쳐서 50MB까지)
 */
const pkgKept = new Map();                                    // 팀|예배|필기 → { sig, p, r, on:Set, last }
async function makePackage(req, onProgress) {
  const c = await pkgContext(req), anno = String((req.query && req.query.anno)) !== '0';
  if (anno) { try { const fl = req.app && req.app.get('rtFlush'); if (fl) fl(); } catch (e) { /* 저장된 필기까지만 */ } }
  const key = [c.team, c.scope.event, c.scope.date, anno ? 1 : 0].join('|');
  let sig = await sigNow(c), e = pkgKept.get(key);
  if (!e || e.sig !== sig) {
    // 저장소에 똑같은 것이 있으면 (다른 팀원이 만들었거나 서버가 새로 켜진 뒤) 만들지 않고 그것을
    const row = anno ? await savedRow(c.team, c.scope) : null, buf = row && row['시그니처'] === sig ? await fileBytes.get(row['파일링크']).catch(() => null) : null;
    if (buf) return { pdf: buf, name: String(row['파일명'] || '콘티'), sig, date: c.date, event: c.scope.event };
    await ensureClosingHymn(c.team, c.scope, c.eventRow);
    await require('../lib/closingNotes').inherit(c.team, c.scope);
    sig = await sigNow(c); e = pkgKept.get(key);
  }
  if (!e || e.sig !== sig) {
    e = { sig, on: new Set(), r: null, last: 0 }; pkgKept.set(key, e);
    const mine = e;
    mine.p = buildPackageNow(req, (p, label) => mine.on.forEach((f) => { try { f(p, label); } catch (x) { /* 화면 하나의 문제 */ } })).then((r) => { mine.r = r; mine.sig = r.sig; mine.on.clear(); trimKept(mine); if (anno && c.date >= week.todayStr()) keepSaved(c.team, c.scope, r).catch((x) => console.error('[악보 PDF 저장 실패]', x && x.message)); return r; });
    mine.p.catch(() => { if (pkgKept.get(key) === mine) pkgKept.delete(key); });
  }
  e.last = Date.now(); if (onProgress && !e.r) e.on.add(onProgress);
  return e.p;
}
/** 만든 PDF 를 저장소에 (한 예배씩 차례로 · 똑같은 것이 이미 있으면 안 함) — 다른 기기 · 다른 팀원 · 서버가 새로 켜진 뒤에도 바로 뜨게 */
const pkgSaving = new Map();
function keepSaved(team, scope, r) {
  const k = [team, scope.event || '', scope.date].join('|'), job = (pkgSaving.get(k) || Promise.resolve()).catch(() => {}).then(async () => {
    const row = await savedRow(team, scope);
    if (!row || row['시그니처'] !== r.sig) await savePackage(team, scope, r, '자동 저장');
  });
  pkgSaving.set(k, job); const end = () => { if (pkgSaving.get(k) === job) pkgSaving.delete(k); }; job.then(end, end);
  return job;
}
function trimKept(keep) {
  let sum = 0;
  Array.from(pkgKept.entries()).filter(([, e]) => e.r).sort((a, b) => (b[1] === keep) - (a[1] === keep) || b[1].last - a[1].last).forEach(([k, e], i) => { sum += e.r.pdf.length; if (i && (i >= 4 || sum > 50 * 1024 * 1024)) pkgKept.delete(k); });
}
/** 콘티를 보고 있는 동안 미리 만들어 둠 → 「PDF 악보」 를 누르면 바로. 한 번에 하나만 · 앞으로의 예배만 */
let warming = false;
router.get('/conti/package/warm', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store').status(204).end();
  if (warming) return; warming = true;
  try {
    const c = await pkgContext(req); if (!c.date || c.date < week.todayStr()) return;
    const w = await loadWeek(c.team, c.scope); if (!w.sheets.some((f) => f['파일링크'])) return;
    const row = await savedRow(c.team, c.scope);
    if (row && row['시그니처'] === await sigNow(c, w)) await fileBytes.get(row['파일링크']);          // 저장해 둔 것이 그대로면 그 파일만 미리 받아 둠
    else await makePackage(req, null);
  } catch (e) { console.error('[악보 PDF 미리 만들기 실패]', e && e.message); }
  finally { warming = false; }
});

/**
 * 화면 밖에서(자동 메일 등) 그 예배의 악보 PDF 패키지를 만듦 — 콘티 화면의 「PDF 악보」와 같은 것 (팀 필기 포함).
 * 바뀐 것이 없으면 makePackage 가 만들어 둔 것을 다시 씀 (팀원 메일 여러 통도 한 번만 만듦) · 바뀌었으면 늘 새것.
 * @returns {Promise<{pdf:Buffer, name:string, sig:string, pages:number}>}
 */
function buildPackageFor(app, team, scope) {
  const fake = { ctx: { current: team }, query: { date: scope.date || '', event: scope.event || '' }, body: {}, app: app || { get: () => null } };
  return makePackage(fake, () => {}).then(async (r) => {
    if (!r.pages) { r.pages = 0; try { r.pages = (await require('pdf-lib').PDFDocument.load(r.pdf)).getPageCount(); } catch (e) { /* 쪽수 모름 */ } }
    return r;
  });
}

/** 콘티 화면의 「미디어팀에 메일 보내기」 — 받는 주소 · 마지막으로 보낸 때 (손님은 null) */
async function mediaInfo(ctx, team, scope) {
  if (!ctx || !ctx.member || guestAccess.isGuest(ctx.member)) return null;
  try {
    const mm = require('../lib/mediaMail');
    const [to, last] = await Promise.all([mm.address(), mm.lastSent(team, mm.keyOf(scope.date, scope.event ? { ID: scope.event } : null))]);
    const when = last && last.at ? new Intl.DateTimeFormat('ko-KR', { timeZone: 'America/Toronto', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(last.at)) : '';
    return { to, last: when };
  } catch (e) { return null; }
}
router.post('/conti/media-mail', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const evId = String(b.event || '').trim(), ev = evId ? await specialServiceById(team, evId) : null;      // 주일 외 예배
  const date = ev ? ev['날짜'] : week.normalizeDate(b.date);
  const back = '/conti?team=' + encodeURIComponent(team) + (ev ? '&event=' + encodeURIComponent(ev['ID']) : '&date=' + encodeURIComponent(date));
  if (!req.ctx.teams.includes(team) || guestAccess.isGuest(req.ctx.member) || (evId && !ev)) return spa.redirect(req, res, back);
  const me = req.ctx.member, by = whoName(req);
  // PDF 를 만들고 보내는 데 30초~1분 — 화면은 바로 돌아가고, 끝나면 누른 사람에게 알림
  require('../lib/mediaMail').sendAndTell(team, date, by + ' (콘티 화면)', me['이메일'], back, ev);
  spa.redirect(req, res, back + '&msg=' + encodeURIComponent('미디어팀에 보내는 중이에요 — 악보 PDF를 만드느라 1분쯤 걸려요. 다 보내면 알림이 와요.'));
});

/** 지금 콘티 · 악보 · 편성 · 연습 상태의 지문 — 확정한 PDF 를 만들 때와 같은지 비교해서 "확정 이후 바뀜"을 알려 줌 */
function pkgSig({ w, members, pr, times, title, date, team, scope }) {
  const meta = (f) => [f['파일링크'], f['쪽'] || '', f['자르기'] || ''].join('|');
  const all = [].concat(w.conti, w.final, w.closing);
  const songs = all.map((s) => [s['ID'], s['제목'], s['팀'], s['Key'], s['BPM'], kakaoLib.formText(s['송폼']), s['비고'], s['유튜브'],
    insSheets.common(w.sheets).filter((f) => f['곡ID'] === s['ID'] && f['파일링크']).sort(sheetOrder).map(meta)]);
  const extra = w.sheets.filter((r) => !r['곡ID'] && r['파일링크']).map(meta);
  // 라이브 악보 팀 필기도 지문에 — 확정한 뒤 필기를 고치면 "확정 이후 바뀜"
  const annos = team ? insSheets.common(w.sheets).filter((f) => f['파일링크']).map((f) => { const a = teamAnnos(team, scope, f['파일링크']); return a ? [f['파일링크'], Object.keys(a).map((k) => a[k].map((it) => it.id + ':' + (it.ts || '')).join(',')).join('|')] : null; }).filter(Boolean) : [];
  return require('crypto').createHash('sha1').update(JSON.stringify([pkgPdf.LAYOUT_V, title, date, pr && [pr.date, pr.note, pr.none], times || null, members, songs, extra, annos])).digest('hex');
}
async function pkgContext(req) {
  const team = req.ctx.current;
  const eventRow = await specialServiceById(team, String((req.query && req.query.event) || (req.body && req.body.event) || '').trim());
  const date = eventRow ? eventRow['날짜'] : week.normalizeDate((req.query && req.query.date) || (req.body && req.body.date));
  return { team, eventRow, date, scope: { event: eventRow ? eventRow['ID'] : '', date } };
}
async function savedRow(team, scope) {
  return (await sheetsDb.readAll('확정PDF')).find((r) => r['팀ID'] === team && r['날짜'] === scope.date && String(r['행사ID'] || '') === (scope.event || '')) || null;
}

const pkgJobs = new Map();                      // 만드는 중인 PDF — 진행률을 화면에 보여 주려고 (10분 뒤 정리)
const sendPdf = (req, res, r) => sendPdfFile(req, res, r.pdf, r.name);
router.get('/conti/package/start', requireTeam, (req, res) => {
  res.set('Cache-Control', 'no-store');
  for (const [k, j] of pkgJobs) if (Date.now() - j.at > 600000) pkgJobs.delete(k);
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const job = { at: Date.now(), team: req.ctx.current, pct: 0, label: '준비 중', done: false, err: false, result: null };
  pkgJobs.set(id, job);
  makePackage(req, (p, label) => { if (p > job.pct) job.pct = Math.min(0.99, p); if (label) job.label = label; })
    .then((r) => { job.result = r; job.pct = 1; job.done = true; job.label = '완료'; })
    .catch((e) => { console.error('[PDF 패키지 실패]', e && e.stack || e); job.err = true; job.done = true; });
  const t = setTimeout(() => { if (!res.headersSent) res.json({ id }); }, 700);      // 만들어 둔 것이 있으면 금방 끝남 — 그러면 물어보기를 건너뛰게 done 으로
  const tick = setInterval(() => { if (job.done || res.headersSent) { clearInterval(tick); clearTimeout(t); if (!res.headersSent) res.json({ id, done: job.done && !job.err, name: job.result ? job.result.name : '', sig: job.result ? job.result.sig : '' }); } }, 15);
});
router.get('/conti/package/status', requireTeam, (req, res) => {
  res.set('Cache-Control', 'no-store');
  const j = pkgJobs.get(String(req.query.id || ''));
  if (!j || j.team !== req.ctx.current) return res.status(404).json({ gone: true });
  res.json({ pct: Math.round(j.pct * 100), label: j.label, done: j.done, err: j.err, name: j.result ? j.result.name : '', sig: j.result ? j.result.sig : '' });
});

/** 지금 상태의 지문 — PDF 를 만들지 않고 계산 (저장해 둔 PDF 와 비교) */
async function sigNow({ team, eventRow, date, scope }, w) {
  w = w || await loadWeek(team, scope);
  const { byPos, infoMap } = await weekAssignments(team, scope);
  const honor = (n, pos) => honorific.forPos(pos, n, honorific.isPastorRoles((infoMap[n] || {}).역할));       // 인도자 자리는 누구든 "OOO 목사"
  const members = ALL_POSITIONS.map((k) => ({ pos: k, names: (byPos[k] || []).map((x) => honor(x.이름, k)) })).filter((m) => m.names.length);
  const pinfo = await practiceInfo(team, scope, date);
  const pr = pinfo.p && (pinfo.p.none || pinfo.p.date) ? pinfo.p : null;
  const times = await timesFor(team, eventRow);
  try { await liveStore.loadAnnos(); } catch (e) { /* 필기 없이 비교 */ }
  return pkgSig({ w, members, pr: pr && { date: pr.date, note: pr.note, none: pr.none }, times, title: eventRow ? String(eventRow['이름'] || '') : '', date, team, scope });
}
/** 만든 PDF 한 벌을 '확정PDF' 로 저장 (이미 있으면 교체) */
async function savePackage(team, scope, r, by) {
  const link = await driveStore.uploadPrivate('인쇄용PDF', { originalname: `${r.name}.pdf`, mimetype: 'application/pdf', buffer: r.pdf });
  const old = await savedRow(team, scope);
  const row = { 'ID': 'P' + Date.now().toString(36), '팀ID': team, '날짜': scope.date, '행사ID': scope.event || '', '파일링크': link, '시그니처': r.sig, '확정자': by, '확정시각': new Date().toISOString(), '파일명': r.name };
  if (old) { await sheetsDb.updateRow('확정PDF', old.__row, row); driveStore.removeByLink(old['파일링크']); } else await sheetsDb.appendRow('확정PDF', row);
  return row;
}
/**
 * 악보 PDF 자동 저장 (lib/pkgAutoHub.js 가 라이브 악보의 마지막 저장 2시간 뒤에 부름)
 *  지난 예배 · 악보가 없는 콘티 · 저장해 둔 것과 똑같은 콘티는 건너뜀 → { saved, why }
 */
async function autoPackage(app, team, scope0) {
  const eventRow = await specialServiceById(team, String(scope0.event || ''));
  if (scope0.event && !eventRow) return { saved: false, why: '없는 예배' };
  const date = eventRow ? eventRow['날짜'] : week.normalizeDate(scope0.date), scope = { event: eventRow ? eventRow['ID'] : '', date };
  if (!date || date < week.todayStr()) return { saved: false, why: '지난 예배' };
  try { const fl = app && app.get('rtFlush'); if (fl) fl(); } catch (e) { /* 저장된 것까지만 */ }
  const w = await loadWeek(team, scope);
  if (!w.sheets.some((f) => f['파일링크'])) return { saved: false, why: '악보 없음' };
  const old = await savedRow(team, scope);
  if (old && old['시그니처'] === await sigNow({ team, eventRow, date, scope }, w)) return { saved: false, why: '바뀐 것 없음' };
  const r = await makePackage({ ctx: { current: team }, query: { date, event: scope.event }, body: {}, app: app || { get: () => null } }, () => {});
  await keepSaved(team, scope, r);
  let drive = false;                                                      // 구글 드라이브 폴더에 이미 올려 둔 콘티면 그 파일도 새것으로
  try { drive = !!(await pkgDrive.upload(team, scope, r.name, r.pdf, { onlyExisting: true })); } catch (e) { if (!e.setup) console.error('[악보 PDF 자동 저장] 드라이브', e && e.message); }
  return { saved: true, drive, name: r.name };
}
/** 확정해 둔 PDF 가 있는지 (+ 확정 이후 콘티 · 악보 · 편성이 바뀌었는지) */
router.get('/conti/package/saved', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const c = await pkgContext(req);
    try { const fl = req.app.get('rtFlush'); if (fl) fl(); } catch (e) { /* 저장된 필기까지만 */ }
    const row = await savedRow(c.team, c.scope), now = await sigNow(c);
    if (!row) return res.json({ saved: false, now });
    res.json({ saved: true, now, name: String(row['파일명'] || '콘티'), by: row['확정자'], at: row['확정시각'], auto: row['확정자'] === '자동 저장', stale: now !== row['시그니처'] });
  } catch (e) { console.error('[확정 PDF 확인 실패]', e.message); res.json({ saved: false }); }
});

/** 방금 만든 PDF(job)를 확정 — 드라이브에 저장하고, 다음부터는 이 파일을 바로 내려받음 (이미 있으면 교체) */
router.post('/conti/package/confirm', requireTeam, async (req, res) => {
  try {
    const { team, scope } = await pkgContext(req);
    const j = pkgJobs.get(String((req.body || {}).job || ''));
    if (!j || j.team !== team || !j.result || j.result.date !== scope.date || (j.result.event || '') !== (scope.event || '')) return res.status(400).json({ ok: false, msg: '만든 PDF를 찾지 못했어요. 다시 만들어 주세요.' });
    const row = await savePackage(team, scope, j.result, req.ctx.member['이름']);
    res.json({ ok: true, by: row['확정자'], at: row['확정시각'] });
  } catch (e) { console.error('[PDF 확정 실패]', e && e.stack || e); res.status(500).json({ ok: false, msg: '확정하지 못했어요. 잠시 뒤 다시 해 주세요.' }); }
});

/** 인쇄용 PDF → 관리 > 설정에서 정한 구글 드라이브 폴더에 올리기. job(방금 만든 것) 또는 saved=1(확정본).
 *  같은 콘티(팀 + 날짜 · 행사)는 같은 파일을 덮어씀 (lib/pkgDrive.js) */
router.post('/conti/package/drive', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    if (guestAccess.isGuest(req.ctx.member)) return res.status(403).json({ ok: false, msg: '객원 멤버는 쓸 수 없는 기능이에요.' });
    const { team, scope } = await pkgContext(req);
    const b = req.body || {};
    let pdf = null, name = '';
    if (b.job) {
      const j = pkgJobs.get(String(b.job));
      if (j && j.team === team && j.result && j.result.date === scope.date && (j.result.event || '') === (scope.event || '')) { pdf = j.result.pdf; name = j.result.name; }
    } else if (b.saved) {
      const row = await savedRow(team, scope);
      if (row) { pdf = await fileBytes.get(row['파일링크']); name = String(row['파일명'] || '콘티'); }
    }
    if (!pdf) return res.status(400).json({ ok: false, msg: '올릴 PDF를 찾지 못했어요. PDF를 다시 만든 뒤 올려 주세요.' });
    const r = await pkgDrive.upload(team, scope, name, pdf);
    res.json({ ok: true, link: r.link, name: r.name, replaced: r.replaced, folder: r.folder });
  } catch (e) {
    if (!e.setup) console.error('[인쇄용 PDF 드라이브 올리기 실패]', e && e.message);
    res.status(e.setup ? 409 : 500).json({ ok: false, setup: !!e.setup, msg: (e && e.message) || '구글 드라이브에 올리지 못했어요.' });
  }
});

router.get('/conti/package.pdf', requireTeam, async (req, res) => {
  try {
    if (req.query.saved) {
      const { team, scope } = await pkgContext(req);
      const row = await savedRow(team, scope);
      const same = row && (!req.query.v || req.query.v === row['시그니처']);      // 조각으로 받는 사이 새 PDF 로 바뀌었으면 섞이지 않게
      const buf = same ? await fileBytes.get(row['파일링크']) : null;
      if (!buf) return res.status(404).type('text').send('확정한 PDF를 찾지 못했어요.');
      return sendPdf(req, res, { pdf: buf, name: String(row['파일명'] || '콘티') });
    }
    if (req.query.job) {
      const j = pkgJobs.get(String(req.query.job));
      if (!j || j.team !== req.ctx.current || !j.result) return res.status(404).type('text').send('만든 PDF를 찾지 못했어요. 다시 만들어 주세요.');
      return sendPdf(req, res, j.result);
    }
    sendPdf(req, res, await makePackage(req, () => {}));
  } catch (e) {
    console.error('[PDF 패키지 실패]', e && e.stack || e);
    if (!res.headersSent) res.status(500).type('text').send('PDF 패키지를 만들지 못했어요. 잠시 뒤 다시 해 주세요.');
  }
});

/** 악보 영역 조정용 — 이 콘티의 곡별 악보 목록(JSON) */
router.get('/conti/package/areas', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const team = req.ctx.current;
    const eventRow = await specialServiceById(team, String(req.query.event || '').trim());
    const date = eventRow ? eventRow['날짜'] : week.normalizeDate(req.query.date);
    const w = await loadWeek(team, { event: eventRow ? eventRow['ID'] : '', date });
    const all = [].concat(w.conti.map((s, i) => ({ s, no: i + 1 })), w.final.map((s) => ({ s, no: '+' })), w.closing.map((s) => ({ s, no: '+' })));
    const out = [];
    all.forEach((x) => {
      w.sheets.filter((f) => f['곡ID'] === x.s['ID'] && f['파일링크']).sort(sheetOrder)
        .forEach((f) => out.push({ row: f.__row, no: x.no, title: String(x.s['제목'] || ''), name: String(f['제목'] || ''), spec: String(f['쪽'] || ''), crop: pkgPdf.parseCrop(f['자르기']) }));
    });
    res.json({ sheets: out });
  } catch (e) { res.status(500).json({ sheets: [] }); }
});

/** 악보 영역 조정용 — 악보 원본 파일(PDF · 사진 → PDF) */
router.get('/conti/sheets/raw', requireTeam, async (req, res) => {
  try {
    const row = Number(req.query.row);
    const f = (await sheetsDb.readAll('악보저장소')).find((r) => r.__row === row && r['팀ID'] === req.ctx.current);
    const buf = f && f['파일링크'] ? await fileBytes.get(f['파일링크']) : null;
    if (!buf) return res.status(404).type('text').send('악보를 불러오지 못했어요.');
    let out = buf;
    if (buf.slice(0, 5).toString('latin1') !== '%PDF-') { try { out = await sheetSearch.imagesToPdf([buf]); } catch (e) { return res.status(415).type('text').send('지원하지 않는 파일이에요.'); } }
    res.set({ 'Content-Type': 'application/pdf', 'Cache-Control': 'private, max-age=300' }).send(out);
  } catch (e) { res.status(500).type('text').send('오류'); }
});

/** 악보 영역 저장 — crop: "왼쪽,위,오른쪽,아래" 를 0~1 비율로(쪽 전체 = 0,0,1,1). 비우거나 전체면 자동으로 되돌림 */
router.post('/conti/sheets/crop', requireTeam, async (req, res) => {
  const b = req.body || {};
  const row = Number(b.__row);
  const c = pkgPdf.parseCrop(b.crop);
  try {
    const f = (await sheetsDb.readAll('악보저장소', { fresh: true })).find((r) => r.__row === row && r['팀ID'] === req.ctx.current);
    if (!f) return res.status(404).json({ ok: false });
    await sheetsDb.updateRow('악보저장소', row, Object.assign({}, f, { '자르기': c ? [c.l, c.t, c.r, c.b].map((x) => x.toFixed(4)).join(',') : '' }));
    res.json({ ok: true, crop: c });
  } catch (e) { console.error('[악보 영역 저장 실패]', e.message); res.status(500).json({ ok: false }); }
});

router.post('/conti/lineup/assign', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  const pos = String(b['포지션'] || '').trim();
  const name = rosterPicker.resolveName(b);
  if (pos && name) {
    const dup = (await sheetsDb.readAll('찬양편성')).find((r) => r['팀ID'] === team && inScope(r, scope) && canonicalPosition(r['포지션']) === canonicalPosition(pos) && r['이름'] === name);
    if (!dup) {
      const before = (await sheetsDb.readAll('찬양편성', { fresh: true })).filter((r) => r['팀ID'] === team && inScope(r, scope) && canonicalPosition(r['포지션']) === canonicalPosition(pos)).map((r) => String(r['이름'] || '').trim());
      await sheetsDb.appendRow('찬양편성', { 'ID': 'A' + Date.now().toString(36), '팀ID': team, ...scopeFields(scope), '포지션': pos, '이름': name });
      await logLineup(req, team, scope, pos, before, before.concat([name]));
    }
  }
  backTo(req, res, team, scope);
});

router.post('/conti/lineup/unassign', requireTeam, async (req, res) => {
  const b = req.body || {};
  const row = Number(b.__row);
  if (row) {
    try {
      const all = await sheetsDb.readAll('찬양편성', { fresh: true });
      const gone = all.find((r) => r.__row === row);
      await sheetsDb.deleteRow('찬양편성', row);
      if (gone && gone['팀ID'] === req.ctx.current) {
        const sc = { event: String(gone['행사ID'] || ''), date: String(gone['날짜'] || '') };
        const pos = canonicalPosition(gone['포지션']);
        const before = all.filter((r) => r['팀ID'] === gone['팀ID'] && inScope(r, sc) && canonicalPosition(r['포지션']) === pos).map((r) => String(r['이름'] || '').trim());
        await logLineup(req, gone['팀ID'], sc, pos, before, all.filter((r) => r !== gone && r['팀ID'] === gone['팀ID'] && inScope(r, sc) && canonicalPosition(r['포지션']) === pos).map((r) => String(r['이름'] || '').trim()));
      }
    } catch (e) { console.error('[편성 삭제 실패]', e.message); }
  }
  backTo(req, res, b.team, scopeFrom(b));
});

/** 콘티 화면의 "주일 편성"에서 바꾼 것도 스케줄 변경 기록에 (lib/scheduleLog.js) */
async function logLineup(req, team, scope, pos, before, after) {
  const key = scope.event ? 'ev-' + scope.event : scope.date;
  await schedLog.log(schedLog.assignEntry(team, String(req.ctx.member['이름'] || ''), { key, date: scope.date, evName: await schedLog.evName(team, scope.event) }, canonicalPosition(pos), before, after));
}

router.post('/conti/songs', requireTeam, upload.array('파일', 12), guestGate.afterUpload, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  const kind = b['구분'] === '결단' ? '결단' : b['구분'] === '폐회송' ? '폐회송' : '콘티';
  const title = String(b['제목'] || '').trim();
  if (!title) return backTo(req, res, team, scope);
  const all = (await sheetsDb.readAll('찬양콘티')).filter((r) => r['팀ID'] === team && inScope(r, scope) && r['구분'] === kind);
  // 설교 후 찬양(결단) · 폐회송은 곡 하나만 — 이미 있으면 새로 추가하지 않음(기존 곡을 지우고 다시 올려야 함)
  if ((kind === '결단' || kind === '폐회송') && all.length >= 1) return backTo(req, res, team, scope);
  const sid = 'C' + Date.now().toString(36);
  await sheetsDb.appendRow('찬양콘티', {
    'ID': sid, '팀ID': team, ...scopeFields(scope), '구분': kind,
    '순서': all.length + 1, '제목': title, '팀': b['팀'] || '', 'Key': b['Key'] || '', '유튜브': b['유튜브'] || '',
    '송폼': b['송폼'] || '', 'BPM': b['BPM'] || '', '비고': b['비고'] || '', '만든시각': new Date().toISOString(),
  });
  await contiLog.log(kind === '폐회송' ? null : contiLog.addEntry(team, whoName(req), scope, { 'ID': sid, '제목': title, '구분': kind }));
  // 곡을 만들 때 악보(PDF · 사진 · 링크)도 함께 — 만든 곡에 바로 묶임. 악보 제목은 파일 이름
  try {
    const wf = await webSheetFile(b.url, title);          // 웹에서 찾아 고른 악보 이미지 → PDF 한 개
    if (wf) req.files = (req.files || []).concat([wf]);
    if (b.header !== '0' && kind !== '폐회송') { try { await headerizeFiles(req, team, scope, sid); } catch (e) { console.error('[악보 헤더 추가 실패 — 원본 그대로 올림]', e.message); } }
    await saveSheetsFrom(req, team, scope, sid, { 'Key': b['Key'] || '', 'BPM': b['BPM'] || '' }, true);
  } catch (e) { console.error('[곡 악보 저장 실패]', e.message); }
  liveNotify(team, scope, 'saveWorshipSong');
  if (kind !== '폐회송') tellSong(req, team, scope, title);
  if ((req.files || []).length) sheetHeaders.queue(team, scope, liveNotify);
  backTo(req, res, team, scope);
});

/** 콘티 곡 순서 바꾸기 — 화면에서 끌어 옮긴 곡 ID 순서(ids, 쉼표로 이음)를 받아 "순서" 칸만 1..n 으로 다시 씁니다.
 *  · 설교 후 찬양 · 폐회송은 곡이 하나뿐이라 대상이 아님 · 그 사이 다른 사람이 추가해서 화면에 없던 곡은 원래 순서대로 뒤에 붙임
 *  · 예전에 곡을 지웠다 추가해서 순서 번호가 겹쳤던 것도 이때 깔끔하게 정리됩니다 */
router.post('/conti/songs/reorder', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  if (!req.ctx.teams.includes(team)) return backTo(req, res, req.ctx.current, scope);
  const ids = String(b.ids || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (ids.length) {
    try {
      const rows = (await sheetsDb.readAll('찬양콘티', { fresh: true }))
        .filter((r) => r['팀ID'] === team && inScope(r, scope) && r['구분'] !== '결단' && r['구분'] !== '폐회송');
      const byId = new Map(rows.map((r) => [String(r['ID']), r]));
      const seen = new Set();
      const ordered = [];
      ids.forEach((id) => { const r = byId.get(id); if (r && !seen.has(id)) { seen.add(id); ordered.push(r); } });
      rows.slice().sort((a, c) => Number(a['순서'] || 0) - Number(c['순서'] || 0))
        .forEach((r) => { if (!seen.has(String(r['ID']))) ordered.push(r); });
      const cells = [];
      ordered.forEach((r, i) => { if (Number(r['순서']) !== i + 1) cells.push({ row: r.__row, header: '순서', value: i + 1 }); });
      if (cells.length) {
        const prevRows = rows.slice().sort((a, c) => Number(a['순서'] || 0) - Number(c['순서'] || 0));
        await sheetsDb.updateCells('찬양콘티', cells);
        await contiLog.log(contiLog.orderEntry(team, whoName(req), scope, prevRows.map((r) => r['제목']), ordered.map((r) => r['제목']), prevRows.map((r) => r['ID']), ordered.map((r) => r['ID'])));
      }
      liveNotify(team, scope, 'saveWorshipSong');
      if (cells.length) sheetHeaders.queue(team, scope, liveNotify);   // 머리말의 곡 번호도 새 순서로 (뒤에서)
    } catch (e) { console.error('[콘티 순서 저장 실패]', e.message); }
  }
  backTo(req, res, team, scope);
});

/** 곡 제목·Key·BPM 등을 수정 (church-app처럼 삭제 후 다시 올리지 않아도 됩니다) */
router.post('/conti/songs/edit', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  const row = Number(b.__row);
  const title = String(b['제목'] || '').trim();
  if (row && title) {
    try {
      // 그 줄의 원래 ID · 옛 솔로 기록은 그대로 둡니다 (ID 가 바뀌면 "이 곡 전용 악보"가 곡에서 떨어져 나감)
      const all0 = await sheetsDb.readAll('찬양콘티', { fresh: true });
      // 줄 번호가 그 사이 바뀌었으면(앞 곡 삭제 등) ID 로 다시 찾음 — 다른 곡 줄을 덮어쓰지 않게
      let old = all0.find((r) => r.__row === row && r['팀ID'] === team && (!b['ID'] || r['ID'] === b['ID']));
      if (!old && b['ID']) old = all0.find((r) => r['ID'] === b['ID'] && r['팀ID'] === team);
      if (!old) throw new Error('곡을 찾지 못했어요 (다른 사람이 지웠을 수 있음)');
      // 수정 창을 연 뒤 다른 사람(또는 라이브 악보)이 바꾼 칸은, 내가 그 칸을 건드리지 않았으면 그대로 둠
      // (예전에는 오래 열어 둔 수정 창을 저장하면 그 사이 들어온 송폼 · 유튜브가 빈 값으로 지워졌어요)
      let base = null; try { base = b._base ? JSON.parse(b._base) : null; } catch (e) { base = null; }
      const pick = (col) => {
        const sent = b[col] == null ? null : String(b[col]);
        if (sent == null) return String(old[col] || '');                                   // 폼에 칸이 없으면 지우지 않음
        if (base && Object.prototype.hasOwnProperty.call(base, col) && String(base[col] || '') === sent.trim()) return String(old[col] || '');
        return sent;
      };
      const next = {
        'ID': old['ID'] || b['ID'] || '', '팀ID': team, ...scopeFields(scope), '구분': b['구분'] === '결단' ? '결단' : b['구분'] === '폐회송' ? '폐회송' : '콘티',
        '순서': old['순서'] || b['순서'] || 0, '제목': base && String(base['제목'] || '') === title ? (old['제목'] || title) : title,
        '팀': pick('팀'), 'Key': pick('Key'), '유튜브': pick('유튜브'),
        '송폼': pick('송폼'), 'BPM': pick('BPM'), '비고': pick('비고'), '만든시각': old['만든시각'] || b['만든시각'] || new Date().toISOString(),
        '솔로': old['솔로'] || '',
      };
      await sheetsDb.updateRow('찬양콘티', old.__row, next);
      // 저장은 여기서 끝 — 화면은 바로 돌아가고, 기록 · 알림 · 머리말 악보 다시 만들기는 뒤에서 (예전엔 머리말을 최대 8초 기다렸어요)
      const by = whoName(req);
      setImmediate(() => {
        if (next['구분'] !== '폐회송') contiLog.log(contiLog.editEntries(team, by, scope, old, next)).catch(() => {});
        liveNotify(team, scope, 'saveWorshipSong');
        if (['제목', '팀', 'Key', 'BPM', '송폼'].some((c) => String(old[c] || '') !== String(next[c] || ''))) sheetHeaders.queue(team, scope, liveNotify);
      });
    } catch (e) { console.error('[콘티 수정 실패]', e.message); }
  }
  backTo(req, res, team, scope);
});

/** 한꺼번에 올리기 — 한 줄에 "제목 - 원곡팀 - Key" */
router.post('/conti/songs/bulk', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  const kind = b['구분'] === '결단' ? '결단' : b['구분'] === '폐회송' ? '폐회송' : '콘티';
  let lines = String(b['목록'] || '').split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  if (lines.length) {
    const all = (await sheetsDb.readAll('찬양콘티')).filter((r) => r['팀ID'] === team && inScope(r, scope) && r['구분'] === kind);
    // 설교 후 찬양(결단) · 폐회송은 곡 하나만 — 이미 있으면 건너뛰고, 없으면 첫 줄 하나만 반영
    if (kind === '결단' || kind === '폐회송') lines = all.length >= 1 ? [] : lines.slice(0, 1);
    let seq = all.length;
    const added = [];
    for (const ln of lines) {
      const parts = ln.replace(/^\d+[.)]\s*/, '').split(/\s+[-–|]\s+|\t/);
      const title = (parts[0] || '').trim();
      if (!title) continue;
      seq += 1;
      added.push(contiLog.addEntry(team, whoName(req), scope, { 'ID': 'C' + Date.now().toString(36) + seq, '제목': title, '구분': kind }));
      await sheetsDb.appendRow('찬양콘티', {
        'ID': 'C' + Date.now().toString(36) + seq, '팀ID': team, ...scopeFields(scope), '구분': kind, '순서': seq,
        '제목': title, '팀': (parts[1] || '').trim(), 'Key': (parts[2] || '').trim(), '유튜브': '',
        '송폼': '', 'BPM': '', '비고': '', '만든시각': new Date().toISOString(), '솔로': '[]',
      });
      if (kind !== '폐회송') tellSong(req, team, scope, title);
    }
    if (kind !== '폐회송') await contiLog.log(added);
  }
  liveNotify(team, scope, 'saveWorshipSongs');
  backTo(req, res, team, scope);
});

/** 설교 후 찬양 안내 바꾸기 — 기본 · 마지막 곡 부르고 기도 · 직접 적기 (이 예배만) */
router.post('/conti/after-sermon', requireTeam, async (req, res) => {
  const b = req.body || {}, team = String(b.team || '').trim(), scope = scopeFrom(b);
  if (!team || !req.ctx.teams.includes(team) || guestAccess.isGuest(req.ctx.member)) return res.status(403).type('text').send('이 콘티를 고칠 권한이 없습니다.');
  try {
    const r = await afterSermon.set(team, scope, String(b.m || ''), b.t), last = lastTitle(await loadWeek(team, scope));
    const before = afterSermon.text(r.before, last), after = afterSermon.text(r.after, last);
    if (before !== after) { await contiLog.log({ team, by: whoName(req), scope, kind: '수정', song: '설교 후 찬양', field: '안내', before, after }); liveNotify(team, scope, 'saveWorshipSong'); }
  } catch (e) { console.error('[설교 후 안내 저장 실패]', e.message); }
  backTo(req, res, team, scope);
});

router.post('/conti/songs/delete', requireTeam, async (req, res) => {
  const b = req.body || {};
  const row = Number(b.__row);
  if (row) {
    try {
      const gone = (await sheetsDb.readAll('찬양콘티', { fresh: true })).find((r) => r.__row === row);
      await sheetsDb.deleteRow('찬양콘티', row);
      if (gone && gone['행사ID'] && gone['구분'] === '폐회송') await markClosingRemoved(gone['팀ID'], { event: String(gone['행사ID']) }, true);
      if (gone && gone['팀ID'] === String(b.team || '').trim() && gone['구분'] !== '폐회송') await contiLog.log(contiLog.removeEntry(gone['팀ID'], whoName(req), { event: String(gone['행사ID'] || ''), date: String(gone['날짜'] || '') }, gone));
    } catch (e) { console.error('[콘티 삭제 실패]', e.message); }
  }
  liveNotify(b.team, scopeFrom(b), 'removeWorshipSong');
  if (row && b.team) sheetHeaders.queue(String(b.team).trim(), scopeFrom(b), liveNotify);   // 뒤 곡들의 번호가 당겨짐 (뒤에서)
  backTo(req, res, b.team, scopeFrom(b));
});

/** 파일 이름에서 제목 — 확장자를 떼고, 올릴 때 붙는 숫자_ 같은 군더더기 없이 */
function titleFromFile(name) {
  let t = String(name || '').replace(/^.*[\\/]/, '').replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  try { if (/Ã|Â|ì|ë|ê/.test(t) && !/[가-힣]/.test(t)) t = Buffer.from(t, 'latin1').toString('utf8'); } catch (e) { /* 그대로 */ }
  return t.slice(0, 80);
}
function titleFromLink(link) {
  try { const u = new URL(link); const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || ''); return titleFromFile(last) || u.hostname.replace(/^www\./, ''); } catch (e) { return '악보'; }
}
/** 웹에서 고른 이미지 주소들 → PDF 한 개 파일 객체({originalname,mimetype,buffer}). 주소가 없으면 null */
async function webSheetFile(urlsIn, title) {
  const urls = [].concat(urlsIn || []).map((u) => String(u || '').trim()).filter((u) => /^https?:\/\//i.test(u)).slice(0, sheetSearch.MAX_IMAGES);
  if (!urls.length) return null;
  const bufs = [];
  for (const u of urls) bufs.push(await sheetSearch.fetchImage(u));
  const name = String(title || '').trim().slice(0, 80) || '악보';
  return { originalname: name.replace(/[\\/:*?"<>|]/g, ' ') + '.pdf', mimetype: 'application/pdf', buffer: await sheetSearch.imagesToPdf(bufs) };
}
/** 올라온 악보 파일(들) · 링크를 악보저장소에 한 줄씩 저장 — 곡ID 가 있으면 그 곡 전용 악보. 저장한 개수를 돌려줌 */
async function saveSheetsFrom(req, team, scope, songId, extra, ignoreTyped) {
  const b = req.body || {};
  const typed = ignoreTyped ? '' : String(b['제목'] || '').trim();   // 곡을 만들 때의 '제목'은 곡 제목이라 악보 제목으로 쓰지 않음
  const files = (req.files || []).filter((f) => f && f.buffer && f.buffer.length);
  const jobs = [];
  for (const f of files) {
    try { jobs.push({ title: (files.length === 1 && typed) || titleFromFile(f.originalname) || typed || '악보', link: await driveStore.uploadPublic('악보', f), memo: f.__memo || '' }); }
    catch (e) { console.error('[악보 업로드 실패]', e.message); }
  }
  const link = String(b['링크'] || '').trim();
  if (!jobs.length && link) jobs.push({ title: typed || titleFromLink(link), link });
  for (let k = 0; k < jobs.length; k++) {
    const fid = 'F' + Date.now().toString(36) + k + Math.random().toString(36).slice(2, 4);
    (req.__newSheetIds = req.__newSheetIds || []).push(fid);                         // 변경기록의 "되돌리기"가 이 악보들을 지울 수 있게
    await sheetsDb.appendRow('악보저장소', Object.assign({
      'ID': fid, '팀ID': team, ...scopeFields(scope), '제목': jobs[k].title,
      '파일링크': jobs[k].link, '올린사람': req.ctx.member['이름'], '올린시각': new Date().toISOString(),
      '곡ID': String(songId || '').trim(),
    }, jobs[k].memo ? { '메모': jobs[k].memo } : {}, extra || {}));
  }
  return jobs.length;
}
/** 악보 올리기 — 제목은 안 써도 됩니다: 파일 이름이 제목이 되고(파일 여러 개를 한 번에도 가능), 링크만 넣으면 주소에서 따옴 */
router.post('/conti/sheets', requireTeam, upload.array('파일', 12), guestGate.afterUpload, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  // 곡에 올리는 악보는 언제나 악보 영역만 잘라 머리말을 닮 (예전엔 「헤더 자동 추가」를 체크해야 했음 · header=0 이면 원본 그대로)
  if (b.header !== '0' && b['곡ID']) { try { await headerizeFiles(req, team, scope, b['곡ID']); } catch (e) { console.error('[악보 헤더 추가 실패 — 원본 그대로 올림]', e.message); } }
  const n = await saveSheetsFrom(req, team, scope, b['곡ID']);
  if (n) {
    try {
      const song = b['곡ID'] ? (await sheetsDb.readAll('찬양콘티')).find((r) => r['ID'] === String(b['곡ID']) && r['팀ID'] === team) : null;
      await contiLog.log(contiLog.sheetEntry(team, whoName(req), scope, true, song, n === 1 ? '악보 1개' : '악보 ' + n + '개', { ids: req.__newSheetIds || [] }));
    } catch (e) { console.error('[악보 변경 기록 실패]', e.message); }
  }
  if (n) liveNotify(team, scope, 'saveSheets');                       // 열린 라이브 악보 · 방송팀 화면이 새 악보를 받아 가게
  if (n) sheetHeaders.queue(team, scope, liveNotify);                // 머리말의 콘티 전체 쪽 번호(1 / 5)를 새 쪽 수로 — 뒤에서
  backTo(req, res, team, scope);
});

/** "헤더 자동 추가" — 올린 악보 파일마다 곡 정보(제목 · 원곡팀 · KEY · BPM · 송폼) 머리말을 단 PDF 로 바꿔 req.files 에 되돌려 놓음.
 *  곡 정보는 클라이언트 값이 아니라 저장된 곡 줄에서 읽음. 파일 하나가 실패하면 그 파일만 원본 그대로. crop 은 파일 순서대로 "l,t,r,b" 를 | 로 이음 */
async function headerizeFiles(req, team, scope, songId) {
  const files = (req.files || []).filter((f) => f && f.buffer && f.buffer.length);
  if (!files.length) return;
  const rows = (await sheetsDb.readAll('찬양콘티', { fresh: true })).filter((r) => r['팀ID'] === team && inScope(r, scope));
  const row = rows.find((r) => r['ID'] === String(songId || '').trim());
  if (!row) return;
  const s = sheetHeaders.songInfo(rows, row);
  const crops = String((req.body || {}).crop || '').split('|');
  // 이 곡에 이미 머리말 악보가 있으면, 새로 올리는 파일은 모두 "이어지는 악보" — 정식 머리말은 곡의 첫 악보 첫 쪽에만
  const mine = (await sheetsDb.readAll('악보저장소')).filter((r) => r['팀ID'] === team && r['곡ID'] === row['ID']);
  const hasHead = sheetHeaders.isCont(mine, null);
  for (let i = 0; i < files.length; i++) {
    const cont = hasHead || i > 0;
    try {
      const pdf = await pkgPdf.buildSongSheet(s, { buf: files[i].buffer, crop: crops[i] || '' }, sheetSearch.imagesToPdf, { cont });
      if (pdf) {
        // 원본은 비공개로 따로 보관 — 나중에 곡 정보(BPM 등)가 바뀌면 머리말을 다시 만들고, 올린 뒤에도 자르기를 다시 할 수 있게
        let src = '';
        try { src = await driveStore.uploadPrivate('악보원본', { buffer: files[i].buffer, mimetype: files[i].mimetype, originalname: files[i].originalname || '악보' }); } catch (e) { console.error('[악보 원본 보관 실패]', e.message); }
        if (src) files[i].__memo = sheetHeaders.encode({ src, spec: '', crop: crops[i] || '', header: true, sig: sheetHeaders.sigOf(s), priv: true, cont });
        files[i].buffer = pdf; files[i].mimetype = 'application/pdf'; files[i].originalname = String(files[i].originalname || '악보').replace(/\.[^.]*$/, '') + '.pdf'; files[i].size = pdf.length;
      }
    } catch (e) { console.error('[악보 헤더 추가 실패]', files[i].originalname, e.message); }
  }
}

/** 헤더 자동 추가 미리보기 — 올릴 파일에서 자동으로 찾은 악보 영역(0~1)을 알려 줌 (화면의 자르기 조정이 이 값에서 시작).
 *  pages=N 이면 1~N 쪽(최대 SHEET_CROP_MAX_PAGES) 모두 → boxes:[...] (못 찾은 쪽은 null). box 는 늘 첫 쪽 (예전 화면과 호환) */
const SHEET_CROP_MAX_PAGES = 20;
router.post('/conti/sheets/detect', requireTeam, upload.single('파일'), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const toBox = (d) => (d && d.box ? { l: d.box.left, t: d.box.top, r: d.box.right, b: d.box.bottom } : null);
  try {
    let buf = req.file && req.file.buffer;
    if (!buf) return res.json({ box: null, boxes: [] });
    if (buf.slice(0, 5).toString('latin1') !== '%PDF-') buf = await sheetSearch.imagesToPdf([buf]);
    const n = Math.max(1, Math.min(SHEET_CROP_MAX_PAGES, parseInt((req.body || {}).pages, 10) || 1));
    const want = Array.from({ length: n }, (_, i) => i + 1);
    const det = await require('../lib/sheetCrop').detect(buf, want, n > 1 ? 15000 : 8000);
    const boxes = want.map((no) => toBox(det.find((d) => d.pageNo === no)));
    res.json({ box: boxes[0], boxes });
  } catch (e) { res.json({ box: null, boxes: [] }); }
});

/* ---------- 이미 올린 곡 악보에 자르기 · 머리말 다시 적용 ---------- */
/** 이 줄을 고칠 때 쓸 원본 — 이미 머리말 · 자르기를 적용한 악보면 보관해 둔 원본(+ 그 쪽), 아니면 지금 파일(+ 쪽 범위) */
function reformatSource(row) {
  const h = sheetHeaders.parse(row);
  return h ? { src: h.src, spec: h.spec, crop: h.crop, header: h.header, headed: true, priv: h.priv } : { src: row['파일링크'], spec: pageSpec.cleanSpec(row['쪽'] || ''), crop: '', header: true, headed: false, priv: false };
}
async function sheetRowOf(req, team, rowNo) {
  if (!team || !req.ctx.teams.includes(team)) return null;
  const rows = await sheetsDb.readAll('악보저장소', { fresh: true });
  return rows.find((r) => r.__row === Number(rowNo) && r['팀ID'] === team && r['파일링크']) || null;
}
const kindOfBytes = (buf) => (buf.slice(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf'
  : buf[0] === 0xFF && buf[1] === 0xD8 ? 'image/jpeg' : buf.slice(0, 4).toString('hex') === '89504e47' ? 'image/png' : buf.slice(0, 4).toString('latin1') === 'RIFF' ? 'image/webp' : '');

/** 자르기 창에 띄울 원본 바이트 — 쪽 범위가 있으면 그 쪽만 (창의 쪽 번호 = 저장할 자르기 값의 순서) */
router.get('/conti/sheets/source', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const row = await sheetRowOf(req, String(req.query.team || '').trim(), req.query.row);
    if (!row) return res.status(404).type('text').send('악보를 찾지 못했어요.');
    const src = reformatSource(row);
    let buf = await fileBytes.get(src.src);
    if (!buf) return res.status(502).type('text').send('원본 악보를 받지 못했어요.');
    let type = kindOfBytes(buf);
    if (!type) return res.status(415).type('text').send('PDF · 사진 악보만 자를 수 있어요.');
    if (src.spec && type === 'application/pdf') { const part = await require('../lib/pdfPart').extract(buf, src.spec); if (part) buf = part; }
    res.set({ 'Content-Type': type, 'Content-Length': String(buf.length) });
    res.send(buf);
  } catch (e) { console.error('[악보 원본 열기 실패]', e.message); res.status(500).type('text').send('원본 악보를 열지 못했어요.'); }
});

/** 자르기 · 머리말 적용 저장 — crop("l,t,r,b;…" 쪽마다), header('1' 이면 인쇄용 PDF 와 같은 머리말), revert('1' 이면 원본으로 되돌림).
 *  원본은 그대로 두고 새 PDF 를 만들어 이 줄에 끼우며, 메모에 만든 방법을 남겨 곡 정보가 바뀌면 머리말을 자동으로 다시 만듦 */
router.post('/conti/sheets/reformat', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  try {
    const row = await sheetRowOf(req, team, b.__row);
    if (!row || !row['곡ID'] || !inScope(row, scope)) return backTo(req, res, team, scope);
    const src = reformatSource(row);
    if (b.revert === '1') {
      if (src.headed) {
        let link = src.src, spec = src.spec;
        if (src.priv) {                                       // 비공개로 보관한 원본 — 공개 사본을 만들어 끼움
          const ob = await fileBytes.get(link);
          if (!ob) return backTo(req, res, team, scope);
          link = await driveStore.uploadPublic('악보', { buffer: ob, mimetype: kindOfBytes(ob) || 'application/octet-stream', originalname: String(row['제목'] || '악보') + (kindOfBytes(ob) === 'application/pdf' ? '.pdf' : '') });
        }
        await sheetsDb.updateCells('악보저장소', [{ row: row.__row, header: '파일링크', value: link }, { row: row.__row, header: '쪽', value: spec }, { row: row.__row, header: '메모', value: '' }]);
        liveNotify(team, scope, 'saveSheetSplit');
      }
      return backTo(req, res, team, scope);
    }
    const songs = (await sheetsDb.readAll('찬양콘티', { fresh: true })).filter((r) => r['팀ID'] === team && inScope(r, scope));
    const song = songs.find((r) => r['ID'] === row['곡ID']);
    if (!song) return backTo(req, res, team, scope);
    const buf = await fileBytes.get(src.src);
    if (!buf) { console.error('[자르기 · 머리말 — 원본을 받지 못함]', src.src); return backTo(req, res, team, scope); }
    const header = b.header === '1';
    const crop = String(b.crop || '').slice(0, 4000);
    const info = sheetHeaders.songInfo(songs, song);
    const cont = header && sheetHeaders.isCont((await sheetsDb.readAll('악보저장소', { fresh: true })).filter((r) => r['팀ID'] === team && r['곡ID'] === row['곡ID']), row);
    const pdf = await sheetHeaders.render(info, buf, { spec: src.spec, crop, header, cont });
    if (!pdf) return backTo(req, res, team, scope);
    const link = await sheetHeaders.uploadPdf(song['제목'] || row['제목'], pdf);
    await sheetsDb.updateCells('악보저장소', [
      { row: row.__row, header: '파일링크', value: link }, { row: row.__row, header: '쪽', value: '' },
      { row: row.__row, header: '쪽수', value: '' },
      { row: row.__row, header: '메모', value: sheetHeaders.encode({ src: src.src, spec: src.spec, crop, header, sig: header ? sheetHeaders.sigOf(info) : '', priv: src.priv, cont }) },
    ]);
    liveNotify(team, scope, 'saveSheetSplit');
    sheetHeaders.queue(team, scope, liveNotify);
  } catch (e) { console.error('[자르기 · 머리말 적용 실패]', e.message); }
  backTo(req, res, team, scope);
});

/** 웹에서 악보 이미지 찾기 — 검색 결과(JSON). 키가 없으면 configured:false 로 알려 줘서 화면이 설정 안내를 보여 줌 */
router.get('/conti/sheetsearch', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!sheetSearch.configured()) return res.json({ configured: false, items: [] });
  try { res.json({ configured: true, items: await sheetSearch.search(req.query.q, req.query.start) }); }
  catch (e) {
    console.error('[악보 검색 실패]', e.message);
    // 구글이 돌려준 이유를 그대로 보여 줌 — 키 · 검색엔진 설정 문제는 잠시 뒤 다시 해도 안 되므로 원인을 알려야 고칠 수 있음
    const why = e.status ? ' (검색 서비스 응답 ' + e.status + ': ' + String(e.message || '').slice(0, 160) + ')' : (e.name === 'TimeoutError' ? ' (구글 응답 지연)' : '');
    res.json({ configured: true, items: [], error: e.code === 'QUOTA' ? '오늘 검색 가능 횟수를 다 썼어요. 내일 다시 해 주세요.' : '검색하지 못했어요.' + (e.status === 400 || e.status === 403 || e.status === 404 ? ' 검색 키·검색엔진 설정을 확인해야 해요.' : ' 잠시 뒤 다시 해 주세요.') + why });
  }
});

/** 붙여넣은 이미지 주소 미리 확인 — 서버가 실제로 받아 JPG/PNG 로 쓸 수 있는지 (저장 단계에서 조용히 실패하지 않게) */
router.get('/conti/sheetsearch/check', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { await sheetSearch.imagesToPdf([await sheetSearch.fetchImage(String(req.query.url || '').trim())]); res.json({ ok: true }); }
  catch (e) { res.json({ ok: false, error: /JPG|PNG|이미지|주소|이동/.test(String(e.message)) ? e.message : '이 주소에서 이미지를 가져올 수 없어요 (JPG · PNG 만 가능)' }); }
});

/** 고른 이미지(들)를 받아 PDF 한 개로 묶어 악보로 저장 — 곡ID 가 있으면 그 곡 전용 */
router.post('/conti/sheets/fromweb', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  try {
    const f = await webSheetFile(b.url, b['제목']);
    if (f) {
      req.files = [f];
      if (b['곡ID']) { try { await headerizeFiles(req, team, scope, b['곡ID']); } catch (e) { console.error('[악보 헤더 추가 실패 — 원본 그대로 올림]', e.message); } }
      if (await saveSheetsFrom(req, team, scope, b['곡ID'], null, false)) {
        liveNotify(team, scope, 'saveSheets');
        const song = b['곡ID'] ? (await sheetsDb.readAll('찬양콘티')).find((r) => r['ID'] === String(b['곡ID']) && r['팀ID'] === team) : null;
        await contiLog.log(contiLog.sheetEntry(team, whoName(req), scope, true, song, '웹에서 찾은 악보', { ids: req.__newSheetIds || [] }));
      }
    }
  } catch (e) { console.error('[웹 악보 저장 실패]', e.message); }
  backTo(req, res, team, scope);
});

/** 묶음 악보(pkg 줄)의 페이지를 곡마다 연결 — 폼의 "쪽_<곡ID>" = '3-5,8'. 비운 곡은 이 파일과의 연결을 끊고, 그대로인 곡은 건드리지 않음(필기 유지).
 *  저장은 바로 끝남: 우선 원본의 그 페이지로 연결해 두고, 자르기 · 머리말은 뒤에서 만들어 바꿔 끼움 (lib/sheetHeaders.js refresh).
 *  → { ids: 새 줄 ID들, n: 연결된 곡 수, gone: 지운 줄들 } */
async function linkPages(req, team, scope, pkg) {
  const b = req.body || {}, link = pkg['파일링크'], header = b.header === '1';
  const [songRows, sheetRows] = await Promise.all([sheetsDb.readAll('찬양콘티', { fresh: true }), sheetsDb.readAll('악보저장소', { fresh: true })]);
  const songs = new Map(songRows.filter((r) => r['팀ID'] === team && inScope(r, scope)).map((r) => [r['ID'], r]));
  const here = sheetRows.filter((r) => r['팀ID'] === team && inScope(r, scope) && r['곡ID']);
  const now = packLinks(link, new Set(songs.keys()), here);
  const put = [], gone = [], base = Date.now().toString(36);
  let n = 0;
  Object.keys(b).forEach((k) => {
    if (k.indexOf('쪽_') !== 0) return;
    const song = songs.get(k.slice(2)); if (!song) return;
    const spec = pageSpec.cleanSpec(b[k]), old = now[song['ID']];
    if (spec) n++;
    if (old && old.spec === spec && old.header === header) return;
    if (old) gone.push(old.row);
    if (!spec) return;
    put.push({
      'ID': 'F' + base + put.length + Math.random().toString(36).slice(2, 4), '팀ID': team, ...scopeFields(scope), '제목': String(song['제목'] || '').trim() || String(pkg['제목'] || '악보'),
      '파일링크': link, '올린사람': req.ctx.member['이름'], '올린시각': new Date().toISOString(), '곡ID': song['ID'],
      'Key': String(song['Key'] || ''), 'BPM': String(song['BPM'] || ''), '인도자': '', '쪽수': pageSpec.specPages(spec).length,
      '메모': header ? sheetHeaders.encode({ src: link, spec, crop: '', header: true, sig: '' }) : '', '저장소날짜': '', '쪽': spec,
    });
  });
  if (gone.length) await sheetsDb.deleteRows('악보저장소', gone.map((r) => r.__row));
  if (put.length) await sheetsDb.appendRows('악보저장소', put);
  return { ids: put.map((r) => r['ID']), n, gone };
}
function backWithMsg(req, res, team, scope, msg) {
  if (histBack((req.body || {}).back)) return backTo(req, res, team, scope);
  spa.redirect(req, res, contiUrl(team, scope) + '&msg=' + encodeURIComponent(msg));
}

/** 이미 올린 묶음 악보의 곡별 페이지를 다시 연결 */
router.post('/conti/sheets/split', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim(), scope = scopeFrom(b), link = String(b['파일링크'] || '').trim();
  if (!team || !req.ctx.teams.includes(team) || !link) return backTo(req, res, team, scope);
  try {
    const pkg = (await sheetsDb.readAll('악보저장소', { fresh: true })).find((r) => r['팀ID'] === team && inScope(r, scope) && r['파일링크'] === link && !r['곡ID']);
    if (!pkg) return backTo(req, res, team, scope);
    const r = await linkPages(req, team, scope, pkg);
    try {
      if (r.gone.length) await contiLog.log(contiLog.sheetEntry(team, whoName(req), scope, false, null, `${pkg['제목']} (예전 페이지 연결 ${r.gone.length}곡)`, { rows: r.gone.map(contiLog.strip) }));
      if (r.ids.length) await contiLog.log(contiLog.sheetEntry(team, whoName(req), scope, true, null, `${pkg['제목']} (${r.ids.length}곡 페이지 연결)`, { ids: r.ids }));
    } catch (e) { console.error('[악보 변경 기록 실패]', e.message); }
    liveNotify(team, scope, 'saveSheetSplit');
    sheetHeaders.queue(team, scope, liveNotify);
    backWithMsg(req, res, team, scope, `${r.n}곡에 페이지를 연결했어요.`);
  } catch (e) { console.error('[곡별 페이지 연결 실패]', e.message); backWithMsg(req, res, team, scope, '페이지를 연결하지 못했어요. 잠시 뒤 다시 해 주세요.'); }
});

/** 이전 콘티에서 가져오기 · 설교 후 찬양을 "콘티 마지막 곡과 같게" — 곡 ID 들을 이 예배(scope)에 그대로 복사 (Key · BPM · 송폼 · 유튜브 · 원곡팀, 선택하면 설명 · 곡 악보까지) */
router.post('/conti/songs/import', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  const kind = b['구분'] === '결단' ? '결단' : '콘티';
  const ids = Array.from(new Set([].concat(b['곡'] || []).map((x) => String(x || '').trim()).filter(Boolean))).slice(0, 30);
  const withSheets = String(b['악보'] || '') === '1', withNote = String(b['설명'] || '') === '1';
  if (ids.length && req.ctx.teams.includes(team)) {
    const [all, sheets] = await Promise.all([sheetsDb.readAll('찬양콘티', { fresh: true }), sheetsDb.readAll('악보저장소', { fresh: true })]);
    const here = all.filter((r) => r['팀ID'] === team && inScope(r, scope) && (r['구분'] === '결단' ? '결단' : '콘티') === kind);
    let pick = ids;
    if (kind === '결단') pick = here.length ? [] : ids.slice(0, 1);          // 설교 후 찬양은 한 곡만 — 이미 있으면 건너뜀
    const have = new Set(here.map((r) => songNorm(r['제목'])));
    let seq = here.reduce((m, r) => Math.max(m, Number(r['순서']) || 0), 0), n = 0;
    const imported = [];
    for (const id of pick) {
      const src = all.find((r) => r['ID'] === id && r['팀ID'] === team);                // 같은 팀의 곡만
      if (!src || !String(src['제목'] || '').trim()) continue;
      const norm = songNorm(src['제목']);
      if (have.has(norm)) continue;                                                    // 같은 제목이 이미 있으면 겹쳐 넣지 않음
      have.add(norm); seq += 1; n += 1;
      tellSong(req, team, scope, String(src['제목']).trim());
      const nid = 'C' + Date.now().toString(36) + seq + Math.random().toString(36).slice(2, 4);
      imported.push(contiLog.addEntry(team, whoName(req), scope, { 'ID': nid, '제목': String(src['제목']).trim(), '구분': kind }));
      await sheetsDb.appendRow('찬양콘티', {
        'ID': nid, '팀ID': team, ...scopeFields(scope), '구분': kind, '순서': seq, '제목': src['제목'], '팀': src['팀'] || '', 'Key': src['Key'] || '',
        '유튜브': src['유튜브'] || '', '송폼': src['송폼'] || '', 'BPM': src['BPM'] || '', '비고': withNote ? (src['비고'] || '') : '', '만든시각': new Date().toISOString(),
      });
      if (withSheets) {
        const mine = sheets.filter((f) => f['곡ID'] === src['ID'] && f['팀ID'] === team && f['파일링크']);
        for (let k = 0; k < mine.length; k++) {
          await sheetsDb.appendRow('악보저장소', {
            'ID': 'F' + Date.now().toString(36) + seq + k, '팀ID': team, ...scopeFields(scope), '제목': mine[k]['제목'] || '악보', '파일링크': mine[k]['파일링크'],
            '올린사람': req.ctx.member['이름'], '올린시각': new Date().toISOString(), '곡ID': nid,
            'Key': mine[k]['Key'] || '', 'BPM': mine[k]['BPM'] || '', '인도자': mine[k]['인도자'] || '', '쪽수': mine[k]['쪽수'] || '', '메모': mine[k]['메모'] || '',
            '악기': mine[k]['악기'] || '', '쪽': mine[k]['쪽'] || '',                                                  // 패키지 악보에서 이 곡이 차지하는 쪽 범위도 함께
          });
        }
      }
    }
    if (n) await contiLog.log(imported);
    if (n) liveNotify(team, scope, 'saveWorshipSongs');
    if (n && withSheets) sheetHeaders.queue(team, scope, liveNotify);
  }
  backTo(req, res, team, scope);
});

/** 오프라인용 다운로드 계획 — 지금 보고 있는 예배 하나의 콘티 · 라이브 악보 화면 주소와 악보 파일 번호, 미리 받을 도구 파일.
 *  실제로 받는 일은 브라우저(public/js/offline.js)가 하고, 받은 것은 서비스워커(public/sw.js)가 인터넷 없이도 돌려줍니다. */
router.get('/conti/offline-plan', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const team = req.ctx.current;
    const base = week.normalizeDate(req.query.date);
    const evId = String(req.query.event || '').trim();
    const pd = prac.isDate(req.query.pd) ? String(req.query.pd) : '';           // 연습 화면에서 누르면 그날 연습하는 콘티 모두
    // 지금 보고 있는 예배 하나만 — 주일이면 그 주일, 특별예배 화면이면 그 예배 (앞뒤 주는 받지 않음)
    const ev = evId ? (await specialServices(team)).find((e) => e['ID'] === evId) : null;
    const dates = ev ? [] : [base];
    let scopes = ev ? [{ event: ev['ID'], date: ev['날짜'] }] : [{ event: '', date: base }];
    const gs = await practiceView.groups(team, prac.addDays(pd || scopes[0].date, -21), prac.addDays(pd || scopes[0].date, 7)).catch(() => []);
    const pg = pd ? gs.find((g) => g.date === pd) : null;
    if (pg && pg.targets.length) scopes = pg.targets.map((t) => ({ event: t.event || '', date: t.date }));
    if (guestAccess.isGuest(req.ctx.member)) { const can = []; for (const sc of scopes) if (await guestAccess.canSee(req.ctx.member, team, sc)) can.push(sc); scopes = can; }
    const pracOf = (sc) => { const g = pg || gs.find((x) => x.targets.some((t) => (sc.event ? t.event === sc.event : !t.event && t.date === sc.date))); return g ? `/practice-conti?team=${encodeURIComponent(team)}&pd=${encodeURIComponent(g.date)}` : ''; };
    const evs = scopes.some((sc) => sc.event) ? await specialServices(team) : [];
    const qs = (sc) => `team=${encodeURIComponent(team)}&` + (sc.event ? `event=${encodeURIComponent(sc.event)}` : `date=${encodeURIComponent(sc.date)}`);
    const allSheets = (await sheetsDb.readAll('악보저장소')).filter((r) => r['팀ID'] === team && r['파일링크']);
    // 예배마다 — 무엇이 저장되는지 (public/js/offline.js 가 기억해 두고, 인터넷이 없을 때 목록으로 보여 줌)
    const items = scopes.map((sc) => ({ team, date: sc.date, event: sc.event, conti: `/conti?${qs(sc)}`, live: `/conti/practice?${qs(sc)}`, prac: pracOf(sc),
      label: `${Number(sc.date.slice(5, 7))}월 ${Number(sc.date.slice(8, 10))}일 ${sc.event ? (evs.find((e) => e['ID'] === sc.event) || {})['이름'] || '주일 외 예배' : '주일'}`,
      sheets: Array.from(new Set(allSheets.filter((r) => inScope(r, sc)).map((r) => liveStore.sheetIdOf(team, r['파일링크'])))) }));
    const pages = Array.from(new Set(['/', `/schedule?team=${encodeURIComponent(team)}`].concat(...items.map((x) => [x.conti, x.live, x.prac]).map((a) => a.filter(Boolean)))));
    const sheets = Array.from(new Set([].concat(...items.map((x) => x.sheets))));
    const fs = require('fs'), path = require('path');
    const cues = (() => { try { return fs.readdirSync(path.join(__dirname, '..', 'public', 'worship', 'cues', 'en')).map((f) => '/worship/cues/en/' + f); } catch (e) { return []; } })();
    const extra = ['/site.webmanifest', '/vendor/pdfjs/pdf.min.js', '/vendor/pdfjs/pdf.worker.min.js', '/worship/pitch-worklet.js', '/socket.io/socket.io.js'].concat(cues);
    res.json({ ok: true, team, pages, sheets, extra, items, weeks: dates });
  } catch (e) { console.error('[오프라인 계획]', e && e.message); res.json({ ok: false, msg: '준비하지 못했습니다.' }); }
});

/** 유튜브 검색 (곡 입력칸 밑에 펼쳐지는 결과) — JSON */
router.get('/conti/youtube', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json(await youtube.search(req.query.q, req.query.page)); }
  catch (e) { console.error('[유튜브 검색]', e && e.message); res.json({ ok: false, msg: '검색하지 못했습니다.', openUrl: 'https://www.youtube.com/results?search_query=' + encodeURIComponent(String(req.query.q || '')) }); }
});
/** 붙여 넣은 유튜브 주소의 제목 · 채널 — JSON (못 읽으면 title 이 비어 있음) */
/* v9.6 — 유튜브 송폼 태그 (팀 · 영상마다) — 이어 듣기 플레이어 아래 「송폼 구간」 (public/worship/ytform.js) */
router.get('/conti/ytform', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json({ ok: true, result: await ytForm.get(req.ctx.current, req.query.vid) }); } catch (e) { res.json({ ok: false, error: e.user ? e.message : '불러오지 못했어요.' }); }
});
router.post('/conti/ytform', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const b = req.body || {};
  try {
    if (guestAccess.isGuest(req.ctx.member)) throw Object.assign(new Error('객원 멤버는 송폼 태그를 저장할 수 없어요.'), { user: true });
    res.json({ ok: true, result: await ytForm.save(req.ctx.current, String(req.ctx.member['이름'] || '팀원'), b.vid, b.title, b.tags, b.baseAt) });
  } catch (e) { if (!e.user) console.error('[송폼 태그]', e); res.json({ ok: false, error: e.user ? e.message : '저장하지 못했어요.' }); }
});

/** 곡 들어보기 — 유튜브 이어 듣기에서 들은 곡(영상 ID)을 적어 둠 → 홈 "다음 섬김" 카드의 "곡 들어보기 3/4" (lib/listenLog.js) */
router.post('/conti/listened', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const b = req.body || {};
  try { res.json({ ok: true, n: await require('../lib/listenLog').mark(req.ctx.current, String(req.ctx.member['이름'] || ''), b.vids || b.vid) }); }
  catch (e) { console.error('[곡 들어보기 기록]', e && e.message); res.json({ ok: false }); }
});

router.get('/conti/youtube/info', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { res.json((await youtube.info(req.query.url)) || {}); } catch (e) { res.json({}); }
});

/** 한 곡의 악보 순서 바꾸기 — 이웃한 두 악보의 줄 내용을 서로 맞바꿈 (악보 줄 번호가 곧 순서라서, 라이브 악보 · 인쇄용 PDF 도 같이 바뀜) */
router.post('/conti/sheets/move', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  try {
    const row = await sheetRowOf(req, team, b.__row);
    if (row && row['곡ID']) {
      const group = (await sheetsDb.readAll('악보저장소', { fresh: true })).filter((r) => r['팀ID'] === team && r['곡ID'] === row['곡ID'] && r['파일링크']).sort((x, y) => x.__row - y.__row);
      const i = group.findIndex((r) => r.__row === row.__row), j = i + (b.dir === 'up' ? -1 : 1);
      if (i >= 0 && group[j]) {
        const A = group[i], B = group[j];
        const strip = (r) => { const o = Object.assign({}, r); delete o.__row; return o; };
        await sheetsDb.updateRow('악보저장소', A.__row, strip(B));
        await sheetsDb.updateRow('악보저장소', B.__row, strip(A));
        try {
          const song = (await sheetsDb.readAll('찬양콘티')).find((r) => r['ID'] === row['곡ID'] && r['팀ID'] === team);
          await contiLog.log({ team, by: whoName(req), scope, kind: '악보순서', songId: row['곡ID'], song: (song && song['제목']) || '', field: '악보', before: String(A['제목'] || '악보'), after: (b.dir === 'up' ? '위로' : '아래로') });
        } catch (e) { console.error('[악보 순서 기록 실패]', e.message); }
        liveNotify(team, scope, 'saveSheets');
        sheetHeaders.queue(team, scope, liveNotify);   // 맨 앞 악보가 바뀌었으면 정식 머리말도 새 맨 앞 악보로 (뒤에서)
      }
    }
  } catch (e) { console.error('[악보 순서 바꾸기 실패]', e.message); }
  backTo(req, res, team, scope);
});

router.post('/conti/sheets/delete', requireTeam, async (req, res) => {
  const b = req.body || {};
  const row = Number(b.__row);
  if (row) {
    try {
      const team0 = String(b.team || '').trim();
      const gone = (await sheetsDb.readAll('악보저장소', { fresh: true })).find((r) => r.__row === row && r['팀ID'] === team0);
      await sheetsDb.deleteRow('악보저장소', row);
      liveNotify(team0, scopeFrom(b), 'removeSheet');
      if (gone) {
        const song = gone['곡ID'] ? (await sheetsDb.readAll('찬양콘티')).find((r) => r['ID'] === gone['곡ID'] && r['팀ID'] === team0) : null;
        await contiLog.log(contiLog.sheetEntry(team0, whoName(req), { event: String(gone['행사ID'] || ''), date: String(gone['날짜'] || '') }, false, song, String(gone['제목'] || '악보'), { row: contiLog.strip(gone) }));
      }
    } catch (e) { console.error('[악보 삭제 실패]', e.message); }
  }
  if (row && b.team) sheetHeaders.queue(String(b.team).trim(), scopeFrom(b), liveNotify);   // 맨 앞 악보를 지웠으면 다음 악보가 정식 머리말을 가짐 (뒤에서)
  backTo(req, res, b.team, scopeFrom(b));
});

/** 제목을 안 적었을 때 — 올린 파일 이름(확장자 빼고) → 유튜브 영상 제목 → 링크 끝 이름 → "녹음" */
async function autoRecTitle(file, link) {
  const clean = (t) => String(t || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (file && file.originalname) { const t = clean(file.originalname); if (t) return t; }
  if (link) {
    try { const i = await youtube.info(link); if (i && i.title) return String(i.title).slice(0, 80); } catch (e) { /* 아래로 */ }
    try { const seg = decodeURIComponent(new URL(link).pathname.split('/').filter(Boolean).pop() || ''); const t = clean(seg); if (t && !/^[A-Za-z0-9_-]{20,}$/.test(t)) return t; } catch (e) { /* 아래로 */ }
  }
  return '녹음';
}

/** R2 버킷에 직접 올려 둔 파일 경로 → 앱 녹음('/audio/<ID>')로 등록. R2 안에서 복사만 하므로 앱 서버 대역폭을 쓰지 않습니다.
 *  Cyberduck 에서 보이는 경로를 그대로 붙여 넣어도 됩니다 (맨 앞의 버킷 이름 · 슬래시는 자동으로 뗌). 원본 파일은 그대로 남습니다. */
const REC_EXT_TYPE = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', flac: 'audio/flac', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
async function linkFromR2Path(raw) {
  const r2 = require('../lib/r2');
  if (!r2.enabled()) throw new Error('R2 가 설정되지 않았습니다.');
  let key = String(raw || '').trim().replace(/^r2:\/*/i, '').replace(/^\/+/, '');
  const bucket = r2.bucketName();
  if (bucket && key.startsWith(bucket + '/')) key = key.slice(bucket.length + 1);
  if (!key || key.length > 400 || /(^|\/)\.\.(\/|$)/.test(key) || /[\u0000-\u001f]/.test(key)) throw new Error('R2 파일 경로가 올바르지 않아요.');
  if (/^(sheets|audio)\//.test(key)) throw new Error('앱이 쓰는 폴더(sheets · audio)의 파일은 이 방법으로 등록할 수 없어요.');
  const ext = (key.split('.').pop() || '').toLowerCase();
  if (!REC_EXT_TYPE[ext]) throw new Error('음원 · 영상 파일(mp3, m4a, wav, mp4 등)만 등록할 수 있어요.');
  const meta = await r2.headKey(key);
  if (!meta) throw new Error('R2 에서 이 경로의 파일을 찾지 못했어요: ' + key);
  const id = r2.newId();
  await r2.copyKeyToAudio(key, id, /^(audio|video)\//.test(meta.type) ? '' : REC_EXT_TYPE[ext]);
  return '/audio/' + id;
}

router.post('/conti/recordings', requireTeam, recIngest.big.single('파일'), guestGate.afterUpload, async (req, res) => {   // 큰 녹음 · 영상도 (디스크로 받아 R2 로)
  const b = req.body || {};
  const team = String(b.team || '').trim();
  if (!team || !req.ctx.teams.includes(team)) return res.status(403).type('text').send('이 찬양팀의 음원을 올릴 권한이 없습니다.');
  const scope = scopeFrom(b);
  let title = String(b['제목'] || '').trim();
  let link = String(b['링크'] || '').trim();
  const r2Path = String(b['R2경로'] || '').trim();
  if (!req.file && r2Path) {
    try { link = await linkFromR2Path(r2Path); } catch (e) { console.error('[녹음 R2 경로 등록 실패]', e.message); return res.status(400).type('text').send(e.message); }
    if (!title) title = (r2Path.split('/').pop() || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/_+/g, ' ').trim().slice(0, 80);
  }
  try { if (req.file) link = await recIngest.store(req.file); } catch (e) { console.error('[녹음 업로드 실패]', e.message); return res.status(400).type('text').send(e.message || '녹음을 올리지 못했어요.'); }
  if (!link) return backTo(req, res, team, scope);
  if (b['구분'] === '참고' && title && req.file) title = trackTitle(title, req.file.originalname);      // 한 곡에 원곡 · Inst 를 같이 올려도 이름이 구분되게
  if (!title) title = await autoRecTitle(req.file, String(b['링크'] || '').trim());
  await sheetsDb.appendRow('녹음', {
    'ID': 'R' + Date.now().toString(36), '팀ID': team, ...scopeFields(scope),
    '구분': b['구분'] === '예배' ? '예배' : b['구분'] === '참고' ? '참고' : '연습', '제목': title,      // V892 — 참고 = 곡 참고 음원 (라이브 악보에서 키 바꿔 재생)
    '링크': link, '올린사람': req.ctx.member['이름'], '올린시각': new Date().toISOString(),
  });
  const back = String(b.back || '');
  if (/^\/(practice-conti|conti\/listen)\?[^\s]*$/.test(back)) return spa.redirect(req, res, back);      // 연습 콘티에서 올렸으면 그 화면으로
  backTo(req, res, team, scope);
});

/** 녹음 플레이어에서 찍은 곡 시작 위치 저장 — { team, id: 녹음.ID, marks: [{t, id, k}] } → JSON */

/* ================= V13 녹음 듣기 화면 — 시안(Recording): 연습 · 예배 · 참고 음원 탭, 파형 · 구간 반복 · 속도 · 곡별로 듣기 ================= */
router.get('/conti/listen', requireTeam, async (req, res) => {
  const team = req.ctx.current;
  const eventRow = await specialServiceById(team, String(req.query.event || '').trim());
  const date = eventRow ? eventRow['날짜'] : week.normalizeDate(req.query.date);
  const scope = { event: eventRow ? eventRow['ID'] : '', date };
  const w = await loadWeek(team, scope);
  await markOther(w, team, scope, whoName(req)); w.sheets = w.sheets.filter((f) => !f._other);
  const KINDS = [['연습', (r) => r['구분'] !== '예배' && r['구분'] !== '참고'], ['예배', (r) => r['구분'] === '예배'], ['참고', (r) => r['구분'] === '참고']];
  const from = String(req.query.from || '');
  const kind = KINDS.some((k) => k[0] === req.query.kind) ? String(req.query.kind) : (w.recs.some(KINDS[0][1]) ? '연습' : w.recs.some(KINDS[1][1]) ? '예배' : w.recs.some(KINDS[2][1]) ? '참고' : '연습');
  const list = w.recs.filter(KINDS.find((k) => k[0] === kind)[1]).filter((r) => recSrc(r));
  const cur = list.find((r) => String(r['ID']) === String(req.query.id || '')) || list[0] || null;
  const q = (o) => { const u = new URLSearchParams(Object.assign({ team }, scope.event ? { event: scope.event } : { date }, from ? { from } : {}, o)); return `/conti/listen?${u.toString()}`; };
  const back = from ? contiUrl(team, /^ev-/.test(from) ? { event: from.slice(3) } : { date: week.normalizeDate(from) }) : contiUrl(team, scope);
  const all = [].concat(w.conti, w.final, w.closing);
  const songs = all.map((x) => ({ id: String(x['ID'] || ''), k: String(x['제목'] || '제목 없음'), key: String(x['Key'] || '').replace(/\s*-+>\s*/g, ' → '), bpm: String(x['BPM'] || '') }));
  const dd = new Date(date + 'T12:00:00');
  const head = scope.event ? `${eventRow['이름']} · ${Number(date.slice(5, 7))}.${date.slice(8, 10)}` : `주일콘티 · ${date.slice(5, 7)}.${date.slice(8, 10)}`;
  // 참고 음원 — 곡마다 자기 것 (MP3 · 유튜브). 예배 녹음처럼 한 파일 안의 위치가 아니라, 누른 곡이 그 자리에서 나옴 (public/js/ytprac.js)
  const refs = w.recs.filter((r) => r['구분'] === '참고' && recSrc(r)), used = new Set();
  const refRow = (x, o) => { refsOfSong(refs, x['제목']).forEach((r) => used.add(r)); return songCard(x, Object.assign({ mini: true, sheets: w.sheets, refs, pastRefs: w.pastRefs }, o)); };
  const refSongs = [].concat(w.conti.map((x, i) => refRow(x, { index: i + 1, kind: '콘티' })), w.final.map((x) => refRow(x, { kind: '결단' })), w.closing.map((x) => refRow(x, { kind: '폐회송' })));
  const canPlay = (h) => /data-cn-playat=|data-yp-audio/.test(h), loose = refs.filter((r) => !used.has(r));      // loose — 콘티의 어느 곡과도 제목이 안 맞는 음원
  const looseRows = loose.map((r, i) => songCard({ ID: 'ref' + i, 팀ID: team, 제목: r['제목'] || '참고 음원' }, { mini: true, index: '♪', kind: '콘티', sheets: [], refs: [r], pastRefs: [] }));
  const refN = refSongs.filter(canPlay).length + loose.length;
  const tabs = KINDS.map(([k, f]) => { const n = k === '참고' ? refN : w.recs.filter(f).length; return `<a class="${k === kind ? 'on' : ''}" href="${q({ kind: k })}" aria-current="${k === kind ? 'page' : 'false'}">${k === '참고' ? '참고 음원' : k}${n ? ` · ${n}` : ''}</a>`; }).join('');
  // 이 예배의 레코딩이 하나도 없으면 — 지난 것을 대신 보여 주지 않고 「레코딩 추가하기」 만
  if (!w.recs.some((r) => recSrc(r)) && !(kind === '참고' && refN)) {
    const none = `
  ${pageShell.hero({ barOnly: true })}
  <section class="ls13-top"><a class="ls13-back" href="${back}">‹ ${esc(head)}</a><h1 class="ls14-none">아직 레코딩이 없어요</h1></section>
  <section class="ph-card ls13-sec ls14-add">${recUploadHtml(team, scope, { label: '레코딩 추가하기', back: q({}) })}</section>`;
    return spa.send(req, res, none, { title: `${team} 레코딩` });
  }
  if (kind === '참고') {
    const html = `
  ${pageShell.hero({ barOnly: true })}
  <section class="ls13-top"><a class="ls13-back" href="${back}">‹ ${esc(head)}</a><nav class="ls13-tabs" aria-label="녹음 종류">${tabs}</nav></section>
  <section class="ph-card ls13-sec ls14-ref"><div class="v13-sechead"><h2 class="ph-h2">곡별로 듣기</h2></div>
    <div class="h14-songs">${refSongs.join('') || '<p class="ph-sub">아직 콘티에 곡이 없어요.</p>'}</div>
    ${refSongs.some((h) => !canPlay(h)) ? '<p class="ls13-hint">재생 단추가 없는 곡은 MP3도 유튜브도 아직 없어요. 콘티의 「콘티 고치기」에서 그 곡에 올려 주세요.</p>' : ''}
    ${looseRows.length ? `<div class="v13-sechead"><h2 class="ph-h2">그 밖의 음원</h2></div><div class="h14-songs">${looseRows.join('')}</div>` : ''}</section>
  <section class="ph-card ls13-sec ls14-add">${recUploadHtml(team, scope, { label: '레코딩 추가하기', back: q({ kind }) })}</section>`;
    return spa.send(req, res, html, { title: `${team} 참고 음원` });
  }
  let body;
  if (!cur) {
    body = `<p class="ls13-empty">아직 ${kind === '참고' ? '참고 음원이' : kind + ' 녹음이'} 없어요.</p>`;
  } else {
    const src = recSrc(cur), marks = cleanMarks(cur['구간']);
    const rDate = String(cur['날짜'] || date), rd = new Date(rDate + 'T12:00:00');
    const data = { src, id: String(cur['ID'] || ''), team, marks, songs, edit: true, title: String(cur['제목'] || '녹음') };
    const fname = String(cur['제목'] || '녹음');
    body = `<div class="ls13" data-ls13="${esc(JSON.stringify(data))}">
      <p class="ls13-when">${rd.getMonth() + 1}월 ${rd.getDate()}일 ${rd.getDay() === 0 ? '주일' : '일월화수목금토'[rd.getDay()] + '요일'} ${kind === '참고' ? '참고 음원' : kind}</p>
      <h1 class="ls13-title" data-ls-now>${esc(marks.length && songs.length ? (songs.find((s) => s.id === marks[0].id) || {}).k || fname : fname)}</h1>
      <p class="ls13-meta"><span data-ls-pos>${marks.length ? `1 / ${marks.length}곡 · ` : ''}</span>올린 이 ${esc(honorific.forTeam(team, cur['올린사람'] || ''))} · ${esc(fname)}</p>
      <video preload="metadata" playsinline webkit-playsinline src="${esc(src)}" data-ls-audio class="ls13-video" hidden onloadedmetadata="if(this.videoWidth>0){this.hidden=false;this.closest('.ls13').classList.add('has-video')}"></video>
      <div class="ls13-wave" data-ls-wave role="slider" tabindex="0" aria-label="재생 위치" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"></div>
      <div class="ls13-times"><span data-ls-t>0:00</span><span data-ls-ab class="ab"></span><span data-ls-d>0:00</span></div>
      <div class="ls13-ctl">
        <button type="button" class="sq" data-ls="rate" aria-label="재생 속도">1.0<i>×</i></button>
        <button type="button" class="sk" data-ls="back" aria-label="15초 뒤로">${ui.icon('undo')}<small>15</small></button>
        <button type="button" class="pp" data-ls="play" aria-label="재생"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg></button>
        <button type="button" class="sk" data-ls="fwd" aria-label="15초 앞으로">${ui.icon('redo')}<small>15</small></button>
        <button type="button" class="sq" data-ls="rep" aria-label="반복" aria-expanded="false">${ui.icon('repeat')}</button>
      </div>
      <div class="ls13-rep" data-ls-reppanel hidden>
        <button type="button" data-ls="song">지금 곡 반복</button><button type="button" data-ls="a">A 시작</button><button type="button" data-ls="b">B 끝</button><button type="button" data-ls="clear">반복 해제</button>
        <p data-ls-msg></p>
      </div>
    </div>`;
  }
  const others = list.map((r) => `<a class="ls13-rec${cur && r === cur ? ' on' : ''}" href="${q({ kind, id: r['ID'] })}"><span class="pl" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg></span><span class="m"><b>${esc(r['제목'] || '녹음')}</b><small>${esc(honorific.forTeam(team, r['올린사람'] || ''))} · ${esc(String(r['날짜'] || '').slice(5).replace('-', '/'))} ${kind === '참고' ? '' : kind}</small></span>${cur && r === cur ? '<span class="now">재생 중</span>' : ''}</a>`).join('');
  const content = `
  ${pageShell.hero({ barOnly: true })}
  <section class="ls13-top">
    <a class="ls13-back" href="${back}">‹ ${esc(head)}</a>
    <nav class="ls13-tabs" aria-label="녹음 종류">${tabs}</nav>
    ${body}
  </section>
  ${cur ? `<section class="ph-card ls13-sec"><div class="v13-sechead"><h2 class="ph-h2">곡별로 듣기</h2></div><div class="ls13-songs" data-ls-songs></div>
    <p class="ls13-hint">곡을 누르면 그 곡 시작 위치로 바로 가요 · 위치가 없는 곡은 "여기서 시작"을 눌러 표시해요</p></section>
  <div class="ph-songsheets ls13-sheetwrap"><div class="ls13-acts"><button type="button" data-cn-svopen aria-expanded="false">${ui.icon('page')}<span>악보 같이 보기</span></button><a href="${esc(recSrc(cur) + (recSrc(cur).includes('?') ? '&' : '?') + 'dl=1')}" download>${ui.icon('download')}<span>내려받기</span></a><button type="button" data-ls="share">${ui.icon('send')}<span>공유</span></button></div>
    <div class="cn-svpanel ls13-sheets" data-cn-svpanel hidden>${(() => {
      const blocks = all.map((x, n) => w.sheets.filter((f) => f['곡ID'] === x['ID'] && f['파일링크']).map((f) => `<div class="cn-sv" data-cn-sv data-src="${esc(sheetViewSrc(f))}" data-name="${esc(f['제목'] || '악보')}"><div class="cn-svh"><span class="cn-svt"><b>${n + 1}. ${esc(x['제목'] || '')}</b>${x['Key'] ? `<small>${esc(String(x['Key']).replace(/\s*-+>\s*/g, '→'))}</small>` : ''}</span></div><div class="cn-svpages" data-cn-svpages><p class="cn-svwait">악보 불러오는 중…</p></div></div>`).join('')).join('');
      return blocks || '<p class="ls13-hint">이 주 콘티에 올린 악보가 없어요.</p>';
    })()}</div></div>` : ''}
  ${list.length ? `<section class="ph-card ls13-sec"><div class="v13-sechead"><h2 class="ph-h2">이 주의 ${kind === '참고' ? '참고 음원' : kind + ' 녹음'}</h2></div><div class="ls13-recs">${others}</div></section>` : ''}
  <section class="ph-card ls13-sec ls14-add">${recUploadHtml(team, scope, { label: '레코딩 추가하기', back: q({ kind }) })}</section>`;
  spa.send(req, res, content, { title: `${team} 녹음` });
});

router.post('/conti/recordings/marks', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const b = req.body || {};
    const team = String(b.team || '').trim(), id = String(b.id || '').trim();
    if (!team || !req.ctx.teams.includes(team) || !id) return res.status(400).json({ ok: false, error: '녹음을 찾지 못했어요.' });
    const rows = await sheetsDb.readAll('녹음', { fresh: true });
    const row = rows.find((r) => r['팀ID'] === team && String(r['ID']) === id);
    if (!row) return res.status(404).json({ ok: false, error: '녹음을 찾지 못했어요. 새로고침해 주세요.' });
    const marks = cleanMarks(b.marks);
    const next = Object.assign({}, row); delete next.__row;
    next['구간'] = marks.length ? JSON.stringify(marks) : '';
    await sheetsDb.updateRow('녹음', row.__row, next);
    res.json({ ok: true, marks });
  } catch (e) {
    console.error('[녹음 구간 저장 실패]', e && e.message);
    res.status(500).json({ ok: false, error: '저장하지 못했어요. 잠시 뒤에 다시 시도해주세요.' });
  }
});

router.post('/conti/recordings/delete', requireTeam, async (req, res) => {
  const b = req.body || {};
  const row = Number(b.__row);
  if (row) {
    try {
      const team0 = String(b.team || '').trim();
      const gone = (await sheetsDb.readAll('녹음', { fresh: true })).find((r) => r.__row === row && r['팀ID'] === team0);
      if (gone) {
        await sheetsDb.deleteRow('녹음', row);                                    // 파일(R2)은 그대로 — 변경기록에서 되돌릴 수 있게
        const sc = { event: String(gone['행사ID'] || ''), date: String(gone['날짜'] || '') };
        await contiLog.log({ team: team0, by: whoName(req), scope: sc, kind: '녹음삭제', song: String(gone['구분'] || '녹음'), field: '녹음', before: String(gone['제목'] || '녹음'), after: '', data: { row: contiLog.strip(gone) } });
      }
    } catch (e) { console.error('[녹음 삭제 실패]', e.message); }
  }
  backTo(req, res, b.team, scopeFrom(b));
});

router.post('/conti/comments', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  const content = String(b['내용'] || '').trim();
  if (content) {
    await sheetsDb.appendRow('콘티댓글', {
      'ID': 'M' + Date.now().toString(36), '팀ID': team, ...scopeFields(scope),
      '이름': req.ctx.member['이름'], '내용': content, '작성시각': new Date().toISOString(),
    });
  }
  backTo(req, res, team, scope);
});

/* 로그인 없이 보는 화면은 "방송팀 보기 전용 링크"(routes/guest.js · /b/<열쇠>)로 옮겼습니다 — 예전 /public/conti 는 없앴습니다. */

/** 객원 공유 링크 새로 바꾸기 (관리자) — 예전 주소는 바로 닫힘 */
router.post('/conti/guest-day-link', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  if (req.ctx.isAdmin && req.ctx.teams.includes(team)) {
    try { await guestDayLink.regenerate(team, liveStore.roomOf(scopeFrom(b))); } catch (e) { console.error('[객원 링크 저장 실패]', e.message); }
  }
  spa.redirect(req, res, contiUrl(team, scopeFrom(b)));
});

/** 방송팀 보기 링크 만들기 / 새로 바꾸기 (관리자) */
router.post('/conti/guest-link', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  if (req.ctx.isAdmin && req.ctx.teams.includes(team)) {
    try { await guestLink.regenerate(team); } catch (e) { console.error('[방송팀 링크 저장 실패]', e.message); }
  }
  spa.redirect(req, res, contiUrl(team, scopeFrom(b)) + '&gl=1');            // 만든 직후에는 링크 칸을 펼쳐서 보여 줌
});

/* ================================================================ 콘티 변경기록 (콘티별) · 되돌리기
 * 누가 · 언제 · 어느 곡의 무엇을 · 어떻게(이전 → 이후) 바꿨는지 '콘티변경기록' 탭 전체를 콘티(예배)마다 보여 줍니다.
 * 되돌리기 — 수정(이전 값으로) · 추가(그 곡 지움) · 삭제(곡 다시 넣음) · 악보추가(그 악보 지움) · 악보삭제(악보 다시 넣음) · 순서(예전 순서로).
 * 되돌린 것도 새 기록으로 남고(데이터.undo = 원래 기록 ID), 관리자에게 알림이 갑니다. */
const HIST_TZ = 'America/Toronto';
const histDay = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : new Intl.DateTimeFormat('ko-KR', { timeZone: HIST_TZ, year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(d).replace('일요일', '주일').replace('(일)', '(주일)'); };
const histTime = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : new Intl.DateTimeFormat('ko-KR', { timeZone: HIST_TZ, hour: 'numeric', minute: '2-digit' }).format(d); };
const histUrl = (team, scope, extra) => { const qs = new URLSearchParams({ team }); if (scope.event) qs.set('event', scope.event); else qs.set('date', scope.date); Object.entries(extra || {}).forEach(([k, v]) => qs.set(k, v)); return '/conti/history?' + qs.toString(); };
/** 연습 콘티에서 왔으면 그곳으로 돌아가게 — /practice-conti?… 만 받음 */
const histBack = (v) => { const t = String(v || ''); return /^\/practice-conti\?[^\s<>"]*$/.test(t) ? t : ''; };
const FIELD_COL = Object.fromEntries(contiLog.FIELDS.map(([col, label]) => [label, col]));
const showForm = (v) => String(v || '').split(/\s*-\s*/).filter(Boolean).join(' › ');
function histVal(field, v) {
  if (!v) return '<i class="cn-h-empty">비어 있음</i>';
  if (field === '송폼') return esc(showForm(v));
  if (field === '유튜브') { const t = String(v); return `<a href="${esc(ytLinkOf(t) || t)}" target="_blank" rel="noopener">${esc(t.length > 48 ? t.slice(0, 47) + '…' : t)}</a>`; }
  return esc(String(v).length > 300 ? String(v).slice(0, 299) + '…' : v);
}
function histWhat(i) {
  const song = `<b>${esc(i.song || '콘티')}</b>`;
  const via = i.data && i.data.via ? ` <span class="cn-h-via">${esc(i.data.via)}에서</span>` : '';
  const undo = i.data && i.data.undo ? ' <span class="cn-h-via">되돌리기</span>' : '';
  if (i.kind === '수정') return `${song} · <span class="cn-chgk">${esc(i.field)}</span>${via}${undo}<div class="cn-h-diff"><span class="cn-h-b"><s>${histVal(i.field, i.before)}</s></span><span class="cn-h-arrow">→</span><span class="cn-h-a">${histVal(i.field, i.after)}</span></div>`;
  if (i.kind === '추가') return `${song} 곡 <b class="cn-in">추가</b>${i.field && i.field !== '콘티' ? ` <span class="cn-chgk">${esc(i.field)}</span>` : ''}${undo}`;
  if (i.kind === '삭제') return `<s>${esc(i.song)}</s> 곡 <b class="cn-out">삭제</b>${undo}`;
  if (i.kind === '순서') return `곡 <b>순서</b> 변경${undo}<div class="cn-h-diff"><span class="cn-h-b"><s>${esc(i.before)}</s></span><span class="cn-h-arrow">→</span><span class="cn-h-a">${esc(i.after)}</span></div>`;
  if (i.kind === '악보추가') return `${song} · <span class="cn-chgk">악보</span> <b class="cn-in">${esc(i.after || '악보')}</b> 올림${undo}`;
  if (i.kind === '악보삭제') return `${song} · <span class="cn-chgk">악보</span> <s>${esc(i.before || '악보')}</s> 지움${undo}`;
  if (i.kind === '악보순서') return `${song} · <span class="cn-chgk">악보 순서</span> ${esc(i.before)} ${esc(i.after)}`;
  if (i.kind === '녹음삭제') return `<span class="cn-chgk">${esc(i.song || '녹음')}</span> <s>${esc(i.before || '녹음')}</s> 지움${undo}`;
  if (i.kind === '녹음추가') return `<span class="cn-chgk">${esc(i.song || '녹음')}</span> <b class="cn-in">${esc(i.after || '녹음')}</b> 다시 넣음${undo}`;
  return `${song} ${esc(i.kind)}`;
}
/** 되돌릴 수 있는 기록인지 — 예전(이 기능 전) 기록은 값이 잘려 있거나 데이터가 없어 일부만 */
function canUndo(i) {
  const d = i.data || {};
  if (i.kind === '수정') return !!FIELD_COL[i.field] && !!i.songId && !(i.before.length >= 140 && i.before.endsWith('…'));
  if (i.kind === '추가') return !!i.songId;
  if (i.kind === '삭제') return !!(d.row && d.row['ID']);
  if (i.kind === '악보추가') return Array.isArray(d.ids) && d.ids.length > 0;
  if (i.kind === '악보삭제') return !!(d.row || (Array.isArray(d.rows) && d.rows.length));
  if (i.kind === '순서') return Array.isArray(d.before) && d.before.length > 0;
  if (i.kind === '녹음삭제') return !!(d.row && d.row['ID']);
  return false;
}

router.get('/conti/history', requireTeam, async (req, res) => {
  const ctx = req.ctx, team = ctx.current;
  const eventRow = await specialServiceById(team, String(req.query.event || '').trim());
  const date = eventRow ? eventRow['날짜'] : week.normalizeDate(req.query.date);
  const scope = { event: eventRow ? eventRow['ID'] : '', date };
  const items = await contiLog.list(team, contiLog.keyOf(scope)).catch(() => []);
  // 내가 마지막으로 본 뒤 새로 생긴 기록 — 형광펜으로 (public/js/motion.js) · 여기서 봤으면 확인 처리
  const fresh = new Set(((await contiLog.changesSince(team, String(ctx.member['이름'] || '').trim(), contiLog.keyOf(scope)).catch(() => null)) || { items: [] }).items.map((x) => x.id));
  const undone = new Set(items.map((i) => i.data && i.data.undo).filter(Boolean));
  const mayUndo = !guestAccess.isGuest(ctx.member);
  const who = String(req.query.who || ''), what = String(req.query.what || '');
  const shown = items.filter((i) => (!who || i.by === who) && (!what || (what === '송폼' ? i.field === '송폼' : what === '악보' ? /^악보/.test(i.kind) : what === '곡' ? (i.kind === '추가' || i.kind === '삭제' || i.kind === '순서') : i.field === what)));
  const people = Array.from(new Set(items.map((i) => i.by).filter(Boolean)));
  const fromPrac = histBack(req.query.back);
  const chip = (k, v, label) => { const on = (k === 'who' ? who : what) === v; const extra = { who, what, back: fromPrac }; extra[k] = on ? '' : v; Object.keys(extra).forEach((x) => { if (!extra[x]) delete extra[x]; }); return `<a class="cn-h-chip${on ? ' on' : ''}" href="${esc(histUrl(team, scope, extra))}">${esc(label)}</a>`; };
  let lastDay = '';
  const rows = shown.map((i) => {
    const day = histDay(i.at);
    const head = day !== lastDay ? `<li class="cn-h-day">${esc(day)}</li>` : ''; lastDay = day;
    const btn = !mayUndo ? '' : undone.has(i.id) ? '<span class="cn-h-done">되돌림</span>'
      : (i.kind === '악보삭제' && !canUndo(i) && ctx.isAdmin) ? `<a class="cn-mini" href="${esc(histUrl(team, scope, Object.assign({ id: i.id }, fromPrac ? { back: fromPrac } : {})).replace('/conti/history?', '/conti/history/find?'))}">${ui.icon('search')} 지운 악보 찾기</a>`
      : canUndo(i) ? `<form method="post" action="/conti/history/undo" class="cn-h-undo" onsubmit="return confirm('이 변경을 되돌릴까요?')"><input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<input type="hidden" name="id" value="${esc(i.id)}">${fromPrac ? `<input type="hidden" name="back" value="${esc(fromPrac)}">` : ''}<button type="submit" class="cn-mini">${ui.icon('prev')} 되돌리기</button></form>` : '';
    return `${head}<li class="cn-h-item${fresh.has(i.id) ? ' is-new' : ''}" data-hid="${esc(i.id)}"><div class="cn-h-meta"><span class="cn-h-t">${esc(histTime(i.at))}</span><span class="cn-h-by">${esc(honorific.forTeam(team, i.by))}</span></div><div class="cn-h-w">${histWhat(i)}</div>${btn}</li>`;
  }).join('');
  const msg = String(req.query.msg || '');
  const back = fromPrac || contiUrl(team, scope);
  const content = `${pageShell.hubNav('conti', team)}
  ${pageShell.hero({ eyebrow: `${team} · ${eventRow ? esc(eventRow['이름']) : '예배콘티'}`, title: '변경기록', sub: week.labelKo(date) })}
  <div class="ph-card cn-hist">
    <p class="ph-sub"><a href="${esc(back)}">← ${fromPrac ? '연습 콘티로' : '이 콘티로'} 돌아가기</a></p>
    ${msg ? `<p class="ph-msg" role="status">${esc(msg)}</p>` : ''}
    <p class="ph-sub">이 콘티에서 누가 · 언제 · 무엇을 바꿨는지 모두 남아 있어요. <b>되돌리기</b>를 누르면 그 변경 전으로 돌아가고, 되돌린 것도 기록에 남아요.</p>
    ${items.length ? `<div class="cn-h-filters"><span>항목</span>${chip('what', '송폼', '송폼')}${chip('what', '악보', '악보')}${chip('what', '곡', '곡 추가·삭제·순서')}${chip('what', 'Key', 'Key')}${chip('what', 'BPM', 'BPM')}${chip('what', '유튜브', '유튜브')}${chip('what', '설명', '설명')}</div>
    ${people.length > 1 ? `<div class="cn-h-filters"><span>사람</span>${people.map((p) => chip('who', p, p)).join('')}</div>` : ''}` : ''}
    ${shown.length ? `<ul class="cn-h-list">${rows}</ul>` : `<p class="ph-sub">${items.length ? '고른 조건에 맞는 기록이 없어요.' : '아직 이 콘티에 남은 변경기록이 없어요.'}</p>`}
  </div>
  <style>
    .cn-hist .cn-h-filters{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0}
    .cn-hist .cn-h-filters>span{font-size:12px;color:var(--ph-muted,#6b6b6b);margin-right:2px}
    .cn-h-chip{font-size:13px;padding:4px 10px;border:1px solid rgba(0,0,0,.14);text-decoration:none;color:inherit;background:#fff}
    .cn-h-chip.on{background:rgba(27,67,50,.10);border-color:rgba(27,67,50,.45);font-weight:700}
    .cn-h-list{list-style:none;margin:10px 0 0;padding:0}
    .cn-h-day{font-weight:700;font-size:13px;padding:14px 0 6px;color:var(--ph-muted,#6b6b6b);border-bottom:1px solid rgba(0,0,0,.08)}
    .cn-h-item{display:grid;grid-template-columns:88px 1fr auto;gap:10px;align-items:start;padding:10px 0;border-bottom:1px solid rgba(0,0,0,.06)}
    .cn-h-meta{display:flex;flex-direction:column;font-size:12px;line-height:1.4;color:var(--ph-muted,#6b6b6b)}
    .cn-h-by{color:inherit;font-weight:600;color:#1b1b1b}
    .cn-h-w{font-size:14px;line-height:1.5;min-width:0;overflow-wrap:anywhere}
    .cn-h-diff{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;margin-top:4px;font-size:13px}
    .cn-h-b{color:#8a8a8a}.cn-h-a{font-weight:600}.cn-h-arrow{color:#8a8a8a}
    .cn-h-empty{color:#9a9a9a}
    .cn-h-via{font-size:11px;padding:1px 6px;background:rgba(0,0,0,.05);color:#5a5a5a;margin-left:4px}
    .cn-h-done{font-size:12px;color:#9a9a9a}
    .cn-h-undo{margin:0}
    @media (max-width:520px){.cn-h-item{grid-template-columns:1fr}.cn-h-meta{flex-direction:row;gap:8px}}
  </style>`;
  spa.send(req, res, content, { title: '변경기록' });
});

router.post('/conti/history/undo', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  let done = (msg) => spa.redirect(req, res, histUrl(team, scope, Object.assign({ msg }, histBack(b.back) ? { back: histBack(b.back) } : {})));
  if (!req.ctx.teams.includes(team) || guestAccess.isGuest(req.ctx.member)) return done('되돌릴 권한이 없어요.');
  const i = await contiLog.byId(team, b.id);
  if (!i || i.key !== contiLog.keyOf(scope)) return done('기록을 찾지 못했어요.');
  if (!canUndo(i)) return done('이 기록은 되돌릴 수 없어요 (예전 기록이라 값이 다 남아 있지 않아요).');
  const by = whoName(req), d = i.data || {}, tag = { undo: i.id };
  done = (msg) => spa.redirect(req, res, histUrl(team, scope, Object.assign({ msg, undid: i.id }, histBack(b.back) ? { back: histBack(b.back) } : {})));   // 되돌린 줄에 도장 움직임
  const withUndo = (e) => (e ? Object.assign(e, { data: Object.assign({}, e.data || {}, tag) }) : e);
  try {
    if (i.kind === '수정') {
      const song = (await sheetsDb.readAll('찬양콘티', { fresh: true })).find((r) => r['팀ID'] === team && r['ID'] === i.songId);
      if (!song) return done('그 곡이 지금 콘티에 없어요 (지워진 곡은 먼저 "삭제"를 되돌려 주세요).');
      const col = FIELD_COL[i.field], next = contiLog.strip(song);
      next[col] = i.before;
      await sheetsDb.updateRow('찬양콘티', song.__row, next);
      await contiLog.log(contiLog.editEntries(team, by, scope, song, next, { data: tag }));
      liveNotify(team, scope, 'saveWorshipSong');
      sheetHeaders.queue(team, scope, liveNotify);
      return done(`${i.song} · ${i.field}을(를) 예전 값으로 되돌렸어요.`);
    }
    if (i.kind === '추가') {
      const song = (await sheetsDb.readAll('찬양콘티', { fresh: true })).find((r) => r['팀ID'] === team && r['ID'] === i.songId);
      if (!song) return done('그 곡은 이미 콘티에 없어요.');
      await sheetsDb.deleteRow('찬양콘티', song.__row);
      await contiLog.log(withUndo(contiLog.removeEntry(team, by, scope, song)));
      liveNotify(team, scope, 'removeWorshipSong'); sheetHeaders.queue(team, scope, liveNotify);
      return done(`${i.song} 곡을 다시 뺐어요.`);
    }
    if (i.kind === '삭제') {
      const all = await sheetsDb.readAll('찬양콘티', { fresh: true });
      if (all.some((r) => r['팀ID'] === team && r['ID'] === d.row['ID'])) return done('그 곡은 이미 콘티에 있어요.');
      await sheetsDb.appendRow('찬양콘티', d.row);                                     // 같은 ID 로 — 곡에 묶인 악보도 다시 붙음
      await contiLog.log(withUndo(contiLog.addEntry(team, by, scope, d.row)));
      liveNotify(team, scope, 'saveWorshipSongs'); sheetHeaders.queue(team, scope, liveNotify);
      return done(`${i.song} 곡을 다시 넣었어요.`);
    }
    if (i.kind === '악보추가') {
      const rows = (await sheetsDb.readAll('악보저장소', { fresh: true })).filter((r) => r['팀ID'] === team && d.ids.includes(String(r['ID'])));
      if (!rows.length) return done('그 악보는 이미 지워졌어요.');
      await sheetsDb.deleteRows('악보저장소', rows.map((r) => r.__row));
      await contiLog.log({ team, by, scope, kind: '악보삭제', songId: i.songId, song: i.song, field: '악보', before: i.after, after: '', data: Object.assign({ rows: rows.map(contiLog.strip) }, tag) });
      liveNotify(team, scope, 'removeSheet'); sheetHeaders.queue(team, scope, liveNotify);
      return done(`올렸던 악보 ${rows.length}개를 지웠어요.`);
    }
    if (i.kind === '악보삭제') {
      const back = d.rows || [d.row];
      const have = new Set((await sheetsDb.readAll('악보저장소', { fresh: true })).filter((r) => r['팀ID'] === team).map((r) => String(r['ID'])));
      const put = back.filter((r) => r && !have.has(String(r['ID'])));
      if (!put.length) return done('그 악보는 이미 있어요.');
      await sheetsDb.appendRows('악보저장소', put);
      await contiLog.log({ team, by, scope, kind: '악보추가', songId: i.songId, song: i.song, field: '악보', before: '', after: i.before, data: Object.assign({ ids: put.map((r) => String(r['ID'])) }, tag) });
      liveNotify(team, scope, 'saveSheets'); sheetHeaders.queue(team, scope, liveNotify);
      return done(`지웠던 악보 ${put.length}개를 다시 넣었어요.`);
    }
    if (i.kind === '녹음삭제') {
      const have = (await sheetsDb.readAll('녹음', { fresh: true })).some((r) => r['팀ID'] === team && r['ID'] === d.row['ID']);
      if (have) return done('그 녹음은 이미 있어요.');
      await sheetsDb.appendRow('녹음', d.row);
      await contiLog.log({ team, by, scope, kind: '녹음추가', song: i.song, field: '녹음', before: '', after: i.before, data: tag });
      return done(`「${i.before || '녹음'}」 녹음을 다시 넣었어요.`);
    }
    if (i.kind === '순서') {
      const rows = (await sheetsDb.readAll('찬양콘티', { fresh: true })).filter((r) => r['팀ID'] === team && inScope(r, scope) && r['구분'] !== '결단' && r['구분'] !== '폐회송')
        .sort((a, c) => Number(a['순서'] || 0) - Number(c['순서'] || 0));
      const want = d.before.map(String), ordered = [];
      want.forEach((id) => { const r = rows.find((x) => String(x['ID']) === id); if (r) ordered.push(r); });
      rows.forEach((r) => { if (!ordered.includes(r)) ordered.push(r); });
      const cells = []; ordered.forEach((r, k) => { if (Number(r['순서']) !== k + 1) cells.push({ row: r.__row, header: '순서', value: k + 1 }); });
      if (!cells.length) return done('이미 그 순서예요.');
      await sheetsDb.updateCells('찬양콘티', cells);
      await contiLog.log(withUndo(contiLog.orderEntry(team, by, scope, rows.map((r) => r['제목']), ordered.map((r) => r['제목']), rows.map((r) => r['ID']), ordered.map((r) => r['ID']))));
      liveNotify(team, scope, 'saveWorshipSongs'); sheetHeaders.queue(team, scope, liveNotify);
      return done('곡 순서를 예전대로 되돌렸어요.');
    }
  } catch (e) { console.error('[변경 되돌리기 실패]', e && e.message); return done('되돌리지 못했어요. 잠시 뒤 다시 해 주세요.'); }
  return done('이 기록은 되돌릴 수 없어요.');
});

/* ================================================================ 지난 콘티에서 송폼 · 유튜브 · 악보만 따로 가져오기
 * 곡 "수정" 창 안 「지난 콘티에서 가져오기」 — 같은(비슷한) 제목의 지난 곡들을 보여 주고, 항목마다 따로 이 곡에 넣음 (public/js/conti-tools.js) */
router.get('/conti/songs/past.json', requireTeam, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const team = req.ctx.current;
  const q = songNorm(req.query.q), self = String(req.query.exclude || '');
  if (!q) return res.json({ ok: true, items: [] });
  try {
    const [all, sheets] = await Promise.all([sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('악보저장소')]);
    const evs = new Map((await specialServices(team)).map((e) => [String(e['ID']), String(e['이름'] || '')]));
    const items = all.filter((r) => r['팀ID'] === team && r['ID'] !== self && r['구분'] !== '폐회송' && (() => { const n = songNorm(r['제목']); return n && (n === q || n.includes(q) || (n.length >= 2 && q.includes(n))); })())
      .map((r) => {
        const mine = sheets.filter((f) => f['팀ID'] === team && f['곡ID'] === r['ID'] && f['파일링크']).sort(sheetOrder);
        return { id: r['ID'], date: String(r['날짜'] || ''), ev: evs.get(String(r['행사ID'] || '')) || '', title: String(r['제목'] || ''), key: String(r['Key'] || ''), bpm: String(r['BPM'] || ''),
          form: String(r['송폼'] || ''), yt: String(r['유튜브'] || ''), sheets: mine.map((f) => String(f['제목'] || '악보')) };
      })
      .filter((x) => x.form || x.yt || x.sheets.length)
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15);
    res.json({ ok: true, items });
  } catch (e) { console.error('[지난 곡 찾기]', e && e.message); res.json({ ok: false, items: [] }); }
});

router.post('/conti/songs/pull', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  const what = String(b.what || '');
  if (!req.ctx.teams.includes(team) || !['form', 'yt', 'sheets'].includes(what)) return backTo(req, res, team, scope);
  try {
    const all = await sheetsDb.readAll('찬양콘티', { fresh: true });
    const dst = all.find((r) => r['팀ID'] === team && r['ID'] === String(b.target || '') && inScope(r, scope));
    const src = all.find((r) => r['팀ID'] === team && r['ID'] === String(b.source || ''));
    if (dst && src) {
      const by = whoName(req);
      if (what === 'form' || what === 'yt') {
        const col = what === 'form' ? '송폼' : '유튜브';
        if (String(src[col] || '').trim() && String(src[col]) !== String(dst[col] || '')) {
          const next = contiLog.strip(dst); next[col] = src[col];
          await sheetsDb.updateRow('찬양콘티', dst.__row, next);
          setImmediate(() => {
            contiLog.log(contiLog.editEntries(team, by, scope, dst, next, { data: { via: '지난 콘티(' + (src['날짜'] || '') + ')' } })).catch(() => {});
            liveNotify(team, scope, 'saveWorshipSong');
            if (what === 'form') sheetHeaders.queue(team, scope, liveNotify);
          });
        }
      } else {
        const mine = (await sheetsDb.readAll('악보저장소', { fresh: true })).filter((f) => f['곡ID'] === src['ID'] && f['팀ID'] === team && f['파일링크']).sort(sheetOrder);
        const rows = mine.map((f, k) => {
          const o = contiLog.strip(f);
          return Object.assign(o, { 'ID': 'F' + Date.now().toString(36) + k + Math.random().toString(36).slice(2, 4), ...scopeFields(scope), '곡ID': dst['ID'], '올린사람': req.ctx.member['이름'], '올린시각': new Date().toISOString() });
        });
        if (rows.length) {
          await sheetsDb.appendRows('악보저장소', rows);
          setImmediate(() => {
            contiLog.log(contiLog.sheetEntry(team, by, scope, true, dst, `지난 콘티(${src['날짜'] || ''})의 악보 ${rows.length}개`, { ids: rows.map((r) => r['ID']) })).catch(() => {});
            liveNotify(team, scope, 'saveSheets');
            sheetHeaders.queue(team, scope, liveNotify);
          });
        }
      }
    }
  } catch (e) { console.error('[지난 콘티에서 항목 가져오기 실패]', e && e.message); }
  backTo(req, res, team, scope);
});

/* ================================================================ 예전에 지운 악보 되살리기 (관리자)
 * 악보를 지우면 '악보저장소' 줄만 빠지고 파일은 R2 에 남아 있습니다. 이 기능 전의 「악보삭제」 기록엔 파일 주소가 없어서,
 * 어떤 줄에서도 쓰지 않는 R2 악보 파일(= 지워진 악보 후보)을 지운 시각 이전에 올린 것부터 보여 주고, 골라서 그 곡에 다시 붙입니다. */
const SHEET_ID_RE = /\/sheet\/([A-Za-z0-9_-]{10,})/g;
async function usedSheetIds() {
  const { SHEETS } = require('../lib/schema');
  const used = new Set();
  for (const tab of Object.keys(SHEETS)) {
    let rows = [];
    try { rows = await sheetsDb.readAll(tab); } catch (e) { continue; }
    rows.forEach((r) => Object.values(r).forEach((v) => { if (typeof v === 'string' && v.indexOf('/sheet/') >= 0) { let m; SHEET_ID_RE.lastIndex = 0; while ((m = SHEET_ID_RE.exec(v))) used.add(m[1]); } }));
  }
  return used;
}
const orphanOk = (req) => !!(req.ctx && req.ctx.isAdmin);

router.get('/conti/history/find', requireTeam, async (req, res) => {
  const team = req.ctx.current;
  const eventRow = await specialServiceById(team, String(req.query.event || '').trim());
  const date = eventRow ? eventRow['날짜'] : week.normalizeDate(req.query.date);
  const scope = { event: eventRow ? eventRow['ID'] : '', date };
  if (!orphanOk(req)) return spa.redirect(req, res, histUrl(team, scope, { msg: '지운 악보 찾기는 관리자만 할 수 있어요.' }));
  const i = await contiLog.byId(team, req.query.id);
  if (!i || i.kind !== '악보삭제') return spa.redirect(req, res, histUrl(team, scope, { msg: '기록을 찾지 못했어요.' }));
  let cands = [], err = '';
  try {
    const r2 = require('../lib/r2');
    if (!r2.enabled()) err = '악보 저장소(R2)가 설정되어 있지 않아요.';
    else {
      const [files, used] = await Promise.all([r2.listSheets(), usedSheetIds()]);
      const limit = new Date(new Date(i.at).getTime() + 60000).toISOString();
      cands = files.filter((f) => !used.has(f.id) && f.at && f.at <= limit).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
    }
  } catch (e) { console.error('[지운 악보 찾기]', e && e.message); err = '저장소를 읽지 못했어요.'; }
  const kb = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');
  const list = cands.map((f) => `<li class="cn-h-item"><div class="cn-h-meta"><span class="cn-h-t">${esc(histDay(f.at))}</span><span>${esc(histTime(f.at))} · ${kb(f.size)}</span></div>
      <div class="cn-h-w"><a href="/conti/history/orphan/${esc(f.id)}?team=${encodeURIComponent(team)}" target="_blank" rel="noopener">${ui.icon('search')} 열어 보기</a></div>
      <form method="post" action="/conti/history/reattach" class="cn-h-undo" onsubmit="return confirm('이 파일을 「${esc(i.before || '악보').replace(/'/g, '')}」 으로 다시 붙일까요?')"><input type="hidden" name="team" value="${esc(team)}">${scopeHidden(scope)}<input type="hidden" name="id" value="${esc(i.id)}"><input type="hidden" name="file" value="${esc(f.id)}"><button type="submit" class="cn-mini">이걸로 되살리기</button></form></li>`).join('');
  const content = `${pageShell.hubNav('conti', team)}
  ${pageShell.hero({ eyebrow: `${team} · 변경기록`, title: '지운 악보 찾기', sub: week.labelKo(date) })}
  <div class="ph-card cn-hist">
    <p class="ph-sub"><a href="${esc(histUrl(team, scope))}">← 변경기록으로</a></p>
    <p class="ph-sub"><b>${esc(i.song)}</b> · 악보 <b>${esc(i.before || '악보')}</b> — ${esc(honorific.forTeam(team, i.by))}님이 ${esc(histDay(i.at))} ${esc(histTime(i.at))}에 지웠어요.</p>
    <p class="ph-sub">예전 기록이라 어떤 파일이었는지 남아 있지 않아요. 아래는 <b>지금 어디에도 쓰이지 않는 악보 파일</b> 중 지운 시각 전에 올라온 것이에요 (최근 것부터). 「열어 보기」로 확인하고 맞는 파일을 되살려 주세요.</p>
    ${err ? `<p class="ph-msg">${esc(err)}</p>` : cands.length ? `<ul class="cn-h-list">${list}</ul>` : '<p class="ph-sub">후보 파일이 없어요.</p>'}
  </div>
  <style>.cn-h-list{list-style:none;margin:10px 0 0;padding:0}.cn-h-item{display:grid;grid-template-columns:150px 1fr auto;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid rgba(0,0,0,.06)}.cn-h-meta{display:flex;flex-direction:column;font-size:12px;color:#6b6b6b}.cn-h-t{font-weight:600;color:#1b1b1b}.cn-h-undo{margin:0}@media (max-width:520px){.cn-h-item{grid-template-columns:1fr}}</style>`;
  spa.send(req, res, content, { title: '지운 악보 찾기' });
});

/** 후보 파일 열어 보기 — 어떤 줄에도 없는 파일이라 /sheet/:id 로는 못 엶 (관리자만) */
router.get('/conti/history/orphan/:file', requireTeam, async (req, res) => {
  if (!orphanOk(req)) return res.status(403).send('관리자만 볼 수 있어요.');
  const r2 = require('../lib/r2');
  const id = String(req.params.file || '');
  if (!r2.okId(id)) return res.status(404).send('not found');
  try {
    const meta = await r2.head(id);
    if (!meta) return res.status(404).send('not found');
    res.set('Cache-Control', 'private, no-store');
    return res.redirect(302, await r2.signedUrl(id, { type: meta.type, seconds: 300 }));
  } catch (e) { console.error('[지운 악보 미리보기]', e && e.message); res.status(500).send('열지 못했어요.'); }
});

router.post('/conti/history/reattach', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const scope = scopeFrom(b);
  const done = (msg) => spa.redirect(req, res, histUrl(team, scope, { msg }));
  if (!orphanOk(req) || !req.ctx.teams.includes(team)) return done('지운 악보 되살리기는 관리자만 할 수 있어요.');
  const i = await contiLog.byId(team, b.id);
  const file = String(b.file || '');
  const r2 = require('../lib/r2');
  if (!i || i.kind !== '악보삭제' || !r2.okId(file)) return done('기록을 찾지 못했어요.');
  try {
    if (!(await r2.head(file))) return done('그 파일이 저장소에 없어요.');
    const song = i.songId ? (await sheetsDb.readAll('찬양콘티', { fresh: true })).find((r) => r['팀ID'] === team && r['ID'] === i.songId && inScope(r, scope)) : null;
    const fid = 'F' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    await sheetsDb.appendRow('악보저장소', { 'ID': fid, '팀ID': team, ...scopeFields(scope), '제목': i.before || '악보', '파일링크': '/sheet/' + file,
      '올린사람': req.ctx.member['이름'], '올린시각': new Date().toISOString(), '곡ID': song ? song['ID'] : '' });
    await contiLog.log({ team, by: whoName(req), scope, kind: '악보추가', songId: song ? song['ID'] : '', song: song ? song['제목'] : '콘티 전체', field: '악보', before: '', after: i.before || '악보', data: { ids: [fid], undo: i.id, via: '지운 악보 찾기' } });
    liveNotify(team, scope, 'saveSheets'); sheetHeaders.queue(team, scope, liveNotify);
    return done(`「${i.before || '악보'}」 악보를 되살렸어요${song ? '' : ' (그 곡이 지금 콘티에 없어서 콘티 전체 악보로 붙였어요)'}.`);
  } catch (e) { console.error('[지운 악보 되살리기 실패]', e && e.message); return done('되살리지 못했어요. 잠시 뒤 다시 해 주세요.'); }
});

router._pkgForget = () => pkgKept.clear();                                        // 시험용 — 서버가 새로 켜진 것처럼
router.autoPackage = autoPackage;                                                 // lib/pkgAutoHub.js
router.buildPackageFor = buildPackageFor;                                         // lib/mediaMail.js · lib/practiceReminder.js 가 메일에 첨부할 PDF 를 만들 때
module.exports = router;
module.exports.setLiveNotify = setLiveNotify;
module.exports.scheduleOf = scheduleOf;
// 방송팀 보기 전용 화면(routes/guest.js)이 같은 조회 · 카드 모양을 쓰도록
module.exports.shared = {
  quickHtml, offSaveHtml, loadWeek, songCard, packageSheetsCard, commentItem, practiceInfo, practiceCard, specialServices, specialServiceById, scopeFields, formChips,
  // 악보 올리기(파일 · 링크 · 웹에서 찾은 이미지 → PDF) — 관리자의 "폐회송 악보 올리기"(routes/admin.js)도 똑같이 씀
  webSheetFile, titleFromFile, titleFromLink,
  // 인쇄용 PDF 패키지 만들기 — 방송팀 보기 전용 화면(routes/guest.js)도 읽기 전용으로 똑같이 씀
  makePackage,
};
