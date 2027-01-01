/**
 * 라이브 악보 시작 — church-app 허브 화면의 openPractice() 자리.
 *  · callServer(이름, [인자], 성공, 실패) — church-app public/app.js 와 같은 약속 (POST /api/<이름> { args } → { ok, result | error })
 *  · YNTheme — 라이브 악보의 ☀️/🌙 단추가 이 앱의 화면 모드(ph.theme)에 저장되도록
 *  · 서버가 넣어 준 window.__LIVE__ 로 YNPractice.open(...) — 닫으면(✕ · Esc) 예배콘티로 돌아갑니다
 */
(function () {
  'use strict';
  var B = window.__LIVE__ || {};
  var doc = document, root = doc.documentElement;

  function asError(e, fallbackMsg) { return e instanceof Error && /[가-힣]/.test(e.message) ? e : new Error(fallbackMsg); }
  function callServer(name, args, onOk, onFail) {
    /* 오프라인 저장소(offline.js)가 있으면: 밀린 내 필기를 먼저 보내고, 인터넷이 끊겼을 때 마지막으로 받은 곡 · 필기를 대신 보여 줍니다 */
    var O = window.YNOff, pre = null;
    try { pre = O && O.before ? O.before(name, args) : null; } catch (e) { pre = null; }
    if (pre) pre.then(send, send); else send();
    function fail(e) { if (onFail) onFail(e); else if (window.console) console.error('[' + name + ']', e); }
    function send() {
      fetch('/api/' + encodeURIComponent(name), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ args: args || [] })
      }).then(function (res) {
        return res.text().then(function (t) {
          try { return JSON.parse(t); } catch (e) {
            if (res.status === 413) throw new Error('파일이 너무 큽니다. 더 작은 파일로 다시 시도해주세요.');
            throw new Error('서버가 응답하지 않습니다. 잠시 후 다시 시도해주세요. (' + res.status + ')');
          }
        });
      }).then(function (d) {
        if (d && d.ok) {
          try { if (O) { O.store(name, args, d.result); if (name === 'worshipAnnoSaveMine') O.clearSave(args); } } catch (e) {}
          if (onOk) onOk(d.result);
        } else fail(new Error((d && d.error) || '처리하지 못했습니다.'));
      }, function (e) {
        var net = false; try { net = !!(O && O.isNetworkError(e)); } catch (x) {}
        if (net && O) {                                                                  // 인터넷 문제일 때만 (서버가 거절한 것은 그대로 오류)
          if (name === 'worshipAnnoSaveMine') {                                          // 내 필기 → 기기에 보관, 연결되면 자동 저장
            O.queueSave(name, args).then(function (ok) { if (ok && onOk) onOk({ offline: true }); else fail(asError(e, '서버에 연결하지 못했습니다.')); });
            return;
          }
          O.fallback(name, args).then(function (hit) {
            if (hit && onOk) { try { window.__OFFLINE_AT__ = hit.at; } catch (x) {} onOk(hit.result); }
            else fail(asError(navigator.onLine === false ? new Error('인터넷 연결을 확인해주세요.') : e, '서버에 연결하지 못했습니다.'));
          });
          return;
        }
        fail(navigator.onLine === false ? new Error('인터넷 연결을 확인해주세요.') : asError(e, '서버에 연결하지 못했습니다.'));
      });
    }
  }
  callServer.pending = function () { return 0; };
  window.callServer = callServer;
  /* v12 — 라이브 악보 ⋯ 「악보 화질 보정」 이 부르는 통로 (routes/live.js /live/sheetfix*) */
  function sheetFixApi() {
    function post(path, body) {
      body.token = B.token;
      return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' })
        .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { if (!r.ok || !j || !j.ok) throw new Error((j && j.msg) || '처리하지 못했습니다. 잠시 뒤 다시 해 주세요.'); return j; }); });
    }
    function b64(u8) { var s = '', CH = 0x8000; for (var i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
    return {
      info: function (id) { return post('/live/sheetfix/info', { file: id }); },
      apply: function (id, bytes) { return post('/live/sheetfix', { file: id, pdf: b64(bytes) }); },
      revert: function (id) { return post('/live/sheetfix/revert', { file: id }); }
    };
  }

  function themeNow() { return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }
  function themeSet(t) {
    t = 'light';                                     // 어두운 화면은 없앰 — 늘 밝게
    root.setAttribute('data-theme', t);
    try { if (window.PHThemeMode) window.PHThemeMode.setManual(t); else localStorage.setItem('ph.theme', t); } catch (e) { /* 저장이 막힌 브라우저 */ }   // 직접 고른 것은 다음 전환 시각까지만
    var m = doc.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'light' ? '#EDF1F9' : '#0B1B3F');
    return t;
  }
  window.YNTheme = { get: themeNow, set: themeSet, toggle: function () { return themeSet(themeNow() === 'light' ? 'dark' : 'light'); }, isAuto: function () { return window.PHThemeMode ? window.PHThemeMode.auto() : false; }, auto: function () { if (window.PHThemeMode) window.PHThemeMode.setAuto(); } };

  function fallback(msg) {
    var box = doc.getElementById('lvFallback'); if (!box) return;
    box.style.display = '';
    box.innerHTML = '<p>' + String(msg).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }) + '</p><p><a href="' + (B.back || '/conti') + '">← 예배콘티로 돌아가기</a></p>';
  }

  /* 닫기(✕ · Esc) → 예배콘티로. 콘티가 뜰 때까지 보던 악보를 그대로 두고(안내 화면이 번쩍이지 않게), 콘티는 기기에 받아 둔 것을 바로 엶
     (주소의 _live=1 — public/sw.js 가 보관본을 먼저 주고, public/js/spa.js 가 뒤에서 새 내용으로 바꿈). 2초 넘게 안 넘어가면 그때 안내와 링크.
     location.replace — 닫은(빈) 라이브 악보 페이지를 방문 기록에 남기지 않습니다. */
  var closed = false;
  function backUrl() { return B.back || '/conti'; }
  function quickUrl() { var u = backUrl(); return /\/conti\?/.test(u) && u.indexOf('#') < 0 ? u + '&_live=1' : u; }
  function leave(view) {
    closed = true;
    var box = doc.getElementById('lvFallback'), url = backUrl();
    if (view) { view.style.pointerEvents = 'none'; view.setAttribute('aria-hidden', 'true'); }
    setTimeout(function () {
      if (view) view.remove();
      if (!box) return;
      box.style.display = '';
      box.innerHTML = '<p>예배콘티로 돌아가는 중…</p><p><a href="' + url.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }) + '">← 바로 가기</a></p>';
    }, 2000);
    setTimeout(function () {                                                          // 그래도 안 넘어가면 (느린 인터넷 · 서버 깨우는 중) 다시 시도 단추
      if (!box || !doc.body.contains(box)) return;
      var p = doc.createElement('p'), b = doc.createElement('button');
      b.type = 'button'; b.textContent = '다시 시도'; b.style.cssText = 'font:inherit;font-weight:700;padding:10px 18px;border-radius:12px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer';
      b.onclick = function () { location.replace(backUrl()); };
      p.appendChild(b); box.appendChild(p);
    }, 6000);
    try { location.replace(quickUrl()); } catch (e) { location.href = url; }
  }
  /** 돌아갈 콘티를 악보 보는 동안 미리 받아 둠 → 닫으면 바로 뜸 (서비스워커가 있을 때만 · 로그인 화면 등으로 넘어간 답은 버림) */
  function warmBack() {
    try {
      if (closed || quickUrl() === backUrl() || !window.caches || !navigator.serviceWorker || !navigator.serviceWorker.controller || navigator.onLine === false) return;
      var u = new URL(backUrl(), location.href).href;
      fetch(u, { credentials: 'same-origin' }).then(function (r) { if (r.status === 200 && !r.redirected) return caches.open('ph-pages-v1').then(function (c) { return c.put(u, r); }); }).catch(function () {});
    } catch (e) { /* 못 받아도 닫을 때 서버에서 */ }
  }
  /* 닫은 뒤 브라우저 기록(bfcache)으로 이 페이지가 다시 보이면 — 빈 화면 대신 콘티로 */
  window.addEventListener('pageshow', function (e) { if (closed || (e.persisted && window.YNPractice && !window.YNPractice.isOpen())) location.replace(backUrl()); });

  /** 주소의 ?sheet= · ?page= 를 따름 — 기기에 보관해 둔 화면(오프라인)은 주소와 상관없이 같은 HTML 이라 서버가 정한 시작 악보가 아닐 수 있음 */
  function urlStart() {
    var id = B.start, pg = B.startPage || 1;
    try {
      var q = new URLSearchParams(location.search), sh = q.get('sheet');
      if (sh && sh !== B.start && (B.sheets || []).some(function (x) { return x.id === sh; })) { id = sh; pg = Math.max(1, Math.min(999, parseInt(q.get('page'), 10) || 1)); }
    } catch (e) { /* 서버가 정한 값 그대로 */ }
    return { id: id, page: pg };
  }
  function boot() {
    if (!window.YNPractice) { fallback('라이브 악보 화면을 불러오지 못했습니다. 페이지를 새로고침해 주세요.'); return; }
    var api = window.YNPractice.open({
      token: B.token, room: B.room, me: B.me, sheets: B.sheets || [], songs: B.songs || [], start: urlStart().id, startPage: urlStart().page,
      canEdit: !B.ro, readOnly: !!B.ro, callServer: callServer, legacySplit: true, sheetFix: B.ro || B.guest ? null : sheetFixApi(), recs: B.recs || [], lineup: B.lineupPos || [], roomLabel: B.roomLabel || '',
      mySheets: B.ro || B.guest ? null : B.mySheets,
      onClose: leave, holdView: true
    });
    setTimeout(warmBack, 1500);
    try {                                                                              // 오프라인용 다운로드를 해 둔 기기라면, 빠진 것만 조용히 채움 (6시간에 한 번)
      if (window.YNOff && window.YNOff.dl.enabled() && B.back) {
        var bu = new URL(B.back, location.href);
        window.YNOff.dl.refill({ team: bu.searchParams.get('team') || '', date: bu.searchParams.get('date') || '', event: bu.searchParams.get('event') || '' });
      }
    } catch (e) { /* 오프라인 저장소가 없어도 화면은 그대로 */ }
    var box = doc.getElementById('lvFallback');
    if (api) { if (box) box.style.display = 'none'; }
    else fallback('열 수 있는 악보가 없습니다. 먼저 악보(PDF · 사진)를 올려주세요.');
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', boot); else boot();
}());
