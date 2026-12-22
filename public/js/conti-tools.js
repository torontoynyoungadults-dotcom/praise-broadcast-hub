/**
 * 예배콘티 화면의 세 가지 보조 도구를 붙입니다(church-app의 conti.js / formb.js 자리):
 *  1) 송폼 빌더 — [data-ph-sfb-host] 빈 칸에 YNForm.mount()로 칩 빌더를 그려 넣고,
 *     바뀔 때마다 짝이 되는 숨은 input[name="송폼"]에 저장 문자열을 반영합니다.
 *  2) 유튜브 — "유튜브에서 찾기"를 누르면 새 창이 아니라 입력칸 바로 밑에 검색 결과가 펼쳐지고, 미리보기 후 "선택" 하면 링크가 들어갑니다 ([data-cn-yt]).
 *     링크를 붙여 넣으면 제목 · 채널을 보여 주고 미리보기도 됩니다.
 *     그 밖에: 이전 콘티 가져오기([data-cn-import]) · 설교 후 찬양 "마지막 곡과 같아요"([data-cn-same]) · 카카오톡 콘티 요약 복사([data-cn-kakao]) · 오프라인용 다운로드 패널([data-cn-offopen]).
 *  3) @태그 칩 — [data-attag] 를 누르면 같은 폼의 textarea[name="비고"] 에 "@이름"을 끼워 넣습니다.
 * SPA 조각 교체(ph:content-updated) 후에도 다시 불러서 새로 들어온 칸에 붙습니다.
 */
(function () {
  function mountFormBuilders(root) {
    if (!window.YNForm) return;
    var hosts = root.querySelectorAll('[data-ph-sfb-host]:not([data-ph-sfb-on])');
    hosts.forEach(function (host) {
      host.setAttribute('data-ph-sfb-on', '1');
      var inputId = host.getAttribute('data-ph-sfb-input');
      var input = inputId ? document.getElementById(inputId) : null;
      if (!input) return;
      window.YNForm.mount(host, {
        value: input.value,
        onChange: function (str) {
          input.value = str;
          try { input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
        },
      });
    });
  }

  function wireAtTags(root) {
    root.querySelectorAll('[data-attag]:not([data-attag-on])').forEach(function (btn) {
      btn.setAttribute('data-attag-on', '1');
      btn.addEventListener('click', function () {
        var form = btn.closest('form');
        var note = form ? form.querySelector('textarea[name="비고"]') : null;
        if (!note) return;
        var tag = btn.getAttribute('data-attag');
        var v = note.value, s = note.selectionStart == null ? v.length : note.selectionStart, en = note.selectionEnd == null ? s : note.selectionEnd;
        var before = v.slice(0, s), sp = before && !/\s$/.test(before) ? ' ' : '';
        note.value = before + sp + tag + ' ' + v.slice(en);
        var pos = (before + sp + tag + ' ').length;
        note.focus();
        try { note.setSelectionRange(pos, pos); } catch (e) {}
        try { note.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      });
    });
  }

  /** @태그가 지금 누구를 가리키는지 설명 칸 아래에 미리 보여줍니다 (church-app conti.js의 mountMentions 자리) */
  function wireAtTagPreview(root) {
    root.querySelectorAll('[data-ph-attags]:not([data-ph-attagprev-on])').forEach(function (box) {
      box.setAttribute('data-ph-attagprev-on', '1');
      var form = box.closest('form');
      var note = form ? form.querySelector('textarea[name="비고"]') : null;
      var pv = box.querySelector('[data-ph-attag-preview]');
      if (!note || !pv) return;
      var slots = {}, roster = [];
      try { slots = JSON.parse(box.getAttribute('data-ph-attag-slots') || '{}'); } catch (e) {}
      try { roster = JSON.parse(box.getAttribute('data-ph-attag-roster') || '[]'); } catch (e) {}
      function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
      function resolve(raw) {
        var low = raw.toLowerCase(), best = null;
        Object.keys(slots).forEach(function (pos) {
          var pl = pos.toLowerCase();
          if (pl.length >= 1 && low.indexOf(pl) === 0 && (!best || pl.length > best.len)) best = { len: pl.length, kind: 'pos', names: slots[pos], label: pos };
        });
        roster.forEach(function (n) {
          var nl = String(n).toLowerCase();
          if (nl.length >= 2 && low.indexOf(nl) === 0 && (!best || nl.length >= best.len)) best = { len: nl.length, kind: 'name', names: [n], label: n };
        });
        return best;
      }
      function render() {
        var re = /(^|[^A-Za-z0-9_])@([A-Za-z0-9가-힣_]+)/g, m, seen = {}, rows = [];
        var text = note.value;
        while ((m = re.exec(text))) {
          var raw = m[2], d = resolve(raw);
          var tag = '@' + raw.slice(0, d ? d.len : raw.length);
          if (seen[tag]) continue; seen[tag] = 1;
          if (!d) { rows.push('<div class="cn-pv"><span class="cn-mt cn-mt-none">' + esc(tag) + '</span> <span class="cn-warn">알 수 없는 태그 — 자리(@일렉) 또는 팀원 이름을 써 주세요</span></div>'); continue; }
          var names = (d.names || []).filter(Boolean);
          rows.push('<div class="cn-pv"><span class="cn-mt ' + (d.kind === 'name' ? 'cn-mt-name' : 'cn-mt-v') + '">' + esc(tag) + '</span> ' +
            (names.length ? '→ ' + esc(names.join(', ')) : '<span class="cn-warn">이번 주 편성에 배정된 사람이 없어요</span>') + '</div>');
        }
        pv.innerHTML = rows.join('');
      }
      note.addEventListener('input', render);
      render();
    });
  }

  /* ================================================================ 공통 */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function fire(el, type) { try { el.dispatchEvent(new Event(type, { bubbles: true })); } catch (e) {} }
  function getJson(url) {
    return fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) {
      return r.text().then(function (t) { try { return JSON.parse(t); } catch (e) { throw new Error('응답을 읽지 못했습니다.'); } });
    });
  }

  /* ================================================================ 유튜브 — 입력칸 바로 밑에 펼쳐지는 검색 · 미리보기 · 선택 */
  var YT_RE = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtube-nocookie\.com\/embed\/)([A-Za-z0-9_-]{11})/i;
  function ytId(s) {
    s = String(s || '').trim();
    if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
    var m = YT_RE.exec(s); return m ? m[1] : '';
  }
  function fmtDur(sec) {
    sec = Number(sec) || 0; if (!sec) return '';
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') + m : m) + ':' + (s < 10 ? '0' : '') + s;
  }
  function fmtViews(n) {
    n = Number(n) || 0; if (!n) return '';
    if (n >= 10000) return '조회수 ' + (n >= 100000 ? Math.round(n / 10000) : (Math.round(n / 1000) / 10)) + '만';
    return '조회수 ' + n.toLocaleString('ko-KR');
  }
  function embed(id) {
    return '<div class="cn-ytembed"><iframe src="https://www.youtube-nocookie.com/embed/' + esc(id) + '?autoplay=1&rel=0&playsinline=1" title="유튜브 미리보기" loading="lazy" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
  }
  /** 같은 화면에서 한 번에 한 영상만 미리보기 (다른 것을 켜면 앞의 것은 썸네일로 되돌림) */
  function stopPreviews(except) {
    $$('.cn-ytembed').forEach(function (e) {
      var host = e.parentNode; if (!host || host === except) return;
      if (host.classList.contains('cn-ytcard')) { var th = host.querySelector('.cn-ytthumb'); if (th) th.hidden = false; }
      e.remove();
    });
  }
  function ytCtx(el) {
    var box = el.closest('[data-cn-yt]'); if (!box) return null;
    return { box: box, input: $('[data-cn-ytlink]', box), pick: $('[data-cn-ytpick]', box), panel: $('[data-cn-ytpanel]', box), btn: $('[data-cn-ytopen]', box), form: box.closest('form') };
  }
  function ytQueryOf(c) {
    var f = c.form || document;
    var t = $('input[name="제목"]', f), tm = $('input[name="팀"]', f);
    return [t && t.value.trim(), tm && tm.value.trim()].filter(Boolean).join(' ');
  }
  /** 고른(또는 붙여 넣은) 영상 한 줄 — 썸네일 · 제목 · 채널 · 미리보기 / 지우기 */
  function renderPick(c, id, meta) {
    if (!c.pick) return;
    if (!id) { c.pick.innerHTML = ''; return; }
    meta = meta || {};
    c.pick.setAttribute('data-id', id);
    c.pick.innerHTML = '<div class="cn-ytsel"><button type="button" class="cn-ytthumb sm" data-cn-ytselprev aria-label="미리보기"><img src="https://i.ytimg.com/vi/' + esc(id) + '/mqdefault.jpg" alt="" loading="lazy"><span class="cn-ytplay">▶</span></button>' +
      '<div class="cn-ytinfo"><b>' + esc(meta.title || '선택한 영상') + '</b><span>' + esc(meta.channel || 'youtu.be/' + id) + '</span>' +
      '<div class="cn-ytact"><button type="button" class="cn-mini" data-cn-ytselprev>미리보기</button><button type="button" class="cn-mini" data-cn-ytclear>링크 지우기</button></div></div></div>';
  }
  var infoTimers = [];
  function syncPick(c, force) {
    var id = ytId(c.input.value);
    if (!id) { if (force || c.pick.getAttribute('data-id')) { c.pick.removeAttribute('data-id'); renderPick(c, ''); } return; }
    if (c.pick.getAttribute('data-id') === id && !force) return;
    renderPick(c, id, null);
    var tm = infoTimers.indexOf(c.input); if (tm >= 0) clearTimeout(infoTimers[tm + 1]);
    var t = setTimeout(function () {
      getJson('/conti/youtube/info?url=' + encodeURIComponent('https://youtu.be/' + id)).then(function (d) {
        if (d && d.title && c.pick.getAttribute('data-id') === id) { var open = c.pick.querySelector('.cn-ytembed'); renderPick(c, id, d); if (open) { var th = c.pick.querySelector('.cn-ytsel'); if (th) th.insertAdjacentHTML('afterend', embed(id)); } }
      }).catch(function () {});
    }, 450);
    if (tm >= 0) infoTimers[tm + 1] = t; else infoTimers.push(c.input, t);
  }
  function ytCard(it) {
    var meta = [it.channel, fmtViews(it.views), it.at].filter(Boolean).join(' · ');
    return '<div class="cn-ytcard" data-id="' + esc(it.id) + '" data-title="' + esc(it.title) + '" data-channel="' + esc(it.channel || '') + '">' +
      '<button type="button" class="cn-ytthumb" data-cn-ytprev aria-label="미리보기"><img src="' + esc(it.thumb || ('https://i.ytimg.com/vi/' + it.id + '/mqdefault.jpg')) + '" alt="" loading="lazy">' +
      (it.dur ? '<span class="cn-ytdur">' + fmtDur(it.dur) + '</span>' : '') + '<span class="cn-ytplay">▶</span></button>' +
      '<div class="cn-ytinfo"><b>' + esc(it.title) + '</b><span>' + esc(meta) + '</span>' +
      '<div class="cn-ytact"><button type="button" class="cn-mini" data-cn-ytprev>미리보기</button><button type="button" class="cn-mini pri" data-cn-ytuse>선택</button></div></div></div>';
  }
  function ytSearch(c, more) {
    var panel = c.panel, q = ($('[data-cn-ytq]', panel).value || '').trim(), res = $('[data-cn-ytres]', panel);
    if (!q) { res.innerHTML = '<p class="cn-ytmsg">검색어를 입력해 주세요.</p>'; return; }
    var token = more ? (panel.getAttribute('data-next') || '') : '';
    var seq = String(Date.now()); panel.setAttribute('data-seq', seq);
    if (!more) { res.innerHTML = '<p class="cn-ytmsg">찾는 중…</p>'; panel.removeAttribute('data-next'); }
    else { var mb = $('[data-cn-ytmore]', res); if (mb) { mb.disabled = true; mb.textContent = '불러오는 중…'; } }
    getJson('/conti/youtube?q=' + encodeURIComponent(q) + (token ? '&page=' + encodeURIComponent(token) : '')).then(function (d) {
      if (panel.getAttribute('data-seq') !== seq) return;                                   // 더 새 검색이 있음
      var out = $('.cn-ytlist', res), moreBtn = $('[data-cn-ytmore]', res);
      if (!d || !d.ok) {
        res.innerHTML = '<p class="cn-ytmsg">' + esc((d && d.msg) || '검색하지 못했습니다.') + '</p>' + (d && d.openUrl ? '<a class="cn-mini" href="' + esc(d.openUrl) + '" target="_blank" rel="noopener">유튜브에서 직접 찾기</a>' : '');
        return;
      }
      if (!more || !out) { res.innerHTML = '<div class="cn-ytlist"></div>'; out = $('.cn-ytlist', res); }
      else if (moreBtn) moreBtn.remove();
      if (!d.items.length && !more) { res.innerHTML = '<p class="cn-ytmsg">검색 결과가 없어요. 다른 말로 찾아보세요.</p>'; return; }
      out.insertAdjacentHTML('beforeend', d.items.map(ytCard).join(''));
      if (d.next) { panel.setAttribute('data-next', d.next); res.insertAdjacentHTML('beforeend', '<button type="button" class="cn-mini cn-ytmoreb" data-cn-ytmore>더 보기</button>'); }
      else panel.removeAttribute('data-next');
    }).catch(function () {
      if (panel.getAttribute('data-seq') !== seq) return;
      res.innerHTML = '<p class="cn-ytmsg">' + (navigator.onLine === false ? '인터넷 연결을 확인해 주세요.' : '검색하지 못했습니다. 잠시 뒤 다시 해 주세요.') + '</p>';
    });
  }
  function ytOpen(c) {
    var p = c.panel; if (!p) return;
    if (!p.hidden) { p.hidden = true; c.btn.setAttribute('aria-expanded', 'false'); stopPreviews(); return; }
    if (!p.getAttribute('data-built')) {
      p.setAttribute('data-built', '1');
      p.innerHTML = '<div class="cn-ytbar"><input type="search" data-cn-ytq placeholder="곡 제목 · 가수로 검색" autocomplete="off" enterkeyhint="search"><button type="button" class="cn-mini pri" data-cn-ytgo>검색</button></div>' +
        '<div class="cn-ytres" data-cn-ytres></div>' +
        '<div class="cn-ytfoot"><a class="cn-ytout" data-cn-ytout href="https://www.youtube.com/" target="_blank" rel="noopener">유튜브에서 직접 열기</a><button type="button" class="cn-mini" data-cn-ytclose>닫기</button></div>';
    }
    var q = $('[data-cn-ytq]', p);
    var url = ytQueryOf(c);
    if (url && (!q.value || q.getAttribute('data-auto') === '1')) { q.value = url; q.setAttribute('data-auto', '1'); }
    p.hidden = false; c.btn.setAttribute('aria-expanded', 'true');
    if (q.value.trim() && !$('.cn-ytcard', p)) ytSearch(c, false);
    else if (!q.value.trim()) { try { q.focus(); } catch (e) {} }
  }
  function ytUse(c, card) {
    var id = card.getAttribute('data-id');
    c.input.value = 'https://youtu.be/' + id; fire(c.input, 'input'); fire(c.input, 'change');
    c.pick.setAttribute('data-id', id);
    renderPick(c, id, { title: card.getAttribute('data-title'), channel: card.getAttribute('data-channel') });
    c.panel.hidden = true; c.btn.setAttribute('aria-expanded', 'false'); stopPreviews();
  }

  /* ================================================================ 이전 콘티에서 가져오기 */
  var norm = function (t) { return String(t || '').toLowerCase().replace(/[\s\-_.·,!?'"()\[\]]/g, ''); };
  function importState(box) { return box.__cn || (box.__cn = { data: null, view: 'song', sort: 'recent', picked: [], more: 0 }); }
  /** 「이전 콘티에서 가져오기」 를 처음 열 때 한 번만 받음 */
  function importLoad(box) {
    var st = importState(box); if (st.data || st.busy) return; st.busy = true;
    fetch(box.getAttribute('data-src'), { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      st.busy = false; if (!j || !j.ok) throw new Error('load');
      j.now = {}; j.today.forEach(function (m) { (j.now[m[1]] = j.now[m[1]] || []).push(m[0]); }); j.nowN = Object.keys(j.now).length;
      /* 날마다 — 오늘 서는 사람 중 그날도 섰던 사람 수(c), 그중 같은 자리였던 사람 수(p) */
      Object.keys(j.days).forEach(function (k) {
        var d = j.days[k], by = {}; d.m.forEach(function (m) { (by[m[1]] = by[m[1]] || []).push(m[0]); });
        d.c = 0; d.p = 0; Object.keys(j.now).forEach(function (n) { if (!by[n]) return; d.c++; if (by[n].some(function (x) { return j.now[n].indexOf(x) >= 0; })) d.p++; });
      });
      st.data = j;
      var td = $('[data-ci-today]', box);
      td.innerHTML = j.nowN ? '<b>이번에 서는 멤버 ' + j.nowN + '명</b> ' + j.today.map(function (m) { return esc(m[0] + ' ' + m[2]); }).join(' · ') : '<b>이번 편성이 아직 없어요.</b> 편성을 넣으면 그때 멤버와 얼마나 겹치는지 보여 드려요.';
      importRender(box);
    }).catch(function () { st.busy = false; $('[data-ci-list]', box).innerHTML = '<p class="ph-sub">이전 콘티를 불러오지 못했어요. <button type="button" class="cn-mini" data-ci-retry>다시 불러오기</button></p>'; });
  }
  var CI_KEYS = { C: 0, 'C#': 1, DB: 1, D: 2, 'D#': 3, EB: 3, E: 4, F: 5, 'F#': 6, GB: 6, G: 7, 'G#': 8, AB: 8, A: 9, 'A#': 10, BB: 10, B: 11 };
  function ciKey(k) { var m = /^\s*([A-Ga-g])\s*([#♯b♭]?)\s*(m(?!aj))?/.exec(k || ''); return m ? m[1].toUpperCase() + m[2].replace('♯', '#').replace('♭', 'b') + (m[3] || '') : ''; }
  function ciKeyOrd(k) { if (!k) return 999; var mi = /m$/.test(k); return (CI_KEYS[k.replace(/m$/, '').toUpperCase()] || 0) * 2 + (mi ? 1 : 0); }
  function ciDate(d) { return d.slice(0, 4) + '.' + d.slice(5, 7) + '.' + d.slice(8, 10); }
  function ciSame(j, d) { return j.nowN ? '<span class="ci-same' + (d.c ? '' : ' no') + '" title="이번에 서는 ' + j.nowN + '명 중 그날도 섰던 사람">' + d.c + '/' + j.nowN + '명 겹침</span>' : ''; }
  function ciPickedId(st, id) { return st.picked.some(function (s) { return s.id === id; }); }
  /** 부른 날 한 번 — 고르는 칸 + 그날 Key · BPM · 송폼 · 붙어 있는 것 + 섰던 멤버(오늘도 서는 사람은 진하게) */
  function ciOcc(st, s, named) {
    var j = st.data, d = j.days[s.D], had = j.have.indexOf(s.n) >= 0;
    var bits = [s.k && 'Key ' + s.k, s.b && s.b + 'BPM'].filter(Boolean).join(' · '), att = [s.s && '악보 ' + s.s, s.y && '유튜브'].filter(Boolean).join(' · ');
    var mem = d.m.map(function (m) { var now = j.now[m[1]], c = !now ? '' : now.indexOf(m[0]) >= 0 ? ' class="same"' : ' class="moved"'; return '<span' + c + '>' + esc(m[0]) + ' <b>' + esc(m[2]) + '</b></span>'; }).join('');
    return '<label class="ci-occ' + (had ? ' had' : '') + '"><input type="checkbox" data-ci-pick="' + esc(s.id) + '"' + (ciPickedId(st, s.id) ? ' checked' : '') + (had ? ' disabled' : '') + '>' +
      '<span class="ci-l1"><b>' + (named ? esc(s.t) : ciDate(d.d) + (d.e ? ' · ' + esc(d.e) : '')) + '</b>' + (s.x ? '<em>설교 후</em>' : '') + (named ? '<i>' + esc(s.tm) + '</i>' : ciSame(j, d)) + '</span>' +
      '<span class="ci-l2">' + esc([bits, att].filter(Boolean).join(' · ') || '적어 둔 정보가 없어요') + '</span>' + (s.f ? '<span class="ci-l2">' + esc(s.f) + '</span>' : '') +
      (had ? '<span class="ci-l2">이미 이 콘티에 있어요</span>' : '') +
      (named ? '' : '<span class="ci-mem">' + (mem || '그날 편성 기록이 없어요') + '</span>' + (d.c ? '<span class="ci-l2">같은 자리 ' + d.p + '명' + (d.c > d.p ? ' · 다른 자리 ' + (d.c - d.p) + '명' : '') + '</span>' : '')) + '</label>';
  }
  function ciSongs(st, rows) {
    var by = {}, out = [], j = st.data;
    rows.forEach(function (s) { var g = by[s.n]; if (!g) { g = by[s.n] = { n: s.n, t: s.t, tm: '', rows: [], best: 0 }; out.push(g); } if (!g.tm) g.tm = s.tm; g.rows.push(s); g.best = Math.max(g.best, j.days[s.D].c); });
    out.forEach(function (g) {
      g.rows.sort(function (a, b) { var x = j.days[a.D], y = j.days[b.D]; return (st.sort === 'same' ? y.c - x.c || y.p - x.p : 0) || y.d.localeCompare(x.d); });
      g.last = g.rows.reduce(function (m, s) { var d = j.days[s.D].d; return d > m ? d : m; }, '');
    });
    return out.sort(function (a, b) { return (st.sort === 'count' ? b.rows.length - a.rows.length : st.sort === 'same' ? b.best - a.best : 0) || b.last.localeCompare(a.last) || a.t.localeCompare(b.t, 'ko'); });
  }
  function ciSongHtml(st, g, i, pre) {
    var keys = g.rows.map(function (s) { return s.k; }).filter(function (k, x, a) { return k && a.indexOf(k) === x; }), j = st.data;
    return '<details class="ci-song" data-ci-fill="' + pre + i + '"><summary><span class="ci-t"><b>' + esc(g.t) + '</b>' + (g.tm ? '<i>' + esc(g.tm) + '</i>' : '') + '</span>' +
      '<span class="ci-s">' + (keys.length ? 'Key ' + esc(keys.join(', ')) + ' · ' : '') + g.rows.length + '번 · 최근 ' + ciDate(g.last) + (j.nowN ? ' · 멤버 최대 ' + g.best + '/' + j.nowN + '명 겹침' : '') + '</span></summary><div class="ci-body"></div></details>';
  }
  function importRender(box) {
    var st = importState(box), j = st.data; if (!j) return;
    var list = $('[data-ci-list]', box), q = norm($('[data-cn-isearch]', box).value);
    $$('[data-ci-view]', box).forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-ci-view') === st.view)); });
    var rows = j.songs.filter(function (s) { return !q || norm(s.t).indexOf(q) >= 0 || norm(s.tm).indexOf(q) >= 0; });
    st.fill = {};
    if (!rows.length) { list.innerHTML = '<p class="ph-sub">' + (q ? '찾는 곡이 없어요. 제목이나 찬양팀 이름 일부만 적어 보세요.' : '아직 가져올 이전 콘티가 없어요.') + '</p>'; importPicked(box); return; }
    var html = '', max = 40 + st.more, total = 0;
    if (st.view === 'song') {
      var gs = ciSongs(st, rows); total = gs.length;
      html = gs.slice(0, max).map(function (g, i) { st.fill['s' + i] = function () { return g.rows.map(function (s) { return ciOcc(st, s); }).join(''); }; return ciSongHtml(st, g, i, 's'); }).join('');
    } else if (st.view === 'day') {
      var ds = {}; rows.forEach(function (s) { (ds[s.D] = ds[s.D] || []).push(s); });
      var ks = Object.keys(ds).sort(function (a, b) { var x = j.days[a], y = j.days[b]; return (st.sort === 'same' ? y.c - x.c || y.p - x.p : st.sort === 'count' ? ds[b].length - ds[a].length : 0) || y.d.localeCompare(x.d); }); total = ks.length;
      html = ks.slice(0, max).map(function (k, i) {
        var d = j.days[k], ss = ds[k].sort(function (a, b) { return a.x - b.x || a.o - b.o; });
        st.fill['d' + i] = function () { return '<div class="ci-mem">' + d.m.map(function (m) { var now = j.now[m[1]]; return '<span' + (!now ? '' : now.indexOf(m[0]) >= 0 ? ' class="same"' : ' class="moved"') + '>' + esc(m[0]) + ' <b>' + esc(m[2]) + '</b></span>'; }).join('') + '</div><button type="button" class="cn-mini" data-cn-pickall>이 콘티 모두 고르기</button>' + ss.map(function (s) { return ciOcc(st, s, true); }).join(''); };
        return '<details class="ci-song" data-ci-fill="d' + i + '"><summary><span class="ci-t"><b>' + ciDate(d.d) + '</b><i>' + esc(d.e || '주일') + '</i>' + ciSame(j, d) + '</span><span class="ci-s">' + esc(ss.map(function (s) { return s.t; }).join(' · ')) + '</span></summary><div class="ci-body"></div></details>';
      }).join('');
    } else {
      var isKey = st.view === 'key', gr = {};
      rows.forEach(function (s) { var k = isKey ? ciKey(s.k) : norm(s.tm); (gr[k] = gr[k] || { name: isKey ? k : s.tm, rows: [] }).rows.push(s); });
      var gk = Object.keys(gr).map(function (k) { gr[k].songs = ciSongs(st, gr[k].rows); gr[k].k = k; return gr[k]; });
      gk.sort(function (a, b) { return isKey ? ciKeyOrd(a.k) - ciKeyOrd(b.k) : (!a.k) - (!b.k) || b.songs.length - a.songs.length || a.name.localeCompare(b.name, 'ko'); }); total = gk.length;
      html = gk.slice(0, max).map(function (g, i) {
        st.fill['g' + i] = function () { return g.songs.map(function (x, n) { st.fill['g' + i + '_' + n] = function () { return x.rows.map(function (s) { return ciOcc(st, s); }).join(''); }; return ciSongHtml(st, x, n, 'g' + i + '_'); }).join(''); };
        return '<details class="ci-grp" data-ci-fill="g' + i + '"' + (q && gk.length < 4 ? ' data-ci-auto' : '') + '><summary><b>' + esc(g.name ? (isKey ? 'Key ' : '') + g.name : isKey ? 'Key 적지 않은 곡' : '찬양팀 적지 않은 곡') + '</b><span>' + g.songs.length + '곡</span></summary><div class="ci-body"></div></details>';
      }).join('');
    }
    list.innerHTML = html + (total > max ? '<button type="button" class="ci-more" data-ci-more>더 보기 (' + (total - max) + ')</button>' : '');
    if (st.view === 'song' && total === 1) $('details', list).open = true;
    $$('[data-ci-auto]', list).forEach(function (d) { d.open = true; });
    importPicked(box);
  }
  function importPicked(box) {
    var st = importState(box), n = st.picked.length, go = $('[data-ci-go]', box), p = $('[data-ci-picked]', box);
    $$('[data-ci-pick]', box).forEach(function (i) { i.checked = ciPickedId(st, i.getAttribute('data-ci-pick')); });
    p.hidden = !n;
    p.innerHTML = st.picked.map(function (s) { return '<button type="button" data-ci-drop="' + esc(s.id) + '" aria-label="' + esc(s.t) + ' 빼기">' + esc(s.t) + (s.k ? ' <i>' + esc(s.k) + '</i>' : '') + ' ×</button><input type="hidden" name="곡" value="' + esc(s.id) + '">'; }).join('');
    go.disabled = !n; go.textContent = n ? n + '곡 가져오기' : '곡을 골라 주세요';
  }
  /** 고르기 — 같은 곡은 한 날 것만 (다른 날을 고르면 바뀜) */
  function importPick(box, id, on) {
    var st = importState(box), s = st.data.songs.filter(function (x) { return x.id === id; })[0]; if (!s) return;
    st.picked = st.picked.filter(function (x) { return x.id !== id && (!on || x.n !== s.n); });
    if (on && st.data.have.indexOf(s.n) < 0) st.picked.push(s);
  }
  document.addEventListener('toggle', function (e) {
    var d = e.target; if (!d.open || !d.matches || !d.matches('[data-ci-fill]')) return;
    var b = d.lastElementChild; if (b.childNodes.length) return;
    var box = d.closest('[data-cn-import]'), f = importState(box).fill[d.getAttribute('data-ci-fill')]; if (f) b.innerHTML = f();
  }, true);

  /* ================================================================ 카카오톡 콘티 요약 복사 */
  function toolMsg(card, text, bad) {
    var m = $('[data-cn-toolmsg]', card); if (!m) return;
    m.textContent = text; m.classList.toggle('bad', !!bad); m.classList.toggle('ok', !bad && !!text);
    clearTimeout(m.__t); if (text) m.__t = setTimeout(function () { m.textContent = ''; m.classList.remove('ok', 'bad'); }, 6000);
  }
  /** 링크 한 줄 복사 ([data-cn-copy] = 복사할 글) */
  function copyValue(btn) {
    var text = btn.getAttribute('data-cn-copy') || '', card = btn.closest('.cn-guestlink') || btn.parentNode, msg = $('[data-cn-copymsg]', card), inp = $('input', card);
    function show(t, bad) { if (!msg) return; msg.textContent = t; msg.classList.toggle('bad', !!bad); msg.classList.toggle('ok', !bad); clearTimeout(msg.__t); msg.__t = setTimeout(function () { msg.textContent = ''; msg.classList.remove('ok', 'bad'); }, 5000); }
    function legacy() { try { if (!inp) return false; inp.focus(); inp.select(); inp.setSelectionRange(0, text.length); return !!document.execCommand('copy'); } catch (e) { return false; } }
    function good() { show('링크를 복사했어요.'); }
    function bad() { if (inp) { try { inp.focus(); inp.select(); } catch (e) {} } show('자동 복사가 안 돼요. 링크를 길게 눌러 직접 복사해 주세요.', true); }
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) navigator.clipboard.writeText(text).then(good, function () { legacy() ? good() : bad(); });
    else { legacy() ? good() : bad(); }
  }
  function kakaoCopy(btn) {
    var card = btn.closest('.ph-card') || document, ta = $('[data-cn-kakaotxt]', card), pv = $('[data-cn-kakaopv]', card);
    if (!ta) return;
    var text = ta.value;
    function legacy() {
      try { ta.removeAttribute('readonly'); ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); var ok = document.execCommand('copy'); ta.setAttribute('readonly', ''); return !!ok; } catch (e) { return false; }
    }
    function good() { toolMsg(card, '복사했어요. 카카오톡에 붙여 넣으세요.'); }
    function bad() { if (pv) pv.open = true; try { ta.focus(); ta.select(); } catch (e) {} toolMsg(card, '자동 복사가 안 돼요. 아래 글을 길게 눌러 직접 복사해 주세요.', true); }
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(good, function () { legacy() ? good() : bad(); });
    } else { legacy() ? good() : bad(); }
  }

  /* ================================================================ 오프라인용 다운로드 */
  function mb(b) { b = Number(b) || 0; return b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB'; }
  function when(at) { var d = new Date(at); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
  function offRender(panel) {
    if (!panel || panel.hidden) return;
    var O = window.YNOff, st = O && O.dl ? O.dl.status() : null, h;
    if (!st) { panel.innerHTML = '<p class="cn-offmsg bad">오프라인 저장 기능을 불러오지 못했어요. 페이지를 새로고침해 주세요.</p>'; return; }
    var rec = st.rec;
    if (!st.supported) h = '<p class="cn-offmsg bad">이 브라우저(또는 http 연결)에서는 오프라인 저장을 쓸 수 없어요. 홈 화면에 추가한 앱이나 최신 크롬 · 사파리에서 열어 주세요.</p>';
    else if (st.state === 'running') {
      h = '<div class="cn-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + st.pct + '"><i style="width:' + st.pct + '%"></i></div>' +
        '<p class="cn-offmsg">' + st.pct + '% · ' + esc(st.msg) + (st.sheets ? ' · 악보 ' + st.sheetsDone + '/' + st.sheets : '') + ' · ' + mb(st.bytes) + '</p>' +
        '<div class="cn-offact"><button type="button" class="cn-mini" data-cn-offcancel>취소</button></div>';
    } else {
      var head = '';
      if (st.state === 'error') head = '<p class="cn-offmsg bad">' + esc(st.msg) + '</p>';
      else if (st.state === 'cancelled') head = '<p class="cn-offmsg">' + esc(st.msg) + '</p>';
      if (rec) {
        h = head + '<p class="cn-offmsg ok">✓ 이 기기에 받아 둠 · ' + when(rec.at) + ' · 악보 ' + (rec.sheets || 0) + '개 · 화면 ' + (rec.pages || 0) + '개 · ' + mb(rec.bytes) +
          (rec.failed ? ' · 못 받은 것 ' + rec.failed + '개' : '') + '</p><p class="cn-offhint">인터넷이 끊겨도 콘티와 라이브 악보가 열려요. 라이브 악보를 열 때마다 빠진 것만 조용히 채워요.</p>' +
          '<div class="cn-offact"><button type="button" class="cn-mini pri" data-cn-offstart>다시 받기</button><button type="button" class="cn-mini" data-cn-offclear>받아 둔 것 지우기</button></div>';
      } else {
        h = head + '<p class="cn-offhint">지금 보고 있는 이 예배의 콘티 · 라이브 악보 화면과 악보 파일만 이 기기에 저장해요. 다른 주는 그 주 콘티에서 따로 받으면 돼요. 와이파이가 약한 예배당에서도 열려요. 와이파이에서 받는 걸 추천해요.</p>' +
          '<div class="cn-offact"><button type="button" class="cn-mini pri" data-cn-offstart>다운로드 시작</button></div>';
      }
    }
    panel.innerHTML = h;
  }
  function offOpts(panel) { return { team: panel.getAttribute('data-team') || '', date: panel.getAttribute('data-date') || '', event: panel.getAttribute('data-event') || '' }; }
  var offBound = false;
  function mountOffline(root) {
    var O = window.YNOff;
    if (!offBound && O && O.dl) { offBound = true; O.dl.on(function () { $$('[data-cn-offpanel]').forEach(offRender); }); }
    $$('[data-cn-offopen]', root).forEach(function (b) {
      if (O && O.dl && O.dl.enabled()) { b.classList.add('cn-on'); b.title = '이 기기에 받아 둔 예배가 있어요'; }
      if (!b.getAttribute('data-cn-refill') && O && O.dl && O.dl.enabled()) {          // 받아 둔 기기에서 콘티를 열면 빠진 것만 조용히 채움 (6시간에 한 번)
        b.setAttribute('data-cn-refill', '1');
        setTimeout(function () { try { O.dl.refill({ team: b.getAttribute('data-team') || '', date: b.getAttribute('data-date') || '', event: b.getAttribute('data-event') || '' }); } catch (e) {} }, 2500);
      }
    });
  }

  /* ================================================================ 한 번만 붙는 위임 이벤트 (SPA 로 화면이 바뀌어도 그대로) */
  function bindDelegated() {
    if (window.__cnToolsBound) return; window.__cnToolsBound = true;
    document.addEventListener('click', function (e) {
      var t = e.target; if (!t || !t.closest) return;
      var el;
      if ((el = t.closest('[data-cn-ytopen]'))) { e.preventDefault(); var c = ytCtx(el); if (c) ytOpen(c); return; }
      if ((el = t.closest('[data-cn-ytgo]'))) { e.preventDefault(); var c2 = ytCtx(el); if (c2) { var qi = $('[data-cn-ytq]', c2.panel); if (qi) qi.removeAttribute('data-auto'); ytSearch(c2, false); } return; }
      if ((el = t.closest('[data-cn-ytmore]'))) { e.preventDefault(); var c3 = ytCtx(el); if (c3) ytSearch(c3, true); return; }
      if ((el = t.closest('[data-cn-ytclose]'))) { e.preventDefault(); var c4 = ytCtx(el); if (c4) { c4.panel.hidden = true; c4.btn.setAttribute('aria-expanded', 'false'); stopPreviews(); } return; }
      if ((el = t.closest('[data-cn-ytuse]'))) { e.preventDefault(); var c5 = ytCtx(el); var card = el.closest('.cn-ytcard'); if (c5 && card) ytUse(c5, card); return; }
      if ((el = t.closest('[data-cn-ytprev]'))) {                                                  // 결과 카드의 미리보기
        e.preventDefault();
        var card2 = el.closest('.cn-ytcard'); if (!card2) return;
        var had = card2.querySelector('.cn-ytembed');
        stopPreviews(had ? null : card2);
        if (had) { had.remove(); var th = card2.querySelector('.cn-ytthumb'); if (th) th.hidden = false; return; }
        var th2 = card2.querySelector('.cn-ytthumb'); if (th2) th2.hidden = true;
        card2.insertAdjacentHTML('afterbegin', embed(card2.getAttribute('data-id')));
        return;
      }
      if ((el = t.closest('[data-cn-ytselprev]'))) {                                               // 고른 영상의 미리보기
        e.preventDefault();
        var sel = el.closest('[data-cn-ytpick]'); if (!sel) return;
        var cur = sel.querySelector('.cn-ytembed');
        stopPreviews(cur ? null : sel);
        if (cur) { cur.remove(); return; }
        sel.insertAdjacentHTML('beforeend', embed(sel.getAttribute('data-id')));
        return;
      }
      if ((el = t.closest('[data-cn-ytclear]'))) {
        e.preventDefault(); var c6 = ytCtx(el); if (c6) { c6.input.value = ''; fire(c6.input, 'input'); fire(c6.input, 'change'); renderPick(c6, ''); c6.pick.removeAttribute('data-id'); }
        return;
      }
      if ((el = t.closest('[data-ci-way]'))) {
        var wrap = el.closest('[data-v13-add]'), way = el.getAttribute('data-ci-way');
        $$('[data-ci-way]', wrap).forEach(function (b) { b.setAttribute('aria-selected', String(b === el)); });
        $$('[data-a13-p]', wrap).forEach(function (p) { p.hidden = p.getAttribute('data-a13-p') !== way; });
        if (way === 'past') importLoad($('[data-cn-import]', wrap));
        return;
      }
      var cbox = t.closest('[data-cn-import]');
      if (cbox) {
        if ((el = t.closest('[data-ci-view]'))) { importState(cbox).view = el.getAttribute('data-ci-view'); importState(cbox).more = 0; importRender(cbox); return; }
        if (t.closest('[data-ci-more]')) { importState(cbox).more += 80; importRender(cbox); return; }
        if (t.closest('[data-ci-retry]')) { importLoad(cbox); return; }
        if ((el = t.closest('[data-ci-drop]'))) { importPick(cbox, el.getAttribute('data-ci-drop'), false); importPicked(cbox); return; }
        if ((el = t.closest('[data-cn-pickall]'))) {
          var bs = $$('[data-ci-pick]:not(:disabled)', el.closest('.ci-body')), allOn = bs.every(function (b) { return b.checked; });
          bs.forEach(function (b) { importPick(cbox, b.getAttribute('data-ci-pick'), !allOn); }); importPicked(cbox); return;
        }
      }
      if ((el = t.closest('[data-cn-copy]'))) { e.preventDefault(); copyValue(el); return; }
      if ((el = t.closest('[data-cn-kakao]'))) { e.preventDefault(); kakaoCopy(el); return; }
      if ((el = t.closest('[data-cn-offopen]'))) {
        e.preventDefault();
        var card3 = el.closest('.ph-card') || document, panel = $('[data-cn-offpanel]', card3); if (!panel) return;
        var open = panel.hidden;
        panel.hidden = !open; el.setAttribute('aria-expanded', open ? 'true' : 'false');
        ['team', 'date', 'event'].forEach(function (k) { panel.setAttribute('data-' + k, el.getAttribute('data-' + k) || ''); });
        if (open) offRender(panel);
        return;
      }
      if ((el = t.closest('[data-cn-offstart]'))) { e.preventDefault(); var p1 = el.closest('[data-cn-offpanel]'); if (window.YNOff) window.YNOff.dl.start(offOpts(p1)); return; }
      if ((el = t.closest('[data-cn-offcancel]'))) { e.preventDefault(); if (window.YNOff) window.YNOff.dl.cancel(); return; }
      if ((el = t.closest('[data-cn-offclear]'))) {
        e.preventDefault();
        if (window.YNOff) window.YNOff.dl.clear().then(function () { $$('[data-cn-offopen]').forEach(function (b) { b.classList.remove('cn-on'); b.removeAttribute('title'); }); $$('[data-cn-offpanel]').forEach(offRender); });
        return;
      }
    });
    document.addEventListener('input', function (e) {
      var t = e.target; if (!t || !t.matches) return;
      if (t.matches('[data-cn-ytlink]')) { var c = ytCtx(t); if (c) syncPick(c, false); return; }
      if (t.matches('[data-cn-ytq]')) { t.removeAttribute('data-auto'); return; }
      if (t.matches('[data-cn-isearch]')) { var box = t.closest('[data-cn-import]'); if (box) { importState(box).more = 0; importRender(box); } return; }
    });
    document.addEventListener('change', function (e) {
      var t = e.target; if (!t || !t.matches) return;
      if (t.matches('[data-ci-pick]')) { var ib = t.closest('[data-cn-import]'); importPick(ib, t.getAttribute('data-ci-pick'), t.checked); importPicked(ib); return; }
      if (t.matches('[data-ci-sort]')) { var sb = t.closest('[data-cn-import]'); importState(sb).sort = t.value; importRender(sb); return; }
      if (t.matches('[data-cn-sametoggle]')) {
        var f = t.closest('[data-cn-same]'), b = f && $('.cn-samebody', f);
        if (b) b.hidden = !t.checked;
        return;
      }
    });
    document.addEventListener('keydown', function (e) {
      var t = e.target; if (!t || !t.matches) return;
      if (t.matches('[data-cn-ytq]') && e.key === 'Enter') { e.preventDefault(); var c = ytCtx(t); if (c) { t.removeAttribute('data-auto'); ytSearch(c, false); } }
      else if (t.matches('[data-cn-isearch]') && e.key === 'Enter') e.preventDefault();
      else if (t.matches('[data-cn-ytlink]') && e.key === 'Enter') e.preventDefault();       // 링크 칸에서 Enter 로 저장되지 않게
    });
    document.addEventListener('submit', function (e) {                                       // 곡을 하나도 안 골랐으면 보내지 않음
      var f = e.target; if (!f || !f.matches) return;
      if (f.matches('.cn-importform') && !$$('input[name="곡"]', f).length) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
  }

  /** 새로 들어온 칸 정리 — 링크가 이미 있는 칸은 건드리지 않고, 새 입력 폼만 초기 상태로 */
  function mountConti(root) {
  }


  /* ---------- 5) 콘티 순서 바꾸기 — [data-cn-reorder] 를 누르면 곡 카드가 한 줄로 접히고 손잡이(.cn-grip)가 나옵니다.
   *   손잡이를 끌어서(마우스 · 터치 — pointer 이벤트) 또는 손잡이에서 위·아래 방향키로 옮기고, "순서 저장"(폼 제출)을 누르면
   *   서버(/conti/songs/reorder)가 곡 ID 순서를 저장합니다. 폼은 spa.js 가 받아 제자리에서 화면을 다시 불러옴(보던 자리 유지). */
  function bindReorder() {
    if (window.__cnReorderBound) return; window.__cnReorderBound = true;
    var drag = null, scrollTimer = null;
    function boxOf(el) { var c = el.closest('.ph-card'); return c ? c.querySelector('[data-cn-sortable]') : null; }
    function barOf(box) { var c = box.closest('.ph-card'); return c ? c.querySelector('[data-cn-rbar]') : null; }
    function openBtnOf(box) { var c = box.closest('.ph-card'); return c ? c.querySelector('[data-cn-reorder]') : null; }
    function songs(box) { return [].slice.call(box.children).filter(function (c) { return c.classList && c.classList.contains('cn-song'); }); }
    function ids(box) { return songs(box).map(function (c) { return c.getAttribute('data-song') || ''; }); }
    function renumber(box) { songs(box).forEach(function (c, i) { var n = c.querySelector('.cn-no'); if (n) n.textContent = String(i + 1); }); }
    function enter(box) {
      box.__orig = ids(box); box.classList.add('cn-reorder');
      var bar = barOf(box), btn = openBtnOf(box); if (bar) bar.hidden = false; if (btn) btn.hidden = true;
    }
    function leave(box) {
      box.classList.remove('cn-reorder', 'cn-sorting');
      var bar = barOf(box), btn = openBtnOf(box); if (bar) bar.hidden = true; if (btn) btn.hidden = false;
    }
    window.__cnReorder = {                                        // 「콘티 고치기」 — 손잡이는 바로 켜 두고, 저장 줄은 실제로 옮겼을 때만 (public/js/conti14.js)
      enter: function (box) { if (!box.classList.contains('cn-reorder')) { enter(box); var b = barOf(box); if (b) b.hidden = true; } },
      leave: function (box) { if (box.classList.contains('cn-reorder')) { restore(box); leave(box); } }
    };
    function restore(box) {
      var by = {}; songs(box).forEach(function (c) { by[c.getAttribute('data-song')] = c; });
      (box.__orig || []).forEach(function (id) { if (by[id]) box.appendChild(by[id]); });
      renumber(box);
    }
    // 끌고 있는 카드를, 포인터가 이웃 카드의 가운데 선을 넘을 때마다 한 칸씩 옮깁니다 (빠르게 끌어도 따라가도록 안정될 때까지 반복)
    function place() {
      if (!drag) return;
      var card = drag.card, box = drag.box, moved = false, guard = 0;
      while (guard++ < 60) {
        var sibs = songs(box), i = sibs.indexOf(card), prev = sibs[i - 1], next = sibs[i + 1], r;
        if (prev && (r = prev.getBoundingClientRect()) && drag.y < r.top + r.height / 2) { box.insertBefore(card, prev); moved = true; continue; }
        if (next && (r = next.getBoundingClientRect()) && drag.y > r.top + r.height / 2) { box.insertBefore(card, next.nextSibling); moved = true; continue; }
        break;
      }
      if (moved) { renumber(box); var bar = barOf(box); if (bar) bar.hidden = false; }
    }
    function stopDrag() {
      if (!drag) return;
      clearInterval(scrollTimer); scrollTimer = null;
      drag.card.classList.remove('cn-dragging'); drag.box.classList.remove('cn-sorting');
      try { drag.grip.releasePointerCapture(drag.id); } catch (e) {}
      drag = null;
    }
    document.addEventListener('click', function (e) {
      var t = e.target; if (!t || !t.closest) return;
      var b;
      if ((b = t.closest('[data-cn-reorder]'))) { e.preventDefault(); var box = boxOf(b); if (box) enter(box); return; }
      if ((b = t.closest('[data-cn-rcancel]'))) { e.preventDefault(); var bx = boxOf(b); if (bx) { stopDrag(); restore(bx); leave(bx); if (document.documentElement.classList.contains('cn-editing')) window.__cnReorder.enter(bx); } return; }
    });
    document.addEventListener('pointerdown', function (e) {
      var g = e.target && e.target.closest ? e.target.closest('[data-cn-grip]') : null; if (!g) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      var card = g.closest('.cn-song'), box = card && card.parentNode;
      if (!box || !box.classList.contains('cn-reorder')) return;
      e.preventDefault();
      try { g.setPointerCapture(e.pointerId); } catch (x) {}
      drag = { card: card, box: box, grip: g, id: e.pointerId, y: e.clientY };
      card.classList.add('cn-dragging'); box.classList.add('cn-sorting');
      clearInterval(scrollTimer);
      scrollTimer = setInterval(function () {                       // 화면 위 · 아래 끝에 가까이 가면 같이 스크롤 (곡이 많은 긴 목록)
        if (!drag) return;
        var h = window.innerHeight || document.documentElement.clientHeight, edge = 70, dy = 0;
        if (drag.y < edge) dy = -Math.ceil((edge - drag.y) / 5); else if (drag.y > h - edge) dy = Math.ceil((drag.y - (h - edge)) / 5);
        if (dy) { window.scrollBy(0, dy); place(); }
      }, 16);
    });
    document.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      e.preventDefault(); drag.y = e.clientY; place();
    }, { passive: false });
    ['pointerup', 'pointercancel'].forEach(function (n) {
      document.addEventListener(n, function (e) { if (drag && e.pointerId === drag.id) stopDrag(); });
    });
    document.addEventListener('keydown', function (e) {           // 손잡이에서 ↑ ↓ — 마우스 · 터치 없이도 옮길 수 있게
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      var g = e.target && e.target.closest ? e.target.closest('[data-cn-grip]') : null; if (!g) return;
      var card = g.closest('.cn-song'), box = card && card.parentNode;
      if (!box || !box.classList.contains('cn-reorder')) return;
      e.preventDefault();
      var sibs = songs(box), i = sibs.indexOf(card);
      if (e.key === 'ArrowUp' && sibs[i - 1]) box.insertBefore(card, sibs[i - 1]);
      else if (e.key === 'ArrowDown' && sibs[i + 1]) box.insertBefore(card, sibs[i + 1].nextSibling);
      else return;
      renumber(box); var kb = barOf(box); if (kb) kb.hidden = false; g.focus();
    });
    // 저장 — spa.js 의 제출 처리보다 먼저(capture) 곡 ID 순서를 폼에 담음. 바뀐 게 없으면 보내지 않고 그냥 닫음
    document.addEventListener('submit', function (e) {
      var f = e.target; if (!f || !f.matches || !f.matches('[data-cn-rbar]')) return;
      var box = boxOf(f); if (!box) return;
      var now = ids(box);
      if (now.join(',') === (box.__orig || []).join(',')) { e.preventDefault(); e.stopPropagation(); leave(box); return; }
      var inp = f.querySelector('[data-cn-rids]'); if (inp) inp.value = now.join(',');
    }, true);
  }

  /* ================================================================ 지난 콘티에서 송폼 · 유튜브 · 악보만 따로 가져오기
     곡 "수정" 창 안 [data-cn-pull] — 열면 같은(비슷한) 제목의 지난 곡들을 /conti/songs/past.json 에서 받아, 항목마다 가져오기 버튼 (서버: POST /conti/songs/pull) */
  function mountPull(root) {
    $$('[data-cn-pull]:not([data-cn-pull-on])', root).forEach(function (box) {
      box.setAttribute('data-cn-pull-on', '1');
      var list = $('[data-cn-pulllist]', box), q = $('[data-cn-pullq]', box), tpl = $('template[data-cn-pullhidden]', box);
      var hidden = tpl ? tpl.innerHTML : '', teamIn = tpl ? tpl.content.querySelector('input[name="team"]') : null;
      var team = teamIn ? teamIn.value : '', self = box.getAttribute('data-id') || '', loaded = '', timer = 0;
      function md(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? (+m[2]) + '/' + (+m[3]) + (m[1] !== String(new Date().getFullYear()) ? ' ' + m[1] : '') : d; }
      function form(src, what, label, title) {
        return '<form method="post" action="/conti/songs/pull" class="cn-pullf">' + hidden + '<input type="hidden" name="source" value="' + esc(src) + '"><input type="hidden" name="what" value="' + what + '">' +
          '<button type="submit" class="cn-mini" title="' + esc(title || '') + '">' + esc(label) + '</button></form>';
      }
      function paint(items) {
        if (!items.length) { list.innerHTML = '<p class="ph-sub">가져올 지난 곡이 없어요. 다른 제목으로 찾아보세요.</p>'; return; }
        list.innerHTML = items.map(function (it) {
          var info = [it.key && 'Key ' + it.key, it.bpm && 'BPM ' + it.bpm].filter(Boolean).join(' · ');
          return '<div class="cn-pullitem"><div class="cn-pullhead"><b>' + esc(md(it.date)) + (it.ev ? ' ' + esc(it.ev) : '') + '</b> <span>' + esc(it.title) + '</span>' + (info ? ' <small>' + esc(info) + '</small>' : '') + '</div>' +
            (it.form ? '<div class="cn-pullrow"><span class="cn-pullv">' + esc(it.form.split(/\s*-\s*/).join(' › ')) + '</span>' + form(it.id, 'form', '송폼 가져오기', it.form) + '</div>' : '') +
            (it.yt ? '<div class="cn-pullrow"><span class="cn-pullv">' + esc(it.yt.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)) + '</span>' + form(it.id, 'yt', '유튜브 가져오기', it.yt) + '</div>' : '') +
            (it.sheets.length ? '<div class="cn-pullrow"><span class="cn-pullv">' + esc(it.sheets.slice(0, 3).join(', ') + (it.sheets.length > 3 ? ' 외 ' + (it.sheets.length - 3) + '개' : '')) + '</span>' + form(it.id, 'sheets', '악보 ' + it.sheets.length + '개 가져오기', it.sheets.join(', ')) + '</div>' : '') +
            '</div>';
        }).join('');
      }
      function load() {
        var term = (q && q.value || '').trim();
        if (!term) { list.innerHTML = '<p class="ph-sub">곡 제목을 넣어 주세요.</p>'; return; }
        if (term === loaded) return; loaded = term;
        list.innerHTML = '<p class="ph-sub">불러오는 중…</p>';
        getJson('/conti/songs/past.json?team=' + encodeURIComponent(team) + '&q=' + encodeURIComponent(term) + '&exclude=' + encodeURIComponent(self))
          .then(function (d) { if (loaded === term) paint((d && d.items) || []); })
          .catch(function () { list.innerHTML = '<p class="ph-sub">불러오지 못했어요.</p>'; loaded = ''; });
      }
      box.addEventListener('toggle', function () { if (box.open) load(); });
      if (q) q.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(load, 350); });
      box.addEventListener('submit', function (e) { var b = e.target.querySelector('button'); if (b) { b.disabled = true; b.textContent = '가져오는 중…'; } });
    });
  }

  function mountAll() {
    bindDelegated();
    bindReorder();
    var root = document;
    mountFormBuilders(root);
    mountConti(root);
    mountOffline(root);
    wireAtTags(root);
    wireAtTagPreview(root);
    mountYtPlay(root);
    mountSplit(root);
    mountPull(root);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll);
  else mountAll();
  if (!window.__cnPlayAtBound) {                               // 곡 줄 "▶ 듣기" — 화면이 바뀌어도(spa) 한 번만 붙임
    window.__cnPlayAtBound = true;
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-cn-playat]') : null; if (!b) return;
      var scope = (b.closest && b.closest('.pc-target')) || document, box = scope.querySelector('[data-cn-yplay-on]') || document.querySelector('[data-cn-yplay-on]');
      if (box && box._playAt && box._playAt(b.getAttribute('data-cn-playat'))) { e.preventDefault(); return; }
      window.open('https://youtu.be/' + encodeURIComponent(b.getAttribute('data-cn-playat')), '_blank', 'noopener');   // 플레이어가 없는 화면이면 유튜브로
    });
  }
  /* ---------- 4) 유튜브 이어 듣기 — 이 예배의 곡들을 콘티 순서대로 한 플레이어에서 이어 재생 ---------- */
  var ytApi = null;                                           // YouTube IFrame API 는 한 번만 불러옴
  function loadYtApi(cb) {
    if (window.YT && window.YT.Player) return cb();
    if (ytApi) return ytApi.push(cb);
    ytApi = [cb];
    var prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () { try { if (prev) prev(); } catch (e) {} var q = ytApi; ytApi = null; q.forEach(function (f) { try { f(); } catch (e) {} }); };
    var s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true;
    s.onerror = function () { var q = ytApi || []; ytApi = null; q.forEach(function (f) { try { f(null); } catch (e) {} }); };
    document.head.appendChild(s);
  }
  function escH(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function mountYtPlay(root) {
    root.querySelectorAll('[data-cn-yplay]:not([data-cn-yplay-on])').forEach(function (box) {
      box.setAttribute('data-cn-yplay-on', '1');
      var items = []; try { items = JSON.parse(box.getAttribute('data-items') || '[]'); } catch (e) {}
      var panel = box.querySelector('[data-cn-yplayer]'), btn = box.querySelector('[data-cn-yplay-open]');
      if (!items.length || !panel || !btn) return;
      var player = null, cur = 0, built = false, bad = {}, form = null;
      /* v9.6 — 송폼 태그 (Intro · V1 · C · B …): 들으면서 표시해 두면 팀 모두가 그 부분부터 바로 · 구간 반복 (public/worship/ytform.js) */
      var team = box.getAttribute('data-team') || '', ytv = box.getAttribute('data-ytv') || '';
      function ytfReq(method, body, vid) {
        var url = '/conti/ytform?team=' + encodeURIComponent(team) + (vid ? '&vid=' + encodeURIComponent(vid) : '');
        return fetch(url, { method: method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined })
          .then(function (r) { return r.json(); }).then(function (j) { if (!j || !j.ok) throw new Error((j && j.error) || '실패했어요.'); return j.result; });
      }
      function loadYtForm(cb) {
        if (window.YNYtForm) return cb();
        var s = document.createElement('script'); s.src = '/worship/ytform.js?v=' + encodeURIComponent(ytv); s.onload = function () { cb(); }; s.onerror = function () { /* 태그 없이도 재생은 그대로 */ };
        document.head.appendChild(s);
      }
      function mountForm() {
        var host = panel.querySelector('[data-cn-yform]'); if (!host || !items[cur]) return;
        loadYtForm(function () {
          if (form || !window.YNYtForm) return;
          var pl = function () { return player && player.getCurrentTime ? player : null; };
          form = window.YNYtForm.mount(host, {
            vid: items[cur].id, title: items[cur].t, songForm: items[cur].f || '',
            api: { load: function (v) { return ytfReq('GET', null, v); }, save: function (v, t, tags, at) { return ytfReq('POST', { vid: v, title: t, tags: tags, baseAt: at }); } },
            player: {
              time: function () { var p = pl(); try { return p ? +p.getCurrentTime() : null; } catch (e) { return null; } },
              seek: function (t) { var p = pl(); try { if (p) p.seekTo(t, true); } catch (e) {} },
              play: function () { var p = pl(); try { if (p) p.playVideo(); } catch (e) {} },
              duration: function () { var p = pl(); try { return p ? +p.getDuration() || 0 : 0; } catch (e) { return 0; } }
            }
          });
        });
      }
      /* 곡 들어보기 기록 — 한 곡을 45초 넘게 듣거나 끝까지 들으면 "들음" (홈 "다음 섬김" 카드의 곡 들어보기 3/4) */
      var sent = {};
      function heard(vids) {
        vids = vids.filter(function (v) { return v && !sent[v]; }); if (!vids.length) return;
        vids.forEach(function (v) { sent[v] = 1; });
        try { fetch('/conti/listened?team=' + encodeURIComponent(team), { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vids: vids }) }).catch(function () {}); } catch (e) { /* 기록은 덤 */ }
      }
      var ext = box.querySelector('a.cn-ybig[href*="watch_videos"]');
      if (ext) ext.addEventListener('click', function () { heard(items.map(function (x) { return x.id; })); });   // 유튜브 앱으로 재생목록을 열면 그 곡들 모두
      var tick = setInterval(function () {
        if (!document.body.contains(box)) return clearInterval(tick);
        if (!player || !player.getCurrentTime || !items[cur] || sent[items[cur].id]) return;
        try { if (player.getPlayerState && player.getPlayerState() === 1 && +player.getCurrentTime() >= 45) heard([items[cur].id]); } catch (e) {}
      }, 5000);
      function label(it) { return ((it.k === '설교 후' || it.k === '폐회송') ? it.k + ' · ' : '') + it.t; }
      function paint() {
        var now = panel.querySelector('[data-cn-ynow]'); if (now) now.textContent = label(items[cur]);
        panel.querySelectorAll('.cn-yq li').forEach(function (li, i) { li.classList.toggle('on', i === cur); li.classList.toggle('bad', !!bad[i]); var x = li.querySelector('.x'); if (x) x.textContent = bad[i] ? '재생 불가' : (i === cur ? '재생 중' : ''); });
      }
      function play(i, auto) {
        if (i < 0 || i >= items.length) return;
        cur = i; paint();
        if (player && player.loadVideoById) { if (auto === false) player.cueVideoById(items[i].id); else player.loadVideoById(items[i].id); }
        if (form) form.setVid(items[i].id, items[i].t, items[i].f || '');
      }
      function next(from) { for (var i = (from == null ? cur : from) + 1; i < items.length; i++) if (!bad[i]) return play(i); }
      function prev() { for (var i = cur - 1; i >= 0; i--) if (!bad[i]) return play(i); }
      function build() {
        built = true;
        panel.innerHTML = '<div class="cn-yframe"><div data-cn-yslot></div></div>' +
          '<div class="cn-ynow"><b data-cn-ynow></b><button type="button" class="cn-mini" data-cn-yprev>이전 곡</button><button type="button" class="cn-mini" data-cn-ynext>다음 곡</button></div>' +
          '<div data-cn-yform></div>' +
          '<ul class="cn-yq">' + items.map(function (it, i) { return '<li><button type="button" data-cn-yi="' + i + '"><span class="n">' + (it.n || it.k || '결단') + '</span><span class="t">' + escH(it.t) + '</span><span class="x"></span></button></li>'; }).join('') + '</ul>' +
          '<p class="ph-sub" data-cn-ymsg hidden></p>';
        paint(); mountForm();
        loadYtApi(function (ok) {
          var msg = panel.querySelector('[data-cn-ymsg]');
          if (ok === null || !window.YT || !window.YT.Player) { msg.hidden = false; msg.textContent = '유튜브 플레이어를 불러오지 못했어요. 「더 보기」의 「유튜브 재생목록」을 눌러 주세요.'; return; }
          player = new window.YT.Player(panel.querySelector('[data-cn-yslot]'), {
            videoId: items[cur].id, width: '100%', height: '100%',
            playerVars: { playsinline: 1, rel: 0, autoplay: 1 },
            events: {
              onStateChange: function (e) { if (e.data === 0) { if (items[cur]) heard([items[cur].id]); next(); } },          // 한 곡이 끝나면 다음 곡
              onError: function () { bad[cur] = true; paint(); msg.hidden = false; msg.textContent = '"' + items[cur].t + '" 은(는) 유튜브에서 이 화면 재생을 막아 두었어요 — 다음 곡으로 넘어가요.'; next(); },
            },
          });
        });
      }
      /* 곡 줄의 "▶ 듣기" — 플레이어를 펼치고 그 곡부터 재생 */
      box._playAt = function (vid) {
        var i = -1; items.forEach(function (it, k) { if (i < 0 && it.id === vid) i = k; });
        if (i < 0) return false;
        delete bad[i];
        if (panel.hidden) { panel.hidden = false; btn.setAttribute('aria-expanded', 'true'); }
        if (!built) { cur = i; build(); } else play(i);
        try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { box.scrollIntoView(); }
        return true;
      };
      if (location.hash === '#yt' && window.__cnYtHash !== location.href) {       // 홈 "유튜브 이어 듣기" (…#yt) — 플레이어를 펼친 채로, 그 자리로
        window.__cnYtHash = location.href;
        setTimeout(function () { if (panel.hidden) btn.click(); try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {} }, 150);
      }
      btn.addEventListener('click', function () {
        var open = panel.hidden;
        panel.hidden = !open; btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open && !built) build();
        if (!open && player && player.pauseVideo) { try { player.pauseVideo(); } catch (e) {} }
        else if (open && player && player.playVideo) { try { player.playVideo(); } catch (e) {} }
      });
      panel.addEventListener('click', function (e) {
        var t = e.target.closest ? e.target.closest('button') : null; if (!t) return;
        if (t.hasAttribute('data-cn-yprev')) prev();
        else if (t.hasAttribute('data-cn-ynext')) next();
        else if (t.hasAttribute('data-cn-yi')) { delete bad[Number(t.getAttribute('data-cn-yi'))]; play(Number(t.getAttribute('data-cn-yi'))); }
      });
    });
  }


  /* ---------- 5) 패키지 악보 곡별 나누기 — PDF 글자에서 곡 제목이 처음 나오는 쪽을 찾아 곡마다 쪽 범위를 채워 줌 (고칠 수 있음) ---------- */
  var pdfLoad = null;
  function loadPdfjs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfLoad) return pdfLoad;
    pdfLoad = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = '/vendor/pdfjs/pdf.min.js';
      s.onload = function () { try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js'; ok(window.pdfjsLib); } catch (e) { no(e); } };
      s.onerror = function () { pdfLoad = null; no(new Error('load')); };
      document.head.appendChild(s);
    });
    return pdfLoad;
  }
  function normT(t) { return String(t || '').normalize('NFC').toLowerCase().replace(/[\s\-_.·,!?'"()\[\]~:;/\\]+/g, ''); }
  /** 페이지 글자(줄마다) → 곡마다 시작 페이지 (못 찾으면 0). 줄이 제목으로 시작하는 페이지 우선, 없으면 제목이 들어 있는 페이지.
   *  표지 · 목차처럼 여러 곡 제목이 모여 있는 페이지는(그 곡들이 다른 페이지에도 있으면) 건너뜀. 파일 안 순서가 콘티와 달라도 됨 */
  function findStarts(pages, titles) {
    var nts = titles.map(normT), full = pages.map(function (ls) { return ls.join(''); });
    function has(p, t) { return t.length > 1 && full[p].indexOf(t) >= 0; }
    var uniq = nts.filter(function (t, i) { return t && nts.indexOf(t) === i; });
    var toc = pages.map(function (_, p) {
      var here = uniq.filter(function (t) { return has(p, t); });
      return here.length >= 2 && here.every(function (t) { return pages.some(function (_, q) { return q !== p && has(q, t); }); });
    });
    return nts.map(function (t) {
      if (t.length < 2) return 0;
      var loose = 0;
      for (var p = 0; p < pages.length; p++) {
        if (toc[p]) continue;
        if (pages[p].some(function (l) { return l.replace(/^\d{1,2}/, '').indexOf(t) === 0 || l.indexOf(t) === 0; })) return p + 1;
        if (!loose && has(p, t)) loose = p + 1;
      }
      return loose;
    });
  }
  function rangesFromStarts(starts, total) {
    return starts.map(function (a) {
      if (!a) return '';
      var next = Math.min.apply(null, starts.filter(function (x) { return x > a; }).concat(total + 1));
      return specOf(a, next - 1);
    });
  }
  function specOf(a, b) { return a >= b ? String(a) : a + '-' + b; }
  function pagesIn(spec, n) {
    var o = []; String(spec || '').split(',').forEach(function (part) {
      var m = /^\s*(\d{1,3})\s*(?:[-~–]\s*(\d{1,3}))?\s*$/.exec(part); if (!m) return;
      for (var p = +m[1], e = Math.min(n || 500, m[2] ? +m[2] : +m[1]); p <= e; p++) if (p > 0 && o.indexOf(p) < 0) o.push(p);
    }); return o.sort(function (a, b) { return a - b; });
  }
  function toSpec(list) {
    var o = []; for (var i = 0; i < list.length;) { var j = i; while (list[j + 1] === list[j] + 1) j++; o.push(specOf(list[i], list[j])); i = j + 1; }
    return o.join(',');
  }
  function pageLines(c) {
    var rows = []; c.items.forEach(function (x) { if (!x.str || !x.str.trim()) return; var y = x.transform[5], r = rows.filter(function (q) { return Math.abs(q.y - y) < 4; })[0]; if (!r) rows.push(r = { y: y, t: [] }); r.t.push(x); });
    return rows.map(function (r) { return normT(r.t.sort(function (a, b) { return a.transform[4] - b.transform[4]; }).map(function (x) { return x.str; }).join('')); }).filter(Boolean);
  }
  function mountSplit(root) {
    root.querySelectorAll('form[data-cn-split]:not([data-cn-split-on])').forEach(function (box) {
      box.setAttribute('data-cn-split-on', '1');
      var src = box.getAttribute('data-src'), hint = $('[data-cn-splithint]', box), body = $('[data-cn-splitbody]', box), host = $('[data-cn-splitthumbs]', box), go = $('[data-cn-splitgo]', box);
      var inputs = $$('[data-cn-pages]', box), pdf = null, texts = null, n = 0, cur = 0, tk = 0;
      function say(t, bad) { hint.textContent = t; hint.classList.toggle('bad', !!bad); }
      function ranges() { return inputs.map(function (i) { return pagesIn(i.value, n); }); }
      function paint() {
        var rg = ranges(), cnt = rg.filter(function (r) { return r.length; }).length;
        inputs.forEach(function (x, i) { x.closest('[data-cn-splitrow]').classList.toggle('cur', i === cur); });
        $$('[data-p]', host).forEach(function (b) {
          var p = +b.getAttribute('data-p'), own = []; rg.forEach(function (r, i) { if (r.indexOf(p) >= 0) own.push(i); });
          b.classList.toggle('on', own.length > 0); b.classList.toggle('cur', own.indexOf(cur) >= 0);
          $('span', b).textContent = own.length ? own.map(function (i) { return inputs[i].getAttribute('data-cn-pages'); }).join(' · ') : '—';
        });
        go.textContent = cnt ? cnt + '곡 페이지 연결 저장' : '페이지 연결 모두 풀기';
      }
      /* 페이지를 누르면 — 고른 곡이 거기서 시작 (다음 곡 앞까지). 이미 그 곡의 페이지면 거기까지로 줄임 */
      function tap(p) {
        var rg = ranges(), mine = rg[cur];
        if (mine.length > 1 && mine.indexOf(p) >= 0 && p !== mine[0]) { inputs[cur].value = toSpec(mine.filter(function (x) { return x <= p; })); return paint(); }
        var end = n;
        rg.forEach(function (r, i) {
          if (i === cur || !r.length) return;
          if (r.indexOf(p) >= 0 && r[0] < p) { inputs[i].value = toSpec(r.filter(function (x) { return x < p; })); return; }       // 앞 곡은 여기 앞까지만
          if (r[0] > p) end = Math.min(end, r[0] - 1);
        });
        inputs[cur].value = specOf(p, end);
        var order = inputs.map(function (_, k) { return (cur + 1 + k) % inputs.length; }).filter(function (i) { return i !== cur && !inputs[i].value.trim(); });      // 비어 있는 다음 곡으로 (악보가 없는 곡 먼저)
        var nx = order.filter(function (i) { return !inputs[i].hasAttribute('data-own'); })[0]; if (nx == null) nx = order[0];
        if (nx != null) cur = nx;
        paint();
      }
      function thumbs() {
        var my = ++tk, k = 0; host.innerHTML = '';
        for (var p = 1; p <= Math.min(n, 80); p++) {
          var b = document.createElement('button'); b.type = 'button'; b.className = 'cn-splitth'; b.setAttribute('data-p', p); b.setAttribute('aria-label', p + '페이지 — 고른 곡이 시작하는 페이지로');
          b.innerHTML = '<canvas width="120" height="156"></canvas><i>' + p + '</i><span>—</span>'; host.appendChild(b);
        }
        (function next() {
          if (my !== tk || ++k > host.children.length) return;
          var cv = $('canvas', host.children[k - 1]);
          pdf.getPage(k).then(function (pg) { var v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 240 / v0.width }); cv.width = v.width; cv.height = v.height; return pg.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise; }).then(next, next);
        })();
      }
      function fill(all) {
        var titles = inputs.map(function (i) { return i.getAttribute('data-cn-pages'); });
        if (!texts.some(function (t) { return t.join('').length > 3; })) { say('전체 ' + n + '페이지 — 스캔한 악보라 글자를 읽을 수 없어요. 곡이 시작하는 페이지를 순서대로 눌러 주세요.'); return paint(); }
        var st = findStarts(texts, titles), res = rangesFromStarts(st, n), hit = 0, miss = [];
        inputs.forEach(function (x, i) {
          if (!res[i]) { if (all) x.value = ''; if (!x.hasAttribute('data-own')) miss.push(titles[i]); return; }
          hit++; if (all || !x.hasAttribute('data-own')) x.value = res[i];
        });
        cur = Math.max(0, inputs.findIndex(function (x) { return !x.value.trim() && !x.hasAttribute('data-own'); }));
        say('전체 ' + n + '페이지 · ' + hit + '곡을 찾았어요.' + (miss.length ? ' 못 찾은 곡: ' + miss.join(', ') + ' — 시작하는 페이지를 눌러 주세요.' : ' 맞는지 보고 저장을 누르세요.'));
        paint();
      }
      function open(data) {
        var my = ++tk; pdf = null; texts = null; say('악보를 읽는 중…');
        loadPdfjs().then(function (lib) { return lib.getDocument(data).promise; }).then(function (doc) {
          var jobs = []; for (var p = 1; p <= doc.numPages; p++) jobs.push(doc.getPage(p).then(function (pg) { return pg.getTextContent(); }).then(pageLines, function () { return []; }));
          return Promise.all(jobs).then(function (t) {
            if (my !== tk) return;
            pdf = doc; texts = t; n = doc.numPages; body.hidden = false;
            if (box.getAttribute('data-has') === '1') { say('전체 ' + n + '페이지. 곡을 고르고 시작하는 페이지를 누르면 바뀌어요.'); paint(); } else fill(false);
            thumbs(); paint();
          });
        }).catch(function () { if (my !== tk) return; body.hidden = false; host.innerHTML = ''; paint(); say('미리보기를 열지 못했어요. 곡마다 페이지를 직접 적어 주세요 (예: 2-3).', true); });
      }
      var det = box.closest('[data-cn-splitbox]');
      if (det) det.addEventListener('toggle', function () { if (det.open && !pdf) open({ url: src, withCredentials: true }); });
      host.addEventListener('click', function (e) { var b = e.target.closest('[data-p]'); if (b) tap(+b.getAttribute('data-p')); });
      inputs.forEach(function (x, i) { x.addEventListener('focus', function () { cur = i; paint(); }); x.addEventListener('input', paint); });
      $('[data-cn-splitauto]', box).addEventListener('click', function () { if (texts) fill(true); });
    });
  }

  /* ---------- 6) 곡 카드 "악보 보기" — 누르면 이 곡에 붙은 악보가 쭉 펼쳐짐 (PDF 는 쪽마다 그림 · 사진은 그대로).
   *  처음 펼칠 때만 받아서 그리고(서버 대역폭 아끼려고 미리 받지 않음), 다시 누르면 접기만 ---------- */
  function svRender(box) {
    if (box.getAttribute('data-cn-sv-on')) return;
    box.setAttribute('data-cn-sv-on', '1');
    var host = box.querySelector('[data-cn-svpages]'), src = box.getAttribute('data-src'), name = box.getAttribute('data-name') || '악보';
    function fail() { host.innerHTML = '<p class="cn-svwait">악보를 불러오지 못했어요. 위 제목을 눌러 새 창에서 열어 보세요.</p>'; box.removeAttribute('data-cn-sv-on'); }
    fetch(src, { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(function (b) {
      var type = String(b.type || '');
      if (/^image\//.test(type)) {
        var url = URL.createObjectURL(b);
        host.innerHTML = '<img class="cn-svpage" alt="' + escH(name) + '" src="' + url + '">';
        return;
      }
      return b.arrayBuffer().then(function (buf) {
        return loadPdfjs().then(function (lib) { return lib.getDocument({ data: new Uint8Array(buf) }).promise; });
      }).then(function (doc) {
        host.innerHTML = '';
        var w = Math.max(320, host.clientWidth || 640), dpr = Math.min(2, window.devicePixelRatio || 1);
        var chain = Promise.resolve();
        for (var p = 1; p <= doc.numPages; p++) (function (n) {
          var fig = document.createElement('figure'); fig.className = 'cn-svfig';
          var cv = document.createElement('canvas'); cv.className = 'cn-svpage'; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', name + ' ' + n + '페이지');
          fig.appendChild(cv);
          if (doc.numPages > 1) { var cap = document.createElement('figcaption'); cap.textContent = n + ' / ' + doc.numPages; fig.appendChild(cap); }
          host.appendChild(fig);
          chain = chain.then(function () { return doc.getPage(n); }).then(function (pg) {
            var v0 = pg.getViewport({ scale: 1 }), sc = (w / v0.width) * dpr, v = pg.getViewport({ scale: sc });
            cv.width = Math.round(v.width); cv.height = Math.round(v.height);
            cv.style.aspectRatio = v.width + ' / ' + v.height;
            return pg.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise;
          });
        })(p);
        return chain;
      });
    }).catch(fail);
  }
  document.addEventListener('click', function (e) {
    var c = e.target && e.target.closest ? e.target.closest('[data-cn-svclose]') : null;
    if (c) {                                                                     // 펼친 악보 맨 아래 「악보 접기」 — 접고, 그 곡 카드로 돌아감
      e.preventDefault();
      var w0 = c.closest('[data-song]') || c.closest('.ph-songsheets'), p0 = w0 && w0.querySelector('[data-cn-svpanel]'), o0 = w0 && w0.querySelector('[data-cn-svopen]');
      if (p0) p0.hidden = true; if (o0) o0.setAttribute('aria-expanded', 'false');
      var card = (w0 && (w0.closest('[data-song]') || w0)), r = card.getBoundingClientRect();
      if (r.top < 0) window.scrollTo({ top: window.scrollY + r.top - 72, behavior: 'smooth' });
      return;
    }
    var b = e.target && e.target.closest ? e.target.closest('[data-cn-svopen]') : null; if (!b) return;
    e.preventDefault();
    var wrap = b.closest('[data-song]') || b.closest('.ph-songsheets'), panel = wrap && wrap.querySelector('[data-cn-svpanel]'); if (!panel) return;
    var open = panel.hidden;
    panel.hidden = !open; b.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) panel.querySelectorAll('[data-cn-sv]').forEach(svRender);
  });

  document.addEventListener('ph:content-updated', mountAll);
})();

/* ---------- 메뉴의 "예배 콘티" 탭에 못 본 변경 개수 붙이기 ----------
   서버(/conti/changes.json)가 다가오는 주일 콘티에서 내가 마지막으로 본 뒤 다른 사람이 바꾼 개수를 알려 줍니다 (세는 것만 — 확인 처리는 콘티를 열 때).
   페이지가 처음 뜰 때와 탭을 바꿔 끼울 때(ph:content-updated)마다 다시 확인합니다. */
(function () {
  var busy = false;
  function paint(tab, n) {
    var old = tab.querySelector('.cn-navdot'); if (old) old.remove();
    if (n > 0) {
      var d = document.createElement('i'); d.className = 'cn-navdot'; d.textContent = n > 9 ? '9+' : String(n);
      d.setAttribute('aria-label', '콘티에 못 본 변경 ' + n + '건'); tab.appendChild(d);
    }
  }
  function check() {
    if (busy) return;
    var tab = document.querySelector('[data-ph-tab="conti"]'); if (!tab) return;
    var h = tab.getAttribute('href') || ''; var i = h.indexOf('?');
    var path = i < 0 ? h : h.slice(0, i), qs = i < 0 ? '' : h.slice(i);
    busy = true;
    fetch(path.replace(/\/$/, '') + '/changes.json' + qs, { credentials: 'same-origin', headers: { 'X-PH-Partial': '1' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { var t = document.querySelector('[data-ph-tab="conti"]'); if (t && d && d.ok) paint(t, Number(d.n) || 0); })
      .catch(function () {})
      .then(function () { busy = false; });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check); else check();
  document.addEventListener('ph:content-updated', function () { setTimeout(check, 250); });
})();
