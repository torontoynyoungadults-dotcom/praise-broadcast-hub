/**
 * 콘티 맨 위 — 「예배 | 연습」 (예배 = 서는 날 기준 · 연습 = 연습하는 날 기준으로 그날 콘티 모두) + 한 줄 날짜 띠 + 달력(누를 때만).
 *   가운데가 지금 보는 날, 양옆이 앞뒤 날짜. 주일과 주일 외 찬양이 날짜 순서대로 섞여 나오고, 작은 금색 점은 내가 서는 날.
 *   달력은 눌렀을 때 화면(public/js/conti14.js)이 그림 — 예배(연습) 있는 날만 누를 수 있음.
 */
const week = require('./weekUtil');
const ui = require('./uiIcons');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DOW = ['주일', '월', '화', '수', '목', '금', '토'];
const dowOf = (d) => new Date(d + 'T12:00:00').getDay();
const num = (d) => `${Number(d.slice(5, 7))}.${d.slice(8, 10)}`;
const ko = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const shortEv = (n) => { const t = String(n || '주일 외').trim(); return (t.length > 4 ? t.replace(/\s*예배$/, '') : t).slice(0, 6); };
/** 오늘부터 며칠 */
function away(date) {
  const n = Math.round((new Date(date + 'T12:00:00') - new Date(week.todayStr() + 'T12:00:00')) / 86400000);
  return n === 0 ? '오늘' : n === 1 ? '내일' : n > 0 ? `${n}일 뒤` : '';
}
const SPAN = 4;                                             // 앞뒤로 몇 개까지 (좁은 화면은 CSS 로 2개만)

/** o = { mode:'sun'|'prac', items:[{date,href,label,me,ev}], cur:번호, sub, me, sunHref, pracHref(없으면 단추 숨김), cal:{…}, calLink } */
function render(o) {
  const cells = [];
  for (let k = -SPAN; k <= SPAN; k++) {
    const x = o.items[o.cur + k];
    if (!x) { cells.push(`<span class="dh-d" data-k="${Math.abs(k)}"></span>`); continue; }
    const on = k === 0;
    cells.push(`<a class="dh-d${on ? ' on' : ''}${x.ev ? ' ev' : ''}${x.me ? ' me' : ''}" data-k="${Math.abs(k)}" href="${esc(x.href)}"${on ? ' aria-current="page"' : ''} aria-label="${esc(ko(x.date) + ' ' + (x.full || x.label) + (x.me ? ' · 내가 서는 날' : ''))}"><small>${esc(x.label)}</small><b>${num(x.date)}</b><i aria-hidden="true"></i></a>`);
  }
  return `<section class="v13-bigdate dh" aria-label="날짜 고르기">
    ${o.pracHref && o.sunHref ? `<div class="dh-mode"><a href="${esc(o.sunHref)}"${o.mode === 'sun' ? ' class="on" aria-current="page"' : ''}>예배</a><a href="${esc(o.pracHref)}"${o.mode === 'prac' ? ' class="on" aria-current="page"' : ''}>연습</a></div>` : ''}
    <div class="dh-strip">${cells.join('')}</div>
    <div class="dh-sub"><span></span><p>${esc(o.sub || '')}${o.me ? `${o.sub ? ' · ' : ''}나는 <b>${esc(o.me)}</b>` : ''}</p><button type="button" data-dh-cal aria-expanded="false" aria-label="달력에서 고르기" title="달력에서 고르기">${ui.icon('calendar')}</button></div>
  </section>
  <section class="dh-cal" data-dh-calbox data-cal="${esc(JSON.stringify(Object.assign({ cur: o.items[o.cur] ? o.items[o.cur].date : week.todayStr(), today: week.todayStr() }, o.cal || {})))}" hidden aria-label="달력">
    <div data-dh-calbody></div>${o.calLink ? `<p class="dh-callink"><a href="${esc(o.calLink)}">주일 외 예배 추가 · 관리</a></p>` : ''}
  </section>`;
}
module.exports = { render, away, ko, num, shortEv, dowOf, DOW };
