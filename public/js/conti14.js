/**
 * 콘티 화면 (2026-12) — ① 볼 때와 고칠 때 나누기(「콘티 고치기」) ② 날짜 띠의 달력 ③ 곡 줄의 연필 단추.
 *   고치기 상태는 <html class="cn-editing"> 하나로 — 고치는 것들(.c2-ed)은 CSS 가 숨기고 보임. 저장해서 화면이 바뀌어도 같은 콘티면 그대로 유지.
 */
(function () {
  if (window.__conti14) return; window.__conti14 = true;
  var root = document.documentElement, key = '';
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
  function card() { return $('[data-c2]'); }

  function setEdit(on) {
    root.classList.toggle('cn-editing', on);
    $$('[data-c2-edit]').forEach(function (b) { b.textContent = on ? '다 고쳤어요' : '콘티 고치기'; b.setAttribute('aria-pressed', String(on)); });
    $$('[data-c2] [data-cn-sortable]').forEach(function (box) { if (window.__cnReorder) window.__cnReorder[on ? 'enter' : 'leave'](box, true); });
    if (!on) $$('[data-c2] .cn-edit[open]').forEach(function (d) { d.open = false; });
  }
  function mount() {
    var c = card();
    if (!c) { key = ''; root.classList.remove('cn-editing'); return; }
    var k = c.getAttribute('data-c2');
    if (k !== key) { key = k; setEdit(false); } else setEdit(root.classList.contains('cn-editing'));
  }

  /* 달력 — 예배(연습) 있는 날만 누를 수 있음 · 내가 서는 날은 금색 */
  function pad(n) { return ('0' + n).slice(-2); }
  function drawCal(box) {
    var o = box.__o || (box.__o = JSON.parse(box.getAttribute('data-cal') || '{}')), mon = box.__m || (box.__m = o.cur.slice(0, 7));
    var y = +mon.slice(0, 4), m = +mon.slice(5, 7) - 1, first = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate(), h = '';
    var me = o.me || {}, ev = o.ev || {}, only = o.only || null;
    for (var i = 0; i < first; i++) h += '<span></span>';
    for (var d = 1; d <= n; d++) {
      var ds = mon + '-' + pad(d), sun = (first + d - 1) % 7 === 0, list = [];
      if (only) { if (only[ds]) list.push(only[ds]); }
      else { if (sun) list.push({ h: o.base + ds, n: '주일', me: me[ds] }); (ev[ds] || []).forEach(function (e) { list.push(e); }); }
      if (!list.length) { h += '<span' + (ds === o.today ? ' class="t"' : '') + '>' + d + '</span>'; continue; }
      var x = list[0], mine = list.some(function (q) { return q.me; }), extra = list.length > 1 ? list[1] : null;
      h += '<a href="' + x.h.replace(/"/g, '&quot;') + '" class="' + (ds === o.cur ? 'on' : '') + (mine ? ' me' : '') + '"' + (ds === o.cur ? ' aria-current="date"' : '') + ' aria-label="' + (m + 1) + '월 ' + d + '일 ' + (x.n || '') + '">' + d + '</a>';
      if (extra) box.__extra = (box.__extra || '') + '<a href="' + extra.h.replace(/"/g, '&quot;') + '">' + (m + 1) + '월 ' + d + '일 ' + extra.n + '</a>';
    }
    var arrow = function (dir, lab, p) { return '<button type="button" data-dh-mon="' + dir + '" aria-label="' + lab + '"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="' + p + '"/></svg></button>'; };
    $('[data-dh-calbody]', box).innerHTML = '<div class="dh-calh">' + arrow(-1, '이전 달', 'M14.5 5.5L8 12l6.5 6.5') + '<b>' + (y !== +o.today.slice(0, 4) ? y + '년 ' : '') + (m + 1) + '월</b>' + arrow(1, '다음 달', 'M9.5 5.5L16 12l-6.5 6.5') + '</div>' +
      '<div class="dh-calg dh-dow"><span>주일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div><div class="dh-calg">' + h + '</div>' +
      (box.__extra ? '<p class="dh-extra">' + box.__extra + '</p>' : '') +
      '<p class="dh-lg"><span><i class="me"></i>내가 서는 날</span><span><i></i>' + (only ? '연습' : '예배') + ' 있는 날</span></p>';
    box.__extra = '';
  }

  document.addEventListener('click', function (e) {
    var t = e.target; if (!t || !t.closest) return; var b;
    if ((b = t.closest('[data-c2-edit]'))) { setEdit(!root.classList.contains('cn-editing')); return; }
    if ((b = t.closest('[data-c2-pen]'))) {
      var det = $('.cn-edit', b.closest('.cn-song')); if (det) { det.open = !det.open; b.setAttribute('aria-expanded', String(det.open)); if (det.open) det.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
      return;
    }
    if ((b = t.closest('[data-dh-cal]'))) {
      var box = $('[data-dh-calbox]'); if (!box) return;
      box.hidden = !box.hidden; b.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) { box.__m = ''; drawCal(box); } return;
    }
    if ((b = t.closest('[data-dh-mon]'))) {
      var bx = b.closest('[data-dh-calbox]'), p = bx.__m.split('-'), x = new Date(+p[0], +p[1] - 1 + (+b.getAttribute('data-dh-mon')), 1);
      bx.__m = x.getFullYear() + '-' + pad(x.getMonth() + 1); drawCal(bx); return;
    }
  });
  /* 주일 외 예배 추가 · 고치기 (routes/events.js) — 예배 날짜를 고르면 연습 날짜를 그 4주 전 ~ 당일로 제한 · 「따로 연습하지 않아요」 면 칸을 잠금 */
  /* 시간 고르기 (lib/timeSettings.js pick) — 「안 정함」 이면 분 칸을 잠금 */
  document.addEventListener('change', function (e) {
    var w = e.target.closest ? e.target.closest('[data-tpick]') : null; if (!w) return;
    var s = w.querySelectorAll('select'); if (e.target === s[0]) s[1].disabled = !s[0].value;
  });
  document.addEventListener('change', function (e) {
    var f = e.target.closest ? e.target.closest('[data-ev-form]') : null; if (!f) return;
    var day = f.elements['날짜'], pd = f.elements['연습날짜'], memo = f.elements['연습장소'], th = f.elements['연습시간_h'], tm = f.elements['연습시간_m'], none = f.elements['연습없음'];
    if (e.target === none) { pd.disabled = memo.disabled = th.disabled = none.checked; tm.disabled = none.checked || !th.value; return; }
    if (e.target === day && /^\d{4}-\d{2}-\d{2}$/.test(day.value)) { var d = new Date(day.value + 'T12:00:00Z'); pd.max = day.value; d.setUTCDate(d.getUTCDate() - 28); pd.min = d.toISOString().slice(0, 10); }
  });
  document.addEventListener('ph:content-updated', mount);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
