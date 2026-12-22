/**
 * 라이브 악보 더하기 (2026-12-22) — 청년부 앱 · Praise Broadcast Hub 가 똑같은 파일을 씁니다 (한쪽을 고치면 다른 쪽에도 그대로 복사)
 * ------------------------------------------------------------
 *  YNLivePlus.mount(P)  ← practice.js 가 화면을 만든 뒤 한 번 부름
 *   · 레코딩       P.recList.open(btn)   팀이 올린 연습 · 예배 녹음을 악보를 보면서 듣기 (이 곡 것이 먼저, 창을 닫아도 이어서 나옴)
 *   · BPM 알림     'bpmnote'             누군가 BPM 을 바꾸면 아래쪽에 알림 + 「나도 맞추기」
 *   · 곡 정보 알림 P.songNote()          누군가 송폼 · 곡 BPM 을 저장하면 아래쪽에 알림
 *   · 송폼 고치기  P.formEdit.open(btn)  라이브 악보에서 바로 고쳐 저장 → 콘티에 반영
 *   · 필기 메뉴    고른 필기 위에 뜨는 작은 메뉴(고치기 · 스타일 · 복사 · 복제 · 나만/팀 · 지우기) · 길게 누르면 붙여넣기 · 「⋯」 필기 설정
 */
(function (root) {
  'use strict';
  var doc = root.document;
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function I(n) { return root.YNIcon ? root.YNIcon.get(n) : ''; }
  function hon(n) { n = String(n || '').trim() || '팀원'; try { if (root.YNHon && root.YNHon.say) return root.YNHon.say(n); } catch (e) { /* 이름 그대로 */ } return n + ' 님이'; }
  function norm(s) { s = String(s == null ? '' : s); try { s = s.normalize('NFC'); } catch (e) { /* 옛 브라우저 */ } return s.toLowerCase().replace(/\.[a-z0-9]{2,4}$/, '').replace(/[^0-9a-z\u3131-\uD7A3]+/g, ''); }
  function mmss(s) { s = Math.max(0, Math.floor(+s || 0)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  /** 창 안에서 누른 것이 악보 · 단축키로 새지 않게 */
  function guard(node, keysPass) {
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'wheel'].forEach(function (k) { node.addEventListener(k, function (e) { e.stopPropagation(); }, { passive: true }); });
    if (!keysPass) node.addEventListener('keydown', function (e) { if (e.key !== 'Escape') e.stopPropagation(); });      // keysPass — 고른 필기 메뉴: 단추를 누른 뒤에도 Ctrl+Z · Delete 가 그대로 되게
  }

  /* 단추 아래에 붙는 작은 창 — 바깥을 누르거나 Esc 로 닫힘. 화면 밖으로 나가지 않게 자리를 잡음 */
  function popover(P, cls, label) {
    var el = P.el, box = null, anchor = null, onClose = null;
    function outside(e) { if (!box) return; var t = e.target; if (box.contains(t) || (anchor && anchor.contains && anchor.contains(t))) return; close(); }
    function key(e) { if (e.key === 'Escape' && box) { e.preventDefault(); e.stopPropagation(); close(); } }
    function place() {
      if (!box) return;
      var er = el.getBoundingClientRect(), w = box.offsetWidth, hh = box.offsetHeight, a = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : null;
      if (!a || !a.width) a = { left: er.right - 60, right: er.right - 12, top: er.top, bottom: er.top + 58, width: 48 };
      var x = Math.min(Math.max(8, a.left - er.left + a.width / 2 - w / 2), er.width - w - 8), y = a.bottom - er.top + 8;
      if (y + hh > er.height - 8) y = Math.max(8, er.height - hh - 8);
      box.style.left = Math.round(Math.max(8, x)) + 'px'; box.style.top = Math.round(y) + 'px';
    }
    function open(a, html, done) {
      close(); anchor = a || null; onClose = done || null;
      box = doc.createElement('section'); box.className = 'lp-pop ' + cls; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', label); box.innerHTML = html;
      guard(box); el.appendChild(box); place();
      doc.addEventListener('pointerdown', outside, true); doc.addEventListener('keydown', key, true); root.addEventListener('resize', place);
      return box;
    }
    function close() {
      if (!box) return; var b = box, f = onClose; box = null; onClose = null; b.remove();
      doc.removeEventListener('pointerdown', outside, true); doc.removeEventListener('keydown', key, true); root.removeEventListener('resize', place);
      if (f) f();
    }
    P.on('close', close);
    return { open: open, close: close, place: place, get box() { return box; } };
  }

  /* ============================================================ 레코딩 (연습 녹음 듣기) */
  function mountRec(P) {
    var el = P.el, btn = el.querySelector('.pv-recbtn'), pop = popover(P, 'lp-rec', '레코딩'), au = null, cur = null, drag = false;
    function list() { return (P.opts.recs || []).filter(function (r) { return r && r.play && r.kind !== '참고'; }); }
    function score(r) { var s = P.song && P.song(), a = norm(r.title), b = norm(s && s.title); if (!a || !b || b.length < 2) return 0; return a === b ? 2 : a.indexOf(b) >= 0 ? 1 : 0; }
    function sorted() { return list().map(function (r, i) { return { r: r, i: i, s: score(r) ? 1 : 0 }; }).sort(function (a, b) { return b.s - a.s || a.i - b.i; }); }
    function audio() {
      if (au) return au;
      au = new root.Audio(); au.preload = 'none';
      ['play', 'pause', 'ended', 'waiting', 'playing', 'loadedmetadata'].forEach(function (k) { au.addEventListener(k, sync); });
      au.addEventListener('timeupdate', time);
      au.addEventListener('error', function () { if (!cur) return; cur = null; sync(); P.toast('녹음을 재생하지 못했어요. 인터넷 연결을 확인해 주세요.', true); });
      return au;
    }
    function playing() { return !!(au && cur && !au.paused && !au.ended); }
    function row(x) {
      var r = x.r, on = cur === r.play;
      return '<div class="lp-rrow' + (on ? ' on' : '') + '" data-src="' + h(r.play) + '"><button type="button" class="lp-rgo" data-r="go" aria-label="' + h(r.title) + ' 재생"><i class="' + (on && playing() ? 'pa' : 'pl') + '"></i></button>' +
        '<div class="lp-rtx"><b>' + h(r.title) + '</b><small>' + h([r.kind, r.by].filter(Boolean).join(' · ')) + '</small></div></div>' +
        (on ? '<div class="lp-rbar"><button type="button" data-r="-10" aria-label="10초 뒤로">−10</button><span class="lp-rt0">' + mmss(au && au.currentTime) + '</span><input type="range" min="0" max="1000" value="0" aria-label="재생 위치"><span class="lp-rt1">' + mmss(au && au.duration) + '</span><button type="button" data-r="10" aria-label="10초 앞으로">+10</button></div>' : '');
    }
    function html() {
      var L = sorted(), mine = L.filter(function (x) { return x.s; }), rest = L.filter(function (x) { return !x.s; });
      return '<header><b>레코딩</b><button type="button" class="lp-x" data-r="x" aria-label="닫기">' + I('close') + '</button></header><div class="lp-rlist">' +
        (mine.length ? '<h5>이 곡</h5>' + mine.map(row).join('') : '') + (rest.length ? '<h5>' + (mine.length ? '다른 녹음' : '이 예배 녹음') + '</h5>' + rest.map(row).join('') : '') +
        (L.length ? '' : '<p class="lp-empty">아직 올라온 녹음이 없어요.<br>콘티 화면에 녹음을 올리면 여기서 바로 들을 수 있어요.</p>') + '</div>' +
        (P.liveRec ? '<div class="lp-foot"><button type="button" class="lp-line" data-r="mic">' + I('mic') + '이 기기로 녹음하기</button></div>' : '');
    }
    function paint() { if (!pop.box) return; var sc = pop.box.querySelector('.lp-rlist'), y = sc ? sc.scrollTop : 0; pop.box.innerHTML = html(); sc = pop.box.querySelector('.lp-rlist'); if (sc) sc.scrollTop = y; time(); pop.place(); }
    function sync() { if (btn) { btn.classList.toggle('playing', playing()); btn.setAttribute('aria-pressed', playing() ? 'true' : 'false'); } paint(); }
    function time() {
      if (!pop.box || !au || drag) return; var r = pop.box.querySelector('.lp-rbar input'); if (!r) return; var d = isFinite(au.duration) ? au.duration : 0;
      r.value = d ? Math.round(au.currentTime / d * 1000) : 0; r.style.setProperty('--fill', (r.value / 10) + '%');
      pop.box.querySelector('.lp-rt0').textContent = mmss(au.currentTime); pop.box.querySelector('.lp-rt1').textContent = d ? mmss(d) : '–:––';
    }
    function go(src) {
      var a = audio();
      if (cur === src) { if (a.paused) a.play().catch(function () {}); else a.pause(); return; }
      try { P.closeYt(); } catch (e) { /* 유튜브 소리와 겹치지 않게 */ }
      cur = src; a.src = src; a.play().catch(function (e) { if (e && e.name === 'NotAllowedError') P.toast('한 번 더 눌러 주세요.', false, 1600); }); sync();
    }
    function onClick(e) {
      var b = e.target.closest ? e.target.closest('button,.lp-rrow') : null; if (!b) return; var r = b.getAttribute('data-r');
      if (r === 'x') pop.close();
      else if (r === 'mic') { pop.close(); if (au) au.pause(); P.liveRec.open(); }
      else if (r === '-10' || r === '10') { if (au) au.currentTime = Math.max(0, Math.min((isFinite(au.duration) ? au.duration : 1e9) - 0.2, au.currentTime + (+r))); time(); }
      else { var w = b.closest('.lp-rrow'); if (w) go(w.getAttribute('data-src')); }
    }
    function open(b) {
      if (pop.box) { pop.close(); return; }
      var x = pop.open(b && b.offsetParent && !b.closest('.pv-drawer') ? b : btn, html(), function () { if (btn) btn.setAttribute('aria-expanded', 'false'); });
      if (btn) btn.setAttribute('aria-expanded', 'true');
      x.addEventListener('click', onClick);
      x.addEventListener('input', function (e) { if (e.target.type !== 'range') return; drag = true; e.target.style.setProperty('--fill', (e.target.value / 10) + '%'); if (au && isFinite(au.duration)) x.querySelector('.lp-rt0').textContent = mmss(au.duration * e.target.value / 1000); });
      x.addEventListener('change', function (e) { if (e.target.type !== 'range') return; drag = false; if (au && isFinite(au.duration)) au.currentTime = au.duration * e.target.value / 1000; });
      time();
    }
    P.on('song', function () { paint(); });
    P.on('close', function () { if (au) { cur = null; try { au.pause(); au.removeAttribute('src'); au.load(); } catch (e) { /* 무시 */ } } });
    return { open: open, close: pop.close, stop: function () { if (au) au.pause(); }, count: function () { return list().length; } };
  }

  /* ============================================================ 아래쪽 알림 (BPM · 송폼이 바뀜) */
  function mountNotice(P) {
    var el = P.el, box = null, t = 0, act = null;
    function hide() { clearTimeout(t); if (!box) return; var b = box; box = null; act = null; b.classList.remove('in'); setTimeout(function () { b.remove(); }, 180); }
    /** o: { ic, title(html), sub, btn, on, ms } — 새 알림이 오면 앞의 것을 바꿔 보여 줌 */
    function show(o) {
      clearTimeout(t);
      if (!box) { box = doc.createElement('div'); box.className = 'lp-note'; box.setAttribute('role', 'status'); guard(box, true); (el.querySelector('.pv-main') || el).appendChild(box); box.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('button') : null; if (!b) return; var f = b.getAttribute('data-k') === 'do' ? act : null; hide(); if (f) f(); }); }
      act = o.on || null;
      box.innerHTML = '<span class="lp-nic">' + I(o.ic) + '</span><span class="lp-ntx"><b>' + o.title + '</b>' + (o.sub ? '<small>' + h(o.sub) + '</small>' : '') + '</span>' + (o.btn ? '<button type="button" class="lp-ndo" data-k="do">' + h(o.btn) + '</button>' : '') + '<button type="button" class="lp-nx" data-k="x" aria-label="닫기">' + I('close') + '</button>';
      requestAnimationFrame(function () { if (box) box.classList.add('in'); });
      t = setTimeout(hide, o.ms || 6500);
    }
    function same(title) { var s = P.song && P.song(); return !title || !s || norm(s.title) === norm(title); }
    function flash() { Array.prototype.forEach.call(el.querySelectorAll('.pv-form-bpm,.pv-lv-bpm b,.pv-metbpm,.cd-nv b'), function (n) { n.classList.remove('pv-bpmchg'); void n.offsetWidth; n.classList.add('pv-bpmchg'); }); }
    P.on('bpmnote', function (m) {
      if (!m || !(m.bpm >= 30) || (P.manual && P.manual())) return;                     // 🔒 혼자 보기 중에는 받지 않음
      var rt = P.rt(); if (rt && rt.me && m.by === rt.me.name) return;                   // 내 다른 기기
      /* 클릭 컨트롤 따라가기 · 팀 설정으로 이미 같은 빠르기가 됐는지 잠깐 뒤에 봄 */
      setTimeout(function () {
        var here = same(m.title), now = P.bpmNow ? P.bpmNow() : 0, eq = here && now === m.bpm;
        show({ ic: 'metronome', title: '<span class="lp-bpm">' + (m.was ? m.was + ' → ' : '') + '<em>' + m.bpm + '</em></span> BPM', sub: hon(m.by) + ' ' + (m.title ? '「' + m.title + '」 ' : '') + 'BPM을 바꿨어요' + (eq ? ' · 내 클릭도 맞춰졌어요' : ''),
          btn: here && !eq && P.bpmSet ? '나도 맞추기' : '', on: function () { var r = P.bpmSet(m.bpm); if (!r || r.ok !== false) P.toast('내 클릭을 ' + m.bpm + ' BPM으로 맞췄어요', false, 1500); } });
        if (here) flash();
      }, 260);
    });
    P.songNote = function (s, patch, was, by) {
      if (!s || !patch) return; var what = [], b = P.bpmOf ? P.bpmOf(patch.bpm) : 0, wb = was && P.bpmOf ? P.bpmOf(was.bpm) : 0;
      if (patch.form != null && String(patch.form) !== String(was && was.form || '')) what.push('송폼');
      if (patch.bpm != null && b !== wb) what.push('BPM' + (b ? ' ' + (wb ? wb + ' → ' : '') + b : ''));
      if (patch.link != null) what.push('유튜브 링크');
      if (!what.length) return;
      var fm = what[0] === '송폼';
      show({ ic: fm ? 'form' : 'metronome', title: h('「' + s.title + '」 ' + what.join(' · ')) + ' 바뀜', sub: hon(by) + ' 바꿨어요' + (fm && s.form && root.YNForm && root.YNForm.pretty ? ' — ' + root.YNForm.pretty(s.form) : ''), btn: fm && same(s.title) && P.formEdit ? '송폼 보기' : '', on: function () { P.formEdit.open(); }, ms: 7000 });
      if (same(s.title)) flash();
    };
    P.on('close', hide);
    return { show: show, hide: hide };
  }

  /* ============================================================ 송폼 고치기 */
  function mountForm(P) {
    var el = P.el, back = null, fb = null, idx = -1, base = '', dirty = false, busy = false;
    function song() { return P.songs[idx] || null; }
    function msg(t, bad) { var m = back && back.querySelector('.lp-fmsg'); if (m) { m.textContent = t || ''; m.className = 'lp-fmsg' + (bad ? ' bad' : ''); } }
    function paintWho() {
      var team = P.canTeam && P.canTeam(), n = back.querySelector('.lp-fwho'), g = back.querySelector('[data-k="save"]');
      n.textContent = P.opts.readOnly ? '보기 전용이에요.' : team ? '저장하면 콘티와 팀 모두의 악보에 바로 반영돼요.' : '팀 송폼은 팀장 · 인도자가 고칠 수 있어요. 지금 저장하면 내 화면에만 보여요.';
      g.textContent = team ? '저장' : '나에게만 저장'; g.hidden = !!P.opts.readOnly;
    }
    function fill(i) {
      idx = i; var s = song(); base = String(s && s.form || ''); dirty = false;
      back.querySelector('.lp-fsong').value = String(i);
      if (fb) { fb.destroy(); fb = null; }
      fb = root.YNForm.mount(back.querySelector('.lp-fb'), { value: base, onChange: function (str) { dirty = str !== root.YNForm.stringify(root.YNForm.parse(base)); msg(''); } });
      msg('');
    }
    function open() {
      if (!root.YNForm || !root.YNForm.mount) { P.toast('송폼 도구를 불러오지 못했어요. 새로고침해 주세요.', true); return; }
      if (!P.songs.length) { P.toast('이 콘티에는 아직 곡이 없어요.', true); return; }
      if (back) return;
      back = doc.createElement('div'); back.className = 'ak-modal lp-fm'; back.setAttribute('role', 'presentation');
      back.innerHTML = '<section class="ak-mbox" role="dialog" aria-modal="true" aria-label="송폼 고치기"><header class="ak-mh">' + I('form') + '<b>송폼</b><select class="lp-fsong" aria-label="곡">' + P.songs.map(function (s, i) { return '<option value="' + i + '">' + h((i + 1) + '. ' + s.title) + '</option>'; }).join('') + '</select><button type="button" class="ak-x" data-k="x" aria-label="닫기">' + I('close') + '</button></header>' +
        '<div class="ak-mbody"><div class="lp-fnew" hidden></div><div class="lp-fb"></div></div>' +
        '<div class="lp-ff"><div class="lp-fi"><div class="lp-fmsg" role="status"></div><div class="lp-fwho"></div></div><button type="button" class="ak-btn" data-k="x">취소</button><button type="button" class="ak-go k" data-k="save">저장</button></div></section>';
      guard(back); el.appendChild(back);
      back.addEventListener('click', function (e) {
        if (e.target === back) { ask(); return; }
        var b = e.target.closest ? e.target.closest('[data-k]') : null; if (!b) return; var k = b.getAttribute('data-k');
        if (k === 'x') ask(); else if (k === 'save') save(); else if (k === 'take') { back.querySelector('.lp-fnew').hidden = true; fill(idx); }
      });
      back.addEventListener('keydown', function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ask(); } });
      back.querySelector('.lp-fsong').addEventListener('change', function (e) { var n = +e.target.value; if (dirty && !root.confirm('저장하지 않은 송폼이 있어요. 다른 곡으로 넘어갈까요?')) { e.target.value = String(idx); return; } fill(n); });
      fill(Math.max(0, P.songIdx())); paintWho();
      try { back.querySelector('.ak-x').focus({ preventScroll: true }); } catch (e) { /* 덤 */ }
    }
    function ask() { if (busy) return; if (dirty && !root.confirm('저장하지 않은 송폼이 있어요. 닫을까요?')) return; close(); }
    function close() { if (!back) return; if (fb) { fb.destroy(); fb = null; } back.remove(); back = null; dirty = false; busy = false; }
    function save() {
      if (busy || !fb) return; var v = fb.get(); if (!dirty) { close(); return; }
      if (v.length > 300) { msg('송폼이 너무 길어요. 조금 줄여 주세요.', true); return; }
      busy = true; msg('저장하는 중…'); var g = back.querySelector('[data-k="save"]'); g.disabled = true;
      P.saveSongInfo(idx, { form: v }, function (ok, err) { busy = false; if (!back) return; g.disabled = false; if (ok) { dirty = false; close(); } else msg((err && err.message) || '저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.', true); }, true);
    }
    /* 고치는 동안 다른 사람이 같은 곡 송폼을 저장하면 — 내가 아직 안 고쳤으면 그대로 바꿔 보이고, 고치는 중이면 알려만 줌 */
    P.on('songedit', function (s, remote) {
      if (!back || !remote || s !== song()) return;
      if (String(s.form || '') === base) return;
      if (!dirty) { fill(idx); msg('방금 바뀐 송폼으로 새로 보여드려요.'); return; }
      var n = back.querySelector('.lp-fnew'); n.hidden = false; n.innerHTML = '<span>고치는 동안 팀에서 송폼이 바뀌었어요. 저장하면 내 것으로 바뀌어요.</span><button type="button" class="ak-btn" data-k="take">바뀐 송폼 보기</button>';
    });
    P.on('songs', function () { if (back && !P.songs[idx]) close(); });
    P.on('close', close);
    return { open: open, close: close, isOpen: function () { return !!back; } };
  }

  /* ============================================================ 필기 — 고른 것 위의 작은 메뉴 · 붙여넣기 · 필기 설정 */
  function mountSel(P) {
    var el = P.el, bar = null, sig = '', tick = 0, dead = false, pasteEl = null, pasteT = 0, more = popover(P, 'lp-tm', '필기 설정');
    function hideBar() { if (bar) { bar.remove(); bar = null; } sig = ''; }
    function hidePaste() { clearTimeout(pasteT); if (pasteEl) { pasteEl.remove(); pasteEl = null; } }
    function b(k, ic, t, cls) { return '<button type="button" data-k="' + k + '"' + (cls ? ' class="' + cls + '"' : '') + ' title="' + t + '" aria-label="' + t + '">' + I(ic) + '<span>' + t + '</span></button>'; }
    function put(node, x, y, w) {                                                        // x · y: 화면 좌표(가운데 위)
      var m = (el.querySelector('.pv-stage') || el).getBoundingClientRect(), er = el.getBoundingClientRect(), bw = node.offsetWidth, bh = node.offsetHeight;
      var top = y - bh - (w ? 40 : 14); if (top < m.top + 6) top = Math.min(m.bottom - bh - 8, y + (w || 0) + 22);      // 위에는 손잡이 · 쓴 사람 이름표가 있으므로 조금 띄움
      node.style.left = Math.round(Math.max(m.left + 6, Math.min(m.right - bw - 6, x - bw / 2)) - er.left) + 'px'; node.style.top = Math.round(top - er.top) + 'px';
    }
    function upd() {
      var an = P.anno(), t = P.tool ? P.tool() : '';
      if (dead || P.opts.readOnly || !an || !an.selRect || (t !== 'select' && t !== 'lasso') || (P.worship && P.worship())) { hideBar(); return; }
      var r = null; try { r = an.selRect(); } catch (e) { r = null; }
      if (!r) { hideBar(); return; }
      hidePaste();
      var s = [r.t, r.n, r.layer, r.can].join('|');
      if (!bar || s !== sig) {
        hideBar(); sig = s; bar = doc.createElement('div'); bar.className = 'lp-sel'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', '고른 필기');
        bar.innerHTML = (r.multi && r.n > 1 ? '<em>' + r.n + '개</em>' : '') + (r.can && r.t === 'text' ? b('edit', 'text', '글자 고치기') : '') + (r.can && !r.multi ? b('style', 'sliders', '스타일') : '') + b('copy', 'copy', '복사') + b('dup', 'plus', '복제') +
          (r.can ? (r.layer === 'mine' ? b('team', 'together', '팀에 보이기') : b('mine', 'lock', '나만 보기로')) + b('del', 'trash', '지우기', 'del') : '');
        guard(bar, true); el.appendChild(bar);
        bar.addEventListener('click', function (e) {
          var x = e.target.closest ? e.target.closest('button') : null; if (!x) return; var k = x.getAttribute('data-k');
          if (k === 'edit') an.editText(); else if (k === 'style') P.styleOpen(x); else if (k === 'copy') P.copySel(); else if (k === 'dup') P.dupSel(); else if (k === 'team' || k === 'mine') P.selTo(k); else if (k === 'del') P.delSel();
          if (k !== 'style') upd();
        });
      }
      put(bar, r.x + r.w / 2, r.y, r.h);
    }
    tick = setInterval(upd, 130);
    P.on('tool', upd); P.on('toolsrender', function () { requestAnimationFrame(upd); });
    P.on('holdempty', function (m) {
      hidePaste(); if (!m || P.opts.readOnly) return; var an = P.anno(); if (!an.hasClip || !an.hasClip()) { P.toast('복사해 둔 필기가 없어요 — 필기를 고르고 「복사」를 먼저 눌러 주세요', false, 2200); return; }
      var n = an.clipCount ? an.clipCount() : 1;
      pasteEl = doc.createElement('div'); pasteEl.className = 'lp-sel lp-paste'; pasteEl.innerHTML = b('paste', 'paste', n > 1 ? n + '개 붙여넣기' : '여기에 붙여넣기'); guard(pasteEl, true); el.appendChild(pasteEl);
      put(pasteEl, m.cx, m.cy, 0);
      pasteEl.addEventListener('click', function () { hidePaste(); P.pasteAt({ x: m.x, y: m.y }); upd(); });
      pasteT = setTimeout(hidePaste, 5000);
    });
    function down(e) { if (pasteEl && !pasteEl.contains(e.target)) hidePaste(); }
    doc.addEventListener('pointerdown', down, true);

    /* 「⋯」 필기 설정 */
    function saveTxt() { var st = P.status ? P.status() : {}; if (st.unsent || st.minePending) return '저장하는 중… (' + ((st.unsent || 0) + (st.minePending || 0)) + ')'; if (!st.savedAt) return '필기는 자동으로 저장돼요'; var d = new Date(st.savedAt); return '자동 저장됨 ' + d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); }
    P.toolMore = function (btn) {
      if (more.box) { more.close(); return; }
      var date = P.getScope() === 'date', mine = P.getLayer() === 'mine';
      var box = more.open(btn, '<h5>필기가 붙는 곳</h5><div class="lp-seg" role="group" aria-label="필기가 붙는 곳"><button type="button" data-k="song" aria-pressed="' + !date + '">이 곡에 계속</button><button type="button" data-k="date" aria-pressed="' + date + '"' + (P.opts.room ? '' : ' disabled') + '>이 날 콘티만</button></div>' +
        '<button type="button" class="lp-line" data-k="tomine">' + I('lock') + '팀 필기를 나만 보기로 옮기기</button>' +
        '<button type="button" class="lp-line" data-k="panel">' + I('sliders') + '보이는 필기 · 펜 설정</button>' +
        '<button type="button" class="lp-line del" data-k="clear">' + I('trash') + '현재 페이지의 ' + (mine ? '「나만 보기」' : '내 팀') + ' 필기 지우기</button>' +
        '<p class="lp-empty sm">' + h(saveTxt()) + '</p>');
      box.addEventListener('click', function (e) {
        var x = e.target.closest ? e.target.closest('button') : null; if (!x || x.disabled) return; var k = x.getAttribute('data-k');
        if (k === 'song' || k === 'date') { P.setScope(k); more.close(); P.toast(k === 'date' ? '이제부터 쓰는 필기는 이 날 콘티에서만 보여요' : '이제부터 쓰는 필기는 이 곡 악보에 계속 붙어 있어요', false, 2000); }
        else if (k === 'tomine') { more.close(); P.toMineAll(); }
        else if (k === 'panel') { more.close(); P.showTab('anno'); }
        else if (k === 'clear') { more.close(); var n = P.anno().clearPage(P.getLayer(), false); P.toast(n ? n + '개를 지웠어요 — ↶ 로 되돌릴 수 있어요' : '이 페이지에는 지울 내 필기가 없어요', false, 2200); P.refreshTools(); }
      });
    };
    P.on('close', function () { dead = true; clearInterval(tick); hideBar(); hidePaste(); doc.removeEventListener('pointerdown', down, true); });
    return { update: upd };
  }

  function mount(P) {
    var out = {};
    [['recList', mountRec], ['notice', mountNotice], ['formEdit', mountForm], ['selMenu', mountSel]].forEach(function (x) {
      try { P[x[0]] = out[x[0]] = x[1](P); } catch (e) { if (root.console) root.console.warn('[liveplus ' + x[0] + ']', e); }
    });
    return out;
  }
  root.YNLivePlus = { mount: mount, norm: norm };
}(typeof self !== 'undefined' ? self : this));
