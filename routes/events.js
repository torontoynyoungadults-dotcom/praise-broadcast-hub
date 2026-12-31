/**
 * 행사 — "주일 외 서는 날"(성탄절 · 송구영신예배 · 특별새벽기도 · 부흥회 · 철야기도회 등)을
 * 예배콘티 화면에서 분리해 독립된 메뉴로 둔 화면입니다(church-app 청년부 앱의 "행사" 탭과 같은 역할).
 * 저장 형식·데이터(주일 외 찬양 시트)는 그대로이고, 보여주는 위치만 바뀌었습니다.
 */
const express = require('express');
const sheetsDb = require('../lib/sheetsDb');
const pageShell = require('../lib/pageShell');
const teamContext = require('../lib/teamContext');
const week = require('../lib/weekUtil');
const spa = require('../lib/spa');

const ui = require('../lib/uiIcons');
const router = express.Router();
const esc = pageShell.esc;

const SPECIAL_SERVICE_SUGGESTIONS = ['성탄절 예배', '송구영신예배', '특별새벽기도', '부흥회', '철야기도회'];

async function requireTeam(req, res, next) {
  if (!req.session) return res.redirect('/');
  const ctx = await teamContext.resolve(req);
  if (!ctx) return res.redirect('/logout');
  if (!ctx.teams.length) {
    return spa.send(req, res,
      `${pageShell.hubNav('events', '')}<div class="ph-card"><p class="ph-sub">아직 소속된 찬양팀이 없어요. 관리자에게 문의해주세요.</p><a class="ph-btn" href="/">← 허브로</a></div>`,
      { title: '주일 외 찬양' },
    );
  }
  req.ctx = ctx;
  next();
}

function backTo(req, res, team) {
  spa.redirect(req, res, `/events?team=${encodeURIComponent(team)}`);
}

async function specialServices(team) {
  const rows = await sheetsDb.readAll('특별예배');
  return rows.filter((r) => r['팀ID'] === team).sort((a, b) => a['날짜'].localeCompare(b['날짜']));
}

const timeSettings = require('../lib/timeSettings');
const prac = require('../lib/practice');
const tsub = (s) => { const a = []; if (s['예배시간']) a.push('예배 ' + timeSettings.fmt(s['예배시간'])); if (s['리허설시간']) a.push('당일 리허설 ' + timeSettings.fmt(s['리허설시간'])); return a.length ? ' · ' + esc(a.join(' · ')) : ''; };

/** 추가 · 고치기 칸 — s: 고칠 예배(없으면 새로), p: 지금 연습일(lib/practice.js practiceFor). 연습일은 스케줄표에서 바꾸는 것과 같은 곳('연습일정')에 저장 */
function eventForm(team, s, p) {
  const w = s ? prac.windowOf(s['날짜']) : null, set = p && !p.none && !p.unset && p.date;
  const tp = (label, input) => `<div class="tf"><span aria-hidden="true">${label}</span>${input}</div>`, note = timeSettings.splitNote(set ? p.note : '');
  const f = (label, input, cls) => `<label class="${cls || ''}"><span>${label}</span>${input}</label>`;
  return `<form method="post" action="/events/add" class="e14-form" data-ev-form>
        ${s ? `<input type="hidden" name="__row" value="${s.__row}">` : ''}<input type="hidden" name="team" value="${esc(team)}"><input type="hidden" name="연습칸" value="1">
        ${f('예배 이름', `<input type="text" name="이름" list="ph-special-suggest" value="${esc(s ? s['이름'] : '')}" placeholder="예: 성탄절 예배" maxlength="40" required>`, 'w')}
        ${f('예배 날짜', `<input type="date" name="날짜" value="${esc(s ? s['날짜'] : '')}" required>`)}
        ${tp('예배 시간', timeSettings.pick('예배시간', s && s['예배시간'], { label: '예배 시간' }))}
        ${tp('당일 리허설 시간', timeSettings.pick('리허설시간', s && s['리허설시간'], { label: '당일 리허설 시간' }))}
        <p class="tn">여기서 고른 시간이 캘린더와 안내 메일에 그대로 들어가요. 예배 시간을 안 정하면 캘린더에는 하루 종일 일정으로 들어가요.</p>
        <fieldset><legend>연습</legend>
          ${f('연습 날짜', `<input type="date" name="연습날짜" value="${esc(set ? p.date : '')}"${w ? ` min="${w[0]}" max="${w[1]}"` : ''}${p && p.none ? ' disabled' : ''}>`)}
          ${tp('연습 시간', timeSettings.pick('연습시간', note.time, { label: '연습 시간', disabled: p && p.none }))}
          ${f('연습 장소', `<input type="text" name="연습장소" value="${esc(note.place)}" placeholder="예: 본당" maxlength="40"${p && p.none ? ' disabled' : ''}>`)}
          <label class="ck"><input type="checkbox" name="연습없음" value="1"${p && p.none ? ' checked' : ''}><span>따로 연습하지 않아요</span></label>
          <p>아직 모르면 비워 두세요. 「연습 미정」으로 보이고 나중에 정할 수 있어요. 예배 당일부터 4주 전까지 고를 수 있어요.</p>
        </fieldset>
        <button class="ph-btn pri" type="submit">${s ? '저장' : '추가'}</button>
      </form>`;
}

function eventItem(s, team, isAdmin, p) {
  return `<div class="ph-list-item">
    <div class="ph-li-main">
      <a class="ph-li-link strong" href="/conti?team=${encodeURIComponent(team)}&event=${encodeURIComponent(s['ID'])}">${esc(s['이름'])} 콘티 보기 →</a>
      <div class="ph-li-sub">${esc(week.labelKo(s['날짜']))}${tsub(s)}</div>
    </div>
    ${isAdmin ? `<details class="ph-row-edit">
      <summary>예배 · 연습 날짜 고치기</summary>
      ${eventForm(team, s, p)}
      <form method="post" action="/events/delete" onsubmit="return confirm('${esc(s['이름'])}(${esc(s['날짜'])}) 표시를 지울까요? (콘티 내용 자체는 안 지워져요)')">
        <input type="hidden" name="__row" value="${s.__row}"><input type="hidden" name="team" value="${esc(team)}">
        <button class="ph-row-del" type="submit" style="width:100%;" title="삭제">${ui.icon('close')} 이 주일 외 찬양 삭제</button>
      </form>
    </details>` : ''}
  </div>`;
}

router.get('/events', requireTeam, async (req, res) => {
  const ctx = req.ctx;
  const team = ctx.current;
  const today = week.todayStr();
  const list = await specialServices(team);
  const upcoming = list.filter((s) => s['날짜'] >= today);
  const past = list.filter((s) => s['날짜'] < today);

  const addForm = ctx.isAdmin ? `
    <details class="ph-add">
      <summary>+ 주일 외 서는 날 추가 (성탄절 · 송구영신예배 등)</summary>
      ${eventForm(team)}
    </details>` : '';
  const suggest = `<datalist id="ph-special-suggest">${SPECIAL_SERVICE_SUGGESTIONS.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>`;
  const warn = req.query.prac === 'no' ? '<p class="e14-warn" role="alert">예배는 저장했지만 연습 날짜는 저장하지 못했어요. 예배 당일부터 4주 전 사이의 날짜로 다시 골라 주세요.</p>' : '';

  // V13 — 시안(Events): 위 흑녹 제목, 다가오는 예배는 카드(요일 · 날짜 · 이름 · 연습 · D-day · 편성/미정/콘티 곡 · 서는 사람), 지난 예배는 한 줄
  const [assignAll, songsAll, pracAll] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('연습일정')]);
  const { POSITION_ROWS, canonicalPosition } = require('../lib/positions');
  const POS = [].concat(...POSITION_ROWS).filter((p) => !['음향', 'PPT', '방송총괄'].includes(p));
  const SH = { 인도자: '인도', 남성싱어: '남싱', 여성싱어: '여싱', 어쿠기타: '어쿠' };
  const pracRows = pracAll.filter((r) => r['팀ID'] === team);
  const DOWF = ['주일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  const dot = (d) => `${d.slice(5, 7)}.${d.slice(8, 10)}`;
  const md = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
  const card = (ev) => {
    const id = ev['ID'], d = ev['날짜'], dd = new Date(d + 'T12:00:00');
    const A = assignAll.filter((r) => r['팀ID'] === team && r['행사ID'] === id);
    const byP = {}; A.forEach((r) => { const p = canonicalPosition(String(r['포지션'] || '').trim()); (byP[p] = byP[p] || []).push(String(r['이름'] || '').trim()); });
    const filled = POS.filter((p) => (byP[p] || []).length), empty = POS.filter((p) => !(byP[p] || []).length);
    const nSongs = songsAll.filter((r) => r['팀ID'] === team && r['행사ID'] === id && r['구분'] !== '폐회송').length;
    const p = prac.practiceFor('ev-' + id, d, pracRows, '');
    const pTxt = p.none ? '연습 없음' : p.unset || !p.date ? '연습 미정' : `연습 ${md(p.date)} ${'일월화수목금토'[new Date(p.date + 'T12:00:00').getDay()]}${p.note ? ' ' + p.note : ''}`;
    const dday = Math.round((dd - new Date(today + 'T12:00:00')) / 86400000);
    const href = `/conti?team=${encodeURIComponent(team)}&event=${encodeURIComponent(id)}`;
    return `<article class="e13" aria-label="${esc(ev['이름'])}">
      <div class="e13-h"><div class="e13-d"><small>${DOWF[dd.getDay()]}</small><b>${dot(d)}</b></div>
        <div class="e13-n"><b>${esc(ev['이름'])}</b><small>${esc(pTxt)}${tsub(ev)}</small></div><span class="e13-dd">${dday === 0 ? 'D-day' : 'D-' + dday}</span></div>
      <div class="e13-b">
        <div class="e13-cnt"><div><b>${filled.length}</b>편성됨</div><div class="t"><b>${empty.length}</b>미정</div><div><b>${nSongs}</b>콘티 곡</div></div>
        <p class="e13-who">${filled.map((k) => `${esc(SH[k] || k)} ${esc(byP[k].join(' · '))}`).join(' · ') || '아직 편성이 없어요'}${empty.length ? `<br><span>${esc(empty.map((k) => SH[k] || k).join(' · '))} 미정</span>` : ''}</p>
        <div class="e13-acts"><a href="${href}">콘티 열기</a><a href="/schedule?team=${encodeURIComponent(team)}">스케줄표에서 편성</a></div>
        ${ctx.isAdmin ? eventItem(ev, team, true, p).replace(/^[\s\S]*?(<details class="ph-row-edit">)/, '<div class="e13-edit">$1').replace(/<\/div>\s*$/, '</div>') : ''}
      </div></article>`;
  };
  const content = `
  ${pageShell.hubNav('events', team)}
  ${pageShell.hero({ barOnly: true })}
  <section class="e13-top"><h1>주일 외 찬양</h1><p>성탄절, 송구영신, 특별새벽기도회처럼 주일이 아닌 예배예요. 편성 · 콘티 · 악보 · 녹음은 주일과 똑같이 준비해요.</p></section>
  ${teamContext.teamSwitcher(ctx, { keep: {} }) ? `<div class="ph-card">${teamContext.teamSwitcher(ctx, { keep: {} })}</div>` : ''}
  <section class="e13-sec" aria-labelledby="e13-up"><div class="v13-sechead"><h2 class="ph-h2" id="e13-up">다가오는 예배</h2></div>${warn}${ctx.isAdmin ? suggest : ''}
    ${upcoming.length ? upcoming.map(card).join('') : '<p class="ph-sub">아직 등록된 날이 없어요. 성탄절 · 송구영신예배 · 특별새벽기도 · 부흥회 · 철야기도회 등을 추가해 두세요.</p>'}
    ${addForm.replace('<details class="ph-add">', '<details class="ph-add e13-add">').replace('+ 주일 외 서는 날 추가 (성탄절 · 송구영신예배 등)', '+ 주일 외 예배 추가')}
    ${ctx.isAdmin ? '<p class="e13-note">추가하면 스케줄표에도 같은 날이 생기고, 연습 날짜도 함께 보여요.</p>' : ''}
  </section>
  ${past.length ? `<section class="e13-sec" aria-labelledby="e13-past"><div class="v13-sechead"><h2 class="ph-h2" id="e13-past">지난 예배</h2><span class="e13-pc">${past.length}회</span></div>
    <div class="e13-past">${past.slice().reverse().map((ev) => `<a href="/conti?team=${encodeURIComponent(team)}&event=${encodeURIComponent(ev['ID'])}"><span class="d">${dot(ev['날짜'])}</span><span class="n">${esc(ev['이름'])}</span><span class="y">${ev['날짜'].slice(0, 4)} · ${'일월화수목금토'[new Date(ev['날짜'] + 'T12:00:00').getDay()]}</span></a>`).join('')}</div>
  </section>` : ''}
  `;
  spa.send(req, res, content, { title: `${team} 주일 외 찬양` });
});

/** 연습 날짜 저장 — 바뀐 것이 있을 때만 (스케줄표의 연습일 바꾸기와 같은 함수라 변경 기록도 남음). 못 저장하면 false */
async function savePractice(ctx, team, id, date, b) {
  const key = 'ev-' + id, d = String(b['연습날짜'] || '').trim(), split = b['연습시간_h'] !== undefined || b['연습장소'] !== undefined;
  let note = (split ? timeSettings.joinNote(timeSettings.from(b, '연습시간'), b['연습장소']) : String(b['연습메모'] || '')).trim().slice(0, 60);
  const now = prac.practiceFor(key, date, (await sheetsDb.readAll('연습일정', { fresh: true })).filter((r) => r['팀ID'] === team), '');
  if (split) { const o = timeSettings.splitNote(now.note); if (timeSettings.joinNote(o.time, o.place) === note) note = now.note; }      // 안 바꿨으면 적어 둔 글 그대로
  const want = b['연습없음'] ? { mode: 'none' } : d ? { mode: 'set', date: d, note } : { mode: 'reset' };
  if (want.mode === 'none' ? now.none : want.mode === 'set' ? now.date === d && !now.none && now.note === note : now.auto || (now.unset && !now.none)) return true;
  try { await require('../lib/hubApi').FNS.worshipPracticeSet({ team, name: String(ctx.member['이름'] || ''), canEdit: true, admin: true }, key, want); return true; }
  catch (e) { console.error('[주일 외 예배 연습일]', e && e.message); return false; }
}

router.post('/events/add', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim();
  if (!req.ctx.isAdmin) return backTo(req, res, team);
  const date = week.normalizeDate(b['날짜']);
  const name = String(b['이름'] || '').trim();
  const editRow = Number(b.__row) || 0;
  const wt = timeSettings.from(b, '예배시간'), rt = timeSettings.from(b, '리허설시간');
  let id = '', pracOk = true;
  if (date && name && req.ctx.teams.includes(team)) {
    if (editRow) {
      // 기존 행사 수정 — 날짜라도 다른 행사와 같아질 수 있으므로 덮어쓰기(upsert)는 하지 않고 이 행만 바꿉니다.
      const rows = await sheetsDb.readAll('특별예배');
      const existing = rows.find((r) => r.__row === editRow && r['팀ID'] === team);
      if (existing) id = String(existing['ID']);
      if (existing) await sheetsDb.updateRow('특별예배', editRow, { ...existing, '날짜': date, '이름': name, '예배시간': wt, '리허설시간': rt });
    } else {
      // 새 행사 추가 — 같은 날짜에 주일예배와 행사가, 또는 행사가 여러 개 겹칠 수 있으므로 항상 새 행으로 추가합니다.
      id = 'S' + Date.now().toString(36);
      await sheetsDb.appendRow('특별예배', { 'ID': id, '팀ID': team, '날짜': date, '이름': name, '등록시각': new Date().toISOString(), '예배시간': wt, '리허설시간': rt });
    }
    if (id && b['연습칸']) pracOk = await savePractice(req.ctx, team, id, date, b);
  }
  if (!pracOk) return spa.redirect(req, res, `/events?team=${encodeURIComponent(team)}&prac=no`);
  backTo(req, res, team);
});

router.post('/events/delete', requireTeam, async (req, res) => {
  const b = req.body || {};
  const team = String(b.team || '').trim() || req.ctx.current;
  if (req.ctx.isAdmin) {
    let row = Number(b.__row);
    // 스케줄 화면에서 지울 때는 행사 ID 로 (줄 번호를 모름)
    if (!row && b.id) { const r = (await sheetsDb.readAll('특별예배', { fresh: true })).find((x) => x['팀ID'] === team && String(x['ID']) === String(b.id)); row = r ? r.__row : 0; }
    if (row) { try { await sheetsDb.deleteRow('특별예배', row); } catch (e) { console.error('[주일 외 찬양 삭제 실패]', e.message); } }
  }
  const back = String(b.back || '');
  if (/^\/schedule(\?[^\s<>"]*)?$/.test(back)) return spa.redirect(req, res, back);
  backTo(req, res, team);
});

module.exports = router;
