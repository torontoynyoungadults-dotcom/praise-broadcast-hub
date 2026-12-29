/**
 * 관리자 대시보드 — 찬양팀 추가/비활성화, 예배 시간 · 폐회송 기본값, 방송팀 링크, 바닥글 태그라인 설정.
 * 멤버의 소속팀 · 역할 관리는 "팀원관리"(routes/roster.js)에서 합니다.
 */
const express = require('express');
const sheetsDb = require('../lib/sheetsDb');
const { prefixOf } = require('../lib/prefix');
const pageShell = require('../lib/pageShell');
const spa = require('../lib/spa');
const timeSettings = require('../lib/timeSettings');
const closingHymn = require('../lib/closingHymn');
const insSheets = require('../lib/insSheets');
/** 폐회송 악보 — 누구에게 보일지 (아무것도 안 고르면 모두) */
const insPick = (cur) => `<fieldset class="ch-ins"><legend>누가 볼 악보인가요?</legend><div>${insSheets.INS.map((x) => `<label><input type="checkbox" name="악기" value="${x}"${insSheets.clean(cur).split(',').includes(x) ? ' checked' : ''}><span>${x}</span></label>`).join('')}</div><p>아무것도 안 고르면 모두가 보는 기본 악보예요. 악기를 고르면 그 악기만 기본 악보와 함께 봐요.</p></fieldset>`;
const guestLink = require('../lib/guestLink');
const upload = require('../lib/upload');
const week = require('../lib/weekUtil');                 // 폐회송 MP3 — 오늘 이후 주일
const driveStore = require('../lib/driveStore');
const pkgPdf = require('../lib/pkgPdf');
const sheetSearch = require('../lib/sheetSearch');
const ui = require('../lib/uiIcons');
const conti = require('./conti');
const pkgDrive = require('../lib/pkgDrive');
const reminder = require('../lib/practiceReminder');
const mailer = require('../lib/mailer');
const S = () => conti.shared;

const router = express.Router();
const esc = pageShell.esc;

async function requireAdmin(req, res, next) {
  if (!req.session) return res.redirect('/');
  const member = await sheetsDb.findOne('회원', '이메일', req.session.email);
  if (!member || String(member['관리자여부']).toUpperCase() !== 'TRUE') return res.redirect('/');
  req.member = member;
  next();
}

/** V13 — 관리 화면은 팀원 누구나 (팀원관리 · 자동 안내 · 찬양팀은 관리자만) */
async function requireMember(req, res, next) {
  if (!req.session) return res.redirect('/');
  const member = await sheetsDb.findOne('회원', '이메일', req.session.email);
  if (!member || require('../lib/guestAccess').isGuest(member)) return res.redirect('/');
  req.member = member;
  req.isAdm = String(member['관리자여부']).toUpperCase() === 'TRUE';
  next();
}

function teamRow(t) {
  const active = String(t['활성여부']).toUpperCase() !== 'FALSE';
  return `<div class="ph-list-item">
    <div class="ph-li-main"><div class="ph-li-title">${esc(t['팀명'])}</div>
      <div class="ph-li-sub">${active ? '활성' : '비활성'}</div></div>
    <form method="post" action="/admin/teams/toggle">
      <input type="hidden" name="__row" value="${t.__row}"><input type="hidden" name="to" value="${active ? 'FALSE' : 'TRUE'}">
      <button class="ph-btn" type="submit">${active ? '비활성화' : '다시 활성화'}</button>
    </form>
  </div>`;
}

router.get('/admin', requireMember, async (req, res) => {
  const [teams, tagline] = await Promise.all([
    sheetsDb.readAll('찬양팀'),
    sheetsDb.getSetting('태그라인', '소망이 넘치는 교회'),
  ]);
  const activeTeams = teams.filter((t) => String(t['활성여부']).toUpperCase() !== 'FALSE');
  // 인쇄용 PDF 구글 드라이브 폴더 — 팀마다 (lib/pkgDrive.js)
  const [pdFolders, appAcct] = await Promise.all([
    Promise.all(activeTeams.map((t) => pkgDrive.getFolder(t['팀명']).catch(() => null))),
    Promise.race([pkgDrive.appAccount(), new Promise((ok) => setTimeout(() => ok(''), 4000))]),
  ]);
  const pdTeam = String(req.query.pd || ''), pdErr = String(req.query.pde || ''), pdOk = req.query.pdok === '1';
  const pdRows = activeTeams.map((t, i) => {
    const f = pdFolders[i], me = pdTeam === t['팀명'];
    return `<div class="ph-list-item" style="flex-direction:column;align-items:stretch;gap:8px;">
      <div class="ph-li-title">${esc(t['팀명'])} ${f ? `<small class="rg-st on">${esc(f.name || '폴더')}</small>` : '<small class="rg-st off">정하지 않음</small>'}</div>
      <form method="post" action="/admin/pkg-drive" class="cn-glrow" style="display:flex;gap:8px;flex-wrap:wrap;">
        <input type="hidden" name="team" value="${esc(t['팀명'])}">
        <input type="text" name="link" value="${esc(pkgDrive.folderUrl(f && f.id))}" placeholder="https://drive.google.com/drive/folders/…" aria-label="${esc(t['팀명'])} 인쇄용 PDF 폴더 링크" style="flex:1;min-width:200px;">
        <button class="ph-btn pri" type="submit">저장</button>
      </form>
      ${f ? `<a class="ph-li-link" href="${esc(pkgDrive.folderUrl(f.id))}" target="_blank" rel="noopener">${ui.icon('link')} 폴더 열기</a>` : ''}
      ${me && pdErr ? `<p class="ph-msg err">${esc(pdErr)}</p>` : ''}${me && pdOk ? `<p class="ph-msg ok">저장했어요${f ? ` — "${esc(f.name || '폴더')}"에 올라가요` : ' (폴더를 해제했어요)'}.</p>` : ''}
    </div>`;
  }).join('');
  const tokens = await Promise.all(activeTeams.map((t) => guestLink.tokenFor(t['팀명']).catch(() => '')));
  const glRows = activeTeams.map((t, i) => {
    const token = tokens[i], url = token ? `${req.protocol}://${req.get('host')}${prefixOf(req)}/b/${token}` : '';
    return `<div class="ph-list-item" style="flex-direction:column;align-items:stretch;gap:8px;">
      <div class="ph-li-title">${esc(t['팀명'])}</div>
      ${token ? `<div class="cn-glrow" style="display:flex;gap:8px;"><input type="text" readonly value="${esc(url)}" aria-label="${esc(t['팀명'])} 방송팀 보기 링크" onfocus="this.select()" style="flex:1;min-width:0;">
        <button type="button" class="ph-btn" onclick="var i=this.parentNode.querySelector('input');i.select();(navigator.clipboard?navigator.clipboard.writeText(i.value):Promise.reject()).then(function(){this.textContent='복사됨 ✓'}.bind(this),function(){try{document.execCommand('copy');this.textContent='복사됨 ✓'}catch(e){}}.bind(this))">복사</button></div>` : '<p class="ph-sub" style="margin:0;">아직 만들지 않았어요.</p>'}
      <form method="post" action="/admin/guest-link"${token ? ` onsubmit="return confirm('새 링크로 바꾸면 예전 링크는 바로 쓸 수 없어요. 바꿀까요?')"` : ''}>
        <input type="hidden" name="team" value="${esc(t['팀명'])}"><button class="ph-btn${token ? '' : ' pri'}" type="submit">${token ? '새 링크로 바꾸기' : '링크 만들기'}</button></form>
    </div>`;
  }).join('');
  const tsAll = await Promise.all(activeTeams.map((t) => timeSettings.get(t['팀명'])));
  const timeCards = activeTeams.map((t, i) => { const v = tsAll[i];
    return `<form method="post" action="/admin/times" class="ph-list-item" style="flex-direction:column;align-items:stretch;gap:8px;">
      <div class="ph-li-title">${esc(t['팀명'])}</div>
      <input type="hidden" name="team" value="${esc(t['팀명'])}">
      <label class="ph-sub" style="margin:0;">예배 시간 <input type="text" name="worship" value="${esc(timeSettings.fmt(v.worship))}" placeholder="예: 오전 11시 15분" maxlength="20" style="width:11em;"></label>
      <label class="ph-sub" style="margin:0;">주일 당일 리허설 모임 <input type="text" name="rehearsal" value="${esc(timeSettings.fmt(v.rehearsal))}" placeholder="예: 오전 11시 15분" maxlength="20" style="width:11em;"></label>
      <label class="ph-sub" style="margin:0;">기본 연습 시간 <input type="text" name="practice" value="${esc(timeSettings.fmt(v.practice))}" placeholder="예: 오전 11시 15분" maxlength="20" style="width:11em;"></label>
      <label class="ph-sub" style="margin:0;">연습 장소 <input type="text" name="place" value="${esc(v.place)}" maxlength="30" placeholder="예: 본당"></label>
      <button class="ph-btn pri" type="submit">저장</button>
    </form>`; }).join('');
  // 폐회송 — 연도별 (2026년은 그대로, 2027년부터 해마다 따로). 정하지 않은 해는 그 앞 해 곡이 들어감
  const thisYear = closingHymn.yearOf();
  const chCards = (await Promise.all(activeTeams.map(async (t) => {
    const team = t['팀명'];
    const set = await closingHymn.yearsSet(team);
    const years = Array.from(new Set([closingHymn.BASE_YEAR, thisYear, thisYear + 1].concat(set))).filter((y) => y >= closingHymn.BASE_YEAR).sort((a, b) => a - b);
    const blocks = await Promise.all(years.map(async (y) => {
      const own = set.includes(y);
      const ry = own ? y : await closingHymn.resolveYear(team, y);
      const v = (await closingHymn.get(team, y)) || {};
      const sheets = await closingHymn.getSheets(team, y, true);
      const audio = await closingHymn.getAudio(team, y, true);
      const audioFb = !own && !audio.length && ry ? await closingHymn.getAudio(team, y) : [];
      const diffs = own ? await require('./conti').closingDiffs(team, y).catch(() => []) : [];
      const yH = `<input type="hidden" name="team" value="${esc(team)}"><input type="hidden" name="year" value="${y}">`;
      const sheetList = sheets.map((f, idx) => `<span class="ph-songsheet"><a class="ph-li-link" href="${esc(f['링크'])}" target="_blank" rel="noopener">${ui.icon('page')} ${esc(f['제목'] || '악보')}</a> <span class="ch-who${f['악기'] ? ' on' : ''}">${esc(insSheets.label(f['악기']) || '모두')}</span>
      <details class="ch-insed"><summary>볼 사람 바꾸기</summary><form method="post" action="/admin/closing-hymn/sheet/ins">${yH}<input type="hidden" name="idx" value="${idx}"><input type="hidden" name="링크" value="${esc(f['링크'])}">${insPick(f['악기'])}<button class="ph-btn pri" type="submit">저장</button></form></details>
      <form method="post" action="/admin/closing-hymn/sheet/delete" style="display:inline;" onsubmit="return confirm('이 악보를 지울까요?')">
        ${yH}<input type="hidden" name="idx" value="${idx}">
        <button class="ch-delbtn" type="submit">악보 삭제</button>
      </form></span>`).join('');
      const status = own ? `<span class="rg-st on">${y}년 곡</span>` : ry ? `<span class="rg-st off">아직 안 정함 · ${ry}년 곡이 들어가요</span>` : '<span class="rg-st off">아직 안 정함</span>';
      const open = y === (Number(req.query.chy) || (new Date().getMonth() === 11 ? thisYear + 1 : thisYear)) ? ' open' : '';
      return `<details class="ch-year"${open}><summary><b>${y}년</b> ${status}${v['제목'] ? `<small>${esc(v['제목'])}</small>` : ''}</summary>
      ${own ? '' : `<p class="ph-sub" style="margin:6px 0;">${y}년 폐회송을 아직 정하지 않았어요.${ry ? ` 지금은 ${ry}년 곡(아래에 미리 채워 둠)이 ${y}년 콘티에 들어가요. 바꿔서 저장하면 ${y}년부터 이 곡이 들어가요.` : ''}</p>`}
      <form method="post" action="/admin/closing-hymn" class="ph-inlineform">
        ${yH}
        <input type="text" name="제목" value="${esc(v['제목'] || '')}" placeholder="곡 제목" maxlength="80" required>
        <div class="ph-inline3">
          <input type="text" name="팀" value="${esc(v['팀'] || '')}" placeholder="원곡팀" maxlength="60">
          <input type="text" name="Key" value="${esc(v['Key'] || '')}" placeholder="Key" maxlength="8">
          <input type="text" name="BPM" value="${esc(v['BPM'] || '')}" placeholder="BPM" inputmode="numeric" maxlength="4">
        </div>
        <input type="text" name="송폼" value="${esc(v['송폼'] || '')}" placeholder="송폼 (예: V1-C-V2-C)" maxlength="120">
        <input type="text" name="유튜브" value="${esc(v['유튜브'] || '')}" placeholder="유튜브 링크 (선택)" maxlength="300">
        <textarea name="비고" rows="2" placeholder="곡 설명 (선택)" maxlength="300">${esc(v['비고'] || '')}</textarea>
        <button class="ph-btn pri" type="submit">${y}년 폐회송 저장</button>
      </form>
      ${diffs.length ? `<form method="post" action="/admin/closing-hymn/apply" class="ch-diff" onsubmit="return confirm('앞으로의 콘티에 들어간 폐회송을 모두 이 곡 정보로 맞출까요? 악보 머리말도 새로 만들어요.')">${yH}
        <p>이 곡 정보와 다르게 적힌 콘티가 있어요 — ${diffs.slice(0, 6).map((d) => esc(`${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8, 10))} (${d.cols.map((c) => ({ 팀: '원곡팀', 비고: '설명' }[c] || c)).join(' · ')})`)).join(', ')}${diffs.length > 6 ? ` 외 ${diffs.length - 6}개` : ''}</p>
        <button class="ph-btn" type="submit">모두 이 곡 정보로 맞추기</button></form>` : ''}
      <div class="ph-songsheets">${sheetList}${!sheets.length && !own && ry ? `<p class="ph-sub" style="margin:0;">악보도 정하기 전까지 ${ry}년 악보가 들어가요.</p>` : ''}
        <details class="ph-add ph-songsheet-add">
          <summary>+ ${y}년 폐회송 악보 올리기</summary>
          <form method="post" action="/admin/closing-hymn/sheet" enctype="multipart/form-data" class="ph-inlineform">
            ${yH}
            <input type="file" name="파일" accept=".pdf,image/*" multiple>
            <input type="text" name="제목" placeholder="제목 (비워 두면 파일 이름이 제목이 돼요)">
            <input type="text" name="링크" placeholder="또는 링크 직접 입력 (파일 대신)">
            ${insPick('')}
            <button type="button" class="ph-btn" data-sheet-search data-pick="1">${ui.icon('search')} 웹에서 악보 찾기</button><span class="ss-picked" hidden></span>
            <input type="hidden" name="header" value="1" data-sheet-hdr><p class="ph-hdrchk ph-hdrauto">${ui.icon('page')} 올리면 악보 영역만 자동으로 잘라서 맨 위에 제목 · 원곡팀 · KEY · BPM · 송폼 머리말을 달아요 <small>(${y}년 폐회송을 먼저 저장해 두면 그 곡 정보로 머리말을 달아요)</small></p>
            <button type="button" class="ph-btn" data-sheet-hdr-crop hidden>${ui.icon('page')} 자르기 조정</button><input type="hidden" name="crop" value="">
            <button class="ph-btn pri" type="submit">올리기</button>
          </form>
        </details>
      </div>
      <div class="ph-songsheets ch-audio">
        ${audio.map((a, idx) => `<span class="ph-songsheet"><a class="ph-li-link" href="${esc(a['링크'])}" target="_blank" rel="noopener">${ui.icon('headphones')} ${esc(a['제목'] || '참고 음원')}</a>
          <form method="post" action="/admin/closing-hymn/audio/delete" style="display:inline;" onsubmit="return confirm('이 MP3를 지울까요? 앞으로 올 주일 콘티에서도 빠져요.')">${yH}<input type="hidden" name="idx" value="${idx}"><button class="ch-delbtn" type="submit">MP3 삭제</button></form></span>`).join('')}
        ${audioFb.length ? `<p class="ph-sub" style="margin:0;">MP3도 정하기 전까지 ${ry}년 것(${audioFb.length}개)이 들어가요.</p>` : ''}
        <details class="ph-add ph-songsheet-add">
          <summary>+ ${y}년 폐회송(파송찬양) MP3 올리기</summary>
          <form method="post" action="/admin/closing-hymn/audio" enctype="multipart/form-data" class="ph-inlineform">
            ${yH}
            <input type="file" name="파일" accept="audio/*,.mp3,.m4a,.wav,.aac">
            <input type="text" name="제목" placeholder="이름 (비워 두면 파일 이름)">
            <input type="text" name="링크" placeholder="또는 MP3 링크 직접 입력 (파일 대신)">
            <p class="ph-sub" style="margin:0;">올리면 매주 콘티의 폐회송 곡에 「참고 음원」으로 같이 들어가요 — 라이브 악보에서 유튜브 옆 「참고 음원」으로, 바꾼 키로 들을 수 있어요. 이미 만들어진 앞으로의 주일에도 바로 붙어요.</p>
            <button class="ph-btn pri" type="submit">올리기</button>
          </form>
        </details>
      </div>
      ${own && y > thisYear + 1 ? `<form method="post" action="/admin/closing-hymn/year/delete" class="ch-ydel" onsubmit="return confirm('${y}년 폐회송을 지울까요? 올려 둔 악보 · MP3 설정도 함께 빠지고, ${y}년에는 앞 해 곡이 들어가요.')">${yH}<button class="ch-delbtn" type="submit">${y}년 지우기</button></form>` : ''}
    </details>`;
    }));
    // 다른 해 추가 — 아직 목록에 없는 앞으로의 해 (10년치)
    const more = Array.from({ length: 11 }, (_, i) => thisYear + i).filter((y) => y > closingHymn.BASE_YEAR && !years.includes(y));
    const addYear = more.length ? `<details class="ch-year ch-yadd"><summary><b>+ 다른 연도 추가</b></summary>
      <form method="post" action="/admin/closing-hymn" class="ph-inlineform"><input type="hidden" name="team" value="${esc(team)}">
        <label class="ph-sub" style="margin:0;">연도 <select name="year">${more.map((y) => `<option value="${y}">${y}년</option>`).join('')}</select></label>
        <input type="text" name="제목" placeholder="곡 제목" maxlength="80" required>
        <div class="ph-inline3"><input type="text" name="팀" placeholder="원곡팀" maxlength="60"><input type="text" name="Key" placeholder="Key" maxlength="8"><input type="text" name="BPM" placeholder="BPM" inputmode="numeric" maxlength="4"></div>
        <input type="text" name="송폼" placeholder="송폼 (예: V1-C-V2-C)" maxlength="120">
        <input type="text" name="유튜브" placeholder="유튜브 링크 (선택)" maxlength="300">
        <textarea name="비고" rows="2" placeholder="곡 설명 (선택)" maxlength="300"></textarea>
        <p class="ph-sub" style="margin:0;">추가한 뒤 그 연도 칸에서 악보와 MP3를 올릴 수 있어요.</p>
        <button class="ph-btn pri" type="submit">이 연도 추가</button>
      </form></details>` : '';
    return `<div class="ph-list-item" style="flex-direction:column;align-items:stretch;gap:8px;">
      <div class="ph-li-title">${esc(team)}</div>
      ${blocks.join('')}${addYear}
    </div>`;
  }))).join('');
  // 자동 안내 (푸시 + 이메일) — 화요일 연습 · 토요일 주일
  const remMsg = String(req.query.rm || '');
  const remRows = [];
  for (const kind of ['prac', 'sun']) {
    const K = reminder.KINDS[kind];
    const on = await reminder.enabledKind(kind).catch(() => false);
    const sent = await Promise.all(activeTeams.map((t) => reminder.lastSentKind(kind, t['팀명']).catch(() => '')));
    remRows.push(`<div class="ph-list-item" style="flex-direction:column;align-items:stretch;gap:8px;">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <div class="ph-li-main"><div class="ph-li-title">${kind === 'prac' ? '화요일 아침 9시 · 연습 안내' : '토요일 아침 9시 · 주일 안내'} ${on ? '<span class="rg-st on">켜짐</span>' : '<span class="rg-st off">꺼짐</span>'}</div>
          <div class="ph-li-sub">${kind === 'prac' ? '이번 주 연습하는 콘티에 편성된 사람 (연습 불참 제외) · 콘티가 준비 중이면 다 올라오고 1시간 뒤 한 번 더' : '내일 주일에 편성된 사람 (주일 불참 제외) · 연습 안내 뒤 바뀐 Key · BPM · 송폼 표시'}${activeTeams.map((t, i) => sent[i] ? ` · ${esc(t['팀명'])} 마지막 ${esc(sent[i])}` : '').join('')}</div></div>
        <form method="post" action="/admin/practice-mail/toggle"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="to" value="${on ? '0' : '1'}"><button class="ph-btn${on ? '' : ' pri'}" type="submit">${on ? '끄기' : '켜기'}</button></form>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        ${activeTeams.map((t) => `<a class="ph-btn" href="/admin/practice-mail/preview?kind=${kind}&team=${encodeURIComponent(t['팀명'])}" target="_blank" rel="noopener">${esc(t['팀명'])} 미리보기</a>`).join('')}
        ${mailer.configured() ? `<form method="post" action="/admin/practice-mail/test" style="display:flex;gap:8px;flex-wrap:wrap;"><input type="hidden" name="kind" value="${kind}">
          <select name="team" aria-label="팀">${activeTeams.map((t) => `<option>${esc(t['팀명'])}</option>`).join('')}</select>
          <button class="ph-btn" type="submit">나에게 시험 메일</button></form>` : ''}
      </div>
      <details class="ph-add rm-now">
        <summary>지금 보내기</summary>
        <form method="post" action="/admin/practice-mail/now" class="ph-inlineform" onsubmit="return confirm('편성된 사람들에게 ${kind === 'prac' ? '연습' : '주일'} 안내를 지금 보낼까요?')">
          <input type="hidden" name="kind" value="${kind}">
          <p class="ph-sub" style="margin:0;">${kind === 'prac' ? '오늘부터 7일 안의 연습' : '다음 주일 (오늘이 주일이면 오늘)'}에 편성된 사람에게 바로 보내요. 요일 · 켜짐과 상관없고, 정해진 자동 안내도 그대로 나가요.</p>
          <select name="team" aria-label="팀">${activeTeams.map((t) => `<option>${esc(t['팀명'])}</option>`).join('')}</select>
          <select name="via" aria-label="보내는 방법"><option value="both">폰 알림 + 이메일</option><option value="push">폰 알림만</option>${mailer.configured() ? '<option value="mail">이메일만</option>' : ''}</select>
          <label class="ph-hdrchk"><input type="checkbox" name="changed" value="1"> 제목 앞에 [변경] 붙이기 <small>(시간 · 날짜가 바뀌어 다시 알릴 때)</small></label>
          <button class="ph-btn pri" type="submit">지금 보내기</button>
        </form>
      </details>
    </div>`);
  }
  // 미디어팀 메일 — 정한 요일 · 시각 (콘티가 다 올라온 뒤) · 토요일 아침 9시 주일 안내 · 토요일 오후 6시 바뀐 곳
  try {
    const mm = require('../lib/mediaMail');
    const [mon, maddr, mw, msun, mchg] = await Promise.all([mm.enabled().catch(() => true), mm.address().catch(() => mm.DEF_ADDR), mm.when(), mm.sunEnabled(), mm.changeEnabled()]);
    const nextSun = mm.nextSunday(), lasts = await Promise.all(activeTeams.map((t) => mm.lastSent(t['팀명'], nextSun).catch(() => null)));
    const atKo = (iso) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'America/Toronto', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
    const teamPick = activeTeams.length > 1 ? `<select name="team" aria-label="팀">${activeTeams.map((t) => `<option>${esc(t['팀명'])}</option>`).join('')}</select>` : `<input type="hidden" name="team" value="${esc((activeTeams[0] || {})['팀명'] || '')}">`;
    const mins = Array.from({ length: 33 }, (_, i) => 7 * 60 + i * 30); if (!mins.includes(mw.min)) mins.push(mw.min); mins.sort((a, b) => a - b);
    const hm = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`, short = `${Number(nextSun.slice(5, 7))}/${Number(nextSun.slice(8, 10))} 주일`;
    remRows.push(`<div class="ph-list-item mm14" id="media-mail">
      <div class="mm14-h"><div class="ph-li-main"><div class="ph-li-title">${esc(mm.whenWord(mw))} · 미디어팀 메일 ${mon ? '<span class="rg-st on">켜짐</span>' : '<span class="rg-st off">꺼짐</span>'}</div>
          <div class="ph-li-sub">${esc(maddr)} 으로 이번 주일 콘티 + 악보 PDF · 콘티가 다 안 올라왔으면 다 올라오고 1시간 뒤</div></div>
        <form method="post" action="/admin/media-mail/toggle"><input type="hidden" name="to" value="${mon ? '0' : '1'}"><button class="ph-btn${mon ? '' : ' pri'}" type="submit">${mon ? '끄기' : '켜기'}</button></form></div>
      <p class="mm14-last">${activeTeams.map((t, i) => `${activeTeams.length > 1 ? esc(t['팀명']) + ' · ' : ''}${esc(short)} 메일 — ${lasts[i] && lasts[i].at ? `<b>${esc(atKo(lasts[i].at))}에 보냈어요</b>` : '아직 안 보냈어요'}`).join('<br>')}</p>
      <form method="post" action="/admin/media-mail/when" class="mm14-f"><label>요일<select name="dow">${[1, 2, 3, 4, 5, 6].map((d) => `<option value="${d}"${d === mw.dow ? ' selected' : ''}>${'일월화수목금토'[d]}요일</option>`).join('')}</select></label>
        <label>시간<select name="time">${mins.map((n) => `<option value="${hm(n)}"${n === mw.min ? ' selected' : ''}>${esc(mm.timeWord(n))}</option>`).join('')}</select></label><button class="ph-btn" type="submit">시간 저장</button></form>
      <form method="post" action="/admin/media-mail/address" class="mm14-f"><label>받는 주소<input type="email" name="addr" value="${esc(maddr)}"></label><button class="ph-btn" type="submit">주소 저장</button></form>
      <div class="mm14-b">
        <form method="get" action="/admin/media-mail/preview" target="_blank">${teamPick}<button class="ph-btn" type="submit">미리보기</button></form>
        ${mailer.configured() ? `<form method="post" action="/admin/media-mail/test">${teamPick}<button class="ph-btn" type="submit">나에게 시험 메일</button></form>
        <form method="post" action="/admin/media-mail/now" onsubmit="return confirm('미디어팀(${esc(maddr)})에 ${esc(short)} 콘티와 악보 PDF를 지금 보낼까요?\\n이미 보낸 뒤 바뀐 곳이 있으면 [변경] 메일로 가요.')">${teamPick}<button class="ph-btn pri" type="submit">지금 보내기</button></form>` : ''}
      </div>
      <div class="mm14-h mm14-sun" id="media-change"><div class="ph-li-main"><div class="ph-li-title">토요일 오후 6시 · 미디어팀 [변경] 메일 ${mon && mchg ? '<span class="rg-st on">켜짐</span>' : '<span class="rg-st off">꺼짐</span>'}</div>
          <div class="ph-li-sub">위 메일을 보낸 뒤 곡 · 순서 · Key · BPM · 송폼 · 악보가 바뀌었을 때만, 바뀐 곳과 새 PDF를 다시 보내요 · 안 바뀌었으면 안 가요${mon ? '' : ' · 위의 미디어팀 메일이 꺼져 있으면 같이 쉬어요'}</div></div>
        <form method="post" action="/admin/media-mail/change"><input type="hidden" name="to" value="${mchg ? '0' : '1'}"><button class="ph-btn${mchg ? '' : ' pri'}" type="submit">${mchg ? '끄기' : '켜기'}</button></form></div>
      ${lasts.some((l) => l && (l.changedAt || l.checkedAt)) ? `<p class="mm14-last">${activeTeams.map((t, i) => { const l = lasts[i]; return l && (l.changedAt || l.checkedAt) ? `${activeTeams.length > 1 ? esc(t['팀명']) + ' · ' : ''}${esc(short)} — ${l.changedAt ? `<b>${esc(atKo(l.changedAt))}에 [변경] 메일을 보냈어요</b>` : '바뀐 곳이 없어서 안 보냈어요'}` : ''; }).filter(Boolean).join('<br>')}</p>` : ''}
      <div class="mm14-b"><form method="get" action="/admin/media-mail/preview" target="_blank"><input type="hidden" name="kind" value="chg">${teamPick}<button class="ph-btn" type="submit">지금 바뀐 곳 미리보기</button></form></div>
      <div class="mm14-h mm14-sun"><div class="ph-li-main"><div class="ph-li-title">토요일 아침 9시 · 미디어팀 주일 안내 ${mon && msun ? '<span class="rg-st on">켜짐</span>' : '<span class="rg-st off">꺼짐</span>'}</div>
          <div class="ph-li-sub">켜면 찬양팀에 주일 안내가 나갈 때 미디어팀에도 보내요 (꺼 두어도 오후 6시 [변경] 메일은 가요) · 먼저 보낸 메일 뒤에 바뀐 곡 · 순서 · Key · BPM · 송폼 · 악보를 표시하고 새 PDF를 붙여요${mon ? '' : ' · 위의 미디어팀 메일이 꺼져 있으면 같이 쉬어요'}</div></div>
        <form method="post" action="/admin/media-mail/sunday"><input type="hidden" name="to" value="${msun ? '0' : '1'}"><button class="ph-btn${msun ? '' : ' pri'}" type="submit">${msun ? '끄기' : '켜기'}</button></form></div>
      <div class="mm14-b"><form method="get" action="/admin/media-mail/preview" target="_blank"><input type="hidden" name="kind" value="sun">${teamPick}<button class="ph-btn" type="submit">미리보기</button></form></div>
    </div>`);
  } catch (e) { console.error('[미디어팀 메일 설정 화면]', e && e.message); }
  // 주일 외 예배 — 콘티가 다 올라오면 미디어팀 · 서는 사람에게
  try {
    const em = require('../lib/eventMail'), eon = await em.enabled(), atK = (iso) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'America/Toronto', month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
    const evRows = [].concat(...await Promise.all(activeTeams.map(async (t) => (await em.status(t['팀명'])).map((x) => {
      const st = x.rec ? `<b>${esc(atK(x.rec.changedAt || x.rec.at))}에 ${x.rec.changedAt ? '[변경] 메일을 ' : ''}보냈어요</b> · ${x.rec.names.length}명` : !x.songs ? '콘티를 기다리는 중' : !x.ready ? `악보를 기다리는 중 (${esc(x.missing.join(', '))})` : eon ? '다 올라왔어요 · 곧 보내요' : '다 올라왔어요';
      return `<li><span><b>${esc(String(x.ev['날짜']).slice(5).replace('-', '/'))} ${esc(x.name)}</b>${activeTeams.length > 1 ? ' · ' + esc(t['팀명']) : ''}<small>${st}${x.people ? '' : ' · 아직 편성된 사람이 없어요'}</small></span>${x.songs ? `<a class="ph-btn" target="_blank" rel="noopener" href="/admin/event-mail/preview?team=${encodeURIComponent(t['팀명'])}&id=${encodeURIComponent(x.ev['ID'])}">미리보기</a>` : ''}</li>`;
    }))));
    remRows.push(`<div class="ph-list-item mm14" id="event-mail">
      <div class="mm14-h"><div class="ph-li-main"><div class="ph-li-title">주일 외 예배 · 콘티가 올라오면 ${eon ? '<span class="rg-st on">켜짐</span>' : '<span class="rg-st off">꺼짐</span>'}</div>
          <div class="ph-li-sub">곡과 악보가 다 올라오고 1시간 뒤, 미디어팀과 그날 서는 사람에게 악보 PDF를 붙여 보내요 · 그 뒤 바뀌면 전날 오후 6시에 [변경] 메일을 한 번 더 보내요</div></div>
        <form method="post" action="/admin/event-mail/toggle"><input type="hidden" name="to" value="${eon ? '0' : '1'}"><button class="ph-btn${eon ? '' : ' pri'}" type="submit">${eon ? '끄기' : '켜기'}</button></form></div>
      ${evRows.length ? `<ul class="em14">${evRows.join('')}</ul>` : '<p class="mm14-last">다가오는 주일 외 예배가 없어요.</p>'}
    </div>`);
  } catch (e) { console.error('[주일 외 예배 메일 설정 화면]', e && e.message); }
  // 보낸 기록 — 팀별 최근 안내 (자동 · 지금 보내기 · 콘티 올라옴 · 시험)
  const logs = [];
  for (const t of activeTeams) {
    const cur = await reminder.sendLog(t['팀명']).catch(() => []);
    const first = cur.length ? cur[cur.length - 1].at : '';
    const past = cur.length >= 30 ? [] : await reminder.pastLog(t['팀명'], first).catch(() => []);
    cur.concat(past).forEach((e) => logs.push(Object.assign({ team: t['팀명'] }, e)));
  }
  logs.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const when = (iso) => { const d = new Date(iso); if (isNaN(d)) return ''; const f = new Intl.DateTimeFormat('ko-KR', { timeZone: 'America/Toronto', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit' }); return f.format(d); };
  const logHtml = logs.length ? `<div class="rm13-log">
      <div class="v13-sechead"><h3 class="ph-h2" style="font-size:16px;">보낸 기록</h3><small>최근 ${Math.min(logs.length, 30)}번</small></div>
      <ul class="rm13-list">${logs.slice(0, 30).map((e) => {
        const K = reminder.KINDS[e.kind] || { label: e.kind === 'test' ? '시험 메일' : e.kind === 'media' ? '미디어팀 메일' : e.kind === 'event' ? '주일 외 예배 안내' : '안내' };
        const to = Array.isArray(e.to) ? e.to : [];
        return `<li><details><summary>
          <span class="rm13-when">${esc(when(e.at))}</span>
          <span class="rm13-what"><b>${esc(e.kind === 'test' ? '시험 메일' : K.label)}</b><small>${esc(e.team)} · ${esc(e.by || '')}</small></span>
          <span class="rm13-cnt">${e.old ? '<i title="기록을 만들기 전 — 이메일은 알 수 없어요">이전</i>' : ''}${e.via !== 'mail' && e.kind !== 'test' ? `<i title="폰 알림">알림 ${Number(e.pushed) || 0}</i>` : ''}${e.via !== 'push' ? `<i title="이메일">메일 ${Number(e.mailed) || 0}</i>` : ''}${e.failed ? `<i class="bad">실패 ${Number(e.failed)}</i>` : ''}<em>/ ${to.length}명</em></span>
        </summary>
        ${e.subject ? `<p class="rm13-subj">${esc(e.subject)}</p>` : ''}
        ${to.length ? `<div class="rm13-to">${to.map((x) => `<span class="${x.m === -1 ? 'bad' : ''}">${esc(x.n)}<small>${[x.p ? '알림' : '', x.m === 1 ? '메일' : x.m === -1 ? '메일 실패' : ''].filter(Boolean).join(' · ') || '못 받음'}</small></span>`).join('')}</div>` : ''}
        </details></li>`; }).join('')}</ul></div>`
    : '<div class="rm13-log"><div class="v13-sechead"><h3 class="ph-h2" style="font-size:16px;">보낸 기록</h3></div><p class="ph-sub" style="margin:0;">아직 기록이 없어요. 다음 안내부터 여기에 쌓여요.</p></div>';
  const remCard = `<div class="ph-card" id="practice-mail">
    <h2 class="ph-h2">자동 안내 (폰 알림 + 이메일)</h2>
    <p class="ph-sub">편성된 사람에게만 아침 9시 이후에 한 번씩 보내요. 보내는 이름은 "영락 3부찬양팀"처럼 팀 이름으로 나가요 (Render 의 MAIL_FROM 이 있어야 이름이 붙어요). 메일 보내기 ${mailer.configured() ? '준비됨' : '<b>설정 필요</b> — Render 환경변수 GMAIL_REFRESH_TOKEN (README "연습 안내 메일")'}</p>
    ${remRows.join('')}
    ${logHtml}
    ${remMsg ? `<p class="ph-msg ${/실패|없/.test(remMsg) ? 'err' : 'ok'}">${esc(remMsg)}</p>` : ''}
  </div>`;
  // 방문 기록 — 관리자만 · 맨 아래
  let visitCard = '';
  if (req.isAdm) {
    const q = req.query || {};
    const vd = [1, 7, 30].includes(Number(q.vd)) ? Number(q.vd) : 7;
    const vm = [0, 1, 3, 5, 10].includes(Number(q.vm)) ? Number(q.vm) : 1;
    const vp = String(q.vp || '').trim();
    let all = [];
    try { all = await require('../lib/visitLog').list(vd); } catch (e) { console.error('[방문 기록 읽기 실패]', e && e.message); }
    const people = Array.from(new Set(all.map((v) => v.name).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'ko'));
    const shown = all.filter((v) => v.sec >= vm * 60 && (!vp || v.name === vp));
    const dur = (sec) => sec >= 3600 ? `${Math.floor(sec / 3600)}시간 ${Math.round((sec % 3600) / 60)}분` : sec >= 60 ? `${Math.floor(sec / 60)}분${sec % 60 >= 30 && sec < 600 ? ' 30초' : ''}` : `${sec}초`;
    const when = (at) => { const d = new Date(at.slice(0, 10) + 'T12:00:00'); const wd = '일월화수목금토'[d.getDay()]; return `${Number(at.slice(5, 7))}.${at.slice(8, 10)} (${wd}) ${at.slice(11, 16)}`; };
    const link = (o) => { const p = Object.assign({ vd, vm, vp }, o); return '/admin?' + ['vd', 'vm', 'vp'].filter((k) => p[k] !== '' && p[k] != null).map((k) => k + '=' + encodeURIComponent(p[k])).join('&') + '#visits'; };
    const chips = (list, key, curv) => list.map(([v, t]) => `<a class="vs13-chip${String(v) === String(curv) ? ' on' : ''}" href="${esc(link({ [key]: v }))}">${t}</a>`).join('');
    const sum = new Map();
    shown.forEach((v) => { const x = sum.get(v.name) || sum.set(v.name, { sec: 0, n: 0, last: v.at }).get(v.name); x.sec += v.sec; x.n++; });
    const sumRows = Array.from(sum.entries()).sort((a, b) => b[1].sec - a[1].sec);
    visitCard = `<div class="ph-card vs13" id="visits">
    <h2 class="ph-h2">방문 기록</h2>
    <p class="ph-sub">누가 · 언제 · 어느 페이지를 · 어떤 기기로 봤는지예요. 화면을 실제로 보고 있던 시간만 세요 (다른 앱으로 가거나 화면이 꺼지면 멈춰요). 관리자만 보여요.</p>
    <div class="vs13-f"><span>기간</span>${chips([[1, '오늘'], [7, '7일'], [30, '30일']], 'vd', vd)}</div>
    <div class="vs13-f"><span>머문 시간</span>${chips([[0, '모두'], [1, '1분 이상'], [3, '3분 이상'], [5, '5분 이상'], [10, '10분 이상']], 'vm', vm)}</div>
    ${people.length ? `<div class="vs13-f"><span>사람</span>${chips([['', '모두']].concat(people.map((n) => [n, esc(n)])), 'vp', vp)}</div>` : ''}
    ${sumRows.length > 1 ? `<div class="vs13-sum">${sumRows.map(([n, x]) => `<a href="${esc(link({ vp: n }))}"><b>${esc(n)}</b><span>${dur(x.sec)}</span><small>${x.n}번</small></a>`).join('')}</div>` : ''}
    ${shown.length ? `<div class="vs13-tw"><table class="vs13-t"><thead><tr><th>언제</th><th>누가</th><th>페이지</th><th>기기</th><th>머문 시간</th></tr></thead><tbody>${shown.slice(0, 300).map((v) => `<tr><td class="w">${esc(when(v.at))}</td><td>${esc(v.name || '')}</td><td>${esc(v.page || v.path || '')}</td><td class="d">${esc(v.dev || '')}</td><td class="s">${dur(v.sec)}</td></tr>`).join('')}</tbody></table></div>
      ${shown.length > 300 ? `<p class="ph-sub">최근 300개만 보여요 (모두 ${shown.length}개).</p>` : ''}`
    : `<p class="ph-sub">${all.length ? '이 조건에 맞는 기록이 없어요.' : '아직 기록이 없어요. 오늘부터 쌓여요.'}</p>`}
  </div>`;
  }
  const hero = pageShell.hero({ eyebrow: '관리자', title: '관리자 설정', sub: '찬양팀 · 시간 · 허브 문구를 관리합니다.' });

  const content = `
  ${pageShell.hubNav('admin', '')}
  ${pageShell.hero({ barOnly: true })}

  ${(() => { const tq = ((activeTeams[0] && activeTeams[0]['팀명']) || '') ? '?team=' + encodeURIComponent((activeTeams[0] && activeTeams[0]['팀명']) || '') : ''; const row = (href, t, sub) => `<a class="ad13-row" href="${href}"><span><b>${t}</b><small>${sub}</small></span><i>›</i></a>`;
    return `<section class="ad13-sec" id="ad13-team"><div class="v13-sechead"><h2 class="ph-h2">팀원</h2></div><div class="ad13-rows">
      ${req.isAdm ? row('/roster' + tq, '팀원 관리', '포지션 · 관리자 권한 · 초대') : ''}${row('/sound' + tq, '마이크 · 인이어 · P16', '싱어별 마이크 라인 · 인이어 번호')}</div></section>
    <section class="ad13-sec"><div class="v13-sechead"><h2 class="ph-h2">일정 도구</h2></div><div class="ad13-rows">
      ${row('/schedule/import' + tq, '스케줄 엑셀 올리기', '여러 주 편성을 한 번에')}${row('/schedule/generate' + tq, '연습 일정 미리 만들기', '2주 규칙 · 금요찬양기도회 제외')}${row('/events' + tq, '주일 외 예배 추가', '성탄절 · 송구영신 등')}${row('/schedule/history' + tq, '스케줄 변경 기록', '누가 · 언제 · 무엇을')}</div></section>`; })()}

  ${req.isAdm ? remCard : ''}

  <div class="ph-card top-accent">
    <h2 class="ph-h2">허브 바닥글 태그라인</h2>
    <form method="post" action="/admin/tagline" class="ph-inlineform">
      <input type="text" name="태그라인" value="${esc(tagline)}" maxlength="60">
      <button class="ph-btn pri" type="submit">저장</button>
    </form>
  </div>

  ${req.isAdm ? `  <div class="ph-card">
    <h2 class="ph-h2">찬양팀</h2>
    <div class="ph-list">${teams.length ? teams.map(teamRow).join('') : '<p class="ph-sub">아직 찬양팀이 없어요.</p>'}</div>
    <details class="ph-add">
      <summary>+ 찬양팀 추가</summary>
      <form method="post" action="/admin/teams" class="ph-inlineform">
        <input type="text" name="팀명" placeholder="예: 2부 찬양팀" required>
        <button class="ph-btn pri" type="submit">추가</button>
      </form>
    </details>
  </div>
` : ''}

  <div class="ph-card" id="ad13-time">
    <h2 class="ph-h2">예배 · 연습 시간</h2>
    <p class="ph-sub">거의 매주 같은 시간이라 기본값으로 두었어요. PDF 커버와 스케줄표에 자동으로 들어가요. 연습 시간은 스케줄표에서 그 주만 따로 바꿀 수 있고, <b>주일 외 찬양</b>은 행사마다 시간을 따로 적어요.</p>
    <div class="ph-list">${timeCards}</div>
  </div>

  <div class="ph-card" id="ad13-conti">
    <h2 class="ph-h2">콘티 기본값 · 폐회송</h2>
    <p class="ph-sub">축도 직전에 부르는 곡이에요. <b>해마다 따로</b> 정해요 — 그 해 주일 콘티에는 그 해 곡이 들어가고, 아직 안 정한 해에는 앞 해 곡이 그대로 들어가요. 여기서 정해두면 매주 콘티에 자동으로 들어가고, 인쇄용 PDF 패키지와 라이브 악보에도 함께 나와요. 악보도 여기서 올려두면 똑같이 매주 따라가요. 어느 한 주만 다르면 그 주의 콘티 화면에서 바로 고치면 돼요.</p>
    <div class="ph-list">${chCards || '<p class="ph-sub">활성 찬양팀이 없어요.</p>'}</div>
  </div>

  <div class="ph-card" id="pkg-drive">
    <h2 class="ph-h2">인쇄용 PDF 구글 드라이브</h2>
    <p class="ph-sub">인쇄용 PDF 미리보기의 <b>구글 드라이브에 올리기</b>를 누르면 여기서 정한 폴더에 올라가요. 같은 날(같은 예배) 콘티는 새로 만들어 올릴 때마다 같은 파일을 덮어써요.
      구글 드라이브에서 폴더를 열고 주소창의 링크를 붙여 넣으세요.${appAcct ? ` 그 폴더를 <b>${esc(appAcct)}</b> 계정에 <b>편집자</b>로 공유해야 올릴 수 있어요.` : ' 앱이 쓰는 구글 계정이 그 폴더의 <b>편집자</b>여야 올릴 수 있어요.'} 비우고 저장하면 해제돼요.</p>
    <div class="ph-list">${pdRows || '<p class="ph-sub">활성 찬양팀이 없어요.</p>'}</div>
  </div>

  <div class="ph-card" id="ad13-link">
    <h2 class="ph-h2">방송팀 보기 링크</h2>
    <p class="ph-sub">로그인 없이 <b>예배 콘티 · 라이브 악보 · 스케줄표</b>를 볼 수 있는 링크예요 (고칠 수 없음). 방송팀에 전달해 주세요.</p>
    <div class="ph-list">${glRows || '<p class="ph-sub">활성 찬양팀이 없어요.</p>'}</div>
  </div>
  ${visitCard}
  `;
  spa.send(req, res, content, { title: '관리자' });
});

/* ---------- 자동 안내 (화 연습 · 토 주일) ---------- */
function myTeam(req) {
  const want = String((req.query && req.query.team) || (req.body && req.body.team) || '').trim();
  const mine = String(req.member['소속팀'] || '').split(',').map((x) => x.trim()).filter(Boolean);
  return want || mine[0] || '';
}
router.get('/admin/practice-mail/preview', requireAdmin, async (req, res) => {
  const team = myTeam(req);
  const kind = req.query.kind === 'sun' ? 'sun' : 'prac';
  const m = await reminder.preview(team, req.member, kind).catch((e) => { console.error('[안내 미리보기 실패]', e.message); return null; });
  if (!m) return res.type('html').send('<p style="font:16px sans-serif;padding:24px">앞으로 4주 안에 정해진 연습이 없어서 미리 볼 메일이 없어요.</p>');
  const bar = `<div style="font:14px/1.5 -apple-system,sans-serif;background:#122722;color:#F5F0E4;padding:12px 16px;">
    <b>메일 미리보기</b> · 받는 사람 ${esc(m.to)}${m.sample ? ' · <span style="color:#D6B97F">앞으로 서는 날이 없어 가장 가까운 날로 만든 견본이에요</span>' : ''}<br>
    제목: ${esc(m.subject)}<br>푸시: ${esc(m.push.title)} — ${esc(m.push.body)}</div>`;
  res.type('html').send(m.html.replace(/<body([^>]*)>/, '<body$1>' + bar));
});
router.post('/admin/practice-mail/test', requireAdmin, async (req, res) => {
  const team = myTeam(req);
  let msg;
  try {
    const m = await reminder.preview(team, req.member, (req.body || {}).kind === 'sun' ? 'sun' : 'prac');
    if (!m) msg = '앞으로 4주 안에 정해진 연습이 없어서 보낼 메일이 없어요.';
    else { await mailer.send({ to: String(req.member['이메일']), subject: '[시험] ' + m.subject, html: m.html, text: m.text, fromName: m.fromName, attachments: await reminder.attachmentsOf(team, m) }); msg = `${req.member['이메일']} 로 시험 메일을 보냈어요.`; await reminder.logSend(team, { kind: 'test', by: '시험 · ' + String(req.member['이름'] || ''), subject: '[시험] ' + m.subject, via: 'mail', pushed: 0, mailed: 1, failed: 0, to: [{ n: String(req.member['이름'] || ''), p: 0, m: 1 }] }); }
  } catch (e) { msg = '시험 메일 실패: ' + (e && e.message); }
  spa.redirect(req, res, '/admin?rm=' + encodeURIComponent(msg) + '#practice-mail');
});
router.post('/admin/practice-mail/now', requireAdmin, async (req, res) => {
  const b = req.body || {}, kind = b.kind === 'sun' ? 'sun' : 'prac', team = String(b.team || '').trim() || myTeam(req);
  const via = ['push', 'mail'].includes(b.via) ? b.via : 'both';
  let msg;
  try {
    const r = await reminder.sendNow(kind, team, { push: via !== 'mail', mail: via !== 'push', changed: String(b.changed) === '1' });
    msg = r.people.length
      ? `${team} ${kind === 'prac' ? '연습' : '주일'} 안내 — 대상 ${r.people.length}명 (${r.people.join(', ')}) · ${via !== 'mail' ? `폰 알림 ${r.pushed}명${r.pushed < r.people.length ? ' (알림을 켜지 않은 사람은 못 받아요)' : ''}` : ''}${via === 'both' ? ' · ' : ''}${via !== 'push' ? `이메일 ${r.mailed}명${r.failed ? ' · 메일 실패 ' + r.failed : ''}` : ''}`
      : `${team} — ${kind === 'prac' ? '7일 안에 연습' : '다음 주일'}에 편성된 사람이 없어서 보낼 곳이 없어요.`;
  } catch (e) { msg = '지금 보내기 실패: ' + (e && e.message); }
  spa.redirect(req, res, '/admin?rm=' + encodeURIComponent(msg) + '#practice-mail');
});
router.post('/admin/media-mail/toggle', requireAdmin, async (req, res) => {
  try { await reminder.setSetting('미디어메일', String((req.body || {}).to) === '1' ? '켜짐' : '꺼짐', '미디어팀 메일 (콘티 + 악보 PDF) — 관리에서 켜고 끔'); } catch (e) { console.error('[미디어팀 메일 켜기/끄기 실패]', e.message); }
  spa.redirect(req, res, '/admin#practice-mail');
});
const mmBack = (req, res, msg) => spa.redirect(req, res, '/admin' + (msg ? '?rm=' + encodeURIComponent(msg) : '') + '#practice-mail');
router.post('/admin/media-mail/when', requireAdmin, async (req, res) => {
  const b = req.body || {}, mm = require('../lib/mediaMail'); let msg = '요일과 시간을 다시 골라 주세요.';
  try { const w = await mm.setWhen(`${b.dow}-${b.time}`); if (w) msg = `미디어팀 메일을 이제 매주 ${mm.whenWord(w)}에 보내요. 이번 주일 것을 이미 보냈으면 다음 주부터예요.`; } catch (e) { msg = '저장 실패: ' + e.message; }
  mmBack(req, res, msg);
});
router.post('/admin/media-mail/sunday', requireAdmin, async (req, res) => {
  try { await reminder.setSetting(require('../lib/mediaMail').SUN_KEY, String((req.body || {}).to) === '1' ? '켜짐' : '꺼짐', '토요일 아침 9시 주일 안내를 미디어팀에도 — 관리에서 켜고 끔'); } catch (e) { console.error('[미디어팀 주일 안내 켜기/끄기 실패]', e.message); }
  mmBack(req, res, '');
});
router.post('/admin/media-mail/change', requireAdmin, async (req, res) => {
  try { await reminder.setSetting(require('../lib/mediaMail').CHG_KEY, String((req.body || {}).to) === '1' ? '켜짐' : '꺼짐', '토요일 오후 6시 미디어팀 [변경] 메일 — 관리에서 켜고 끔'); } catch (e) { console.error('[미디어팀 변경 메일 켜기/끄기 실패]', e.message); }
  mmBack(req, res, '');
});
router.post('/admin/event-mail/toggle', requireAdmin, async (req, res) => {
  try { await require('../lib/eventMail').setEnabled(String((req.body || {}).to) === '1'); } catch (e) { console.error('[주일 외 예배 메일 켜기/끄기 실패]', e.message); }
  mmBack(req, res, '');
});
router.get('/admin/event-mail/preview', requireAdmin, async (req, res) => {
  const say = (t) => res.type('html').send(`<meta name="viewport" content="width=device-width"><p style="font:16px/1.6 -apple-system,sans-serif;padding:24px">${esc(t)}</p>`);
  try {
    const r = await require('../lib/eventMail').preview(myTeam(req), String(req.query.id || ''), String(req.member['이름'] || '').trim());
    if (r.why) return say(r.why);
    const bar = `<div style="font:14px/1.6 -apple-system,sans-serif;background:#122722;color:#F5F0E4;padding:12px 16px;"><b>메일 미리보기</b> · 받는 사람 ${esc(['미디어팀'].concat(r.people).join(', '))}<br>제목: ${esc(r.m.subject)}<br>첨부: ${esc(r.pkg.name)}.pdf (${r.pkg.pages}페이지)</div>`;
    res.set('Cache-Control', 'no-store').type('html').send(r.m.html.replace(/<body([^>]*)>/, '<body$1>' + bar));
  } catch (e) { console.error('[주일 외 예배 메일 미리보기 실패]', e && e.message); say('미리보기를 만들지 못했어요. 잠시 뒤 다시 해 주세요.'); }
});
router.get('/admin/media-mail/preview', requireAdmin, async (req, res) => {
  const say = (t) => res.type('html').send(`<meta name="viewport" content="width=device-width"><p style="font:16px/1.6 -apple-system,sans-serif;padding:24px">${esc(t)}</p>`);
  try {
    const r = await require('../lib/mediaMail').preview(myTeam(req), req.query.kind === 'sun' ? 'sun' : '');
    if (r.why) return say(`${r.why} — 콘티가 올라오면 미리 볼 수 있어요.`);
    if (req.query.kind === 'chg' && !r.prev) return say('이번 주일 메일을 아직 안 보냈어요. 먼저 보낸 뒤에 바뀐 곳이 생기면 여기서 볼 수 있어요.');
    if (req.query.kind === 'chg' && !r.changed) return say('보낸 뒤로 바뀐 곳이 없어요. 이대로면 토요일 오후 6시에 [변경] 메일은 안 가요.');
    const wait = r.state && !r.state.ready ? `<br><span style="color:#D6B97F">아직 자동으로는 안 나가요 — 콘티 준비 중${(r.state.missing || []).length ? ' (악보 없음: ' + esc(r.state.missing.join(', ')) + ')' : ''}</span>` : '';
    const bar = `<div style="font:14px/1.6 -apple-system,sans-serif;background:#122722;color:#F5F0E4;padding:12px 16px;"><b>메일 미리보기</b> · 받는 사람 ${esc(r.to)}<br>제목: ${esc(r.m.subject)}<br>첨부: ${esc(r.pkg.name)}.pdf (${r.pkg.pages}페이지)${wait}</div>`;
    res.set('Cache-Control', 'no-store').type('html').send(r.m.html.replace(/<body([^>]*)>/, '<body$1>' + bar));
  } catch (e) { console.error('[미디어팀 메일 미리보기 실패]', e && e.message); say('미리보기를 만들지 못했어요. 잠시 뒤 다시 해 주세요.'); }
});
router.post('/admin/media-mail/test', requireAdmin, async (req, res) => {
  const team = myTeam(req); let msg;
  try {
    const r = await require('../lib/mediaMail').preview(team, ''), to = String(req.member['이메일'] || '');
    if (r.why) msg = r.why;
    else {
      await mailer.send({ to, subject: '[시험] ' + r.m.subject, html: r.m.html, text: r.m.text, fromName: r.m.fromName, attachments: [{ filename: r.pkg.name + '.pdf', content: r.pkg.pdf }] });
      msg = `${to} 로 미디어팀 메일을 시험으로 보냈어요. 미디어팀에는 안 갔어요.`;
      await reminder.logSend(team, { kind: 'test', by: '시험 · ' + String(req.member['이름'] || ''), subject: '[시험] ' + r.m.subject, via: 'mail', pushed: 0, mailed: 1, failed: 0, to: [{ n: String(req.member['이름'] || to), p: 0, m: 1 }] });
    }
  } catch (e) { msg = '시험 메일 실패: ' + (e && e.message); }
  mmBack(req, res, msg);
});
router.post('/admin/media-mail/now', requireAdmin, async (req, res) => {
  const mm = require('../lib/mediaMail'), team = myTeam(req);
  if (!(await sheetsDb.findOne('찬양팀', '팀명', team))) return mmBack(req, res, '팀을 찾지 못했어요.');
  mm.sendAndTell(team, mm.nextSunday(), String(req.member['이름'] || '') + ' (관리 · 지금 보내기)', req.member['이메일'], '/admin#practice-mail');
  mmBack(req, res, '미디어팀에 보내는 중이에요 — 길면 1분쯤 걸려요. 다 보내면 알림이 오고 아래 「보낸 기록」에 남아요.');
});
router.post('/admin/media-mail/address', requireAdmin, async (req, res) => {
  const a = String((req.body || {}).addr || '').trim();
  let msg = '';
  if (/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(a)) { try { await reminder.setSetting('미디어메일주소', a, '미디어팀 메일 받는 주소'); msg = '미디어팀 메일 주소를 ' + a + ' 로 바꿨어요.'; } catch (e) { msg = '저장 실패: ' + e.message; } }
  else msg = '메일 주소가 올바르지 않아요.';
  spa.redirect(req, res, '/admin?rm=' + encodeURIComponent(msg) + '#practice-mail');
});
router.post('/admin/practice-mail/toggle', requireAdmin, async (req, res) => {
  try { await reminder.setEnabledKind((req.body || {}).kind === 'sun' ? 'sun' : 'prac', String((req.body || {}).to) === '1'); } catch (e) { console.error('[연습 안내 켜기/끄기 실패]', e.message); }
  spa.redirect(req, res, '/admin#practice-mail');
});
/** 외부 깨우기 — 미디어팀 메일 (금 13시 · 토 18시). 켜져 있고 · 콘티가 다 올라왔을 때만 실제로 보냄 */
router.all('/cron/media-mail', async (req, res) => {
  const key = String(process.env.CRON_KEY || '');
  if (!key || String(req.query.key || req.get('X-Cron-Key') || '') !== key) return res.status(403).json({ ok: false });
  const r = await require('../lib/mediaMail').ensure(), events = await require('../lib/eventMail').ensure();
  res.json({ ok: true, teams: r, events });
});
/** 외부 깨우기 — GitHub Actions 가 화 · 토 아침에 부름 (?key=CRON_KEY). 켜져 있고 · 그 요일 9시 이후 · 아직 안 보냈을 때만 실제로 보냄 */
router.all('/cron/practice-reminder', async (req, res) => {
  const key = String(process.env.CRON_KEY || '');
  if (!key || String(req.query.key || req.get('X-Cron-Key') || '') !== key) return res.status(403).json({ ok: false });
  const r = await reminder.ensure();
  res.json({ ok: true, ran: r.ran, why: r.why || '', teams: (r.teams || []).map((t) => ({ kind: t.kind, team: t.team, ran: t.ran, why: t.why, people: t.people, pushed: t.pushed, mailed: t.mailed, failed: t.failed })) });
});

router.post('/admin/guest-link', requireMember, async (req, res) => {
  const team = String((req.body || {}).team || '').trim();
  const t = team ? await sheetsDb.findOne('찬양팀', '팀명', team) : null;
  if (t) { try { await guestLink.regenerate(team); } catch (e) { console.error('[방송팀 링크 저장 실패]', e.message); } }
  spa.redirect(req, res, '/admin');
});

router.post('/admin/times', requireMember, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const t = team ? await sheetsDb.findOne('찬양팀', '팀명', team) : null;
  if (t) { try { await timeSettings.save(team, { worship: b.worship, rehearsal: b.rehearsal, practice: b.practice, place: b.place }); } catch (e) { console.error('[시간 설정 저장 실패]', e.message); } }
  spa.redirect(req, res, '/admin');
});

router.post('/admin/closing-hymn', requireMember, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const t = team ? await sheetsDb.findOne('찬양팀', '팀명', team) : null;
  if (t && String(b['제목'] || '').trim()) {
    try {
      const y = chYear(b), own = (await closingHymn.yearsSet(team)).includes(y), prev = own ? await closingHymn.get(team, y) : null;
      await closingHymn.save(team, { 제목: b['제목'], 팀: b['팀'], Key: b['Key'], BPM: b['BPM'], 송폼: b['송폼'], 유튜브: b['유튜브'], 비고: b['비고'] }, y);
      await reheadClosing(team, y);
      await require('./conti').syncClosingInfo(team, y, { prev });                         // 이미 들어가 있는 앞으로의 콘티 · 악보 머리말에도
    } catch (e) { console.error('[폐회송 저장 실패]', e.message); }
  }
  spa.redirect(req, res, `/admin?chy=${chYear(b)}#ad13-conti`);
});
/** 앞으로의 콘티에서 다르게 적힌 폐회송 정보를 모두 기본값으로 */
router.post('/admin/closing-hymn/apply', requireMember, async (req, res) => {
  const b = req.body || {}, team = String(b.team || '').trim();
  if (team && await sheetsDb.findOne('찬양팀', '팀명', team)) { try { await require('./conti').syncClosingInfo(team, chYear(b), { force: true }); } catch (e) { console.error('[폐회송 정보 맞추기 실패]', e.message); } }
  spa.redirect(req, res, `/admin?chy=${chYear(b)}#ad13-conti`);
});
/** 곡 정보를 고치면 관리에 올려 둔 기본 악보의 머리말도 새로 (원본을 보관한 것만) */
async function reheadClosing(team, year) {
  const def = await closingHymn.get(team, year), list = await closingHymn.getSheets(team, year, true); if (!def) return;
  const s = { kind: '폐회송', no: 1, title: def['제목'], team: def['팀'], key: def['Key'], bpm: def['BPM'], form: def['송폼'], note: '' }, sig = JSON.stringify(s); let n = 0;
  for (const f of list) {
    if (!f['원본'] || f['머리말'] === sig) continue;
    try {
      const buf = await require('../lib/fileBytes').get(f['원본']), pdf = buf && await pkgPdf.buildSongSheet(s, { buf, crop: f['자르기'] || '' }, sheetSearch.imagesToPdf);
      if (pdf) { f['링크'] = await driveStore.uploadPublic('악보', { buffer: pdf, mimetype: 'application/pdf', originalname: (f['제목'] || '악보') + '.pdf', size: pdf.length }); f['머리말'] = sig; n++; }
    } catch (e) { console.error('[폐회송 기본 악보 머리말 실패]', e.message); }
  }
  if (n) await closingHymn.setSheets(team, list, year);
}
router.post('/admin/closing-hymn/year/delete', requireMember, async (req, res) => {
  const b = req.body || {}, team = String(b.team || '').trim();
  if (team && await sheetsDb.findOne('찬양팀', '팀명', team)) { try { await closingHymn.removeYear(team, b.year); } catch (e) { console.error('[폐회송 연도 삭제 실패]', e.message); } }
  spa.redirect(req, res, '/admin#ad13-conti');
});

/** 폐회송 기본 악보에 "헤더 자동 추가" — 콘티의 한 곡 전용 악보 올리기와 같지만, 아직 그 주의 곡 줄이 없으니
 *  저장된 폐회송 기본값(제목 · 원곡팀 · Key · BPM · 송폼)으로 머리말을 답니다. */
/** 폼의 연도 — 없거나 이상하면 2026년(예전 화면 그대로) */
function chYear(b) { const y = Number((b || {}).year); return y >= closingHymn.BASE_YEAR && y < 2100 ? y : closingHymn.BASE_YEAR; }
async function headerizeClosingHymnFiles(req, team) {
  const files = (req.files || []).filter((f) => f && f.buffer && f.buffer.length);
  if (!files.length) return;
  const def = (await closingHymn.get(team, chYear(req.body))) || {};
  const s = { kind: '폐회송', no: 1, title: def['제목'] || '', team: def['팀'] || '', key: def['Key'] || '', bpm: def['BPM'] || '', form: def['송폼'] || '', note: '' };
  const crops = String((req.body || {}).crop || '').split('|');
  for (let i = 0; i < files.length; i++) {
    try {
      const pdf = await pkgPdf.buildSongSheet(s, { buf: files[i].buffer, crop: crops[i] || '' }, sheetSearch.imagesToPdf);
      // 원본은 비공개로 따로 보관 — 매주 콘티에 들어갈 때 그 주 곡 정보(제목 · Key · 송폼)로 머리말을 새로 달 수 있게
      if (pdf) { try { files[i].__src = await driveStore.uploadPrivate('악보원본', { buffer: files[i].buffer, mimetype: files[i].mimetype, originalname: files[i].originalname || '악보' }); files[i].__crop = crops[i] || ''; } catch (e) { console.error('[폐회송 악보 원본 보관 실패]', e.message); } }
      if (pdf) { files[i].buffer = pdf; files[i].mimetype = 'application/pdf'; files[i].originalname = String(files[i].originalname || '악보').replace(/\.[^.]*$/, '') + '.pdf'; files[i].size = pdf.length; }
    } catch (e) { console.error('[폐회송 악보 헤더 추가 실패]', files[i].originalname, e.message); }
  }
}

/** 폐회송 기본 악보 올리기 — 파일 · 링크 · 웹에서 찾은 이미지 모두 가능 (콘티의 "이 곡 악보 올리기"와 같은 방식).
 *  저장해 두면 매주 자동으로 만들어지는 폐회송 곡에 그대로 복사돼 붙습니다 (routes/conti.js 의 ensureClosingHymn). */
router.post('/admin/closing-hymn/sheet', requireMember, upload.array('파일', 12), async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const t = team ? await sheetsDb.findOne('찬양팀', '팀명', team) : null;
  if (t) {
    try {
      if (b.header !== '0') await headerizeClosingHymnFiles(req, team);                      // 언제나 악보 영역만 잘라 머리말을 닮
      const wf = await S().webSheetFile(b.url, b['제목']);
      if (wf) req.files = (req.files || []).concat([wf]);
      const typed = String(b['제목'] || '').trim();
      const files = (req.files || []).filter((f) => f && f.buffer && f.buffer.length);
      const jobs = [];
      for (const f of files) {
        try { jobs.push(Object.assign({ 제목: (files.length === 1 && typed) || S().titleFromFile(f.originalname) || typed || '악보', 링크: await driveStore.uploadPublic('악보', f) }, f.__src ? { 원본: f.__src, 자르기: f.__crop || '' } : {})); }
        catch (e) { console.error('[폐회송 악보 업로드 실패]', e.message); }
      }
      const link = String(b['링크'] || '').trim();
      if (!jobs.length && link) jobs.push({ 제목: typed || S().titleFromLink(link), 링크: link });
      const ins = insSheets.clean(b['악기']); if (ins) jobs.forEach((j) => { j['악기'] = ins; });
      if (jobs.length) { await closingHymn.addSheets(team, jobs, chYear(b)); await require('./conti').syncClosingSheets(team, chYear(b)); }
    } catch (e) { console.error('[폐회송 악보 저장 실패]', e.message); }
  }
  spa.redirect(req, res, '/admin#ad13-conti');
});

/** 폐회송(파송찬양) 참고 음원 MP3 — 녹음처럼 R2 에 올려 두고 그 해 기본값에 저장 → 매주 콘티 참고 음원으로 */
router.post('/admin/closing-hymn/audio', requireMember, require('../lib/recIngest').big.single('파일'), async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const t = team ? await sheetsDb.findOne('찬양팀', '팀명', team) : null;
  if (t) {
    try {
      const recIngest = require('../lib/recIngest');
      let link = String(b['링크'] || '').trim();
      if (req.file) link = await recIngest.store(req.file);
      const title = String(b['제목'] || '').trim() || (req.file ? String(req.file.originalname || '').replace(/\.[A-Za-z0-9]{2,5}$/, '').replace(/_+/g, ' ').trim().slice(0, 80) : '') || '참고 음원';
      if (link) {
        await closingHymn.addAudio(team, [{ 제목: title, 링크: link }], chYear(b));
        await require('./conti').backfillClosingAudio(team, chYear(b));
      }
    } catch (e) { console.error('[폐회송 MP3 저장 실패]', e.message); }
  }
  spa.redirect(req, res, '/admin#ad13-conti');
});
router.post('/admin/closing-hymn/audio/delete', requireMember, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  if (team) {
    try {
      const gone = await closingHymn.removeAudio(team, b.idx, chYear(b));
      if (gone && gone['링크']) {                       // 앞으로 올 주일에 자동으로 붙여 둔 것도 뺌 (지난 주일 기록은 그대로)
        const today = week.todayStr();
        const rows = (await sheetsDb.readAll('녹음', { fresh: true })).filter((r) => r['팀ID'] === team && r['구분'] === '참고' && String(r['링크']) === gone['링크']
          && String(r['올린사람'] || '') === '관리(폐회송 참고 음원)' && String(r['날짜'] || '') >= today);
        if (rows.length) await sheetsDb.deleteRows('녹음', rows.map((r) => r.__row));
      }
    } catch (e) { console.error('[폐회송 MP3 삭제 실패]', e.message); }
  }
  spa.redirect(req, res, '/admin#ad13-conti');
});

/** 올려 둔 폐회송 악보를 누가 볼지 바꿈 — 이미 만들어진 앞으로의 콘티에도 (파일 · 필기는 그대로) */
router.post('/admin/closing-hymn/sheet/ins', requireMember, async (req, res) => {
  const b = req.body || {}, team = String(b.team || '').trim();
  if (team) {
    try {
      const list = await closingHymn.getSheets(team, chYear(b), true), f = list[Number(b.idx)];
      if (f && f['링크'] === String(b['링크'] || '')) { f['악기'] = insSheets.clean(b['악기']); await closingHymn.setSheets(team, list, chYear(b)); await require('./conti').syncClosingSheets(team, chYear(b)); }
    } catch (e) { console.error('[폐회송 악보 악기 바꾸기 실패]', e.message); }
  }
  spa.redirect(req, res, `/admin?chy=${chYear(b)}#ad13-conti`);
});

router.post('/admin/closing-hymn/sheet/delete', requireMember, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  if (team) { try { await closingHymn.removeSheet(team, b.idx, chYear(b)); await require('./conti').syncClosingSheets(team, chYear(b)); } catch (e) { console.error('[폐회송 악보 삭제 실패]', e.message); } }
  spa.redirect(req, res, '/admin#ad13-conti');
});

/** 인쇄용 PDF 구글 드라이브 폴더 저장 — 링크에서 폴더 ID 를 꺼내 실제로 열어 보고(쓰기 권한 포함) 저장. 비우면 해제 */
router.post('/admin/pkg-drive', requireMember, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  const back = (q) => spa.redirect(req, res, '/admin?pd=' + encodeURIComponent(team) + q + '#pkg-drive');
  if (!team) return spa.redirect(req, res, '/admin');
  const link = String(b.link || '').trim();
  try {
    if (!link) { await pkgDrive.saveFolder(team, null); return back('&pdok=1'); }
    const id = pkgDrive.folderIdFrom(link);
    if (!id) return back('&pde=' + encodeURIComponent('구글 드라이브 폴더 링크를 붙여 넣어 주세요. (예: https://drive.google.com/drive/folders/…)'));
    const folder = await pkgDrive.checkFolder(id);
    await pkgDrive.saveFolder(team, folder);
    back('&pdok=1');
  } catch (e) { back('&pde=' + encodeURIComponent(e.message || '저장하지 못했어요.')); }
});

router.post('/admin/tagline', requireMember, async (req, res) => {
  const value = String((req.body || {})['태그라인'] || '').trim();
  const existing = await sheetsDb.findWhere('설정', (r) => r['키'] === '태그라인');
  const row = { '키': '태그라인', '값': value, '설명': '허브 바닥글에 보이는 한 줄 문구' };
  if (existing) await sheetsDb.updateRow('설정', existing.__row, row);
  else await sheetsDb.appendRow('설정', row);
  spa.redirect(req, res, '/admin');
});

router.post('/admin/teams', requireAdmin, async (req, res) => {
  const name = String((req.body || {})['팀명'] || '').trim();
  if (name) {
    const dup = await sheetsDb.findOne('찬양팀', '팀명', name);
    if (!dup) await sheetsDb.appendRow('찬양팀', { 'ID': 'T' + Date.now().toString(36), '팀명': name, '생성일': new Date().toISOString(), '활성여부': 'TRUE' });
  }
  spa.redirect(req, res, '/admin');
});

router.post('/admin/teams/toggle', requireAdmin, async (req, res) => {
  const b = req.body || {};
  const row = Number(b.__row);
  if (row) {
    const rows = await sheetsDb.readAll('찬양팀');
    const found = rows.find((r) => r.__row === row);
    if (found) await sheetsDb.updateRow('찬양팀', row, { ...found, '활성여부': b.to === 'TRUE' ? 'TRUE' : 'FALSE' });
  }
  spa.redirect(req, res, '/admin');
});

module.exports = router;
