/**
 * 유튜브 연습 플레이어 (2026-12) — 앱 안에서 영상을 보면서 연습. 콘티 · 연습 · 홈이 같이 씀.
 *   · 곡 줄의 ▶ ([data-cn-playat])            → 그 곡 바로 아래 칸([data-yp-host])에서 그 곡만
 *   · 더 보기의 「유튜브 연습 · 송폼 태그」([data-yp-all]) → 도구 아래 칸에서 콘티 전체를 순서대로 이어서
 *   · 곡 줄의 ▶ — MP3만 있는 곡 ([data-yp-audio] · 유튜브도 있으면 플레이어 안에서 바꿈 data-yp-mp3)       → 올려 둔 참고 음원(MP3)을 같은 도구로 (영상 대신 재생 막대 · 키 바꿔 듣기). 여러 개면 목록에서 고름
 *   · 도구: 재생 · 10초 앞뒤 · 빠르기(0.5~1.5배, 음높이 그대로) · 송폼 구간 이동 · 구간 반복 · A–B 반복 · 한 곡 반복 · 송폼 태그 달기(팀 공유, public/worship/ytform.js)
 *   · 한 번에 하나만 열림 — 다른 곡을 열면 앞의 것은 닫힘. 화면이 바뀌면 저절로 정리.
 */
(function () {
  if (window.YNYtPrac) return;
  var FORM_SRC = (document.currentScript && document.currentScript.getAttribute('data-form')) || '/worship/ytform.js';
  var RATES = [0.5, 0.75, 1, 1.25, 1.5], MIN_AB = 0.5, open = null, rate = 1;
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmt(s) { s = Math.max(0, +s || 0); var m = Math.floor(s / 60), x = Math.floor(s - m * 60); return m + ':' + (x < 10 ? '0' : '') + x; }
  function ic(d, fill) { return '<svg width="24" height="24" viewBox="0 0 24 24" fill="' + (fill ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="' + (fill ? 0 : 1.7) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; }
  var I = {
    play: ic('<path d="M7.5 4.8v14.4L19 12z"/>', true), pause: ic('<path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/>', true),
    prev: ic('<path d="M18 6v12l-8.5-6zM6.5 6v12"/>'), next: ic('<path d="M6 6v12l8.5-6zM17.5 6v12"/>'),
    back: ic('<path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4.5 4.5v4h4"/>'), fwd: ic('<path d="M19.5 12a7.5 7.5 0 1 1-2.4-5.5M19.5 4.5v4h-4"/>'),
    one: ic('<path d="M5 11V9.5A2.5 2.5 0 0 1 7.5 7H18M15.5 4.5L18 7l-2.5 2.5M19 13v1.5a2.5 2.5 0 0 1-2.5 2.5H6M8.5 19.5L6 17l2.5-2.5"/>'),
    x: ic('<path d="M6 6l12 12M18 6L6 18"/>')
  };

  var apiQ = null;
  function loadApi(cb) {                                                     // 유튜브 IFrame API — 한 번만 불러옴
    if (window.YT && window.YT.Player) return cb(true);
    if (apiQ) return apiQ.push(cb);
    apiQ = [cb];
    var done = function (ok) { var q = apiQ || []; apiQ = null; q.forEach(function (f) { try { f(ok); } catch (e) {} }); }, prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () { try { if (prev) prev(); } catch (e) {} done(true); };
    var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; s.onerror = function () { s.remove(); done(false); }; document.head.appendChild(s);
  }
  function loadForm(cb) {
    if (window.YNYtForm) return cb();
    var s = document.createElement('script'); s.src = FORM_SRC; s.onload = cb; s.onerror = function () { /* 태그 없이도 재생은 그대로 */ }; document.head.appendChild(s);
  }

  /** MP3 — 유튜브 플레이어와 같은 이름의 함수로 감싼 <audio> (아래 start 가 둘을 똑같이 다룸) */
  function Mp3(slot, opt) {
    var au = document.createElement('audio'), ev = opt.events, bar = document.createElement('div'), drag = false, ended = false;
    au.preload = 'metadata'; try { au.preservesPitch = au.webkitPreservesPitch = true; } catch (e) {}
    bar.className = 'yp-bar'; bar.innerHTML = '<input type="range" min="0" max="1000" value="0" step="1" aria-label="재생 위치"><span>0:00</span><span>–</span>';
    slot.replaceWith(bar); bar.appendChild(au);
    var r = bar.querySelector('input'), l = bar.querySelectorAll('span');
    function dur() { return isFinite(au.duration) && au.duration > 0 ? au.duration : 0; }
    function draw() { var d = dur(), t = drag ? r.value / 1000 * d : au.currentTime; if (!drag) r.value = d ? Math.round(t / d * 1000) : 0; r.style.setProperty('--p', (r.value / 10) + '%'); l[0].textContent = fmt(t); l[1].textContent = d ? fmt(d) : '–'; r.setAttribute('aria-valuetext', fmt(t)); }
    r.addEventListener('input', function () { drag = true; draw(); });
    r.addEventListener('change', function () { drag = false; if (dur()) au.currentTime = r.value / 1000 * dur(); draw(); });
    ['timeupdate', 'loadedmetadata', 'durationchange', 'seeked'].forEach(function (n) { au.addEventListener(n, draw); });
    au.addEventListener('play', function () { ended = false; ev.onStateChange({ data: 1 }); }); au.addEventListener('pause', function () { if (!au.ended) ev.onStateChange({ data: 2 }); });
    au.addEventListener('ended', function () { ended = true; ev.onStateChange({ data: 0 }); }); au.addEventListener('error', function () { if (au.getAttribute('src')) ev.onError({}); });
    function play() { var p = au.play(); if (p && p.catch) p.catch(function () {}); }
    this.getCurrentTime = function () { return au.currentTime; }; this.getDuration = dur; this.seekTo = function (t) { au.currentTime = dur() ? Math.min(t, dur()) : t; };
    this.playVideo = play; this.pauseVideo = function () { au.pause(); }; this.getPlayerState = function () { return ended ? 0 : au.paused ? 2 : 1; };
    this.setPlaybackRate = function (x) { au.defaultPlaybackRate = au.playbackRate = x; }; this.getPlaybackRate = function () { return au.playbackRate; };
    this.loadVideoById = function (src) { au.src = src; au.load(); play(); }; this.destroy = function () { au.pause(); au.removeAttribute('src'); au.load(); };
    au.src = opt.videoId; play();
  }

  /** o = { items:[{ id, t:제목, f:송폼, n:번호, k:구분, key, bpm }], at:처음 곡, team, all:이어 듣기 } */
  function start(host, o, btn) {
    stop();
    [].forEach.call(document.querySelectorAll('audio'), function (m) { if (!m.paused) m.pause(); });      // 다른 녹음이 나오고 있으면 멈춤
    var items = o.items, mp3 = !!o.mp3, cur = o.at || 0, team = o.team || '', dead = false, player = null, ready = false, form = null, bad = {}, sent = {}, A = null, B = null, one = false;
    var tr = mp3 ? items : o.alt ? o.alt.items : [], many = tr.length > 1;              // MP3 가 둘 이상(원곡 · Inst)이면 트랙을 재생 단추 바로 아래에 모두 보여 줌
    host.hidden = false; if (btn) btn.setAttribute('aria-expanded', 'true');
    host.innerHTML = '<div class="yp-top"><b class="yp-t" data-yp-now></b><span class="yp-k" data-yp-key></span><button type="button" class="yp-x" data-yp="close" aria-label="플레이어 닫기">' + I.x + '</button></div>' +
      (mp3 ? '<div data-yp-slot></div>' : '<div class="yp-video"><div data-yp-slot></div></div>') + '<p class="yp-msg" data-yp-msg role="status" hidden></p>' +
      '<div class="yp-ctl">' + (o.all ? '<button type="button" data-yp="prev" aria-label="이전 곡">' + I.prev + '</button>' : '') +
        '<button type="button" data-yp="back" aria-label="10초 뒤로">' + I.back + '<small>10</small></button><button type="button" class="yp-play" data-yp="play" aria-label="재생">' + I.play + '</button><button type="button" data-yp="fwd" aria-label="10초 앞으로">' + I.fwd + '<small>10</small></button>' +
        (o.all ? '<button type="button" data-yp="next" aria-label="다음 곡">' + I.next + '</button>' : '') + '</div>' +
      (many ? '<ol class="yp-list yp-tracks" aria-label="트랙">' + (o.alt ? '<li><button type="button" data-yp="' + (mp3 ? 'alt' : '') + '" class="' + (mp3 ? '' : 'on') + '"><span>▶</span><b>유튜브 영상</b><em>' + (mp3 ? '' : '지금') + '</em></button></li>' : '') +
        tr.map(function (it, i) { return '<li><button type="button" ' + (mp3 ? 'data-yp-i' : 'data-yp-tr') + '="' + i + '"><span>' + (i + 1) + '</span><b>' + esc(it.t) + '</b><em></em></button></li>'; }).join('') + '</ol>' : '') +
      (o.alt && !many ? '<div class="yp-row"><span>듣기</span><div class="yp-seg" role="group" aria-label="듣기"><button type="button" data-yp="' + (mp3 ? 'alt' : '') + '" class="' + (mp3 ? '' : 'on') + '" aria-pressed="' + !mp3 + '">유튜브</button><button type="button" data-yp="' + (mp3 ? '' : 'alt') + '" class="' + (mp3 ? 'on' : '') + '" aria-pressed="' + mp3 + '">MP3</button></div></div>' : '') +
      '<div class="yp-row"><span>빠르기</span><div class="yp-seg" role="group" aria-label="빠르기">' + RATES.map(function (r) { return '<button type="button" data-yp-rate="' + r + '">' + (r === 1 ? '원래' : r + '배') + '</button>'; }).join('') + '</div></div>' +
      '<div class="yp-row"><span>반복</span><div class="yp-seg" role="group" aria-label="반복"><button type="button" data-yp="a">A 여기부터</button><button type="button" data-yp="b">B 여기까지</button><button type="button" data-yp="one" aria-pressed="false">한 곡 반복</button></div></div>' +
      '<p class="yp-ab" data-yp-ab hidden></p>' +
      (team && !mp3 ? '<div class="yp-form" data-cn-yform></div>' : '') +
      (o.all && items.length > 1 ? '<ol class="yp-list">' + items.map(function (it, i) { return '<li><button type="button" data-yp-i="' + i + '"><span>' + esc(it.n || '') + '</span><b>' + (it.n ? '' : '<small>' + esc(it.k) + '</small> ') + esc(it.t) + '</b><em></em></button></li>'; }).join('') + '</ol>' : '') +
      (mp3 ? '<button type="button" class="yp-ks" data-as-open data-yp="ks">키 바꿔 듣기</button><a class="yp-ext" data-yp-dl download hidden>내려받기</a>' : '<a class="yp-ext" data-yp-ext target="_blank" rel="noopener">유튜브에서 열기</a>');
    var q = function (s) { return host.querySelector(s); }, msg = q('[data-yp-msg]');
    function say(t) { msg.hidden = !t; msg.textContent = t || ''; }
    function P(name) { try { return player && ready && player[name] ? player[name].apply(player, [].slice.call(arguments, 1)) : null; } catch (e) { return null; } }
    function now() { var t = P('getCurrentTime'); return t == null || !isFinite(t) ? null : +t; }
    function seek(t) { P('seekTo', Math.max(0, t), true); }
    function playing() { return P('getPlayerState') === 1; }
    function paint() {
      var it = items[cur];
      q('[data-yp-now]').textContent = (it.n ? it.n + '. ' : it.k && it.k !== '콘티' ? it.k + ' · ' : '') + it.t;
      q('[data-yp-key]').textContent = [it.key, it.bpm ? it.bpm + ' BPM' : ''].filter(Boolean).join(' · ');
      if (mp3) { var ks = q('[data-as-open]'); ks.setAttribute('data-src', it.id); ks.setAttribute('data-title', it.t); ks.setAttribute('data-key', it.key || ''); var dn = q('[data-yp-dl]'); dn.hidden = !/^\/audio\//.test(it.id); if (!dn.hidden) dn.href = it.id + (it.id.indexOf('?') < 0 ? '?' : '&') + 'dl=1'; }
      else q('[data-yp-ext]').href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(it.id);
      host.querySelectorAll('[data-yp-i]').forEach(function (b, i) { b.classList.toggle('on', i === cur); b.querySelector('em').textContent = bad[i] ? '재생 불가' : i === cur ? '지금' : ''; });
      host.querySelectorAll('[data-yp-rate]').forEach(function (b) { var on = +b.getAttribute('data-yp-rate') === rate; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
      q('[data-yp="a"]').classList.toggle('on', A != null); q('[data-yp="b"]').classList.toggle('on', B != null);
      q('[data-yp="one"]').classList.toggle('on', one); q('[data-yp="one"]').setAttribute('aria-pressed', String(one));
      var ab = q('[data-yp-ab]'); ab.hidden = A == null;
      if (A != null) ab.innerHTML = '<b>' + fmt(A) + (B == null ? '부터' : ' – ' + fmt(B)) + '</b> ' + (B == null ? '— 끝낼 곳에서 「B 여기까지」를 눌러 주세요' : '반복하는 중') + ' <button type="button" data-yp="clear">반복 풀기</button>';
    }
    function paintPlay() { var b = !dead && q('[data-yp="play"]'), on = playing(); if (!b || b.getAttribute('data-on') === String(on)) return; b.setAttribute('data-on', String(on)); b.innerHTML = on ? I.pause : I.play; b.setAttribute('aria-label', on ? '멈춤' : '재생'); }
    function clearAB() { A = B = null; }
    function go(i) {
      if (i < 0 || i >= items.length) return; cur = i; clearAB(); say(''); paint();
      if (player && ready) { P('loadVideoById', items[i].id); }
      if (form) form.setVid(items[i].id, items[i].t, items[i].f || '');
    }
    function step(d) { for (var i = cur + d; i >= 0 && i < items.length; i += d) if (!bad[i]) { go(i); return true; } return false; }
    function heard(v) {                                                      // 45초 넘게 들으면 "들음" 기록 (/conti/listened)
      if (!team || mp3 || sent[v]) return; sent[v] = 1;
      try { fetch('/conti/listened?team=' + encodeURIComponent(team), { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vids: [v] }) }).catch(function () {}); } catch (e) {}
    }
    function req(method, body, vid) {
      return fetch('/conti/ytform?team=' + encodeURIComponent(team) + (vid ? '&vid=' + encodeURIComponent(vid) : ''), { method: method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
        .then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.ok) throw new Error((j && j.error) || '실패했어요.'); return j.result; });
    }
    if (team && !mp3) loadForm(function () {
      var fh = q('[data-cn-yform]'); if (dead || form || !fh || !window.YNYtForm) return;
      form = window.YNYtForm.mount(fh, {
        vid: items[cur].id, title: items[cur].t, songForm: items[cur].f || '', onLoop: function (on) { if (on) { clearAB(); paint(); } },
        api: { load: function (v) { return req('GET', null, v); }, save: function (v, t, tags, at) { return req('POST', { vid: v, title: t, tags: tags, baseAt: at }); } },
        player: { time: now, seek: seek, play: function () { P('playVideo'); }, duration: function () { return +P('getDuration') || 0; } }
      });
    });
    paint();
    (mp3 ? function (cb) { cb(true); } : loadApi)(function (ok) {
      if (dead) return;
      if (!mp3 && (!ok || !window.YT || !window.YT.Player)) { say('유튜브 영상을 불러오지 못했어요. 인터넷을 확인하거나 아래 「유튜브에서 열기」를 눌러 주세요.'); return; }
      player = new (mp3 ? Mp3 : window.YT.Player)(q('[data-yp-slot]'), {
        videoId: items[cur].id, width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, autoplay: 1 },
        events: {
          onReady: function () { ready = true; if (dead) return; if (rate !== 1) P('setPlaybackRate', rate); },
          onStateChange: function (e) {
            if (dead) return; ready = true; paintPlay();
            if (e.data === 1 && P('getPlaybackRate') !== rate) P('setPlaybackRate', rate);        // 곡이 바뀌어도 고른 빠르기 그대로
            if (e.data === 0) { heard(items[cur].id); if (one) { seek(0); P('playVideo'); } else if (o.all) step(1); }
          },
          onError: function () { if (dead) return; bad[cur] = true; paint(); if (mp3) return say('이 음원을 재생하지 못했어요. 파일이 지워졌거나 인터넷이 끊겼을 수 있어요.'); say('「' + items[cur].t + '」은 유튜브에서 다른 앱 재생을 막아 둔 영상이에요. 아래 「유튜브에서 열기」로 들어 주세요.'); if (o.all) setTimeout(function () { if (!dead && bad[cur]) step(1); }, 2500); }
        }
      });
      if (player.getCurrentTime) ready = true;
    });
    var tick = setInterval(function () {
      if (!document.body.contains(host)) return kill();
      var t = now(); paintPlay(); if (t == null) return;
      if (A != null && B != null && t >= B - 0.12 && t < B + 3) seek(A);
      if (t >= 45 && playing()) heard(items[cur].id);
    }, 200);
    function kill() { if (dead) return; dead = true; clearInterval(tick); if (form) form.destroy(); try { if (player && player.destroy) player.destroy(); } catch (e) {} host.innerHTML = ''; host.hidden = true; host.onclick = null; if (btn) btn.setAttribute('aria-expanded', 'false'); if (open && open.kill === kill) open = null; }
    host.onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button') : null; if (!b) return;
      if (b.hasAttribute('data-yp-i')) { var i = +b.getAttribute('data-yp-i'); delete bad[i]; return go(i); }
      if (b.hasAttribute('data-yp-rate')) { rate = +b.getAttribute('data-yp-rate'); P('setPlaybackRate', rate); return paint(); }
      if (b.hasAttribute('data-yp-tr')) { var o3 = o.alt; o3.alt = o; o3.at = +b.getAttribute('data-yp-tr'); kill(); return start(host, o3, btn); }
      var a = b.getAttribute('data-yp'), t = now(); if (!a) return;
      if (a === 'close') { var back = btn; kill(); if (back && document.contains(back)) back.focus(); return; }
      if (a === 'alt') { var o2 = o.alt; o2.alt = o; kill(); return start(host, o2, btn); }
      if (a === 'ks') return P('pauseVideo');                                 // 키 바꿔 듣기 창은 recplayer.js 가 엶
      if (a === 'play') { if (playing()) P('pauseVideo'); else P('playVideo'); setTimeout(paintPlay, 150); }
      else if (a === 'back' && t != null) seek(t - 10); else if (a === 'fwd' && t != null) seek(t + 10);
      else if (a === 'prev') step(-1); else if (a === 'next') step(1);
      else if (a === 'one') { one = !one; paint(); }
      else if (a === 'clear') { clearAB(); paint(); }
      else if (a === 'a' || a === 'b') {
        if (t == null) return say((mp3 ? '음원' : '영상') + '을 재생한 뒤에 눌러 주세요.'); say('');
        if (a === 'a') { A = t; if (B != null && B - A < MIN_AB) B = null; } else { if (A == null) A = 0; if (t - A < MIN_AB) return say('B는 A보다 뒤에서 눌러 주세요.'); B = t; seek(A); P('playVideo'); }
        if (form && form.setLoop) form.setLoop(false); paint();
      }
    };
    open = { kill: kill, host: host, btn: btn };
    setTimeout(function () { if (!dead) host.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, 60);
  }
  function stop() { if (open) open.kill(); }

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target : null, b; if (!t) return;
    if ((b = t.closest('.ls14-ref .c2-t')) && !t.closest('a, button')) { var rw = b.closest('[data-song]'), pb = rw && rw.querySelector('[data-yp-audio], [data-cn-playat]'); if (pb) pb.click(); return; }      // 참고 음원 탭 — 곡 이름을 눌러도 재생
    if ((b = t.closest('[data-yp-audio]'))) {
      e.preventDefault(); var sg = b.closest('[data-song]'), ah = sg && sg.querySelector('[data-yp-host]'), list = [];
      try { list = JSON.parse(b.getAttribute('data-yp-mp3') || '[]'); } catch (x) {}
      if (!ah || !list.length) return; if (open && open.btn === b) return stop();
      start(ah, { items: list, at: 0, mp3: true }, b); return;
    }
    if ((b = t.closest('[data-cn-playat]'))) {
      e.preventDefault();
      var song = b.closest('[data-song]'), host = song && song.querySelector('[data-yp-host]'), it = null;
      try { it = JSON.parse(b.getAttribute('data-yp-item') || 'null'); } catch (x) {}
      if (!host || !it) { window.open('https://youtu.be/' + encodeURIComponent(b.getAttribute('data-cn-playat')), '_blank', 'noopener'); return; }     // 방송팀 보기 전용 화면
      if (open && open.btn === b) return stop();
      var m3 = null; try { m3 = JSON.parse(b.getAttribute('data-yp-mp3') || 'null'); } catch (x) {}
      start(host, { items: [it], at: 0, team: b.getAttribute('data-team') || '', alt: m3 && m3.length ? { items: m3, at: 0, mp3: true } : null }, b); return;
    }
    if ((b = t.closest('[data-yp-all]'))) {
      e.preventDefault(); var card = b.closest('.c2-top'), h = card && card.querySelector('[data-yp-host]'), items = [];
      try { items = JSON.parse(b.getAttribute('data-yp-all') || '[]'); } catch (x) {}
      if (!h || !items.length) return; if (open && open.host === h) return stop();
      start(h, { items: items, at: 0, team: b.getAttribute('data-team') || '', all: true }, b);
    }
  });
  function fromHash() {                                                      // 홈 안내의 「곡 미리 듣기」 (/conti#yt)
    if (location.hash !== '#yt' || window.__ypHash === location.href) return; var b = document.querySelector('[data-yp-all]'); if (!b) return;
    window.__ypHash = location.href; var d = b.closest('details'); if (d) d.open = true; b.click();
  }
  document.addEventListener('ph:content-updated', fromHash);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fromHash); else fromHash();
  window.YNYtPrac = { stop: stop, isOpen: function () { return !!open; } };
})();
