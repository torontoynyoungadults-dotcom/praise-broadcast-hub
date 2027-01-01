/**
 * 세션 / 연습 — 찬양 악보를 크게 열어 필기 · 송폼 · 클릭 · 음정을 한 화면에서 쓰는 전체 화면 뷰어 (가사 도구는 허브 화면으로 옮김)
 * ------------------------------------------------------------
 *  YNPractice.open({ token, room, sheets:[{id,name}], songs:[{title,key,bpm,form}], start:악보ID, canEdit, callServer })
 *
 *  · 레이아웃: 📱 태블릿(큰 버튼 · 펜 우선 · 화면 가장자리 탭으로 넘김 · 도구 막대 떠 있음)  /  💻 컴퓨터(위 도구줄 · 오른쪽 패널 · 단축키)
 *  · 페이지 컨트롤(구 리더) - 팔로워: 페이지 컨트롤이 넘기는 악보 · 페이지 · 확대를 모두가 따라감. "따라가기" 스위치로 사람마다 끌 수 있음 (끄면 내 화면은 그대로)
 *  · 필기: anno.js (펜 · 형광펜 · 글자/코드 · 기호). 팀 공유는 rt.js(Socket.io)로 실시간, 나만 보기는 서버(구글 시트)에 저장
 *  · 패널(송폼 · 클릭 · 음정 · 함께)은 practice-panels.js 에 있습니다
 * 실시간 연결이 없어도(오프라인 · 서버 문제) 혼자 보기 · 나만 보기 필기는 그대로 동작합니다.
 */
(function (root) {
  'use strict';
  var doc = root.document;

  /* ------------------------------------------------------------ 작은 도구 */
  function ls(k, v) { try { if (v === undefined) return root.localStorage.getItem('yn.pv.' + k); root.localStorage.setItem('yn.pv.' + k, v); } catch (e) { /* 저장이 막힌 브라우저 */ } return null; }
  /* 기본값 정리 v11 — 예전 버전이 컴퓨터에서 "자동으로" 써 둔 오른쪽 패널 열림(side=1)을 기기마다 한 번만 지움 (tools/patch-live-defaults.js) */
  (function () { try { var s = root.localStorage; if (s.getItem('yn.pv.dv') === null) { if (s.getItem('yn.pv.side') === '1') s.removeItem('yn.pv.side'); s.setItem('yn.pv.dv', '11'); } } catch (e) { /* 저장이 막힌 브라우저 */ } }());
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function I(n, c) { return root.YNIcon ? root.YNIcon.get(n, c) : ''; }       // v8.3 — 직접 그린 아이콘 (icons.js)
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  var scripts = {};
  function loadScript(src, ready) {
    if (ready && ready()) return Promise.resolve();
    if (scripts[src]) return scripts[src];
    return (scripts[src] = new Promise(function (res, rej) {
      var s = doc.createElement('script'); s.src = src; s.async = true;
      s.onload = function () { res(); }; s.onerror = function () { delete scripts[src]; rej(new Error('필요한 도구를 불러오지 못했습니다 (' + src + ')')); };
      doc.head.appendChild(s);
    }));
  }
  function detectLayout() {
    var saved = ls('layout');
    if (saved === 'tablet' || saved === 'computer') return saved;
    var coarse = false; try { coarse = root.matchMedia('(pointer: coarse)').matches; } catch (e) {}
    /* v9.15 — 아이패드는 키보드 · 트랙패드를 붙이면 (pointer: coarse) 가 꺼지거나 "데스크톱용 사파리"로 보여 컴퓨터 화면이 되고, 컴퓨터 화면은 손바닥 무시가 꺼져 있었음 */
    var nav = root.navigator || {}, ipad = /iPad/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && (nav.maxTouchPoints || 0) > 1);
    return ipad || (coarse && root.innerWidth < 1400) || root.innerWidth < 900 ? 'tablet' : 'computer';
  }
  /** 송폼 칸(V1, C2 …)에서 클릭 큐 이름으로 */
  var CUE_MAP = { V: 'v1', V1: 'v1', V2: 'v2', V3: 'v3', V4: 'v4', 'C(Voice)': 'cvoice', C: 'c', C2: 'c2', C3: 'c3', PC: 'pc', PC2: 'pc2', B: 'b', B1: 'b', B2: 'b2', Intro: 'intro',   // V842 — C2 → Chorus 2 · Inst → Instrumental
    Itld: 'itld', Inst: 'inst', Out: 'end', End: 'end', Coda: 'end', Vamp: 'vamp', Turn: 'vamp', Solo: 'solo', Break: 'break', Prayer: 'prayer', KeyUp: 'keyup', Tag: 'tag',
    RepC: 'repc', HalfC: 'halfc', LastL: 'lastl', Once: 'once', OneBar: 'onebar', LastC: 'lastc', VOnly: 'vonly', Drums: 'drums', Build: 'build', Down: 'die', Ferm: 'ferm', Slow: 'slow', Hold: 'hold', BigEnd: 'bigend' };   // V838 — 송폼에 넣은 콜아웃 칸 (formb.js)
  /* 마디 수를 콜아웃에 붙이는 칸 — 간주 · 연주 ("Interlude 2 measures"). 클릭이 큐 id 뒤 "~m2" 를 읽어 이어서 부름 */
  var MEAS_CUES = { itld: 1, inst: 1 };
  function withBars(id, bars) { bars = Math.round(Number(bars)); return id && MEAS_CUES[id] && bars >= 1 && bars <= 16 ? id + '~m' + bars : id; }
  function cueIdFor(k, bars) { return withBars(CUE_MAP[k] || null, bars); }
  /** v7.3 — 송폼 창에서 칸을 눌렀을 때의 큐: V1 → v1(Verse 1) · V2 → v2 · 그냥 "V" 는 앞에서 몇 번째 V 인지로 (1절 → 2절 → 3절). 대소문자 무시 */
  function cueForToken(tokens, i) {
    var k = String((tokens[i] || {}).k || '').trim(); if (!k) return null;
    if (/^v$/i.test(k)) { var n = 1; for (var j = 0; j < i; j++) if (/^v$/i.test(String((tokens[j] || {}).k || '').trim())) n++; return 'v' + Math.min(n, 4); }   // 4절까지 (Verse 4)
    var m = k.match(/^v(\d)$/i); if (m) return +m[1] >= 1 && +m[1] <= 4 ? 'v' + m[1] : 'v4';
    var bars = (tokens[i] || {}).bars;                            // 반복(×2 · ×3 …)은 콜아웃에 넣지 않음 — 그 칸 이름만. 마디 수는 간주 · 연주에만
    if (CUE_MAP[k]) return withBars(CUE_MAP[k], bars);
    var low = k.toLowerCase(); for (var key in CUE_MAP) if (key.toLowerCase() === low) return withBars(CUE_MAP[key], bars);
    return null;
  }
  /* 2026-12 — 맥에서 올린 파일 이름은 한글이 풀어 쓴(NFD) 꼴이라 제목과 안 맞았음 → NFC 로 합치고, + ＋ & · 따옴표 같은 기호는 모두 뺌 */
  /** "OOO 님이" — 찬양방송팀 허브는 목사님 호칭(YNHon)을 따름 */
  function hon(n) { n = String(n || '팀'); try { if (root.YNHon && root.YNHon.say) return root.YNHon.say(n); } catch (e) { /* 아래 */ } return n + ' 님이'; }
  function normName(s) { return (String(s || '').normalize ? String(s || '').normalize('NFC') : String(s || '')).toLowerCase().replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^0-9a-zÀ-ɏЀ-ӿ぀-ヿㄱ-ㆎ一-鿿가-힣]/g, ''); }
  /** 악보 파일 이름에서 어느 곡인지 짐작 (제목이 파일 이름에 들어 있으면) */
  function guessSong(name, songs) {
    var n = normName(name), best = -1, bl = 0, hit = [];
    (songs || []).forEach(function (s, i) { var t = normName(s.title); if (t.length >= 2 && n.indexOf(t) >= 0) { hit.push(t); if (t.length > bl) { best = i; bl = t.length; } } });
    var distinct = hit.filter(function (t, k) { return hit.indexOf(t) === k && !hit.some(function (o) { return o !== t && o.indexOf(t) >= 0; }); });      // 같은 곡이 콘티 · 결단에 두 번 있어도 한 곡으로      // v8.28 — 여러 곡 제목이 든 이름은 묶음 악보라 한 곡으로 짐작하지 않음
    if (distinct.length > 1) return -1;
    if (best < 0) { var p = namePart(name, songs); if (p) best = p.i; }        // 2026-11 — 파일 이름이 곡 제목의 일부 (전심으로.jpg → 「전심으로 With All I Am」)
    if (best < 0 && !hit.length) best = fuzzySong(n, songs, 4);               // 2026-12 — 「기쁘다 구주 + 참 반가운 신도여」 처럼 제목을 줄여 쓴 이름도
    return best;
  }
  /** 2026-12 — 글자가 조금 다른 제목 찾기: 제목의 두 글자 묶음(기쁘 · 쁘다 · 다구 …)이 얼마나 들어 있나.
   *  0.6 이상이고 두 번째 후보보다 확실히(0.2) 높을 때만 그 곡. 짧은 제목(minLen 글자 미만)은 빼고 */
  function fuzzySong(n, songs, minLen) {
    n = String(n || '').slice(0, 120); if (n.length < 3) return -1;
    var sc = [], seen = {};
    (songs || []).forEach(function (s, i) {
      var t = normName(s.title).slice(0, 60); if (t.length < minLen || seen[t] != null) return; seen[t] = i;
      var got = 0, all = 0, used = {};
      for (var a = 0; a + 1 < t.length; a++) { var bg = t.substr(a, 2); if (used[bg]) continue; used[bg] = 1; all++; if (n.indexOf(bg) >= 0) got++; }
      if (all) sc.push({ i: i, v: got / all });
    });
    sc.sort(function (x, y) { return y.v - x.v; });
    return sc.length && sc[0].v >= 0.6 && (sc.length < 2 || sc[0].v - sc[1].v >= 0.2) ? sc[0].i : -1;
  }
  /** 파일 이름(번호 뗀)이 곡 제목 안에 들어 있으면 { i: 곡 번호, at: 제목 안의 위치 } — 한 곡만 맞을 때만 */
  function namePart(name, songs) {
    var raw = (String(name || '').normalize ? String(name || '').normalize('NFC') : String(name || '')).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[\s_\-.]*\(?\s*(?:p|pg|page|part)?\s*\d{1,2}\s*\)?$/i, '');
    var n = normName(raw); if (n.length < 3) return null;
    var hit = null, cnt = 0, seen = {};
    (songs || []).forEach(function (s, i) { var t = normName(s.title); if (seen[t]) return; seen[t] = 1; var at = t.indexOf(n); if (t.length > n.length && at >= 0) { cnt++; if (!hit) hit = { i: i, at: at }; } });
    return cnt === 1 ? hit : null;
  }

  var TOOLS = [
    { t: 'none', ic: 'hand', n: '이동' }, { t: 'pen', ic: 'pen', n: '펜' }, { t: 'hl', ic: 'hl', n: '형광펜' }, { t: 'select', ic: 'select', n: '선택·이동' }, { t: 'lasso', ic: 'lasso', n: '올가미' }, { t: 'text', ic: 'text', n: '글자' },
    { t: 'sym', ic: 'note', n: '기호 · 음표' }, { t: 'fbox', ic: 'tag', n: '송폼 라벨' }, { t: 'eraser', ic: 'eraser', n: '지우개' }, { t: 'white', ic: 'whiteout', n: '흰 지우개' }
  ];
  var current = null;
  /* v9.16 — 유튜브 단추: 누구나 알아보는 빨간 둥근 네모 + 흰 ▶ (외부 그림 없이 SVG) */
  var YT_ICON = '<svg class="pv-yticon" viewBox="0 0 28 20" width="24" height="17" aria-hidden="true" focusable="false"><rect x="0.5" y="0.5" width="27" height="19" rx="5.2" fill="#FF0000"/><path d="M11.2 5.6v8.8l7.6-4.4z" fill="#FFFFFF"/></svg>';
  function themeBtnHtml(light) { return I(light ? 'moon' : 'sun') + '<span class="pv-mt">' + (light ? '어두운 화면으로' : '밝은 화면으로') + '</span>'; }

  /* ------------------------------------------------------------ 성능 (허브 v5)
     · 악보 파일 바이트를 화면(연습 창) 밖에서도 잠깐 기억합니다 — 허브 화면이 한가할 때 첫 악보를 미리 받아 두면(warm)
       "세션 / 연습 시작"을 눌렀을 때 내려받기를 기다리지 않습니다. 최근 BYTE_MAX 개만, 오래된 것부터 버림.
     · PDF 도구(pdf.js)도 한가할 때 미리 불러 둡니다 (처음 열 때 큰 스크립트를 읽느라 멈칫하던 부분)
     · 휴대폰으로 찍은 큰 사진 악보(예: 4000×3000)는 화면에 필요한 크기(긴 변 IMG_MAX)로 한 번만 줄여 둡니다.
       필기 좌표는 페이지 전체 기준(0~1)이라 줄여도 필기 위치 · 다른 사람 화면과의 동기화는 그대로입니다. */
  var BYTES = new Map(), BYTE_MAX = 12, IMG_MAX = 2800, PROG = {};          // v9.9 — 6 → 12 (한 주 악보 전부를 기억해 두어 2 · 3번째 악보도 바로)
  function mbText(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB'; }
  /* 2026-12-31 — 「나만 보는 악보」 바로 뜨게
     · 방금 고른 파일은 서버에 올리기를 기다리지 않고 이 기기의 파일로 바로 엽니다. 다 올라가면 임시 번호(~local-…)를 진짜 악보 번호로 바꿉니다
     · 내 악보 목록은 기기에 기억해 두어(사람 · 예배마다) 라이브 악보를 열자마자 보이고, 서버 목록이 오면 맞춥니다 */
  var LOCALB = new Map(), localSeq = 0, MINE_KEY = 'yn.mine.list.v1';
  function isLocalId(id) { return String(id == null ? '' : id).indexOf('~local-') === 0; }
  function mineWho(o) { var t = (o.me || '') + '|' + (o.legacySplit ? 'hub' : String(o.token || '').slice(0, 24)), n = 0; for (var i = 0; i < t.length; i++) n = (n * 31 + t.charCodeAt(i)) | 0; return (n >>> 0).toString(36) + '|' + (o.room || ''); }
  function mineAll() { try { var a = JSON.parse(root.localStorage.getItem(MINE_KEY) || '{}'); return a && typeof a === 'object' ? a : {}; } catch (e) { return {}; } }
  function mineListGet(o) { if (o.legacySplit) return null; var e = mineAll()[mineWho(o)]; return e && Array.isArray(e.l) ? e.l : null; }      // (찬양방송팀 허브는 화면을 열 때 서버가 목록을 함께 줌)
  function mineListPut(o, list) {
    if (o.legacySplit || !o.token || !o.room) return;
    try {
      var a = mineAll(), k = mineWho(o); delete a[k];
      if (list.length) a[k] = { at: Date.now(), l: list.map(function (x) { return { id: x.id, name: x.name }; }) };
      Object.keys(a).sort(function (x, y) { return (a[y].at || 0) - (a[x].at || 0); }).slice(30).forEach(function (x) { delete a[x]; });
      root.localStorage.setItem(MINE_KEY, JSON.stringify(a));
    } catch (e) { /* 저장이 막혀도 서버 목록으로 */ }
  }
  /** 콘티 화면이 한가할 때 — 내 악보 목록과 그 파일을 미리 (라이브 악보를 처음 여는 기기에서도 바로) */
  function warmMine(o) {
    if (!o || !o.token || !o.room || !o.callServer) return;
    o.callServer('worshipMySheets', [o.token, o.room], function (r) {
      if (!r || !Array.isArray(r.sheets)) return; mineListPut(o, r.sheets);
      r.sheets.slice(0, 3).reduce(function (p, x) { return p.then(function () { return sheetBytes(x.id).catch(function () { /* 덤 */ }); }); }, Promise.resolve());
    }, function () { /* 덤 */ });
  }
  /** 방금 올린 악보를 이 기기의 악보 보관함(서비스워커)에도 — 다음에 열 때 다시 받지 않게 */
  function keepOnDevice(id, buf, type) {
    if (!root.caches) return;
    ['yn-sheets-v1', 'ph-sheets-v1'].forEach(function (nm) {
      root.caches.has(nm).then(function (y) { if (y) return root.caches.open(nm).then(function (c) { return c.put('/sheet/' + encodeURIComponent(id), new Response(buf, { headers: { 'Content-Type': type, 'Content-Length': String(buf.byteLength) } })); }); }).catch(function () { /* 덤 */ });
    });
  }
  function sheetBytes(id) {
    if (isLocalId(id)) return LOCALB.get(id) || Promise.reject(new Error('이 악보를 찾을 수 없습니다.'));
    var hit = BYTES.get(id);
    if (hit) { BYTES.delete(id); BYTES.set(id, hit); return hit; }
    var p = root.fetch('/sheet/' + encodeURIComponent(id), { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(r.status === 404 ? '이 악보를 찾을 수 없습니다 (삭제되었거나 권한이 없습니다).' : '악보를 불러오지 못했습니다 (오류 ' + r.status + ')');
      if (!r.body || !r.body.getReader) return r.arrayBuffer();
      // 받는 만큼 진행률을 알립니다 (악보를 불러오는 중… 42%) — 기다리는 이유(내려받기 · 그리기)가 눈에 보이도록
      var rd = r.body.getReader(), parts = [], got = 0, pr = PROG[id] = { got: 0, total: Number(r.headers.get('content-length') || 0) };
      return (function pump() {
        return rd.read().then(function (x) {
          if (x.done) { delete PROG[id]; var all = new Uint8Array(got), at = 0; parts.forEach(function (c) { all.set(c, at); at += c.length; }); return all.buffer; }
          parts.push(x.value); got += x.value.length; pr.got = got; return pump();
        });
      })();
    }, function () { throw new Error('악보를 불러오지 못했습니다. 인터넷 연결을 확인해주세요.'); });
    p.catch(function () { delete PROG[id]; });
    p.catch(function () { if (BYTES.get(id) === p) BYTES.delete(id); });            // 실패한 것은 기억하지 않음 (다음에 다시 시도)
    BYTES.set(id, p);
    while (BYTES.size > BYTE_MAX) BYTES.delete(BYTES.keys().next().value);
    return p;
  }
  function isPdfBytes(u8) { return u8.length > 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46; }
  function warmPdfjs() {
    return loadScript('/vendor/pdfjs/pdf.min.js', function () { return !!root.pdfjsLib; }).then(function () {
      try { root.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js'; } catch (e) {}
      // PDF 작업자 파일(1MB+)도 지금 받아 둡니다 — 안 그러면 악보를 다 받은 뒤에야 받기 시작해서 그만큼 더 기다립니다
      if (!workerPrimed) { workerPrimed = true; try { root.fetch('/vendor/pdfjs/pdf.worker.min.js', { credentials: 'same-origin' }).catch(function () {}); } catch (e) {} }
    });
  }
  var workerPrimed = false;
  /** 허브 화면이 한가할 때 부릅니다: PDF 도구를 악보와 나란히 받고, 악보 바이트는 한 번에 하나씩 (대역폭을 나눠 쓰면 첫 악보가 늦어짐).
   *  pdf === false 이면 (사진 악보만 있을 때) PDF 도구는 받지 않습니다 */
  function warm(ids, pdf) {
    if (pdf !== false) warmPdfjs().catch(function () { /* 미리 받기는 덤 */ });
    (ids || []).slice(0, 2).reduce(function (p, id) {
      return p.then(function () { if (id) return sheetBytes(id).catch(function () { /* 덤 */ }); });
    }, Promise.resolve());
  }
  /** 그림 파일 머리에서 가로 · 세로만 읽습니다 (PNG · JPEG · GIF · WebP) — 모르면 null */
  function imgDims(u8) {
    try {
      if (u8[0] === 0x89 && u8[1] === 0x50) return { w: (u8[16] << 24 | u8[17] << 16 | u8[18] << 8 | u8[19]) >>> 0, h: (u8[20] << 24 | u8[21] << 16 | u8[22] << 8 | u8[23]) >>> 0 };
      if (u8[0] === 0x47 && u8[1] === 0x49) return { w: u8[6] | u8[7] << 8, h: u8[8] | u8[9] << 8 };
      if (u8[0] === 0x52 && u8[1] === 0x49 && u8[8] === 0x57 && u8[12] === 0x56) {
        var tag = String.fromCharCode(u8[12], u8[13], u8[14], u8[15]);
        if (tag === 'VP8X') return { w: 1 + (u8[24] | u8[25] << 8 | u8[26] << 16), h: 1 + (u8[27] | u8[28] << 8 | u8[29] << 16) };
        if (tag === 'VP8 ') return { w: (u8[26] | u8[27] << 8) & 0x3fff, h: (u8[28] | u8[29] << 8) & 0x3fff };
        if (tag === 'VP8L') { var b = u8[21] | u8[22] << 8 | u8[23] << 16 | u8[24] << 24; return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) }; }
        return null;
      }
      if (u8[0] === 0xff && u8[1] === 0xd8) {
        var i = 2;
        while (i + 9 < u8.length) {
          if (u8[i] !== 0xff) { i++; continue; }
          var m = u8[i + 1], len = u8[i + 2] << 8 | u8[i + 3];
          if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: u8[i + 7] << 8 | u8[i + 8], h: u8[i + 5] << 8 | u8[i + 6] };
          if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
          i += 2 + len;
        }
      }
    } catch (e) {}
    return null;
  }
  /** 큰 사진을 줄여서 바로 풀기 — 브라우저가 화면 밖(다른 스레드)에서 풀면서 줄이므로 화면이 멈추지 않습니다. */
  function decodeScaled(blob, u8) {
    var d = imgDims(u8), big = d ? Math.max(d.w, d.h) : 0;
    if (!root.createImageBitmap) return Promise.reject(new Error('no bitmap'));
    if (!d || big <= IMG_MAX) return root.createImageBitmap(blob).then(prescale);
    var rw = Math.max(1, Math.round(d.w * IMG_MAX / big));
    // 가로만 정하면 세로는 비율대로 (사진 회전 정보가 있어도 모양이 찌그러지지 않음)
    return root.createImageBitmap(blob, { resizeWidth: rw, resizeQuality: 'high' }).then(function (bm) {
      if (Math.max(bm.width, bm.height) > IMG_MAX * 1.4) return prescale(bm);            // 줄이기 옵션을 모르는 브라우저
      return bm;
    }, function () { return root.createImageBitmap(blob).then(prescale); });
  }
  /** 큰 사진을 화면에 필요한 크기로 한 번만 줄입니다 (긴 변 IMG_MAX). 작으면 그대로 */
  function prescale(img) {
    var w = img.width || img.naturalWidth || 0, hh = img.height || img.naturalHeight || 0, big = Math.max(w, hh);
    if (!big || big <= IMG_MAX) return img;
    var k = IMG_MAX / big, cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(hh * k));
    try {
      var cv = doc.createElement('canvas'); cv.width = cw; cv.height = ch;
      var c = cv.getContext('2d'); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      c.fillStyle = '#fff'; c.fillRect(0, 0, cw, ch); c.drawImage(img, 0, 0, cw, ch);
      if (img.close) { try { img.close(); } catch (e) {} }                  // 원본 비트맵 메모리를 바로 돌려줌
      return cv;
    } catch (e) { return img; }
  }

  function open(opts) {
    opts = opts || {};
    var HUB = !!opts.legacySplit;                                        // 찬양방송팀 허브 (praise-broadcast-hub) — 이 파일은 두 앱이 똑같이 씁니다
    if (current) { try { current.close(); } catch (e) {} }
    if (!doc || !doc.body) return null;
    var sheets = (opts.sheets || []).filter(function (s) { return s && s.id; });
    /* 2026-11 — BPM 이 「64-65」 · 「64~66」 처럼 범위로 올라오면 앞 숫자(64)로 맞춤 (클릭 · 표시 모두) */
    var bpmFirst = function (v) { var m = /(\d{2,3}(?:\.\d+)?)/.exec(String(v == null ? '' : v)); var n = m ? Math.round(+m[1]) : 0; return n >= 30 && n <= 300 ? n : ''; };
    var songs = (opts.songs || []).map(function (s) { if (!s || s.bpm == null || s.bpm === '' || typeof s.bpm === 'number') return s; var o = Object.assign({}, s); o.bpmRaw = s.bpm; o.bpm = bpmFirst(s.bpm); return o; });
    /* v8.81 — 악보는 올린 순서가 아니라 콘티(곡) 순서로 돕니다. 곡 ↔ 악보는 「곡별 악보로 저장」 해 둔 페이지 범위 → 없으면 파일 이름에 곡 제목이 든 곡.
       콘티에 이어지지 않는 악보(찬양 설명 · 따로 올린 악보 등)는 올린 순서대로 맨 뒤에 둡니다. */
    /* v9.8 — 곡 기준 악보 고르기 (public/worship/songpick.js). 곡마다 쓸 악보를 정하고(고른 것 → 곡별 저장 → 직접 연결 → 파일 이름 → 올린 순서),
       곡에 악보가 여럿이면 쓰지 않는 악보는 "대체 악보"로 두어 페이지 넘김이 같은 곡의 다른 악보로 새지 않게 합니다.
       songpick.js 를 못 불러왔거나 계산이 실패하면 예전 방식(목록 순서대로 · 파일 이름으로 곡 짐작)으로 그대로 동작합니다. */
    var PICK = root.YNSongPick || null;
    var ordSeq = 0;
    function ordOf(f) { if (f._ord == null) f._ord = ++ordSeq; return f._ord; }
    function pickCtx(list) {
      return {
        sheets: list || sheets, songs: songs, ord: ordOf,
        nameSong: function (f) { return guessSong(f.name, songs); },
        fileSong: function (f) { return fileSongIdx(f); },   // 2026-12 — 콘티 화면에서 곡에 붙여 올린 악보 (서버가 알려 줌 · 찬양방송팀 허브)
        namePos: function (f, i) { var p = namePart(f.name, songs); return p && p.i === i ? p.at : -1; },      // 2026-11 — 「곡A + 곡B」 처럼 한 곡에 든 여러 곡의 악보 (제목 안 위치 순서)
        mineSong: function (f) { return sheetSongIdx(f); },             // 2026-11 — 나만 보는 악보를 붙여 둔 콘티 곡
        sheetOut: function (f) { var v = typeof S !== 'undefined' && S && S.cfg ? cfgGet('sheetsong', f.id) : null; return !!(v && v.out); },
        pinned: function (i) {                                         // 이 곡에 고른 악보 { id, page } — 설정(팀 · 나만)에서
          var s = songs[i]; if (!s || typeof S === 'undefined' || !S || !S.cfg) return null;
          var v = cfgGet('songsheet', s.title); return v && v.id ? v : null;
        },
        splitPage: function (f, i) {                                   // 「곡별 악보로 저장」 해 둔 페이지 범위의 첫 페이지
          var s = songs[i], t = s ? normName(s.title) : '', best = 0;
          (opts.splits || []).forEach(function (sp) {
            if (!sp || sp.fileId !== f.id || normName(sp.title) !== t) return;
            var ps = parseSpec(sp.spec); if (ps.length) { var mn = Math.min.apply(null, ps); if (!best || mn < best) best = mn; }
          });
          return best;
        },
        manualPage: function (f, i) {                                  // 직접 연결해 둔 페이지 ↔ 곡 연결의 첫 페이지
          if (typeof S === 'undefined' || !S || !S.maps || !S.cfg) return 0;
          var man = mapOf(f).manual || {}, best = 0;
          Object.keys(man).forEach(function (p) { var n = +p; if (man[p] === i && n >= 1 && (!best || n < best)) best = n; });
          return best;
        }
      };
    }
    /** 2026-12-22 — 콘티 화면에서 곡에 붙여 올린 악보의 곡 번호. 서버가 준 "번호"는 콘티 순서가 바뀌면 다른 곡을 가리키므로 곡 ID → 제목 → 번호 순으로 찾음 */
    function fileSongIdx(f) {
      if (!f || f.mine) return -1;
      var i;
      if (f.songId) { for (i = 0; i < songs.length; i++) if (songs[i].id && songs[i].id === f.songId) return i; }
      if (f.songT) return idxOfTitle(f.songT, f.song);
      return typeof f.song === 'number' && songs[f.song] ? f.song : -1;
    }
    /** 제목으로 곡 번호 찾기 — 같은 제목이 두 번(콘티 · 결단) 있으면 hint 번호를 먼저 */
    function idxOfTitle(t, hint) {
      t = normName(t); if (!t) return -1;
      if (hint != null && songs[hint] && normName(songs[hint].title) === t) return +hint;
      for (var i = 0; i < songs.length; i++) if (normName(songs[i].title) === t) return i;
      return -1;
    }
    /** 페이지 ↔ 곡 연결 { 페이지: 곡 번호, t: { 페이지: 곡 제목 } } → { 페이지: 지금 콘티의 곡 번호 }.
     *  번호만 저장하던 때에는 콘티 순서를 바꾸거나 곡을 끼워 넣으면 악보가 엉뚱한 곡에 붙었음 → 제목을 함께 저장하고 제목으로 되찾음 */
    function mapIn(v) {
      var out = {}, t = (v && v.t) || {};
      Object.keys(v || {}).forEach(function (k) {
        if (!(+k >= 1)) return;
        var i = t[k] ? idxOfTitle(t[k], v[k]) : +v[k];
        if (i >= 0 && i < Math.max(songs.length, 1)) out[k] = i;
      });
      return out;
    }
    function mapOut(man) {
      var out = {}, t = {}, n = 0;
      Object.keys(man || {}).forEach(function (k) { if (!(+k >= 1)) return; out[k] = man[k]; n++; if (songs[man[k]]) t[k] = songs[man[k]].title; });
      if (!n) return null; out.t = t; return out;
    }
    /** 2026-11 — 악보 → 콘티 곡 연결 (설정 'sheetsong' { t } · { out }). 곡 번호 | -1 */
    function sheetSongIdx(f) {
      if (!f || typeof S === 'undefined' || !S || !S.cfg) return -1;
      var v = cfgGet('sheetsong', f.id); if (!v || !v.t) return -1;
      for (var i = 0; i < songs.length; i++) if (songs[i].title === v.t) return i;
      return -1;
    }
    function pickSafe(fn, dflt) { if (!PICK) return dflt; try { var r = fn(); return r == null ? dflt : r; } catch (e) { return dflt; } }
    function pickAnalyze(list) { return pickSafe(function () { return PICK.analyze(pickCtx(list)); }, null); }
    function contiRank(f, an) {
      if (an && an.rank[f.id] != null) return an.rank[f.id];             // v9.8 — 이 악보를 쓰는 첫 곡 자리
      if (f.mine) return -1;                                              // 곡에 안 붙인 내 악보는 맨 뒤
      var ov = typeof S !== 'undefined' && S && S.cfg ? cfgGet('sheetsong', f.id) : null; if (ov && ov.out) return -1;      // 2026-11 — 「콘티 밖 (맨 뒤)」
      var best = -1;
      (opts.splits || []).forEach(function (sp) {
        if (!sp || sp.fileId !== f.id) return;
        var t = normName(sp.title);
        songs.forEach(function (s, i) { if (normName(s.title) === t && (best < 0 || i < best)) best = i; });
      });
      return best >= 0 ? best : guessSong(f.name, songs);
    }
    function orderByConti(list) {
      list.forEach(ordOf);                                               // 올린 순서를 처음 본 순서로 기억 (같은 조건일 때 앞에 올린 악보가 기본)
      var an = pickAnalyze(list);
      var keyed = list.map(function (f, i) { return { f: f, i: i, r: contiRank(f, an), c: f.mine ? 2 : an && an.rank[f.id] != null ? 0 : 1 }; });      // c: 0 = 곡이 쓰는 팀 악보 · 1 = 대체 · 2 = 곡에 붙인 내 악보          // c: 0 = 곡이 쓰는 악보 · 1 = 그 밖(대체 악보 · 곡에 안 묶인 악보)
      keyed.sort(function (a, b) { var ar = a.r < 0 ? (a.f.mine ? 2e6 : 1e6) : a.r, br = b.r < 0 ? (b.f.mine ? 2e6 : 1e6) : b.r; return ar - br || a.c - b.c || ((an && an.pos && an.pos[a.f.id]) || 0) - ((an && an.pos && an.pos[b.f.id]) || 0) || a.i - b.i; });      // 2026-11 — 한 곡에 악보 여러 개면 정한 순서대로      // 같은 곡 자리에서는 쓰는 악보가 먼저 (처음 열 때 고른 악보가 열리도록)      // v9.6 — 나만 보는 악보는 맨 뒤
      keyed.forEach(function (k) { if (k.r >= 0) k.f.label = (k.r + 1) + '. ' + (k.f.name || '악보'); else delete k.f.label; });
      return keyed.map(function (k) { return k.f; });
    }
    (function () { var o = orderByConti(sheets); sheets.length = 0; o.forEach(function (x) { sheets.push(x); }); })();
    if (!sheets.length) { try { root.alert('열 수 있는 악보가 없습니다. 먼저 악보(PDF · 사진)를 올려주세요.'); } catch (e) {} return null; }

    var S = {
      layout: detectLayout(), hand: ls('hand') === 'left' ? 'left' : 'right', fit: null, zoom: 1, sheetIdx: 0, page: 1, pages: 1, songIdx: -1, pristine: true,
      doc: null, rid: 0, task: null, tab: '', layer: 'team', scope: 'song', follow: ls('fpage') !== '0', followM: ls('fmetro2') === '1', prefTouched: false, prefT: 0, pendingNav: null, applying: false, navT: 0, dead: false,
      scopeOf: {}, unsent: {}, recent: {}, delRecent: {}, teamId: 0, localMine: {}, delMine: {}, mineLoaded: {}, teamFrom: {}, annoId: 0, mineDirty: {}, mineT: 0, minePend: 0, savedAt: 0, msgT: 0, lang: ls('lang') === 'ko' ? 'ko' : 'en',
      recvCue: ls('recvcue') !== '0', sendCue: ls('sendcue') !== '0', loadId: 0, cache: {}, cacheOrder: []
    };
    S.fit = S.layout === 'tablet' ? 'page' : 'width';
    var startIdx = 0; sheets.forEach(function (s, i) { if (s.id === opts.start) startIdx = i; });
    /* 특정 악보를 눌러 연 게 아니면 항상 1번 곡부터 — 콘티 곡 악보가 곡 이름과 안 맞는 파일(한 파일에 묶은 콘티 등)이고 결단찬양 악보만 곡 이름이 맞으면
       결단찬양 악보가 맨 앞으로 정렬돼 결단부터 열렸음. 맨 앞 악보가 결단찬양 것이면, 곡에 안 묶인 팀 악보(콘티 앞쪽 곡일 가능성이 큼)부터 엽니다 */
    var startFirstSong = false;
    if (!opts.start && sheets.length > 1) {
      var rankOf = function (f) { var m = /^(\d+)\. /.exec((f && f.label) || ''); return m ? +m[1] - 1 : -1; };
      var r0 = rankOf(sheets[0]);
      if (r0 >= 0 && songs[r0] && songs[r0].kind === '결단') {
        var alt = -1; sheets.forEach(function (f, i) { if (alt < 0 && !f.mine && rankOf(f) < 0) alt = i; });
        if (alt >= 0) { startIdx = alt; startFirstSong = true; }
      }
    }
    S.sheetIdx = startIdx;
    var P0 = {};                                                          // 닫을 때 떼어 낼 것들

    /* ------------------------------------------------------------ 화면 뼈대 */
    var el = doc.createElement('div');
    el.className = 'pv';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '라이브 악보');
    el.innerHTML =
      /* v9.16 — 위 막대 다이어트: 곡 · 악보를 한 칸(알약)으로 · 페이지 넘기기 작게 · 자주 안 쓰는 단추(밝기 · 악보 편집 · 떠 있는 창 · 화면 배치 · 여백 · 두 페이지 · PDF)는 「⋯」 안으로 ·
         클릭 켜기/끄기 단추 · 유튜브 단추(빨간 아이콘). 폰(좁은 화면)은 닫기 · 곡 · 페이지 · 클릭 · ⋯ 만 */
      '<header class="pv-top">' +
        '<button class="pv-b" data-a="close" title="닫기 (Esc)" aria-label="닫기">' + I('close') + '</button>' +
        '<div class="pv-title pv-songpill"><select class="pv-sel pv-songsel" style="display:none" aria-label="곡 선택" title="곡을 고르면 그 곡에 연결된 악보가 열립니다. 곡마다 쓸 악보는 「🔗 곡별 악보 연결…」 에서 정하세요."></select>' +
          '<label class="pv-sheetwrap" title="이 곡에 쓸 악보를 고릅니다 — 고른 악보는 다음에도 이 곡의 악보로 열립니다 (팀장 · 인도자가 고르면 팀 모두에게)"><span class="pv-sheetic" aria-hidden="true">' + I('page') + '</span><select class="pv-sel pv-sheetsel" aria-label="이 곡의 악보 선택"></select></label>' +
          '<label class="pv-sheetwrap pv-psw" style="display:none" title="이 페이지가 어느 곡인지 — 자동으로 찾은 곡이 틀리면 여기서 바꾸세요. 곡별 악보 연결 · 곡별 악보로 저장도 여기서"><span class="pv-sheetic" aria-hidden="true">' + I('note') + '</span><select class="pv-sel pv-pagesongsel" aria-label="이 페이지의 곡 (자동으로 찾은 곡)"></select></label><span class="pv-songinfo"></span></div>' +
        '<div class="pv-grp pv-pager"><button class="pv-b" data-a="prev" title="이전 페이지 (←)" aria-label="이전 페이지">' + I('prev') + '</button><span class="pv-pg">1 / 1</span><span class="ak-pos" aria-live="polite"></span><button class="pv-b" data-a="next" title="다음 페이지 (→)" aria-label="다음 페이지">' + I('next') + '</button></div>' +
        '<div class="pv-grp pv-zoom"><button class="pv-b" data-a="zout" title="줄이기 (-)" aria-label="줄이기">' + I('minus') + '</button><button class="pv-b" data-a="zfit" title="화면에 맞춤">맞춤</button><button class="pv-b" data-a="zin" title="키우기 (+)" aria-label="키우기">' + I('plus') + '</button><button class="pv-b pv-cropbtn" data-a="crop" aria-pressed="true" aria-label="여백 자동 맞춤" title="여백 자동 맞춤 — 글자 · 음표가 있는 부분만 화면에 꽉 차게 키웁니다 (끄면 종이 전체)">' + I('crop') + '<span class="pv-tx"> 여백</span></button><button class="pv-b pv-spreadbtn" data-a="spread" aria-pressed="false" aria-label="두 페이지 나란히 보기" title="두 페이지 나란히 보기 (컴퓨터 화면)">' + I('spread') + '<span class="pv-tx"> 두 페이지</span></button></div>' +
        '<div class="pv-grp pv-chips"><button type="button" class="pv-chip pv-conn" data-a="rtmenu" aria-haspopup="dialog" aria-expanded="false" title="실시간 — 눌러서 페이지 리드하기 · 따라가기 고르기">…</button><button class="pv-chip pv-lead" data-a="tab:together" title="페이지 컨트롤 · 함께 보기"></button><button class="pv-chip pv-click" data-a="tab:together" title="클릭 컨트롤 · 함께 보기"></button><button class="pv-chip pv-follow" data-a="follow" title="동기화 · 따라가기 켜기/끄기"></button></div>' +
        /* 2026-11 Ark — 찬양팀 · 방송팀에 짧은 메시지 (모니터 요청 · 자주 쓰는 말) — livemsg.js 가 창을 엽니다 */
        /* 2026-11 Ark — GoodNotes 처럼: 위 막대 「도구」 단추로 필기 도구 줄을 위 막대 바로 아래에 열고 닫음 (떠 있는 「도구 열기」 알약 대신) */
        '<button type="button" class="pv-b pv-penbtn" data-a="pentools" aria-pressed="false" aria-label="필기 도구 열기" title="필기 도구 열기 / 닫기">' + I('pen') + '</button>' +
        /* 2026-12-22 — 송폼 보기 · 바로 고치기 (메시지 보내기는 「⋯」 안으로) */
        (songs.length ? '<button type="button" class="pv-b pv-formbtn" data-a="formedit" aria-haspopup="dialog" aria-label="송폼 보기 · 고치기" title="송폼 — 보고 바로 고치기 (콘티에도 반영)">' + I('form') + '</button>' : '') +
        '<button type="button" class="pv-b pv-wsbtn" data-a="ws-off" hidden aria-label="예배 모드 켜짐 — 두 번 눌러 끄기" title="예배 모드 — 두 번 누르면 꺼집니다">' + I('lock') + '<span class="pv-tx"> 예배 모드</span></button>' +
        '<button type="button" class="pv-b pv-metbtn" style="display:none" aria-pressed="false" aria-label="클릭 켜기" title="클릭 켜기 / 끄기 (Space)">' + I('metronome') + '<span class="pv-metbpm"></span></button>' +
        '<div class="pv-grp pv-keyctl" role="group" aria-label="키 바꾸기 — 악보 코드를 반음씩 옮김"><button type="button" class="pv-b pv-ksbtn" data-a="ks-down" title="키 반음 내리기 (코드 −1)" aria-label="키 반음 내리기">−</button><button type="button" class="pv-b pv-kslbl" data-a="ks-reset" title="지금 키 — 두 번 누르면 원래 키로" aria-label="지금 키">Key</button><button type="button" class="pv-b pv-ksbtn" data-a="ks-up" title="키 반음 올리기 (코드 +1)" aria-label="키 반음 올리기">+</button><button type="button" class="pv-b pv-kssave" data-a="ks-save" hidden title="이 키를 팀 모두의 악보에 저장" aria-label="바꾼 키를 팀에 저장">저장</button></div>' +
        '<div class="pv-grp pv-hx"><button type="button" class="pv-b pv-ytbtn" style="display:none" title="이 곡의 유튜브 참고 영상 (앱 안에서 재생)" aria-label="유튜브 참고 영상 재생">' + (I('ytv') || YT_ICON) + '<span class="pv-mt">YouTube 참고 영상</span></button><button type="button" class="pv-b pv-refbtn" style="display:none" title="이 곡의 참고 음원 — 지금 악보 키로 바꿔 재생" aria-label="참고 음원 재생 (지금 키로)">' + I('headphones') + '<span class="pv-mt">참고 음원</span></button>' +
          '<button type="button" class="pv-b pv-recbtn" data-a="rec" aria-haspopup="dialog" aria-pressed="false" aria-label="레코딩 — 연습 녹음 듣기" title="레코딩 — 연습 · 예배 녹음 듣기">' + I('rec') + '<span class="pv-mt">레코딩 (연습 녹음)</span></button>' +
          '<button type="button" class="pv-b pv-spreadtop" data-a="spread" aria-pressed="false" aria-label="두 페이지 나란히 보기" title="두 페이지 나란히 보기">' + I('spread') + '</button>' +      // 2026-11 — 두 페이지 보기를 위 막대에 바로
          '<button class="pv-b pv-fsbtn" data-a="fs" title="전체 화면 (악보만 크게)" aria-pressed="false" aria-label="전체 화면">' + I('fullscreen') + '<span class="pv-mt">전체 화면</span></button></div>' +
        '<button class="pv-b pv-panelbtn" data-a="panel" title="패널 열기/닫기" aria-label="패널 열기/닫기">' + I('panel') + '</button>' +
        '<button type="button" class="pv-b pv-menubtn" aria-expanded="false" aria-controls="pvDrawer" aria-label="메뉴 열기 (도구 · 보기 · 더 보기)" title="메뉴 열기 / 닫기"><span class="ic">' + I('more') + '</span><span class="nm">메뉴</span></button>' +
        '<button type="button" class="pv-b pv-morebtn" data-a="more" aria-haspopup="menu" aria-expanded="false" aria-label="더 보기 (화면 배치 · 밝기 · 악보 편집 · 떠 있는 창)" title="더 보기 — 화면 배치 · 여백 · 두 페이지 · 밝기 · 악보 편집 · 떠 있는 창">' + I('more') + '</button>' +
      '</header>' +
      '<div class="pv-morepop" role="group" aria-label="더 보기">' +
        /* 2026-11 Ark — 자주 쓰는 일곱 가지를 맨 위 목록으로 (나머지 · 보기 · 떠 있는 창은 아래 「더 보기」) */
        '<div class="ak-mlist" role="group" aria-label="자주 쓰는 메뉴">' +
          (songs.length ? '<button type="button" class="ak-mi lp-mform" data-a="formedit">' + I('form') + '송폼 보기 · 고치기</button>' : '') +
          '<button type="button" class="ak-mi" data-a="ak-ws">' + I('fullscreen') + '예배 모드<small>전체 화면</small></button>' +
          '<button type="button" class="ak-mi" data-a="ak-click">' + I('gear') + '클릭 · BPM 컨트롤<small>이 기기</small></button>' +
          '<button type="button" class="ak-mi" data-a="pdf">' + I('download') + '필기 포함 PDF</button>' +
          '<button type="button" class="ak-mi" data-a="ak-rec">' + I('mic') + '이 기기로 녹음하기</button>' +
          '<button type="button" class="ak-mi pv-msgbtn" data-a="msg" aria-haspopup="dialog" aria-label="찬양팀에 메시지 보내기">' + I('msg') + '메시지 보내기<span class="pv-msgn" aria-hidden="true"></span><small>모니터 요청</small></button>' +
          '<button type="button" class="ak-mi" data-a="ak-usage" hidden>' + I('chart') + '라이브 악보 사용 기록<small>' + (HUB ? '팀원 모두' : '관리자') + '</small></button>' +
        '</div>' +
        '<div class="ak-msub">보기 · 더 보기</div>' +
        '<div class="pv-mp-view"></div>' +
        '<div class="pv-grp pv-seg pv-layoutseg" role="group" aria-label="화면 배치"><button data-layout="tablet" title="태블릿 화면" aria-label="태블릿 화면">' + I('tablet') + '<span class="pv-tx"> 태블릿</span></button><button data-layout="computer" title="컴퓨터 화면" aria-label="컴퓨터 화면">' + I('laptop') + '<span class="pv-tx"> 컴퓨터</span></button></div>' +
        '<div class="pv-acts" role="group" aria-label="더 보기 동작">' +
          (songs.length ? '<button class="pv-b pv-conly" data-a="formedit" aria-label="송폼 보기 · 고치기">' + I('form') + '<span class="pv-mt">송폼 보기 · 고치기</span></button>' : '') +
          '<button class="pv-b pv-conly" data-a="msg" aria-label="메시지 보내기">' + I('msg') + '<span class="pv-mt">메시지 보내기</span></button>' +
          (opts.canEdit && opts.onSheetEdit ? '<button class="pv-b pv-editsheet" data-a="editsheet" title="이 악보 편집 — 위쪽 머리말 자르기 · 페이지 삭제" aria-label="이 악보 편집">' + I('scissors') + '<span class="pv-mt">악보 편집 (자르기 · 페이지 삭제)</span></button>' : '') +
          (opts.canEdit && opts.sheetFix ? '<button class="pv-b pv-fixsheet" data-a="fixsheet" title="사진 · 스캔 악보를 선명하게 (컴퓨터 · iPad Pro 에서, 예배 전에 미리)" aria-label="악보 화질 보정">' + I('wand') + '<span class="pv-mt">악보 화질 보정</span></button>' : '') +
          '<button class="pv-b pv-prepbtn" data-a="prep" title="예배 전에 오늘 콘티 전체를 미리 받아 두고, 키를 바꾼 곡 · 카포 곡의 코드를 미리 읽어 둡니다 (예배 중엔 무거운 작업 없음)" aria-label="예배 전 전체 준비">' + I('prep') + '<span class="pv-mt">예배 전 전체 준비</span></button>' +
          '<button class="pv-b pv-wsonbtn" data-a="ws-on" title="예배 모드 — 페이지 넘김만 (필기 · 편집 · 코드 소리 잠금)" aria-label="예배 모드 켜기">' + I('lock') + '<span class="pv-mt">예배 모드 켜기</span></button>' +
          '<button class="pv-b pv-pedalbtn" data-a="pedal" title="블루투스 페이지 넘김 페달 맞추기" aria-label="페달 맞추기">' + I('pedal') + '<span class="pv-mt">페달 맞추기</span></button>' +
          (opts.readOnly ? '' : '<button class="pv-b pv-tominebtn" data-a="tomine-menu" title="팀으로 잘못 쓴 필기를 나만 보는 필기로 옮기기" aria-label="팀 필기를 나만 보기로">' + I('lock') + '<span class="pv-mt">팀 필기 → 나만 보기</span></button>') +
          '<button class="pv-b pv-themebtn" data-a="theme" title="밝은 화면 / 어두운 화면" aria-label="밝은 화면 / 어두운 화면">' + themeBtnHtml(doc.documentElement.getAttribute('data-theme') === 'light') + '</button>' +
          '<button class="pv-b pv-mpdf" data-a="pdf" title="필기 포함 PDF 저장 (악보 전체 한 파일)" aria-label="필기 포함 PDF 저장">' + I('download') + '<span class="pv-mt">필기 포함 PDF 저장</span></button>' +
        '</div>' +
      '</div>' +
      '<div class="pv-rtpop" role="dialog" aria-label="실시간 메뉴" hidden></div>' +
      '<div class="pv-wifipop" role="dialog" aria-label="와이파이" hidden></div>' +
      '<div class="pv-main">' +
        '<div class="pv-tools" role="toolbar" aria-label="필기 도구"></div>' +
        '<div class="pv-stage"><div class="pv-pagebox"><canvas class="pv-pdf"></canvas><canvas class="pv-anno"></canvas></div>' +
          '<div class="pv-pagebox pv-pagebox2" style="display:none" title="오른쪽 페이지 (보기 전용) — 눌러서 왼쪽으로 가져오면 필기할 수 있습니다"><canvas class="pv-pdf2"></canvas><canvas class="pv-anno2" aria-hidden="true"></canvas></div>' +
          '<div class="pv-loading">악보를 불러오는 중…</div><div class="pv-toast" role="status" aria-live="polite"></div><div class="pv-sympop"></div></div>' +
        '<aside class="pv-side"><nav class="pv-tabs" role="tablist"></nav><div class="pv-panes"></div></aside>' +
        '<button type="button" class="pv-toolsbtn" aria-pressed="true" aria-label="필기 도구 숨기기" title="필기 도구 숨기기 / 보이기"><span class="ic">▴</span><span class="nm">도구</span></button>' +
      '</div>' +
      '<div class="pv-fsbar" role="toolbar" aria-label="전체 화면 메뉴"><button class="pv-b" data-a="fs" title="전체 화면 나가기 (Esc)">' + I('close') + ' 나가기</button><button class="pv-b" data-a="prev" title="이전 페이지" aria-label="이전 페이지">' + I('prev') + '</button><span class="pv-fspg">1 / 1</span><button class="pv-b" data-a="next" title="다음 페이지" aria-label="다음 페이지">' + I('next') + '</button><button class="pv-b" data-a="zfit" title="화면에 맞춤">맞춤</button><button class="pv-b pv-ksbtn" data-a="ks-down" title="키 반음 내리기" aria-label="키 반음 내리기">−</button><span class="pv-kslbl pv-fsks">Key</span><button class="pv-b pv-ksbtn" data-a="ks-up" title="키 반음 올리기" aria-label="키 반음 올리기">+</button><button type="button" class="pv-b pv-fsmcbtn" aria-pressed="true" title="클릭 창 숨기기">' + I('metronome') + ' 클릭</button><button type="button" class="pv-b pv-fsx pv-fsytb" style="display:none" title="YouTube 참고 영상" aria-label="YouTube 참고 영상">' + YT_ICON + ' YouTube</button><button type="button" class="pv-b pv-fsx pv-fsrefb" style="display:none" title="참고 음원 (지금 키로)" aria-label="참고 음원 재생 (지금 키로)">' + I('headphones') + ' 참고 음원</button><button type="button" class="pv-b pv-fsx pv-fsformb" aria-pressed="false" title="송폼 창 보이기">' + I('form') + ' 송폼</button><button type="button" class="pv-b pv-fsspread" data-a="spread" style="display:none" aria-pressed="false" title="두 페이지 보기">' + I('spread') + ' 두 페이지</button><button class="pv-b" data-a="fs-tools" title="필기 도구 보이기/숨기기">' + I('pen') + ' 도구</button><button class="pv-b" data-a="fs-panel" title="클릭 · 송폼 패널">' + I('panel') + ' 패널</button></div><button type="button" class="pv-fshandle" data-a="fs-bar" aria-label="메뉴 보이기" title="메뉴 보이기"><span></span></button>' +
      '<div class="pv-dback" data-a="drawer-close"></div>' +
      '<aside class="pv-drawer" id="pvDrawer" role="dialog" aria-label="도구 메뉴" aria-hidden="true">' +
        '<div class="pv-dh"><b>' + I('sliders') + '메뉴</b><button type="button" class="pv-dclose" data-a="drawer-close" aria-label="메뉴 닫기">' + I('close') + '</button></div>' +
        '<section class="pv-ds pv-ds-acts"><h5>더 보기</h5><div class="pv-dslot" data-slot="acts"></div></section>' +
        '<section class="pv-ds"><h5>보기</h5><div class="pv-dslot" data-slot="view"></div></section>' +
        '<section class="pv-ds"><h5>필기 도구</h5><div class="pv-dslot" data-slot="tools"></div></section>' +
        '<section class="pv-ds"><h5>저장</h5><div class="pv-dslot"><button type="button" class="pv-btn2" data-a="pdf">' + I('download') + ' 필기 포함 PDF 저장 (악보 전체 한 파일)</button></div></section>' +
        '<section class="pv-ds"><h5>패널</h5><div class="pv-dslot"><button type="button" class="pv-btn2 primary" data-a="drawer-panel">' + I('metronome') + ' 클릭 · 시작음 · 함께 (패널 열기)</button></div></section>' +
      '</aside>';
    doc.body.appendChild(el); doc.body.classList.add('pv-lock');
    el.classList.toggle('pv-nosong', !songs.length);
    function $(sel) { return el.querySelector(sel); }
    var stage = $('.pv-stage'), box = $('.pv-pagebox'), pdfCv = $('.pv-pdf'), annoCv = $('.pv-anno'), loading = $('.pv-loading'), toastEl = $('.pv-toast');
    var toolsEl = $('.pv-tools'), sideEl = $('.pv-side'), tabsEl = $('.pv-tabs'), panesEl = $('.pv-panes'), sheetSel = $('.pv-sheetsel');

    function toast(t, bad, ms) {
      toastEl.textContent = t || ''; toastEl.className = 'pv-toast' + (t ? ' show' : '') + (bad ? ' bad' : '');
      clearTimeout(S.msgT); if (t) S.msgT = setTimeout(function () { toastEl.className = 'pv-toast'; }, ms || (bad ? 5000 : 2200));
    }

    function canMine() { return !!(opts.callServer && opts.token && S.room && !opts.readOnly); }
    function sheetOptText(s, i) { return (s.mine ? '🔒 ' : '') + h(s.label || s.name || ('악보 ' + (i + 1))) + (s.mine ? (s.up === 'fail' ? ' (저장 안 됨)' : ' (나만)') : ''); }
    /** v9.8 — 지금 곡의 악보 후보 { idx, id, page, how } 목록 · 쓰는 악보 (계산이 안 되면 빈 목록) */
    function songSheetsNow() {
      var cs = S.songIdx; if (!PICK || cs < 0 || !songs[cs]) return null;
      var an = pickAnalyze(); if (!an) return null;
      return { cands: an.cands[cs] || [], chosen: an.chosen[cs] || null, an: an };
    }
    /** 2026-11 — 두 번째 칸 = 고른 콘티 곡의 악보 (자동 · 직접 고른 것 · 붙인 내 악보) + 콘티 밖 악보 + 설정 */
    function paintSheetSel() {
      var cur = sheets[S.sheetIdx], g = songSheetsNow(), an = g ? g.an : null, body = '', inSong = {}, cs = S.songIdx;
      var nm = function (x) { return h(String(x.name || '악보').replace(/\.(pdf|png|jpe?g|webp|gif)$/i, '')); };
      if (g) {
        var pin = cfgGet('songsheet', songs[cs].title), mineL = (an.mine || [])[cs] || [];
        body += '<optgroup label="' + h((cs + 1) + '. ' + songs[cs].title + ' 의 악보') + '">' + g.cands.map(function (c) {
          inSong[c.idx] = 1; var chosen = g.chosen && g.chosen.idx === c.idx;
          return '<option value="' + c.idx + '">' + (chosen ? (pin && pin.id === sheets[c.idx].id ? '✓ ' : '자동 · ') : '') + nm(sheets[c.idx]) + (c.page > 1 ? ' · ' + c.page + '페이지~' : '') + '</option>';
        }).join('') + mineL.map(function (m) { inSong[m.idx] = 1; return '<option value="' + m.idx + '">🔒 ' + nm(sheets[m.idx]) + (sheets[m.idx].up === 'fail' ? ' (저장 안 됨)' : ' (나만)') + '</option>'; }).join('') +
          (g.cands.length || mineL.length ? '' : '<option value="__none" disabled>이 곡에 붙은 악보가 없어요</option>') + '</optgroup>';
        var outs = [], rest = [];
        sheets.forEach(function (x, i) { if (inSong[i]) return; (an.rank[x.id] == null && an.alt[x.id] == null ? outs : rest).push('<option value="' + i + '">' + sheetOptText(x, i) + '</option>'); });
        if (outs.length) body += '<optgroup label="콘티 밖 악보 (맨 뒤)">' + outs.join('') + '</optgroup>';
        if (rest.length) body += '<optgroup label="다른 곡의 악보">' + rest.join('') + '</optgroup>';
        var canPin = !!(cur && !cur.mine && !inSong[S.sheetIdx]), outV = cur ? cfgGet('sheetsong', cur.id) : null;
        body += '<optgroup label="설정">' +
          (pin ? '<option value="__auto">↺ 자동으로 (가장 잘 맞는 악보)</option>' : '') +
          (canPin ? '<option value="__pin">📌 지금 악보를 "' + h(songs[cs].title) + '" 의 악보로</option>' : '') +
          (cur && cur.mine ? '<option value="__mineattach">🔒 이 내 악보를 붙일 곡 바꾸기…</option>' : '') +
          (cur && !cur.mine && canTeam() ? (outV && outV.out ? '<option value="__outclear">↖ 콘티 밖 해제 (자동 연결)</option>' : '<option value="__out">↘ 이 악보를 콘티 밖 (맨 뒤)으로</option>') : '') +
          '<option value="__pagesong">▸ 이 페이지의 곡 바꾸기…</option><option value="__links">🔗 곡별 악보 연결…</option>' +
          (canTeam() && opts.callServer ? '<option value="__split">▸ 곡별 악보로 저장…</option>' : '') + '</optgroup>';
      } else {
        body = sheets.map(function (x, i) { return '<option value="' + i + '">' + sheetOptText(x, i) + '</option>'; }).join('');
      }
      if (canMine()) body += '<optgroup label="나만 보는 악보"><option value="__mineadd">🔒 올리기 · 곡에 붙이기…</option>' + (cur && cur.mine ? '<option value="__minedel">🗑 이 악보 지우기</option>' : '') + '</optgroup>';
      if (sheetSel.__h !== body) { sheetSel.innerHTML = body; sheetSel.__h = body; }
      sheetSel.value = String(S.sheetIdx);
      sheetSel.title = g ? '"' + songs[cs].title + '" 곡의 악보 — 자동으로 고르거나 직접 고를 수 있어요 (곡 · 날짜마다 기억)' : '악보 고르기';
      try { renderSongSel(); } catch (e) { /* 아직 화면을 다 만들기 전 */ }
      try { paintPos(); } catch (e) { /* 아직 */ }
    }
    paintSheetSel();
    sheetSel.onchange = function () {
      var v = sheetSel.value;
      if (v === '__mineadd') { sheetSel.value = String(S.sheetIdx); pickMine(); return; }
      if (v === '__minedel') { sheetSel.value = String(S.sheetIdx); delMine(); return; }
      if (v === '__pin') { sheetSel.value = String(S.sheetIdx); chooseSheet(S.sheetIdx, S.songIdx, S.page); return; }
      if (v === '__auto') { sheetSel.value = String(S.sheetIdx); var st0 = songs[S.songIdx]; if (st0) { cfgSet('songsheet', st0.title, null); reorderSheets(); paintSheetSel(); goSong(S.songIdx); toast('"' + st0.title + '" 곡은 가장 잘 맞는 악보로 자동으로 열려요.', false, 2200); } return; }
      if (v === '__out') { sheetSel.value = String(S.sheetIdx); setSheetSong(sheets[S.sheetIdx], -1); return; }
      if (v === '__outclear') { sheetSel.value = String(S.sheetIdx); setSheetSong(sheets[S.sheetIdx], null); return; }
      if (v === '__mineattach') { sheetSel.value = String(S.sheetIdx); openMinePanel(); return; }
      if (v === '__pagesong') { sheetSel.value = String(S.sheetIdx); openPageSong(); return; }
      if (v === '__links') { sheetSel.value = String(S.sheetIdx); openLinkPanel(); return; }
      if (v === '__split') { sheetSel.value = String(S.sheetIdx); saveSplit(); return; }
      if (v === '__none') { sheetSel.value = String(S.sheetIdx); return; }
      var idx = +v, g = songSheetsNow(), c = g && g.cands.filter(function (x) { return x.idx === idx; })[0];
      if (c) {                                                                      // 이 곡의 악보 중 하나 → 그 악보를 이 곡에 쓰기로 저장하고 엽니다
        var target = sheets[idx];
        if (!g.chosen || g.chosen.idx !== idx) chooseSheet(idx, S.songIdx, c.page);          // 저장하면 악보 순서가 다시 정해져 번호가 바뀔 수 있으므로
        var ni = sheets.indexOf(target); if (ni < 0) ni = idx;                                // 악보 자체로 번호를 다시 찾아서 엽니다
        S.pickSong = S.songIdx; loadSheet(ni, c.page, true);
      } else loadSheet(idx, 1, true);                                              // 다른 악보 → 그냥 엽니다 (곡은 페이지 · 파일 이름으로 정해짐, 예전과 같음)
    };
    /* ------------------------------------------------------------ v9.6 나만 보는 악보
       라이브 악보에서 내가 올린 PDF · 사진 악보 — 내 악보 목록에만 보이고(🔒), 다른 팀원에게는 보이지 않습니다.
       이 악보를 보는 동안에는 페이지 컨트롤이어도 팀 화면을 넘기지 않습니다 (다른 사람에게는 없는 악보라서). 예배(날짜)마다 저장됩니다. */
    /* 파일 고르기는 진짜 단추(label 안의 input)로 — 아이패드 사파리는 목록(select)에서 파일 창을 열지 못하게 막습니다 */
    var minePanel = doc.createElement('div'); minePanel.className = 'pv-minepanel'; minePanel.setAttribute('role', 'dialog'); minePanel.setAttribute('aria-label', '나만 보는 악보'); minePanel.hidden = true;
    minePanel.innerHTML = '<div class="pv-mp-in"><div class="pv-mp-h"><b>🔒 나만 보는 악보</b><button type="button" class="pv-mp-x" aria-label="닫기">✕</button></div>' +
      '<p class="pv-mp-p">여기서 올린 PDF · 사진 악보는 <b>나에게만</b> 보여요. 다른 팀원 목록에는 나오지 않고, 이 악보를 보는 동안에는 페이지 컨트롤이어도 팀 화면을 넘기지 않아요. 이 예배(날짜)에 저장됩니다.</p>' +
      '<label class="pv-mp-songl">어느 곡의 악보인가요? <select class="pv-sel pv-mp-songsel" aria-label="이 악보를 붙일 콘티 곡"></select></label>' +
      '<label class="pv-btn2 primary pv-mp-pick">PDF · 사진 고르기<input type="file" class="pv-mineinput" accept="application/pdf,image/*" multiple></label>' +
      '<div class="pv-mp-list"></div></div>';
    var mineInput = minePanel.querySelector('.pv-mineinput');
    function songOpts(sel) { return songs.map(function (x, i) { return '<option value="' + i + '"' + (sel === i ? ' selected' : '') + '>' + h((i + 1) + '. ' + x.title) + '</option>'; }).join('') + '<option value="-1"' + (sel < 0 ? ' selected' : '') + '>콘티 밖 (맨 뒤)</option>'; }
    function paintMinePanel() {
      var mine = sheets.filter(function (x) { return x.mine; }), lst = minePanel.querySelector('.pv-mp-list');
      var ms = minePanel.querySelector('.pv-mp-songsel'), sl = minePanel.querySelector('.pv-mp-songl');      // 2026-11 — 올리기 전에 붙일 곡 (기본 = 지금 곡)
      if (ms) { ms.innerHTML = songOpts(S.songIdx >= 0 ? S.songIdx : -1); sl.style.display = songs.length ? '' : 'none'; }
      lst.innerHTML = mine.length ? mine.map(function (x) { return '<div class="pv-mp-row"><button type="button" class="pv-mp-open" data-id="' + h(x.id) + '">🔒 ' + h(x.name || '악보') + (x.up === 'up' ? ' · 저장 중…' : x.up === 'fail' ? ' · 저장 안 됨' : '') + '</button>' + (x.up === 'fail' ? '<button type="button" class="pv-btn2 pv-mp-retry" data-id="' + h(x.id) + '">다시 올리기</button>' : '') + (songs.length && x.up !== 'fail' ? '<select class="pv-sel pv-mp-att" data-id="' + h(x.id) + '" aria-label="' + h(x.name || '악보') + ' 를 붙일 곡">' + songOpts(sheetSongIdx(x)) + '</select>' : '') + '<button type="button" class="pv-mp-del" data-id="' + h(x.id) + '" aria-label="지우기">지우기</button></div>'; }).join('') : '<p class="pv-mp-p">아직 올린 악보가 없어요.</p>';
    }
    function openMinePanel() { paintMinePanel(); minePanel.hidden = false; }
    minePanel.addEventListener('change', function (e) {
      var t = e.target; if (!t || !t.classList || !t.classList.contains('pv-mp-att')) return;
      var f = sheets.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0]; if (f) setSheetSong(f, +t.value);
    });
    minePanel.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null; if (!b) { if (e.target === minePanel) minePanel.hidden = true; return; }
      if (b.classList.contains('pv-mp-x')) { minePanel.hidden = true; return; }
      var id = b.getAttribute('data-id'), i = -1; sheets.forEach(function (x, k) { if (x.id === id) i = k; });
      if (b.classList.contains('pv-mp-open') && i >= 0) { minePanel.hidden = true; loadSheet(i, 1, false); }
      else if (b.classList.contains('pv-mp-retry') && i >= 0) { mineUpload(sheets[i]); paintMinePanel(); }
      else if (b.classList.contains('pv-mp-del') && i >= 0) delMine(sheets[i]);
    });
    function addMineSheets(list, openId) {
      var had = {}; sheets.forEach(function (x) { had[x.id] = x; });
      var cur = sheets[S.sheetIdx];
      (list || []).forEach(function (x) { if (x && x.id && !had[x.id]) { sheets.push(x.up ? x : { id: x.id, name: x.name || '나만 보는 악보', mine: true }); had[x.id] = 1; } });
      var next = orderByConti(sheets.slice()); sheets.length = 0; next.forEach(function (x) { sheets.push(x); });
      S.sheetIdx = Math.max(0, sheets.indexOf(cur)); paintSheetSel(); P.emit('sheets', sheets.slice(), []);
      if (openId) { var i = -1; sheets.forEach(function (x, k) { if (x.id === openId) i = k; }); if (i >= 0) loadSheet(i, 1, false); }
    }
    function loadMine() {
      if (!canMine() || S.mineAsked) return; S.mineAsked = true;                       // v9.9 — 한 번만 (첫 악보를 그린 뒤 · 늦어도 4초 뒤)
      opts.callServer('worshipMySheets', [opts.token, S.room], function (r) { if (!S.dead && r && Array.isArray(r.sheets)) syncMine(r.sheets); }, function () { /* 없으면 그대로 */ });
    }
    /** 열자마자 — 콘티 화면이 준 목록이나 기기에 기억해 둔 목록으로 먼저 보여 줌 */
    function seedMine() {
      if (!canMine()) return; var l = Array.isArray(opts.mySheets) ? opts.mySheets : mineListGet(opts);
      if (l && l.length) { addMineSheets(l); warmMineFiles(); }
    }
    /** 서버 목록에 맞춤 — 새것은 넣고, 다른 기기에서 지운 것은 뺌 (보고 있는 것 · 방금 올린 것은 그대로) */
    function syncMine(list) {
      var ok = {}, cur = sheets[S.sheetIdx], had = {}, gone = false; list.forEach(function (x) { if (x && x.id) ok[x.id] = 1; });
      for (var i = sheets.length - 1; i >= 0; i--) { var x = sheets[i]; if (x.mine && !x.up && !x.fresh && !ok[x.id] && x !== cur) { sheets.splice(i, 1); gone = true; } else had[x.id] = 1; }
      if (gone) S.sheetIdx = Math.max(0, sheets.indexOf(cur));
      if (gone || list.some(function (y) { return y && y.id && !had[y.id]; })) addMineSheets(list);
      mineRemember(); warmMineFiles();
    }
    function mineRemember() { mineListPut(opts, sheets.filter(function (x) { return x.mine && !isLocalId(x.id); })); }
    /** 내 악보 파일은 미리 받아 둠 → 누르면 바로 */
    function warmMineFiles() {
      clearTimeout(S.mwT); S.mwT = setTimeout(function () {
        sheets.filter(function (x) { return x.mine && !isLocalId(x.id); }).slice(0, 4).reduce(function (p, x) { return p.then(function () { if (!S.dead) return sheetBytes(x.id).catch(function () { /* 누를 때 다시 */ }); }); }, Promise.resolve());
      }, 700);
    }
    function pickMine() { if (!canMine()) return; openMinePanel(); }
    function readUrl(f) { return new Promise(function (res, rej) { var fr = new root.FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { rej(new Error('파일을 읽지 못했습니다.')); }; fr.readAsDataURL(f); }); }
    mineInput.onchange = function () {
      var files = Array.prototype.slice.call(mineInput.files || []).filter(function (f) { return /pdf|image\//i.test(f.type || '') || /\.(pdf|png|jpe?g|webp|gif)$/i.test(f.name || ''); });
      if (!files.length) { toast('PDF 또는 사진 파일을 골라 주세요.', true); return; }
      minePanel.hidden = true;
      var big = files.filter(function (f) { return f.size > 20 * 1024 * 1024; }); if (big.length) { toast('파일은 20MB까지 올릴 수 있어요: ' + big[0].name, true, 6000); return; }
      var msel = minePanel.querySelector('.pv-mp-songsel'), attTo = songs.length && msel ? +msel.value : -1;
      if (files.some(function (f) { return /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || ''); })) warmPdfjs().catch(function () { /* 열 때 다시 */ });
      var added = files.map(function (f) {
        var id = '~local-' + Date.now().toString(36) + '-' + (++localSeq), b = readBuf(f); b.catch(function () { /* 열 때 알림 */ }); LOCALB.set(id, b);
        if (attTo >= 0 && songs[attTo]) S.cfg.mine[ck('sheetsong', id)] = { t: songs[attTo].title };
        return { id: id, name: String(f.name || '').replace(/\.(pdf|png|jpe?g|webp|gif|heic)$/i, '') || '악보', mine: true, up: 'up', file: f };
      });
      mineInput.value = '';
      addMineSheets(added, added[added.length - 1].id);                                  // 서버를 기다리지 않고 바로 엶
      toast('🔒 나만 보는 악보 ' + added.length + '개를 열었어요' + (attTo >= 0 && songs[attTo] ? ' — "' + songs[attTo].title + '" 곡 뒤에 넘겨져요.' : ' — 콘티 맨 뒤에 넘겨져요.') + ' 저장하는 중…', false, 4000);
      added.forEach(mineUpload);
    };
    function readBuf(f) { return f.arrayBuffer ? f.arrayBuffer() : new Promise(function (res, rej) { var fr = new root.FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { rej(new Error('파일을 읽지 못했습니다.')); }; fr.readAsArrayBuffer(f); }); }
    S.upN = 0; S.upQ = Promise.resolve(); S.localNote = {};
    function upGuard(e) { e.preventDefault(); e.returnValue = ''; return ''; }            // 올리는 중에 화면을 닫거나 새로고침하면 한 번 물어봄
    function upCount(d) { S.upN += d; if (S.upN > 0) root.addEventListener('beforeunload', upGuard); else root.removeEventListener('beforeunload', upGuard); }
    /** 뒤에서 하나씩 올림 — 끝나면 임시 번호를 진짜 악보 번호로 */
    function mineUpload(s) {
      if (!s || !s.file || s.upBusy) return; s.upBusy = true; s.up = 'up'; upCount(1);
      S.upQ = S.upQ.then(function () {
        if (s.gone) return;
        return readUrl(s.file).then(function (url) {
          return new Promise(function (res, rej) { opts.callServer('worshipMySheetAdd', [opts.token, S.room, s.file.name, url], res, function (e) { rej(e instanceof Error ? e : new Error((e && e.message) || '올리지 못했습니다.')); }); });
        }).then(function (r) { if (!r || !r.sheet || !r.sheet.id) throw new Error('올리지 못했습니다.'); mineSaved(s, r.sheet); });
      }).catch(function (e) {
        s.up = 'fail'; if (S.dead || s.gone) return;
        paintSheetSel(); if (!minePanel.hidden) paintMinePanel();
        toast('"' + s.name + '" 을(를) 저장하지 못했어요 (지금 화면에서만 보여요) — 악보 목록 › 「올리기 · 곡에 붙이기」에서 「다시 올리기」를 눌러 주세요. ' + (/fetch|network|load failed/i.test((e && e.message) || '') ? '인터넷 연결을 확인해 주세요.' : (e && e.message) || ''), true, 9000);
      }).then(function () { s.upBusy = false; upCount(-1); });
    }
    /** 다 올라감 — 임시 번호로 기억하던 것(파일 · 그림 · 곡 연결 · 필기)을 진짜 번호로 옮기고 서버에 저장. 보던 화면은 그대로 */
    function mineSaved(s, sh) {
      var old = s.id, nid = sh.id, buf = LOCALB.get(old), file = s.file, viewing = !S.dead && sheets[S.sheetIdx] === s;
      if (s.gone) { opts.callServer('worshipMySheetDel', [opts.token, S.room, nid], function () {}, function () { /* 다음에 목록에서 지울 수 있음 */ }); return; }      // 올라가는 사이에 지운 악보
      if (viewing) flushMine();                                                            // 지금까지 쓴 필기를 아래에서 함께 저장
      s.id = nid; s.name = sh.name || s.name; s.fresh = true; delete s.up; delete s.file;
      if (buf) {
        BYTES.set(nid, buf); while (BYTES.size > BYTE_MAX) BYTES.delete(BYTES.keys().next().value);
        buf.then(function (b) { keepOnDevice(nid, b, isPdfBytes(new Uint8Array(b)) ? 'application/pdf' : (file && file.type) || 'image/jpeg'); }).catch(function () { /* 덤 */ });
      }
      LOCALB.delete(old);
      var move = function (o) { if (o && Object.prototype.hasOwnProperty.call(o, old)) { o[nid] = o[old]; delete o[old]; } };
      move(S.cache); move(docP); move(S.maps); move(S.rAnno); if (S.cache[nid]) S.cache[nid].fid = nid;
      S.cacheOrder = S.cacheOrder.map(function (x) { return x === old ? nid : x; });
      if (S.right && S.right.fid === old) S.right.fid = nid;
      var sig = function (k) { return typeof k === 'string' && k.indexOf(old + '|') === 0 ? nid + k.slice(old.length) : k; };      // 그려 둔 그림의 이름표
      Array.from(S.pcache.keys()).forEach(function (k) { var k2 = sig(k); if (k2 !== k) { S.pcache.set(k2, S.pcache.get(k)); S.pcache.delete(k); } });
      S.pcCur = sig(S.pcCur); S.drawnSig = sig(S.drawnSig); if (S.lay) S.lay.sig = sig(S.lay.sig);
      ['mine', 'team'].forEach(function (ly) {                                             // 곡 연결 · 페이지 연결
        Object.keys(S.cfg[ly]).forEach(function (k) {
          var c = k.indexOf('|'), kind = k.slice(0, c), key = k.slice(c + 1), v = S.cfg[ly][k], js = JSON.stringify(v), hit = key === old || (js && js.indexOf(old) >= 0); if (!hit) return;
          if (js) v = JSON.parse(js.split(old).join(nid)); if (key === old) { delete S.cfg[ly][k]; key = nid; }
          cfgSetIn(ly, kind, key, v);
        });
      });
      scopes().forEach(function (sc) {                                                     // 내 필기
        var k0 = old + '|' + sc, k1 = nid + '|' + sc, items = S.localNote[k0]; delete S.localNote[k0];
        [S.mineLoaded, S.mineDirty, S.acApplied].forEach(function (o) { if (o && o[k0]) { o[k1] = o[k0]; delete o[k0]; } });
        if (items && items.length) { mineCachePut(nid, sc, items); saveNote(nid, sc, items, 0); }
      });
      if (S.dead) { var kept = (mineListGet(opts) || []).filter(function (x) { return x.id !== nid; }); mineListPut(opts, kept.concat([{ id: nid, name: s.name }])); return; }
      mineRemember(); paintSheetSel(); if (!minePanel.hidden) paintMinePanel();
      P.emit('sheets', sheets.slice(), []); if (viewing && S.doc) P.emit('sheet', { file: s, doc: S.doc });
      if (!S.upN || S.upN === 1) toast('🔒 나만 보는 악보를 저장했어요.', false, 1800);
    }
    function saveNote(fid, sc, items, tries) {
      opts.callServer('worshipAnnoSaveMine', [opts.token, fid, sc, items], function () { S.savedAt = Date.now(); }, function () { if (tries < 3 && !S.mineDirty[fid + '|' + sc]) setTimeout(function () { saveNote(fid, sc, items, tries + 1); }, 5000); });
    }
    function delMine(target) {
      var cur = target || sheets[S.sheetIdx]; if (!cur || !cur.mine) return;
      var viewing = sheets[S.sheetIdx] === cur;
      if (typeof root.confirm === 'function' && !root.confirm('"' + (cur.name || '악보') + '" 를 지울까요? (나만 보는 악보 — 내 필기도 함께 볼 수 없게 됩니다)')) return;
      var after = function () {
        if (S.dead) return;
        var showing = sheets[S.sheetIdx], i = sheets.indexOf(cur); if (i >= 0) sheets.splice(i, 1);
        if (!minePanel.hidden) paintMinePanel();
        if (!sheets.length) { mineRemember(); toast('지웠어요.'); paintSheetSel(); return; }
        if (viewing) { S.sheetIdx = Math.min(i, sheets.length - 1); paintSheetSel(); P.emit('sheets', sheets.slice(), []); loadSheet(S.sheetIdx, 1, true); }
        else { S.sheetIdx = Math.max(0, sheets.indexOf(showing)); paintSheetSel(); P.emit('sheets', sheets.slice(), []); }
        mineRemember();
        toast('나만 보는 악보를 지웠어요.');
      };
      if (isLocalId(cur.id)) { cur.gone = true; LOCALB.delete(cur.id); after(); return; }      // 아직 안 올라간 악보 — 올라가는 중이면 끝나는 대로 서버에서도 지움
      opts.callServer('worshipMySheetDel', [opts.token, S.room, cur.id], after, function (e) { toast((e && e.message) || '지우지 못했습니다.', true); });
    }

    /* ------------------------------------------------------------ 레이아웃 */
    /** v9.15 — 펜 입력(손바닥 무시)은 터치 화면이면 태블릿 · 컴퓨터 화면 모두에 적용 (마우스 · 트랙패드만 있는 컴퓨터는 영향 없음 — 마우스는 원래 손가락이 아님) */
    function penModeFor(v) { var nav = root.navigator || {}; return S.layout === 'tablet' || (nav.maxTouchPoints || 0) > 1 ? v : 'off'; }
    function applyLayout(l, save) {
      S.layout = l === 'tablet' ? 'tablet' : 'computer';
      if (save) { ls('layout', S.layout); S.fit = S.layout === 'tablet' ? 'page' : 'width'; S.zoom = 1; }
      el.classList.toggle('pv-tablet', S.layout === 'tablet'); el.classList.toggle('pv-computer', S.layout === 'computer');
      el.classList.toggle('pv-lefty', S.hand === 'left');
      el.classList.toggle('pv-sideopen', S.layout === 'computer' && !S.compact ? ls('side') === '1' : false);
      Array.prototype.forEach.call(el.querySelectorAll('[data-layout]'), function (b) { b.classList.toggle('on', b.getAttribute('data-layout') === S.layout); b.setAttribute('aria-pressed', b.getAttribute('data-layout') === S.layout ? 'true' : 'false'); });
      an && an.setPenMode(penModeFor(ls('penmode') || 'auto'));
      if (S.compact !== calcCompact()) setCompact(calcCompact());
      if (S.doc) renderSoon(30);
    }
    /* ------------------------------------------------------------ 좁은 화면 (아이폰 · 아이패드 세로 · 좁은 창)
       모든 도구(보기 · 필기 도구)를 "🛠 메뉴" 서랍 하나에 모읍니다. 서랍은 닫혀 있는 것이 기본이라 악보를 가리지 않고, 버튼 하나로 열고 닫습니다.
       화면 위 버튼을 서랍으로 "옮기기만" 하므로 (새로 만들지 않음) 필기 · 확대 · 화면 배치 · 실시간 동작은 그대로입니다. */
    var drawerEl = $('.pv-drawer'), menuBtn = $('.pv-menubtn'), holders = [];
    /* v6.1 — 아이패드 세로(768~1024px)는 더 이상 "좁은 화면(서랍)"이 아닙니다: 가로와 똑같이 떠 있는 도구 창을 씁니다.
       (예전에는 서랍이 열린 채 뒤 배경막이 악보를 덮어 손가락 필기가 막혔습니다.) 폰 · 아주 좁은 창만 서랍. */
    function calcCompact() { var w = root.innerWidth || 1200, hh = root.innerHeight || 800; return w < (S.layout === 'tablet' ? 700 : 900) || hh < 500; }
    function hold(node, slot) {                                       // 원래 자리를 표시해 두고 서랍으로 옮김
      var ph = doc.createComment('pv'); node.parentNode.insertBefore(ph, node); holders.push({ node: node, ph: ph }); slot.appendChild(node);
    }
    function setDrawer(open) {
      open = !!open && S.compact;
      el.classList.toggle('pv-drawopen', open); drawerEl.setAttribute('aria-hidden', open ? 'false' : 'true');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false'); menuBtn.setAttribute('aria-label', open ? '도구 메뉴 닫기' : '도구 메뉴 열기');
      menuBtn.querySelector('.ic').innerHTML = I(open ? 'close' : 'more'); menuBtn.querySelector('.nm').textContent = open ? '닫기' : '메뉴';
      if (open) { el.classList.remove('pv-sideopen'); try { drawerEl.querySelector('.pv-dclose').focus({ preventScroll: true }); } catch (e) {} }
    }
    function setCompact(on) {
      on = !!on; if (on === !!S.compact && (on ? holders.length >= 6 : !holders.length)) return;
      if (on) { applyNarrow(0); setMore(false); }                                       // v9.16 — "⋯" 에 옮겨 둔 것을 먼저 제자리로 (그다음 서랍으로)
      S.compact = on; el.classList.toggle('pv-compact', on);
      try { if (typeof paintShows === 'function' && typeof SHOWS !== 'undefined' && SHOWS) { paintShows(); if (on) requestAnimationFrame(function () { try { flPlace('metro'); } catch (e) {} }); } } catch (e) { /* 아직 떠 있는 창을 만들기 전 */ }
      if (on) {
        var v = drawerEl.querySelector('[data-slot="view"]'), t = drawerEl.querySelector('[data-slot="tools"]');
        [$('.pv-zoom'), $('.pv-layoutseg'), $('.pv-chips')].forEach(function (n) { if (n) hold(n, v); });
        void t;                                                          // 2026-11 Ark — 폰에서도 필기 도구는 위 막대 아래 한 줄 (서랍으로 옮기지 않음)
        var ac = drawerEl.querySelector('[data-slot="acts"]');                            // v9.16 — 폰: 유튜브 · 전체 화면 · 밝기 · 악보 편집 · 떠 있는 창도 서랍(⋯) 안으로
        [songs.length ? $('.pv-psw') : $('.pv-sheetwrap'), $('.pv-keyctl'), $('.pv-hx'), $('.pv-acts')].forEach(function (n) { if (n) hold(n, ac); });      // 악보 고르기도 서랍 맨 위 (곡 칸을 넓게)
        el.classList.remove('pv-sideopen');
      } else {
        setDrawer(false);
        holders.splice(0).forEach(function (x) { if (x.ph.parentNode) { x.ph.parentNode.insertBefore(x.node, x.ph); x.ph.remove(); } });
        if (S.layout === 'computer' && ls('side') === '1') el.classList.add('pv-sideopen');
      }
      if (typeof ksSavePlace === 'function') ksSavePlace();
    }
    function autoFit() {                                              // 폰을 옆으로 눕히면 한 페이지가 너무 작아지므로 가로 폭에 맞춤. 사용자가 맞춤을 직접 바꿨다면 존중
      if (S.fitUser) return; var f = (S.compact && (root.innerWidth || 0) > (root.innerHeight || 0) && (root.innerHeight || 0) < 500) ? 'width' : 'page';   // 기본은 "한 페이지 맞춤" (Step 2.11) — 폰을 눕힌 낮은 화면만 가로 폭 맞춤
      if (f !== S.fit) { S.fit = f; S.zoom = 1; if (S.doc) renderPage(); }
    }
    /* v6.1 — 아이패드 세로처럼 폭이 1100px 보다 좁은 (서랍이 아닌) 화면: 위 막대를 한 줄로 — 확대 · 여백 · 두 페이지 · 화면 배치는 "⋯" 안으로 */
    var moreEl = $('.pv-morepop'), moreBtn = $('.pv-morebtn'), moreHold = [];
    /* v9.16 — 접는 단계: 0 = 모두 위 막대 · 1 = 확대(−/맞춤/+ · 여백 · 두 페이지)를 「⋯」 안으로 · 2 = 실시간 알약도 「⋯」 안으로 (폭을 실제로 재서 정함) */
    var mpView = moreEl.querySelector('.pv-mp-view');
    function applyNarrow(level) {
      level = S.compact ? 0 : (level === true ? 1 : level === false ? 0 : (+level || 0));
      if (level === (S.narrowLv || 0) && moreHold.length === (level >= 2 ? 2 : level)) return;
      moreHold.splice(0).forEach(function (x) { if (x.ph.parentNode) { x.ph.parentNode.insertBefore(x.node, x.ph); x.ph.remove(); } });
      S.narrowLv = level; S.narrow = level > 0; el.classList.toggle('pv-narrow', level > 0); el.classList.toggle('pv-narrow2', level > 1);
      var mv = level >= 2 ? [$('.pv-zoom'), $('.pv-chips')] : level === 1 ? [$('.pv-zoom')] : [];
      mv.forEach(function (n) { if (n && n.parentNode) { var ph = doc.createComment('pvm'); n.parentNode.insertBefore(ph, n); moreHold.push({ node: n, ph: ph }); mpView.appendChild(n); } });
    }
    /** v9.15 → v9.16 — 단추가 막대에 다 안 들어가면 단계적으로 접음: 실제로 넘치는지 재서 정함. 곡 · 악보 알약이 좁으면 악보 칸은 아이콘만(.pv-tight) — 줄바꿈은 하지 않습니다 */
    function setNarrow() {
      var top = $('.pv-top'), t = $('.pv-title');
      el.classList.remove('pv-tworow');
      if (S.compact || !top) { applyNarrow(0); el.classList.remove('pv-tight'); return; }
      var keep = t ? t.style.minWidth : '', lv = 0;
      el.classList.remove('pv-tight');
      for (lv = 1; lv < 2; lv++) {                                                 // 펴 놓고 재야 정확 (같은 프레임 안이라 깜빡이지 않음) · 2026-11 Ark — 확대 · 여백 · 두 페이지는 늘 「⋯」 안 (시안)
        applyNarrow(lv);
        if (t) t.style.minWidth = lv === 0 ? '230px' : '170px';                     // 곡 · 악보 알약이 최소한 이만큼은 보여야 함
        var over = top.scrollWidth - top.clientWidth > 1;
        if (t) t.style.minWidth = keep;
        if (!over) break;
      }
      if (lv > 2) lv = 2;
      applyNarrow(lv);
      if (t && t.getBoundingClientRect().width < 300) el.classList.add('pv-tight');   // 좁으면 악보 칸은 📄 아이콘만 (누르면 그대로 목록)
    }
    function setMore(open) {
      open = !!open && !S.compact; el.classList.toggle('pv-moreopen', open); moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { var ub = moreEl.querySelector('[data-a="ak-usage"]'); if (ub) ub.hidden = !(P.liveUsage && P.liveUsage.owner && P.liveUsage.owner()); }
      if (open) {                                                                  // v9.16 — 「⋯」 바로 아래, 화면 밖으로 나가지 않게
        try { var br = moreBtn.getBoundingClientRect(), er = el.getBoundingClientRect(); moreEl.style.top = Math.round(br.bottom - er.top + 6) + 'px'; moreEl.style.right = Math.max(8, Math.round(er.right - br.right)) + 'px'; } catch (e) { /* 자리는 CSS 기본값 */ }
      }
    }
    function moreOutside(e) { if (!el.classList.contains('pv-moreopen')) return; var tg = e.target; if (tg && tg.closest && (tg.closest('.pv-morepop') || tg.closest('.pv-morebtn'))) return; setMore(false); }
    doc.addEventListener('pointerdown', moreOutside, true);      // (닫을 때 떼기는 아래 P.on('close') 에서)
    var fitT = 0; function fitSoon() { clearTimeout(fitT); fitT = setTimeout(function () { if (!S.dead) setNarrow(); }, 80); }
    /* v9.16 — 막대 폭이 바뀔 때만 다시 잽니다 (알약 글자가 바뀌면 renderChips 가 부름). 접은 것을 옮기는 동안 생기는 크기 변화로 계속 다시 재지 않게 폭을 기억 */
    var fitW = 0;
    try { if (root.ResizeObserver) { var fitRo = new root.ResizeObserver(function () { var tp = $('.pv-top'), w = tp ? Math.round(tp.clientWidth) : 0; if (w !== fitW) { fitW = w; fitSoon(); } }); var tq = $('.pv-top'); if (tq) fitRo.observe(tq); } } catch (e) { /* 없어도 창 크기 · 방향이 바뀔 때는 다시 잼 */ }
    function checkCompact() { var c = calcCompact(); if (c !== !!S.compact) { setCompact(c); if (S.doc) renderSoon(40); } setNarrow(); autoFit(); }
    menuBtn.onclick = function () { setDrawer(!el.classList.contains('pv-drawopen')); };
    var orT = 0; function onOrient() { clearTimeout(orT); orT = setTimeout(function () { if (!S.dead) checkCompact(); }, 200); }
    root.addEventListener('orientationchange', onOrient);

    /* 필기 도구 막대 접기/펴기 — 접으면 악보가 화면 전체 폭을 씁니다. 도구 막대는 그대로 두고 숨기기만 해서 필기 · 실시간 동기화에 영향이 없습니다 */
    var toolsBtn = $('.pv-toolsbtn');
    /* 2026-11 Ark — 도구 줄 높이만큼 악보 칸을 아래로 (--ak-trh) — 줄이 접히거나 글꼴 줄이 생겨도 따라감 */
    function trhSync() {
      el.classList.toggle('lt-2', (toolsEl.clientWidth || el.clientWidth || 0) < 1130);          // 좁으면 도구 줄을 두 줄로 (둘째 줄 = 지금 도구에 필요한 것) — 도구를 바꿔도 높이는 그대로라 악보가 움직이지 않음
      if (S.dead) return; var on = !el.classList.contains('pv-toolshide') && !S.fs, hgt = on ? Math.round(toolsEl.getBoundingClientRect().height) : 0;
      var cur = el.style.getPropertyValue('--ak-trh'); if (cur !== hgt + 'px') { el.style.setProperty('--ak-trh', hgt + 'px'); if (typeof renderSoon === 'function') renderSoon(60); }
    }
    try { if (root.ResizeObserver) new root.ResizeObserver(function () { trhSync(); }).observe(toolsEl); } catch (e) { /* 열고 닫을 때 다시 잼 */ }
    function setTools(show, save) {
      el.classList.toggle('pv-toolshide', !show);
      try { if (!show && typeof placePill === 'function') placePill(); else if (show && FL.tools) requestAnimationFrame(function () { flPlace('tools'); }); } catch (e) {}
      toolsBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
      var penB = el.querySelector('.pv-penbtn'); if (penB) { penB.setAttribute('aria-pressed', show ? 'true' : 'false'); penB.setAttribute('aria-label', show ? '필기 도구 닫기' : '필기 도구 열기'); }
      requestAnimationFrame(trhSync);
      toolsBtn.setAttribute('aria-label', show ? '필기 도구 숨기기' : '필기 도구 보이기');
      toolsBtn.querySelector('.ic').innerHTML = I(show ? 'up' : 'pen');
      toolsBtn.querySelector('.nm').textContent = show ? '도구' : '도구 열기';
      if (save) ls('tools', show ? '1' : '0');
      try { paintShows(); } catch (e) { /* 메뉴 칸이 아직 없으면 나중에 */ }
      renderSoon(60);            // 넓어진(좁아진) 칸에 맞춰 악보를 다시 그림
    }
    toolsBtn.onclick = function () { if (S.pillMoved && Date.now() - S.pillMoved < 400) return; setTools(el.classList.contains('pv-toolshide'), true); };
    /* 태블릿 위 캡슐 도크 — 기본은 "도구 아이콘 + 되돌리기 + ⋯"만. ⋯ 를 누르면 색 · 굵기 · 글꼴 · 나만 보기가 펼쳐지고, ▴ 를 누르면 도크 전체가 작은 알약(✏️ 도구 열기)으로 접힙니다 */
    S.dockMore = ls('dockmore') === null ? S.layout === 'computer' : ls('dockmore') === '1'; el.classList.toggle('pv-dockmore', S.dockMore);   // v6 — 컴퓨터는 처음부터 펼침 (색 · 굵기 · 나만 보기), 태블릿은 접힘
    S.fbadge = ls('fbadge') !== '0';                                   // 악보 맨 위 송폼 배지 (기본 켬) — Step 2.15
    function setDockMore(on, save) {
      S.dockMore = !!on; el.classList.toggle('pv-dockmore', S.dockMore); if (save) ls('dockmore', S.dockMore ? '1' : '0');
      var b = toolsEl.querySelector('[data-a="dockmore"]'); if (b) { b.setAttribute('aria-pressed', S.dockMore ? 'true' : 'false'); b.setAttribute('aria-expanded', S.dockMore ? 'true' : 'false'); }
    }
    if (!(root.__YN_KEEP_TOOLS && ls('tools') === '1')) setTools(false, false);   // V838 — 라이브 악보를 열 때마다 도구는 늘 접힌 채로 시작 (열어 쓰는 동안만 펴짐). __YN_KEEP_TOOLS 는 옛 기본값으로 시험하는 시험 전용
    /* ------------------------------------------------------------ 전체 화면 (악보만 크게) — Step 2.11
       ⛶ 를 누르면 위 메뉴 · 필기 도구 · 패널이 모두 사라지고 악보가 화면을 꽉 채웁니다(브라우저 주소창도 가능한 곳에서는 숨김).
       악보를 한 번 톡 누르면 위쪽에 얇은 메뉴(나가기 · 페이지 · 맞춤 · 도구 · 패널)가 나타났다 5초 뒤 사라지고, 필기 중에는 위 가운데 작은 손잡이로 부릅니다. */
    S.fs = false; S.fsT = 0; S.fsSide = false; S.fsTools = true;
    function fsBar(on) {
      clearTimeout(S.fsT); el.classList.toggle('pv-fsbar-on', !!on);
      if (on) S.fsT = setTimeout(function () { if (!el.classList.contains('pv-sideopen') && !S.dead) el.classList.remove('pv-fsbar-on'); }, 5000);
    }
    function fsNative(on) {
      try {
        var d = root.document;
        if (on) { var de = d.documentElement; if (!d.fullscreenElement && de.requestFullscreen) { var r = de.requestFullscreen({ navigationUI: 'hide' }); if (r && r.catch) r.catch(function () { /* 아이폰 등: 브라우저 전체 화면이 없으면 화면 안에서만 */ }); } }
        else if (d.fullscreenElement && d.exitFullscreen) { var r2 = d.exitFullscreen(); if (r2 && r2.catch) r2.catch(function () {}); }
      } catch (e) { /* 전체 화면을 못 써도 화면 안 전체 보기는 동작 */ }
    }
    function setFs(on) {
      on = !!on; if (S.fs === on) return; S.fs = on;
      el.classList.toggle('pv-fs', on); el.querySelector('.pv-fsbtn').setAttribute('aria-pressed', on ? 'true' : 'false');
      if (on) { S.fsSide = el.classList.contains('pv-sideopen'); S.fsTools = !el.classList.contains('pv-toolshide'); toggleSide(false); setDrawer(false); setTools(false, false); fsBar(true); }
      else { clearTimeout(S.fsT); el.classList.remove('pv-fsbar-on'); setTools(S.fsTools, false); if (S.fsSide) toggleSide(true); }
      fsNative(on); renderSoon(120); P.emit('fs', on);
    }
    function onFsChange() { if (S.fs && !root.document.fullscreenElement && S.fsNativeOn) setFs(false); S.fsNativeOn = !!root.document.fullscreenElement; }   // 브라우저 Esc 로 나가면 화면 안 전체 보기도 함께 끝냄
    doc.addEventListener('fullscreenchange', onFsChange);
    var fsDown = null;
    function fsPointerDown(e) { fsDown = S.fs && S.tool === 'none' && e.pointerType !== 'pen' && !(e.target.closest && e.target.closest('button,select,input,a,.pv-fsbar,.pv-mq,.pv-side')) ? { x: e.clientX, y: e.clientY, t: Date.now() } : null; }
    function fsPointerUp(e) {
      var d = fsDown; fsDown = null; if (!d || !S.fs) return;
      if (Math.abs(e.clientX - d.x) < 8 && Math.abs(e.clientY - d.y) < 8 && Date.now() - d.t < 450) fsBar(!el.classList.contains('pv-fsbar-on'));      // 톡 = 메뉴 켜기/끄기 (끌거나 확대하는 손짓은 제외)
    }
    stage.addEventListener('pointerdown', fsPointerDown); stage.addEventListener('pointerup', fsPointerUp);

    function toggleSide(force) {
      var on = force != null ? force : !el.classList.contains('pv-sideopen');
      if (on && S.compact) setDrawer(false);
      el.classList.toggle('pv-sideopen', on);
      if (S.layout === 'computer' && !S.compact) ls('side', on ? '1' : '0');
      if (on && !S.tab && P.tabs.length) showTab(P.tabs[0].id);
      renderSoon(260);
    }

    /* ------------------------------------------------------------ 악보 불러오기 · 그리기 */
    function ensurePdfjs() { return warmPdfjs(); }
    /* v9.5 — 열어 둔 악보 문서는 10개까지 (예전 5개) — 곡별로 나눈 악보가 많아도 앞뒤 곡으로 넘어갈 때 다시 받아 읽지 않게 */
    var DOC_MAX = 10;
    var docP = {};                                                                      // 같은 악보를 동시에 두 번 열지 않게 (미리 받기 · 미리 그리기 · 넘김이 겹칠 때)
    function fetchDoc(f) {
      var c = S.cache[f.id]; if (c) return Promise.resolve(c);
      if (docP[f.id]) return docP[f.id];
      var p = openDoc(f); docP[f.id] = p;
      p.then(function () { delete docP[f.id]; }, function () { delete docP[f.id]; });
      return p;
    }
    function openDoc(f) {
      if (/\.pdf$/i.test(f.name || '')) warmPdfjs().catch(function () { /* 아래에서 다시 시도하며 오류를 알립니다 */ });      // 악보를 받는 동안 PDF 도구도 나란히
      return sheetBytes(f.id).then(function (buf) {
        var u8 = new Uint8Array(buf), isPdf = isPdfBytes(u8);
        if (isPdf) {
          u8 = u8.slice();                                                      // pdf.js 는 받은 버퍼를 작업자에게 넘겨 버리므로, 기억해 둔 원본은 그대로 두고 복사본을 줌
          return ensurePdfjs().then(function () { return root.pdfjsLib.getDocument({ data: u8 }).promise; }).then(function (pdf) { return { pdf: pdf, n: pdf.numPages }; },
            function (e) { throw new Error(e && e.name === 'PasswordException' ? '암호가 걸린 PDF 는 열 수 없습니다.' : 'PDF 를 읽지 못했습니다 (파일이 손상되었을 수 있습니다).'); });
        }
        var type = /^\x89PNG/.test(String.fromCharCode.apply(null, u8.slice(0, 4))) ? 'image/png' : 'image/jpeg';
        var blob = new Blob([u8], { type: type });
        if (root.createImageBitmap) return decodeScaled(blob, u8).then(function (bm) { return { img: bm, n: 1 }; }, function () { throw new Error('사진 악보를 읽지 못했습니다.'); });
        return new Promise(function (res, rej) { var im = new root.Image(); im.decoding = 'async'; im.onload = function () { res({ img: prescale(im), n: 1 }); root.URL.revokeObjectURL(im.src); }; im.onerror = function () { rej(new Error('사진 악보를 읽지 못했습니다.')); }; im.src = root.URL.createObjectURL(blob); });
      }).then(function (d) {
        d.fid = f.id; S.cache[f.id] = d; S.cacheOrder.push(f.id);
        while (S.cacheOrder.length > DOC_MAX) { var old = S.cacheOrder.shift(); if (S.cache[old] && S.cache[old] === S.doc && S.cacheOrder.length) { S.cacheOrder.push(old); continue; }      // 지금 보고 있는 악보는 지우지 않음
          if (S.cache[old] && S.cache[old].pdf && old !== f.id) { try { S.cache[old].pdf.destroy(); } catch (e) {} } delete S.cache[old]; }
        return d;
      });
    }
    function pageInfo(d, pg) {
      if (d.img) {
        var iw = d.img.width || d.img.naturalWidth, ih = d.img.height || d.img.naturalHeight;
        return Promise.resolve({ w: iw, h: ih, draw: function (cv, scale) { var c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(d.img, 0, 0, cv.width, cv.height); return { promise: Promise.resolve(), cancel: function () {} }; },
          /* v9.7 — 확대했을 때 보이는 부분만 선명하게 (ox · oy = 그 배율에서 왼쪽 위 화소) */
          drawRegion: function (cv, scale, ox, oy) { var c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.setTransform(1, 0, 0, 1, -ox, -oy); c.drawImage(d.img, 0, 0, iw * scale, ih * scale); c.setTransform(1, 0, 0, 1, 0, 0); return { promise: Promise.resolve(), cancel: function () {} }; } });
      }
      return d.pdf.getPage(pg).then(function (p) {
        var v1 = p.getViewport({ scale: 1 });
        return { w: v1.width, h: v1.height, draw: function (cv, scale) { var v = p.getViewport({ scale: scale }); var t = p.render({ canvasContext: cv.getContext('2d'), viewport: v }); return t; },
          drawRegion: function (cv, scale, ox, oy) { var v = p.getViewport({ scale: scale }); return p.render({ canvasContext: cv.getContext('2d'), viewport: v, transform: [1, 0, 0, 1, -ox, -oy] }); } };
      });
    }
    /** 어떤 페이지든 canvas 에 그려 줍니다 (화면 · 내보내기 공용). scale = 원본 1 기준 배율 */
    function renderTo(cv, d, pg, scale) {
      return pageInfo(d, pg).then(function (info) {
        cv.width = Math.max(1, Math.round(info.w * scale)); cv.height = Math.max(1, Math.round(info.h * scale));
        var c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
        var t = info.draw(cv, scale); return t.promise.then(function () { return info; });
      });
    }
    /* ------------------------------------------------------------ 자동 여백 맞춤 (악보를 화면에 최대한 크게)
       페이지의 "글자 · 음표가 있는 부분"만 찾아(작은 그림으로 훑어서) 그 부분이 화면을 꽉 채우도록 확대하고, 스크롤 위치를 그 부분 시작점에 맞춥니다.
       여백을 자르지 않고 "확대 + 스크롤 위치"만 쓰기 때문에 필기 좌표(페이지 전체 기준 0~1)와 다른 사람 화면과의 동기화는 그대로입니다. 여백은 스크롤하면 보입니다. */
    S.crop = ls('crop') !== '0';
    var cropBtn = $('.pv-cropbtn');
    function syncCropUi() { cropBtn.classList.toggle('on', !!S.crop); cropBtn.setAttribute('aria-pressed', S.crop ? 'true' : 'false'); }
    syncCropUi();
    var CROP_PAD = 0.025, CROP_MAX_UP = 2.4, CROP_MIN_GAIN = 1.06;
    /** 작은 그림 데이터에서 잉크(어두운 점)가 있는 범위를 0~1 로. 없으면 null — 순수 계산이라 시험에서도 씁니다 */
    function inkBounds(data, w, h) {
      var rows = new Array(h).fill(0), cols = new Array(w).fill(0), i, x, y;
      for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = (y * w + x) * 4; if (data[i + 3] > 40 && (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) < 225) { rows[y]++; cols[x]++; } }
      function span(a, n) { var lo = -1, hi = -1; for (var k = 0; k < a.length; k++) if (a[k] >= n) { if (lo < 0) lo = k; hi = k; } return lo < 0 ? null : [lo, hi + 1]; }
      var r = span(rows, 2), c = span(cols, 2); if (!r || !c) return null;
      return { x0: c[0] / w, x1: c[1] / w, y0: r[0] / h, y1: r[1] / h };
    }
    function cropOf(d, pg, info) {
      d.crops = d.crops || {}; if (d.crops[pg] !== undefined) return Promise.resolve(d.crops[pg]);
      var cv = doc.createElement('canvas'), sc = 280 / Math.max(1, info.w); cv.width = Math.max(8, Math.round(info.w * sc)); cv.height = Math.max(8, Math.round(info.h * sc));
      var c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
      var t; try { t = info.draw(cv, sc); } catch (e) { d.crops[pg] = null; return Promise.resolve(null); }
      return t.promise.then(function () {
        var b = null; try { b = inkBounds(c.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); } catch (e) {}
        if (b) { b.x0 = Math.max(0, b.x0 - CROP_PAD); b.y0 = Math.max(0, b.y0 - CROP_PAD); b.x1 = Math.min(1, b.x1 + CROP_PAD); b.y1 = Math.min(1, b.y1 + CROP_PAD);
          if ((b.x1 - b.x0) > 0.94 && (b.y1 - b.y0) > 0.94) b = null; }                // 이미 꽉 찬 페이지는 그대로
        d.crops[pg] = b; return b;
      }, function () { d.crops[pg] = null; return null; });
    }
    /** 태블릿 위 캡슐 도크가 열려 있으면 그 밑에서부터 악보가 시작 (도크가 악보 윗부분을 가리지 않게) */
    function dockPad() { return 0; }                                   // v6 — 도구 도크는 악보 위에 떠 있고 옮길 수 있으므로 악보를 밀어내지 않습니다
    var DOCK_PAD = 54;
    /* v12.11 — 악보 칸 크기는 ResizeObserver 가 알려 준 값을 씀 — 넘길 때마다 clientWidth 를 읽어 화면 배치를 억지로 다시 계산하던 것(넘김마다 수 ms)을 없앰.
       크기가 바뀌면 곧 다시 그림 (패널 열고 닫기 · 회전 · 창 크기) */
    var STG = { w: 0, h: 0 };
    function stageRead() { if (!STG.w) { STG.w = stage.clientWidth; STG.h = stage.clientHeight; } }      // 비어 있으면 한 번 읽어 채움 (그다음부터는 ResizeObserver 가 고침)
    function stageW() { stageRead(); return STG.w; }
    function stageH() { stageRead(); return STG.h; }
    try {
      if (root.ResizeObserver) new root.ResizeObserver(function () {
        var cw = stage.clientWidth, ch = stage.clientHeight, had = STG.w > 0, moved = STG.w !== cw || STG.h !== ch;     // (이 안에서는 배치가 이미 끝나 있어 읽어도 싸요)
        STG.w = cw; STG.h = ch;
        if (moved && had && S.doc && !S.dead) renderSoon(60);
      }).observe(stage);
    } catch (e) { /* 없으면 예전처럼 그때그때 읽음 */ }
    function fitScale(info, cr) {
      var aw = Math.max(200, stageW() - (S.layout === 'computer' && !S.compact ? 24 : 8)), ah = Math.max(200, stageH() - 8 - dockPad());
      if (spreadOn()) aw = Math.max(150, (aw - 12) / 2);                 // 두 페이지 : 각 페이지가 가로 절반
      function one(w, h) { var fw = aw / w, fh = ah / h; return S.fit === 'page' ? Math.min(fw, fh) : fw; }
      var full = one(info.w, info.h); if (!cr) return full;
      var up = one(info.w * (cr.x1 - cr.x0), info.h * (cr.y1 - cr.y0));
      return up < full * CROP_MIN_GAIN ? full : Math.min(up, full * CROP_MAX_UP);
    }
    /* ------------------------------------------------------------ 두 페이지 나란히 (컴퓨터 화면)
       왼쪽 = 지금 페이지 (필기 · 실시간 동기화는 이 페이지에만 — 기존 그대로). 오른쪽 = 다음 페이지 (보기 전용, 눌러서 왼쪽으로 가져오면 필기 가능). */
    var box2 = $('.pv-pagebox2'), pdf2 = $('.pv-pdf2'), spreadBtn = $('.pv-spreadbtn');
    var anno2 = $('.pv-anno2');
    /* 2026-12-22 — 두 페이지 보기의 오른쪽 페이지에서는 형광펜이 악보 글자를 덮어 흐리게 보였음 → 왼쪽과 똑같이 곱하기(multiply) 층을 따로 둠 */
    var hl2 = doc.createElement('canvas'); hl2.className = 'pv-hl2'; hl2.setAttribute('aria-hidden', 'true'); hl2.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;mix-blend-mode:multiply;display:none';
    if (anno2 && anno2.parentNode) anno2.parentNode.insertBefore(hl2, anno2);
    /* 두 쪽 보기 — 오른쪽 페이지 위에도 필기(송폼 라벨 · 펜 · 글자 …)를 보기 전용으로 얹습니다.
       같은 악보 파일이면 지금 불러온 필기에서, 다음 악보 파일이면 그 파일의 필기를 한 번 받아 둡니다 (기기 저장분 → 서버, 1분 동안 다시 묻지 않음) */
    S.right = null; S.rAnno = {};
    function rightAnnoOf(fid) {
      var e = S.rAnno[fid];
      if (e && (e.loading || Date.now() - e.at < 60000)) return e;
      var keep = e && e.items ? e.items : null;
      e = S.rAnno[fid] = { at: Date.now(), loading: 0, items: keep || { team: [], mine: [] } };
      var got = { team: {}, mine: {} }, put = function (ly, list) { (list || []).forEach(function (it) { if (it && it.id) got[ly][it.id] = it; }); };
      scopes().forEach(function (sc) { var c = acacheGet(fid, sc); if (c) { put('team', c.team); put('mine', c.mine); } });
      var done = function () { e.items = { team: Object.keys(got.team).map(function (k) { return got.team[k]; }), mine: Object.keys(got.mine).map(function (k) { return got.mine[k]; }) }; paintRightAnno(); };
      done();
      if (isLocalId(fid)) { scopes().forEach(function (sc) { put('mine', S.localNote[fid + '|' + sc]); }); done(); return e; }
      if (opts.callServer) scopes().forEach(function (sc) {
        e.loading++;
        opts.callServer('worshipAnnoLoad', [opts.token, fid, sc, false], function (r) { e.loading--; if (r) { put('team', r.team); put('mine', r.mine); } e.at = Date.now(); done(); },
          function () { e.loading--; e.at = Date.now(); });
      });
      return e;
    }
    function paintRightAnno() {
      var R = S.right;
      if (!anno2 || !R || !spreadOn() || box2.style.display === 'none') { if (anno2 && anno2.width) { anno2.width = anno2.height = 0; } if (hl2.width) { hl2.width = hl2.height = 0; hl2.style.display = 'none'; } return; }
      var W = Math.round(R.w * R.dpr), H = Math.round(R.h * R.dpr);
      anno2.style.width = R.w + 'px'; anno2.style.height = R.h + 'px';
      if (anno2.width !== W || anno2.height !== H) { anno2.width = W; anno2.height = H; }
      var c = anno2.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
      try {
        var list;
        if (R.fid === fileId()) list = ['team', 'mine'].reduce(function (a, ly) { return a.concat(an.isVisible && !an.isVisible(ly) ? [] : an.items(ly)); }, []);
        else { var e = rightAnnoOf(R.fid); list = (e.items.team || []).concat(e.items.mine || []); }
        list = list.filter(function (it) { return it && it.pg === R.p; });
        var hls = list.filter(function (i) { return i.t === 'hl'; });
        if (hls.length) {
          hl2.style.left = anno2.offsetLeft + 'px'; hl2.style.top = anno2.offsetTop + 'px'; hl2.style.width = R.w + 'px'; hl2.style.height = R.h + 'px'; hl2.style.display = 'block';
          if (hl2.width !== W || hl2.height !== H) { hl2.width = W; hl2.height = H; }
          var hc = hl2.getContext('2d'); hc.setTransform(1, 0, 0, 1, 0, 0); hc.clearRect(0, 0, W, H); hls.forEach(function (it) { YA.drawItem(hc, it, W, H); });
        } else if (hl2.width) { hl2.width = hl2.height = 0; hl2.style.display = 'none'; }
        list.forEach(function (it) { if (it.t !== 'hl') YA.drawItem(c, it, W, H); });
      } catch (er) { /* 필기를 못 그려도 악보는 그대로 */ }
    }
    /* 허브 v5 — 아이패드를 가로로 눕힌 태블릿 화면(라이브 모드)에서도 두 페이지를 나란히 (넓은 가로 화면에서만) */
    function landscapeWide() { var w = root.innerWidth || 0, hh = root.innerHeight || 0; return w > hh && w >= 1000; }
    function spreadAllowed() { return S.layout === 'computer' || (S.layout === 'tablet' && landscapeWide()); }
    function spreadOn() { return !!S.spread && spreadAllowed() && stageW() >= 860; }
    function syncSpreadUi() {
      var on = spreadOn(), can = spreadAllowed();
      el.classList.toggle('pv-spread', on); spreadBtn.style.display = can ? '' : 'none';
      spreadBtn.classList.toggle('on', on); spreadBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); var spTop = el.querySelector('.pv-spreadtop'); if (spTop) { spTop.style.display = can ? '' : 'none'; spTop.classList.toggle('on', on); spTop.setAttribute('aria-pressed', on ? 'true' : 'false'); } var fsSp = el.querySelector('.pv-fsspread'); if (fsSp) { fsSp.style.display = can ? '' : 'none'; fsSp.classList.toggle('on', on); fsSp.setAttribute('aria-pressed', on ? 'true' : 'false'); fsSp.title = on ? '한 페이지로 보기' : '두 페이지 보기'; }
      if (!on) box2.style.display = 'none';
    }
    /* v11 — 두 페이지 보기는 "파일 하나" 안에서만 짝을 짓지 않고, 악보 파일이 여러 개로 나뉘어 있어도 이어서 두 페이지씩 보입니다.
       오른쪽 페이지 = 같은 파일의 다음 페이지 · 파일 끝이면 다음 악보 파일의 첫 페이지 (넘기는 순서와 같은 순서). */
    function sheetIdxOf(d) { if (!d) return -1; for (var i = 0; i < sheets.length; i++) if (sheets[i].id === d.fid) return i; return -1; }
    /** 2026-12 — 넘김 순서 = 콘티 순서 그대로: 1번 곡의 악보들 → 2번 곡의 악보들 → … → 콘티 밖 악보.
     *  (예전: 악보 목록 순서대로 넘겨서, 한 악보를 두 곡이 쓰거나 한 파일에 여러 곡이 들었거나 곡에 고른 쪽이 있으면 순서가 어긋났음)
     *  항목 { s: 악보 번호, p: 시작 페이지, song: 곡 번호 | -1 } */
    function flowList() {
      var an = pickAnalyze(); if (!an || !songs.length) return null;
      var bucket = [], tail = [], seen = {};
      for (var i = 0; i < songs.length; i++) {
        var mine = {}, B = bucket[i] = [], add = function (e, pg) { if (!e || !sheets[e.idx] || mine[e.idx]) return; mine[e.idx] = 1; seen[e.idx] = 1; B.push({ s: e.idx, p: pg || 1, song: i }); };
        add(an.chosen[i], an.chosen[i] && an.chosen[i].page);
        ((an.more || [])[i] || []).forEach(function (e) { add(e, 1); });
        ((an.mine || [])[i] || []).forEach(function (e) { add(e, 1); });
      }
      /* 곡에 안 붙은 악보도 페이지에서 곡을 찾았으면 (악보 맨 위 제목 · 이 페이지의 곡) 그 곡 자리에 — 한 파일에 여러 곡이면 곡마다 */
      sheets.forEach(function (f, j) {
        if (seen[j] || an.alt[f.id] != null) return;
        var ov = cfgGet('sheetsong', f.id), starts = [];
        if (!(ov && ov.out)) {
          var m = mapOf(f), keys = {}, last = -1;
          [m.manual, m.split, m.auto].forEach(function (o) { Object.keys(o || {}).forEach(function (k) { if (+k >= 1) keys[+k] = 1; }); });
          [1].concat(Object.keys(keys).map(Number).sort(function (a, b) { return a - b; })).forEach(function (pg) {
            var sg = resolveSong(f, pg); if (sg >= 0 && sg !== last && !starts.some(function (x) { return x.p === pg; })) starts.push({ s: j, p: pg, song: sg }); if (sg >= 0) last = sg;
          });
        }
        if (starts.length) starts.forEach(function (e) { bucket[e.song].push(e); });
        else tail.push({ s: j, p: 1, song: -1 });                                     // 정말 모르는 악보 · 「콘티 밖」 으로 정한 악보만 맨 뒤
      });
      var out = [];
      bucket.forEach(function (B) { out = out.concat(B); });
      return { list: out.concat(tail), an: an };
    }
    /** 지금 (악보 si · 곡 song · 페이지 pg) 에서 dir 쪽 다음 항목 — 없으면 null, 계산이 안 되면 undefined */
    function flowTarget(si, song, dir, pg) {
      var F = pickSafe(flowList, null); if (!F) return undefined;
      var L = F.list, k = -1, f = sheets[si];
      for (var a = 0; a < L.length; a++) if (L[a].s === si && L[a].song === song) { k = a; break; }
      if (k < 0) {                                                                     // 곡을 모르면 이 악보에서 지금 페이지가 든 항목
        for (var b = 0; b < L.length; b++) if (L[b].s === si && (pg == null || L[b].p <= pg) && (k < 0 || L[b].p >= L[k].p)) k = b;
        if (k < 0) for (var b2 = 0; b2 < L.length; b2++) if (L[b2].s === si) { k = b2; break; }
      }
      if (k < 0 && f && F.an.alt[f.id] != null && F.an.alt[f.id] >= 0) {              // 대체 악보를 보는 중 → 그 곡이 쓰는 악보 자리
        for (var c = 0; c < L.length; c++) if (L[c].s === F.an.alt[f.id]) { k = c; break; }
      }
      if (k < 0) return undefined;
      var t = L[k + dir];
      return t ? { s: t.s, p: t.p, song: t.song, k: k + dir, list: L } : null;
    }
    /** 이전 곡으로 갈 때 열 페이지 — 그 곡 부분의 마지막 페이지 (한 파일에 여러 곡이면 다음 곡 시작 바로 앞) */
    function flowEndPage(t) {
      var end = 9999;
      t.list.forEach(function (e) { if (e.s === t.s && e.p > t.p && e.p - 1 < end) end = e.p - 1; });
      return end;
    }
    function stepSheet(si, dir) {
      var t = flowTarget(si, si === S.sheetIdx ? S.songIdx : pickSafe(function () { return resolveSong(sheets[si], 1); }, -1), dir);
      if (t) return t.s;
      if (t === null) return -1;
      var j = pickSafe(function () { return PICK.neighbor(PICK.analyze(pickCtx()), si, dir); }, null); if (j == null) j = si + dir; return j >= 0 && j < sheets.length ? j : -1;
    }
    function rightPosOf(d, pg) {
      var si = sheetIdxOf(d); if (si < 0) return null;
      if (pg < d.n) return { s: si, p: pg + 1 };
      var ns = stepSheet(si, 1); return ns >= 0 ? { s: ns, p: 1 } : null;
    }
    function docAt(i) { var f = sheets[i]; if (!f) return null; return i === S.sheetIdx && S.doc ? S.doc : (S.cache[f.id] || null); }
    function withDoc(i, cb) {
      var d = docAt(i); if (d) { cb(d); return; }
      fetchDoc(sheets[i]).then(function (d2) { if (!S.dead && !S.loadingTo) cb(d2); }, function () { /* 못 열면 그대로 */ });
    }
    function goPos(t, user) { if (t.s === S.sheetIdx) goPage(t.p, user); else loadSheet(t.s, t.p, user); }
    /** 두 페이지 보기에서 "다음": 지금 보이는 오른쪽 페이지의 그다음으로 (파일 경계를 넘어서도). 오른쪽이 다음 곡이면 그 쪽을 왼쪽으로. 처리했으면 true */
    function spreadNext(user) {
      var R = S.doc ? rightPosOf(S.doc, S.page) : null; if (!R) return false;
      /* 왼쪽 · 오른쪽이 다른 곡이면 (A곡 끝 | B곡 시작) 한 쪽만 넘겨 B곡을 왼쪽으로 — 클릭 · 곡 정보가 왼쪽 곡을 따르므로 */
      var sL = -1, sR = -1;
      try { sL = resolveSong(sheets[S.sheetIdx], S.page); sR = resolveSong(sheets[R.s], R.p); } catch (e) { /* 모르면 예전처럼 두 쪽 */ }
      if (sR >= 0 && sR !== sL) { goPos(R, user); return true; }
      withDoc(R.s, function (dR) {
        var T = R.p < dR.n ? { s: R.s, p: R.p + 1 } : null;
        if (!T) { var j = stepSheet(R.s, 1); if (j >= 0) T = { s: j, p: 1 }; }
        if (T) goPos(T, user);
      });
      return true;
    }
    /** 두 페이지 보기에서 "이전": 두 페이지 뒤로 (앞 파일로 넘어가도 앞 두 페이지가 짝으로 보이게) */
    function spreadPrev(user) {
      if (S.page > 2) { goPage(S.page - 2, user); return true; }
      if (S.page === 2) { goPage(1, user); return true; }
      var s1 = stepSheet(S.sheetIdx, -1); if (s1 < 0) return true;
      withDoc(s1, function (d1) {
        if (d1.n > 1) { goPos({ s: s1, p: d1.n - 1 }, user); return; }
        var s2 = stepSheet(s1, -1); if (s2 < 0) { goPos({ s: s1, p: 1 }, user); return; }
        withDoc(s2, function (d2) { goPos({ s: s2, p: d2.n }, user); });
      });
      return true;
    }
    /** 두 페이지 보기 오른쪽(다음) 페이지 — 저장소에 있으면 붙이기만, 없으면 따로 그린 뒤 붙입니다.
     *  v9.5: 예전에는 화면 canvas 에 바로 그리면서 앞 작업을 멈추지 않아, 빨리 넘기면 "같은 canvas 에 두 번 그리기" 오류로 오른쪽이 비곤 했습니다 */
    var rightTask = null;
    function renderRight(id, pg, d) {
      syncSpreadUi();
      if (rightTask) { try { rightTask.cancel(); } catch (e) {} rightTask = null; }
      var rp = spreadOn() ? rightPosOf(d, pg) : null;
      if (!rp) { box2.style.display = 'none'; S.right = null; paintRightAnno(); return; }
      var rdoc = rp.s === sheetIdxOf(d) ? Promise.resolve(d) : fetchDoc(sheets[rp.s]);
      rdoc.then(function (d2) { if (id !== S.rid || !spreadOn()) return; return pageInfo(d2, rp.p).then(function (info) { return [d2, info]; }); }).then(function (di) {
        if (!di || id !== S.rid || !spreadOn()) return;
        var d2 = di[0], info = di[1], rn = rp.p;
        var L = sideLayout(info), w = L.cssW, hh = L.cssH, sig = pcSig(d2, rn, w, hh, L.dpr);
        var paint = function (src) {
          if (id !== S.rid || !spreadOn()) return false;
          box2.style.display = ''; box2.style.width = w + 'px'; box2.style.height = hh + 'px';
          slotShow('R', src); pdf2.style.width = w + 'px'; pdf2.style.height = hh + 'px';      // v12.11 — 오른쪽도 복사하지 않고 그 그림을 그대로 걺
          S.right = { fid: d2.fid, p: rn, w: w, h: hh, dpr: L.dpr }; paintRightAnno();
          return true;
        };
        var hit = pcGet(sig); if (hit && !(hit.cv.width > 0)) { pcDrop(sig); hit = null; }          // V899 — 비워진 그림이면 다시 그림
        if (hit) { paint(hit.cv); return; }
        (S.pre.get(sig) || prerender(d2, rn)).then(function () {
          var h2 = pcGet(sig); if (h2 && !(h2.cv.width > 0)) { pcDrop(sig); h2 = null; }
          if (h2) { paint(h2.cv); return; }
          if (id !== S.rid || !spreadOn()) return;                                          // 저장소에 자리가 없을 때만 — 따로 그려서 붙임
          var off = doc.createElement('canvas'); off.width = Math.round(w * L.dpr); off.height = Math.round(hh * L.dpr);
          var c = off.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, off.width, off.height);
          var t = info.draw(off, L.base * L.dpr); rightTask = t;
          t.promise.then(function () { if (rightTask === t) rightTask = null; if (!paint(off)) off.width = off.height = 0; }, function () { if (rightTask === t) rightTask = null; off.width = off.height = 0; });
        });
      }, function () { box2.style.display = 'none'; });
    }
    box2.onclick = function () { var rp = S.doc ? rightPosOf(S.doc, S.page) : null; if (rp) goPos(rp, true); toast('필기하려면 이 페이지가 왼쪽에 옵니다. 다음 페이지는 오른쪽에 보입니다.'); };
    S.spread = ls('spread') === '1' || (ls('spread') === null && S.layout === 'tablet' && landscapeWide());   // 태블릿 가로 화면은 처음에 두 페이지 (직접 끄면 기억)
    function toggleSpread() {
      if (!spreadAllowed() || stageW() < 860) { toast('두 페이지 보기는 넓은 화면(컴퓨터 · 가로로 눕힌 태블릿)에서만 됩니다.', true); return; }
      S.spread = !S.spread; ls('spread', S.spread ? '1' : '0'); S.zoom = 1; renderPage();
    }
    /* ------------------------------------------------------------ 그려 둔 페이지 그림 저장소
       페이지를 넘기거나 앞뒤로 되돌아갈 때, 또는 화면 크기가 그대로인 채 패널만 열고 닫을 때 PDF 를 처음부터 다시 그리지 않도록
       "이미 그려 둔 페이지 그림"을 메모리에 둡니다. 키 = 악보 + 페이지 + 화면 크기 + 화소 배율 (하나라도 다르면 새로 그림).
       · 메모리는 64MB · 10페이지까지만 (오래 안 쓴 것부터 버림) — 아이패드 같은 기기가 느려지지 않게
       · 지금 페이지를 그린 뒤 한가한 때 앞 · 뒤 페이지를 미리 그려 둡니다 (페이지 넘기기가 바로 됨) */
    S.pcache = new Map(); S.pcBytes = 0; S.pcCur = ''; S.drawnSig = null; S.drawnOk = false; S.pending = null;
    /* 폰 · 작은 태블릿은 화면 그림 자체가 메모리를 많이 쓰므로 저장소를 더 작게 (48MB), 컴퓨터는 96MB */
    var TOUCHY = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
    var PHONE = (root.innerWidth || 1200) < 900 || (root.matchMedia && root.matchMedia('(pointer: coarse)').matches && (root.innerWidth || 1200) < 1100);
    var PC_MAX_BYTES = (PHONE ? 48 : 96) * 1024 * 1024, PC_ONE_MAX = (PHONE ? 22 : 40) * 1024 * 1024, PC_MAX_N = 10;
    function pcSig(d, pg, w, h, dpr) { return d.fid + '|' + pg + '|' + w + 'x' + h + '@' + dpr; }
    function pcGet(sig) { var e = S.pcache.get(sig); if (!e) return null; S.pcache.delete(sig); S.pcache.set(sig, e); return e; }      // 방금 쓴 것을 맨 뒤로 (가장 오래 안 쓴 것이 앞)
    function pcDrop(k) { var e = S.pcache.get(k); if (!e) return; S.pcache.delete(k); S.pcBytes -= e.bytes; if (e.cv === pdfCv || e.cv === pdf2) return; try { e.cv.width = e.cv.height = 0; } catch (x) {} }      // 화면에 걸려 있는 그림은 비우지 않음 (화면에서 내려올 때 비움)
    function pcHas(cv) { var it = S.pcache.values(), n; while (!(n = it.next()).done) if (n.value.cv === cv) return true; return false; }
    /* v12.11 — 넘김 최적화: 저장해 둔 페이지 그림을 화면 canvas 에 "복사"하지 않고 그 canvas 를 그대로 화면에 겁니다 (2배 화소 한 쪽 ≈ 800만 화소 복사가 사라짐).
       화면에서 내려온 canvas 는 저장소에 있으면 그대로 두고, 아니면 비웁니다. own = 새로 그릴 때 쓰는 자기 canvas */
    var SLOT = { L: { own: pdfCv }, R: { own: pdf2 } };
    function slotShow(side, cv) {
      var cur = side === 'L' ? pdfCv : pdf2; if (cv === cur) return cv;
      /* V899 — 두 페이지 보기: 이 그림이 지금 반대쪽에 걸려 있으면(오른쪽 페이지가 왼쪽으로 넘어올 때 등) 반대쪽에 빈 canvas 를 먼저 걸어 둡니다.
         예전에는 같은 canvas 를 양쪽이 함께 가리켜, 다음 오른쪽 페이지를 걸 때 왼쪽 그림을 바꿔 치우고 오른쪽은 비어 필기만 보였습니다 */
      var oside = side === 'L' ? 'R' : 'L', ocur = side === 'L' ? pdf2 : pdfCv;
      if (cv === ocur) {
        var oo = SLOT[oside]; if (!oo.own || oo.own === cv || pcHas(oo.own)) oo.own = doc.createElement('canvas');
        var blank = oo.own; blank.className = cv.className; blank.style.cssText = cv.style.cssText; if (cv.getAttribute('aria-hidden')) blank.setAttribute('aria-hidden', cv.getAttribute('aria-hidden'));
        if (cv.parentNode) cv.replaceWith(blank);
        if (oside === 'L') pdfCv = blank; else pdf2 = blank;
      }
      cur = side === 'L' ? pdfCv : pdf2; if (cv === cur) return cv;
      cv.className = cur.className; cv.style.cssText = cur.style.cssText; if (cur.getAttribute('aria-hidden')) cv.setAttribute('aria-hidden', cur.getAttribute('aria-hidden'));
      cur.replaceWith(cv);
      if (side === 'L') pdfCv = cv; else pdf2 = cv;
      if (cur !== SLOT[side].own && !pcHas(cur)) { try { cur.width = cur.height = 0; } catch (x) {} }
      return cv;
    }
    /** 새로 그릴 canvas — 화면에 걸린 것이 저장소 것이면 자기 canvas 로 바꿔 걺 (저장해 둔 그림 위에 다른 페이지를 그리지 않게) */
    function slotOwn(side) {
      var o = SLOT[side];
      if (!o.own || pcHas(o.own)) o.own = doc.createElement('canvas');
      return slotShow(side, o.own);
    }
    function pcClear() { Array.from(S.pcache.keys()).forEach(pcDrop); S.pcBytes = 0; }
    /** bytes 가 들어갈 자리를 만듭니다 — 가장 오래 안 쓴 것부터 버리되 지금 보는 페이지(S.pcCur)은 지키고, 그래도 안 되면 false */
    function pcRoom(bytes) {
      var keys = Array.from(S.pcache.keys()), i = 0;
      while ((S.pcBytes + bytes > PC_MAX_BYTES || S.pcache.size >= PC_MAX_N) && i < keys.length) { var k = keys[i++]; if (k !== S.pcCur) pcDrop(k); }
      return S.pcBytes + bytes <= PC_MAX_BYTES && S.pcache.size < PC_MAX_N;
    }
    function pcAdd(sig, cv) {                                            // cv 를 저장소가 넘겨받습니다 (복사 없음). 자리가 없으면 저장하지 않고 버립니다
      var bytes = cv.width * cv.height * 4;
      if (bytes > PC_ONE_MAX || S.pcache.has(sig) || !pcRoom(bytes)) { try { cv.width = cv.height = 0; } catch (x) {} return; }
      S.pcache.set(sig, { cv: cv, bytes: bytes }); S.pcBytes += bytes;
    }
    function pcCopy(sig, src) {                                          // 화면 canvas 를 복사해 저장 (복사 한 번 — 화면에 그린 직후)
      var bytes = src.width * src.height * 4; if (bytes > PC_ONE_MAX || S.pcache.has(sig) || !pcRoom(bytes)) return;
      var c2 = doc.createElement('canvas'); c2.width = src.width; c2.height = src.height;
      try { c2.getContext('2d').drawImage(src, 0, 0); } catch (e) { return; }
      pcAdd(sig, c2);
    }
    /** 페이지 크기 · 화면 크기 · 배율에서 나오는 그림 크기 (그리기 · 미리 그리기 · 저장소 키가 같은 계산을 쓰도록 한 곳에) */
    function layoutOf(info, cr) {
      var base = fitScale(info, cr) * S.zoom, cssW = Math.max(50, Math.floor(info.w * base)), cssH = Math.max(50, Math.floor(info.h * base));
      return { base: base, cssW: cssW, cssH: cssH, dpr: capDpr(cssW, cssH) };
    }
    /* v9.7 — 악보 그림 크기 한도. 크게 확대해도 캔버스가 아이패드 한도(약 1,670만 화소 · 메모리)를 넘지 않게 화소 배율을 1 아래로도 낮춥니다
       (예전에는 1 에서 멈춰 4~5배 확대하면 악보가 하얗게 사라졌음). 낮춘 만큼은 "보이는 부분만 선명하게" 캔버스(hiCv)가 채웁니다 */
    var PDF_PX = TOUCHY ? 9e6 : 14e6;
    function capDpr(cssW, cssH) {
      var dpr = Math.min(2, root.devicePixelRatio || 1), a = cssW * cssH;
      if (a * dpr * dpr > PDF_PX) dpr = Math.max(0.3, Math.floor(Math.sqrt(PDF_PX / a) * 20) / 20);
      return dpr;
    }
    function cropFor(d, pg, info) { return S.crop && !spreadOn() ? cropOf(d, pg, info) : Promise.resolve(null); }
    /* ------------------------------------------------------------ v9.5 미리 그리기 (예배 중 페이지 넘김이 바로 되도록)
       · 지금 페이지를 그린 뒤 바로(한가할 때를 오래 기다리지 않고) 다음 페이지 → 그다음 페이지 → 앞 페이지 순서로 그려 둡니다
       · 마지막 페이지 근처면 다음 악보(곡별로 나눈 악보)의 첫 페이지까지, 첫 페이지면 앞 악보의 마지막 페이지까지 미리 그려 둡니다
         (예전에는 파일이 바뀌는 넘김마다 처음부터 그려서 0.5초 ~ 몇 초씩 멈췄습니다)
       · 두 페이지 나란히 보기에서도 다음 두 페이지를 미리 그려 둡니다 (예전에는 늘 새로 그림)
       · 이미 그리고 있는 페이지로 넘기면 같은 그림을 두 번 그리지 않고 끝나기를 기다렸다 붙입니다 (S.pre)
       · 넘긴 뒤에 끝난 미리 그리기도 버리지 않고 저장해 둡니다 (되돌아올 때 바로) */
    S.pre = new Map();
    /** v9.7 — 지금 펜 · 지우개로 긋는 중인가 (그동안 무거운 일을 미룸) */
    function inking() { try { return !!(an && an.busy && an.busy()); } catch (e) { return false; } }
    /** d 의 n 페이지페이지를 화면 크기에 맞춰 그려 저장소에 넣습니다 → Promise(sig). 두 페이지 보기의 왼쪽 · 오른쪽 모두 같은 규칙 (여백 자르기만 없음) */
    function prerender(d, n) {
      if (S.dead || !d || n < 1 || n > d.n) return Promise.resolve(null);
      return pageInfo(d, n).then(function (info) {
        return cropFor(d, n, info).then(function (cr) {
          if (S.dead) return null;
          var L = layoutOf(info, cr), sig = pcSig(d, n, L.cssW, L.cssH, L.dpr);
          if (S.pcache.has(sig)) return sig;
          if (S.pre.has(sig)) return S.pre.get(sig);
          var pw = Math.round(L.cssW * L.dpr), ph = Math.round(L.cssH * L.dpr), pb = pw * ph * 4;
          if (pb > PC_ONE_MAX || !pcRoom(pb)) return null;                                  // 자리가 없으면 미리 그리지 않음 (지금 페이지 그림은 지킴)
          var off = doc.createElement('canvas'); off.width = pw; off.height = ph;
          var c = off.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, pw, ph);
          var t; try { t = info.draw(off, L.base * L.dpr); } catch (e) { return null; }
          var pr = t.promise.then(function () { S.pre.delete(sig); if (!S.dead) { pcAdd(sig, off); return sig; } off.width = off.height = 0; return null; },
            function () { S.pre.delete(sig); off.width = off.height = 0; return null; });
          S.pre.set(sig, pr);
          return pr;
        });
      }).catch(function () { return null; });
    }
    /** 두 페이지 보기 오른쪽 페이지의 크기 — 2026-12-31: 왼쪽과 똑같은 규칙으로 "자기 칸(화면 반쪽)"에 맞춤.
     *  (예전: 왼쪽 페이지의 배율을 그대로 써서, 사진 · 스캔처럼 원래 크기가 큰 악보가 오른쪽에 오면 화면 밖까지 커졌음) */
    function sideLayout(info) { return layoutOf(info, null); }
    /** 다음에 볼 가능성이 큰 페이지들 — [{ d, n }] */
    function upcoming(d, pg0) {
      var out = [], sp = spreadOn(), step = sp ? 2 : 1;
      var add = function (dd, n) { if (dd && n >= 1 && n <= dd.n) out.push({ d: dd, n: n }); };
      if (sp) { add(d, pg0 + 1); add(d, pg0 + 2); add(d, pg0 + 3); add(d, pg0 - 2); add(d, pg0 - 1); }
      else { add(d, pg0 + 1); add(d, pg0 + 2); add(d, pg0 - 1); }
      out.edge = { next: pg0 + step > d.n - (sp ? 1 : 1), prev: pg0 <= step };
      return out;
    }
    function prefetch(d, pg0, id) {
      if (S.dead) return;
      var go = function () {
        if (id !== S.rid || S.dead || S.doc !== d) return;
        if (inking()) { setTimeout(go, 300); return; }                                     // v9.7 — 필기하는 동안에는 미루기 (펜이 끊기지 않게)
        var list = upcoming(d, pg0), edge = list.edge;
        var chain = list.reduce(function (p, it) {
          return p.then(function () {
            if (id !== S.rid || S.dead) return;                                             // 그새 넘겼으면 새 페이지 기준으로 다시 시작 (이미 끝난 그림은 저장소에 남음)
            if (inking()) return new Promise(function (r) { (function w() { if (!inking() || S.dead) r(); else setTimeout(w, 250); }()); }).then(function () { if (id !== S.rid || S.dead) return; return prerender(it.d, it.n); });
            return prerender(it.d, it.n);
          });
        }, Promise.resolve());
        /* 곡별로 나눈 악보: 이 파일 끝 근처면 다음 악보 첫 페이지(두 페이지 보기면 첫 두 페이지) · 처음이면 앞 악보 마지막 페이지 */
        chain.then(function () {
          if (id !== S.rid || S.dead) return;
          var jobs = [];
          if (edge.next) { var nj = flowStep(1); if (nj >= 0) jobs.push([nj, 'first']); }                  // v9.8 — 곡 흐름의 다음 · 이전 악보 (같은 곡의 대체 악보는 건너뜀)
          if (edge.prev) { var pj = flowStep(-1); if (pj >= 0) jobs.push([pj, 'last']); }
          if (spreadOn()) { var R0 = rightPosOf(d, pg0); if (R0 && R0.s !== S.sheetIdx) { var n2 = stepSheet(R0.s, 1); if (n2 >= 0 && !jobs.some(function (x) { return x[0] === n2; })) jobs.push([n2, 'first']); } }      // v11 — 오른쪽이 다음 파일이면 그다음 파일도 미리
          return jobs.reduce(function (p, j) {
            return p.then(function () {
              if (id !== S.rid || S.dead) return;
              return fetchDoc(sheets[j[0]]).then(function (d2) {
                if (id !== S.rid || S.dead) return;
                var n = j[1] === 'first' ? 1 : d2.n;
                return prerender(d2, n).then(function () {
                  if (!spreadOn() || j[1] !== 'first' || d2.n < 2 || id !== S.rid) return;
                  return prerender(d2, 2);
                });
              });
            });
          }, Promise.resolve());
        }).catch(function () { /* 미리 그리기는 실패해도 화면에 영향 없음 */ });
      };
      setTimeout(go, 16);                                                                   // 지금 페이지가 화면에 나온 다음 프레임에 바로 (예전: 한가할 때까지 최대 1.5초)
    }
    /* ------------------------------------------------------------ v9.7 확대했을 때 "보이는 부분만 선명하게"
       페이지 전체 그림(pdfCv)은 메모리 한도 안의 해상도로 두고, 화면에 보이는 부분만 기기 화소 그대로 따로 그려 위에 덮습니다 (PDF 보기 앱 방식).
       스크롤 · 확대가 멈춘 뒤 0.2초에 한 번 · 필기 중에는 미룸 · 실패해도 아래 그림은 그대로라 악보가 사라지지 않음 */
    var hiCv = doc.createElement('canvas'); hiCv.className = 'pv-pdfhi'; hiCv.setAttribute('aria-hidden', 'true');
    hiCv.style.cssText = 'display:none;pointer-events:none;z-index:1';
    box.insertBefore(hiCv, annoCv);
    S.hi = { t: 0, task: null, sig: '', id: 0 };
    function hiHide() { clearTimeout(S.hi.t); if (S.hi.task) { try { S.hi.task.cancel(); } catch (e) {} S.hi.task = null; } S.hi.sig = ''; S.hi.id++; hiCv.style.display = 'none'; }
    function hiSchedule(ms) { clearTimeout(S.hi.t); S.hi.t = setTimeout(hiRender, ms == null ? 200 : ms); }
    function hiRender() {
      var lay = S.lay; if (S.dead || !lay || !S.doc || lay.d !== S.doc || lay.pg !== S.page || !S.drawnOk) return;
      var real = Math.min(2, root.devicePixelRatio || 1);
      if (S.zoom <= 1.01 || lay.L.dpr >= real - 0.05 || spreadOn()) { if (hiCv.style.display !== 'none') hiHide(); return; }
      if (inking() || (T && T.pinch) || box.style.transform) { hiSchedule(300); return; }
      var sr = stage.getBoundingClientRect(), br = box.getBoundingClientRect(), L = lay.L;
      if (!br.width) return;
      var k = L.cssW / br.width;
      var x0 = Math.max(0, (sr.left - br.left) * k), y0 = Math.max(0, (sr.top - br.top) * k), x1 = Math.min(L.cssW, (sr.right - br.left) * k), y1 = Math.min(L.cssH, (sr.bottom - br.top) * k);
      var mw = 0, mh = 0;                                                                  // 딱 보이는 만큼만 (화면 합성 부담 · 메모리를 작게 — 스크롤이 멈추면 그 자리를 다시 그림)
      x0 = Math.max(0, Math.floor(x0 - mw)); y0 = Math.max(0, Math.floor(y0 - mh)); x1 = Math.min(L.cssW, Math.ceil(x1 + mw)); y1 = Math.min(L.cssH, Math.ceil(y1 + mh));
      var w = x1 - x0, hh = y1 - y0; if (w < 16 || hh < 16) return;
      while (w * hh * real * real > 7e6 && real > 1) real -= 0.25;
      if (real <= L.dpr + 0.05) { if (hiCv.style.display !== 'none') hiHide(); return; }
      var sig = lay.sig + '|' + x0 + ',' + y0 + ',' + w + ',' + hh + '@' + real;
      if (sig === S.hi.sig) return;
      if (S.hi.task) { try { S.hi.task.cancel(); } catch (e) {} S.hi.task = null; }
      var myId = ++S.hi.id;
      pageInfo(lay.d, lay.pg).then(function (info) {
        if (myId !== S.hi.id || S.dead || S.lay !== lay || !info.drawRegion) return;
        hiCv.style.display = 'none';                                                       // 그리는 동안은 아래 그림(조금 흐림)이 보임
        var pw = Math.round(w * real), ph = Math.round(hh * real);
        if (hiCv.width !== pw || hiCv.height !== ph) { hiCv.width = pw; hiCv.height = ph; }
        var c = hiCv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, pw, ph);
        var t; try { t = info.drawRegion(hiCv, L.base * real, x0 * real, y0 * real); } catch (e) { return; }
        S.hi.task = t;
        t.promise.then(function () {
          if (myId !== S.hi.id || S.dead || S.lay !== lay) return;
          S.hi.task = null; S.hi.sig = sig;
          hiCv.style.left = x0 + 'px'; hiCv.style.top = y0 + 'px'; hiCv.style.width = w + 'px'; hiCv.style.height = hh + 'px'; hiCv.style.display = 'block';
        }, function () { if (myId === S.hi.id) S.hi.task = null; });
      }, function () { /* 그대로 (아래 그림) */ });
    }
    stage.addEventListener('scroll', function () { if (S.lay && S.zoom > 1.01) hiSchedule(220); if (an && an.viewChanged) an.viewChanged(); }, { passive: true });
    /** 지금 페이지를 화면에 그립니다.
     *   · 같은 페이지 · 같은 크기를 이미 그려 뒀으면 아무것도 하지 않음 (리사이즈 · 패널 열고 닫기 · 도구 막대 접기가 여러 번 불러도 한 번만 그림)
     *   · 같은 그림을 이미 그리는 중이면 그 작업을 그대로 이어받음
     *   · 저장소에 있으면 그림을 붙이기만 함 — 없으면 PDF 를 그리고 저장
     *   force=true 이면 무조건 다시 그림 */
    function renderPage(force) {
      if (!S.doc || S.dead) return Promise.resolve();
      var id = ++S.rid, pg = S.page, d = S.doc;
      return pageInfo(d, pg).then(function (info) {
        if (id !== S.rid) return;
        return cropFor(d, pg, info).then(function (cr) { return [info, cr]; });
      }).then(function (ic) {
        if (!ic || id !== S.rid) return; var info = ic[0], cr = ic[1], L = layoutOf(info, cr), cssW = L.cssW, cssH = L.cssH, dpr = L.dpr, base = L.base;
        var sig = pcSig(d, pg, cssW, cssH, dpr) + (spreadOn() ? '|s' : '');
        if (!force && S.drawnOk && S.drawnSig === sig) { S.anchor = null; S.cropNow = cr || null; loading.style.display = 'none'; S.rid = S.drawnId; syncTouch(); clearTimeout(S.ldT); turnDone('same'); hiSchedule(160); return; }      // (번호를 되돌려, 진행 중인 미리 그리기가 취소되지 않게)
        if (!force && S.pending && S.pending.sig === sig) { S.rid = S.pending.id; return S.pending.p; }              // 같은 그림을 이미 그리는 중
        if (S.task) { try { S.task.cancel(); } catch (e) {} S.task = null; }
        S.drawnOk = false; S.drawnSig = null; hiHide(); S.lay = null;
        var pw = Math.round(cssW * dpr), ph = Math.round(cssH * dpr);
        box.style.width = cssW + 'px'; box.style.height = cssH + 'px';
        pdfCv.style.width = cssW + 'px'; pdfCv.style.height = cssH + 'px';
        var c = null;
        var own = function () { var cv = slotOwn('L'); cv.style.width = cssW + 'px'; cv.style.height = cssH + 'px'; if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; } c = cv.getContext('2d'); return cv; };
        var showHit = function (cv) { slotShow('L', cv); S.pcCur = key; };
        an.resize(cssW, cssH); an.setPage(pg); if (an.viewChanged) an.viewChanged();
        S.cropNow = cr || null;
        if (S.zoom === 1) {                                                        // 자동 맞춤: 글자가 있는 부분의 시작점에 스크롤을 맞춤 (여백은 위 · 옆으로 스크롤하면 보임)
          stage.scrollLeft = cr && !spreadOn() ? Math.max(0, box.offsetLeft + cr.x0 * cssW - 4) : 0;
          stage.scrollTop = cr && !spreadOn() ? Math.max(0, box.offsetTop + cr.y0 * cssH - ((dockPad() ? DOCK_PAD : 4) + badgePad())) : 0;      // 글자 시작점이 (도크가 열려 있으면) 도크 바로 밑에 오게
        }
        if (S.anchor) {                                                            // 두 손가락 확대 직후: 손가락 사이 지점이 손가락 자리에 그대로 오도록
          var an0 = S.anchor; S.anchor = null;
          if (Date.now() - an0.t < 3000) {
            var sr = stage.getBoundingClientRect();
            stage.scrollLeft = Math.max(0, box.offsetLeft + an0.fx * cssW - (an0.cx - sr.left));
            stage.scrollTop = Math.max(0, box.offsetTop + an0.fy * cssH - (an0.cy - sr.top));
          }
        }
        var done = function () { if (id === S.rid) { S.lay = { d: d, pg: pg, L: L, sig: sig }; hiSchedule(160); clearTimeout(S.ldT); turnDone(hit ? 'cache' : 'draw'); S.task = null; S.pcCur = pcSig(d, pg, cssW, cssH, dpr); S.drawnSig = sig; S.drawnId = id; S.drawnOk = true; S.pending = null; loading.style.display = 'none'; syncTouch(); prefetch(d, pg, id); } };
        var key = pcSig(d, pg, cssW, cssH, dpr), hit = pcGet(key);
        if (hit && !(hit.cv.width > 0)) { pcDrop(key); hit = null; }                // V899 — 비워진 그림이면 새로 그림
        if (hit) {                                                                 // 이미 그려 둔 그림 — 그 canvas 를 그대로 화면에 (복사 없음)
          showHit(hit.cv); renderRight(id, pg, d, base, dpr); done(); return;
        }
        var fresh = function () {
          if (id !== S.rid) return;
          var h2 = pcGet(key);
          if (h2) { hit = h2; showHit(h2.cv); done(); return; }
          var cv = own();
          c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
          var t = info.draw(cv, base * dpr); S.task = t;
          return t.promise.then(function () {
            if (id === S.rid) { if (S.zoom <= 1.01 && cv === pdfCv) { var nb = cv.width * cv.height * 4; if (nb <= PC_ONE_MAX && !S.pcache.has(key) && pcRoom(nb)) { pcAdd(key, cv); S.pcCur = key; } } done(); }     // v9.7 — 확대한 그림은 저장해 두지 않음 · v12.11 — 복사하지 않고 그린 canvas 를 그대로 저장소에
          }, function (e) {
            if (S.pending && S.pending.id === id) S.pending = null;
            if (e && e.name === 'RenderingCancelledException') return;
            if (id !== S.rid) return;                                                         // 이미 다른 페이지로 넘어갔으면 알리지 않음
            loading.style.display = 'none'; toast('이 페이지를 그리지 못했습니다.', true);
          });
        };
        renderRight(id, pg, d, base, dpr);
        var inflight = S.pre.get(key);                                               // v9.5 — 미리 그리는 중인 페이지면 같은 그림을 다시 그리지 않고 끝나기를 기다림
        var pr = inflight ? inflight.then(fresh, fresh) : fresh();
        S.pending = { sig: sig, id: id, p: pr };
        return pr;
      }, function () { loading.style.display = 'none'; toast('이 페이지를 읽지 못했습니다.', true); });
    }
    /* v9.5 — 페이지 넘김 걸린 시간 기록 (누른 순간 → 그 페이지 그림이 화면에 다 그려진 순간). 최근 40번 — 시험 · 진단용 */
    S.turns = []; S.turnAt = 0;
    function turnStart() { S.turnAt = root.performance ? root.performance.now() : Date.now(); }
    function turnDone(how) {
      if (!S.turnAt) return;
      var ms = (root.performance ? root.performance.now() : Date.now()) - S.turnAt; S.turnAt = 0;
      S.turns.push({ sheet: S.sheetIdx, page: S.page, ms: Math.round(ms), how: how }); if (S.turns.length > 40) S.turns.shift();
    }
    /** 여러 곳에서 "다시 그려라"가 몰려 와도 한 번만 (마지막 요청 기준) — 리사이즈 · 패널 · 도구 막대 접기 */
    function renderSoon(ms) {
      clearTimeout(S.rsT);
      S.rsT = setTimeout(function () { S.rsT = 0; STG.w = STG.h = 0; if (S.doc && !S.dead) renderPage(); }, ms == null ? 120 : ms);     // 배치가 바뀐 뒤라 칸 크기를 새로 읽음
    }
    function pgLabel() { var t = S.page + ' / ' + S.pages; $('.pv-pg').textContent = t; var f = $('.pv-fspg'); if (f) f.textContent = t; paintPos(); }
    /** 2026-11 — 콘티 기준 자리: 「곡 2/5 · 악보 1/2」 (곡에 붙은 악보 = 쓰는 팀 악보 + 붙인 내 악보) · 콘티 밖 악보는 「콘티 밖 · 악보 k/n」 */
    function songPos() {
      var cur = sheets[S.sheetIdx]; if (!cur) return null;
      var an = pickAnalyze();
      if (!an || !songs.length) return { text: '악보 ' + (S.sheetIdx + 1) + '/' + sheets.length, song: -1 };
      var unatt = function (x) { return an.rank[x.id] == null && an.alt[x.id] == null && !(S.maps[x.id] && S.maps[x.id].scanned && Object.keys(S.maps[x.id].auto).length); };
      if (isOutSheet(an, cur)) { var tail = sheets.filter(unatt); return { text: '콘티 밖 · 악보 ' + (tail.indexOf(cur) + 1) + '/' + tail.length, song: -1, out: true }; }
      var si = S.songIdx >= 0 ? S.songIdx : an.rank[cur.id] != null ? an.rank[cur.id] : -1; if (si < 0) return null;
      var list = [], ch = an.chosen[si]; if (ch && (!sheets[ch.idx] || !sheets[ch.idx].mine)) list.push(ch.idx);
      ((an.more || [])[si] || []).forEach(function (m) { if (list.indexOf(m.idx) < 0) list.push(m.idx); });
      ((an.mine || [])[si] || []).forEach(function (m) { if (list.indexOf(m.idx) < 0) list.push(m.idx); });
      if (!list.length) list.push(S.sheetIdx);                                       // 한 파일에 여러 곡이 든 악보 (쪽마다 곡)
      var k = list.indexOf(S.sheetIdx);
      return { text: '곡 ' + (si + 1) + '/' + songs.length + ' · 악보 ' + (k < 0 ? '다른 것' : (k + 1) + '/' + Math.max(1, list.length)), song: si, k: k, n: list.length };
    }
    /** 지금 악보가 「콘티 밖」 인가 — 어느 곡에도 안 붙었고, 쪽에서 곡도 못 찾았고, (일부러 콘티 밖으로 · 내 악보 · 지금 곡에 따로 악보가 있음) 일 때.
        곡에 안 붙은 묶음 악보(한 파일에 콘티 전체)는 지금 곡으로 봅니다 */
    function isOutSheet(an, cur) {
      if (!an || !cur || an.rank[cur.id] != null || an.alt[cur.id] != null || resolveSong(cur, S.page) >= 0) return false;
      var ov = cfgGet('sheetsong', cur.id);
      return !!((ov && ov.out) || cur.mine || S.songIdx < 0 || an.chosen[S.songIdx]);
    }
    function paintPos() { var e = $('.ak-pos'); if (!e) return; var p0 = null; try { p0 = songPos(); } catch (x) { p0 = null; } e.textContent = p0 ? p0.text : ''; e.title = p0 ? p0.text : ''; }
    /* 2026-11 — 설정 한 층에 바로 저장 (내 악보 → 곡 연결은 늘 「나만」, 팀 악보는 팀장 · 인도자면 팀) */
    function cfgSetIn(layer, kind, key, value) {
      var k = ck(kind, key); if (value == null) delete S.cfg[layer][k]; else S.cfg[layer][k] = value;
      cfgSend(layer, kind, key, value);
    }
    /** 악보를 콘티 곡에 붙이기 — i: 곡 번호 · -1: 콘티 밖 (맨 뒤) · null: 자동 (파일 이름 · 곡별 저장으로) */
    function setSheetSong(f, i, quiet) {
      if (!f || !f.id) return;
      var layer = f.mine ? 'mine' : canTeam() ? 'team' : 'mine';
      var v = i == null ? null : i >= 0 && songs[i] ? { t: songs[i].title } : f.mine ? null : { out: 1 };
      cfgSetIn(layer, 'sheetsong', f.id, v);
      delete S.maps[f.id]; reorderSheets(); paintSheetSel(); renderSongSel();
      if (sheets[S.sheetIdx] === f) { var idx = resolveSong(f, S.page); if (idx >= 0) setSong(idx, true); renderSongSel(); }
      paintPos();
      if (!quiet) toast(i == null ? '이 악보를 자동 연결로 되돌렸어요.' : i >= 0 ? '"' + (songs[i] || {}).title + '" 곡의 악보로 붙였어요' + (f.mine ? ' (나만)' : '') + '.' : '콘티 밖 악보로 — 맨 뒤에 넘겨져요.', false, 2400);
    }

    function loadSheet(idx, page, fromUser) {
      idx = clamp(idx | 0, 0, sheets.length - 1);
      var f = sheets[idx], lid = ++S.loadId; turnStart();
      if (S.pristineKeep) S.pristineKeep = false; else if (lid > 1) S.pristine = false;           // v9.8 — 처음 열린 뒤 아무것도 안 건드린 상태(pristine)인지 (설정이 늦게 도착했을 때 곡의 악보로 맞추는 데 씀)
      flushMine(); an.closeEditor();
      S.sheetIdx = idx; paintSheetSel(); S.loadingTo = lid; S.loadWant = page || 1;
      mineLayerSync(true);                                                                // v9.13 — 나만 보는 악보에는 내 필기만 (팀으로 보내지 않음)
      /* v9.5 — 이미 받아 둔 악보(미리 그려 둔 페이지)면 "불러오는 중" 가림막을 띄우지 않습니다 — 넘김이 번쩍이지 않게. 오래 걸릴 때만 보임 */
      loading.textContent = S.cache[f.id] ? '악보를 그리는 중…' : '악보를 불러오는 중…';
      clearTimeout(S.ldT);
      if (S.cache[f.id]) S.ldT = setTimeout(function () { if (lid === S.loadId && !S.dead && !S.drawnOk) loading.style.display = 'flex'; }, 250);
      else loading.style.display = 'flex';
      var g = S.pickSong != null ? S.pickSong : guessSong(f.name, songs);                  // v9.8 — 곡을 먼저 골라 연 악보는 그 곡 그대로 (파일 이름 짐작으로 바꾸지 않음)
      S.flowPin = S.pickSong != null && S.pickSong >= 0 ? { s: idx, song: S.pickSong } : null;     // 2026-12 — 두 곡이 쓰는 악보: 3번 곡으로 열었으면 1번 곡으로 되돌리지 않음
      S.pickSong = null;
      if (g >= 0 && S.songIdx !== g && !S.applying) setSong(g, true);
      var pgT = root.setInterval(function () {                                        // 내려받는 동안 "악보를 불러오는 중… 42% (1.3MB / 3.0MB)"
        var pr = PROG[f.id];
        if (lid !== S.loadId || S.dead || !pr) { if (lid !== S.loadId || S.dead) root.clearInterval(pgT); return; }
        loading.textContent = '악보를 불러오는 중… ' + (pr.total ? Math.min(99, Math.round(pr.got / pr.total * 100)) + '% (' + mbText(pr.got) + ' / ' + mbText(pr.total) + ')' : mbText(pr.got));
      }, 150);
      return fetchDoc(f).then(function (d) {
        root.clearInterval(pgT);
        if (lid !== S.loadId || S.dead) return;
        loading.textContent = '악보를 그리는 중…';
        S.failN = 0; S.failAt = null; S.doc = d; S.pages = d.n; S.page = clamp(S.loadWant || page || 1, 1, d.n); pgLabel(); S.drawnOk = false;
        var rp = renderPage();                                                              // v9.5 — 그리기를 먼저 시작 (필기 · 곡 정보 읽기는 그 뒤)
        if (S.loadingTo === lid) S.loadingTo = 0;
        loadAnno(); P.emit('sheet', { file: f, doc: d });
        syncSongForPage();
        if (fromUser) sendNav();                                                            // 팀 화면도 바로 따라오게 (예전: 내 화면을 다 그린 뒤에야 보냄)
        flushNavQ(fromUser);
        return Promise.resolve(rp).then(function () { scanTitlesSoon(d, f); preloadSheets(); });
      }).catch(function (e) {
        root.clearInterval(pgT);
        if (lid !== S.loadId) return;
        S.loadingTo = 0; S.navQ = 0; clearTimeout(S.ldT);
        S.doc = null; loadFailed(idx, page, (e && e.message) || '악보를 불러오지 못했습니다.');
      });
    }
    /** 2026-12-22 — 악보를 못 불러오면(잠깐 끊긴 와이파이 등) 두 번까지 스스로 다시 해 보고, 그래도 안 되면 「다시 불러오기」 단추 · 인터넷이 돌아오면 자동으로 */
    S.failN = 0; S.failAt = null;
    function loadFailed(idx, page, msg) {
      var lid = S.loadId, n = ++S.failN, gone = /찾을 수 없|암호|손상/.test(msg), auto = !gone && n <= 2;
      S.failAt = { f: sheets[idx], page: page }; loading.style.display = 'flex'; loading.textContent = '';
      var t = doc.createElement('div'); t.className = 'pv-lderr'; var p = doc.createElement('p'); p.textContent = auto ? '악보를 다시 불러오는 중…' : msg; t.appendChild(p);
      if (!auto) { var b = doc.createElement('button'); b.type = 'button'; b.className = 'pv-lderr-b'; b.textContent = '다시 불러오기'; b.addEventListener('click', function (e) { e.stopPropagation(); S.failN = 0; loadRetry(); }); t.appendChild(b); }
      loading.appendChild(t);
      if (auto) setTimeout(function () { if (!S.dead && lid === S.loadId && !S.doc) loadRetry(); }, n * 1500);
    }
    function loadRetry() { var x = S.failAt; if (!x || S.dead || S.doc) return; var i = sheets.indexOf(x.f); if (i >= 0) { S.pickSong = S.songIdx >= 0 ? S.songIdx : null; loadSheet(i, x.page || 1, false); } }
    P0.onOnline = function () { sheets.forEach(function (x) { if (x.up === 'fail') mineUpload(x); }); if (!S.dead && !S.doc && S.failAt) { S.failN = 0; loadRetry(); } };
    root.addEventListener('online', P0.onOnline);
    /* v6.9 — 지금 악보를 그린 뒤, 나머지 악보를 미리 받아 둡니다 → 다른 악보로 넘겨도 내려받기를 기다리지 않음 (순서대로 하나씩 · 실패는 무시)
       v9.9 — 더 빨리 · 더 많이: 그린 직후(0.2초) 시작 · 곡 흐름의 다음 악보부터 · 앞 4개는 열어(읽어) 두고 나머지는 파일만 받아 둠 (BYTE_MAX 안에서).
       필기하는 동안에는 잠깐 쉬었다가 이어 감. */
    function preloadSheets() {
      if (!S.mineAsked) setTimeout(loadMine, 50);                                      // v9.9 — 첫 악보를 그렸으니 이제 내 악보 목록
      if (S.preT || S.dead || sheets.length < 2) return;
      var order = [], max = Math.min(BYTE_MAX - 1, sheets.length - 1), up = pickSafe(function () { return PICK.upcoming(PICK.analyze(pickCtx()), S.sheetIdx, max); }, null);       // v9.8 — 곡 흐름의 다음 악보들 (대체 악보는 미리 받지 않음)
      if (up) up.forEach(function (j) { order.push(sheets[j]); });
      else for (var k = 1; k < sheets.length && order.length < max; k++) { var j2 = (S.sheetIdx + k) % sheets.length; order.push(sheets[j2]); }
      /* 2026-12 — 이름으로 곡을 못 찾은 악보는 먼저 열어 맨 위 제목을 읽어 둠 → 콘티 순서 자리에 들어감 (맨 뒤로 밀리지 않게) */
      var an0 = pickAnalyze(), unplaced = an0 ? sheets.filter(function (f) {
        if (!f || f.mine || an0.rank[f.id] != null || an0.alt[f.id] != null) return false;
        var ov = cfgGet('sheetsong', f.id), m = mapOf(f); return !(ov && ov.out) && !m.scanned && m.base < 0;
      }) : [];
      order = unplaced.concat(order.filter(function (f) { return unplaced.indexOf(f) < 0; }));
      var openN = 4 + unplaced.length;
      S.preT = setTimeout(function () {
        var i = 0, go = function () {
          if (S.dead || i >= order.length) { S.preT = 0; return; }
          if (inking()) { S.preT = setTimeout(go, 300); return; }
          var f = order[i], open = i < openN, scan = unplaced.indexOf(f) >= 0; i++;
          if (!f || (S.cache[f.id] && !scan)) return go();
          var next = function () { S.preT = setTimeout(go, 60); };
          var after = function (d) { if (scan && d && !S.dead) return scanTitles(d, f).then(function () { renderSongSel(); paintPos(); }); };
          (open ? fetchDoc(f).then(after) : sheetBytes(f.id)).then(next, next);
        };
        go();
      }, 200);
    }
    function goPage(n, fromUser) {
      if (S.loadingTo) { S.loadWant = n | 0 || 1; return; }                             // v9.5 — 악보를 불러오는 중이면 그 악보의 몇 페이지를 열지만 바꿈 (앞 악보에 넘기지 않게)
      if (!S.doc) return; n = clamp(n | 0, 1, S.pages); if (n === S.page) return;
      S.pristine = false; turnStart(); S.page = n; pgLabel(); stage.scrollTop = 0; an.closeEditor(); syncSongForPage(); renderPage(); P.emit('page', n);
      if (fromUser) sendNav();
    }
    /* v9.5 — 다른 악보를 불러오는 동안 누른 넘김은 모아 두었다가 불러온 뒤 그대로 적용 (예전: 앞 악보 페이지 수로 계산해 페이지를 건너뛰었음) */
    S.navQ = 0; S.loadingTo = 0;
    function flushNavQ(user) {
      var q = S.navQ; S.navQ = 0;
      for (var i = 0; i < Math.abs(q); i++) { if (q > 0) nextPage(user); else prevPage(user); if (S.loadingTo) { S.navQ += (q > 0 ? 1 : -1) * (Math.abs(q) - i - 1); return; } }
    }
    /** v9.8 — 악보 끝에서 넘길 때 가는 악보 번호 (dir +1 다음 · -1 이전, 없으면 -1).
     *  곡 흐름대로: 같은 곡의 다른(대체) 악보로 넘어가지 않고 다음 곡의 악보로 갑니다. 계산이 안 되면 예전처럼 목록의 앞 · 뒤 */
    function flowStep(dir) { return stepSheet(S.sheetIdx, dir); }
    /** 콘티 순서의 다른 항목으로 가기 (같은 악보면 페이지만) */
    function goFlow(t, pg, user) {
      if (t.song >= 0) S.pickSong = t.song;
      if (t.s === S.sheetIdx && S.doc && !S.loadingTo) { S.pickSong = null; S.flowPin = t.song >= 0 ? { s: t.s, song: t.song } : null; if (t.song >= 0 && t.song !== S.songIdx) setSong(t.song, true); goPage(Math.min(pg, S.pages), user); if (S.page === Math.min(pg, S.pages)) syncSongForPage(); return; }
      loadSheet(t.s, pg, user);
    }
    /** 한 파일 안에서 다음 페이지가 다른 곡의 시작인데, 그 곡이 콘티의 다음 곡이 아니면 콘티 순서를 따름 */
    function flowJumpAt(dir) {
      var t = flowTarget(S.sheetIdx, S.songIdx, dir, S.page); if (!t) return null;
      var L = t.list, starts = function (pg) { return L.some(function (e) { return e.s === S.sheetIdx && e.p === pg && e.song !== S.songIdx; }); };
      if (dir > 0) { if (!starts(S.page + 1)) return null; return t.s === S.sheetIdx && t.p === S.page + 1 ? null : t; }
      var here = L.some(function (e) { return e.s === S.sheetIdx && e.p === S.page && e.song === S.songIdx; });       // 지금 페이지가 이 곡의 시작 페이지
      if (!here) return null;
      return t.s === S.sheetIdx && flowEndPage(t) === S.page - 1 ? null : t;
    }
    function nextPage(user) {
      if (S.loadingTo) { S.navQ++; return; }
      if (spreadOn() && S.doc && spreadNext(user)) return;
      if (S.page < S.pages) {
        var jt = pickSafe(function () { return flowJumpAt(1); }, null);
        if (jt) { goFlow(jt, jt.p, user); return; }
        goPage(S.page + (spreadOn() && S.page + 1 < S.pages ? 2 : 1), user);
        return;
      }
      var t = pickSafe(function () { return flowTarget(S.sheetIdx, S.songIdx, 1, S.page); }, undefined);
      if (t) { goFlow(t, t.p, user); return; }
      if (t === null) return;
      var nj = flowStep(1); if (nj >= 0) loadSheet(nj, 1, user);
    }
    function prevPage(user) {
      if (S.loadingTo) { S.navQ--; return; }
      if (spreadOn() && S.doc && spreadPrev(user)) return;
      if (S.page > 1) {
        var jt = pickSafe(function () { return flowJumpAt(-1); }, null);
        if (jt) { goFlow(jt, flowEndPage(jt), user); return; }
        goPage(S.page - (spreadOn() && S.page > 2 ? 2 : 1), user);
        return;
      }
      var t = pickSafe(function () { return flowTarget(S.sheetIdx, S.songIdx, -1, S.page); }, undefined);
      if (t) { goFlow(t, flowEndPage(t), user); return; }
      if (t === null) return;
      var pj = flowStep(-1); if (pj >= 0) loadSheet(pj, 9999, user);
    }
    function setZoom(z, user) { S.zoom = clamp(z, 0.4, 5); renderPage(); if (user) sendNav(); }
    /** Ctrl+휠 · 트랙패드 핀치처럼 짧은 시간에 여러 번 오는 확대는, 화면은 CSS 로 바로 크기만 미리 보여 주고 실제 다시 그리기는 멈춘 뒤 한 번만 */
    var wz = { z: 0, t: 0 };
    function wheelZoom(factor) {
      var cur = wz.t ? wz.z : S.zoom; wz.z = clamp(cur * factor, 0.4, 4);
      pinchPreview(wz.z / S.zoom);
      clearTimeout(wz.t);
      wz.t = setTimeout(function () { wz.t = 0; if (S.dead) return; pinchPreview(1); if (Math.abs(wz.z - S.zoom) > 0.005) setZoom(wz.z, true); }, 140);
    }
    function scrollFrac() { var sh = stage.scrollHeight - stage.clientHeight; return sh > 4 ? clamp(stage.scrollTop / sh, 0, 1) : 0; }

    /* ------------------------------------------------------------ 페이지 ↔ 곡 연결
       PDF 한 파일에 여러 곡이 들어 있을 수 있으므로 BPM · 송폼은 "파일"이 아니라 "페이지"에 붙습니다.
       ① 페이지 위쪽 글자에서 곡 제목을 찾아 자동 연결 (제목이 없는 페이지는 앞 페이지의 곡이 이어짐)  ② 사진 악보 · 글자가 없는 PDF 는 파일 이름으로 짐작
       ③ 틀리면 위 드롭다운으로 그 페이지의 곡을 직접 고름 (기기에 기억) — 고친 페이지부터 다음 제목이 나올 때까지 이어집니다. */
    /* ------------------------------------------------------------ 설정 팀 공유 (Step 2.9)
       페이지↔곡 연결 · 곡별 클릭 · 곡 정보(BPM · 송폼 · 유튜브)를 서버(시트)에 저장하고 같은 방 사람들에게 실시간으로 나눕니다.
       · "나만 보기" 를 켜거나 팀장 · 인도자가 아니면 → 내 설정(mine)으로만 저장, 전달하지 않음
       · 팀 설정(team)은 팀장 · 인도자만 바꿀 수 있고, 저장되는 즉시 웹소켓으로 팀 화면에 반영됩니다
       · 내 설정이 팀 설정보다 우선합니다 (내가 "나만 보기" 로 바꿔 둔 것은 팀 값이 바뀌어도 그대로) */
    /* 따라가기는 두 스위치가 독립 — S.follow(페이지) · S.followM(클릭). "동기화 끄기(수동)" = 둘 다 끈 상태의 별칭.
       예전에 저장된 수동(manual=1)은 두 스위치를 모두 끈 것으로 옮겨 줍니다. */
    /* v6 — 클릭 따라가기는 없앴습니다 (클릭은 기기마다 따로). 따라가기 = 페이지만. "동기화 끄기(수동)" = 페이지 따라가기 끔 */
    if (ls('fpage') === null && ls('manual') === '1') { S.follow = false; ls('fpage', '0'); }
    Object.defineProperty(S, 'manual', { get: function () { return !S.follow; }, enumerable: true });
    S.cid = 'c' + Math.random().toString(36).slice(2, 10);
    S.cfg = { team: {}, mine: {} }; S.cfgLoaded = false;
    function ck(kind, key) { return kind + '|' + key; }
    function canTeam() { return !!(opts.canEdit || (rt && rt.me && rt.me.canEdit)); }
    function cfgLayer() { return S.layer === 'mine' || !canTeam() ? 'mine' : 'team'; }
    function cfgGet(kind, key) { var k = ck(kind, key); return S.cfg.mine[k] !== undefined ? S.cfg.mine[k] : S.cfg.team[k]; }
    function cfgSend(layer, kind, key, value, done) {
      if (!opts.callServer || !S.room) { if (done) done(false); return; }
      if (isLocalId(key) || (value && JSON.stringify(value).indexOf('~local-') >= 0)) { if (done) done(true); return; }      // 아직 올리는 중인 내 악보 — 다 올라가면 그때 저장 (mineSaved)
      opts.callServer('worshipCfgSave', [opts.token, S.room, layer, kind, key, value == null ? null : value, S.cid],
        function (r) { if (done) done(true, r); },
        function (e) { toast('설정을 저장하지 못했습니다: ' + ((e && e.message) || ''), true); if (done) done(false, e); });
    }
    function cfgSet(kind, key, value) {
      var layer = cfgLayer(), k = ck(kind, key);
      if (kind === 'song') layer = 'mine';
      if (value == null) delete S.cfg[layer][k]; else S.cfg[layer][k] = value;
      if (layer === 'team' && S.cfg.mine[k] !== undefined) { delete S.cfg.mine[k]; cfgSend('mine', kind, key, null); }     // 팀에 저장하면 내 예전 개인 설정은 정리
      if (layer === 'mine' && !canTeam() && !S.warnedMine) { S.warnedMine = true; toast('팀 공유 설정은 팀장 · 인도자만 바꿀 수 있어서, 이번 설정은 내 기기 · 내 계정에만 저장됩니다.', false, 3200); }
      cfgSend(layer, kind, key, value);
      return layer;
    }
    function fillCfg(list, layer) { var keepL = {}, o0 = S.cfg[layer] || {}; Object.keys(o0).forEach(function (k) { if (k.indexOf('|~local-') > 0) keepL[k] = o0[k]; }); S.cfg[layer] = keepL; (list || []).forEach(function (e) { if (e && e.kind && e.key != null && e.value != null) S.cfg[layer][ck(e.kind, e.key)] = e.value; }); }
    /** 나만 보기로 바꿔 둔 곡 정보(BPM · 송폼 · 링크)를 곡 목록에 덧씌웁니다 */
    function applySongCfg() { songs.forEach(function (s) { var o = S.cfg.mine[ck('song', s.title)]; if (o) Object.assign(s, o); }); }
    /** 곡이 바뀌어도 같은 곡인지 — 순번(seq)은 순서를 바꾸면 다른 곡을 가리키므로 곡 ID · 제목으로 */
    function songIdentity(s) { return s ? (s.id ? 'i|' + s.id : 't|' + (s.kind || '') + '|' + normName(s.title)) : ''; }
    function replaceSongs(list) {
      var keep = songIdentity(songs[S.songIdx]), old = songs.slice(), pinWas = S.flowPin ? songIdentity(old[S.flowPin.song]) : '';
      ['team', 'mine'].forEach(function (ly) {                              // 제목 없이 번호만 저장된 예전 연결 — 순서가 바뀌기 전 목록으로 제목을 붙여 둠
        Object.keys(S.cfg[ly] || {}).forEach(function (k) {
          var v = S.cfg[ly][k]; if (k.indexOf('map|') !== 0 || !v || v.t) return;
          var t = {}; Object.keys(v).forEach(function (p) { if (+p >= 1 && old[v[p]]) t[p] = old[v[p]].title; }); v.t = t;
        });
      });
      songs.length = 0; (list || []).forEach(function (x) { songs.push(x); });
      applySongCfg();
      S.maps = {};                                                       // 곡 순서가 바뀌었을 수 있어 페이지↔곡 연결을 다시 계산
      if (S.flowPin) { var pf = -1; songs.forEach(function (x, i) { if (pf < 0 && songIdentity(x) === pinWas) pf = i; }); S.flowPin = pf >= 0 ? { s: S.flowPin.s, song: pf } : null; }
      reorderSheets();                                                   // 곡 순서가 바뀌면 악보 순서도 따라감
      var ni = -1; songs.forEach(function (x, i) { if (ni < 0 && songIdentity(x) === keep) ni = i; });
      if (ni < 0) ni = S.songIdx >= 0 && S.songIdx < songs.length ? S.songIdx : -1;
      renderSongSel(); if (S.doc) { scanTitles(S.doc, sheets[S.sheetIdx]); var idx = resolveSong(sheets[S.sheetIdx], S.page); if (idx >= 0) ni = idx; }
      setSong(ni, true); P.emit('songs');
    }
    function applyMapCfg(fileIdV, force) {
      var m = S.maps[fileIdV]; if (!m) return;
      var v = cfgGet('map', fileIdV); if (!v && !force) return; m.manual = v ? mapIn(v) : {};
      if (S.doc && sheets[S.sheetIdx] && sheets[S.sheetIdx].id === fileIdV) { syncSongForPage(); renderSongSel(); }
      paintSheetSel();                                                   // v9.8 — 직접 연결이 바뀌면 곡마다의 후보 악보도 달라질 수 있음
    }
    function loadCfg() {
      if (!opts.callServer || !S.room) return;
      opts.callServer('worshipCfgLoad', [opts.token, S.room], function (r) {
        if (S.dead || !r) return;
        var firstCfg = !S.cfgLoaded;                                                          // 화면을 연 뒤 처음 받은 설정인지 (저장된 곡별 BPM 을 적용해야 함)
        fillCfg(r.team, 'team'); fillCfg(r.mine, 'mine'); S.cfgLoaded = true;
        if (Array.isArray(r.songs) && r.songs.length) {                                        // 허브에서 방금 바뀐 곡 정보 · 순번(seq · kind)을 채움
          var titles = songs.map(function (x) { return x.title; }).join('\u0001'), nt = r.songs.map(function (x) { return x.title; }).join('\u0001');
          if (titles === nt) { songs.forEach(function (x, i) { Object.assign(x, r.songs[i]); }); applySongCfg(); }
          else replaceSongs(r.songs);
        }
        applyPrefs(S.cfg.mine[ck('follow', 'sync')]);
        sheets.forEach(function (f) { var mm = S.maps[f.id], mi = mm && sheetSongIdx(f) < 0 ? moreSongOf(f) : -1; if (mi >= 0) mm.base = mi; });      // 2026-11 — 이어서 볼 악보는 그 곡으로
        Object.keys(S.maps).forEach(function (id) { applyMapCfg(id, false); });
        reorderSheets(); paintSheetSel();                                                      // v9.8 — 곡마다 고른 악보를 반영해 악보 순서 · 「이 곡의 악보」 칸을 다시 계산 (보던 악보는 그대로)
        /* 처음 열고 아직 아무것도 안 건드렸고(페이지 · 악보 · 곡 그대로) 특정 악보를 눌러 연 것도 아니면, 그 곡에 고른 악보로 맞춥니다 (설정은 열린 뒤에 도착하므로) */
        if (S.pristine && !opts.start && !S.dead && S.page === 1) {
          /* 2026-11 — 특정 악보를 눌러 연 게 아니면 1번 곡(악보가 있는 첫 곡)부터. 설정(곡마다 고른 악보)이 늦게 도착해 처음엔 다른 곡 악보가 열렸어도 1번 곡으로 */
          var an0 = pickAnalyze(), first = -1, fi0;
          if (an0) for (fi0 = 0; fi0 < songs.length; fi0++) if (an0.chosen[fi0] && sheets[an0.chosen[fi0].idx]) { first = fi0; break; }
          if (first >= 0 && startFirstSong && songs[first].kind === '결단') first = -1;
          var g1 = first >= 0 ? an0.chosen[first] : null;
          if (g1 && (g1.idx !== S.sheetIdx || g1.page !== S.page)) { S.pristineKeep = true; S.pickSong = first; loadSheet(g1.idx, g1.page, false); }
          else if (g1 && S.songIdx !== first) setSong(first, true);
          else if (!g1 && S.songIdx >= 0) { var g0 = songSheetsNow(); if (g0 && g0.chosen && g0.chosen.idx !== S.sheetIdx) { S.pristineKeep = true; S.pickSong = S.songIdx; loadSheet(g0.chosen.idx, g0.chosen.page, false); } }
        }
        if (S.doc) { syncSongForPage(); renderSongSel(); if (S.songIdx >= 0) setSong(S.songIdx, true); }
        P.emit('cfg', { kind: 'all', key: '', remote: false, first: firstCfg });
      }, function () { /* 연결이 안 되면 이 기기에 기억된 값으로 계속 */ });
    }
    function onRemoteCfg(m) {
      if (!m || m.cid === S.cid || !m.kind) return;
      var k = ck(m.kind, m.key), old0 = S.cfg.team[k];
      if (m.value == null) delete S.cfg.team[k]; else S.cfg.team[k] = m.value;
      if (m.kind === 'songsheet') dropMoreMaps(old0, m.value);
      if (m.kind === 'sheetsong') { delete S.maps[m.key]; reorderSheets(); paintSheetSel(); renderSongSel(); P.emit('cfg', { kind: m.kind, key: m.key, remote: true, by: m.by }); return; }
      if (m.kind === 'songsheet') {                                       // v9.8 — 누가 곡에 쓸 악보를 바꿨음: 목록 · 칸만 다시 그림 (보고 있는 악보는 건드리지 않음 — 페이지 넘김은 리더가 따로 보냄)
        reorderSheets(); paintSheetSel(); renderSongSel();
        toast((m.by || '팀') + ' 님이 "' + m.key + '" 곡의 악보를 바꿨습니다.', false, 2400);
        P.emit('cfg', { kind: m.kind, key: m.key, remote: true, by: m.by }); return;
      }
      if (m.kind === 'map' && S.manual) { P.emit('cfg', { kind: m.kind, key: m.key, remote: true, by: m.by, solo: true }); return; }   // 혼자 보기 — 저장만, 지금 곡은 그대로
      if (m.kind === 'map') { applyMapCfg(m.key, true); if (sheets[S.sheetIdx] && sheets[S.sheetIdx].id === m.key) toast((m.by || '팀') + ' 님이 페이지 ↔ 곡 연결을 바꿨습니다.', false, 2200); }
      P.emit('cfg', { kind: m.kind, key: m.key, remote: true, by: m.by });
    }
    function applySongPatch(kind, seq, patch, by, remote, title) {
      var i = -1; songs.forEach(function (x, j) { if (i < 0 && x.seq === seq && (x.kind || '콘티') === kind) i = j; });
      if (title && (i < 0 || normName(songs[i].title) !== normName(title))) i = idxOfTitle(title);      // 내 화면의 곡 순서가 아직 예전이면 번호가 다른 곡을 가리킴 → 제목으로
      if (i < 0 || !patch) return;
      var was = { bpm: songs[i].bpm, form: songs[i].form };
      Object.assign(songs[i], patch); if (patch.bpm != null) songs[i].bpm = bpmFirst(patch.bpm) || patch.bpm; applySongCfg();
      if (i === S.songIdx && !(remote && S.manual)) setSong(i, true);                   // 혼자 보기 중에는 남이 고친 곡 정보로 지금 BPM 을 바꾸지 않음
      renderSongSel(); P.emit('songedit', songs[i], !!remote);
      if (remote) { if (P.songNote) P.songNote(songs[i], patch, was, by); else toast(hon(by) + ' "' + songs[i].title + '" 곡 정보를 바꿨습니다.', false, 2400); }
    }
    function songsSig(list) { return (list || []).map(function (x) { return [x.title, x.key, x.bpm, x.form, x.link, x.team, x.seq, x.kind].join('\u0002'); }).join('\u0001'); }
    var refetchT = 0;
    function refetchSongs() {
      clearTimeout(refetchT);
      refetchT = setTimeout(function () {
        if (!opts.callServer || !S.room || S.dead) return;
        opts.callServer('worshipSongsOf', [opts.token, S.room], function (r) {
          if (S.dead || !r || !Array.isArray(r.songs)) return;
          if (songsSig(r.songs) === songsSig(songs)) return;                        // 실제로 달라진 게 없으면 다시 그리지도, 알림을 띄우지도 않음
          replaceSongs(r.songs); toast('허브에서 곡 목록이 바뀌어 새로 불러왔습니다.', false, 2200);
        }, function () {});
        refetchSheets();
      }, 400);
    }
    /* 예배 중에 콘티에 악보를 올리거나 지우면(songs:changed) — 악보 목록을 다시 받아, 새 악보는 목록에 넣고 "새 악보 열기" 안내를 띄웁니다.
       지금 보고 있는 악보는 그대로 두고(지워졌어도 화면은 유지), 페이지 ↔ 곡 연결이 바뀐 악보만 다시 계산합니다. */
    function refetchSheets() {
      if (!opts.callServer || !S.room || S.dead) return;
      opts.callServer('worshipLiveSheets', [opts.token, S.room], function (r) { if (!S.dead && r && Array.isArray(r.sheets)) replaceSheets(r.sheets); }, function () {});
    }
    function reorderSheets() {
      var cur = sheets[S.sheetIdx], next = orderByConti(sheets.slice());
      if (next.map(function (x) { return x.id + (x.label || ''); }).join('|') === sheets.map(function (x) { return x.id + (x.label || ''); }).join('|')) return;
      sheets.length = 0; next.forEach(function (x) { sheets.push(x); });
      S.sheetIdx = Math.max(0, sheets.indexOf(cur)); paintSheetSel(); P.emit('sheets', sheets.slice(), []);
    }
    function sheetSig(a) { return a.map(function (x) { return x.id + ':' + (x.name || '') + ':' + (x.label || '') + ':' + JSON.stringify(x.map || {}) + ':' + (x.songId || '') + ':' + (x.song == null ? '' : x.song); }).join('|'); }
    function replaceSheets(list) {
      if (!list.length) return;
      var cur = sheets[S.sheetIdx], had = {}, mapChanged = false, sigWas = sheetSig(sheets);
      sheets.forEach(function (x) { had[x.id] = x; });
      var added = list.filter(function (x) { return x && x.id && !had[x.id]; });
      /* v9.13 — "바뀐" 악보: 머리말 다시 만들기 · 페이지 지우기 · 자르기처럼 같은 악보가 새 파일로 바뀌면 목록에서 빠진 악보와 같은 이름의 새 악보가 들어옵니다.
         새 악보로 따로 알리지 않고 그 자리에서 바꿔 끼웁니다 (같은 악보가 두 개 보이지 않게). 지금 보고 있는 악보면 「새로 보기」 안내 */
      var inNew = {}; list.forEach(function (x) { if (x && x.id) inNew[x.id] = 1; });
      var nk = function (x) { return String((x && x.name) || '').replace(/\.(pdf|png|jpe?g|webp|gif|heic)$/i, '').trim().toLowerCase(); };
      var swapped = [], curNew = null;
      sheets.forEach(function (o) {
        if (!o || o.mine || inNew[o.id] || !nk(o)) return;
        var k = -1; added.forEach(function (x, j) { if (k < 0 && nk(x) === nk(o)) k = j; });
        if (k < 0) return;
        var nx = added.splice(k, 1)[0]; swapped.push({ from: o, to: nx });
        if (o === cur) curNew = nx;
      });
      var next = list.filter(function (x) { return x && x.id; }).map(function (x) {
        var o = had[x.id]; if (!o) return x;
        if (JSON.stringify(o.map || {}) !== JSON.stringify(x.map || {})) { if (x.map) o.map = x.map; else delete o.map; delete S.maps[o.id]; if (o === cur) mapChanged = true; }
        if (o.songId !== x.songId || o.songT !== x.songT || o.song !== x.song) { o.song = x.song; o.songId = x.songId; o.songT = x.songT; delete S.maps[o.id]; if (o === cur) mapChanged = true; }
        o.name = x.name || o.name; o.ins = x.ins; return o;
      });
      sheets.forEach(function (x) { if (x.mine && next.indexOf(x) < 0) next.push(x); });     // v9.6 — 나만 보는 악보는 팀 목록에 없으므로 그대로 둠
      if (cur && next.indexOf(cur) < 0) next.push(cur);                                   // 지워진 악보라도 보고 있는 동안은 남겨 둠
      next = orderByConti(next);                                                          // 올린 순서가 아니라 콘티 순서
      if (sheetSig(next) === sigWas) return;
      sheets.length = 0; next.forEach(function (x) { sheets.push(x); });
      S.sheetIdx = Math.max(0, sheets.indexOf(cur));
      paintSheetSel();
      if (mapChanged && S.doc) { scanTitles(S.doc, sheets[S.sheetIdx]); syncSongForPage(); renderSongSel(); }
      P.emit('sheets', sheets.slice(), added);
      if (curNew) newSheetNotice([curNew], cur);
      else if (added.length) newSheetNotice(added);
      else if (swapped.length) toast('🎼 악보가 새로 바뀌었어요: ' + (swapped[0].to.name || '악보') + (swapped.length > 1 ? ' 외 ' + (swapped.length - 1) + '개' : ''), false, 3500);
    }
    /* v12 — 악보 화질 보정: 누를 때만 sheetfix.js(그리고 그 창이 AI 도구)를 불러옵니다 — 라이브 악보 자체는 아무것도 더 불러오지 않음 */
    var fixLoad = null;
    function openSheetFix() {
      var f = sheets[S.sheetIdx]; if (!f || !opts.sheetFix || f.mine) { toast('이 악보는 화질 보정을 할 수 없어요.', true); return; }
      if (!fixLoad) fixLoad = new Promise(function (ok, no) {
        if (root.YNSheetFix && root.YNSheetFix.open) return ok();
        var ps = doc.querySelector('script[src*="/worship/practice.js"]'), pm = ps && /[?&]v=([^&]+)/.exec(ps.src);          // 라이브 악보와 같은 판 (캐시)
        var sc = doc.createElement('script'); sc.src = '/worship/sheetfix.js?v=' + encodeURIComponent(opts.fixV || (pm ? pm[1] : '12')); sc.async = true;
        sc.onload = function () { root.YNSheetFix && root.YNSheetFix.open ? ok() : no(new Error('x')); }; sc.onerror = function () { fixLoad = null; no(new Error('x')); };
        doc.head.appendChild(sc);
      });
      fixLoad.then(function () {
        if (S.dead) return;
        var id = f.id, fx = opts.sheetFix;
        root.YNSheetFix.open({ id: id, name: f.name || '악보', fetchUrl: '/sheet/' + encodeURIComponent(id),
          claude: typeof P.claude === 'function' ? P.claude : null,       // V874 — 정해진 계정에서만 (claude-ui.js 가 넣음) · 다른 분은 예전처럼 기기에서만
          info: function () { return fx.info ? fx.info(id) : {}; }, apply: function (bytes) { return fx.apply(id, bytes); }, revert: fx.revert ? function () { return fx.revert(id); } : null,
          onDone: function (newId, how) { afterSheetFix(id, newId, how); } });
      }, function () { toast('화질 보정 도구를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.', true); });
    }
    function afterSheetFix(oldId, newId, how) {
      if (!newId || S.dead || !opts.callServer) return;
      var pg = S.page;
      opts.callServer('worshipLiveSheets', [opts.token, S.room], function (r) {
        if (S.dead || !r || !Array.isArray(r.sheets)) return;
        replaceSheets(r.sheets);
        if (nsEl) nsEl.classList.remove('show');
        var i = -1; sheets.forEach(function (x, k) { if (x.id === newId) i = k; });
        if (i < 0) { toast('바뀐 악보를 찾지 못했습니다. 악보를 다시 열어 주세요.', true); return; }
        var oi = -1; sheets.forEach(function (x, k) { if (x.id === oldId) oi = k; });
        if (oi >= 0 && oi !== i) { sheets.splice(oi, 1); if (oi < i) i--; }
        loadSheet(i, pg, true); paintSheetSel(); P.emit('sheets', sheets.slice(), []);
        toast(how === 'revert' ? '원본 악보로 되돌렸어요. 필기는 그대로예요.' : '✨ 화질 보정한 악보로 바꿨어요. 필기는 그대로예요.', false, 3200);
      }, function () { toast('악보 목록을 다시 받지 못했습니다. 악보를 다시 열어 주세요.', true); });
    }
    var nsEl = null, nsT = 0;
    function newSheetNotice(added, replacing) {
      if (!nsEl) {
        nsEl = doc.createElement('div'); nsEl.className = 'pv-newsheet'; nsEl.setAttribute('role', 'status');
        nsEl.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('button') : null; if (!b) return;
          var id = b.getAttribute('data-open'), old = b.getAttribute('data-old'); nsEl.classList.remove('show');
          if (id) {
            var i = -1; sheets.forEach(function (x, k) { if (x.id === id) i = k; });
            if (i >= 0) {
              var pg = old && sheets[S.sheetIdx] && sheets[S.sheetIdx].id === old ? S.page : 1;          // v9.13 — 바뀐 악보는 보던 페이지 그대로
              loadSheet(i, pg, true);
              if (old) { var oi = -1; sheets.forEach(function (x, k) { if (x.id === old) oi = k; }); if (oi >= 0 && oi !== S.sheetIdx) { var curF = sheets[S.sheetIdx]; sheets.splice(oi, 1); S.sheetIdx = Math.max(0, sheets.indexOf(curF)); paintSheetSel(); P.emit('sheets', sheets.slice(), []); } }   // 옛 파일은 목록에서 뺌
            }
          }
        });
        el.appendChild(nsEl);
      }
      var host = el.querySelector('.lm-inbox'); if (host && nsEl.parentNode !== host) host.appendChild(nsEl);   // 받은 메시지 카드와 겹치지 않게 같은 줄에 쌓음
      var f = added[added.length - 1];
      nsEl.innerHTML = (replacing
        ? '<span>🎼 지금 보는 악보가 새로 바뀌었어요: <b>' + h(f.name || '악보') + '</b></span><button type="button" class="pv-ns-open" data-open="' + h(f.id) + '" data-old="' + h(replacing.id) + '">새로 보기</button>'
        : '<span>🎼 새 악보가 올라왔어요: <b>' + h(f.name || '악보') + '</b>' + (added.length > 1 ? ' 외 ' + (added.length - 1) + '개' : '') + '</span><button type="button" class="pv-ns-open" data-open="' + h(f.id) + '">열기</button>') +
        '<button type="button" class="pv-ns-x" aria-label="닫기">✕</button>';
      nsEl.classList.add('show'); clearTimeout(nsT); nsT = setTimeout(function () { if (nsEl) nsEl.classList.remove('show'); }, 20000);
    }
    /** 곡 정보(BPM · 송폼 · 유튜브 링크) 저장 — 팀 층이면 '찬양콘티' 줄을 고쳐 팀에 실시간 전달, 나만 보기면 내 설정으로 */
    function saveSongInfo(idx, patch, done, toTeam) {
      var s = songs[idx]; if (!s || !patch) { if (done) done(false); return; }
      var layer = toTeam && canTeam() ? 'team' : cfgLayer(), fail = function (e) { toast((e && e.message) || '저장하지 못했습니다.', true); if (done) done(false, e); };
      if (layer === 'team' && s.seq && s.kind && opts.callServer && S.room) {
        opts.callServer('worshipSongPatch', [opts.token, S.room, s.kind, s.seq, Object.assign({ _title: s.title }, patch), S.cid], function (r) {
          var k = ck('song', s.title); if (S.cfg.mine[k] !== undefined) { delete S.cfg.mine[k]; cfgSend('mine', 'song', s.title, null); }
          Object.assign(s, r && r.song ? { bpm: r.song.bpm, form: r.song.form, link: r.song.link } : patch); applySongCfg();
          if (P.bpmOf(patch.bpm)) { var mc0 = cfgGet('metro', s.title); if (mc0 && mc0.bpm) cfgSet('metro', s.title, Object.assign({}, mc0, { bpm: P.bpmOf(patch.bpm) })); }         // 곡 BPM 을 새로 정하면 예전 클릭 BPM 도 맞춤
          if (idx === S.songIdx) setSong(idx, true); renderSongSel(); P.emit('songedit', s, false);
          toast(patch.form != null && patch.bpm == null ? '송폼을 저장했어요 — 콘티와 팀 모두의 화면에 바로 반영돼요' : '팀 모두에게 저장했습니다.', false, 2000); if (done) done(true);
        }, fail);
      } else {
        var k2 = ck('song', s.title), cur = Object.assign({}, S.cfg.mine[k2] || {}, patch);
        S.cfg.mine[k2] = cur; Object.assign(s, patch);
        if (P.bpmOf(patch.bpm)) { var mc1 = S.cfg.mine[ck('metro', s.title)]; if (mc1 && mc1.bpm) cfgSet('metro', s.title, Object.assign({}, mc1, { bpm: P.bpmOf(patch.bpm) })); }
        cfgSend('mine', 'song', s.title, cur, function (ok) { if (ok) toast('나에게만 저장했습니다.', false, 1600); if (done) done(ok); });
        if (idx === S.songIdx) setSong(idx, true); renderSongSel(); P.emit('songedit', s, false);
      }
    }
    S.maps = {};
    /* v8.20 — 「곡별 악보로 저장」 해 둔 페이지 범위(opts.splits: [{fileId,title,spec}]) → 이 파일의 페이지 → 곡 번호.
       (자동 인식보다 먼저, 내가 직접 고른 연결(manual)보다는 나중에 적용됩니다) */
    function parseSpec(spec) {
      var out = [];
      String(spec || '').split(/[,\s]+/).forEach(function (t) {
        var m = /^(\d{1,3})(?:\s*[-–~]\s*(\d{1,3}))?$/.exec(t.trim()); if (!m) return;
        var a = +m[1], b = m[2] ? +m[2] : a; if (b < a || b - a > 400) return;
        for (var p = a; p <= b; p++) out.push(p);
      });
      return out;
    }
    function songIdxByTitle(title) {
      var n = normName(title), best = -1;
      songs.forEach(function (x, i) { if (best < 0 && normName(x.title) === n) best = i; });
      return best;
    }
    function splitMapOf(f) {
      var map = {};
      (opts.splits || []).forEach(function (sp) {
        if (!sp || sp.fileId !== f.id) return;
        var i = songIdxByTitle(sp.title);                // 이 예배 콘티에 없는 곡의 페이지는 −1 (앞 곡이 이어지지 않도록 비워 둠)
        parseSpec(sp.spec).forEach(function (p) { map[p] = i; });
      });
      return map;
    }
    function mapOf(f) {
      var m = S.maps[f.id];
      if (!m) {
        var saved = {}, shared = cfgGet('map', f.id);
        if (shared) saved = mapIn(shared); else { try { saved = mapIn(JSON.parse(ls('map.' + (S.room || '') + '.' + f.id) || '{}') || {}); } catch (e) { saved = {}; } }
        var att = sheetSongIdx(f), out0 = cfgGet('sheetsong', f.id);
        m = S.maps[f.id] = { auto: {}, manual: saved, split: splitMapOf(f), scanned: false, scanning: false, base: att >= 0 ? att : moreSongOf(f) >= 0 ? moreSongOf(f) : out0 && out0.out ? -1 : fileSongIdx(f) >= 0 ? fileSongIdx(f) : guessSong(f.name, songs) };
      }
      return m;
    }
    /** 2026-11 — 이 악보를 「이어서 볼 악보」 로 넣어 둔 곡 번호 | -1 */
    function moreSongOf(f) {
      if (!f || !f.id || !S.cfg) return -1;
      for (var i = 0; i < songs.length; i++) { var v = cfgGet('songsheet', songs[i].title); if (v && Array.isArray(v.more) && v.more.indexOf(f.id) >= 0) return i; }
      return -1;
    }
    /** songsheet 값이 바뀌면 관련 악보의 페이지 ↔ 곡 계산을 새로 */
    function dropMoreMaps(a, b) { [a, b].forEach(function (v) { if (v && v.id) delete S.maps[v.id]; ((v && v.more) || []).forEach(function (id) { delete S.maps[id]; }); }); }
    function saveManual(f) {
      var man = mapOut(mapOf(f).manual);
      try { ls('map.' + (S.room || '') + '.' + f.id, JSON.stringify(man || {})); } catch (e) {}                 // 기기 기억은 그대로 (연결이 끊겼을 때 대비)
      cfgSet('map', f.id, man);                                          // 서버 저장 + 팀에 실시간 전달 (나만 보기면 내 것만)
    }
    function resolveSong(f, pg) {
      var m = mapOf(f), cur = m.base;
      for (var p = 1; p <= pg; p++) { if (m.manual[p] != null) cur = m.manual[p]; else if (m.split[p] != null) cur = m.split[p]; else if (m.auto[p] != null) cur = m.auto[p]; }
      return cur;
    }
    function autoSongAt(f, pg) { var m = mapOf(f), cur = m.base; for (var p = 1; p <= pg; p++) { if (m.split[p] != null) cur = m.split[p]; else if (m.auto[p] != null) cur = m.auto[p]; } return cur; }
    /** v9.5 — 페이지 제목 읽기는 그리기와 같은 PDF 작업자를 씁니다. 화면을 다 그린 뒤 · 그리는 중이 아닐 때만 한 페이지씩 (넘김을 막지 않게) */
    function scanTitlesSoon(d, f) { setTimeout(function () { if (!S.dead) scanTitles(d, f); }, 400); }
    function pdfIdle() {
      var t0 = Date.now();
      return new Promise(function (res) { (function wait() { if (S.dead || (!S.pending && !S.pre.size && !S.turnAt && !inking()) || Date.now() - t0 > 4000) res(); else setTimeout(wait, 120); }()); });
    }
    function scanTitles(d, f) {
      var m = mapOf(f);
      if (m.scanned || m.scanning || !d.pdf || !songs.length) { m.scanned = true; return Promise.resolve(); }
      m.scanning = true;
      var titles = songs.map(function (x) { return normName(x.title); }), pg = 1, last = Math.min(d.n, 120);
      function step() {
        if (pg > last || S.dead) { m.scanning = false; m.scanned = true; return Promise.resolve(); }
        var p = pg++;
        return pdfIdle().then(function () { return d.pdf.getPage(p); }).then(function (page) {
          var top = page.view ? page.view[3] : 0;
          return page.getTextContent().then(function (tc) {
            var head = tc.items.filter(function (it) { return it.str && (!top || !it.transform || it.transform[5] >= top * 0.6); }).slice(0, 40).map(function (it) { return it.str; }).join('');
            var n = normName(head), best = -1, bl = 0;
            titles.forEach(function (t, i) { if (t.length >= 2 && n.indexOf(t) >= 0 && t.length > bl) { best = i; bl = t.length; } });
            if (best < 0) best = fuzzySong(n, songs, 5);                                   // 2026-12 — 악보 맨 위 제목을 줄여 쓴 경우 (「기쁘다 구주 + 참 반가운 신도여」)
            if (best >= 0) m.auto[p] = best;
          });
        }).catch(function () {}).then(step);
      }
      return step().then(function () { if (S.doc === d) syncSongForPage(); });
    }
    function songLabel(i) { return i >= 0 && songs[i] ? (i + 1) + '. ' + songs[i].title : '없음'; }
    /* v9.8 — 곡 칸이 기본입니다: 곡을 고르면 그 곡의 악보(여러 개면 고른 악보)가 열립니다. 페이지를 넘겨 다음 곡으로 가도 이 칸이 따라 바뀝니다.
       (예전의 "이 페이지의 곡 바꾸기" — 한 파일에 여러 곡이 든 악보에서 페이지마다 곡을 직접 정하는 것 — 은 맨 아래 「▸ 이 페이지의 곡 바꾸기…」 로 옮겼습니다) */
    function renderSongSel() {
      var sel = $('.pv-songsel'); if (!sel) return;
      el.classList.toggle('pv-nosong', !songs.length);                                // v9.16 — 곡이 없으면 알약 전체가 악보 칸
      if (!songs.length) { sel.style.display = 'none'; var pw0 = $('.pv-psw'); if (pw0) pw0.style.display = 'none'; return; }
      var f = sheets[S.sheetIdx], man = f ? mapOf(f).manual[S.page] : null;
      /* v9.18 — 찬양방송팀 허브와 같은 알약: 왼쪽 = 곡(제목만, 콘티 순서 · 결단찬양 마지막) · 오른쪽 ♫ = 이 페이지의 곡(자동 · 직접) + 연결 설정.
         곡을 고르면 그 곡에 연결된 악보가 열리고, 콘티에 묶이지 않은 악보는 「그 밖의 악보」 아래에 */
      var an = pickAnalyze(), used = {}, curSong = S.songIdx;
      if (an) songs.forEach(function (x, i) { var c = an.chosen[i]; if (c && sheets[c.idx]) used[c.idx] = 1; });
      var rows = songs.map(function (x, i) { return '<option value="' + i + '">' + h((i + 1) + '. ' + x.title) + '</option>'; }), rowsT = songs.map(function (x, i) { return '<option value="' + i + '">' + h(x.title) + '</option>'; });
      var others = an ? sheets.map(function (x, i) { return used[i] ? '' : '<option value="s' + i + '">' + sheetOptText(x, i) + '</option>'; }).join('') : '';
      var cur = sheets[S.sheetIdx], chosenCur = an && curSong >= 0 && an.chosen[curSong] && an.chosen[curSong].idx === S.sheetIdx;
      var val = (!an || chosenCur || !cur) ? String(curSong) : (used[S.sheetIdx] ? String(curSong) : 's' + S.sheetIdx);
      var canPin = !!(an && cur && !cur.mine && curSong >= 0 && !(an.cands[curSong] || []).some(function (c) { return c.idx === S.sheetIdx; }));
      /* 2026-11 — 첫 칸 = 콘티 순서 (1, 2, 3 …) 만. 악보는 두 번째 칸에서. 콘티 밖 악보를 보는 중이면 「콘티 밖 악보」 */
      void others; void rowsT;
      var outNow = isOutSheet(an, cur);      // 한 파일에 여러 곡(쪽마다 곡을 찾은 악보)은 콘티 밖이 아님
      if (outNow) val = '-2'; else val = String(curSong);
      var selHtml = (outNow ? '<option value="-2">콘티 밖 악보</option>' : curSong < 0 ? '<option value="-1">곡 선택</option>' : '') + rows.join('');
      if (sel.__h !== selHtml) { sel.innerHTML = selHtml; sel.__h = selHtml; }          // v12.11 — 넘길 때마다 목록을 다시 만들지 않음 (바뀐 때만)
      sel.value = val; if (sel.value !== val) sel.value = String(curSong); sel.style.display = '';
      sel.title = '콘티 곡 (올린 순서) — 고르면 그 곡의 악보가 열립니다.';
      var ps = $('.pv-pagesongsel'), pw = $('.pv-psw');
      if (ps) {
        var auto = cur ? autoSongAt(cur, S.page) : -1;
        var psHtml = '<option value="auto">자동 · ' + h(songLabel(auto)) + '</option>' + rows.join('') +
          '<optgroup label="설정">' +
          (canPin ? '<option value="__pin">📌 지금 악보를 "' + h(songs[curSong].title) + '" 의 악보로 지정</option>' : '') +
          (an ? '<option value="__links">🔗 곡별 악보 연결…</option>' : '') +
          (canTeam() && opts.callServer ? '<option value="__split">▸ 곡별 악보로 저장…</option>' : '') +
          '</optgroup>';
        if (ps.__h !== psHtml) { ps.innerHTML = psHtml; ps.__h = psHtml; }
        ps.value = man != null ? String(man) : 'auto'; ps.classList.toggle('manual', man != null);
        if (pw) pw.style.display = cur ? '' : 'none';
      }
      sel.classList.toggle('manual', man != null);
    }
    /** 오른쪽 ♫ 칸 — 이 페이지의 곡을 직접 정하거나(자동으로 되돌리기) 연결 설정을 엽니다 */
    function onPageSongSel() {
      var v = this.value, f = sheets[S.sheetIdx];
      if (v === '__links') { renderSongSel(); openLinkPanel(); return; }
      if (v === '__split') { renderSongSel(); saveSplit(); return; }
      if (v === '__pin') { renderSongSel(); chooseSheet(S.sheetIdx, S.songIdx, S.page); return; }
      if (!f) { renderSongSel(); return; }
      var m = mapOf(f);
      if (v === 'auto') delete m.manual[S.page]; else if (+v >= 0 && +v < songs.length) m.manual[S.page] = +v; else { renderSongSel(); return; }
      saveManual(f);
      var idx = resolveSong(f, S.page); if (idx >= 0) setSong(idx, true);
      renderSongSel(); paintSheetSel(); sendNav();
      toast(v === 'auto' ? '이 페이지를 자동 연결로 되돌렸습니다.' : '이 페이지부터 "' + ((songs[+v] || {}).title || '') + '" 로 연결했습니다. (BPM · 송폼도 이 곡 기준)');
    }
    /** 곡 → 악보: 그 곡에 쓸 악보를 열고 그 곡이 시작하는 페이지로 갑니다. 악보가 없는 곡은 곡 정보(BPM · 송폼 · 영상)만 바꿉니다. */
    function goSong(i) {
      var s = songs[i]; if (!s) { renderSongSel(); return; }
      S.pristine = false;
      if (!PICK) { legacySongPick(i); return; }                                      // songpick.js 가 없으면 예전 방식 (이 페이지를 그 곡으로)
      var an = pickAnalyze(), c = an && an.chosen[i];
      if (!c) {
        setSong(i); renderSongSel(); paintSheetSel();
        toast('"' + s.title + '" 의 악보가 아직 없어요. 악보 칸에서 악보를 열고 맨 아래 「📌 지정」 으로 이 곡에 연결하세요.', false, 4200);
        return;
      }
      if (c.idx === S.sheetIdx && S.doc && !S.loadingTo) {                           // 이미 이 악보를 보는 중 (한 파일에 여러 곡) → 그 곡 첫 페이지로
        setSong(i, true); renderSongSel(); paintSheetSel();
        if (S.page !== c.page) goPage(c.page, true); else sendNav();
        return;
      }
      S.pickSong = i; loadSheet(c.idx, c.page, true);
    }
    function legacySongPick(i) {
      var f = sheets[S.sheetIdx]; if (!f) return;
      var m = mapOf(f); m.manual[S.page] = i; saveManual(f);
      var idx = resolveSong(f, S.page); if (idx >= 0) setSong(idx, true); renderSongSel(); sendNav();
      toast('이 페이지부터 "' + ((songs[i] || {}).title || '') + '" 로 연결했습니다. (BPM · 송폼도 이 곡 기준)');
    }
    /** 이 악보(sIdx)를 곡 i 의 악보로 지정합니다 — 설정(songsheet)에 저장: 팀장 · 인도자는 팀 모두에게, 그 밖에는 나에게만 ("나만 보기" 중에도 나에게만).
     *  이 페이지가 다른 곡으로 읽히면 이 페이지부터 이 곡으로 연결해 곡 칸이 어긋나지 않게 합니다. */
    function chooseSheet(sIdx, i, page) {
      var f = sheets[sIdx], s = songs[i]; if (!f || !s || f.mine || !f.id) return;
      page = clamp(Math.round(+page) || 1, 1, 500);
      var m = mapOf(f);
      if (resolveSong(f, page) !== i && m.manual[page] !== i) { m.manual[page] = i; saveManual(f); }
      var cur = cfgGet('songsheet', s.title);
      if (!cur || cur.id !== f.id || (cur.page || 1) !== page) {
        var nv = { id: f.id, page: page };
        if (cur && Array.isArray(cur.more)) nv.more = cur.more.filter(function (id) { return id !== f.id; });      // 2026-11 — 이어서 볼 악보는 그대로
        dropMoreMaps(cur, nv);
        var layer = cfgSet('songsheet', s.title, nv);
        toast('"' + s.title + '" 곡은 이제 이 악보로 열려요 · ' + (layer === 'team' ? '팀 모두에게 저장' : '나에게만 저장'), false, 2600);
      }
      reorderSheets(); paintSheetSel(); renderSongSel(); P.emit('songsheet', s, f);
    }
    /* 「▸ 이 페이지의 곡 바꾸기…」 — 페이지마다 곡을 직접 정합니다 (한 파일에 여러 곡이 든 악보 · 자동으로 찾은 곡이 틀릴 때). 이 페이지부터 다음 곡이 나올 때까지 같은 곡으로 봅니다. */
    var songPanel = doc.createElement('div'); songPanel.className = 'pv-minepanel pv-songpanel'; songPanel.setAttribute('role', 'dialog'); songPanel.setAttribute('aria-label', '이 페이지의 곡'); songPanel.hidden = true;
    function paintSongPanel() {
      var f = sheets[S.sheetIdx], man = f ? mapOf(f).manual[S.page] : null, auto = f ? autoSongAt(f, S.page) : -1;
      songPanel.innerHTML = '<div class="pv-mp-in"><div class="pv-mp-h"><b>이 페이지는 어느 곡인가요?</b><button type="button" class="pv-mp-x" aria-label="닫기">✕</button></div>' +
        '<p class="pv-mp-p"><b>' + S.page + '페이지</b>부터 다음 곡이 나올 때까지 같은 곡으로 봅니다. 자동으로 찾은 곡: ' + h(songLabel(auto)) + '</p>' +
        '<div class="pv-mp-list">' + songs.map(function (x, i) { return '<div class="pv-mp-row"><button type="button" class="pv-mp-open' + (man === i ? ' on' : '') + '" data-song="' + i + '">' + (man === i ? '✓ ' : '') + h((i + 1) + '. ' + x.title) + '</button></div>'; }).join('') +
        (man != null ? '<div class="pv-mp-row"><button type="button" class="pv-mp-open" data-song="auto">↺ 자동으로 되돌리기</button></div>' : '') + '</div></div>';
    }
    function openPageSong() { if (!sheets[S.sheetIdx]) return; paintSongPanel(); songPanel.hidden = false; }
    songPanel.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null; if (!b) { if (e.target === songPanel) songPanel.hidden = true; return; }
      if (b.classList.contains('pv-mp-x')) { songPanel.hidden = true; return; }
      var v = b.getAttribute('data-song'); if (v == null) return;
      var f = sheets[S.sheetIdx], m = f && mapOf(f); if (!f) return;
      if (v === 'auto') delete m.manual[S.page]; else m.manual[S.page] = +v;
      songPanel.hidden = true; saveManual(f);
      var idx = resolveSong(f, S.page); if (idx >= 0) setSong(idx, true);
      renderSongSel(); paintSheetSel(); sendNav();
      toast(v === 'auto' ? '이 페이지를 자동 연결로 되돌렸습니다.' : '이 페이지부터 "' + ((songs[+v] || {}).title || '') + '" 로 연결했습니다. (BPM · 송폼도 이 곡 기준)');
    });
    /* v9.17 — 「🔗 곡별 악보 연결…」: 곡마다 쓸 악보(와 시작 쪽)를 한 곳에서 정합니다. 고른 악보는 다음에도 그 곡의 악보로 열립니다 (팀장 · 인도자가 고르면 팀 모두에게) */
    var linkPanel = doc.createElement('div'); linkPanel.className = 'pv-minepanel pv-linkpanel'; linkPanel.setAttribute('role', 'dialog'); linkPanel.setAttribute('aria-label', '곡별 악보 연결'); linkPanel.hidden = true;
    function paintLinkPanel() {
      var an = pickAnalyze(); if (!an) { linkPanel.hidden = true; return; }
      var opts2 = sheets.filter(function (x) { return !x.mine; });
      var optList = function (sel) { return opts2.map(function (f) { return '<option value="' + h(f.id) + '"' + (f.id === sel ? ' selected' : '') + '>' + h(f.name || '악보') + '</option>'; }).join(''); };
      linkPanel.innerHTML = '<div class="pv-mp-in"><div class="pv-mp-h"><b>🔗 곡별 악보 연결</b><button type="button" class="pv-mp-x" aria-label="닫기">✕</button></div>' +
        '<p class="pv-mp-p">곡마다 어느 악보로 열지 정합니다. 악보를 곡별로 올렸다면 자동으로 연결돼 있어요. 한 곡에 악보가 여러 장이면 「＋ 악보 추가」 로 이어서 볼 악보를 순서대로 넣으세요 (↑ 로 순서 바꾸기). 한 파일에 여러 곡이 있으면 곡마다 시작 페이지를 적으세요. 페이지 넘김은 이 곡 순서(콘티 · 결단찬양 마지막)로 이어집니다.</p>' +
        '<div class="pv-lk-list">' + songs.map(function (x, i) {
          var c = an.chosen[i], pinned = (function () { var v = cfgGet('songsheet', x.title); return v && v.id ? v : null; })();
          var extra = ((an.more || [])[i] || []).filter(function (m) { return sheets[m.idx]; });
          var autoMore = !(pinned && Array.isArray(pinned.more));
          return '<div class="pv-lk-row" data-song="' + i + '"><div class="pv-lk-t">' + h((i + 1) + '. ' + x.title) + '</div>' +
            '<div class="pv-lk-c"><select class="pv-sel pv-lk-sel" aria-label="' + h(x.title) + ' 악보">' +
            '<option value="">' + (pinned ? '자동으로 되돌리기' : '자동') + (c && !pinned ? ' (' + h(sheets[c.idx].name || '악보') + ')' : (!c ? ' (악보 없음)' : '')) + '</option>' +
            opts2.map(function (f) { return '<option value="' + h(f.id) + '"' + (c && sheets[c.idx] === f && pinned ? ' selected' : '') + '>' + h(f.name || '악보') + '</option>'; }).join('') +
            '</select><input type="number" class="pv-lk-pg" min="1" max="500" inputmode="numeric" value="' + (pinned ? Math.max(1, +pinned.page || 1) : (c ? c.page : 1)) + '" aria-label="시작 페이지" title="이 곡이 시작하는 페이지"' + (pinned ? '' : ' disabled') + '></div>' +
            extra.map(function (m, k) {
              return '<div class="pv-lk-c pv-lk-more" data-k="' + k + '"><span class="pv-lk-n" aria-hidden="true">' + (k + 2) + '</span><select class="pv-sel pv-lk-msel" aria-label="' + h(x.title) + ' 이어서 볼 악보 ' + (k + 2) + '">' + optList(m.id) + '</select>' +
                '<button type="button" class="pv-lk-b" data-a="up" aria-label="앞으로" title="앞으로">↑</button><button type="button" class="pv-lk-b" data-a="del" aria-label="빼기" title="이 곡에서 빼기">✕</button></div>';
            }).join('') +
            (c && opts2.length > 1 ? '<div class="pv-lk-add"><button type="button" class="pv-lk-b pv-lk-addb" data-a="add">＋ 악보 추가</button>' + (extra.length && autoMore ? '<small>이름 번호로 자동 연결됨</small>' : '') + '</div>' : '') +
            '</div>';
        }).join('') + '</div></div>';
    }
    function openLinkPanel() { paintLinkPanel(); if (linkPanel.innerHTML) linkPanel.hidden = false; }
    /** 곡 i 의 악보 순서 [{id, page}] — 지금 화면에 보이는 그대로 (자동이면 자동으로 찾은 것) */
    function seqOf(i) {
      var an = pickAnalyze(); if (!an) return [];
      var c = an.chosen[i]; if (!c || !sheets[c.idx] || sheets[c.idx].mine) return [];
      return [{ id: c.id, page: c.page }].concat(((an.more || [])[i] || []).map(function (m) { return { id: m.id, page: 1 }; }));
    }
    /** 곡 i 의 악보 순서 저장 — 첫 악보 = 이 곡이 열리는 악보, 나머지 = 이어서 넘겨 볼 악보 */
    function saveSeq(i, seq, msg) {
      var x = songs[i]; if (!x || !seq.length) return;
      var seen = {}; seq = seq.filter(function (e) { if (!e || !e.id || seen[e.id]) return false; seen[e.id] = 1; return true; });
      var first = seq[0], fi = -1; sheets.forEach(function (f, k) { if (f.id === first.id) fi = k; });
      if (fi < 0) return;
      var old = cfgGet('songsheet', x.title), nv = { id: first.id, page: clamp(Math.round(+first.page) || 1, 1, 500), more: seq.slice(1).map(function (e) { return e.id; }) };
      var m = mapOf(sheets[fi]); if (resolveSong(sheets[fi], nv.page) !== i && m.manual[nv.page] !== i) { m.manual[nv.page] = i; saveManual(sheets[fi]); }
      dropMoreMaps(old, nv);
      var layer = cfgSet('songsheet', x.title, nv);
      reorderSheets(); paintSheetSel(); renderSongSel(); paintPos(); P.emit('songsheet', x, sheets[fi]);
      if (sheets[S.sheetIdx]) { var idx = resolveSong(sheets[S.sheetIdx], S.page); if (idx >= 0 && idx !== S.songIdx) setSong(idx, true); }
      paintLinkPanel();
      toast(msg + ' · ' + (layer === 'team' ? '팀 모두에게 저장' : '나에게만 저장'), false, 2400);
    }
    function applyLink(row) {
      var i = +row.getAttribute('data-song'), x = songs[i]; if (!x) return;
      var id = row.querySelector('.pv-lk-sel').value, pg = clamp(Math.round(+row.querySelector('.pv-lk-pg').value) || 1, 1, 500);
      if (!id) {
        var was = cfgGet('songsheet', x.title);
        if (was && was.id) sheets.forEach(function (f) { if (f.id === was.id) { var mm = mapOf(f); if (mm.manual[was.page || 1] === i) { delete mm.manual[was.page || 1]; saveManual(f); } } });      // 고르면서 함께 저장된 「이 쪽부터 이 곡」 연결도 풀어 진짜 자동으로
        dropMoreMaps(was, null);
        cfgSet('songsheet', x.title, null);
        reorderSheets(); renderSongSel(); paintSheetSel(); paintLinkPanel();
        toast('"' + x.title + '" 의 악보를 자동 연결로 되돌렸습니다.', false, 2400);
        return;
      }
      var idx = -1; sheets.forEach(function (f, k) { if (f.id === id) idx = k; });
      if (idx < 0) return;
      chooseSheet(idx, i, pg);
      paintLinkPanel();
    }
    linkPanel.addEventListener('change', function (e) {
      var t = e.target, row = t && t.closest ? t.closest('.pv-lk-row') : null; if (!row) return;
      var i = +row.getAttribute('data-song');
      if (t.classList.contains('pv-lk-msel')) {                                // 이어서 볼 악보 바꾸기
        var k = +t.closest('.pv-lk-more').getAttribute('data-k'), seq = seqOf(i);
        if (!seq[k + 1]) return;
        var at = k + 1, j0 = -1; seq.forEach(function (e2, j) { if (e2.id === t.value) j0 = j; });
        if (j0 >= 0 && j0 !== at) { var sw = seq[j0]; seq[j0] = { id: seq[at].id, page: j0 === 0 ? 1 : seq[at].page }; seq[at] = { id: sw.id, page: 1 }; }     // 이미 순서에 있던 악보면 자리 바꾸기
        else seq[at] = { id: t.value, page: 1 };
        saveSeq(i, seq, '"' + songs[i].title + '" 의 ' + (k + 2) + '번째 악보를 바꿨어요');
        return;
      }
      if (t.classList.contains('pv-lk-sel')) {                                 // 새로 고른 악보의 시작 쪽 — 그 곡으로 곡별 저장 해 둔 쪽이 있으면 그 쪽부터
        var id = t.value, pgEl = row.querySelector('.pv-lk-pg');
        if (id) { var an = pickAnalyze(), fi = -1; sheets.forEach(function (f, k2) { if (f.id === id) fi = k2; }); var cc = an && (an.cands[i] || []).filter(function (c) { return c.idx === fi; })[0]; pgEl.value = String(cc ? cc.page : 1); pgEl.disabled = false; }
        else pgEl.disabled = true;
      }
      applyLink(row);
    });
    linkPanel.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) { if (e.target === linkPanel) linkPanel.hidden = true; return; }
      if (b.classList.contains('pv-mp-x')) { linkPanel.hidden = true; return; }
      var a = b.getAttribute('data-a'), row = b.closest('.pv-lk-row'); if (!a || !row) return;
      var i = +row.getAttribute('data-song'), x = songs[i], seq = seqOf(i); if (!x || !seq.length) return;
      if (a === 'add') {
        var inSeq = {}; seq.forEach(function (e2) { inSeq[e2.id] = 1; });
        var an = pickAnalyze(), pick = null;
        ((an && an.cands[i]) || []).forEach(function (c) { if (!pick && !inSeq[c.id]) pick = c.id; });                     // 이 곡 이름의 악보부터
        if (!pick) sheets.forEach(function (f) { if (!pick && !f.mine && !inSeq[f.id] && an && an.rank[f.id] == null) pick = f.id; });      // 아무 곡에도 안 쓰는 악보
        if (!pick) sheets.forEach(function (f) { if (!pick && !f.mine && !inSeq[f.id]) pick = f.id; });
        if (!pick) { toast('더 넣을 악보가 없어요. 먼저 악보를 올려 주세요.', true); return; }
        seq.push({ id: pick, page: 1 });
        saveSeq(i, seq, '"' + x.title + '" 에 악보를 하나 더 넣었어요 — 칸에서 원하는 악보로 바꾸세요');
        return;
      }
      var k = +b.closest('.pv-lk-more').getAttribute('data-k') + 1;
      if (!seq[k]) return;
      if (a === 'del') { seq.splice(k, 1); saveSeq(i, seq, '"' + x.title + '" 에서 악보를 뺐어요'); return; }
      if (a === 'up') { var tmp = seq[k - 1]; seq[k - 1] = { id: seq[k].id, page: 1 }; seq[k] = { id: tmp.id, page: 1 }; saveSeq(i, seq, '"' + x.title + '" 의 악보 순서를 바꿨어요'); }
    });
    /** 2026-12 — 콘티 순서로(또는 곡을 골라) 연 악보면, 다음 곡이 시작하기 전 페이지까지는 그 곡 */
    function pinnedSongAt(pg) {
      var fp = S.flowPin; if (!fp || fp.s !== S.sheetIdx) return -1;
      var F = flowList(); if (!F) return -1;
      var start = null;
      F.list.forEach(function (e) { if (e.s === fp.s && e.song === fp.song && (start == null || e.p < start)) start = e.p; });
      if (start == null || start > pg) return -1;
      return F.list.some(function (e) { return e.s === fp.s && e.song !== fp.song && e.p > start && e.p <= pg; }) ? -1 : fp.song;
    }
    function syncSongForPage() {
      if (S.applying || !S.doc || S.dead) return;
      var idx = resolveSong(sheets[S.sheetIdx], S.page);
      var pin = pickSafe(function () { return pinnedSongAt(S.page); }, -1); if (pin >= 0) idx = pin;
      if (idx >= 0 && idx !== S.songIdx) setSong(idx, true);
      renderSongSel(); updateFormBadge();
    }
    /* 송폼 배지 (Step 2.15) — 콘티에 송폼이 정해져 있으면 그 곡 악보의 맨 위에 "V1 – C – V2 – B – C – Out" 을 유리 알약으로 띄웁니다.
       악보 그림(캔버스) 위의 HTML 덮개일 뿐이라 필기 좌표 · 실시간 동기화 · PNG/PDF 내보내기에는 영향이 없습니다. 페이지 안에서 스크롤해도 화면 위에 붙어 따라옵니다(sticky). */
    var fbadge1 = doc.createElement('div'), fbadge2 = doc.createElement('div');
    fbadge1.className = 'pv-formbadge'; fbadge2.className = 'pv-formbadge'; fbadge1.setAttribute('aria-live', 'polite');
    box.insertBefore(fbadge1, box.firstChild);
    var box2El = $('.pv-pagebox2'); if (box2El) box2El.insertBefore(fbadge2, box2El.firstChild);
    function formTokens(s) {
      var f = s && String(s.form || '').trim(); if (!f) return [];
      try { if (root.YNForm && root.YNForm.parse) return root.YNForm.parse(f).filter(function (t) { return t && t.k; }); } catch (e) { /* 아래 간단 나누기로 */ }
      return f.split(/\s*[-–>,\/]\s*|\s+/).filter(Boolean).map(function (k) { return { k: k }; });
    }
    function fbDisp(k) { try { return root.YNForm && root.YNForm.disp ? root.YNForm.disp(k) : k; } catch (e) { return k; } }
    function fbCall(k) { try { return !!(root.YNForm && root.YNForm.isCall && root.YNForm.isCall(k)); } catch (e) { return false; } }
    function formBadgeHtml(idx) {
      var s = idx >= 0 ? songs[idx] : null, t = formTokens(s); if (!t.length) return '';
      return '<span class="pv-fb-in" role="img" aria-label="송폼 ' + h(t.map(function (x) { return fbDisp(x.k) + (x.rep > 1 ? ' ×' + x.rep : ''); }).join(', ')) + '">' +
        '<svg class="pv-fb-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>' +
        t.map(function (x, i) { return (i ? '<b class="pv-fb-sep" aria-hidden="true">–</b>' : '') + '<span class="pv-fb-t' + (x.custom ? ' cu' : '') + (fbCall(x.k) ? ' call' : '') + '" data-s="' + idx + '" data-i="' + i + '" data-k="' + h(x.k) + '">' + h(fbDisp(x.k)) + (x.rep > 1 ? '<sub>×' + x.rep + '</sub>' : '') + '</span>'; }).join('') + '</span>';
    }
    function rightBadgeIdx() { var R = S.fbadge !== false && S.doc ? rightPosOf(S.doc, S.page) : null; return R ? resolveSong(sheets[R.s], R.p) : -1; }
    function badgeIdx(pg) { return S.fbadge !== false && S.doc && pg >= 1 && pg <= (S.pages || 1) ? resolveSong(sheets[S.sheetIdx], pg) : -1; }
    function updateFormBadge() {
      if (S.dead) return;
      var h1 = formBadgeHtml(badgeIdx(S.page)); if (fbadge1.getAttribute('data-h') !== h1) { fbadge1.innerHTML = h1; fbadge1.setAttribute('data-h', h1); }
      var h2 = spreadOn() ? formBadgeHtml(rightBadgeIdx()) : ''; if (fbadge2.getAttribute('data-h') !== h2) { fbadge2.innerHTML = h2; fbadge2.setAttribute('data-h', h2); }
    }
    /** 배지가 페이지 맨 위를 가리지 않게, 글자가 시작하는 곳을 배지 아래로 (컴퓨터 화면은 배지가 오른쪽 위 빈 곳에 뜨므로 그대로) */
    function badgePad() { return 0; }                                  // v6 — 송폼은 악보 위가 아니라 떠 있는 "송폼" 창에 (페이지 맨 위를 가리지 않음)
    $('.pv-pagesongsel').onchange = onPageSongSel;
    $('.pv-songsel').onchange = function () {
      var v = this.value;
      if (v === '__split') { renderSongSel(); saveSplit(); return; }
      if (v === '__pagesong') { renderSongSel(); openPageSong(); return; }
      if (v === '__links') { renderSongSel(); openLinkPanel(); return; }
      if (v === '__pin') { renderSongSel(); chooseSheet(S.sheetIdx, S.songIdx, S.page); return; }
      if (v === '__mineadd') { renderSongSel(); pickMine(); return; }
      if (v === '__minedel') { renderSongSel(); delMine(); return; }
      if (v.charAt(0) === 's' && /^s\d+$/.test(v)) { var si = +v.slice(1); if (si >= 0 && si < sheets.length) loadSheet(si, 1, true); else renderSongSel(); return; }
      var i = +v; if (!(i >= 0 && i < songs.length)) { renderSongSel(); return; }
      goSong(i);
    };

    /** 「▸ 곡별 악보로 저장…」 — 지금 정해 둔 페이지 ↔ 곡 연결대로, 곡마다 「그 곡 + 페이지 범위」로 악보저장소에 저장 (패키지 원본은 그대로, 다시 저장하면 이전 저장을 바꿈) */
    function saveSplit() {
      if (S.splitBusy) return;
      var f = sheets[S.sheetIdx];
      if (!f || !S.doc || !(S.pages > 0)) { toast('악보가 열린 뒤에 저장할 수 있습니다.', true); return; }
      var byIdx = {}, n = 0, names = [];
      for (var p = 1; p <= S.pages; p++) {
        var i = resolveSong(f, p);
        if (i >= 0 && songs[i]) { (byIdx[i] = byIdx[i] || []).push(p); n++; }
      }
      Object.keys(byIdx).forEach(function (k) { names.push((+k + 1) + '. ' + songs[+k].title + ' (' + byIdx[k].length + '페이지)'); });
      if (!n) { toast('곡에 연결된 페이지가 없습니다. 페이지마다 위쪽 곡 칸에서 곡을 골라 주세요.', true); return; }
      var msg = '지금 정해 둔 페이지 ↔ 곡 연결대로, 곡마다 그 곡의 페이지만 잘라 곡별 PDF 로 만듭니다.\n\n' + names.join('\n') +
        '\n\n곡별 PDF 가 이 주 악보로 들어가고, 이 묶음 악보는 이 주 목록에서 빠집니다 (악보 저장소에는 「원본」으로 남습니다). 다시 저장하면 같은 곡 PDF 를 바꿉니다.';
      if (HUB) msg = '지금 정해 둔 페이지 ↔ 곡 연결대로, 곡마다 「그 곡 + 페이지 범위」로 저장합니다.\n\n' + names.join('\n') +
        '\n\n다른 주 콘티로 곡을 가져가도 이 페이지 범위가 따라가 라이브 악보에서 자동으로 연결됩니다. 다시 저장하면 이전 저장을 바꿉니다.';      // 허브 — 묶음 PDF 는 그대로 두고 페이지 범위만 저장
      var go = opts.confirmSplit ? opts.confirmSplit(msg) : root.confirm(msg);
      Promise.resolve(go).then(function (okGo) {
        if (!okGo) return;
        S.splitBusy = true; toast('곡별 PDF 를 만드는 중… (악보가 길면 조금 걸립니다)', false, 20000);
        var fin = function (res) {
          S.splitBusy = false;
          if (opts.onSplitSaved) { try { opts.onSplitSaved(res); } catch (e) {} }
          toast('곡별 PDF 를 만들었습니다 · ' + ((res && res.songs && res.songs.length) || names.length) + '곡', false, 3200);
          var first = res && res.songs && res.songs[0] && res.songs[0].fileId;
          api.close();                                         // 묶음 원본이 목록에서 빠졌으므로 곡별 악보로 다시 엽니다
          if (opts.onSplitDone) { try { opts.onSplitDone(res, first); } catch (e) {} }
        };
        var bad = function (e) { S.splitBusy = false; toast('저장하지 못했습니다: ' + ((e && e.message) || ''), true); };
        if (opts.callServer && HUB) {                                    // 허브 — 페이지 범위만 저장 (화면은 그대로 열어 둠)
          opts.callServer('worshipSheetSplit', [opts.token, S.room, f.id, byIdx], function (res) {
            S.splitBusy = false;
            toast('곡별 악보로 저장했습니다 · ' + ((res && res.songs && res.songs.length) || names.length) + '곡 — 다음에 이 곡을 쓰면 그대로 따라옵니다.', false, 3200);
          }, bad);
          return;
        }
        fetch('/pkg/split', { method: 'POST', headers: { 'x-pkg-token': opts.token, 'Content-Type': 'application/json' }, body: JSON.stringify({ date: S.room, fileId: f.id, byIdx: byIdx }), credentials: 'same-origin' })
          .then(function (r) { return r.json().catch(function () { return { ok: false, msg: '응답을 읽지 못했습니다.' }; }); })
          .then(function (j) { if (j && j.ok) fin(j); else bad({ message: (j && j.msg) || '처리하지 못했습니다.' }); })
          .catch(function () { bad({ message: '서버에 연결하지 못했습니다.' }); });
      });
    }

    function setSong(i, silent) {
      var prevSong = S.songIdx;
      S.songIdx = i >= 0 && i < songs.length ? i : -1;
      if (prevSong !== S.songIdx) { renderSongSel(); paintSheetSel(); }                 // v9.8 — 곡이 바뀌면 곡 칸 · 그 곡의 악보 칸도 따라 바뀜
      var s = songs[S.songIdx], t = $('.pv-songinfo');
      t.textContent = s ? [s.title, s.key ? 'Key ' + s.key : '', s.bpm ? s.bpm + ' BPM' : ''].filter(Boolean).join(' · ') : '';
      setYt(s); setRef(s);
      updateFormBadge();
      if (prevSong !== S.songIdx && S.tool === 'fbox') renderTools();                   // 송폼 라벨 줄은 곡마다 달라짐
      P.emit('song', s || null, S.songIdx);
      if (!silent) sendNav();
    }
    /* 유튜브 참고 영상 — 리더가 곡 정보에 넣어 둔 링크를 앱 안의 작은 창으로 재생 (악보 화면을 떠나지 않음, 필기 · 실시간 동기화와 무관) */
    function ytIdOf(url) { var m = /(?:youtu\.be\/|v=|embed\/|shorts\/)([A-Za-z0-9_-]{6,})/.exec(String(url || '')); return m ? m[1] : ''; }
    var ytBtn = $('.pv-ytbtn'), ytBox = null, ytCtl = null, ytSel = false;
    /* 유튜브 창을 누르면 "선택"됨 → ← → 키는 영상을 5초씩(Shift 15초) 앞뒤로. 악보나 다른 곳을 누르면 선택이 풀려 ← → 가 다시 악보 넘김 */
    function ytSelect(on) { ytSel = !!on && !!ytBox; if (ytBox) ytBox.classList.toggle('pv-yt-sel', ytSel); }
    el.addEventListener('pointerdown', function (e) { if (!ytBox) return; ytSelect(!!(e.target.closest && e.target.closest('.pv-yt') === ytBox)); }, true);
    function closeYt() { ytSelect(false); if (ytCtl) { try { ytCtl.destroy(); } catch (e) {} ytCtl = null; } if (ytBox) { ytBox.remove(); ytBox = null; } ytBtn.classList.remove('on'); ytBtn.setAttribute('aria-pressed', 'false'); }
    /* v9.6 — 유튜브 송폼 태그 저장 (영상마다 팀에 하나 — 서버 worshipYtFormGet / worshipYtFormSave) */
    function ytFormApi(songForm) {
      if (!opts.callServer || !opts.token) return null;
      var call = function (fn, args) { return new Promise(function (res, rej) { opts.callServer(fn, [opts.token].concat(args), res, function (e) { rej(e instanceof Error ? e : new Error((e && e.message) || String(e || '실패'))); }); }); };
      return {
        canEdit: !opts.readOnly, songForm: String(songForm || ''),                        // 송폼 태그 단추 = 이 곡 콘티 송폼에 적힌 것 (V 만 있으면 V · V4 까지 있으면 V4)
        load: function (vid) { return call('worshipYtFormGet', [vid]); },
        save: function (vid, title, tags, baseAt) { return call('worshipYtFormSave', [vid, title, tags, baseAt]); }
      };
    }
    function setYt(s) { var id = s ? ytIdOf(s.link) : ''; if (ytBox && ytBtn.getAttribute('data-id') !== id) closeYt(); ytBtn.style.display = id ? '' : 'none'; ytBtn.setAttribute('data-id', id); if (!id) closeYt(); }
    /* V892 — 참고 음원: 허브 「녹음」 에서 구분 「참고 음원」 으로 올린 이 곡의 MP3 를 지금 악보 키(팀 키 · 내 −1 / +1)로 바꿔 재생.
       재생기(audio-shift.js)는 처음 누를 때만 불러옵니다 — 라이브 악보를 여는 속도는 그대로 */
    var refBtn = $('.pv-refbtn');
    function refOf(sg) {
      if (!sg) return null; var nt = normName(sg.title), best = null;
      (opts.recs || []).forEach(function (r) {
        if (!r || r.kind !== '참고' || !r.play) return; var nr = normName(r.title); if (!nt || !nr) return;
        var sc = nr === nt ? 3 : (nr.indexOf(nt) >= 0 || (nr.length >= 2 && nt.indexOf(nr) >= 0)) ? 2 : 0;
        if (sc && (!best || sc > best.sc)) best = { r: r, sc: sc };
      });
      return best ? best.r : null;
    }
    function setRef(sg) { if (refBtn) refBtn.style.display = refOf(sg) ? '' : 'none'; }
    function loadAS() {
      if (root.YNAudioShift) return Promise.resolve(root.YNAudioShift);
      if (S.asLoad) return S.asLoad;
      S.asLoad = new Promise(function (res, rej) {
        var cur = doc.querySelector('script[src*="/worship/practice.js"]'), qv = cur ? ((/\?.*$/.exec(cur.getAttribute('src') || '') || [''])[0]) : '';
        var sc = doc.createElement('script'); sc.src = '/worship/audio-shift.js' + qv; sc.async = true;
        sc.onload = function () { if (root.YNAudioShift) res(root.YNAudioShift); else { S.asLoad = null; rej(new Error('참고 음원 재생기를 불러오지 못했습니다.')); } };
        sc.onerror = function () { S.asLoad = null; rej(new Error('참고 음원 재생기를 불러오지 못했습니다 (인터넷 연결을 확인해 주세요).')); };
        doc.head.appendChild(sc);
      });
      return S.asLoad;
    }
    if (refBtn) refBtn.onclick = function () {
      var sg = songs[S.songIdx], r = refOf(sg); if (!r) return;
      if (S.compact) setDrawer(false);
      loadAS().then(function () { closeYt(); P.openAudioShift({ src: r.play, title: r.title }); }, function (e) { toast(e.message, true); });
    };
    ytBtn.onclick = function () {
      var id = ytBtn.getAttribute('data-id'); if (!id) return;
      if (ytBox) { closeYt(); return; }
      if (S.compact) setDrawer(false);                                                 // v9.16 — 폰: 서랍(⋯)에서 눌렀으면 서랍을 닫고 영상 창을 보여 줌
      try { root.YNAudioShift && root.YNAudioShift.closeDialog && root.YNAudioShift.closeDialog(); } catch (e) {}          // 키 바꿔 듣기 카드가 열려 있으면 닫음 (소리가 겹치지 않게)
      ytBox = doc.createElement('div'); ytBox.className = 'pv-yt'; ytBox.setAttribute('role', 'dialog');      // V859 — 떠 있는 창: 위 줄(제목)을 끌어 옮김 · 자리는 이 기기에 기억 ytBox.setAttribute('aria-label', '유튜브 참고 영상');
      ytBox.innerHTML = '<div class="pv-yth" data-drag title="끌어서 옮기기"><span class="pv-grip" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span><b>' + h((songs[S.songIdx] || {}).title || '참고 영상') + '</b><a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=' + id + '" title="유튜브에서 열기">↗</a><button type="button" aria-label="닫기">' + YI('close') + '</button></div><div class="pv-ytbody"></div>';
      ytBox.querySelector('.pv-yth button').onclick = closeYt;
      ytBox.style.right = 'auto'; ytBox.style.bottom = 'auto';
      if (P.floatWin) P.floatWin('yt', ytBox, function () { return S.compact ? { x: 0.5, y: 0 } : { x: 0.98, y: 0.9 }; }); else el.appendChild(ytBox);      // 2026-11 — 폰은 위쪽 (아래 막대와 겹치지 않게)
      ytBtn.classList.add('on'); ytBtn.setAttribute('aria-pressed', 'true');
      try { if (root.ResizeObserver && P.floatPlace) { var ytRo = new root.ResizeObserver(function () { if (ytBox) P.floatPlace('yt'); else ytRo.disconnect(); }); ytRo.observe(ytBox); } } catch (e) { /* 2026-11 — 영상 창이 커지면(송폼 구간 · 조절 칸) 화면 안으로 다시 맞춤 */ }
      var body = ytBox.querySelector('.pv-ytbody');
      if (!S.ksHub) { S.ksHub = []; P.on('keyshift', function () { S.ksHub.slice().forEach(function (f) { try { f(); } catch (e) { /* 무시 */ } }); }); }      // V897 — 유튜브 창의 「악보 키와 함께」
      var sheetKey = { get: function () { return P.keyShift(); }, set: function (n) { P.setKeyShift(n); }, on: function (f) { S.ksHub.push(f); return function () { var i = S.ksHub.indexOf(f); if (i >= 0) S.ksHub.splice(i, 1); }; } };
      if (root.YNYt) ytCtl = root.YNYt.open(body, { id: id, title: (songs[S.songIdx] || {}).title, ytApi: opts.ytApi, key: null, form: ytFormApi((songs[S.songIdx] || {}).form), sheetKey: sheetKey });        // V859 — "키 바꿔 연습" 은 뺌 (유튜브 소리는 키를 못 바꾸고, 모두 유튜브로 연습)        // 공식 IFrame API: 속도 · A-B 반복 · 연습 키(악보 코드 · 녹음 재생에만 반영)
      else body.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + id + '?rel=0&playsinline=1&autoplay=1" title="유튜브 참고 영상" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
    };

    /* ------------------------------------------------------------ 패널과 주고받는 통로 */
    var handlers = {};
    var P = {
      /* 곡 정보 BPM → 숫자. 「100-180」 · 「100~180」 · 「약 72」 처럼 적혀 있어도 첫 숫자 (30~300 밖이면 0) */
      bpmOf: function (s) { var v = s && typeof s === 'object' ? s.bpm : s, mm = /\d+(?:\.\d+)?/.exec(String(v == null ? '' : v)); var n = mm ? Math.round(+mm[0]) : 0; return n >= 30 && n <= 300 ? n : 0; },
      yt: function () { return ytCtl; }, cfgGet: cfgGet, cfgSet: cfgSet, cfgLayer: cfgLayer, canTeam: canTeam, saveSongInfo: saveSongInfo, songIdxOf: function (s) { return songs.indexOf(s); },
      el: el, opts: opts, songs: songs, sheets: sheets, tabs: [], toast: toast,
      on: function (n, fn) { (handlers[n] = handlers[n] || []).push(fn); return P; },
      emit: function (n, a, b) { (handlers[n] || []).slice().forEach(function (fn) { try { fn(a, b); } catch (e) { if (root.console) root.console.error('[practice:' + n + ']', e); } }); },
      song: function () { return songs[S.songIdx] || null; }, pageSong: function (pg) { return resolveSong(sheets[S.sheetIdx], pg == null ? S.page : pg); }, songIdx: function () { return S.songIdx; }, setSong: function (i) { setSong(i); },
      file: function () { return sheets[S.sheetIdx]; }, page: function () { return S.page; }, goPage: function (n) { goPage(n, true); }, setTool: function (t) { setTool(t); },
      pdf: function () { return S.doc && S.doc.pdf || null; }, canvas: function () { return pdfCv; },
      pageBox: function () { return box; }, pages: function () { return S.pages; },
      pageSize: function (pg) { return S.doc ? pageInfo(S.doc, pg).then(function (i) { return { w: i.w, h: i.h }; }) : Promise.reject(new Error('악보가 열려 있지 않습니다.')); },
      renderPageTo: function (cv, pg, scale) { return S.doc ? renderTo(cv, S.doc, pg, scale) : Promise.reject(new Error('악보가 열려 있지 않습니다.')); },
      lang: function () { return S.lang; }, setLang: function (l) { S.lang = l === 'ko' ? 'ko' : 'en'; ls('lang', S.lang); },
      cacheInfo: function () { return { pages: S.pcache.size, bytes: S.pcBytes, mine: Object.keys(S.mineCache).length }; },
      penTap: function () { return ls('pentap') !== '0'; },
      setEraseBack: function (v) { S.eraseBack = !!v; ls('eraseback', v ? '1' : '0'); }, eraseBack: function () { return S.eraseBack !== false; },
      setPenTap: function (on) { ls('pentap', on ? '1' : '0'); if (an.setPenTap) an.setPenTap(!!on); },
      penMode: function () { return (an.state && an.state().penMode) || 'auto'; },
      setPenModePref: function (v) { v = v === 'always' || v === 'off' ? v : 'auto'; ls('penmode', v); an.setPenMode(penModeFor(v)); },
      swapPenEraser: function () { return an.swapPenEraser ? an.swapPenEraser() : false; },
      formBadge: function () { return S.fbadge !== false; },
      setFormBadge: function (on) { S.fbadge = !!on; ls('fbadge', on ? '1' : '0'); updateFormBadge(); },
      wake: function () { return wakeCtl ? wakeCtl.state() : { wanted: false, mode: 'none', active: false }; },
      fit: function () { return S.fit; }, fullscreen: function () { return !!S.fs; }, setFullscreen: function (b) { setFs(b); },
      layout: function () { return S.layout; }, setLayout: function (l) { applyLayout(l, true); }, hand: function () { return S.hand; },
      setHand: function (hd) { S.hand = hd === 'left' ? 'left' : 'right'; ls('hand', S.hand); applyLayout(S.layout, false); },
      anno: function () { return an; }, rt: function () { return rt; }, canEdit: !!opts.canEdit, canLead: function () { return !!(rt && rt.me && rt.me.canLead); },
      isLeader: function () { return !!(rt && rt.isLeader); }, isClicker: function () { return !!(rt && rt.isClicker); }, showTab: function (id) { showTab(id); },
      getLayer: function () { return S.layer; }, getScope: function () { return S.scope; }, setLayer: function (l) { setLayer(l, true); }, setScope: function (s) { setScope(s); },
      recvCue: function (v) { if (v !== undefined) { S.recvCue = !!v; ls('recvcue', v ? '1' : '0'); } return S.recvCue; },
      sendCueOn: function (v) { if (v !== undefined) { S.sendCue = !!v; ls('sendcue', v ? '1' : '0'); } return S.sendCue; },
      cueIdFor: cueIdFor,
      /** 페이지 컨트롤 또는 클릭 컨트롤이면 팀 모두에게 큐를 보냅니다 (스위치가 켜져 있을 때 · 동기화를 끈 동안에는 보내지 않음) */
      broadcastCue: function (id) {
        if (!rt || !(rt.isLeader || rt.isClicker) || !S.sendCue || !rt.online || S.manual) return Promise.resolve(false);
        return rt.call('cue', { label: id, kind: 'cue' }).then(function () { return true; }, function (e) { toast('큐를 팀에 보내지 못했습니다: ' + e.message, true); return false; });
      },
      /** 동기화 끄기 (수동) — 켜 두면 남이 넘기는 페이지 · 바꾸는 BPM · 시작/멈춤 · 큐를 모두 무시하고, 내 것도 보내지 않습니다 */
      manual: function () { return S.manual; }, setManual: function (b) { setManual(b); },
      claimClick: function (force) { return claimClick(force); }, releaseClick: function () { return releaseClick(); },
      follow: function () { return S.follow; }, setFollow: function (b) { setFollow(b); }, followMetro: function () { return S.followM; }, setFollowMetro: function (b) { setFollowM(b); }, followNow: function () { followNow(); },
      flashCue: function (id) { return flashCue(id); }, flashForm: flashForm,
      claim: function (force) { return claim(force); }, release: function () { return release(); },
      exportPng: function () { return exportPng(); }, exportPdf: function (print) { return exportPdf(print); },
      callServer: opts.callServer, toAuthorsOnly: function (ids) { toAuthorsOnly(ids); }, saveNow: function () { flushMine(true); if (rt && rt.online) rt.call('anno:save', { file: sheets[S.sheetIdx].id, scope: 'song' }).catch(function () {}); if (rt && rt.online && S.room) rt.call('anno:save', { file: sheets[S.sheetIdx].id, scope: S.room }).catch(function () {}); },
      status: function () { return { conn: rt ? rt.state : 'unavailable', minePending: S.minePend, savedAt: S.savedAt, unsent: Object.keys(S.unsent).length }; }
    };
    /* 연습 키 이동 (Feature 2) — 곡마다 −3 ~ +3 반음, 이 기기에만 기억(팀에 보내지 않음). 화음 탭(harmony-ui.js)이 'keyshift' 를 듣고 악보 코드를 따라 바꾸며,
       유튜브 카드 · 키 바꿔 듣기 카드(audio-shift.js)가 같은 값을 씁니다. ensureTab: 탭을 화면에 띄우지 않고 (처음 한 번만) 만들어 둡니다. */
    function ksName() { var s = songs[S.songIdx]; return 'ks.' + (s ? normName(s.title) : '_'); }
    P.keyShift = function () { var v = parseInt(ls(ksName()), 10); return isFinite(v) ? clamp(v, -6, 6) : 0; };
    P.setKeyShift = function (n, later) {
      n = Math.round(+n); n = isFinite(n) ? clamp(n, -6, 6) : 0;
      if (n === P.keyShift()) return n;
      ls(ksName(), String(n));
      clearTimeout(S.ksEmitT); S.ksEmitT = 0;
      var fire = function () { S.ksEmitT = 0; if (S.dead) return; var v = P.keyShift(); if (v !== 0) P.ensureTab('harmony'); P.emit('keyshift', v, songs[S.songIdx] || null); };
      if (later) S.ksEmitT = setTimeout(fire, later); else fire();      // + / − 를 연달아 누르면 숫자만 바로 바꾸고, 코드 다시 그리기는 손을 멈춘 뒤 한 번
      return n;
    };
    P.ensureTab = function (id) { return ensureTab(id); };
    P.closeYt = function () { closeYt(); };
    P.ytFormApi = function (songForm) { return ytFormApi(songForm); };                                 // V896 — 참고 음원 재생기의 송폼 태그도 같은 저장소 (열쇠 au_<파일 ID>)
    P.openAudioShift = function (o) { return root.YNAudioShift && root.YNAudioShift.openDialog ? root.YNAudioShift.openDialog(P, o) : null; };
    P.on('song', function () { if (P.keyShift() !== 0) P.ensureTab('harmony'); });
    /* 키 −1 / +1 (위 막대 · 전체 화면 막대 · 폰은 메뉴 서랍) — 예배 중에도 바로: 곡마다 기억, 화음 모듈이 악보 코드를 새 키로 덧그립니다.
       예배 모드에서도 잠기지 않습니다. 가운데(지금 키)를 두 번 누르면 원래 키로. */
    function ksKey(base, n) {
      var HC = root.YNHarmony, k = null; try { k = HC && base ? HC.parseKey(base) : null; } catch (e) { k = null; }
      if (!k || !HC.KEY_CHOICES) return '';
      return HC.KEY_CHOICES[(((k.tonic + n) % 12) + 12) % 12] + (k.minor ? 'm' : '');
    }
    function ksText() {
      var s = songs[S.songIdx], n = P.keyShift(), base = s && s.key ? String(s.key).trim() : '', sg = n > 0 ? '+' + n : String(n).replace('-', '−');
      var to = ksKey(base, n);
      if (!n) return to ? 'Key ' + to : '원래 키';
      return to ? to + ' (' + sg + ')' : sg + ' 반음';
    }
    /** 위 막대용 짧은 표시 — 조 이름 + 옮긴 반음 (자리는 늘 같은 폭이라 눌러도 옆 단추가 밀리지 않음) */
    function ksShort() {
      var s = songs[S.songIdx], n = P.keyShift(), to = ksKey(s && s.key ? String(s.key).trim() : '', n), sg = n > 0 ? '+' + n : String(n).replace('-', '−');
      return '<b>' + h(to || (n ? sg : '키')) + '</b>' + (n && to ? '<i>' + sg + '</i>' : '');
    }
    function paintKs() {
      if (S.dead) return; var n = 0, t = '';
      try { n = P.keyShift(); t = ksText(); } catch (e) { t = 'Key'; }
      var sh = ''; try { sh = ksShort(); } catch (e) { sh = '<b>키</b>'; }
      el.querySelectorAll('.pv-kslbl').forEach(function (b) { b.setAttribute('data-full', t); b.setAttribute('aria-label', '지금 키 ' + t); if (b.__h !== sh) { b.innerHTML = sh; b.__h = sh; } b.classList.toggle('on', n !== 0); });
      el.querySelectorAll('[data-a="ks-down"]').forEach(function (b) { b.disabled = n <= -6; });
      el.querySelectorAll('[data-a="ks-up"]').forEach(function (b) { b.disabled = n >= 6; });
      var sg0 = songs[S.songIdx], tk = teamKs(sg0), dirty = !!sg0 && canTeam() && !!S.room && n !== tk;      // V890 — 팀 키와 다르면 「저장」
      el.querySelectorAll('[data-a="ks-save"]').forEach(function (b) { b.hidden = !dirty; b.textContent = n === 0 && tk ? '원래 키로 저장' : '저장'; });
      el.querySelectorAll('.pv-kslbl').forEach(function (b) { b.title = tk ? '팀 저장 키 ' + ksKeyOf(sg0, tk) + ' — 두 번 누르면 원래 키로' : '지금 키 — 두 번 누르면 원래 키로'; });
      ksSavePlace();
    }
    /** 위 막대의 「저장」은 자리를 차지하지 않게 키 묶음 바로 아래에 띄움 (나타나도 다른 단추가 밀리지 않아 + / − 를 연달아 누를 수 있음).
     *  폰(서랍)에서는 키 묶음 안 제자리. */
    function ksSavePlace() {
      try {
        var k = $('.pv-keyctl'), b = S.ksSaveBtn || (S.ksSaveBtn = el.querySelector('.pv-keyctl .pv-kssave'));
        if (!k || !b) return;
        var inTop = !!(k.closest && k.closest('.pv-top'));
        if (inTop && b.parentNode !== el) { el.appendChild(b); b.classList.add('pv-ksfloat'); }
        else if (!inTop && b.parentNode !== k) { k.appendChild(b); b.classList.remove('pv-ksfloat'); b.style.left = b.style.top = ''; }
        if (inTop && !b.hidden) { var r = k.getBoundingClientRect(), er = el.getBoundingClientRect(); b.style.top = Math.round(r.bottom - er.top + 6) + 'px'; b.style.left = Math.round(r.left - er.left + r.width / 2) + 'px'; }
      } catch (e) { /* 자리 잡기는 덤 */ }
    }
    root.addEventListener('resize', function () { if (!S.dead && S.ksSaveBtn && !S.ksSaveBtn.hidden) setTimeout(ksSavePlace, 80); });
    function ksStep(d) {
      var n0 = P.keyShift(), n = n0;
      try { n = P.setKeyShift(n0 + d, 260); } catch (e) { if (root.console) root.console.warn('[keyshift]', e); }
      paintKs();
      if (n === n0) { toast(d > 0 ? '+6 반음까지 올릴 수 있어요' : '−6 반음까지 내릴 수 있어요'); return; }
      clearTimeout(S.ksToastT);                                            // 연달아 누르는 동안은 알림 없이 숫자만 — 멈춘 뒤 한 번
      S.ksToastT = setTimeout(function () { if (!S.dead) toast(P.keyShift() === 0 ? '원래 키로 — 악보 코드 그대로' : '코드 ' + ksText() + ' 로 바꿔 그립니다', false, 1600); }, 450);
    }
    function ksReset() {
      if (!P.keyShift()) { toast('지금 원래 키입니다 — − / + 로 키를 바꿀 수 있어요'); return; }
      var now = Date.now();
      if (!(S.ksArm && now - S.ksArm < 2500)) { S.ksArm = now; toast('한 번 더 누르면 원래 키로 돌아갑니다', false, 2400); return; }
      S.ksArm = 0; ksStep(-P.keyShift());
    }
    /* V890 — 팀 키 저장: 팀장 · 인도자가 −1 / +1 로 바꾼 키를 「저장」하면 이 예배(방)의 그 곡 키로 저장되고 ('연습설정' 팀 층 · 종류 'ks'),
       팀 모두의 라이브 악보가 그 키로 코드를 바꿔 그립니다 (열려 있는 화면은 실시간). 각자 −1 / +1 로 더 바꾸면 그 기기에서만 바뀌고,
       팀 키가 다시 바뀌면 새 팀 키를 따릅니다 (kst.<곡> = 마지막으로 따른 팀 키). */
    function ksSongKey(sg) { return sg ? normName(sg.title).slice(0, 80) : ''; }
    function teamKsRaw(sg) { var nm = ksSongKey(sg); return nm && S.cfg ? S.cfg.team[ck('ks', nm)] : null; }
    function teamKs(sg) { var v = teamKsRaw(sg), n = v && Math.round(+v.n); return isFinite(n) ? clamp(n, -6, 6) : 0; }
    function ksKeyOf(sg, n) { var b = sg && sg.key ? String(sg.key).trim() : '', t = ksKey(b, n); return t || ((n > 0 ? '+' : '−') + Math.abs(n)); }
    function applyTeamKs(by) {
      var changed = null;
      songs.forEach(function (sg, i) {
        var nm = ksSongKey(sg); if (!nm) return;
        var want = teamKsRaw(sg) ? String(teamKs(sg)) : '', mark = ls('kst.' + nm) || '';
        if (want === mark) return;
        if (!want && !mark) return;
        ls('kst.' + nm, want);
        var n = want ? +want : 0;
        if (i === S.songIdx) { try { P.setKeyShift(n); } catch (e) { /* 그리기 실패는 다음 곡 열 때 */ } changed = { sg: sg, n: n }; }
        else ls('ks.' + nm, String(n));
      });
      paintKs();
      if (changed && by) toast(hon(by) + ' ' + (changed.n ? '이 곡 키를 ' + ksKeyOf(changed.sg, changed.n) + ' 로 저장했습니다 — 코드를 바꿔 그립니다' : '이 곡을 원래 키로 되돌렸습니다'), false, 2600);
    }
    function ksSave() {
      var sg = songs[S.songIdx]; if (!sg) return;
      if (!canTeam()) { toast('팀 키 저장은 팀장 · 인도자만 할 수 있어요 — 내 기기에서는 지금 키로 계속 보입니다'); return; }
      var nm = ksSongKey(sg), n = P.keyShift(), k = ck('ks', nm);
      cfgSend('team', 'ks', nm, n ? { n: n } : null, function (ok) {
        if (!ok || S.dead) return;
        if (n) S.cfg.team[k] = { n: n }; else delete S.cfg.team[k];
        ls('kst.' + nm, n ? String(n) : '');
        paintKs();
        toast(n ? '팀 키를 ' + ksKeyOf(sg, n) + ' 로 저장했습니다 — 팀 모두의 악보 코드가 바뀝니다' : '팀 키를 원래 키로 저장했습니다', false, 2600);
        try { var hz = P.ensureTab('harmony'); if (hz && hz.shareNow) hz.shareNow(); } catch (e) { /* 분석 공유는 덤 */ }
      });
    }
    P.on('cfg', function (m) { if (m && (m.kind === 'all' || m.kind === 'ks')) applyTeamKs(m.remote ? m.by : ''); });
    P.on('songs', function () { applyTeamKs(''); });
    P.on('song', paintKs); P.on('keyshift', function () { setTimeout(paintKs, 0); });
    setTimeout(paintKs, 0);
    S.room = opts.room || '';
    el.appendChild(minePanel); el.appendChild(songPanel); el.appendChild(linkPanel); paintSheetSel(); seedMine(); setTimeout(loadMine, 1500);              // v9.6 — 나만 보는 악보 목록 (내 것만) · v9.9 — 첫 악보 · 실시간 연결이 먼저 (서버가 이 일로 바쁘지 않게) · 2026-12-31 기억해 둔 목록은 바로. 보통은 첫 악보를 그린 직후에 부름
    var rt = null, an = null;

    /* ------------------------------------------------------------ 필기 엔진 연결 */
    function accentHex() { try { var v = root.getComputedStyle(el).getPropertyValue('--ak-on').trim(); return /^#[0-9a-f]{6}$/i.test(v) ? v : ''; } catch (e) { return ''; } }
    var YA = root.YNAnno;
    /* 2026-11 Ark — 고급스러운 잉크 색 15가지 + 형광펜용 부드러운 색 7가지 (서버는 어떤 #rrggbb 든 받음) */
    var ARK_INK = [['#1b1b1f', '잉크 검정'], ['#4a4e57', '흑연'], ['#8a8178', '웜 그레이'], ['#1f2f5c', '네이비'], ['#4c6a9c', '슬레이트 블루'], ['#14596a', '딥 틸'], ['#2f5d3a', '포레스트'], ['#6b7a2e', '올리브'],
      ['#c08a2b', '오커'], ['#c1603f', '테라코타'], ['#a63a2e', '브릭 레드'], ['#d23c3c', '크림슨'], ['#7a2135', '버건디'], ['#5e3a6e', '플럼'], ['#ffffff', '흰색 (수정액)']];
    var ARK_HL = [['#f4d84a', '버터'], ['#f8c59a', '살구'], ['#f5b5c6', '블러시'], ['#cdb8ee', '라벤더'], ['#a9d3f0', '스카이'], ['#a8e0b8', '민트'], ['#d9d4cb', '웜 그레이']];
    var ARK_NAME = {}; ARK_INK.concat(ARK_HL).forEach(function (x) { ARK_NAME[x[0]] = x[1]; });
    var INK = ARK_INK.map(function (x) { return x[0]; }), HLC = ARK_HL.map(function (x) { return x[0]; });
    if (!YA) { toast('필기 도구를 불러오지 못했습니다. 새로고침해 주세요.', true); }
    an = YA ? YA.create({
      host: box, canvas: annoCv, clipEl: stage, me: opts.me || '', canEdit: !!opts.canEdit, hlBlend: true, shapeSnap: true, accent: accentHex(), onHoldEmpty: function (m) { P.emit('holdempty', m); },      // v10 — 형광펜은 악보 글자 "밑에" (굿노트 방식)
      penKind: ls('pk') === 'f' ? 'f' : 'b',                                                           // 2026-11 — 볼펜 · 만년필 (이 기기에 기억)
      sawPen: ls('sawpen') === '1', onPenSeen: function () { ls('sawpen', '1'); },                    // 이 기기에서 펜슬을 한 번 쓴 적이 있으면 처음부터 손가락 필기를 막음 (손바닥 방지) — 필기 탭의 "펜 입력"에서 바꿀 수 있음
      onToolSwap: function (to, from, via) { swapTool(to, via); },
      onEraseDone: function () {                                                        // V844 — 펜슬로 지우고 떼면 원래 펜으로
        if (S.eraseBack === false || S.tool !== 'eraser' || !S.prevDraw) return;
        setTool(S.prevDraw, false, true); toast(S.prevDraw === 'hl' ? '형광펜으로 돌아왔습니다' : S.prevDraw === 'white' ? '흰 지우개로 돌아왔습니다' : '펜으로 돌아왔습니다', false, 900);
      },
      onHoldEraseEnd: function (back) { setTool(back === 'hl' ? 'hl' : 'pen', false, true); },      // V848 — 1초 눌러 쓴 지우개를 떼면 원래 도구로
      onAutoSelect: function () { setTool('select', true); toast('선택·이동 모드 — 다시 쓰려면 도구를 누르세요', false, 1400); },
      onAdd: function (layer, it) { annoSend(layer, it, 'add'); }, onDel: function (layer, id) { annoSend(layer, { id: id }, 'del'); },
      onClear: function (layer, ids, pg, all) { annoClear(layer, ids, pg, all); },
      onLive: function (m) { if (rt && rt.online && !(sheets[S.sheetIdx] && sheets[S.sheetIdx].mine)) rt.fire('anno:live', Object.assign({ file: sheets[S.sheetIdx].id }, m)); },
      onChange: function () { P.emit('annochange'); if (S.right && S.right.fid === fileId()) paintRightAnno(); try { acachePersist(); } catch (e) { /* 저장 못 해도 화면은 그대로 */ } },
      onMessage: function (t, bad) { toast(t, bad); },
      keepEditor: function (a) { return !!(a && (toolsEl.contains(a) || (drawerEl && drawerEl.contains(a)) || (TP && TP.pop && TP.pop.contains(a)))); },
      teamBlocked: function () {
        var blocked = !rt || rt.state === 'unavailable' || rt.state === 'denied';
        if (!blocked) return '';
        if (!S.layerUser) { S.layer = 'mine'; an.setLayer('mine'); renderTools(); toast('팀에 연결되어 있지 않아 이번에는 "나만 보기"로 씁니다.'); return ''; }       // 직접 고르지 않았다면 필기가 막히지 않도록 임시로 내 것으로
        return '팀 공유에 연결되어 있지 않습니다. "나만 보기"를 체크해서 쓰거나 새로고침해 주세요.';
      }
    }) : { setPenMode: function () {}, resize: function () {}, setPage: function () {}, closeEditor: function () {}, setItems: function () {}, items: function () { return []; }, setTool: function () {}, setLayer: function () {}, count: function () { return 0; }, drawPage: function () {}, remoteAdd: function () {}, remoteDel: function () {}, remoteClear: function () {}, remoteLive: function () {}, undo: function () {}, redo: function () {}, state: function () { return {}; }, destroy: function () {}, setVisible: function () {}, setPerms: function () {}, setColor: function () {}, setWidth: function () {}, setSymbol: function () {}, setSymSize: function () {}, setTextSize: function () {}, clearPage: function () { return 0; }, setHlColor: function () {}, setStraight: function () {} };

    try { if (an.setPenTap) an.setPenTap(ls('pentap') !== '0'); } catch (e) { /* 필기 도구가 없어도 화면은 계속 */ }
    function fileId() { return sheets[S.sheetIdx].id; }
    function scopeOfItem(it) { return S.scopeOf[it.id] || S.scopeKey; }
    function annoSend(layer, it, op) {
      var sc = op === 'add' ? (S.scopeOf[it.id] || S.scopeKey) : (S.scopeOf[it.id] || S.scopeKey);
      if (op === 'add') S.scopeOf[it.id] = sc;
      if (layer === 'mine') { if (op === 'add') { S.localMine[it.id] = 1; delete S.delMine[it.id]; } else { S.delMine[it.id] = 1; delete S.localMine[it.id]; } markMine(sc); if (op === 'del') delete S.scopeOf[it.id]; return; }
      if (onMineSheet()) return;                                                         // v9.13 — 나만 보는 악보는 팀으로 보내지 않음 (지킴 한 번 더)
      if (!rt || rt.state === 'unavailable' || rt.state === 'denied') return;
      var payload = op === 'add' ? { file: fileId(), scope: sc, item: it } : { file: fileId(), scope: sc, id: it.id };
      if (op === 'add') { S.unsent[it.id] = 1; S.recent[it.id] = Date.now(); delete S.delRecent[it.id]; } else { S.delRecent[it.id] = Date.now(); delete S.recent[it.id]; }      // 방금 쓴 · 지운 필기 기억 (아래 replaceScope — 늦게 도착한 옛 목록이 덮지 않게)
      rt.call(op === 'add' ? 'anno:add' : 'anno:del', payload, { queue: true }).then(function (r) {
        if (op === 'add' && r && !r.queued) delete S.unsent[it.id];
        if (op === 'del') delete S.scopeOf[it.id];
        P.emit('sync');
      }, function (e) {
        if (op === 'add') delete S.unsent[it.id];
        toast(e.code === 'perm' ? e.message : '팀 필기를 보내지 못했습니다: ' + e.message, true);
        if (op === 'add' && e.code) { an.remoteDel('team', it.id); }            // 서버가 거절한 항목은 화면에서도 뺍니다
      });
    }
    function annoClear(layer, ids, pg, all) {
      var scs = {}; ids.forEach(function (id) { scs[S.scopeOf[id] || S.scopeKey] = 1; });
      if (layer === 'mine') { Object.keys(scs).forEach(markMine); return; }
      if (!rt || rt.state === 'unavailable' || onMineSheet()) return;
      Object.keys(scs).forEach(function (sc) { rt.call('anno:clear', { file: fileId(), scope: sc, pg: pg, own: !all }, { queue: true }).catch(function (e) { toast('지우기를 팀에 보내지 못했습니다: ' + e.message, true); }); });
    }
    /* 나만 보기 필기 — 1.5초 모아서 서버(시트)에 저장 */
    function markMine(sc) { delete S.mineCache[fileId() + '|' + sc]; S.mineDirty[fileId() + '|' + sc] = 1; S.minePend = Object.keys(S.mineDirty).length; clearTimeout(S.mineT); S.mineT = setTimeout(function () { flushMine(); }, 1500); P.emit('sync'); }
    function flushMine(now) {
      clearTimeout(S.mineT); S.mineT = 0;
      var keys = Object.keys(S.mineDirty); if (!keys.length || !opts.callServer) { S.mineDirty = {}; S.minePend = 0; return; }
      var snapshot = an.items('mine');
      keys.forEach(function (k) {
        var parts = k.split('|'), file = parts[0], sc = parts[1];
        if (file !== fileId()) return;                       // 다른 악보로 이미 넘어갔다면 (loadSheet 가 먼저 저장하므로 드묾)
        if (!S.mineLoaded[k]) { S.mineT = setTimeout(function () { flushMine(); }, 3000); return; }   // 저장된 필기를 다 불러온 뒤에만 저장 (덮어쓰기 방지)
        var items = snapshot.filter(function (i) { return (S.scopeOf[i.id] || S.scopeKey) === sc; });
        delete S.mineDirty[k];
        if (isLocalId(file)) { S.localNote[k] = items; delete S.rAnno[file]; return; }                          // 아직 올리는 중인 내 악보 — 악보가 저장되면 필기도 함께
        opts.callServer('worshipAnnoSaveMine', [opts.token, file, sc, items], function () { if (!S.mineDirty[k]) mineCachePut(file, sc, items); S.savedAt = Date.now(); S.minePend = Object.keys(S.mineDirty).length; P.emit('sync'); },
          function (e) { S.mineDirty[k] = 1; S.minePend = Object.keys(S.mineDirty).length; toast('내 필기를 저장하지 못했습니다 (자동으로 다시 시도합니다): ' + ((e && e.message) || ''), true); clearTimeout(S.mineT); S.mineT = setTimeout(function () { flushMine(); }, 15000); P.emit('sync'); });
      });
      S.minePend = Object.keys(S.mineDirty).length;
    }
    function scopes() { return S.room ? ['song', S.room] : ['song']; }
    /** 한 범위(scope)의 항목으로 통째로 바꿈 — 아직 서버에 못 보낸 내 항목은 남깁니다 */
    function replaceScope(layer, sc, items) {
      var mineL = layer === 'mine';
      /* 안정화 — 와이파이가 깜빡여 팀 필기를 다시 받을 때, 서버 목록이 내가 방금(20초 안) 쓴 필기보다 먼저 만들어졌으면 방금 쓴 필기가 잠깐 사라졌다 돌아오던 문제:
         방금 쓴 필기는 목록에 없어도 남기고, 방금 지운 필기는 목록에 있어도 다시 살리지 않음 */
      var now = Date.now(), fresh = function (t) { return !!t && now - t < 20000; };
      var keep = an.items(layer).filter(function (i) { return (S.scopeOf[i.id] || S.scopeKey) !== sc || (mineL ? S.localMine[i.id] : (S.unsent[i.id] || fresh(S.recent[i.id]))); });
      if (mineL) items = (items || []).filter(function (i) { return !S.delMine[i.id]; });
      else items = (items || []).filter(function (i) { return !fresh(S.delRecent[i.id]); });
      (items || []).forEach(function (i) { S.scopeOf[i.id] = sc; });
      var ids = {}; keep.forEach(function (i) { ids[i.id] = 1; });
      an.setItems(layer, keep.concat((items || []).filter(function (i) { return !ids[i.id]; })));
    }
    /* 내 필기(나만 보기)는 나만 바꾸므로 잠깐(2분) 기억해 두고, 같은 악보로 다시 돌아오면 서버에 묻지 않습니다.
       내가 저장할 때마다 이 기억도 함께 최신으로 바꿉니다. 팀 필기는 실시간 서버(메모리)에서 바로 받으므로 기억하지 않습니다. */
    var MINE_TTL = 120000;
    S.mineCache = {};
    function mineCacheGet(file, sc) { var e = S.mineCache[file + '|' + sc]; return e && Date.now() - e.at < MINE_TTL ? e : null; }
    function mineCachePut(file, sc, items) { S.mineCache[file + '|' + sc] = { at: Date.now(), items: (items || []).slice() }; }
    /* ---- 필기를 이 기기에도 저장 (안정화) ----
       악보를 열 때마다 서버 응답(실시간 8초 · 시트 읽기)을 기다리는 동안, 또 오프라인일 때 필기가 비어 보이던 문제:
       마지막으로 받은 필기를 기기에 저장해 두었다가 악보를 열자마자 먼저 보여 주고, 서버 응답이 오면 최신으로 바꿉니다. (서버 응답을 받기 전에는 서버로 저장하지 않으므로 덮어쓸 위험 없음) */
    // 2026-12-19 — 기기 저장은 사람마다 따로 (한 기기를 여러 분이 쓰면 앞사람의 「나만 보기」 필기가 잠깐 보이던 문제) · 예전 공용 저장은 지움
    var ACACHE_KEY = 'yn.anno.cache.v2.' + (function (s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); })((opts.me || '') + '|' + (HUB ? 'hub' : (opts.token || '').slice(0, 24))), ACACHE_MAX = 40;
    try { root.localStorage.removeItem('yn.anno.cache.v1'); } catch (e) { /* 없음 */ }
    S.acApplied = {}; S.acT = 0;
    function acacheRead() { try { var o = JSON.parse(root.localStorage.getItem(ACACHE_KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { return {}; } }
    function acacheGet(file, sc) { var e = acacheRead()[file + '|' + sc]; return e && Array.isArray(e.team) && Array.isArray(e.mine) ? e : null; }
    function acacheWrite(all) {
      var keep = function (n) { var ks = Object.keys(all).sort(function (a, b) { return (all[b].at || 0) - (all[a].at || 0); }); ks.slice(n).forEach(function (k) { delete all[k]; }); };
      keep(ACACHE_MAX);
      try { root.localStorage.setItem(ACACHE_KEY, JSON.stringify(all)); } catch (e) { keep(8); try { root.localStorage.setItem(ACACHE_KEY, JSON.stringify(all)); } catch (e2) { /* 저장 공간이 없으면 그냥 건너뜀 */ } }
    }
    function acachePersist() {
      clearTimeout(S.acT);
      S.acT = setTimeout(function () {
        S.acT = 0; if (S.dead || !S.doc || !sheets[S.sheetIdx] || !an) return;
        if (onMineSheet() && isLocalId(fileId())) return;
        var file = fileId(), all = acacheRead(), now = Date.now(), dirty = false, mineSheet = onMineSheet();
        scopes().forEach(function (sc) {
          var k = file + '|' + sc, okT = !mineSheet && (S.teamFrom[sc] || S.acApplied[k]), okM = S.mineLoaded[k] || S.acApplied[k];
          if (!okT && !okM) return;                                                       // 아직 아무것도 못 받았으면 (빈 화면으로) 저장해 둔 것을 덮지 않음
          var e = all[k] || { team: [], mine: [] }, inSc = function (i) { return (S.scopeOf[i.id] || S.scopeKey) === sc; };
          if (okT) e.team = an.items('team').filter(inSc);
          if (okM) e.mine = an.items('mine').filter(inSc);
          e.at = now; all[k] = e; dirty = true;
        });
        if (dirty) acacheWrite(all);
      }, 800);
    }
    function loadAnno() {
      var id = ++S.annoId, file = fileId(); S.teamFrom = {}; S.scopeOf = {}; S.unsent = {}; S.recent = {}; S.delRecent = {}; S.localMine = {}; S.delMine = {};
      scopes().forEach(function (sc) { delete S.mineLoaded[file + '|' + sc]; });
      S.acApplied = {}; an.setItems('team', []); an.setItems('mine', []);
      var mineF0 = onMineSheet();
      scopes().forEach(function (sc) {                                                   // 기기에 저장해 둔 필기를 먼저 보여 줌 (서버 응답이 오면 최신으로 바뀜)
        var c = acacheGet(file, sc); if (!c) return;
        S.acApplied[file + '|' + sc] = 1;
        if (!mineF0) replaceScope('team', sc, c.team);
        replaceScope('mine', sc, c.mine);
      });
      var rtOn = !!(rt && rt.online), mineF = onMineSheet();                            // 실시간이 연결돼 있으면 팀 필기는 그쪽에서 받으므로 시트 읽기를 아낍니다
      if (opts.callServer) scopes().forEach(function (sc) { loadOne(id, file, sc, 0, rtOn || mineF); });
      if (!mineF) loadTeam(id, file);                                                    // v9.13 — 나만 보는 악보에는 팀 필기가 없음 (실시간으로 이 악보를 묻지도 않음)
    }
    function loadOne(id, file, sc, tries, mineOnly) {
      if (isLocalId(file)) { S.mineLoaded[file + '|' + sc] = true; replaceScope('mine', sc, S.localNote[file + '|' + sc] || []); return; }
      var hit = mineOnly ? mineCacheGet(file, sc) : null;
      if (hit) { S.mineLoaded[file + '|' + sc] = true; replaceScope('mine', sc, hit.items); return; }                 // 기억해 둔 내 필기 — 서버에 묻지 않음
      opts.callServer('worshipAnnoLoad', [opts.token, file, sc, !!mineOnly], function (r) {
        if (id !== S.annoId || !r) return;
        S.mineLoaded[file + '|' + sc] = true;
        mineCachePut(file, sc, r.mine || []);
        replaceScope('mine', sc, r.mine || []);
        if (Array.isArray(r.team) && S.teamFrom[sc] !== 'rt') { replaceScope('team', sc, r.team); S.teamFrom[sc] = 'http'; }
        if (r.me) an.setPerms(String(r.me), !!r.canEdit);
      }, function (e) {
        if (id !== S.annoId) return;
        if (tries < 4) { setTimeout(function () { if (id === S.annoId) loadOne(id, file, sc, tries + 1, mineOnly); }, 1500 * (tries + 1)); return; }                    // 안정화 — 첫 재시도를 4초 → 1.5초로
        if (S.acApplied[file + '|' + sc]) return;                                       // 기기에 저장해 둔 필기가 이미 보이는 중이면 알림 없이 (오프라인 등)
        toast('저장된 필기를 불러오지 못했습니다. 새로 쓴 "나만 보기" 필기는 불러오기가 끝난 뒤에 저장됩니다: ' + ((e && e.message) || ''), true);
      });
    }
    function retryMine() {                                                               // 오프라인 · 느린 망 때문에 아직 못 받은 "내 필기"를 연결이 돌아오면 다시 받음
      if (!S.doc || !opts.callServer || !sheets[S.sheetIdx]) return;
      var file = fileId(), mineF = onMineSheet();
      scopes().forEach(function (sc) { if (!S.mineLoaded[file + '|' + sc]) loadOne(S.annoId, file, sc, 0, mineF || !!(rt && rt.online)); });
    }
    try { root.addEventListener('online', function () { if (!S.dead) retryMine(); }); } catch (e) { /* 무시 */ }
    function loadTeam(id, file) {
      if (!rt || !rt.online) return;
      var tk = ++S.teamId;
      scopes().forEach(function (sc) {                                                   // 실시간 응답이 2.5초 안에 없으면 시트에서 먼저 받아 보여 줌 (예전엔 8초 뒤에야)
        setTimeout(function () {
          if (id !== S.annoId || tk !== S.teamId || S.dead || S.teamFrom[sc] || !opts.callServer || file !== fileId()) return;
          opts.callServer('worshipAnnoLoad', [opts.token, file, sc, false], function (r) {
            if (id !== S.annoId || S.dead || !r || !Array.isArray(r.team) || S.teamFrom[sc] || file !== fileId()) return;
            replaceScope('team', sc, r.team); S.teamFrom[sc] = 'http';
          }, function () { /* 실시간 응답을 계속 기다림 */ });
        }, 2500);
      });
                                                                    // 팀 필기를 거듭 요청하면 가장 마지막 응답만 반영 (먼저 보낸 느린 응답이 나중에 덮지 않게)
      scopes().forEach(function (sc) {
        rt.call('anno:load', { file: file, scope: sc }).then(function (r) { if (id !== S.annoId || tk !== S.teamId || file !== fileId()) return; S.teamFrom[sc] = 'rt'; replaceScope('team', sc, r.items || []); }, function (e) {
          if (id !== S.annoId) return;
          if (opts.callServer) opts.callServer('worshipAnnoLoad', [opts.token, file, sc, false], function (r) {          // 실시간 응답이 없으면 시트에서 팀 필기를 받아 대신함
            if (id !== S.annoId || !r || !Array.isArray(r.team) || S.teamFrom[sc]) return; replaceScope('team', sc, r.team); S.teamFrom[sc] = 'http';
          }, function () { toast('팀 필기를 불러오지 못했습니다: ' + e.message, true); });
          else toast('팀 필기를 불러오지 못했습니다: ' + e.message, true);
        });
      });
    }
    function setLayer(l, byUser) { S.layer = l === 'mine' ? 'mine' : 'team'; if (byUser) { S.layerUser = true; ls('layer', S.layer); } an.setLayer(onMineSheet() ? 'mine' : S.layer); if (byUser && S.layer === 'team' && onMineSheet()) toast('🔒 나만 보는 악보에는 내 필기만 쓸 수 있어요. 다른 악보에서는 팀 필기로 써요.', false, 3200); P.emit('layer', S.layer); renderTools(); }
    /* v9.13 — 나만 보는 악보(🔒)는 다른 사람에게 절대 보이지 않아야 하므로, 그 위의 필기는 언제나 "나만 보기"로 저장하고
       팀(실시간)으로는 아무것도 보내지 않습니다 — 악보 파일 ID 도 팀에 나가지 않음. 팀 필기 설정(S.layer)은 그대로 두었다가 다른 악보로 가면 되돌림 */
    function onMineSheet() { var f = sheets[S.sheetIdx]; return !!(f && f.mine); }
    function mineLayerSync(tell) {
      var m = onMineSheet(); an.setLayer(m ? 'mine' : S.layer);
      if (m && tell && S.layer === 'team' && !S.mineLayerTold) { S.mineLayerTold = true; toast('🔒 나만 보는 악보 — 여기 쓰는 필기는 나에게만 보여요.', false, 3000); }
    }
    function setScope(s) { S.scope = s === 'date' ? 'date' : 'song'; ls('scope', S.scope); P.emit('scope', S.scope); renderTools(); }
    /* scope 를 서버에 보낼 때: 'song' 그대로 / 'date' = 방(날짜) 키 */
    Object.defineProperty(S, 'scopeKey', { get: function () { return S.scope === 'date' && S.room ? S.room : 'song'; } });

    /* ------------------------------------------------------------ 실시간 · 리더-팔로워 */
    /* v6.9 — 페이지 컨트롤이 넘기면 곧바로 보냅니다 (예전: 120ms 기다린 뒤 보냄). 연달아 넘기거나 스크롤 · 확대할 때만 묶어서 보내고, 마지막 위치는 반드시 한 번 더 보냅니다 */
    function navPayload() { return { file: fileId(), page: S.page, song: S.songIdx, zoom: S.zoom, sy: scrollFrac() }; }
    function navSend() {
      if (!rt || !rt.isLeader || !S.follow) return;
      S.navLast = Date.now();
      rt.call('nav', navPayload()).catch(function (e) { if (e.code !== 'perm') toast('페이지 컨트롤 화면을 보내지 못했습니다: ' + e.message, true); });
    }
    function sendNav() {
      if (S.applying || !rt || !rt.isLeader || !S.follow) return;      // 페이지 동기화를 끈 동안에는 내 화면을 보내지 않음
      if (sheets[S.sheetIdx] && sheets[S.sheetIdx].mine) return;          // v9.6 — 나만 보는 악보는 팀에게 없으므로 넘기지 않음
      clearTimeout(S.navT); S.navT = 0;
      var gap = Date.now() - (S.navLast || 0);
      if (gap >= 80) { navSend(); return; }                            // 오랜만의 넘김 → 즉시
      S.navT = setTimeout(function () { S.navT = 0; navSend(); }, 80 - gap);   // 너무 잦으면 80ms 간격으로 묶음 (마지막 위치는 꼭 전달)
    }
    function applyNav(nav, force) {
      if (!nav || S.dead) return;
      if (rt && rt.isLeader) return;                                  // 리더 자신은 따라갈 대상이 없음
      if (!S.follow && !force) { S.pendingNav = nav; renderChips(); return; }
      /* 악기별 악보 (2026-12) — 같은 곡 안에서는 내 악기 악보를 보고 있으면 그대로 두고, 다음 곡으로 넘어갈 때만 따라감.
         컨트롤이 자기 악기 악보(내 목록엔 없음)를 열었으면 그 곡의 내 악보로 */
      var curF = sheets[S.sheetIdx];
      if (!force && curF && curF.ins && nav.song != null && nav.song === S.songIdx && nav.file !== curF.id) { S.pendingNav = null; renderChips(); return; }
      if (nav.file && nav.song >= 0 && songs[nav.song] && !sheets.some(function (s) { return s.id === nav.file; })) {
        if (nav.song === S.songIdx) { S.pendingNav = null; renderChips(); return; }
        var anN = pickAnalyze(), cN = anN && anN.chosen[nav.song];
        if (cN) nav = Object.assign({}, nav, { file: sheets[cN.idx].id, page: cN.page || 1, zoom: 1, sy: null });
      }
      S.pendingNav = null; S.applying = true;
      var done = function () { S.applying = false; renderChips(); };
      try {
        var idx = nav.file ? sheets.findIndex(function (s) { return s.id === nav.file; }) : S.sheetIdx;
        if (nav.file && idx < 0) { toast('페이지 컨트롤이 연 악보가 내 목록에 없습니다. (악보 목록을 새로고침해 보세요)', true); return done(); }
        if (nav.song != null && nav.song >= 0 && nav.song !== S.songIdx) setSong(nav.song, true);
        var z = nav.zoom > 0 ? nav.zoom : 1;
        var after = function () { if (Math.abs(z - S.zoom) > 0.01) { S.zoom = clamp(z, 0.4, 4); return renderPage(); } };
        var scrollTo = function () { if (nav.sy != null) { var sc = function () { var sh = stage.scrollHeight - stage.clientHeight; if (sh > 0) stage.scrollTop = sh * nav.sy; }; sc(); setTimeout(sc, 60); } };      // 즉시 맞추고, 그림이 붙은 뒤 한 번 더 확인
        if (idx !== S.sheetIdx || !S.doc) { loadSheet(idx, nav.page, false).then(function () { return after(); }).then(function () { scrollTo(); done(); }, done); }
        else { var same = nav.page === S.page; if (!same) goPage(nav.page, false); Promise.resolve(after()).then(function () { scrollTo(); done(); }, done); }
      } catch (e) { done(); }
    }
    /* ---- 따라가기 (페이지 · 클릭 독립) — 이 기기에 저장 + 서버(내 설정)에 저장 + 접속자 목록에 표시 ---- */
    /** 2026-11 Ark — 접속자 목록(「함께」 오늘 함께하는 팀)에 보일 내 상태: 따라가기 + 보고 있는 페이지 */
    function prefsNow() { return { page: S.follow, metro: S.followM, at: { pg: S.page, n: S.pages, s: S.songIdx, mine: !!(sheets[S.sheetIdx] && sheets[S.sheetIdx].mine) } }; }
    var atT = 0, atSig = '';
    function pushAt() { clearTimeout(atT); atT = setTimeout(function () { var a = prefsNow(), sig = a.at.pg + '/' + a.at.n + '/' + a.at.s; if (sig === atSig || !rt || !rt.online || S.dead) return; atSig = sig; rt.call('prefs', a).catch(function () { atSig = ''; }); }, 1500); }
    function pushPrefs() {
      S.prefTouched = true; clearTimeout(S.prefT);
      S.prefT = setTimeout(function () {
        var v = { page: S.follow, metro: S.followM };
        if (rt && rt.online) rt.call('prefs', prefsNow()).catch(function () {});
        cfgSend('mine', 'follow', 'sync', v);                          // 계정에 저장 → 다른 기기 · 다음 접속에서도 같은 상태
      }, 400);
    }
    function applyPrefs(v) {                                            // 서버에 저장된 내 상태를 불러올 때 (알림 없이)
      if (!v || S.prefTouched) return;
      var pg = v.page !== false;
      if (pg === S.follow) return;
      S.follow = pg; ls('fpage', pg ? '1' : '0');
      if (pg && rt && rt.nav && !rt.isLeader) applyNav(S.pendingNav || rt.nav, true);
      renderChips(); P.emit('follow', S.follow);
    }
    function setFollow(b, quiet) {
      b = !!b; if (S.follow === b && !quiet) return;
      var wasManual = S.manual;
      S.follow = b; ls('fpage', b ? '1' : '0');
      if (S.follow && S.pendingNav) applyNav(S.pendingNav, true);
      else if (S.follow && rt && rt.nav && !rt.isLeader) applyNav(rt.nav, true);
      else if (S.follow && rt && rt.isLeader) sendNav();
      renderChips(); P.emit('follow', S.follow); if (wasManual !== S.manual) P.emit('manual', S.manual);
      if (!quiet) { pushPrefs(); toast(b ? (rt && rt.isLeader ? '내 페이지 넘김을 팀에 보냅니다.' : '페이지 컨트롤 화면을 따라갑니다.') : (rt && rt.isLeader ? '페이지 동기화를 껐습니다. 내 페이지 넘김은 팀에 보내지 않습니다.' : '🔒 혼자 보기 — 남이 넘기는 페이지 · BPM · 콜아웃 · 곡 정보가 내 화면을 바꾸지 않아요.')); }
    }
    function setFollowM(b, quiet) {
      /* v6 에서 없앴던 클릭 따라가기를 2026-11 Ark 「함께 › 팀 클릭 같이 받기」 로 되살림 — 기기마다 직접 켜야만 (기본 꺼짐, 'fmetro2') */
      b = !!b; if (S.followM === b && !quiet) return;
      var wasManual = S.manual;
      S.followM = b; ls('fmetro2', b ? '1' : '0');
      renderChips(); P.emit('followm', b); if (wasManual !== S.manual) P.emit('manual', S.manual);
      if (!quiet) { pushPrefs(); toast(b ? (rt && rt.isClicker ? '내 클릭 조작을 팀에 보냅니다.' : '클릭 컨트롤의 클릭을 따라갑니다.') : (rt && rt.isClicker ? '클릭 동기화를 껐습니다. 내 조작은 팀에 보내지 않습니다.' : '클릭 따라가기를 껐습니다. 내 클릭은 내가 직접 조절합니다.')); }
    }
    /** 예전 "동기화 끄기 (수동)" = 두 스위치를 함께 끄기/켜기 */
    function setManual(b) {
      b = !!b; if (S.manual === b) return;
      var m0 = S.followM; S.follow = !b; ls('fpage', b ? '0' : '1');
      if (!b) {                                                           // 다시 켜면 지금 상태로 바로 맞춥니다
        if (rt && !rt.isLeader) { var n = S.pendingNav || rt.nav; if (n) applyNav(n, true); }
        else if (rt && rt.isLeader) sendNav();
      }
      renderChips(); P.emit('follow', S.follow); if (m0 !== S.followM) P.emit('followm', S.followM); P.emit('manual', b); pushPrefs();
      toast(b ? '🔒 혼자 보기 — 남이 넘기는 페이지 · BPM · 콜아웃 · 곡 정보가 내 화면을 바꾸지 않아요.' : '함께 보기 — 팀과 같은 화면으로 맞춥니다.', false, 2600);
    }
    function followNow() { var n = S.pendingNav || (rt && rt.nav); if (n) applyNav(n, true); else toast('페이지 컨트롤이 아직 화면을 넘기지 않았습니다.'); }
    function claim(force) {
      if (!rt) return Promise.reject(new Error('실시간 연결이 없습니다.'));
      return rt.claim(force).then(function () { toast('페이지 컨트롤이 되었습니다. 지금부터 넘기는 화면을 팀이 따라옵니다.'); sendNav(); renderChips(); }, function (e) {
        toast(e.code === 'taken' ? e.message + ' 넘겨받으려면 "넘겨받기"를 누르세요.' : e.message, true); throw e;
      });
    }
    function release() { return rt ? rt.release().then(function () { toast('페이지 컨트롤을 내려놓았습니다.'); renderChips(); }, function (e) { toast(e.message, true); }) : Promise.resolve(); }
    function claimClick(force) {
      if (!rt) return Promise.reject(new Error('실시간 연결이 없습니다.'));
      return rt.claimClick(force).then(function () { toast('클릭 컨트롤이 되었습니다. 지금부터 누르는 시작 · 멈춤 · BPM 을 팀 모두의 클릭이 따라옵니다.'); renderChips(); P.emit('clicker'); }, function (e) {
        toast(e.code === 'taken' ? e.message + ' 넘겨받으려면 "넘겨받기"를 누르세요.' : e.message, true); throw e;
      });
    }
    function releaseClick() { return rt ? rt.releaseClick().then(function () { toast('클릭 컨트롤을 내려놓았습니다.'); renderChips(); P.emit('clicker'); }, function (e) { toast(e.message, true); }) : Promise.resolve(); }

    /* ---- 맨 위 "실시간" 눌렀을 때 메뉴 — 페이지 리드하기 · 내려놓기 · 따라가기 · 큐 보내기/받기 ---- */
    var rtPop = $('.pv-rtpop');
    function rtPaint() {
      var st = rt ? rt.state : 'unavailable', on = st === 'online', lead = on ? rt.leader : null, mine = on && rt.isLeader, can = !!(rt && rt.me && rt.me.canLead);
      var t = { online: '● 실시간 연결됨 — ' + (rt ? rt.peers.length : 0) + '명 접속 중', connecting: '○ 연결하는 중…', offline: '○ 연결이 끊겼습니다 (자동으로 다시 연결)', unavailable: '○ 혼자 보기 — 실시간을 쓸 수 없습니다', denied: '✕ 이 예배에 접속할 권한이 없습니다', idle: '○ 준비 중' }[st] || st;
      var x = '<div class="pv-rt-st ' + st + '">' + h(t) + '</div>';
      if (on) {
        x += '<div class="pv-rt-sec"><b>' + YI('page') + ' 페이지 리드</b><small>' + (mine ? '내가 넘기는 악보 · 페이지 · 확대를 따라가기를 켠 사람들이 그대로 따라옵니다.' : lead ? h(hon(lead)) + ' 리드 중입니다.' : '아직 리드하는 사람이 없습니다.') + '</small>' +
          (can ? (mine ? '<button type="button" class="pv-btn2" data-r="release">리드 내려놓기</button>' : lead ? '<button type="button" class="pv-btn2 warn" data-r="force">리드 넘겨받기</button>' : '<button type="button" class="pv-btn2 primary" data-r="claim">📄 내가 페이지 리드하기</button>') : '<small>팀장 · 인도자만 리드할 수 있습니다.</small>') + '</div>';
        x += '<div class="pv-rt-sec pv-solo' + (S.manual ? ' on' : '') + '"><label class="pv-chk"><input type="checkbox" data-r="solo"' + (S.manual ? ' checked' : '') + '> <b>🔒 혼자 보기 — 남의 정보 안 받기</b></label><small>켜면 다른 사람이 넘기는 페이지 · 바꾸는 BPM · 콜아웃 깜빡임 · 곡 정보 · 페이지↔곡 연결이 내 화면을 바꾸지 않아요.' + (mine ? ' 내 넘김도 팀에 보내지 않아요.' : '') + ' (팀 필기는 그대로 보여요)</small>' +
          (!S.follow && lead && !mine ? '<button type="button" class="pv-btn2" data-r="now">리드 화면으로 한 번만 가기</button>' : '') + '</div>';
        x += '<div class="pv-rt-sec"><label class="pv-chk"><input type="checkbox" data-r="send"' + (S.sendCue ? ' checked' : '') + '> 리드일 때 콜아웃을 팀에 보내기</label><label class="pv-chk"><input type="checkbox" data-r="recv"' + (S.recvCue ? ' checked' : '') + '> 리드의 콜아웃 받기</label></div>';
      }
      rtPop.innerHTML = x;
    }
    function rtOpen(open) {
      open = !!open; rtPop.hidden = !open; $('.pv-conn').setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open) return; var wp = $('.pv-wifipop'); if (wp) wp.hidden = true; rtPaint();
      var cr = $('.pv-conn').getBoundingClientRect(), er = el.getBoundingClientRect(), w = Math.min(320, er.width - 16);
      rtPop.style.width = w + 'px'; rtPop.style.top = Math.round(cr.bottom - er.top + 6) + 'px'; rtPop.style.left = Math.round(Math.max(8, Math.min(er.width - w - 8, cr.left - er.left))) + 'px';
    }
    rtPop.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-r]') : null; if (!b) return; var a = b.getAttribute('data-r');
      if (a === 'claim') claim(false).catch(function () {}); else if (a === 'force') { if (root.confirm('지금 페이지 리드를 넘겨받을까요?')) claim(true).catch(function () {}); }
      else if (a === 'release') release(); else if (a === 'now') followNow();
    });
    rtPop.addEventListener('change', function (e) {
      var t = e.target, a = t.getAttribute && t.getAttribute('data-r');
      if (a === 'follow') setFollow(t.checked); else if (a === 'solo') setManual(t.checked); else if (a === 'send') { S.sendCue = !!t.checked; ls('sendcue', t.checked ? '1' : '0'); } else if (a === 'recv') { S.recvCue = !!t.checked; ls('recvcue', t.checked ? '1' : '0'); }
      rtPaint();
    });
    function rtOutside(e) { if (rtPop.hidden) return; var tg = e.target; if (tg && tg.closest && (tg.closest('.pv-rtpop') || tg.closest('.pv-conn'))) return; rtOpen(false); }
    doc.addEventListener('pointerdown', rtOutside, true);      // (닫을 때 떼기는 아래 doc.removeEventListener 와 함께)

    /* ---- "실시간" 칩을 길게 누르면 — 교회 와이파이 QR (숨은 기능, 방송팀이 현장에서 씀) ---- */
    (function () {
      var WIFI_SSID = 'youngnaktech', WIFI_PASS = 'cjdsusqn';
      var connBtn = $('.pv-conn'), wifiPop = $('.pv-wifipop'), wifiDrawn = false, pressT = 0, longed = false;
      function wifiPaint() {
        if (wifiDrawn) return; wifiDrawn = true;
        var esc = function (s) { return String(s).replace(/([\\;,:"])/g, '\\$1'); };
        var payload = 'WIFI:T:WPA;S:' + esc(WIFI_SSID) + ';P:' + esc(WIFI_PASS) + ';;';
        var svg = '';
        try { var qr = qrcode(0, 'M'); qr.addData(payload); qr.make(); svg = qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); } catch (e) {}
        wifiPop.innerHTML = '<div class="pv-rt-sec"><b>교회 와이파이</b><small>카메라로 QR을 찍으면 자동으로 접속됩니다.</small></div>' +
          '<div class="pv-wifiqr">' + svg + '</div>';
      }
      function wifiOpen(open) {
        open = !!open; wifiPop.hidden = !open;
        if (!open) return;
        rtPop.hidden = true; wifiPaint();
        var cr = connBtn.getBoundingClientRect(), er = el.getBoundingClientRect(), w = Math.min(280, er.width - 16);
        wifiPop.style.width = w + 'px'; wifiPop.style.top = Math.round(cr.bottom - er.top + 6) + 'px'; wifiPop.style.left = Math.round(Math.max(8, Math.min(er.width - w - 8, cr.left - er.left))) + 'px';
      }
      function wifiOutside(e) { if (wifiPop.hidden) return; var tg = e.target; if (tg && tg.closest && (tg.closest('.pv-wifipop') || tg.closest('.pv-conn'))) return; wifiOpen(false); }
      doc.addEventListener('pointerdown', wifiOutside, true);
      connBtn.addEventListener('pointerdown', function () { longed = false; clearTimeout(pressT); pressT = setTimeout(function () { longed = true; wifiOpen(wifiPop.hidden); }, 550); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) { connBtn.addEventListener(k, function () { clearTimeout(pressT); }); });
      connBtn.addEventListener('click', function (e) { if (longed) { longed = false; e.stopPropagation(); e.preventDefault(); } });
    })();

    function renderChips() {
      var conn = $('.pv-conn'), lead = $('.pv-lead'), fol = $('.pv-follow'), clk = $('.pv-click'), folm = $('.pv-followm');
      var st = rt ? rt.state : 'unavailable';
      var label = { idle: '연결 전', connecting: '연결 중…', online: '실시간 연결됨', offline: '연결 끊김 — 다시 연결 중', unavailable: '혼자 보기 (실시간 없음)', denied: '연결 거부됨' }[st] || st;
      /* v9.16 — 알약 글자: 넓은 화면은 전체 글자(.pv-lf), 좁으면 짧게(.pv-ls) — 둘 다 넣어 두고 CSS 로 고름 (글자가 줄바꿈 · 겹치지 않게) */
      var pend = rt ? rt.pending() : 0;
      conn.innerHTML = '<i class="pv-dot" aria-hidden="true"></i>' + chipTx({ online: '실시간', connecting: '연결 중', offline: '끊김', unavailable: '혼자', denied: '✕ 거부', idle: '' }[st] || '', '') + (pend ? chipTx(' · 대기 ' + pend, ' ' + pend) : '');
      conn.className = 'pv-chip pv-conn ' + st; conn.title = label + (rt && rt.error && st !== 'online' ? ' — ' + rt.error : ''); conn.setAttribute('aria-label', label);
      var peers = rt ? rt.peers.length : 0;
      if (st === 'online') {
        var ln = rt.leader; lead.style.display = (rt.isLeader || ln) ? '' : 'none';     // v6 — 컨트롤이 없으면 칩을 숨겨 위 막대를 짧게 ("함께" 탭에서 맡기)
        lead.innerHTML = rt.isLeader ? I('page') + chipTx('내가 페이지 컨트롤', '나') : ln ? I('page') + chipTx(h(ln), h(String(ln).slice(0, 3))) : '페이지 컨트롤 없음'; lead.className = 'pv-chip pv-lead' + (rt.isLeader ? ' me' : ln ? ' has' : '');
        lead.title = peers + '명 접속 중 — 눌러서 페이지 컨트롤 · 클릭 컨트롤 · 동기화 설정 열기';
        var cn = rt.clicker;
        clk.style.display = 'none'; clk.innerHTML = rt.isClicker ? I('metronome') + '내가 클릭 컨트롤' : cn ? I('metronome') + h(cn) : '클릭 컨트롤 없음'; clk.className = 'pv-chip pv-click' + (rt.isClicker ? ' me' : cn ? ' has' : '');
        clk.title = '클릭을 조절하는 사람 — 눌러서 설정 열기';
      } else { lead.style.display = 'none'; clk.style.display = 'none'; }
      if (st === 'online' && S.manual && !(rt.leader && !rt.isLeader)) {      // v6 — 수동 = 페이지 따라가기 끔. 컨트롤이 있으면 아래에서 "컨트롤 N페이지" 안내
        fol.style.display = ''; fol.className = 'pv-chip pv-follow off manual'; fol.innerHTML = chipTx(I('lock') + ' 혼자 보기', I('lock') + ' 혼자'); fol.setAttribute('aria-pressed', 'false');
        fol.title = '남의 페이지 · BPM · 콜아웃을 받지 않는 중 — 눌러서 다시 함께 보기';
      } else if (st === 'online' && rt.leader && !rt.isLeader) {
        fol.style.display = ''; fol.className = 'pv-chip pv-follow ' + (S.follow ? 'on' : 'off'); fol.title = '페이지 컨트롤 화면 따라가기 켜기/끄기';
        var behind = !S.follow && S.pendingNav && (S.pendingNav.page !== S.page || S.pendingNav.file !== fileId());
        fol.innerHTML = S.follow ? chipTx('따라가는 중', '따라감') : (behind ? chipTx(I('lock') + ' 혼자 보기 · 컨트롤 ' + S.pendingNav.page + '페이지', I('lock') + ' ' + S.pendingNav.page + '페이지') : chipTx(I('lock') + ' 혼자 보기', I('lock') + ' 혼자'));
        fol.setAttribute('aria-pressed', S.follow ? 'true' : 'false');
      } else if (st === 'online') {                                       // 컨트롤이 없거나 내가 컨트롤 — 눌러서 「혼자 보기」 켜기
        fol.style.display = ''; fol.className = 'pv-chip pv-follow on together'; fol.innerHTML = chipTx('함께 보기', '함께'); fol.setAttribute('aria-pressed', 'true');
        fol.title = '지금은 팀과 함께 보는 중 — 눌러서 「혼자 보기」(남의 정보 안 받기)';
      } else fol.style.display = 'none';
      if (folm) {                                                         // v6 — 클릭 따라가기 칩은 없앰
        if (false) {
          folm.style.display = ''; folm.className = 'pv-chip pv-followm ' + (S.followM ? 'on' : 'off'); folm.innerHTML = YI('metronome') + (S.followM ? ' 클릭 따라감' : ' 클릭 따라가기 꺼짐');
          folm.title = '클릭 컨트롤의 클릭 따라가기 켜기/끄기'; folm.setAttribute('aria-pressed', S.followM ? 'true' : 'false');
        } else folm.style.display = 'none';
      }
      P.emit('conn', st); if (!rtPop.hidden) rtPaint();
      var csig = conn.className + '|' + lead.style.display + lead.textContent + '|' + fol.style.display + fol.textContent;      // 알약 폭이 바뀌었으면 막대를 다시 잼
      if (csig !== S.chipSig) { S.chipSig = csig; if (!S.compact && typeof fitSoon === 'function') fitSoon(); }
    }
    function chipTx(full, short) { return '<span class="pv-lf">' + full + '</span>' + (short ? '<span class="pv-ls">' + short + '</span>' : ''); }
    function connect() {
      if (opts.realtime === false || !root.YNRT || !S.room) { renderChips(); return; }
      rt = root.YNRT.create({ token: opts.token, room: S.room, io: opts.io });
      ['state', 'peers', 'leader', 'clicker', 'outbox'].forEach(function (n) { rt.on(n, function () { renderChips(); P.emit(n); }); });
      rt.on('joined', function (r) {
        renderChips(); P.emit('joined', r);
        /* 와이파이가 잠깐 끊겼다 다시 붙으면 서버는 컨트롤을 비웁니다 — 내가 맡고 있었고 그 사이 아무도 안 가져갔으면 조용히 다시 맡습니다
           (그대로 두면 "아무도 리드 안 함" 상태가 되어 다른 기기 설정이 퍼질 수 있었음) */
        if (S.hadLead && !r.leader) rt.claim(false).then(function () { sendNav(); renderChips(); }, function () { S.hadLead = false; });
        if (S.hadClick && !r.clicker) rt.claimClick(false).then(function () { renderChips(); P.emit('clicker'); }, function () { S.hadClick = false; });
        rt.call('prefs', prefsNow()).catch(function () {});      // 접속자 목록에 내 따라가기 상태 표시 (2026-11 — 보고 있는 페이지도)
        if (r.you) an.setPerms(r.you.name, r.you.canEdit);
        if (S.doc) { loadTeam(S.annoId, fileId()); retryMine(); }                                  // 안정화 — annoId 를 올리면 아직 오는 중인 "내 필기" 불러오기 응답이 버려져 내 필기가 통째로 안 보이던 문제
        /* 라이브 악보는 처음 열 때 항상 1번 곡부터 — 방에 남은 마지막 위치(지난 연습의 결단찬양 등)로 끌려가지 않음. 컨트롤이 다음에 넘기면 그때부터 따라갑니다.
           와이파이가 끊겼다 다시 붙은 경우(두 번째 joined 부터)에만, 지금 컨트롤이 있고 최근 위치일 때 다시 맞춥니다 */
        var firstJoin = !S.joinedOnce; S.joinedOnce = true;
        if (!firstJoin && r.nav && r.leader && !rt.isLeader && !(r.serverTime && r.nav.t && r.serverTime - r.nav.t > 30 * 60 * 1000)) applyNav(r.nav, false);
        if (r.metro) P.emit('metro', r.metro);
      });
      rt.on('metro', function (m) { P.emit('metro', m); });
      rt.on('nav', function (n) { applyNav(n, false); });
      rt.on('leader', function (m) { if (m && m.reason !== 'left') S.hadLead = !!(m.name && rt.me && m.name === rt.me.name);
        if (rt.isLeader) sendNav();
        else if (m && m.name && m.reason === 'takeover') toast(hon(m.name) + ' 페이지 컨트롤을 넘겨받았습니다.');
        else if (m && !m.name && m.reason === 'left') toast('페이지 컨트롤이 나갔습니다.');
        renderChips();
      });
      rt.on('sent', function (m) { if (m.name === 'anno:add' && m.payload && m.payload.item) { delete S.unsent[m.payload.item.id]; P.emit('sync'); } });
      rt.on('rejected', function (r) {
        var m = r.msg; if (m.name === 'anno:add' && m.payload && m.payload.item) { delete S.unsent[m.payload.item.id]; an.remoteDel('team', m.payload.item.id); }
        toast('보내지 못한 필기가 있습니다: ' + r.error.message, true); P.emit('sync');
      });
      rt.on('clicker', function (m) { if (m && m.reason !== 'left') S.hadClick = !!(m.name && rt.me && m.name === rt.me.name);
        if (m && m.name && m.reason === 'takeover' && !rt.isClicker) toast(hon(m.name) + ' 클릭 컨트롤을 넘겨받았습니다.');
        else if (m && !m.name && m.reason === 'left') toast('클릭 컨트롤이 나갔습니다.');
      });
      rt.on('cue', function (c) { P.emit('cue', c); });
      rt.on('lead', function (st) { P.emit('lead', st); });                          // V842 — 리드의 BPM · 송폼 위치 (화면만)
      rt.on('cfg', onRemoteCfg);
      rt.on('bpm:note', function (m) { if (m) P.emit('bpmnote', m); });
      rt.on('song', function (m) { if (m && m.cid !== S.cid) applySongPatch(m.kind, m.seq, m.patch, m.by, true, m.title); });
      rt.on('songs:changed', function () { refetchSongs(); });
      rt.on('state', function (st) { if (st === 'online' && S.cfgLoaded && S.wasOffline) { loadCfg(); refetchSongs(); } S.wasOffline = st === 'offline'; });      // v9.13 — 끊긴 동안 올라온 · 바뀐 악보도 다시 받아 옴
      rt.on('anno:add', function (m) { if (m.file !== fileId() || scopes().indexOf(m.scope) < 0) return; S.scopeOf[m.item.id] = m.scope; an.remoteAdd('team', m.item); });
      rt.on('anno:del', function (m) { if (m.file === fileId()) an.remoteDel('team', m.id); });
      rt.on('anno:clear', function (m) { if (m.file === fileId()) an.remoteClear('team', m.ids); });
      rt.on('anno:live', function (m) { if (m.file === fileId()) an.remoteLive(m); });
      rt.on('anno:saved', function (m) { if (m.ok) S.savedAt = m.at; else toast('팀 필기 자동 저장에 실패했습니다. 잠시 후 다시 시도합니다.', true); P.emit('sync'); });
      rt.connect(); renderChips();
    }

    /* ------------------------------------------------------------ 도구 막대 */
    var SIZES = { pen: [0.0018, 0.003, 0.0055], hl: [0.012, 0.02, 0.032], white: [0.01, 0.02, 0.036], text: [0.018, 0.024, 0.034], sym: [0.022, 0.032, 0.05], fbox: [0.02, 0.028, 0.04] };
    /* V844 — 펜 · 형광펜 굵기 3칸을 각자 원하는 굵기로: 이미 고른 칸을 한 번 더 누르면 조절 막대가 나오고, 바꾼 굵기는 그 칸에 이 기기에 저장됩니다 */
    var SZ_RANGE = { pen: [0.0004, 0.016], hl: [0.003, 0.06], white: [0.004, 0.06] };
    /* v10 — 색 · 굵기 창의 굵기 단추 (아주 가는 펜부터) */
    var W_PRESETS = { pen: [0.0006, 0.0012, 0.002, 0.003, 0.0045, 0.007], hl: [0.006, 0.01, 0.016, 0.024, 0.036], white: [0.006, 0.012, 0.02, 0.032, 0.048] };
    var W_NAMES = { pen: ['아주 가늘게', '가늘게', '조금 가늘게', '보통', '굵게', '아주 굵게'], hl: ['가늘게', '조금 가늘게', '보통', '굵게', '아주 굵게'], white: ['가늘게', '조금 가늘게', '보통', '굵게', '아주 굵게'] };
    function slotSizes(k) { var d = SIZES[k].slice(); if (!SZ_RANGE[k]) return d; try { var v = JSON.parse(ls('sz.' + k) || 'null'); if (Array.isArray(v)) for (var i = 0; i < 3; i++) if (+v[i] >= SZ_RANGE[k][0] && +v[i] <= SZ_RANGE[k][1]) d[i] = +v[i]; } catch (e) { /* 기본값 */ } return d; }
    function slotSave(k, i, v) { var a = slotSizes(k); a[i] = v; ls('sz.' + k, JSON.stringify(a)); }
    function slotDot(k, v, i) { if (k === 'white') return Math.max(4, Math.min(20, Math.round(v * 420))); if (k === 'pen') return Math.max(2, Math.min(18, Math.round(v * 1500))); if (k === 'hl') return Math.max(3, Math.min(20, Math.round(v * 380))); return 4 + i * 4; }
    S.szEdit = -1; S.eraseBack = ls('eraseback') !== '0';
    S.tool = 'none'; S.sizeIdx = 1; S.symOpen = false; S.fboxTag = (YA && ls('fbtag') && /^[A-Za-z0-9\u3131-\uD7A3()]{1,8}$/.test(ls('fbtag'))) ? ls('fbtag') : 'V';
    function sizeKey() { return S.tool === 'fbox' ? 'fbox' : S.tool === 'hl' ? 'hl' : S.tool === 'white' ? 'white' : S.tool === 'text' || S.tool === 'chord' ? 'text' : S.tool === 'sym' ? 'sym' : 'pen'; }
    S.fsz = {}; S.font = ls('font') && YA && YA.FONTS[ls('font')] ? ls('font') : 'sans';
    /* V865 — 마지막에 쓰던 색 · 굵기를 기억 (도구마다, 이 기기) */
    S.sizeOf = {};
    (function () {
      var m = {}; try { m = JSON.parse(ls('toolmemo') || '{}') || {}; } catch (e) { m = {}; }
      var okc = function (c) { return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c : null; };
      if (okc(m.pen)) S.penSel = m.pen; if (okc(m.hl)) S.hlSel = m.hl;
      if (m.tc && typeof m.tc === 'object') { S.toolCol = {}; ['chord', 'fbox'].forEach(function (k) { if (okc(m.tc[k])) S.toolCol[k] = m.tc[k]; }); }
      if (m.sz && typeof m.sz === 'object') Object.keys(m.sz).forEach(function (k) { var v = +m.sz[k]; if (v === 0 || v === 1 || v === 2) S.sizeOf[k] = v; });
      if (m.fsz && typeof m.fsz === 'object') Object.keys(m.fsz).forEach(function (k) { var v = +m.fsz[k]; if (v > 0 && v < 0.2) S.fsz[k] = v; });
    })();
    function memoSave() { try { ls('toolmemo', JSON.stringify({ pen: S.penSel || '', hl: S.hlSel || '', tc: S.toolCol || {}, sz: S.sizeOf, fsz: S.fsz })); } catch (e) { /* 저장이 막힌 브라우저 */ } }
    function applySize() {
      var v = S.fsz[sizeKey()] || slotSizes(sizeKey())[S.sizeIdx];
      if (S.tool === 'pen' || S.tool === 'hl' || S.tool === 'white') an.setWidth(v); else if (S.tool === 'text' || S.tool === 'chord') an.setTextSize(v); else if (S.tool === 'sym') an.setSymSize(v); else if (S.tool === 'fbox') an.setFboxSize(v);
    }
    /** 펜 ↔ 지우개 빠른 전환 (V848: 펜 · 형광펜을 1초 누르고 있기 · 펜 옆 버튼) — 도구 막대의 단추를 누른 것과 똑같이 바꿉니다 */
    function swapTool(to, via) {
      setTool(to);
      if (via === 'hold') { toast('지우개 — 문질러 지우세요 · 떼면 ' + (S.prevDraw === 'hl' ? '형광펜' : '펜') + '으로 돌아갑니다', false, 1300); return; }
      toast(to === 'eraser' ? '지우개로 전환 — 펜 옆 버튼을 다시 누르면 펜으로 돌아옵니다' : '펜으로 돌아왔습니다', false, 1600);
    }
    /* 음표 도구 = 기호 도구에 음표 · 쉼표 팔레트 (필기 저장 형식은 기호와 같음) */
    function toolOn(t) { return t === 'note' ? S.tool === 'sym' : S.tool === t; }
    /** 필기를 처음 켤 때 한 번 — 지금 쓰는 것을 누가 보는지 */
    function layerHint() { if (S.layerTold) return ''; S.layerTold = true; return S.layer === 'mine' || onMineSheetSafe() ? '🔒 「나만 보기」 — 지금 쓰는 필기는 나에게만 보여요' : '「팀에 보이기」 — 지금 쓰는 필기는 팀 모두에게 바로 보여요'; }
    function setTool(t, fromAnno, quiet) {
      if (S.worship && t !== 'none') { if (!quiet) toast('예배 모드에서는 필기 · 편집이 잠겨 있어요 (위의 자물쇠를 두 번 눌러 끄기)', false, 2400); if (fromAnno) { try { an.setTool('none'); } catch (e) {} } return; }      // V871
      if (t === 'chord') t = 'text';                                                     // v10 — 코드 도구는 글자 도구로 (예전 단축키 · 기억도 그대로 동작)
      if (t === 'note' || t === 'sym') {                                                 // v10 — 기호 · 음표 하나로: 음표(Alt+N)는 음표 칸을 펼친 채로
        var wantNote = t === 'note'; t = 'sym';
        if (wantNote && YA && YNTP && YNTP.catOf(S.sym || '') !== 'note') { S.sym = 'n:4'; an.setSymbol(S.sym); }
        else if (!S.sym || !(YA && YA.SYMBOLS.some(function (x) { return x.k === S.sym; }))) { S.sym = 'sharp'; an.setSymbol(S.sym); }
        if (S.tool === 'sym' && !fromAnno) { S.symOpen = true; renderTools(); renderSymPop(); return; }
      }
      if (t === 'eraser' && (S.tool === 'pen' || S.tool === 'hl' || S.tool === 'white')) S.prevDraw = S.tool;      // V844 — 지우개를 쓰고 펜슬을 떼면 돌아갈 도구
      if (t !== S.tool) S.szEdit = -1;
      S.tool = t; if (!fromAnno) an.setTool(t);
      if (S.sizeOf[sizeKey()] != null) S.sizeIdx = S.sizeOf[sizeKey()];                 // V865 — 그 도구에서 마지막에 고른 굵기
      if (t === 'pen') an.setWidth(slotSizes('pen')[S.sizeIdx]); else if (t === 'hl') an.setWidth(slotSizes('hl')[S.sizeIdx]); else if (t === 'white') an.setWidth(slotSizes('white')[S.sizeIdx]);
      if (fromAnno) { S.symOpen = false; renderTools(); renderSymPop(); P.emit('tool', t); return; }    // v6 — 필기 도구가 스스로 선택·이동으로 바꿈 (지금 누르고 있는 동작은 그대로 이어짐)
      applySize(); S.symOpen = t === 'sym'; renderTools(); renderSymPop(); P.emit('tool', t);
      var hint = { pen: layerHint(), text: '악보를 눌러 쓰세요 — 쓴 글자를 다시 누르면 고칠 수 있어요', sym: '기호 · 음표: 팔레트에서 고르고 악보를 눌러 찍습니다. 팔레트 위쪽 막대를 끌어 옮기고, ▾ 로 접을 수 있어요.', fbox: '송폼 라벨: 위 칸에서 V · C · P · B · Int 같은 이름표를 고른 뒤, 악보의 원하는 자리를 누르면 그 글자가 바로 붙습니다. (누른 채 끌면 자리를 맞출 수 있고, 잘못 붙였으면 선택·이동 도구로 옮기거나 지울 수 있습니다)' }[t];      // 2026-12-22 — 나머지 도구의 안내는 도구 줄 오른쪽에 한 줄로 (악보를 가리지 않게)
      if (hint && !quiet) toast(hint, false, 2600);
    }
    /* 2026-10-31 — 팀으로 잘못 쓴 내 필기 → 나만 보기 */
    function toMineBtn(which) {
      if (opts.readOnly || !an.teamOwnCount || onMineSheetSafe()) return '';
      var c = an.teamOwnCount(which); if (!c.own) return '';
      var lbl = which === 'all' ? '내 팀 필기 ' + c.own + '개 모두 나만 보기로' : '나만 보기로';
      return '<button type="button" class="pv-tool sm pv-tomine" data-a="tomine" data-w="' + which + '" title="팀에 공유된 내 필기를 나만 보는 필기로 옮깁니다 (팀 화면 · 인쇄용 PDF 에서 빠짐)"><span class="ic">' + I('lock') + '</span><span class="nm">' + lbl + '</span></button>';
    }
    function onMineSheetSafe() { try { return typeof onMineSheet === 'function' && onMineSheet(); } catch (e) { return false; } }
    /* ⋯ 메뉴 「팀 필기 → 나만 보기」 — 이 악보의 팀 필기를 쓴 사람별로 보여 주고 골라서 옮김 (내 이름이 달라 「내 필기」로 안 잡힐 때도) */
    var tmEl = null;
    function toMineCard() {
      if (!an.teamAuthors) return;
      if (onMineSheetSafe()) { toast('나만 보는 악보라 팀 필기가 없어요.', false, 2200); return; }
      if (!tmEl) {
        tmEl = doc.createElement('div'); tmEl.className = 'pv-pedal pv-tomine-card'; tmEl.setAttribute('role', 'dialog'); tmEl.setAttribute('aria-label', '팀 필기를 나만 보기로');
        tmEl.addEventListener('click', function (e) {
          var b = e.target.closest && e.target.closest('button'); if (!b) return;
          if (b.getAttribute('data-k') === 'x') { tmEl.remove(); return; }
          var who = b.getAttribute('data-by'); if (who == null) return;
          doToMine('by', who); toMineCard();
        });
      }
      if (tmEl.parentNode !== el) el.appendChild(tmEl);
      var list = an.teamAuthors();
      var rows = list.length ? list.map(function (x) {
        return '<div style="display:flex;align-items:center;gap:10px;margin-top:8px"><span style="flex:1;min-width:0">' + h(x.by || '이름 없음') + (x.me ? ' <small style="opacity:.7">(나)</small>' : '') + ' · ' + x.n + '개</span>' +
          (x.can ? '<button type="button" data-by="' + h(x.by) + '">나만 보기로</button>' : '<small style="opacity:.7">팀장 · 인도자만</small>') + '</div>';
      }).join('') : '<span class="sub">이 악보에는 팀 필기가 없어요.</span>';
      tmEl.innerHTML = '<b>' + I('lock') + ' 팀 필기 → 나만 보기</b><span class="sub">이 악보(모든 페이지)의 팀 필기를 쓴 사람별로 보여요. 옮기면 팀 화면 · 인쇄용 PDF 에서 빠지고 그 필기를 쓴 사람에게만 보여요. (내 것은 ↶ 로 되돌릴 수 있어요)</span>' + rows +
        '<div class="row"><button type="button" data-k="x">닫기</button></div>';
    }
    /** 다른 분이 쓴 팀 필기 → 그분의 「나만 보기」 (팀 필기를 고칠 수 있는 분만 · 서버가 그분 층에 더한 뒤 팀에서 뺌) */
    function giveToAuthors(items, done) {
      if (!items.length) { if (done) done(0); return; }
      var groups = {}, file = fileId();
      items.forEach(function (it) { var k = (S.scopeOf[it.id] || S.scopeKey) + '\u0001' + (it.by || ''); (groups[k] = groups[k] || []).push(it); });
      var keys = Object.keys(groups), left = keys.length, moved = 0, failed = '';
      keys.forEach(function (k) {
        var sc = k.split('\u0001')[0], who = k.split('\u0001')[1], list = groups[k];
        opts.callServer('worshipAnnoGiveMine', [opts.token, file, sc, who, list], function () {
          moved += an.dropTeam ? an.dropTeam(list.map(function (i) { return i.id; })) : 0;
          if (--left === 0 && done) done(moved, failed);
        }, function (e) { failed = (e && e.message) || '옮기지 못했습니다.'; if (--left === 0 && done) done(moved, failed); });
      });
    }
    /** 기록 목록 · 메뉴 카드에서 — 고른 팀 필기를 각각 "쓴 사람만 보이게" (내 것은 내 나만 보기, 다른 분 것은 그분의 나만 보기) */
    function toAuthorsOnly(ids) {
      var w = an.whoami ? an.whoami() : { me: '' }, mineIds = [], others = [];
      (ids || []).forEach(function (id) { var it = an.items('team').filter(function (x) { return x.id === id; })[0]; if (!it) return; if ((it.by || '') === w.me) mineIds.push(id); else others.push(it); });
      var r = mineIds.length ? an.moveToMine('ids', function (old, copy) { S.scopeOf[copy.id] = S.scopeOf[old.id] || S.scopeKey; }, mineIds) : { moved: 0 };
      if (others.length && !w.canEdit) { toast('다른 분 필기는 팀장 · 인도자만 그분만 보이게 할 수 있어요.', true, 2600); others = []; }
      giveToAuthors(others, function (n, err) {
        var tot = (r.moved || 0) + n;
        if (err) toast('일부를 옮기지 못했어요: ' + err, true, 3200);
        else if (tot) toast(tot + '개를 쓴 사람만 보이게 옮겼어요.' + (r.moved ? ' (내 것은 ↶ 로 되돌릴 수 있어요)' : ''), false, 3000);
        renderTools(); if (tmEl && tmEl.isConnected) toMineCard(); P.emit('annochange');
      });
      if (!others.length) { renderTools(); if (tmEl && tmEl.isConnected) toMineCard(); P.emit('annochange'); }
    }
    function doToMine(which, author) {
      if (!an.moveToMine) return;
      if (which === 'by' && an.whoami && author !== an.whoami().me) {             // 다른 분 이름 — 그분의 나만 보기로 (내 나만 보기에 넣지 않음)
        toAuthorsOnly(an.items('team').filter(function (it) { return (it.by || '') === author; }).map(function (it) { return it.id; }));
        return;
      }
      var r = an.moveToMine(which, function (old, copy) { S.scopeOf[copy.id] = S.scopeOf[old.id] || S.scopeKey; }, author);
      if (tmEl && tmEl.isConnected && which !== 'by') toMineCard();
      if (r.moved) toast(r.moved + '개를 나만 보기로 옮겼어요 — 이제 나에게만 보여요.' + (r.skipped ? ' (다른 분 필기 ' + r.skipped + '개는 그대로)' : '') + ' ↶ 로 되돌릴 수 있어요.', false, 3200);
      else toast(r.skipped ? '다른 분이 쓴 필기는 옮길 수 없어요 — 내가 쓴 팀 필기만 옮겨져요.' : '옮길 내 팀 필기가 없어요.', true, 2400);
      renderTools();
    }
    /* 2026-12-22 — 필기 도구 줄 다시 정리
       · 맨 앞: 「나만 보기 | 팀에 보이기」 (지금 쓰는 필기를 누가 보는지 늘 보이게)
       · 그다음 도구 · 되돌리기, 그 오른쪽(좁으면 둘째 줄)에는 "지금 도구에 필요한 것만" — 이동 · 지우개에는 색이 안 나옴
       · 색은 자주 쓰는 5개 + 전체 색 단추. 필기가 붙는 곳 · 현재 페이지 지우기는 「⋯」 안으로 */
    var QUICK_INK = ['#1b1b1f', '#d23c3c', '#4c6a9c', '#2f5d3a', '#c08a2b'], QUICK_HL = HLC.slice(0, 5);
    function layerSeg() {
      if (opts.readOnly) return '';
      var mineSheet = onMineSheet(), m = S.layer === 'mine' || mineSheet;
      return '<div class="lt-seg' + (m ? ' mine' : ' team') + '" role="group" aria-label="지금 쓰는 필기를 누가 볼까요">' +
        '<button type="button" class="lt-ly" data-ly="mine" aria-pressed="' + m + '" title="지금부터 쓰는 필기는 나에게만 보여요">' + I('lock') + '<span>나만 보기</span></button>' +
        '<button type="button" class="lt-ly" data-ly="team" aria-pressed="' + !m + '"' + (mineSheet ? ' disabled' : '') + ' title="지금부터 쓰는 필기는 팀 모두의 화면에 바로 보여요">' + I('together') + '<span>팀에 보이기</span></button></div>';
    }
    function renderTools() {
      var ae = doc.activeElement;
      if (ae && ae.tagName === 'INPUT' && (ae.type === 'range' || ae.type === 'number') && toolsEl.contains(ae)) { S.toolsDirty = true; return; }          // 숫자칸에 직접 치는 중에는 다시 그리지 않음
      S.toolsDirty = false;
      var st = an.state ? an.state() : {}, t = S.tool, ed = an.editing ? an.editing() : null;
      var sel = t === 'select' && an.selected ? an.selected() : null, sk = sel ? sel.t : '';
      var hl = sel ? sk === 'hl' : t === 'hl', isText = sel ? sk === 'text' : t === 'text', isMark = sel ? (sk === 'sym' || sk === 'fbox') : (t === 'sym' || t === 'fbox');
      var lock = sel && !sel.canModify ? ' disabled' : '';
      var fsz = ed ? ed.sz : curFsz(), fontVal = ed ? ed.f : sel ? (sel.f || 'sans') : S.font;
      /* 색 */
      var quick = hl ? QUICK_HL : QUICK_INK, all = hl ? HLC : INK, curCol = ed ? ed.c : sel && sel.c ? sel.c : S.curColor;
      if (!sel && !ed && t !== 'white' && !S.colPicked && all.indexOf(String(curCol || '').toLowerCase()) < 0 && (t === 'pen' || t === 'hl' || t === 'text' || t === 'sym')) {      // 늘 고른 색이 하나 보이게 (예전 색이면 첫 색으로)
        curCol = S.curColor = all[0]; if (hl) { an.setHlColor(curCol); S.hlSel = curCol; } else { an.setColor(curCol); S.penSel = curCol; }
      }
      var hasCol = sel ? true : (t === 'pen' || t === 'hl' || t === 'text' || t === 'sym' || t === 'fbox');
      var colRow = !hasCol ? '' : '<div class="pv-tg pv-colors">' + quick.map(function (c) { var nm = ARK_NAME[c] || (YA.COLOR_NAMES && YA.COLOR_NAMES[c]) || c, on = c === String(curCol || '').toLowerCase(); return '<button type="button" class="pv-col' + (on ? ' on' : '') + '" data-color="' + c + '" style="--c:' + c + '" title="' + nm + '" aria-label="색 ' + nm + '" aria-pressed="' + on + '"' + lock + '></button>'; }).join('') + '</div>';
      var styleRow = hasCol || t === 'white' ? styleBtnHtml() : '';
      /* 굵기 (펜 · 형광펜 · 흰 지우개) / 크기 A− A+ (글자 · 기호 · 라벨) */
      var sizeRow = !sel && (t === 'pen' || t === 'hl' || t === 'white') ? '<div class="pv-tg pv-sizes">' + [0, 1, 2].map(function (i) { var k = sizeKey(), sv = slotSizes(k), on = S.sizeIdx === i; return '<button type="button" class="pv-size' + (on ? ' on' : '') + '" data-size="' + i + '" aria-pressed="' + on + '" title="굵기 ' + (i + 1) + (SZ_RANGE[k] ? ' — 한 번 더 누르면 굵기 조절' : '') + '"><i style="--s:' + slotDot(k, sv[i], i) + 'px"></i></button>'; }).join('') +
          (SZ_RANGE[sizeKey()] && S.szEdit >= 0 ? (function () { var k = sizeKey(), rr = SZ_RANGE[k], v = slotSizes(k)[S.szEdit]; return '<div class="pv-szpop" role="group" aria-label="굵기 ' + (S.szEdit + 1) + ' 조절"><span>굵기 ' + (S.szEdit + 1) + '</span><input type="range" data-szr min="' + rr[0] + '" max="' + rr[1] + '" step="' + (k === 'pen' ? 0.0002 : 0.001) + '" value="' + v + '" aria-label="굵기"><i class="pv-szprev" style="--s:' + slotDot(k, v, S.szEdit) + 'px"></i><button type="button" class="pv-szok" data-a="szok">완료</button></div>'; })() : '') + '</div>' : '';
      var fszRow = isText || isMark ? '<div class="pv-tg ak-fsz" role="group" aria-label="크기"><button type="button" class="pv-tool sm" data-step="-2" aria-label="작게"' + lock + '>A−</button><b class="ak-fszv">' + Math.round(fsz * 1000) + '</b><button type="button" class="pv-tool sm" data-step="2" aria-label="크게"' + lock + '>A+</button></div>' : '';
      var fontRow = isText ? '<div class="pv-tg"><button type="button" class="ak-font lt-font" data-a="style" aria-haspopup="dialog" title="글꼴 · 바탕 · 테두리" style="--akf:' + h((YA.FONTS || {})[fontVal] || 'inherit') + '"' + lock + '>' + h(String((YA.FONT_NAMES || {})[fontVal] || '글꼴').replace(/\s*\(.*\)$/, '')) + '</button></div>' : '';
      if (isText) { try { if (YA.fontReady) YA.fontReady(fontVal); } catch (e) { /* 글꼴 받기는 덤 */ } }
      /* 펜 종류: 볼펜 = 굵기 거의 일정 / 만년필 = 누르는 힘 따라 굵기가 변함 */
      var pkNow = an && an.penKind ? an.penKind() : 'b';
      var pkRow = t !== 'pen' ? '' : '<div class="pv-tg ak-pkrow" role="group" aria-label="펜 종류">' +
        [['b', '볼펜', '굵기가 거의 일정 — 코드 · 숫자 · 송폼처럼 또렷하게'], ['f', '만년필', '누르는 힘에 따라 굵기가 변하고 끝이 가늘게 빠짐 — 메모 · 화살표']].map(function (x) {
          return '<button type="button" class="ak-pk' + (pkNow === x[0] ? ' on' : '') + '" data-pk="' + x[0] + '" aria-pressed="' + (pkNow === x[0]) + '" title="' + x[2] + '">' + x[1] + '</button>';
        }).join('') + '</div>';
      var fbRow = t !== 'fbox' ? '' : (function () {
        /* 지금 곡의 송폼에 있는 칸(V4 · PC2 · KeyUp …)을 앞에 모두, 그 뒤에 기본 라벨 중 없는 것 — 서버가 받는 모양(영문 · 숫자 · 한글 8자)만 */
        var mine = [], seen = {};
        formTokens(songs[S.songIdx]).forEach(function (x) { var k = String(x.k || ''); if (/^[A-Za-z0-9\u3131-\uD7A3()]{1,8}$/.test(k) && !seen[k]) { seen[k] = 1; mine.push(k); } });
        var rest = YA.FBOX_TAGS.filter(function (k) { return !seen[k]; });
        var btn = function (k, fm) {
          var inf = root.YNForm && root.YNForm.info ? root.YNForm.info(k) : null, nm = YA.FBOX_NAMES[k] || (inf && inf.ko) || k;
          return '<button type="button" class="pv-fbtag' + (fm ? ' fm' : '') + (S.fboxTag === k ? ' on' : '') + '" data-fbtag="' + h(k) + '" title="' + h(nm + (fm ? ' (이 곡 송폼)' : '')) + '" aria-pressed="' + (S.fboxTag === k) + '">' + h(k) + '</button>';
        };
        return '<div class="pv-tg pv-fbrow" role="group" aria-label="송폼 라벨">' + mine.map(function (k) { return btn(k, true); }).join('') +
          (mine.length && rest.length ? '<i class="pv-fbsep" aria-hidden="true"></i>' : '') + rest.map(function (k) { return btn(k, false); }).join('') + '</div>';
      })();
      /* 고르기 도구: 고른 것이 없으면 한 줄 안내 · 있으면 악보 위 작은 메뉴(liveplus.js)와 함께 여기에도 지우기 · 복사 */
      var nL = t === 'lasso' && an.lassoCount ? an.lassoCount() : 0, canClip = !opts.readOnly && an.copySelected, hasClip = canClip && an.hasClip(), act = '';
      var tb = function (a, ic, nm, title, cls) { return '<button type="button" class="pv-tool sm' + (cls || '') + '" data-a="' + a + '" title="' + title + '"><span class="ic">' + I(ic) + '</span><span class="nm">' + nm + '</span></button>'; };
      if (sel || nL) act = (nL ? '<div class="pv-tg pv-lassorow"><span class="pv-lassocount">' + nL + '개 선택</span></div>' : '') + (hasClip ? '<div class="pv-tg pv-cliprow">' + tb('paste', 'paste', '붙여넣기', '붙여넣기 (Ctrl/⌘+V)') + '</div>' : '');      // 복사 · 복제 · 지우기 · 나만/팀은 고른 필기 바로 위 메뉴에 (liveplus.js)
      else if (t === 'select' || t === 'lasso') act = (hasClip ? '<div class="pv-tg pv-cliprow">' + tb('paste', 'paste', '붙여넣기', '붙여넣기 (Ctrl/⌘+V)') + '</div>' : '') + '<div class="pv-tg pv-selhint">' + (t === 'select' ? '필기를 눌러 고르세요 — 끌면 옮겨지고, 글자는 한 번 더 누르면 고쳐요' : '고리를 그려 여러 필기를 한꺼번에 고르세요') + '</div>' + (t === 'select' ? '<div class="pv-tg">' + toMineBtn('all') + '</div>' : '');
      else if (t === 'none') act = '<div class="pv-tg pv-selhint">화면 이동 — 필기되지 않아요</div>';
      else if (t === 'eraser') act = '<div class="pv-tg pv-selhint">문질러서 지우기</div>';
      else if (t === 'white') act = '<div class="pv-tg pv-selhint">악보를 하얗게 가리기</div>';
      toolsEl.innerHTML = '<div class="lt-main">' + layerSeg() +
        '<div class="pv-tg lt-tools">' + TOOLS.map(function (x) { var on = toolOn(x.t); return '<button type="button" class="pv-tool' + (on ? ' on' : '') + '" data-tool="' + x.t + '" title="' + x.n + '" aria-label="' + x.n + '" aria-pressed="' + on + '"><span class="ic">' + I(x.ic) + '</span><span class="nm">' + x.n + '</span></button>'; }).join('') + '</div>' +
        '<div class="pv-tg lt-undo"><button type="button" class="pv-tool sm" data-a="undo" title="되돌리기 (Ctrl+Z)" aria-label="되돌리기"' + (st.canUndo ? '' : ' disabled') + '><span class="ic">' + I('undo') + '</span><span class="nm">취소</span></button>' +
          '<button type="button" class="pv-tool sm" data-a="redo" title="다시 (Ctrl+Shift+Z)" aria-label="다시 하기"' + (st.canRedo ? '' : ' disabled') + '><span class="ic">' + I('redo') + '</span><span class="nm">다시</span></button></div></div>' +
        '<div class="lt-ctx" data-t="' + t + '">' + colRow + styleRow + sizeRow + pkRow + fszRow + fontRow + fbRow + act + '</div>' +
        '<button type="button" class="pv-tool sm lt-more' + (S.scope === 'date' && S.room ? ' date' : '') + '" data-a="toolmore" aria-haspopup="menu" title="필기 설정 — 붙는 곳 · 현재 페이지 지우기" aria-label="필기 설정"><span class="ic">' + I('more') + '</span></button>';
      try { P.emit('toolsrender', toolsEl); } catch (e) { /* 라이브 컨트롤이 안 붙어도 도구는 그대로 */ }
      updStyleUi();
    }
    toolsEl.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null; if (!b || b.disabled) return;
      if (b.dataset.ly) { if (b.dataset.ly !== S.layer) { setLayer(b.dataset.ly, true); toast(b.dataset.ly === 'mine' ? '🔒 이제부터 쓰는 필기는 나에게만 보여요' : '이제부터 쓰는 필기는 팀 모두에게 보여요', false, 1800); } return; }
      if (b.dataset.akfont) { S.font = b.dataset.akfont; ls('font', S.font); an.setFont(S.font); renderTools(); if (an.focusEditor) an.focusEditor(); return; }
      if (b.dataset.pk) { if (an && an.setPenKind) ls('pk', an.setPenKind(b.dataset.pk)); renderTools(); return; }
      if (b.dataset.fbtag) { S.fboxTag = b.dataset.fbtag; an.setFboxTag(S.fboxTag); ls('fbtag', S.fboxTag); renderTools(); return; }
      if (b.dataset.tool) { setTool(toolOn(b.dataset.tool) && b.dataset.tool !== 'none' ? 'none' : b.dataset.tool); return; }
      if (b.dataset.step != null) { if (e.detail === 0) stepFsz(+b.dataset.step); return; }               // 마우스 · 터치는 pointerdown (꾹 누르면 반복), 키보드(Enter · Space)만 여기서
      if (b.dataset.color && S.tool === 'select') { if (an.editSelected({ c: b.dataset.color })) renderTools(); return; }
      if (b.dataset.color) { S.curColor = b.dataset.color; if (S.tool === 'hl') { an.setHlColor(S.curColor); S.hlSel = S.curColor; } else { an.setColor(S.curColor); if (S.tool === 'chord' || S.tool === 'fbox') (S.toolCol = S.toolCol || {})[S.tool] = S.curColor; else S.penSel = S.curColor; } memoSave(); renderTools(); an.focusEditor && an.focusEditor(); return; }
      if (b.dataset.size != null) {
        var si = +b.dataset.size, again = S.sizeIdx === si && !S.fsz[sizeKey()];
        S.sizeIdx = si; delete S.fsz[sizeKey()]; S.sizeOf[sizeKey()] = si; memoSave();
        S.szEdit = again && SZ_RANGE[sizeKey()] ? (S.szEdit === si ? -1 : si) : -1;         // V844 — 이미 고른 칸을 한 번 더 누르면 굵기 조절 막대 열기 · 닫기
        applySize(); renderTools(); an.focusEditor && an.focusEditor(); return;
      }
      if (b.dataset.a === 'szok') { S.szEdit = -1; renderTools(); return; }
      var a = b.dataset.a;
      if (a === 'style') { if (TP.pop) TP.pop.toggle(b); return; }
      if (a === 'toolmore') { if (P.toolMore) P.toolMore(b); return; }
      if (a === 'dockhide') { setTools(false, true); return; }
      if (a === 'dockmore') { setDockMore(!S.dockMore, true); return; }
      if (a === 'undo') { an.undo(); renderTools(); } else if (a === 'redo') { an.redo(); renderTools(); }
      else if (a === 'clearpg') { var n = an.clearPage(S.layer, false); if (n) toast(n + '개를 지웠습니다. ↶ 로 되돌릴 수 있어요.'); renderTools(); }
      else if (a === 'copysel') { doCopy(); }
      else if (a === 'paste') { doPaste(); }
      else if (a === 'tomine') { doToMine(b.getAttribute('data-w') || 'sel'); }
      else if (a === 'lassodel') { var nd = an.lassoDelete ? an.lassoDelete() : 0; if (nd) toast(nd + '개를 지웠습니다. ↶ 로 되돌릴 수 있어요.', false, 1600); renderTools(); }
      else if (a === 'lassooff') { an.deselect(); renderTools(); }
      else if (a === 'delsel') { if (an.deleteSelected()) { toast('지웠습니다. ↶ 로 되돌릴 수 있어요.', false, 1600); } renderTools(); }
      else if (a === 'scope') { if (!S.room) toast('이 곡에만 붙일 수 있습니다.'); else setScope(S.scope === 'song' ? 'date' : 'song'); }
    });
    /* 나만 보기 체크박스 · 글꼴 · 크기 슬라이더 */
    toolsEl.addEventListener('change', function (e) {
      var t = e.target;
      if (t.dataset && t.dataset.a === 'mineonly') { setLayer(t.checked ? 'mine' : 'team', true); toast(t.checked ? '이제 나만 보이게 씁니다.' : '이제 팀 모두에게 공유됩니다.', false, 1400); }
      else if (t.dataset && t.dataset.font != null) {
        if (S.tool === 'select') { an.editSelected({ f: t.value }); renderTools(); return; }
        S.font = t.value; ls('font', S.font); an.setFont(S.font); renderTools(); an.focusEditor && an.focusEditor();
      }
      else if (t.dataset && t.dataset.fsz != null) { var nv = parseInt(t.value, 10); if (isFinite(nv)) setFsz(nv / 1000); S.toolsDirty = false; renderTools(); an.focusEditor && an.focusEditor(); }
    });
    toolsEl.addEventListener('input', function (e) {
      var t = e.target;
      if (t.dataset && t.dataset.szr != null && S.szEdit >= 0) {                        // V844 — 굵기 칸 조절: 바로 반영 + 이 기기에 저장 (막대를 끄는 동안 도구 막대를 다시 그리지 않음)
        var k = sizeKey(), v = Math.round(+t.value * 10000) / 10000; if (!SZ_RANGE[k] || !(v > 0)) return;
        slotSave(k, S.szEdit, v); if (S.sizeIdx === S.szEdit) an.setWidth(v);
        var pv = toolsEl.querySelector('.pv-szprev'); if (pv) pv.style.setProperty('--s', slotDot(k, v, S.szEdit) + 'px');
        var bt = toolsEl.querySelector('.pv-size[data-size="' + S.szEdit + '"] i'); if (bt) bt.style.setProperty('--s', slotDot(k, v, S.szEdit) + 'px');
        return;
      }
      if (!(t.dataset && t.dataset.fsz != null)) return;
      var nv = parseInt(t.value, 10); if (isFinite(nv) && nv >= (+t.min || 1) && nv <= (+t.max || 999)) setFsz(nv / 1000, true);      // 숫자를 치는 도중에도 바로 반영
    });
    /* 글자 크기 — 숫자칸 + ▲▼ (1 단위). 선택·이동 도구에서는 선택한 항목에, 나머지는 새로 쓸 글자 · 기호 크기에 적용 */
    function fszRange() { if (an.editing && an.editing()) return [0.012, 0.08]; var sel = S.tool === 'select' && an.selected ? an.selected() : null; return sel && sel.t === 'fbox' ? [0.008, 0.06] : (S.tool === 'sym' || (sel && sel.t === 'sym')) ? [0.012, 0.12] : [0.012, 0.08]; }
    function curFsz() {
      var ed0 = an.editing ? an.editing() : null; if (ed0) return ed0.sz;
      var sel = S.tool === 'select' && an.selected ? an.selected() : null, st = an.state();
      return sel ? (sel.sz || (sel.t === 'fbox' ? 0.028 : sel.t === 'sym' ? 0.032 : 0.024)) : S.tool === 'sym' ? (st.symSize || 0.032) : (st.textSize || 0.024);
    }
    function setFsz(v, quiet) {
      var r = fszRange(); v = Math.max(r[0], Math.min(r[1], Math.round(v * 1000) / 1000));
      if (S.tool === 'select') { an.editSelected({ sz: v }); }
      else { var key = sizeKey(); S.fsz[key] = v; if (key === 'sym') an.setSymSize(v); else an.setTextSize(v); memoSave(); }
      var o = toolsEl.querySelector('input[data-fsz]'); if (o && doc.activeElement !== o) o.value = Math.round(v * 1000);
      if (!quiet) { S.toolsDirty = false; }
    }
    function stepFsz(dir) { setFsz(Math.round(curFsz() * 1000 + dir) / 1000); renderTools(); if (S.tool !== 'select') an.focusEditor && an.focusEditor(); }
    /* ▲▼ 꾹 누르면 반복 (포커스를 뺏지 않아 글자를 치던 중에도 그대로 이어집니다) */
    var holdT = 0, holdI = 0;
    function holdStop() { clearTimeout(holdT); clearInterval(holdI); holdT = holdI = 0; }
    toolsEl.addEventListener('pointerdown', function (e) {
      var b = e.target.closest ? e.target.closest('button[data-step]') : null; if (!b || b.disabled) return;
      e.preventDefault(); var dir = +b.dataset.step; stepFsz(dir); holdStop();
      holdT = setTimeout(function () { holdI = setInterval(function () { stepFsz(dir); }, 70); }, 420);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { toolsEl.addEventListener(n, holdStop); });
    doc.addEventListener('pointerup', holdStop);
    P.on('annochange', function () { clearTimeout(S.toolT); S.toolT = setTimeout(renderTools, 60); });
    ['songedit', 'songs', 'page', 'sheet', 'cfg'].forEach(function (n) { P.on(n, function () { updateFormBadge(); }); });
    /* 색은 도구마다 기억 (펜/글자는 같은 색, 형광펜은 따로) */
    S.curColor = INK[0];
    var origSetTool = setTool;
    setTool = function (t) { if (t === 'chord') t = 'text'; origSetTool(t); S.curColor = t === 'hl' ? (S.hlSel || HLC[0]) : (t === 'chord' || t === 'fbox') ? ((S.toolCol && S.toolCol[t]) || INK[0]) : (S.penSel || INK[0]);   /* v6.9 — 코드 · 송폼 라벨의 기본색은 검정 (색을 바꾸면 그 도구에서는 기억) */ if (t === 'hl') an.setHlColor(S.curColor); else if (t !== 'none') an.setColor(S.curColor); renderTools(); if (S.compact && t !== 'none') setDrawer(false); };     // v6.1 — 도구를 고르면 서랍을 닫아 바로 악보에 쓸 수 있게

    function renderSymPop() {
      var pop = $('.pv-sympop');
      if (!S.symOpen || !YA || !YNTP) { pop.style.display = 'none'; if (TP.sym) TP.sym.hide(); return; }
      if (!TP.sym && pop.parentNode === stage) stage.parentNode.insertBefore(pop, stage.nextSibling);      // v10 — 악보를 스크롤 · 확대해도 팔레트는 제자리 (스크롤 칸 밖으로)
      if (!TP.sym) TP.sym = YNTP.symPicker({ el: pop, bounds: stage, symbols: YA.SYMBOLS, drawItem: YA.drawItem, stretch: YA.STRETCH, current: function () { return S.sym; },
        onPick: function (k) { an.setSymbol(k); S.sym = k; },
        onClose: function () { setTool('none'); },
        toast: function (t) { toast(t, false, 1400); },
        avoid: function () { return [toolsEl.closest('.pv-drawer') ? null : toolsEl, el.querySelector('.pv-timer, .yn-timer')]; } });
      TP.sym.show(S.sym);
    }

    /* ------------------------------------------------------------ v10 — 색 · 굵기 창 (도구 막대 · 떠 있는 단추에서 열림) */
    var STYLE_TOOLS = { pen: '펜', hl: '형광펜', white: '흰 지우개', text: '글자', sym: '기호 · 음표', fbox: '송폼 라벨' };
    function styleSel() { var sel = S.tool === 'select' && an.selected ? an.selected() : null; return sel; }
    function styleModel() {
      if (!YA) return null;
      var sel = styleSel(), t = S.tool, st = an.state ? an.state() : {}, kind;
      if (sel) kind = sel.t === 'text' ? 'text' : (sel.t === 'sym' || sel.t === 'fbox') ? 'sym' : 'stroke';
      else kind = (t === 'pen' || t === 'hl' || t === 'white') ? 'ink' : t === 'text' ? 'text' : (t === 'sym' || t === 'fbox') ? 'sym' : null;
      if (!kind) return null;
      var ed = kind === 'text' && !sel && an.editing ? an.editing() : null;
      var hl = sel ? sel.t === 'hl' : t === 'hl', names = Object.assign({}, YA.COLOR_NAMES || {}, YA.MORE_NAMES || {});
      var m = { kind: kind, tool: t, names: names, locked: !!(sel && !sel.canModify), title: sel ? '선택한 필기' : (STYLE_TOOLS[t] || '스타일'),
        colors: (t === 'white' && !sel) ? [] : hl ? HLC : INK, moreColors: hl ? (YA.HL_COLORS_X || []) : (YA.PALETTE_X || []), color: ed ? ed.c : sel && sel.c ? sel.c : S.curColor };
      if (ed && ed.old) m.title = '글자 고치는 중';
      if (kind === 'ink') {
        var k = sizeKey(), sv = slotSizes(k);
        m.slots = sv; m.slot = S.sizeIdx; m.width = sv[S.sizeIdx]; m.wRange = SZ_RANGE[k]; m.wPresets = W_PRESETS[k]; m.wNames = W_NAMES[k];
        m.dots = m.wPresets.map(function (v) { return slotDot(k, v, 0); }); m.dot = slotDot(k, m.width, S.sizeIdx);
      }
      if (kind === 'text' || kind === 'sym') {
        m.size = curFsz(); m.fonts = YA.FONT_KEYS.map(function (f) { return { k: f, n: YA.FONT_NAMES[f] }; }); m.font = ed ? ed.f : sel ? (sel.f || 'sans') : S.font;
        m.sRange = fszRange(); m.sPresets = (sel ? sel.t === 'fbox' : t === 'fbox') ? [16, 22, 28, 38, 52] : kind === 'sym' ? [22, 32, 48, 72, 100] : [16, 24, 34, 48, 64];
        if (kind === 'text') { if (YA.fontReady) YA.fontReady(m.font); m.fontCss = (YA.FONTS && YA.FONTS[m.font]) || ''; }          // v11 — 고른 글꼴을 이때 받기 시작 (그리는 길목이 아니라 창을 열 때)
      }
      if (kind === 'text') { m.bg = ed ? ed.bg : sel ? sel.bg : (st.textBg || ''); m.bd = ed ? ed.bd : sel ? sel.bd : (st.textBd || ''); m.bgColors = YA.TEXT_BG_COLORS || []; m.bdColors = YA.TEXT_BD_COLORS || []; m.lastBg = ls('tbglast') || ''; m.lastBd = ls('tbdlast') || ''; }
      return m;
    }
    function styleSet(key, v, live) {
      var sel = styleSel();
      if (key === 'color') {
        if (sel) { an.editSelected({ c: v }); renderTools(); return; }
        S.colPicked = true; S.curColor = v; if (S.tool === 'hl') { an.setHlColor(v); S.hlSel = v; } else { an.setColor(v); if (S.tool === 'fbox') (S.toolCol = S.toolCol || {}).fbox = v; else S.penSel = v; }
        memoSave(); renderTools(); if (an.focusEditor) an.focusEditor(); return;
      }
      if (key === 'width') { var k = sizeKey(); if (!SZ_RANGE[k]) return; v = Math.max(SZ_RANGE[k][0], Math.min(SZ_RANGE[k][1], Math.round(v * 10000) / 10000)); slotSave(k, S.sizeIdx, v); an.setWidth(v); if (!live) renderTools(); else updStyleUi(); return; }
      if (key === 'slot') { S.sizeIdx = v; delete S.fsz[sizeKey()]; S.sizeOf[sizeKey()] = v; memoSave(); applySize(); renderTools(); return; }
      if (key === 'size') { stepFsz(v); return; }
      if (key === 'sizeTo') { setFsz(v); if (live) { updStyleUi(); return; } renderTools(); if (S.tool !== 'select' && an.focusEditor) an.focusEditor(); return; }
      if (key === 'font') { if (sel) { an.editSelected({ f: v }); renderTools(); return; } S.font = v; ls('font', v); an.setFont(v); renderTools(); if (an.focusEditor) an.focusEditor(); return; }
      if (key === 'bg' || key === 'bd') {
        if (v) ls(key === 'bg' ? 'tbglast' : 'tbdlast', v);
        if (sel) { var pt = {}; pt[key] = v || ''; an.editSelected(pt); renderTools(); return; }
        var ts = {}; ts[key] = v || ''; if (an.setTextStyle) an.setTextStyle(ts); ls(key === 'bg' ? 'tbg' : 'tbd', v || ''); renderTools(); if (an.focusEditor) an.focusEditor();
      }
    }
    function styleDot() { var m = styleModel(); if (!m) return null; return { color: m.colors.length || m.kind !== 'ink' ? (m.color || '#111111') : '#ffffff', dot: m.kind === 'ink' ? Math.max(4, Math.min(14, m.dot || 6)) : 8, hl: m.tool === 'hl' && !styleSel() }; }
    function styleBtnHtml() {
      var d = styleDot(); if (!d) return '';
      var lt = /^#(f|e)[0-9a-f](f|e)[0-9a-f](f|e)[0-9a-f]$/i.test(d.color) || d.color === '#ffe14d' || d.color === '#7dff8a' ? ' lt' : '';
      return '<div class="pv-tg pv-styletg"><button type="button" class="pv-tool tp-stylebtn' + lt + (d.hl ? ' hl' : '') + '" data-a="style" aria-haspopup="dialog" title="색 · 굵기 · 글꼴 (더 많은 색)" aria-label="색 · 굵기 바꾸기"><span class="ic"><span class="tp-dot" style="--c:' + d.color + '"><i style="--s:' + d.dot + 'px"></i></span></span><span class="nm">색 · 굵기</span></button></div>';
    }
    function updStyleUi() {
      if (!TP || !TP.chip) return;
      var d = styleDot(), hidden = !d || !(S.compact || el.classList.contains('pv-toolshide'));
      TP.chip.set(hidden ? null : { show: true, color: d.color, dot: d.dot, hl: d.hl });
      if (TP.pop && TP.pop.isOpen()) TP.pop.refresh();
    }
    var YNTP = root.YNToolPop || null, TP = { pop: null, chip: null, sym: null };
    if (YNTP && YA) {
      TP.pop = YNTP.stylePop({ host: el, ctx: { model: styleModel, set: styleSet } });
      TP.chip = YNTP.qchip({ host: el, onTap: function (b) { TP.pop.toggle(b); } });
      try { new MutationObserver(function () { updStyleUi(); }).observe(el, { attributes: true, attributeFilter: ['class'] }); } catch (e) { /* 아주 오래된 브라우저 */ }      // 도구 막대 접기 · 폰 화면으로 바뀌면 떠 있는 단추를 보이기 / 숨기기
      if (an.setTextStyle) an.setTextStyle({ bg: ls('tbg') || '', bd: ls('tbd') || '' });          // 마지막에 쓰던 글자 바탕 · 테두리 (이 기기)
      updStyleUi();
    }

    /* ------------------------------------------------------------ 패널(탭) */
    /** 탭을 (아직이면) 만듭니다 — 화면에 띄우지는 않음. showTab 의 "처음 열릴 때 만들기" 부분을 그대로 떼어 낸 것 */
    function ensureTab(id) {
      var t = P.tabs.filter(function (x) { return x.id === id; })[0]; if (!t) return null;
      if (!t.built) {
        var pane = panesEl.querySelector('[data-pane="' + id + '"]'); if (!pane) return null;
        t.built = true;
        try { t.api = t.build(pane) || {}; } catch (e) { pane.innerHTML = '<p class="pv-err">이 패널을 열지 못했습니다: ' + h(e.message) + '</p>'; if (root.console) root.console.error(e); }
      }
      return t.api || null;
    }
    function showTab(id) {
      var t = P.tabs.filter(function (x) { return x.id === id; })[0]; if (!t) return;
      S.tab = id; el.classList.add('pv-sideopen'); if (S.layout === 'computer') ls('side', '1');
      Array.prototype.forEach.call(tabsEl.children, function (b) { b.classList.toggle('on', b.dataset.tab === id); b.setAttribute('aria-selected', b.dataset.tab === id ? 'true' : 'false'); });
      Array.prototype.forEach.call(panesEl.children, function (p) { p.style.display = p.dataset.pane === id ? '' : 'none'; });
      ensureTab(id);
      try { if (t.api && t.api.onShow) t.api.onShow(); } catch (e) {}
      paintRanges();
      renderSoon(260);
    }
    /* 슬라이더의 주황 채움 폭(--fill) — 값이 바뀔 때마다 갱신 (손잡이를 움직이거나 패널이 값을 넣을 때) */
    function paintRanges() {
      Array.prototype.forEach.call(el.querySelectorAll('input[type=range]'), function (r) {
        var mn = parseFloat(r.min || 0), mx = parseFloat(r.max || 100), v = parseFloat(r.value);
        r.style.setProperty('--fill', (mx > mn ? Math.max(0, Math.min(100, (v - mn) / (mx - mn) * 100)) : 0) + '%');
      });
    }
    el.addEventListener('input', function (e) { if (e.target && e.target.type === 'range') paintRanges(); }, true);
    el.addEventListener('change', function (e) { if (e.target && e.target.type === 'range') paintRanges(); }, true);
    function buildTabs() {
      try { P.tabs = root.YNPanels ? root.YNPanels.build(P) : []; } catch (e) { P.tabs = []; toast('패널을 불러오지 못했습니다: ' + e.message, true); }
      tabsEl.innerHTML = P.tabs.map(function (t) { return '<button class="pv-tabbtn" role="tab" data-tab="' + t.id + '" title="' + h(t.label) + '" aria-label="' + h(t.label) + '"><span>' + (I(t.icon) || t.icon) + '</span><em>' + h(t.short || t.label) + '</em></button>'; }).join('');   // V842 — 짧은 이름 · 넓으면 한 줄, 좁으면 두 줄 격자
      panesEl.innerHTML = P.tabs.map(function (t) { return '<div class="pv-pane" data-pane="' + t.id + '" style="display:none"></div>'; }).join('');
    }
    tabsEl.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('.pv-tabbtn') : null; if (b) showTab(b.dataset.tab); });

    /* ------------------------------------------------------------ 내보내기 · 인쇄 */
    function fname(ext, suffix) { var n = String((sheets[S.sheetIdx].name || '악보')).replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[\\/:*?"<>|]/g, '_'); return n + (suffix || '') + '.' + ext; }
    function saveBlob(blob, name) { var a = doc.createElement('a'); a.href = root.URL.createObjectURL(blob); a.download = name; doc.body.appendChild(a); a.click(); setTimeout(function () { root.URL.revokeObjectURL(a.href); a.remove(); }, 800); }
    function composite(d, pg, scale) {
      var cv = doc.createElement('canvas');
      return renderTo(cv, d, pg, scale).then(function (info) { try { an.drawPage(cv.getContext('2d'), cv.width, cv.height, pg); } catch (e) {} return { cv: cv, info: info }; });
    }
    function exportPng() {
      if (!S.doc) { toast('악보가 열려 있어야 합니다.', true); return Promise.resolve(); }
      toast('그림 파일을 만드는 중…');
      return composite(S.doc, S.page, 2).then(function (r) { return new Promise(function (res, rej) { r.cv.toBlob(function (b) { b ? res(b) : rej(new Error('그림을 만들지 못했습니다')); }, 'image/png'); }); })
        .then(function (b) { saveBlob(b, fname('png', '-' + S.page + '페이지')); toast('필기가 들어간 그림을 저장했습니다.'); }, function (e) { toast('저장하지 못했습니다: ' + e.message, true); });
    }
    function exportPdf(printIt) {
      if (!S.doc) { toast('악보가 열려 있어야 합니다.', true); return Promise.resolve(); }
      var d = S.doc, n = d.n, scale = n > 8 ? 1.3 : n > 4 ? 1.6 : 2;
      return loadScript('/vendor/jspdf.umd.min.js', function () { return !!(root.jspdf && root.jspdf.jsPDF); }).then(function () {
        var pdf = null, i = 1;
        function step() {
          if (i > n) return pdf;
          toast((printIt ? '인쇄 준비' : 'PDF 만드는 중') + '… ' + i + ' / ' + n, false, 8000);
          return composite(d, i, scale).then(function (r) {
            var w = r.info.w, hh = r.info.h, o = w > hh ? 'l' : 'p';
            if (!pdf) pdf = new root.jspdf.jsPDF({ orientation: o, unit: 'pt', format: [w, hh], compress: true }); else pdf.addPage([w, hh], o);
            pdf.addImage(r.cv.toDataURL('image/jpeg', 0.88), 'JPEG', 0, 0, w, hh); r.cv.width = r.cv.height = 1; i++;
            return new Promise(function (res) { setTimeout(res, 0); }).then(step);
          });
        }
        return step();
      }).then(function (pdf) {
        if (!printIt) { pdf.save(fname('pdf', '-필기')); toast('필기가 들어간 PDF 를 저장했습니다.'); return; }
        var url = root.URL.createObjectURL(pdf.output('blob')), fr = doc.createElement('iframe');
        fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0'; fr.src = url; doc.body.appendChild(fr);
        fr.onload = function () { try { fr.contentWindow.focus(); fr.contentWindow.print(); toast('인쇄 창을 열었습니다.'); } catch (e) { pdf.save(fname('pdf', '-필기')); toast('바로 인쇄할 수 없어 PDF 로 저장했습니다. 저장한 파일을 인쇄해 주세요.', true); } setTimeout(function () { fr.remove(); root.URL.revokeObjectURL(url); }, 60000); };
      }).catch(function (e) { toast('만들지 못했습니다: ' + ((e && e.message) || e), true); });
    }

    /* ------------------------------------------------------------ 입력: 클릭 · 스와이프 · 키보드 */
    el.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-a],[data-layout]') : null; if (!b || toolsEl.contains(b)) return;
      if (b.dataset.layout) { applyLayout(b.dataset.layout, true); return; }
      var a = b.dataset.a;
      if (a === 'more') { setMore(!el.classList.contains('pv-moreopen')); return; }
      /* 2026-11 Ark — 위 막대 메시지 · 「⋯」 맨 위 목록 */
      if (a === 'pentools') { setMore(false); setDrawer(false); setTools(el.classList.contains('pv-toolshide'), true); return; }
      if (a === 'msg') { setMore(false); setDrawer(false); if (P.liveMsg) P.liveMsg.open(); else toast('메시지 창을 불러오지 못했습니다. 새로고침해 주세요.', true); return; }
      if (a === 'formedit') { setMore(false); setDrawer(false); if (P.formEdit) P.formEdit.open(b); else showTab('form'); return; }
      if (a === 'rec') { setMore(false); setDrawer(false); if (P.recList) P.recList.open(b); return; }
      if (a === 'ak-ws') { setMore(false); setDrawer(false); setWorship(true); if (S.worship && !S.wsFs) { S.wsFs = true; fsNative(true); } return; }
      if (a === 'ak-click') { setMore(false); setDrawer(false); if (P.clickDock) P.clickDock.open(); else showTab('metro'); return; }
      if (a === 'ak-rec') { setMore(false); setDrawer(false); if (P.liveRec) P.liveRec.open(); else toast('이 기기에서는 녹음을 쓸 수 없어요.', true); return; }
      if (a === 'ak-usage') { setMore(false); setDrawer(false); if (P.liveUsage) P.liveUsage.open(); return; }
      if (a === 'drawer-close') setDrawer(false); else if (a === 'drawer-panel') { setDrawer(false); toggleSide(true); }
      else if (a === 'fixsheet') { setMore(false); setDrawer(false); openSheetFix(); }
      else if (a === 'editsheet') { var ef = sheets[S.sheetIdx]; if (ef && opts.onSheetEdit) { try { opts.onSheetEdit(ef.id, S.page); } catch (er) { toast('편집 창을 열지 못했습니다.', true); } } }
      else if (a === 'prep') { setMore(false); setDrawer(false); prepareAll(); }
      else if (a === 'ws-on') { setMore(false); setDrawer(false); setWorship(true); }
      else if (a === 'ws-off') wsUnlockTap();
      else if (a === 'ks-save') ksSave(); else if (a === 'ks-up') ksStep(1); else if (a === 'ks-down') ksStep(-1); else if (a === 'ks-reset') ksReset();
      else if (a === 'pedal') { setMore(false); setDrawer(false); pedalLearn(); }
      else if (a === 'tomine-menu') { setMore(false); setDrawer(false); toMineCard(); }
      else if (a === 'close') { if (S.worship && !wsSecondTap('close')) return; api.close(); } else if (a === 'prev') prevPage(true); else if (a === 'next') nextPage(true);
      else if (a === 'zin') setZoom(S.zoom * 1.2, true); else if (a === 'zout') setZoom(S.zoom / 1.2, true);
      else if (a === 'spread') toggleSpread();
      else if (a === 'crop') { S.crop = !S.crop; ls('crop', S.crop ? '1' : '0'); S.zoom = 1; syncCropUi(); renderPage(); sendNav(); toast(S.crop ? '여백을 줄여 악보를 크게 보여 줍니다' : '종이 전체를 보여 줍니다'); }
      else if (a === 'zfit') { S.fitUser = true; S.zoom = 1; S.fit = S.fit === 'page' ? 'width' : 'page'; renderPage(); sendNav(); toast(S.fit === 'page' ? '한 페이지가 다 보이게 맞춤' : '가로 폭에 맞춤'); }
      else if (a === 'theme') {                                                  // v6.3 — 라이브 악보도 ☀️ / 🌙 (포털 · 허브와 같은 설정)
        var toLight = doc.documentElement.getAttribute('data-theme') !== 'light';
        try { if (window.YNTheme && window.YNTheme.set) window.YNTheme.set(toLight ? 'light' : 'dark', b); else { if (toLight) doc.documentElement.setAttribute('data-theme', 'light'); else doc.documentElement.removeAttribute('data-theme'); localStorage.setItem('ynTheme', toLight ? 'light' : 'dark'); } } catch (e) {}
        b.innerHTML = themeBtnHtml(toLight);
      }
      else if (a === 'fs') setFs(!S.fs); else if (a === 'fs-bar') fsBar(!el.classList.contains('pv-fsbar-on')); else if (a === 'fs-tools') { setTools(el.classList.contains('pv-toolshide'), false); fsBar(true); } else if (a === 'fs-panel') { toggleSide(); fsBar(true); }
      else if (a === 'pdf') exportPdf(false); else if (a === 'rtmenu') rtOpen(rtPop.hidden); else if (a === 'panel') toggleSide(); else if (a === 'follow') { if (S.manual) setManual(false); else setFollow(!S.follow); } else if (a === 'followm') setFollowM(!S.followM); else if (a && a.indexOf('tab:') === 0) showTab(a.slice(4));
    });
    stage.addEventListener('click', function (e) {
      if (S.layout !== 'tablet' || S.tool !== 'none' || !box.contains(e.target) || S.zoom > 1.05 || e.target.closest('.pv-toast')) return;
      var r = box.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width;
      if (fx < 0.18) prevPage(true); else if (fx > 0.82) nextPage(true);
    });
    /* ---- 손가락 제스처 (폰 · 태블릿) — 옆으로 쓸기 = 페이지 넘기기, 두 손가락 벌리기 · 좁히기 = 확대 · 축소 ----
       · 왼쪽으로 쓸면 다음 페이지, 오른쪽으로 쓸면 이전 페이지 (확대해서 보는 중에는 원래대로 화면을 옮김)
       · 필기 도구를 쓰는 중에는 손가락 한 개는 그리기에 쓰이므로 쓸어 넘기기는 꺼집니다 (펜슬 전용 모드에서는 손가락이 넘기기 · 화면 이동)
       · 두 손가락은 언제나 확대 · 축소 (그리던 획은 버림) */
    var T = null;
    var SWIPE_MIN_DX = 60, SWIPE_MAX_SLOPE = 0.5, SWIPE_ZOOM = 1.05;            // 옆으로 60px 넘게, 세로는 가로의 절반 미만일 때만 페이지 넘김
    /** 페이지 넘김 + 부드러운 슬라이드 — 손가락을 따라 악보가 끌려다니지 않고, 넘어간 뒤 새 페이지가 옆에서 미끄러져 들어옵니다 */
    var slideT = 0;
    function slideFlip(dir) {
      var before = S.page + ':' + S.sheetIdx; dir > 0 ? nextPage(true) : prevPage(true);
      if (before === S.page + ':' + S.sheetIdx) return;                                           // 첫 페이지 · 마지막 페이지라 안 넘어감
      if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      box.classList.remove('pv-slide-n', 'pv-slide-p'); void box.offsetWidth; box.classList.add(dir > 0 ? 'pv-slide-n' : 'pv-slide-p');
      clearTimeout(slideT); slideT = setTimeout(function () { box.classList.remove('pv-slide-n', 'pv-slide-p'); }, 320);
    }
    /** 브라우저가 악보 칸을 스스로 밀지 않게 — 한 페이지가 화면에 다 들어오면(확대 전 · 가로로 넘치지 않음) 터치 스크롤을 아예 끕니다 (아이패드 고무줄 당김 방지) */
    function syncTouch() {
      if (S.dead) return;
      var hx = stage.scrollWidth > stage.clientWidth + 2, vy = stage.scrollHeight > stage.clientHeight + 2, free = S.zoom <= SWIPE_ZOOM && (!hx || !!S.cropNow);   // v6.1 — 여백 자동 맞춤으로 종이 가장자리만 넘치는 것은 "확대"가 아님 → 쓸어 넘기기 그대로
      S.noHx = free; stage.classList.toggle('pv-tx-none', free && !vy); stage.classList.toggle('pv-tx-y', free && vy);
    }
    function tdist(a, b) { return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }
    function tmid(a, b) { return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; }
    function fingerFree() { return S.tool === 'none' || (an.fingerDraws && !an.fingerDraws()); }        // 손가락 한 개를 "쓸기 · 화면 이동"에 써도 되는가
    /* v6.1 — 쓸어 넘기기를 사진 앱처럼: 끄는 동안 페이지가 손가락을 따라오고, 놓으면 넘어가거나 제자리로 돌아옵니다 */
    function canFlip(dir) { return dir > 0 ? (S.page < S.pages || S.sheetIdx < sheets.length - 1) : (S.page > 1 || S.sheetIdx > 0); }
    var dragT = 0;
    function dragMove(x) { clearTimeout(dragT); box.style.transition = 'none'; box.style.transform = 'translateX(' + Math.round(x) + 'px)'; }
    function dragReset(anim) {
      clearTimeout(dragT);
      if (!anim) { box.style.transition = ''; box.style.transform = ''; return; }
      box.style.transition = 'transform .22s cubic-bezier(.2,.8,.2,1)'; box.style.transform = 'translateX(0)';
      dragT = setTimeout(function () { box.style.transition = ''; box.style.transform = ''; }, 240);
    }
    function dragFlip(dir) { clearTimeout(dragT); box.style.transition = ''; box.style.transform = ''; slideFlip(dir); }   // 놓는 순간 넘기고 새 페이지가 옆에서 미끄러져 들어옴
    var lastTap = null;
    function dblTap(t) {
      var now = Date.now();
      if (lastTap && now - lastTap.t < 320 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) {
        lastTap = null;
        var br = box.getBoundingClientRect();
        if (S.zoom > 1.05) { setZoom(1, true); return; }
        S.anchor = { fx: clamp((t.clientX - br.left) / (br.width || 1), 0, 1), fy: clamp((t.clientY - br.top) / (br.height || 1), 0, 1), cx: t.clientX, cy: t.clientY, t: now };
        setZoom(2, true); return;
      }
      lastTap = { t: now, x: t.clientX, y: t.clientY };
    }
    /** 확대 미리보기 — 손가락이 움직이는 대로 매 이벤트마다 스타일을 바꾸지 않고, 화면 프레임마다 마지막 값 하나만 적용 */
    var pvScale = 1, pvRaf = 0, pvTx = 0, pvTy = 0, pvOrg = '50% 0';
    function applyPreview() { pvRaf = 0; box.style.transformOrigin = pvOrg; box.style.transform = (pvScale === 1 && !pvTx && !pvTy) ? '' : (pvTx || pvTy ? 'translate(' + pvTx + 'px,' + pvTy + 'px) ' : '') + 'scale(' + pvScale + ')'; }
    /** tx · ty · org 는 두 손가락 확대에서 "손가락 사이 지점을 중심으로, 손가락이 움직인 만큼 함께" 미리 보여 주기 위한 값 (없으면 예전처럼 위쪽 가운데 기준 크기만) */
    function pinchPreview(scale, tx, ty, org) {
      pvScale = scale; pvTx = tx || 0; pvTy = ty || 0; pvOrg = org || '50% 0';
      if (scale === 1 && !pvTx && !pvTy) { if (pvRaf) { root.cancelAnimationFrame && root.cancelAnimationFrame(pvRaf); pvRaf = 0; } applyPreview(); return; }
      if (!pvRaf) pvRaf = root.requestAnimationFrame ? root.requestAnimationFrame(applyPreview) : (applyPreview(), 0);
    }
    /* ---- 애플 펜슬 손바닥 무시 (Step 2.12) ----
       펜슬이 화면에 닿아 있거나 위에 떠 있는 동안(끝난 뒤 700ms 까지), 그리고 닿는 면이 넓은 터치(손바닥)는 페이지 넘기기 · 화면 이동 · 확대에 쓰지 않고 브라우저 스크롤도 막습니다.
       그리는 캔버스는 처음부터 touch-action:none 이고, 필기 중에는 악보 칸 전체도 잠깁니다(.pv-penlock). */
    var penT = 0, penLockT = 0;
    function penNear() { return Date.now() - penT < 700; }
    function palmTouch(t) { return !!t && Math.max(t.radiusX || 0, t.radiusY || 0) > 44; }      // v6.1 — 아이패드 손가락(반지름 20~40)을 손바닥으로 잘못 보지 않게
    function notePenPtr(e) {
      if (e.pointerType !== 'pen') return;
      penT = Date.now(); if (!stage.classList.contains('pv-penlock')) stage.classList.add('pv-penlock');
      clearTimeout(penLockT); penLockT = setTimeout(function () { stage.classList.remove('pv-penlock'); }, 900);
    }
    ['pointerdown', 'pointermove', 'pointerover', 'pointerup'].forEach(function (n) { stage.addEventListener(n, notePenPtr, true); });
    P.on('close', function () { clearTimeout(penLockT); clearTimeout(dragT); doc.removeEventListener('pointerdown', moreOutside, true); });
    stage.addEventListener('touchstart', function (e) {
      if (S.dead) return;
      var anyPalm = penNear(); if (e.touches.length < 2) for (var pi = 0; pi < e.touches.length && !anyPalm; pi++) anyPalm = palmTouch(e.touches[pi]);   // 두 손가락(확대 · 이동)은 펜슬이 가까울 때만 막음
      if (anyPalm && !(T && T.pinch)) { T = { palm: true }; if (e.cancelable) e.preventDefault(); return; }
      if (T && T.drag) dragReset(false);      // 손바닥 · 펜슬 근처의 터치: 아무 동작도 하지 않음
      if (e.touches.length >= 2) {
        if (an.cancelCurrent) an.cancelCurrent();
        var m0 = tmid(e.touches[0], e.touches[1]), br = box.getBoundingClientRect();
        T = { pinch: true, d0: tdist(e.touches[0], e.touches[1]) || 1, z0: S.zoom, scale: 1, mx0: m0.x, my0: m0.y, mx: m0.x, my: m0.y, sl0: stage.scrollLeft, st0: stage.scrollTop,
          fx: clamp((m0.x - br.left) / (br.width || 1), 0, 1), fy: clamp((m0.y - br.top) / (br.height || 1), 0, 1), zoomed: false };
        if (e.cancelable) e.preventDefault(); return;
      }
      if (e.touches.length === 1) { var t = e.touches[0]; T = { x0: t.clientX, y0: t.clientY, lx: t.clientX, ly: t.clientY, t0: Date.now(), free: fingerFree(), moved: false, axis: null, drag: false }; }
    }, { passive: false });
    stage.addEventListener('touchmove', function (e) {
      if (!T) return;
      if (T.palm) { if (e.cancelable) e.preventDefault(); return; }
      if (T.pinch) {
        if (e.touches.length < 2) return;
        var mm = tmid(e.touches[0], e.touches[1]); T.mx = mm.x; T.my = mm.y;
        T.scale = clamp(tdist(e.touches[0], e.touches[1]) / T.d0, 0.3, 5) ; T.scale = clamp(T.z0 * T.scale, 0.5, 5) / T.z0;      // v6.1 — 사진 앱처럼: 줄이면 잠깐 작아졌다가 놓으면 한 페이지 맞춤으로 돌아옴
        if (!T.zoomed && Math.abs(T.scale - 1) < 0.05) {                                          // 두 손가락 이동 = 화면 밀기 (스크롤) — 손가락 간격이 거의 그대로일 때
          stage.scrollLeft = T.sl0 - (mm.x - T.mx0); stage.scrollTop = T.st0 - (mm.y - T.my0); pinchPreview(1);
        } else {                                                                                   // 간격이 변하면 확대 · 축소 — 손가락 사이 지점을 중심으로, 손가락이 움직인 만큼 함께 이동
          T.zoomed = true; stage.scrollLeft = T.sl0; stage.scrollTop = T.st0;
          pinchPreview(T.scale, mm.x - T.mx0, mm.y - T.my0, (T.fx * 100) + '% ' + (T.fy * 100) + '%');
        }
        if (e.cancelable) e.preventDefault(); return;
      }
      if (e.touches.length !== 1) return;
      var t = e.touches[0]; T.moved = T.moved || Math.abs(t.clientX - T.x0) > 8 || Math.abs(t.clientY - T.y0) > 8;
      /* 축 고정 (Step 2.14) — 10px 이상 움직인 순간 한 번만 정합니다: 세로 흔들림이 가로의 절반 미만(|dy/dx| < 0.5)이면 "가로 쓸기".
         가로 쓸기로 정해지면 (확대하지 않았고 가로로 밀 자리가 없을 때) 브라우저 스크롤 · 고무줄 당김을 막아 악보 페이지가 제자리에 그대로 있습니다. */
      var adx = Math.abs(t.clientX - T.x0), ady = Math.abs(t.clientY - T.y0);
      if (!T.axis && (adx > 10 || ady > 10)) T.axis = adx > 10 && ady < adx * 0.5 ? 'h' : 'v';
      if (T.free && T.axis === 'h' && S.zoom <= SWIPE_ZOOM && S.noHx) {                            // v6.1 — 사진 앱처럼 악보가 손가락을 따라 옆으로 움직임
        if (e.cancelable) e.preventDefault(); T.lx = t.clientX; T.ly = t.clientY;
        var ddx = t.clientX - T.x0, edge = !canFlip(ddx < 0 ? 1 : -1);
        T.drag = true; T.vx = (t.clientX - (T.px == null ? T.x0 : T.px)) / Math.max(1, Date.now() - (T.pt || T.t0)); T.px = t.clientX; T.pt = Date.now();
        dragMove(edge ? ddx * 0.28 : ddx); return;
      }
      if (T.free && S.tool !== 'none') {                                                          // 펜슬 전용 모드 — 캔버스가 브라우저의 스크롤을 막고 있으니 화면 이동은 직접
        stage.scrollLeft -= t.clientX - T.lx; stage.scrollTop -= t.clientY - T.ly; if (e.cancelable) e.preventDefault();
      }
      T.lx = t.clientX; T.ly = t.clientY;
    }, { passive: false });
    function touchDone(e) {
      if (!T) return;
      if (T.palm) { if (!e.touches.length) T = null; return; }
      if (T.pinch) {
        if (e.touches.length >= 2) return;
        var sc = T.scale, tt = T; T = null; pinchPreview(1);
        if (tt.zoomed && Math.abs(sc - 1) > 0.02) {
          var nz = S.zoom * sc; if (nz < 1) nz = 1;                                               // 사진 앱처럼 — 한 페이지보다 작게 놓으면 한 페이지 맞춤으로
          S.anchor = { fx: tt.fx, fy: tt.fy, cx: tt.mx, cy: tt.my, t: Date.now() };              // 다시 그린 뒤 손가락 사이 지점이 손가락이 놓인 자리에 오도록 스크롤 맞춤
          if (Math.abs(nz - S.zoom) > 0.01) setZoom(nz, true);
        }
        return;
      }
      var me = T; if (e.touches.length) return; T = null;
      if (e.type === 'touchcancel' || !me.free || !e.changedTouches.length) { if (me.drag) dragReset(true); return; }
      var t = e.changedTouches[0], dx = t.clientX - me.x0, dy = t.clientY - me.y0, dt = Date.now() - me.t0;
      if (me.drag) {                                                                               // 따라 움직이던 페이지: 충분히 밀었거나 빠르게 튕겼으면 넘기고, 아니면 제자리로
        var wv = stage.clientWidth || 800, dir = dx < 0 ? 1 : -1;
        var go = (Math.abs(dx) > SWIPE_MIN_DX && Math.abs(dy) < Math.abs(dx) * SWIPE_MAX_SLOPE && dt < 800) || Math.abs(dx) > wv * 0.35;   // 빠르게 쓸었거나, 천천히라도 화면의 1/3 넘게 끌었으면
        if (go && canFlip(dir)) dragFlip(dir); else dragReset(true);
        return;
      }
      if (!me.moved && S.tool === 'none' && e.changedTouches.length === 1) { dblTap(t); return; }   // v6.1 — 두 번 톡 = 확대 / 한 페이지 맞춤 (사진 앱처럼)
      if (S.zoom <= SWIPE_ZOOM && Math.abs(dx) > SWIPE_MIN_DX && Math.abs(dy) < Math.abs(dx) * SWIPE_MAX_SLOPE && dt < 800) { slideFlip(dx < 0 ? 1 : -1); }
    }
    stage.addEventListener('touchend', touchDone, { passive: true });
    stage.addEventListener('touchcancel', touchDone, { passive: true });
    stage.classList.add('pv-gest');
    var scT = 0; stage.addEventListener('scroll', function () { clearTimeout(scT); scT = setTimeout(sendNav, 250); });
    stage.addEventListener('wheel', function (e) { if (e.ctrlKey) { e.preventDefault(); wheelZoom(e.deltaY < 0 ? 1.08 : 1 / 1.08); } }, { passive: false });
    /* 글자를 치는 중인지 — 그때는 단축키를 모두 끕니다. (체크박스 · 슬라이더 · 버튼에 초점이 남아 있는 것은 "치는 중"이 아니므로 단축키가 계속 됩니다) */
    var NOTYPE = { checkbox: 1, radio: 1, range: 1, button: 1, submit: 1, reset: 1, color: 1, file: 1, image: 1 };
    var IOSKEY = { UIKeyInputRightArrow: 'ArrowRight', UIKeyInputLeftArrow: 'ArrowLeft', UIKeyInputUpArrow: 'ArrowUp', UIKeyInputDownArrow: 'ArrowDown', UIKeyInputPageUp: 'PageUp', UIKeyInputPageDown: 'PageDown', UIKeyInputEscape: 'Escape', Right: 'ArrowRight', Left: 'ArrowLeft', Up: 'ArrowUp', Down: 'ArrowDown', Esc: 'Escape', Spacebar: ' ' },
        KEYCODE = { 13: 'Enter', 27: 'Escape', 32: ' ', 33: 'PageUp', 34: 'PageDown', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' };
    /** v9.10 — iPad(Safari · 홈 화면 앱)은 블루투스 페달 키를 UIKeyInputRightArrow · Unidentified(keyCode 만) 처럼 보내기도 해서 표준 이름으로 맞춥니다 */
    function keyOf(e) { var k = (e && e.key) || ''; if (IOSKEY[k]) return IOSKEY[k]; if (!k || k === 'Unidentified') { var c = KEYCODE[(e && (e.keyCode || e.which)) || 0]; if (c) return c; } return k; }
    function isTyping(t) {
      if (!t || !t.tagName) return false;
      if (t.classList && t.classList.contains('pv-keysink')) return false;                // v9.12 — 페달 신호를 받는 숨은 칸은 글 쓰는 칸이 아님
      var tag = t.tagName; if (tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return true;
      return tag === 'INPUT' && !NOTYPE[String(t.type || 'text').toLowerCase()];
    }
    var CUE_KEYS = { i: 'intro', c: 'c', p: 'pc', b: 'b', t: 'tag', r: 'repc', k: 'keyup', u: 'build', d: 'die', m: 'inst', e: 'end' };   // V859 — M 인스트루멘탈 · E 엔딩   // V843 — K 키 업 · U 빌드 업 · D 다이 다운
    var VERSE_IDS = ['v1', 'v2', 'v3', 'v4'], verseN = 0, verseSong = -2;
    /* V836 — Enter 를 누르면 이 곡의 송폼(예: Int V1 C V2 C B C) 순서를 따라 한 칸씩 콜아웃합니다. 끝까지 가면 처음으로, 곡을 바꾸면 첫 칸부터 다시.
       송폼이 없는 곡이면 아무 일도 하지 않습니다 (기본 동작 그대로). 마지막 칸에서 한 번 더 누르면 처음으로 돌아가요. */
    var formPos = -1, formPosSong = -2;
    function nextFormCue(back) {
      var toks = formTokens(songs[S.songIdx]); if (!toks.length) return null;
      if (S.songIdx !== formPosSong) { formPosSong = S.songIdx; formPos = back ? 0 : -1; }
      for (var n = 0; n < toks.length; n++) {                                          // 부를 큐가 없는 칸(예: 직접 쓴 빈 칸)은 건너뜀
        formPos = back ? (formPos - 1 + toks.length) % toks.length : (formPos + 1) % toks.length;
        var tok = toks[formPos] || {}, id = cueForToken(toks, formPos) || (tok.custom && tok.k ? tok.k : '');
        if (id) return { id: id, i: formPos };
      }
      return null;
    }
    function cueFromKey(e) {
      var k = e.key; if (!k || e.ctrlKey || e.metaKey || e.altKey) return null;
      if (S.songIdx !== verseSong) { verseSong = S.songIdx; verseN = 0; }                 // 곡이 바뀌면 절 세기를 처음부터
      if (k === 'P') return 'prayer'; if (k === 'R') return 'once';
      if (k === '2' || k === '3') { verseN = +k; return VERSE_IDS[+k - 1]; }        // V859 — 1 은 "1박 다시 맞추기" (1절은 V)
      var lk = k.length === 1 ? k.toLowerCase() : ''; if (e.shiftKey && lk !== 'p' && lk !== 'r') return null;
      if (lk === 'v') { var id = VERSE_IDS[verseN % 4]; verseN++; return id; }          // v 를 누를 때마다 1절 → 2절 → 3절 → 4절
      return CUE_KEYS[lk] || null;
    }
    /** 콜아웃한 자리(악보의 V · C · B … 송폼 라벨)를 1~2초 깜빡여 알려줍니다 */
    var CUE_TAGS = { intro: ['Int', 'Intro'], v1: ['V1', 'V'], v2: ['V2', 'V'], v3: ['V3', 'V'], v4: ['V4', 'V'], cvoice: ['C(Voice)', 'C', 'C1'], c: ['C', 'C1'], c2: ['C2'], c3: ['C3'], pc: ['P', 'PC'], pc2: ['PC2', 'P'], b: ['B'], b2: ['B2', 'B'], itld: ['Itld'], inst: ['Inst'], vamp: ['Turn', 'Vamp'], end: ['End', 'Out', 'Coda'],
      solo: ['Solo'], tag: ['Tag'], repc: ['C', 'C1', 'C2'], halfc: ['C', 'C1'], lastl: [], prayer: ['Prayer', 'Pray'] };
    /** 송폼 칸(i번째)을 지금 위치로 표시 — 송폼 창 · 악보 위 배지에서 밝게 (Enter 로 순서대로 부를 때 어디까지 왔는지 보이게) */
    function flashForm(i) {
      var si = S.songIdx, nodes = el.querySelectorAll('.pv-fb-t[data-s="' + si + '"]');
      Array.prototype.forEach.call(nodes, function (n) { var on = +n.getAttribute('data-i') === i; n.classList.toggle('cur', on); if (on) { n.classList.add('say'); setTimeout(function () { n.classList.remove('say'); }, 1100); } });
      S.formCur = { s: si, i: i };
      try { if (P.sendLead) P.sendLead({ song: si, fi: i }); } catch (e) { /* 리드가 아니면 보내지 않음 */ }   // V842 — 리드가 누른 송폼 위치를 팀 화면에
    }
    /* V842 — 리드가 지금 어느 송폼 칸인지 (다른 사람 화면의 송폼 창 · 배지에 "리드" 표시) */
    function paintLeadPos() {
      var lp = S.leadPos, nodes = el.querySelectorAll('.pv-fb-t[data-i]');
      Array.prototype.forEach.call(nodes, function (n) { var on = !!(lp && +n.getAttribute('data-s') === lp.s && +n.getAttribute('data-i') === lp.i); n.classList.toggle('lead', on); if (on) n.setAttribute('data-lead', lp.by || ''); else n.removeAttribute('data-lead'); });
    }
    P.on('lead', function (st) {
      if (!st || S.manual) return; var me = rt && rt.me ? rt.me.name : '';               // 혼자 보기 — 리드의 송폼 위치 표시도 받지 않음
      if (st.by === me) return;
      if (st.fi >= 0 && st.song >= 0) {
        var changed = !S.leadPos || S.leadPos.s !== st.song || S.leadPos.i !== st.fi;
        S.leadPos = { s: st.song, i: st.fi, by: st.by };
        paintLeadPos();
        if (changed) Array.prototype.forEach.call(el.querySelectorAll('.pv-fb-t.lead'), function (n) { n.classList.remove('say'); void n.offsetWidth; n.classList.add('say'); setTimeout(function () { n.classList.remove('say'); }, 1100); });
      }
      S.leadBy = st.by || ''; paintForm();
    });
    function paintBpm() {                                                              // V844 — BPM 숫자만 그 자리에서 바꿈 (창 전체를 다시 그리지 않음)
      var cb = P.curBpm ? P.curBpm() : null, s0 = songs[S.songIdx] || {}, t = cb ? cb + ' BPM' : (s0.bpm ? s0.bpm + ' BPM' : '');
      Array.prototype.forEach.call(el.querySelectorAll('.pv-form-bpm'), function (n) { if (n.textContent !== t) n.textContent = t; });
    }
    P.on('bpmview', paintBpm);
    function flashCue(id) { var t = CUE_TAGS[String(id || '').replace(/~m\d+$/, '')]; if (!t || !t.length || !an || !an.flashTags) return 0; return an.flashTags(t, 1800); }
    var spaceEaten = false;
    function onKey(e) {
      if (S.dead || isTyping(e.target)) return;
      var k = keyOf(e), mod = e.ctrlKey || e.metaKey;
      if (S.pedalL) { pedalKey(e); return; }                                              // V871 — 페달 맞추는 중
      var pa = pedalAct(e);
      if (pa) { e.preventDefault(); e.stopPropagation(); if (e.repeat || Date.now() - (S.pedalT || 0) < 260) return; S.pedalT = Date.now(); if (pa === 'n') nextPage(true); else prevPage(true); return; }
      if (S.worship) {                                                                   // V871 — 예배 모드: 필기 · 편집 단축키 잠금, Esc 로 닫히지 않음
        if (mod || e.altKey || k === 'Delete' || k === 'Backspace') { if (mod && (k === 'z' || k === 'Z' || k === 'y' || k === 'Y' || k === 'd' || k === 'D')) e.preventDefault(); return; }
        if (k === 'Escape') { e.preventDefault(); if (S.fs) setFs(false); else toast('예배 모드 — 닫으려면 위의 자물쇠를 두 번 눌러 먼저 끄세요', false, 2400); return; }
      }
      if (mod && (k === 'z' || k === 'Z')) { e.preventDefault(); e.shiftKey ? an.redo() : an.undo(); renderTools(); return; }
      if (mod && (k === 'y' || k === 'Y')) { e.preventDefault(); an.redo(); renderTools(); return; }
      if (mod && (k === 'd' || k === 'D') && ((an.selected && an.selected()) || (an.lassoCount && an.lassoCount())) && !opts.readOnly) { e.preventDefault(); if (doCopy()) doPaste(); return; }   // Ctrl/⌘+D = 바로 복제
      if (mod) return;
      if (e.altKey) {                                                                  // 필기 도구 단축키는 Alt+글자 (글자만 누르는 키는 콜아웃에 씁니다)
        var tm = { KeyV: 'none', KeyP: 'pen', KeyH: 'hl', KeyT: 'text', KeyM: 'select', KeyL: 'lasso', KeyC: 'text', KeyS: 'sym', KeyN: 'note', KeyB: 'fbox', KeyE: 'eraser' }[e.code];
        if (tm) { e.preventDefault(); setTool(tm); }
        return;
      }
      if (k === 'Enter' && !e.repeat) {      // Enter = 송폼 순서대로 한 칸씩 콜아웃 (Shift+Enter = 한 칸 뒤로)
        var nf = nextFormCue(e.shiftKey);
        if (nf && nf.id && P.cueKey) { e.preventDefault(); var cr2 = P.cueKey(nf.id); try { P.flashForm && P.flashForm(nf.i); } catch (x) {} if (cr2) { toast('송폼 ' + (nf.i + 1) + '번째 — ' + ((root.YNMetro && root.YNMetro.CUE_BY[nf.id] ? (P.lang() === 'ko' ? root.YNMetro.CUE_BY[nf.id].ko : root.YNMetro.CUE_BY[nf.id].en) : nf.id)), false, 900); } return; }
      }
      if (k === '1' && !e.shiftKey && !e.repeat && P.metroKey) { var r1 = P.metroKey('re'); if (r1) { e.preventDefault(); return; } }   // V859 — 1 = 1박 다시 맞추기 (누른 그 박이 새 1박)
      if ((k === 'n' || k === 'N') && !e.shiftKey && !e.repeat && P.metroKey) { var rn = P.metroKey('count'); if (rn) { e.preventDefault(); return; } }   // V842 — N = 숫자로 세기 (누르는 순간이 1박)
      var cue = cueFromKey(e);                                                         // 콜아웃 단축키 (i v c p b r t · Shift+P 기도 · Shift+R 한 번 더 · 1 2 3 = 1·2·3절)
      if (cue) { if (P.cueKey) { var cr = e.repeat ? { ok: true } : P.cueKey(cue); if (cr) { e.preventDefault(); return; } } return; }
      if ((k === 'Delete' || k === 'Backspace') && an.lassoCount && an.lassoCount()) { e.preventDefault(); an.lassoDelete(); renderTools(); return; }
      if ((k === 'Delete' || k === 'Backspace') && an.selected && an.selected()) { e.preventDefault(); an.deleteSelected(); renderTools(); return; }
      if ((k === 'ArrowRight' || k === 'ArrowLeft') && ytSel && ytBox && ytCtl && ytCtl.step) {          // 유튜브 창이 선택되어 있으면 ← → 는 영상 이동
        ytCtl.step((k === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 15 : 5)); e.preventDefault(); return;
      }
      var map = { ArrowRight: 'n', PageDown: 'n', ArrowLeft: 'p', PageUp: 'p', ArrowUp: 'bu', ArrowDown: 'bd', ' ': 'sp', Spacebar: 'sp', '+': 'zi', '=': 'zi', '-': 'zo', '0': 'zf', Escape: 'esc' };
      var m = map[k]; if (!m) return;
      if (m === 'bu' || m === 'bd' || m === 'sp') {                                    // 클릭: ↑↓ BPM · Space 시작/멈춤 — 클릭을 쓸 수 없으면 원래 동작(스크롤 등) 그대로
        if (!P.metroKey) return;
        var r = m === 'sp' ? (e.repeat ? { ok: true } : P.metroKey('toggle')) : P.metroKey('bpm', (m === 'bu' ? 1 : -1) * (e.shiftKey ? 5 : 1));
        if (!r) return; e.preventDefault(); if (m === 'sp') spaceEaten = true; return;
      }
      e.preventDefault();
      if (m === 'n') nextPage(true); else if (m === 'p') prevPage(true); else if (m === 'zi') setZoom(S.zoom * 1.2, true); else if (m === 'zo') setZoom(S.zoom / 1.2, true);
      else if (m === 'zf') { S.zoom = 1; renderPage(); sendNav(); }
      else if (m === 'esc') { if (S.fs) setFs(false); else if ((an.selected && an.selected()) || (an.lassoCount && an.lassoCount())) { an.deselect(); renderTools(); } else if (el.classList.contains('pv-drawopen')) setDrawer(false); else if (S.tool !== 'none') setTool('none'); else api.close(); } else setTool(m);
    }
    /* 필기 복사 · 붙여넣기 — 앱 안에서 기억한 항목(모양 · 색 그대로) + 시스템 클립보드에도 글을 넣어 둠.
       붙여넣을 때 클립보드 글이 방금 복사한 것이면 그 항목을, 다른 앱에서 복사한 글이면 새 글자로 붙임 */
    var lastClipTxt = null;
    function doCopy(evt) {
      var n = (an.lassoCount && an.lassoCount()) || (an.selected && an.selected() ? 1 : 0); if (!n) { toast('복사할 필기를 먼저 고르세요 (선택 · 올가미 도구).', true, 1800); return false; }
      var t = an.copySelected(); lastClipTxt = t || '[악보 필기]';
      if (evt && evt.clipboardData) { try { evt.clipboardData.setData('text/plain', lastClipTxt); evt.preventDefault(); } catch (x) { /* 무시 */ } }
      else if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(lastClipTxt).catch(function () {}); }
      toast((n > 1 ? n + '개를 ' : '') + '복사했어요 — 다른 페이지 · 다른 곡에서도 빈 곳을 길게 눌러 붙여넣을 수 있어요', false, 2200); renderTools(); return true;
    }
    function doPaste(text, at) {
      if (opts.readOnly) return false;
      var useClip = an.hasClip() && (text == null || text === '' || text === lastClipTxt);
      var it = useClip ? an.paste(at) : (text ? an.pasteText(text, at) : null);
      if (!it) return false;
      if (it.n > 1) { if (S.tool !== 'lasso') setTool('lasso', false, true); an.selectMany(it.ids); }
      else { if (S.tool !== 'select') setTool('select', false, true); an.select && an.select(S.layer, it.id); }
      toast((it.n > 1 ? it.n + '개를 ' : useClip ? '' : '글자로 ') + '붙여넣었어요 — 끌어서 자리를 맞추세요', false, 1600); renderTools(); return true;
    }
    P.copySel = function () { return doCopy(); }; P.pasteAt = function (at) { return doPaste(null, at); };
    P.dupSel = function () { return doCopy() && doPaste(); };
    /* 고른 필기 메뉴(liveplus.js)가 쓰는 동작 */
    P.styleOpen = function (b) { if (TP.pop) TP.pop.toggle(b); };
    P.delSel = function () { var n = an.lassoCount && an.lassoCount(), ok = n ? an.lassoDelete() : an.deleteSelected && an.deleteSelected(); if (ok) toast((n ? ok + '개를 ' : '') + '지웠어요 — ↶ 로 되돌릴 수 있어요', false, 1600); renderTools(); return !!ok; };
    P.selTo = function (ly) {
      if (ly === 'mine') { doToMine(an.lassoCount && an.lassoCount() ? 'lasso' : 'sel'); return; }
      if (onMineSheetSafe()) { toast('🔒 나만 보는 악보의 필기는 팀에 보일 수 없어요.', true, 2400); return; }
      var n = an.moveToTeam ? an.moveToTeam(function (old, c) { S.scopeOf[c.id] = S.scopeOf[old.id] || S.scopeKey; }) : 0;
      if (n) toast((n > 1 ? n + '개를 ' : '') + '팀 모두에게 보이게 했어요 — ↶ 로 되돌릴 수 있어요', false, 2200); renderTools();
    };
    P.selCount = function () { return (an.lassoCount && an.lassoCount()) || (an.selected && an.selected() ? 1 : 0); };
    P.tool = function () { return S.tool; }; P.refreshTools = function () { renderTools(); }; P.setMoreOpen = function (v) { setMore(v); };
    P.toMineAll = function () { toMineCard(); };
    function onCopy(e) { if (S.dead || isTyping(e.target) || !((an.selected && an.selected()) || (an.lassoCount && an.lassoCount()))) return; doCopy(e); }
    function onPaste(e) {
      if (S.dead || opts.readOnly || isTyping(e.target) || !el.isConnected) return;
      var txt = ''; try { txt = (e.clipboardData && e.clipboardData.getData('text/plain')) || ''; } catch (x) { /* 무시 */ }
      if (!an.hasClip() && !txt.trim()) return;
      if (doPaste(txt)) e.preventDefault();
    }
    doc.addEventListener('copy', onCopy); doc.addEventListener('paste', onPaste);
    box.addEventListener('pointerdown', function (e) { if (an && an.markPoint) an.markPoint(e.clientX, e.clientY); }, true);
    function onKeyUp(e) { if (keyOf(e) === ' ' && spaceEaten) { spaceEaten = false; e.preventDefault(); } }   // 버튼에 초점이 있어도 Space 가 그 버튼을 또 누르지 않게
    doc.addEventListener('keyup', onKeyUp);
    el.addEventListener('change', function (e) { var t = e.target; if (t && t.tagName === 'SELECT') { try { t.blur(); } catch (x) {} } });   // 목록을 고른 뒤에도 단축키가 바로 먹도록
    doc.addEventListener('keydown', onKey);
    /* v9.12 — iPad(Safari · 홈 화면 앱)은 블루투스 페달 · 키보드의 키를 "글 쓰는 칸에 초점이 있을 때만" 웹페이지에 넘겨 줍니다
       (2026-10-29 실제 iPad 로 확인: 입력칸에 초점 → ArrowRight 들어옴, 그 밖(body · 일반 칸) → 아무 신호 없음).
       그래서 화상 키보드가 뜨지 않는(inputmode=none) 보이지 않는 입력칸을 두고, 화면을 누를 때마다 그 칸에 초점을 돌려 둡니다.
       iPad 는 손가락으로 누른 그 순간(이벤트 안)에서만 입력칸 초점을 허락하므로 pointerup 안에서 바로 focus 합니다.
       진짜 입력칸(필기 글자 · BPM 숫자 · 검색 …)을 쓰는 중에는 건드리지 않습니다. */
    var keySink = doc.createElement('input'); keySink.type = 'text'; keySink.className = 'pv-keysink'; keySink.tabIndex = -1;
    ['inputmode:none', 'enterkeyhint:done', 'autocomplete:off', 'autocorrect:off', 'autocapitalize:off', 'spellcheck:false', 'aria-hidden:true', 'data-1p-ignore:true', 'data-lpignore:true'].forEach(function (kv) { var i = kv.indexOf(':'); keySink.setAttribute(kv.slice(0, i), kv.slice(i + 1)); });
    keySink.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;border:0;padding:0;margin:0;outline:none;font-size:16px;color:transparent;background:transparent;caret-color:transparent;pointer-events:none;z-index:-1';
    keySink.addEventListener('input', function () { if (keySink.value) keySink.value = ''; });           // Space · 글자 키가 칸에 쌓이지 않게
    el.appendChild(keySink);
    var NAV0 = root.navigator || {}, IOS_KEYS = /iP(ad|hone|od)/.test(NAV0.userAgent || '') || (NAV0.platform === 'MacIntel' && (NAV0.maxTouchPoints || 0) > 1);   // 컴퓨터 · 안드로이드는 원래대로 (한글 입력기 단축키 영향 없게)
    function sinkFocus() {
      if (!IOS_KEYS || S.dead || !keySink.isConnected) return; var a = doc.activeElement;
      if (a === keySink) return;
      if (a && a !== doc.body && (isTyping(a) || a.tagName === 'SELECT' || a.tagName === 'IFRAME')) return;
      try { keySink.focus({ preventScroll: true }); } catch (x) { try { keySink.focus(); } catch (y) {} }
    }
    function onSinkTap(e) {
      var t = e.target; if (isTyping(t) || (t && t.closest && t.closest('select,textarea,input,[contenteditable],iframe,label'))) return;
      sinkFocus();                                                                    // 누른 그 순간에 바로 (iPad 는 나중에 하면 거절)
    }
    el.addEventListener('pointerup', onSinkTap, true);
    el.addEventListener('click', onSinkTap, true);
    setTimeout(sinkFocus, 0);                                                         // 컴퓨터 · 안드로이드는 열자마자 됨 (iPad 는 첫 터치부터)
    var rz = 0, ro = null;
    /* 창 크기 · 화면 회전 · 칸 크기 변화는 마지막 변화 뒤 150ms 가 조용할 때 한 번만 처리 (끌어서 창을 늘리는 동안 매 프레임 다시 계산 · 다시 그리지 않음) */
    function onResize() { clearTimeout(rz); rz = setTimeout(function () { rz = 0; if (S.dead) return; checkCompact(); renderSoon(0); }, 150); }
    root.addEventListener('resize', onResize);
    if (root.ResizeObserver) { ro = new root.ResizeObserver(onResize); ro.observe(stage); }
    /* 화면 켜짐 유지 — 세션 / 연습 화면이 열려 있는 동안 (Wake Lock API → 안 되면 작은 동영상 방식). 다시 보이면 알아서 다시 잡습니다 */
    var wakeCtl = root.YNWake ? root.YNWake.create({ win: root }) : null;
    function requestWake() { if (wakeCtl) wakeCtl.acquire(); }
    function onBeforeUnload() { flushMine(); try { rt && rt.close(); } catch (e) {} }
    root.addEventListener('pagehide', onBeforeUnload);

    /* ============================================================ v6 — 떠 있는 창 (도구 · 클릭 · 송폼 · 타이머)
       · 손잡이(⋮⋮)를 끌어 악보 위 어디든 옮기고, 자리는 이 기기에 기억합니다 (창 크기가 바뀌어도 같은 비율 자리).
       · 위 막대의 ⏱ · 🎼 · 🥁 로 보이기/숨기기. 도구는 ▴ 로 작은 알약으로 접고, 악보의 빈 곳을 톡 치면 접힙니다.
       · 좁은 화면(폰 · 서랍 메뉴)에서는 예전 배치 그대로 (도구는 서랍 · 클릭은 빠른 버튼). */
    var mainEl = $('.pv-main'), FL = {};
    var GRIP = '<span class="pv-grip" data-drag aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>';
    /* 모든 떠 있는 창의 ✕ — 눌러서 닫고, 다시 켜는 단추는 「⋯」 메뉴의 "떠 있는 창" 칸에 있습니다 (자리 · 크기는 그대로 기억) */
    var FLNAME = { form: '송폼 · 곡 정보', metro: '클릭', tools: '필기 도구', timer: '예배 타이머' };
    function fxHtml(k) { return '<button type="button" class="pv-fx" data-fx="' + k + '" aria-label="' + (FLNAME[k] || '') + ' 창 닫기" title="' + (FLNAME[k] || '') + ' 창 닫기 (「⋯」 메뉴에서 다시 켤 수 있어요)">' + I('close') + '</button>'; }
    function flPos(k) { try { var v = JSON.parse(ls('pos.' + k) || 'null'); if (v && isFinite(v.x) && isFinite(v.y)) return v; } catch (e) {} return null; }
    /** 떠 있는 창이 다닐 수 있는 곳 = 악보 칸 (오른쪽 패널 위로는 가지 않음) */
    function flArea() { return { x: stage.offsetLeft, y: stage.offsetTop, w: Math.max(80, stage.offsetWidth), h: Math.max(80, stage.offsetHeight) }; }
    function flPlace(k) {
      var f = FL[k]; if (!f || !f.node.isConnected) return;
      var n = f.node; if (n.offsetParent === null) return;                            // 숨겨져 있으면 다음에
      var A = flArea(), w = n.offsetWidth, hh = n.offsetHeight;
      var p = flPos(k) || f.def();
      n.style.left = Math.round(A.x + clamp(p.x, 0, 1) * Math.max(0, A.w - w)) + 'px';
      n.style.top = Math.round(A.y + clamp(p.y, 0, 1) * Math.max(0, A.h - hh)) + 'px';
    }
    function flPlaceAll() { Object.keys(FL).forEach(flPlace); placePill(); }
    function makeFloat(k, node, def, opt) {
      opt = opt || {};
      node.classList.add('pv-float', 'pv-fl-' + k);
      if (!node.querySelector('[data-drag]') && !opt.whole) node.insertAdjacentHTML('afterbegin', GRIP);
      if (opt.whole) node.setAttribute('data-drag', '');
      if (!opt.keep && node.parentNode !== mainEl) mainEl.appendChild(node);
      FL[k] = { node: node, def: def };
      if (opt.closable) {
        if (!node.querySelector('.pv-fx')) node.insertAdjacentHTML('beforeend', fxHtml(k));
        node.addEventListener('click', function (e) {
          var x = e.target.closest ? e.target.closest('.pv-fx') : null; if (!x || !node.contains(x)) return;
          e.preventDefault(); e.stopPropagation(); closeFloat(k);
        });
      }
      var drag = null;
      node.addEventListener('pointerdown', function (e) {
        var g = e.target.closest ? e.target.closest('[data-drag]') : null;
        if (!g || !node.contains(g) || (opt.whole && e.target.closest('button,select,input,a') && e.target.closest('button,select,input,a') !== node)) return;
        if (!opt.whole && e.target.closest('button,select,input,a') && g.contains(e.target.closest('button,select,input,a'))) return;   // V859 — 손잡이 줄 안의 단추(유튜브 창 닫기 · ↗)는 누르기로
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        var r = node.getBoundingClientRect(), m = mainEl.getBoundingClientRect();
        drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, mx: m.left, my: m.top, moved: false, x0: e.clientX, y0: e.clientY };
        try { node.setPointerCapture(e.pointerId); } catch (x) {}
        node.classList.add('pv-dragging');
      });
      node.addEventListener('pointermove', function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
        drag.moved = true;
        var A = flArea();
        node.style.left = Math.round(clamp(e.clientX - drag.mx - drag.dx, A.x, A.x + Math.max(0, A.w - node.offsetWidth))) + 'px';
        node.style.top = Math.round(clamp(e.clientY - drag.my - drag.dy, A.y, A.y + Math.max(0, A.h - node.offsetHeight))) + 'px';
        if (k === 'tools') placePill();
      });
      function end(e) {
        if (!drag || e.pointerId !== drag.id) return;
        var moved = drag.moved; drag = null; node.classList.remove('pv-dragging');
        try { node.releasePointerCapture(e.pointerId); } catch (x) {}
        if (!moved) { if (opt.onTap) opt.onTap(e); return; }
        var A = flArea();
        ls('pos.' + k, JSON.stringify({ x: Math.round((parseFloat(node.style.left) - A.x) / Math.max(1, A.w - node.offsetWidth) * 1000) / 1000, y: Math.round((parseFloat(node.style.top) - A.y) / Math.max(1, A.h - node.offsetHeight) * 1000) / 1000 }));
      }
      node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
      if (root.ResizeObserver) { try { new root.ResizeObserver(function () { if (!drag) flResize(); }).observe(node); } catch (e) {} }   // 창 크기가 바뀌면(⋯ 펼치기 등) 화면 밖으로 나가지 않게 다시 맞춤
      requestAnimationFrame(function () { flPlace(k); });
      return node;
    }
    /* 접힌 도구 알약(✏️ 도구)은 도크가 있던 자리에 */
    function placePill() {
      if (S.compact || !FL.tools) return;
      var t = FL.tools.node, A = flArea();
      var x = parseFloat(t.style.left), y = parseFloat(t.style.top);
      if (!isFinite(x)) { var p = flPos('tools') || { x: 0.5, y: 0.012 }; x = A.x + p.x * Math.max(0, A.w - 420); y = A.y + p.y * Math.max(0, A.h - 50); }
      toolsBtn.style.left = Math.round(clamp(x, A.x, A.x + Math.max(0, A.w - (toolsBtn.offsetWidth || 110)))) + 'px';
      toolsBtn.style.top = Math.round(clamp(y, A.y, A.y + Math.max(0, A.h - (toolsBtn.offsetHeight || 44)))) + 'px';
    }
    /* 접힌 도구 알약도 끌어서 옮길 수 있습니다 — 짧게 톡 치면 도구가 펴지고, 4px 이상 끌면 이동 (자리는 이 기기에 기억) */
    (function () {
      var d = null;
      toolsBtn.style.touchAction = 'none';
      toolsBtn.addEventListener('pointerdown', function (e) {
        if (S.compact || (e.pointerType === 'mouse' && e.button !== 0) || !e.isPrimary) return;
        var r = toolsBtn.getBoundingClientRect(), m = mainEl.getBoundingClientRect();
        d = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top, mx: m.left, my: m.top, x0: e.clientX, y0: e.clientY, moved: false };
        try { toolsBtn.setPointerCapture(e.pointerId); } catch (x) {}
      });
      toolsBtn.addEventListener('pointermove', function (e) {
        if (!d || e.pointerId !== d.id) return;
        if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 4) return;
        d.moved = true; toolsBtn.classList.add('pv-dragging'); e.preventDefault();
        var A = flArea();
        toolsBtn.style.left = Math.round(clamp(e.clientX - d.mx - d.dx, A.x, A.x + Math.max(0, A.w - toolsBtn.offsetWidth))) + 'px';
        toolsBtn.style.top = Math.round(clamp(e.clientY - d.my - d.dy, A.y, A.y + Math.max(0, A.h - toolsBtn.offsetHeight))) + 'px';
        if (FL.tools) { FL.tools.node.style.left = toolsBtn.style.left; FL.tools.node.style.top = toolsBtn.style.top; }     // 도구가 다시 펴질 때 같은 자리에서
      });
      function end(e) {
        if (!d || e.pointerId !== d.id) return;
        var x = d; d = null; toolsBtn.classList.remove('pv-dragging'); try { toolsBtn.releasePointerCapture(e.pointerId); } catch (y) {}
        if (!x.moved) return;
        S.pillMoved = Date.now();                                                         // 뒤따라오는 click 은 "펴기"로 처리하지 않음
        var A = flArea(), w = FL.tools && FL.tools.node.offsetWidth ? FL.tools.node.offsetWidth : toolsBtn.offsetWidth, hh = FL.tools && FL.tools.node.offsetHeight ? FL.tools.node.offsetHeight : toolsBtn.offsetHeight;
        ls('pos.tools', JSON.stringify({ x: Math.round((parseFloat(toolsBtn.style.left) - A.x) / Math.max(1, A.w - w) * 1000) / 1000, y: Math.round((parseFloat(toolsBtn.style.top) - A.y) / Math.max(1, A.h - hh) * 1000) / 1000 }));
      }
      toolsBtn.addEventListener('pointerup', end); toolsBtn.addEventListener('pointercancel', end);
    })();
    /* 보이기 / 숨기기 (위 막대 ⏱ · 🎼 · 🥁) */
    var SHOWS = [['form', 'form', '송폼 · 곡 정보'], ['metro', 'metronome', '클릭']];        // v9.7 — 예배 타이머 단추 뺌
    var SHOW_DEF = { timer: false, form: true, metro: false };            // 저장된 값이 없을 때의 기본 (v11) — 타이머 · 클릭 창은 꺼짐, 클릭은 송폼 창 안의 동그라미(축소형)만
    /** 떠 있는 창이 지금 보이는지 (필기 도구 = 막대가 펴져 있는지 · 타이머 = 저장된 값) */
    function winOn(k) { if (k === 'tools') return !el.classList.contains('pv-toolshide'); if (k === 'timer') return ls('show.timer') !== '0'; return showOn(k); }
    /** ✕ — 창 하나를 닫음 (악보 · 필기 · 클릭 동작에는 영향 없음, 보이기만 끔) */
    function closeFloat(k) {
      if (S.dead) return;
      if (k === 'tools') setTools(false, true); else { ls('show.' + k, '0'); paintShows(); }
      toast((FLNAME[k] || '') + ' 창을 닫았습니다 — 「⋯」 메뉴 › 떠 있는 창에서 다시 켤 수 있어요', false, 2800);
    }
    function showOn(k) { var v = ls('show.' + k); if (v !== null) return v !== '0'; if (S.compact) return k === 'metro'; return SHOW_DEF[k] !== false; }     // V836 — 폰(좁은 화면)은 처음에 클릭 창만 떠 있음
    function paintShows() {
      SHOWS.forEach(function (s) {
        var on = winOn(s[0]); if (s[0] !== 'tools') el.classList.toggle('pv-hide-' + s[0], !on);
        var b = el.querySelector('.pv-flt[data-k="' + s[0] + '"]'); if (b) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.title = s[2] + (on ? ' 숨기기' : ' 보이기'); }
      });
    }
    var fltGrp = doc.createElement('div'); fltGrp.className = 'pv-grp pv-flts'; fltGrp.setAttribute('role', 'group'); fltGrp.setAttribute('aria-label', '떠 있는 창 보이기');
    SHOWS.push(['tools', 'pen', '필기 도구']);
    fltGrp.innerHTML = '<div class="pv-fltlabel" role="presentation">떠 있는 창</div>' + SHOWS.map(function (s) { return '<button type="button" class="pv-b pv-flt" data-k="' + s[0] + '" aria-pressed="true" aria-label="' + s[2] + ' 창" title="' + s[2] + '">' + I(s[1]) + '<span class="pv-mt">' + s[2] + ' 창</span></button>'; }).join('');
    (function () { var ac = el.querySelector('.pv-acts'); if (ac) ac.insertBefore(fltGrp, ac.querySelector('.pv-mpdf')); else $('.pv-top').insertBefore(fltGrp, $('.pv-fsbtn')); })();     // v9.16 — 떠 있는 창 보이기는 「⋯」 안에
    fltGrp.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.pv-flt') : null; if (!b) return;
      var k = b.getAttribute('data-k'), on = !winOn(k);
      if (k === 'tools') setTools(on, true); else { ls('show.' + k, on ? '1' : '0'); paintShows(); }
      if (on && k !== 'tools') requestAnimationFrame(function () { flPlace(k); });
      toast((SHOWS.filter(function (s) { return s[0] === k; })[0] || [])[2] + (on ? ' 창 보이기' : ' 창 숨김') + (on ? '' : ' — 「⋯」 메뉴에서 다시 켭니다'), false, 1400);
    });
    /* 송폼 · 곡 정보 창 (악보 본문 대신 떠 있는 카드) */
    var formEl = doc.createElement('div'); formEl.className = 'pv-form'; formEl.setAttribute('aria-live', 'polite');
    /* v7.3 — 송폼 칸을 누르면 그 자리를 보이스로 콜아웃 (V1 → "Verse 1") + 악보 안의 같은 송폼 라벨 깜빡임 (기존 콜아웃 · 깜빡임 그대로 사용) */
    formEl.addEventListener('click', function (e) {
      var sp = e.target && e.target.closest ? e.target.closest('.pv-fb-t[data-i]') : null; if (!sp || S.dead) return;
      var si = +sp.getAttribute('data-s'), ti = +sp.getAttribute('data-i'), toks = formTokens(songs[si]), cue = cueForToken(toks, ti);
      if (si === S.songIdx) { formPosSong = si; formPos = ti; flashForm(ti); }                              // 칸을 직접 눌렀으면 Enter 는 그 다음 칸부터
      if (!cue && toks[ti] && toks[ti].custom && toks[ti].k) cue = toks[ti].k;                              // 직접 입력한 칸은 글자 그대로 음성 안내 (송폼 패널과 같게)
      sp.classList.add('say'); setTimeout(function () { sp.classList.remove('say'); }, 1100);
      if (!cue) { try { an && an.flashTags && an.flashTags([toks[ti] && toks[ti].k], 1800); } catch (x) {} toast('"' + sp.getAttribute('data-k') + '" 은(는) 음성 콜아웃이 없어 악보에서만 깜빡입니다.', false, 1400); return; }
      var r = P.cueKey ? P.cueKey(cue) : null;
      if (!r) { toast('클릭 도구를 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.', true); return; }
    });
    function paintForm() {
      if (S.dead) return;
      var i = S.songIdx, s = i >= 0 ? songs[i] : null;
      // V842 → V844 — 지금 BPM 은 따로 칸(pv-form-bpm)에 넣고 그 자리만 바꿉니다 (BPM 이 바뀔 때마다 송폼 창 전체를 다시 그리면 −/+ 를 누르고 있던 손이 풀린 걸 못 알아채 BPM 이 계속 내려가던 문제)
      var meta = s ? [s.key ? 'Key ' + h(s.key) : '', '<span class="pv-form-bpm"></span>', S.leadBy ? '리드 ' + h(S.leadBy) : ''].filter(Boolean).join(' · ') : '';
      var i2 = spreadOn() ? rightBadgeIdx() : -1;
      var h2 = i2 >= 0 && i2 !== i ? '<div class="pv-form-2"><b>' + h((songs[i2] || {}).title || '') + '</b>' + formBadgeHtml(i2) + '</div>' : '';
      var html = s ? '<div class="pv-form-h"><b>' + h(s.title || '') + '</b>' + (meta ? '<small>' + meta + '</small>' : '') + '</div>' + (formBadgeHtml(i) || '<span class="pv-form-none">송폼 없음</span>') + h2 : '<span class="pv-form-none">곡을 고르면 송폼이 여기에 보입니다</span>';
      if (formEl.getAttribute('data-h') !== html) {
        formEl.innerHTML = GRIP + '<div class="pv-form-b">' + html + '</div>' + fxHtml('form') + '<span class="pv-rsz" aria-hidden="true" title="끌어서 크기 조절 (두 번 누르면 처음 크기)"></span>'; formEl.setAttribute('data-h', html);
        if (S.formCur && S.formCur.s === i) { var cn = formEl.querySelector('.pv-fb-t[data-i="' + S.formCur.i + '"]'); if (cn) cn.classList.add('cur'); }
        paintLeadPos();
        if (mcApi) formEl.insertBefore(mcApi.el, formEl.children[1]);                                  // v6.1 — 클릭 동그라미
        if (fsApi) { var fh = formEl.querySelector('.pv-form-h'); if (fh) fh.parentNode.insertBefore(fsApi.el, fh.nextSibling); else if (fsApi.el.parentNode) fsApi.el.parentNode.removeChild(fsApi.el); fsApi.sync(); }
        requestAnimationFrame(function () { flPlace('form'); });
      }
      paintBpm();
    }
    /* 클릭 창 — 라이브 컨트롤(▶ · BPM · 콜아웃)을 도구 도크에서 떼어 따로 띄웁니다 */
    /* v6.1 — 송폼 창 크기 조절: 오른쪽 아래 모서리를 끌면 옆으로 = 폭(두 줄 → 한 줄), 위아래로 = 글자 크기. 이 기기에 기억 */
    var mcApi = null, fsApi = null;
    function formSize() { try { var v = JSON.parse(ls('size.form') || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } }
    function applyFormSize() {
      var v = formSize();
      formEl.style.width = v && v.w ? Math.round(v.w) + 'px' : ''; formEl.style.maxWidth = v && v.w ? 'none' : '';
      formEl.style.setProperty('--pvfs', v && v.s ? String(v.s) : '1');
    }
    (function () {
      var rs = null;
      formEl.addEventListener('pointerdown', function (e) {
        if (!e.target.closest || !e.target.closest('.pv-rsz')) return;
        e.preventDefault(); e.stopPropagation();
        var r = formEl.getBoundingClientRect(), v = formSize() || {};
        rs = { id: e.pointerId, x0: e.clientX, y0: e.clientY, w0: r.width, s0: +v.s || 1 };
        try { formEl.setPointerCapture(e.pointerId); } catch (x) {}
        formEl.classList.add('pv-resizing');
      });
      formEl.addEventListener('pointermove', function (e) {
        if (!rs || e.pointerId !== rs.id) return;
        var A = flArea(), w = clamp(rs.w0 + (e.clientX - rs.x0), 190, Math.max(220, A.w - 8)), s = Math.round(clamp(rs.s0 * (1 + (e.clientY - rs.y0) / 260), 0.8, 1.8) * 100) / 100;
        rs.w = w; rs.s = s; formEl.style.width = Math.round(w) + 'px'; formEl.style.maxWidth = 'none'; formEl.style.setProperty('--pvfs', String(s));
      });
      function end(e) {
        if (!rs || e.pointerId !== rs.id) return;
        var x = rs; rs = null; formEl.classList.remove('pv-resizing'); try { formEl.releasePointerCapture(e.pointerId); } catch (y) {}
        if (x.w) { ls('size.form', JSON.stringify({ w: Math.round(x.w), s: x.s || x.s0 })); flResize(); }
      }
      formEl.addEventListener('pointerup', end); formEl.addEventListener('pointercancel', end);
      formEl.addEventListener('dblclick', function (e) { if (e.target.closest && e.target.closest('.pv-rsz')) { ls('size.form', ''); applyFormSize(); flResize(); } });
    })();
    /* v6.4 — 필기 도구 창 폭 조절: 오른쪽 가장자리의 손잡이를 끌어 폭을 바꿉니다. 폭이 모자라면 도구가 다음 줄로 내려옵니다(옆으로 잘리지 않음). 이 기기에 기억 */
    function toolsSize() { try { var v = JSON.parse(ls('size.tools') || 'null'); return v && +v.w > 0 ? v : null; } catch (e) { return null; } }
    function applyToolsSize() { var v = toolsSize(); toolsEl.style.width = v ? Math.round(v.w) + 'px' : ''; toolsEl.style.maxWidth = v ? 'none' : ''; }
    function addToolsRsz(host) { if (host && !host.querySelector(':scope > .pv-rszw')) { var r = doc.createElement('span'); r.className = 'pv-rszw'; r.setAttribute('aria-hidden', 'true'); r.title = '끌어서 폭 조절 (두 번 누르면 처음 폭)'; host.appendChild(r); } }
    (function () {
      var rs = null;
      toolsEl.addEventListener('pointerdown', function (e) {
        if (!e.target.closest || !e.target.closest('.pv-rszw')) return;
        e.preventDefault(); e.stopPropagation();
        rs = { id: e.pointerId, x0: e.clientX, w0: toolsEl.getBoundingClientRect().width };
        try { toolsEl.setPointerCapture(e.pointerId); } catch (x) {} toolsEl.classList.add('pv-resizing');
      });
      toolsEl.addEventListener('pointermove', function (e) {
        if (!rs || e.pointerId !== rs.id) return;
        var A = flArea(), w = clamp(rs.w0 + (e.clientX - rs.x0), 200, Math.max(220, A.w - 8)); rs.w = w; toolsEl.style.width = Math.round(w) + 'px'; toolsEl.style.maxWidth = 'none';
      });
      function end(e) {
        if (!rs || e.pointerId !== rs.id) return; var x = rs; rs = null; toolsEl.classList.remove('pv-resizing'); try { toolsEl.releasePointerCapture(e.pointerId); } catch (y) {}
        if (x.w) { ls('size.tools', JSON.stringify({ w: Math.round(x.w) })); flResize(); }
      }
      toolsEl.addEventListener('pointerup', end); toolsEl.addEventListener('pointercancel', end);
      toolsEl.addEventListener('dblclick', function (e) { if (e.target.closest && e.target.closest('.pv-rszw')) { ls('size.tools', ''); applyToolsSize(); flResize(); } });
    })();
    var metroEl = doc.createElement('div'); metroEl.className = 'pv-metro'; metroEl.setAttribute('role', 'group'); metroEl.setAttribute('aria-label', '클릭');
    /* V838 — 클릭 창을 콜아웃까지 펼쳤을 때 크기 조절: 오른쪽 아래 손잡이를 끌면 너비(과 버튼 크기) · 콜아웃 칸 높이가 바뀝니다.
       이 기기에 기억하고, 두 번 누르면 처음 크기로. 접힌 상태(▶ · BPM · − +)의 크기는 그대로입니다. */
    function metroSize() { try { var v = JSON.parse(ls('size.metro') || 'null'); return v && +v.w > 0 ? v : null; } catch (e) { return null; } }
    function applyMetroSize() {
      var v = metroSize(); metroEl.classList.toggle('pv-msized', !!v);
      if (v) { metroEl.style.setProperty('--mw', Math.round(v.w) + 'px'); metroEl.style.setProperty('--mh', Math.round(v.h || 320) + 'px'); metroEl.style.setProperty('--ms', String(v.s || 1)); }
      else { metroEl.style.removeProperty('--mw'); metroEl.style.removeProperty('--mh'); metroEl.style.removeProperty('--ms'); }
    }
    (function () {
      var h = doc.createElement('span'); h.className = 'pv-rsz pv-mrsz'; h.setAttribute('aria-hidden', 'true'); h.title = '끌어서 크기 조절 (두 번 누르면 처음 크기)'; metroEl.appendChild(h);
      var rs = null;
      var lastDown = 0;
      metroEl.addEventListener('pointerdown', function (e) {
        if (!e.target.closest || !e.target.closest('.pv-mrsz')) return;
        e.preventDefault(); e.stopPropagation();
        var now = Date.now(); if (now - lastDown < 380) { lastDown = 0; ls('size.metro', ''); applyMetroSize(); flResize(); return; }      // 두 번 톡 = 처음 크기로
        lastDown = now;
        var cues = metroEl.querySelector('.pv-lv-cues'), v = metroSize() || {};
        rs = { id: e.pointerId, x0: e.clientX, y0: e.clientY, w0: metroEl.getBoundingClientRect().width, h0: cues ? cues.getBoundingClientRect().height : 300, w: 0 };
        try { metroEl.setPointerCapture(e.pointerId); } catch (x) {}
        metroEl.classList.add('pv-resizing');
      });
      metroEl.addEventListener('pointermove', function (e) {
        if (!rs || e.pointerId !== rs.id) return;
        var A = flArea(), w = clamp(rs.w0 + (e.clientX - rs.x0), 250, Math.max(260, A.w - 8)), hh = clamp(rs.h0 + (e.clientY - rs.y0), 90, Math.max(120, Math.round(A.h * 0.85))), sc = Math.round(clamp(w / 460, 0.85, 1.5) * 100) / 100;
        rs.w = w; rs.h = hh; rs.s = sc;
        metroEl.classList.add('pv-msized'); metroEl.style.setProperty('--mw', Math.round(w) + 'px'); metroEl.style.setProperty('--mh', Math.round(hh) + 'px'); metroEl.style.setProperty('--ms', String(sc));
      });
      function end(e) {
        if (!rs || e.pointerId !== rs.id) return;
        var x = rs; rs = null; metroEl.classList.remove('pv-resizing'); try { metroEl.releasePointerCapture(e.pointerId); } catch (y) {}
        if (x.w) { ls('size.metro', JSON.stringify({ w: Math.round(x.w), h: Math.round(x.h), s: x.s })); flResize(); }
      }
      metroEl.addEventListener('pointerup', end); metroEl.addEventListener('pointercancel', end);
      applyMetroSize();
    })();
    function setupFloats() {
      makeFloat('tools', toolsEl, function () { return { x: 0.5, y: 0.012 }; }, { keep: true });
      makeFloat('metro', metroEl, function () { return { x: 0.02, y: 0.985 }; }, { closable: true });
      makeFloat('form', formEl, function () { return S.compact ? { x: 0.98, y: 0.86 } : S.narrow ? { x: 0.985, y: 0.075 } : { x: 0.985, y: 0.1 }; }, { closable: true });
      if (timerBar && timerBar.el) {
        makeFloat('timer', timerBar.el, function () { return S.compact ? { x: 0.02, y: 0.985 } : { x: 0.985, y: 0.985 }; }, { closable: true });
        SHOWS.push(['timer', 'timer', '예배 타이머']);
        fltGrp.insertAdjacentHTML('beforeend', '<button type="button" class="pv-b pv-flt" data-k="timer" aria-pressed="true" aria-label="예배 타이머 창" title="예배 타이머">' + I('timer') + '<span class="pv-mt">예배 타이머 창</span></button>');
        try { if (S.compact && timerBar.miniSaved() === null) timerBar.setMini(true, false); } catch (e) {}     // 좁은 화면은 처음에 작게 (예배 경과만)
      }
      P.on('toolsrender', function (host) { if (host && !host.querySelector(':scope > .pv-grip')) host.insertAdjacentHTML('afterbegin', GRIP); addToolsRsz(host); });
      addToolsRsz(toolsEl); applyToolsSize();
      if (!toolsEl.querySelector(':scope > .pv-grip')) toolsEl.insertAdjacentHTML('afterbegin', GRIP);
      P.floatWin = function (k, node, def) { return makeFloat(k, node, def); };            // v6.1 — 패널이 만드는 떠 있는 창 (시작음 피아노)
      P.floatPlace = function (k) { requestAnimationFrame(function () { flPlace(k); }); };
      try { if (P.metroCircle) mcApi = P.metroCircle(); } catch (e) { mcApi = null; }
      try { if (P.metroHeader) P.metroHeader($('.pv-metbtn')); } catch (e) { /* 위 막대 클릭 단추가 없어도 송폼 창 · 패널의 클릭은 그대로 */ }
      try { if (root.YNClickDock) root.YNClickDock.mount(P); } catch (e) { /* V1300 — 클릭 · BPM 컨트롤 바가 없어도 위 막대 · 패널의 클릭은 그대로 */ }
      try { if (root.YNLiveUsage) root.YNLiveUsage.mount(P); } catch (e) { /* V1310 — 사용 기록은 덤: 실패해도 라이브 악보는 그대로 */ }
      try { if (root.YNLivePlus) root.YNLivePlus.mount(P); } catch (e) { if (root.console) root.console.warn('[liveplus]', e); }      // 2026-12-22 — 레코딩 목록 · BPM 알림 · 송폼 고치기 · 고른 필기 메뉴
      try { if (root.YNLiveArk) root.YNLiveArk.mount(P); } catch (e) { /* 2026-11 Ark — 메시지 · 연습 녹음 · 곡 고르기 팝업 · 폰 아래 막대는 덤 */ }
      P.on('page', pushAt); P.on('sheet', pushAt); P.on('song', pushAt);                     // 2026-11 — 「함께」 목록에 내가 보는 페이지 (1.5초 모아서)
      try { if (P.beatStrip) fsApi = P.beatStrip('form'); } catch (e) { fsApi = null; }      // V848 — 송폼 창: 저장 · 박 흐름 · 1234 · 1박 · ×2 · 숫자로 · 3·2·1
      applyFormSize(); paintShows(); paintForm();
      P.on('song', paintForm); P.on('page', paintForm); P.on('sheet', paintForm); P.on('songedit', paintForm); P.on('songs', paintForm);   // V838 — 송폼을 고치면 떠 있는 송폼 창도 바로 바뀜
      root.addEventListener('resize', flResize);
      if (root.ResizeObserver) { flRo = new root.ResizeObserver(flResize); flRo.observe(mainEl); }
    }
    var flRt = 0, flRo = null;
    function flResize() { if (flRt) return; flRt = requestAnimationFrame(function () { flRt = 0; if (!S.dead) flPlaceAll(); }); }
    P.on('close', function () { root.removeEventListener('resize', flResize); if (flRo) flRo.disconnect(); });
    /* 악보의 빈 곳을 톡 → 도구 접기 (이동 · 선택 모드에서) · 펜슬 전용 모드에서 손가락 톡 → 선택·이동 */
    var tapD = null, lpT = 0, lpFired = 0;
    stage.addEventListener('pointerdown', function (e) {
      tapD = (e.isPrimary && !(e.target.closest && e.target.closest('.pv-float,.an-editor,.pv-sympop,.pv-toolsbtn,button,select,input'))) ? { x: e.clientX, y: e.clientY, t: Date.now(), sel: !!(an.selected && an.selected()), tool: S.tool, type: e.pointerType, id: e.pointerId } : null;
      clearTimeout(lpT); lpT = 0;
      /* V870 — 이동 도구로 악보의 코드 글자를 길게(0.6초) 누르면 → 그 자리에 코드 직접 넣기 · 고치기 (자동 인식이 놓친 코드) */
      if (tapD && tapD.tool === 'none' && S.tool === 'none' && !opts.readOnly && !S.worship && !(e.target.closest && e.target.closest('.hm-edbox,.hm-pop,textarea,a'))) {
        var d0 = tapD;
        lpT = setTimeout(function () {
          lpT = 0; if (tapD !== d0 || S.dead || S.tool !== 'none') return;
          var hz = null; try { hz = P.ensureTab ? P.ensureTab('harmony') : null; } catch (x) { hz = null; }
          if (hz && hz.addChordAt && hz.addChordAt(d0.x, d0.y)) { tapD = null; lpFired = Date.now(); try { if (navigator.vibrate) navigator.vibrate(12); } catch (x) { /* 지원 안 함 */ } }
        }, 600);
      }
    }, true);
    stage.addEventListener('pointermove', function (e) { if (lpT && tapD && e.pointerId === tapD.id && Math.hypot(e.clientX - tapD.x, e.clientY - tapD.y) > 8) { clearTimeout(lpT); lpT = 0; } }, true);
    stage.addEventListener('pointercancel', function () { clearTimeout(lpT); lpT = 0; }, true);
    stage.addEventListener('contextmenu', function (e) { if (Date.now() - lpFired < 1200 || lpT) e.preventDefault(); }, true);     // 길게 누를 때 뜨는 브라우저 메뉴 막기
    /* v8.15 — 애플 펜슬로 악보에 그냥 쓰면 바로 펜으로 그려집니다 (도구를 열어 펜을 고르지 않아도).
       "이동"(손바닥) 도구일 때만 — 선택 · 글자 · 코드 등 일부러 고른 도구는 그대로 둡니다. 도구가 접혀 있어도 되고, 첫 획부터 이어서 그려집니다. */
    stage.addEventListener('pointerdown', function (e) {
      if (S.dead || S.worship || e.pointerType !== 'pen' || S.tool !== 'none' || !e.isPrimary) return;
      if (e.target.closest && e.target.closest('.pv-float,.an-editor,.pv-sympop,.pv-toolsbtn,button,select,input,a,textarea')) return;
      if (e.button > 0 && e.button !== 5) return;
      setTool('pen', false, true);
      if (an.beginExternal) an.beginExternal(e);
      if (!S.penAutoHint) { S.penAutoHint = true; toast('✏️ 펜슬로 바로 쓰면 펜으로 그려져요 — 손가락으로 화면을 옮기려면 도구에서 “이동”을 고르세요', false, 3400); }
    }, true);
    stage.addEventListener('pointerup', function (e) {
      clearTimeout(lpT); lpT = 0;
      if (Date.now() - lpFired < 1500) { lpFired = 0; try { var hz2 = P.ensureTab ? P.ensureTab('harmony') : null; if (hz2 && hz2.focusEditor) hz2.focusEditor(); } catch (x) { /* 무시 */ } }     // 손을 뗄 때 입력칸에 초점 (아이패드 키보드는 손을 뗀 순간에만 열림)
      var d = tapD; tapD = null;
      if (!d || e.pointerId !== d.id || S.dead) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || Date.now() - d.t > 400) return;
      /* V849 — 이동 도구로 악보의 코드 글자를 톡 → 피아노로 그 코드 (화음 탭에서 분석해 둔 페이지) */
      if (d.tool === 'none' && S.tool === 'none' && !S.worship) { try { var hz = P.ensureTab ? P.ensureTab('harmony') : null; if (hz && hz.chordTap && hz.chordTap(e.clientX, e.clientY, d.type !== 'mouse')) return; } catch (x) { /* 화음 도구가 없어도 화면은 계속 */ } }
      /* V848 — 이동 도구로 필기를 톡 → 누가 썼는지 잠깐 (이름표) */
      if (d.tool === 'none' && S.tool === 'none' && an && an.peekAt && an.peekAt(e.clientX, e.clientY, d.type === 'touch')) return;
      /* v6.9 — 악보의 아무 곳이나 톡 치면 열려 있던 메뉴(🛠 서랍 · ⋯ 더보기 · 태블릿의 옆 패널: 필기 · 송폼 · 클릭 …)가 다시 숨겨집니다 */
      var closed = false;
      if (S.compact && el.classList.contains('pv-drawopen')) { setDrawer(false); closed = true; }
      if (el.classList.contains('pv-moreopen')) { setMore(false); closed = true; }
      if (!S.fs && !S.compact && S.layout !== 'computer' && el.classList.contains('pv-sideopen')) { toggleSide(false); closed = true; }
      if (S.fs || S.compact || closed) return;
      /* v6.9 — 예전에는 펜슬 전용 모드에서 손가락으로 톡 치면 어떤 도구든 "선택·이동"으로 바뀌어, 글자 · 코드를 놓을 수 없고 펜 · 형광펜도 풀렸습니다.
         이제 펜 · 형광펜은 도구를 그대로 유지하고(손가락은 화면 이동에만), 글자 · 코드 · 기호 · 송폼은 톡 치면 그 자리에 만들어집니다 (anno.js). */
      /* v8.15 — 펜슬 전용 모드(이 기기에서 펜슬을 쓴 적이 있음)에서는 펜 · 형광펜 · 지우개 도구인 채로 악보 아무 곳이나 손가락으로 톡 쳐도 도구가 접힙니다 ("이동" 도구로 바꾸지 않아도) */
      if (d.type === 'touch' && (d.tool === 'pen' || d.tool === 'hl' || d.tool === 'eraser') && an.fingerDraws && !an.fingerDraws() && S.tool === d.tool && !penNear()) {
        if (S.dockMore) { setDockMore(false, true); return; }
        if (!el.classList.contains('pv-toolshide')) { setTools(false, false); return; }
        if (!S.penHint) { S.penHint = true; toast('✏️ 펜슬 전용 모드예요 — 손가락으로도 쓰려면 ⚙ 설정 › 펜 입력 › “손가락도 그림”', false, 3200); }
      }
      if ((d.tool === 'none' || d.tool === 'select') && S.tool === d.tool && !d.sel && !(an.selected && an.selected())) {
        if (S.dockMore) setDockMore(false, true);
        else if (!el.classList.contains('pv-toolshide')) { setTools(false, false); }
      }
    });

    /* ------------------------------------------------------------ 시작 · 닫기 */

    /* ============================================================ V871 — 예배 모드 · 예배 전 전체 준비 · 페달
       가볍게: 새 라이브러리 없이 기존 함수만 씀. 준비는 한 번에 한 악보 · 한 페이지씩, 화면을 넘기거나 필기하는 동안에는 쉬었다가 이어 감 */
    (function () {
      if (doc.getElementById('yn-pv-v871')) return;
      var st = doc.createElement('style'); st.id = 'yn-pv-v871';
      st.textContent =
        '.pv-worship .pv-tools,.pv-worship .pv-toolsbtn,.pv-worship .pv-sympop,.pv-worship [data-a="fs-tools"],.pv-worship .pv-drawer [data-slot="tools"]{display:none!important}' +
        '.pv-wsbtn{color:#FFB066!important;border:1.5px solid rgba(255,138,42,.85)!important;border-radius:999px!important;font-weight:800;padding:0 12px!important;white-space:nowrap}.pv-wsbtn.arm{background:rgba(255,138,42,.25)!important}' +
        '.pv-worship .pv-wsonbtn{display:none!important}' +
        '.pv-prep,.pv-pedal{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);z-index:60;max-width:min(440px,calc(100% - 24px));padding:12px 14px;border-radius:16px;background:rgba(14,14,22,.96);color:#f8f5f0;border:1.5px solid rgba(255,138,42,.85);box-shadow:0 12px 34px rgba(0,0,0,.55);font:700 14px/1.45 -apple-system,Helvetica,Arial,sans-serif}' +
        '.pv-prep b,.pv-pedal b{color:#FFB066}.pv-prep .bar{height:6px;margin:9px 0 2px;border-radius:9px;background:rgba(255,255,255,.14);overflow:hidden}.pv-prep .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#ff9d47,#ff7a1c);transition:width .3s}' +
        '.pv-prep .sub,.pv-pedal .sub{display:block;margin-top:3px;font-weight:600;font-size:12.5px;color:#d4cfc7}.pv-prep.ok{border-color:#35e0a0}.pv-prep.ok b{color:#6ff0bf}.pv-prep.bad{border-color:#ff8f8f}' +
        '.pv-prep .row,.pv-pedal .row{display:flex;gap:8px;margin-top:10px;justify-content:flex-end}.pv-prep button,.pv-pedal button{min-height:38px;padding:0 14px;border-radius:11px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.09);color:#f8f5f0;font:800 13.5px -apple-system,Helvetica,Arial,sans-serif}' +
        'html[data-theme=light] .pv-prep,html[data-theme=light] .pv-pedal{background:rgba(255,255,255,.98);color:#111}html[data-theme=light] .pv-prep .sub,html[data-theme=light] .pv-pedal .sub{color:#444}html[data-theme=light] .pv-prep button,html[data-theme=light] .pv-pedal button{color:#111;border-color:rgba(0,0,0,.2)}';
      doc.head.appendChild(st);
    }());
    function today() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
    function hhmm(t) { var d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }

    /* ---------- 예배 모드: 페이지 넘김 · 따라가기 · 클릭 · 콜아웃만. 필기 · 편집 · 코드 눌러 소리 · 길게 눌러 코드 넣기 · 자동 분석은 잠금 ---------- */
    var wsBtn = $('.pv-wsbtn');
    S.worship = false;
    function setWorship(on, quiet) {
      on = !!on; if (on === !!S.worship) return;
      if (on) { S.wsTools = !el.classList.contains('pv-toolshide'); if (S.tool !== 'none') setTool('none', false, true); try { an.closeEditor && an.closeEditor(); } catch (e) {} try { an.deselect && an.deselect(); } catch (e) {} }
      S.worship = on; el.classList.toggle('pv-worship', on); wsBtn.hidden = !on; wsBtn.classList.remove('arm');
      if (!on && S.wsFs) { S.wsFs = false; if (!S.fs) fsNative(false); }
      ls('worship', on ? today() : '');
      if (on) { setTools(false, false); requestWake(); }
      else if (S.wsTools) setTools(true, false);
      P.emit('worship', on);
      if (!quiet) {
        if (on && !prepFresh()) toast('예배 모드 — 페이지 넘김만 됩니다. (팁: 「예배 전 전체 준비」를 먼저 하면 키 바꾼 곡도 바로 보여요)', false, 4200);
        else toast(on ? '예배 모드 — 페이지 넘김만 됩니다. 끄려면 위의 자물쇠를 두 번 누르세요' : '예배 모드를 껐습니다', false, 3000);
      }
    }
    function wsSecondTap(what) {
      var now = Date.now();
      if (S.wsArm && S.wsArm.w === what && now - S.wsArm.t < 2500) { S.wsArm = null; wsBtn.classList.remove('arm'); return true; }
      S.wsArm = { w: what, t: now }; if (what === 'off') wsBtn.classList.add('arm');
      setTimeout(function () { if (S.wsArm && Date.now() - S.wsArm.t >= 2400) { S.wsArm = null; wsBtn.classList.remove('arm'); } }, 2600);
      toast(what === 'off' ? '한 번 더 누르면 예배 모드를 끕니다' : '예배 모드 — 한 번 더 누르면 라이브 악보를 닫습니다', false, 2400);
      return false;
    }
    function wsUnlockTap() { if (wsSecondTap('off')) setWorship(false); }
    P.worship = function () { return !!S.worship; };
    P.setWorship = function (on) { setWorship(on); };

    /* ---------- 전체 화면 메뉴: YouTube · 참고 음원 · 송폼 창 — 위 막대의 같은 단추를 그대로 눌러 줍니다 (곡에 영상 · 음원이 없으면 메뉴에서도 숨김) ---------- */
    (function () {
      var fy = el.querySelector('.pv-fsytb'), fr = el.querySelector('.pv-fsrefb'), ff = el.querySelector('.pv-fsformb');
      function formBtn() { return fltGrp.querySelector('.pv-flt[data-k="form"]'); }
      function paint() {
        if (fy && ytBtn) fy.style.display = ytBtn.style.display === 'none' ? 'none' : '';
        if (fr && refBtn) fr.style.display = refBtn.style.display === 'none' ? 'none' : '';
        if (ff) { var on = false; try { on = winOn('form'); } catch (e) { /* 처음 */ } ff.setAttribute('aria-pressed', on ? 'true' : 'false'); ff.classList.toggle('on', on); ff.title = on ? '송폼 창 숨기기' : '송폼 창 보이기'; }
      }
      function wire(b, target) {
        if (!b) return;
        b.addEventListener('click', function (e) {
          e.stopPropagation(); var t = target(); if (t) t.click();
          setTimeout(paint, 30); try { fsBar(true); } catch (x) { /* 메뉴 */ }
        });
      }
      wire(fy, function () { return ytBtn; }); wire(fr, function () { return refBtn; }); wire(ff, formBtn);
      if (root.MutationObserver) { var mo = new root.MutationObserver(paint); [ytBtn, refBtn].forEach(function (x) { if (x) mo.observe(x, { attributes: true, attributeFilter: ['style'] }); }); P.on('close', function () { mo.disconnect(); }); }
      ['fs', 'song', 'songs'].forEach(function (n) { P.on(n, function () { setTimeout(paint, 0); }); });
      paint();
    }());

    /* ---------- 전체 화면: 작은 클릭 창 (BPM −/+ 포함) — 끌어서 옮기기 · × 로 끄기 (위 메뉴 「클릭」으로 다시 켜기) ----------
       조작은 기존 클릭 동그라미(P.metroCircle → P.metroKey)를 그대로 써서 클릭 컨트롤 잠금 · 팀 동기화가 같습니다.
       전체 화면에 들어가면 자동으로 예배 모드가 켜집니다 (페이지 넘김 · 클릭만). */
    (function () {
      if (!doc.getElementById('yn-pv-fsmc')) {
        var st = doc.createElement('style'); st.id = 'yn-pv-fsmc';
        st.textContent =
          '.pv-fsmc{position:absolute;z-index:28;left:0;top:0;display:flex;align-items:center;gap:2px;padding:5px 5px 5px 3px;border-radius:999px;background:rgba(14,16,20,.74);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.14);box-shadow:0 6px 20px rgba(0,0,0,.35);touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;color:#fff}' +
          '.pv-fsmc[hidden]{display:none!important}.pv-fsmc.drag{cursor:grabbing;box-shadow:0 10px 28px rgba(0,0,0,.5)}' +
          '.pv-fsmc-grip{flex:none;width:8px;height:22px;margin:0 2px 0 5px;opacity:.55;background:radial-gradient(circle,currentColor 1.1px,transparent 1.5px) 0 0/4px 5.5px}' +
          '.pv-fsmc .pv-mcw{margin:0}.pv-fsmc .pv-mc{width:40px;height:40px;margin:0}.pv-fsmc .pv-mc .pv-mc-n{font-size:14px}.pv-fsmc .pv-mcs{width:30px;height:30px;font-size:18px}' +
          '.pv-fsmc-x{flex:none;width:22px;height:22px;margin-left:2px;padding:0;border:0;border-radius:50%;background:rgba(255,255,255,.12);color:inherit;font:700 14px/1 -apple-system,Helvetica,Arial,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;-webkit-tap-highlight-color:transparent}' +
          '.pv-fsmc-x:hover{background:rgba(255,255,255,.22)}.pv-fsmcbtn[aria-pressed="false"]{opacity:.55}' +
          'html[data-theme=light] .pv-fsmc{background:rgba(255,255,255,.9);color:#111;border-color:rgba(15,23,42,.14);box-shadow:0 6px 18px rgba(15,23,42,.18)}' +
          'html[data-theme=light] .pv-fsmc .pv-mcs{color:#111;background:rgba(15,23,42,.06);border-color:rgba(15,23,42,.16)}html[data-theme=light] .pv-fsmc .pv-mc{color:#111}html[data-theme=light] .pv-fsmc .pv-mc.on{color:#FBF8F1}' +
          'html[data-theme=light] .pv-fsmc-x{background:rgba(15,23,42,.08)}';
        doc.head.appendChild(st);
      }
      var box = null, mc = null, fsmcBtn = el.querySelector('.pv-fsmcbtn'), dg = null;
      function isOff() { return ls('fsmc.off') === '1'; }
      function paintBtn() {
        if (!fsmcBtn || P.clickDock) return; var on = !isOff();                          // 이름 · 상태는 clickdock.js 가 (클릭 · BPM만 · 숨김)
        fsmcBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); fsmcBtn.title = on ? '클릭 창 숨기기' : '클릭 창 보이기';
      }
      function lim() { var r = el.getBoundingClientRect(); return { w: Math.max(0, r.width - box.offsetWidth - 16), h: Math.max(0, r.height - box.offsetHeight - 16), r: r }; }
      function place(x, y) {
        var L = lim(); x = Math.min(L.w, Math.max(0, x)); y = Math.min(L.h, Math.max(0, y));
        box.style.left = (8 + x) + 'px'; box.style.top = (8 + y) + 'px';
      }
      function savedPos() { try { var p = JSON.parse(ls('fsmc.pos') || 'null'); if (p && isFinite(p.x) && isFinite(p.y)) return p; } catch (e) { /* 처음 */ } return { x: 1, y: 1 }; }   // 처음엔 오른쪽 아래
      function placeSaved() { if (!box || box.hidden) return; var L = lim(), p = savedPos(); place(p.x * L.w, p.y * L.h); }
      function savePos() {
        var L = lim(), x = parseFloat(box.style.left) - 8, y = parseFloat(box.style.top) - 8;
        ls('fsmc.pos', JSON.stringify({ x: L.w ? +(x / L.w).toFixed(4) : 1, y: L.h ? +(y / L.h).toFixed(4) : 1 }));
      }
      function build() {
        if (box) return box;
        if (!P.metroCircle) return null;
        try { mc = P.metroCircle(); } catch (e) { mc = null; }
        if (!mc || !mc.el) return null;
        box = doc.createElement('div'); box.className = 'pv-fsmc'; box.hidden = true;
        box.setAttribute('role', 'group'); box.setAttribute('aria-label', '클릭 — 빈 곳을 끌어서 옮기기');
        box.innerHTML = '<span class="pv-fsmc-grip" aria-hidden="true"></span>';
        box.appendChild(mc.el);
        var x = doc.createElement('button'); x.type = 'button'; x.className = 'pv-fsmc-x'; x.textContent = '×';
        x.setAttribute('aria-label', '클릭 창 끄기'); x.title = '클릭 창 끄기 (위 메뉴의 「클릭」으로 다시 켜기)';
        x.addEventListener('pointerdown', function (e) { e.stopPropagation(); });
        x.addEventListener('click', function (e) { e.stopPropagation(); setOff(true); });
        box.appendChild(x);
        box.addEventListener('pointerdown', function (e) {
          if (e.target.closest && e.target.closest('button,input')) return;            // 단추는 그대로 (시작/멈춤 · −/+ · ×)
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();
          var b = box.getBoundingClientRect(); dg = { id: e.pointerId, dx: e.clientX - b.left, dy: e.clientY - b.top };
          try { box.setPointerCapture(e.pointerId); } catch (x2) { /* 캡처 없이도 움직임 */ }
          box.classList.add('drag');
        });
        box.addEventListener('pointermove', function (e) {
          if (!dg || e.pointerId !== dg.id) return; e.preventDefault();
          var r = el.getBoundingClientRect(); place(e.clientX - r.left - dg.dx - 8, e.clientY - r.top - dg.dy - 8);
        });
        function end(e) { if (!dg || (e && e.pointerId !== dg.id)) return; dg = null; box.classList.remove('drag'); savePos(); }
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (k) { box.addEventListener(k, end); });
        box.addEventListener('click', function (e) { e.stopPropagation(); });
        el.appendChild(box);
        return box;
      }
      function sync() {
        var show = !!S.fs && !isOff();
        if (show) build();
        if (box) { box.hidden = !show; if (show) { try { mc.sync(); } catch (e) { /* 화면만 */ } placeSaved(); } }
        paintBtn();
      }
      function setOff(v) {
        ls('fsmc.off', v ? '1' : '0'); sync(); P.emit('clickview');
        toast(v ? '클릭 창을 껐어요 — 위 메뉴의 「클릭」으로 다시 켤 수 있어요' : '클릭 창을 켰어요 — 빈 곳을 끌어 옮길 수 있어요', false, 2200);
      }
      if (fsmcBtn) fsmcBtn.addEventListener('click', function (e) { e.stopPropagation(); if (P.clickDock && P.clickDock.cycle) P.clickDock.cycle(); else setOff(!isOff()); try { fsBar(true); } catch (x) { /* 메뉴 */ } });
      paintBtn(); P.fsmcSync = sync;
      P.on('fs', function (on) {
        if (on && !S.worship) { setWorship(true, true); toast('전체 화면 — 예배 모드로 바꿨어요 (페이지 넘김 · 클릭만)', false, 2200); }   // 전체 화면 = 자동 예배 모드
        sync();
      });
      function onResize() { if (box && !box.hidden) requestAnimationFrame(placeSaved); }
      root.addEventListener('resize', onResize);
      P.on('close', function () { root.removeEventListener('resize', onResize); if (box && box.parentNode) box.parentNode.removeChild(box); });
    }());

    /* ---------- 예배 전 전체 준비 ---------- */
    function prepKey() { return 'prep.' + sheets.map(function (f) { return f.id; }).join(',').length + '.' + sheets.map(function (f) { return String(f.id).slice(-6); }).join(''); }
    function prepFresh() { var v = parseInt(ls(prepKey()), 10); return isFinite(v) && Date.now() - v < 20 * 3600 * 1000 ? v : 0; }
    function paintPrepBtn() {
      var b = el.querySelector('.pv-prepbtn'); if (!b) return; var t = prepFresh(), mt = b.querySelector('.pv-mt');
      if (mt) mt.textContent = S.prep && S.prep.run ? '준비 중… (눌러서 멈춤)' : t ? '예배 전 전체 준비 · ✓ ' + hhmm(t) : '예배 전 전체 준비';
    }
    function ksOfSong(sg) { var v = parseInt(ls('ks.' + (sg ? normName(sg.title) : '_')), 10); return isFinite(v) ? clamp(v, -6, 6) : 0; }
    var prepEl = null;
    function prepCard(html, cls, buttons) {
      if (!prepEl) { prepEl = doc.createElement('div'); prepEl.setAttribute('role', 'status'); prepEl.setAttribute('aria-live', 'polite'); prepEl.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('button'); if (!b) return; var k = b.getAttribute('data-k'); if (k === 'stop' && S.prep) { S.prep.cancel = true; b.disabled = true; b.textContent = '멈추는 중…'; } else if (k === 'x') prepHide(); }); }
      if (prepEl.parentNode !== el) el.appendChild(prepEl);
      prepEl.className = 'pv-prep' + (cls ? ' ' + cls : ''); prepEl.innerHTML = html + (buttons ? '<div class="row">' + buttons + '</div>' : '');
      clearTimeout(S.prepHideT);
    }
    function prepHide() { clearTimeout(S.prepHideT); if (prepEl) prepEl.remove(); }
    function prepareAll() {
      if (S.prep && S.prep.run) { S.prep.cancel = true; return; }
      if (opts.offline || (root.navigator && root.navigator.onLine === false)) { toast('인터넷에 연결된 뒤 준비해 주세요 (악보 · 코드 읽기 도구를 받아야 합니다)', true); return; }
      var P0 = S.prep = { run: true, cancel: false }, N = sheets.length, hz = null, capo = false, stats = { files: 0, songs: {}, pages: 0, failed: 0, fail: [] };
      try { var hz0 = P.ensureTab('harmony'); capo = !!(hz0 && hz0.capoOn && hz0.capoOn()); } catch (e) { capo = false; }
      var show = function (i, txt) {
        var f = sheets[i] || {}, nm = String(f.name || '').replace(/\.[a-z0-9]{2,4}$/i, '');
        prepCard('<b>' + I('prep') + ' 예배 준비 중 · ' + Math.min(i + 1, N) + ' / ' + N + '</b><span class="sub">' + h(nm) + (txt ? ' — ' + h(txt) : '') + '</span><div class="bar"><i style="width:' + Math.round(i / N * 100) + '%"></i></div>', '', '<button type="button" data-k="stop">그만</button>');
      };
      paintPrepBtn();
      var seq = Promise.resolve();
      sheets.forEach(function (f, i) {
        seq = seq.then(function () {
          if (P0.cancel || S.dead) return;
          show(i, '악보 받는 중');
          return pdfIdle().then(function () { return fetchDoc(f); }).then(function (d) {
            stats.files++;
            if (P0.cancel || S.dead || !d) return;
            var need = [], n = d.n || 1, pg;
            for (pg = 1; pg <= n; pg++) { var si = resolveSong(f, pg), sg = si != null && si >= 0 ? songs[si] : null; if (capo || ksOfSong(sg)) { need.push(pg); if (sg) stats.songs[sg.title] = 1; } }
            if (!need.length) return;
            if (!hz) { try { hz = P.ensureTab('harmony'); } catch (e) { hz = null; } }
            if (!hz || !hz.prepareFile) return;
            show(i, '코드 읽는 중 (' + need.length + '페이지)');
            return pdfIdle().then(function () {
              return hz.prepareFile({ fid: f.id, pdf: d.pdf || null, pages: need,
                pageSize: function (p) { return pageInfo(d, p).then(function (inf) { return { w: inf.w, h: inf.h }; }); },
                renderPageTo: function (cv, p, sc) { return renderTo(cv, d, p, sc); },
                step: function (p) { show(i, p + '페이지 코드 읽는 중'); },
                cancelled: function () { return P0.cancel || S.dead; } });
            }).then(function (r) { if (r) { stats.pages += need.length - (r.failed || 0); if (r.failed) { stats.failed += r.failed; stats.fail.push(f.name); } } });
          }).catch(function () { stats.failed++; stats.fail.push(f.name); });
        });
      });
      return seq.then(function () {
        P0.run = false; if (S.dead) return;
        var songsN = Object.keys(stats.songs).length;
        if (P0.cancel) { prepCard('<b>준비를 멈췄습니다</b><span class="sub">받은 악보 ' + stats.files + ' / ' + N + '</span>', 'bad', '<button type="button" data-k="x">닫기</button>'); paintPrepBtn(); return; }
        if (!stats.failed) ls(prepKey(), String(Date.now()));
        prepCard((stats.failed ? '<b>' + I('prep') + ' 거의 준비됐어요</b>' : '<b>' + I('prep') + ' 예배 준비 완료</b>') + '<span class="sub">악보 ' + stats.files + '개 받아 둠' + (songsN ? ' · 코드 바꿀 곡 ' + songsN + '개 (' + stats.pages + '페이지) 미리 읽음' : ' · 코드를 바꿀 곡 없음') + '</span>' +
          (stats.failed ? '<span class="sub">읽지 못한 것: ' + h(stats.fail.slice(0, 3).join(', ')) + ' — 그 악보를 열어 화음 탭에서 「이 페이지 분석」을 눌러 주세요</span>' : '') +
          (!S.worship ? '<span class="sub">이제 「예배 모드」를 켜면 예배 중엔 페이지 넘김만 됩니다.</span>' : ''), stats.failed ? 'bad' : 'ok',
          (!S.worship ? '<button type="button" data-k="ws">' + I('lock') + ' 예배 모드 켜기</button>' : '') + '<button type="button" data-k="x">닫기</button>');
        var wsb = prepEl.querySelector('[data-k=ws]'); if (wsb) wsb.onclick = function () { prepHide(); setWorship(true); };
        S.prepHideT = setTimeout(prepHide, stats.failed ? 15000 : 9000);
        paintPrepBtn();
      }, function () { P0.run = false; paintPrepBtn(); });
    }

    /* ---------- 블루투스 페달: 어떤 페달이든(→ ← · PageDown/Up · ↑ ↓ · Space · Enter …) 한 번 밟아서 맞춤. 맞춘 키는 페이지 넘김이 가장 먼저 ---------- */
    S.pedal = null; try { S.pedal = JSON.parse(ls('pedal') || 'null'); } catch (e) { S.pedal = null; }
    function keyId(e) { return { c: e.code || '', k: keyOf(e) }; }
    function sameKey(a, e) { return !!a && ((a.c && a.c === e.code) || (a.k && a.k === keyOf(e) && (!a.c || !e.code))); }      // v9.10 — iPad 는 code 가 비어 오기도 함 → 이름으로도 맞춤
    function pedalAct(e) { var p = S.pedal; if (!p || e.ctrlKey || e.metaKey || e.altKey) return ''; if (sameKey(p.n, e)) return 'n'; if (sameKey(p.p, e)) return 'p'; return ''; }
    function keyName(a) { if (!a) return '-'; var m = { ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', PageDown: 'PageDown', PageUp: 'PageUp', ' ': 'Space', Enter: 'Enter' }; return m[a.k] || a.k || a.c; }
    var pedalEl = null;
    function pedalCard(html, btns) {
      if (!pedalEl) { pedalEl = doc.createElement('div'); pedalEl.className = 'pv-pedal'; pedalEl.setAttribute('role', 'dialog'); pedalEl.setAttribute('aria-label', '페달 맞추기');
        pedalEl.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('button'); if (!b) return; var k = b.getAttribute('data-k');
          if (k === 'reset') { S.pedal = null; ls('pedal', ''); pedalDone('기본값으로 — → / PageDown = 다음, ← / PageUp = 이전'); }
          else if (k === 'x') pedalDone(''); }); }
      if (pedalEl.parentNode !== el) el.appendChild(pedalEl);
      pedalEl.innerHTML = html + '<div class="pv-pedallog" style="margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.35);color:#fff;font:12px/1.45 ui-monospace,Menlo,monospace;text-align:left;white-space:pre-wrap;word-break:break-all;max-height:9.5em;overflow:hidden">받은 신호: (페달을 밟아 보세요)</div><div class="row">' + btns + '</div>';
      paintRaw();
    }
    /* v9.11 — 페달 진단: 이 화면이 실제로 받는 신호(키 · 클릭 · 스크롤)를 맞추기 창에 그대로 보여 줌 (iPad 에서 페달이 안 먹을 때 원인 찾기) */
    var rawLog = [];
    function rawNote(e) {
      if (S.dead) return;
      var t = e.target, tn = t && t.tagName ? t.tagName.toLowerCase() + (t.className && typeof t.className === 'string' ? '.' + t.className.split(' ')[0] : '') : '?';
      var a = doc.activeElement, an = a && a.tagName ? a.tagName.toLowerCase() + (a.className && typeof a.className === 'string' ? '.' + a.className.split(' ')[0] : '') : '-';
      var line = e.type;
      if (/^key/.test(e.type)) line += ' key=' + JSON.stringify(e.key) + ' code=' + (e.code || '∅') + ' kc=' + (e.keyCode || 0) + (e.isComposing ? ' IME' : '') + (e.defaultPrevented ? ' (막힘)' : '');
      else if (e.type === 'wheel') line += ' dy=' + Math.round(e.deltaY || 0);
      else if (e.button != null) line += ' btn=' + e.button + (e.pointerType ? ' ' + e.pointerType : '');
      else if (e.inputType) line += ' ' + e.inputType;
      line += ' → ' + tn + ' · 초점 ' + an;
      rawLog.unshift(new Date().toTimeString().slice(3, 8) + ' ' + line); if (rawLog.length > 6) rawLog.length = 6;
      paintRaw();
    }
    function paintRaw() { if (!pedalEl || !pedalEl.isConnected) return; var b = pedalEl.querySelector('.pv-pedallog'); if (b) b.textContent = rawLog.length ? '받은 신호 (최근 순):\n' + rawLog.join('\n') : '받은 신호: 아직 없음 — 페달을 밟아 보세요'; }
    var RAW_EV = ['keydown', 'keyup', 'keypress', 'beforeinput', 'pointerdown', 'mousedown', 'contextmenu', 'wheel'];
    RAW_EV.forEach(function (t) { root.addEventListener(t, rawNote, { capture: true, passive: true }); });
    P.on('close', function () { RAW_EV.forEach(function (t) { root.removeEventListener(t, rawNote, { capture: true, passive: true }); }); });
    function pedalLearn() {
      S.pedalL = { step: 'n' };
      try { if (doc.activeElement && doc.activeElement !== keySink && doc.activeElement.blur) doc.activeElement.blur(); } catch (e) {}
      sinkFocus();
      pedalCard('<b>' + I('pedal') + ' 페달 맞추기</b><span class="sub">① <b>다음 페이지</b>로 쓸 페달을 한 번 밟아 주세요.</span><span class="sub">지금: 다음 ' + h(keyName(S.pedal && S.pedal.n) === '-' ? '→ / PageDown' : keyName(S.pedal.n)) + ' · 이전 ' + h(keyName(S.pedal && S.pedal.p) === '-' ? '← / PageUp' : keyName(S.pedal.p)) + '</span>',
        '<button type="button" data-k="reset">기본값으로</button><button type="button" data-k="x">취소</button>');
    }
    function pedalKey(e) {
      var L = S.pedalL; if (!L) return; e.preventDefault(); e.stopPropagation(); if (e.repeat) return;
      if (keyOf(e) === 'Escape') { pedalDone(''); return; }
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'].indexOf(e.key) >= 0) return;
      if (L.step === 'n') { L.n = keyId(e); L.step = 'p'; pedalCard('<b>' + I('pedal') + ' 페달 맞추기</b><span class="sub">다음 페이지 = <b>' + h(keyName(L.n)) + '</b> ✓</span><span class="sub">② 이제 <b>이전 페이지</b>로 쓸 페달을 밟아 주세요.</span>', '<button type="button" data-k="x">취소</button>'); return; }
      var p = keyId(e); if (p.c === L.n.c && p.k === L.n.k) { pedalCard('<b>' + I('pedal') + ' 페달 맞추기</b><span class="sub">다음 페이지와 같은 페달이에요 — <b>다른 페달</b>을 밟아 주세요.</span>', '<button type="button" data-k="x">취소</button>'); return; }
      S.pedal = { n: L.n, p: p }; ls('pedal', JSON.stringify(S.pedal));
      pedalDone('페달을 맞췄어요 — 다음: ' + keyName(S.pedal.n) + ' · 이전: ' + keyName(S.pedal.p));
    }
    function pedalDone(msg) { S.pedalL = null; if (pedalEl) pedalEl.remove(); if (msg) toast(msg, false, 3200); }

    try { if (root.YNClaude) root.YNClaude.attach(P, { el: el, toast: toast }); } catch (e) { /* AI 는 덤 */ }      // V873 — 정해진 계정에서만 「Claude AI」
    paintPrepBtn();
    if (ls('worship') === today()) setTimeout(function () { if (!S.dead) setWorship(true, true); }, 0);       // 같은 날 다시 열면 예배 모드 그대로
    var api = {
      el: el, P: P, prepareAll: function () { return prepareAll(); }, setWorship: function (b) { setWorship(b, true); }, goPage: function (n) { goPage(n, true); }, next: function () { nextPage(true); }, prev: function () { prevPage(true); },
      perf: function () { return { turns: S.turns.slice(), page: S.page, sheet: S.sheetIdx, pages: S.pages, drawn: !!S.drawnOk && !S.turnAt && !S.loadingTo && !S.navQ, cache: S.pcache.size, keys: Array.from(S.pcache.keys()), pre: Array.from(S.pre.keys()), cacheMB: Math.round(S.pcBytes / 1048576), spread: spreadOn() }; }, loadSheet: function (i, pg) { return loadSheet(i, pg, true); },
      close: function () {
        root.removeEventListener('online', P0.onOnline);
        if (S.dead) return;
        if (HUB && S.upN > 0) {                                                          // 허브는 닫으면 화면이 통째로 바뀌어 올리던 것이 끊김
          if (typeof root.confirm === 'function' && !root.confirm('나만 보는 악보를 아직 저장하는 중이에요. 지금 닫으면 저장되지 않을 수 있어요. 닫을까요?')) return;
          root.removeEventListener('beforeunload', upGuard);
        }
        S.dead = true;
        /* 닫기 — 정리 단계마다 따로 감싸서, 한 단계가 실패해도(드물게 패널 · 실시간 · PDF 정리 오류) 나머지 정리와 화면 닫기 · 콘티로 돌아가기는 꼭 합니다.
           (예전: 앞 단계 하나가 오류를 내면 화면이 멈춘 채 닫히지 않거나 빈 화면으로 남아 앱을 다시 켜야 했음) */
        function step(f) { try { f(); } catch (e) { if (root.console) root.console.warn('[practice close]', e); } }
        try {
          step(function () { flushMine(); });                                           // 내 필기 저장이 가장 먼저
          step(function () { if (S.fs) setFs(false); });
          step(function () { closeYt(); });
          step(function () { P.emit('close'); });
          step(function () { if (S.prep) S.prep.cancel = true; prepHide(); clearTimeout(S.prepHideT); if (pedalEl) pedalEl.remove(); if (tmEl) tmEl.remove(); });
          step(function () { an.closeEditor(); });
          P.tabs.forEach(function (t) { step(function () { t.api && t.api.destroy && t.api.destroy(); }); });
          step(function () { rt && rt.close(); }); step(function () { an.destroy(); });
          step(function () { timerBar && timerBar.destroy(); });
          step(function () {
            doc.removeEventListener('pointerdown', rtOutside, true); doc.removeEventListener('pointerdown', moreOutside, true); doc.removeEventListener('keydown', onKey); doc.removeEventListener('keyup', onKeyUp); doc.removeEventListener('copy', onCopy); doc.removeEventListener('paste', onPaste); root.removeEventListener('pagehide', onBeforeUnload);
            doc.removeEventListener('pointerup', holdStop); root.removeEventListener('orientationchange', onOrient); doc.removeEventListener('fullscreenchange', onFsChange); clearTimeout(S.fsT);
          });
          step(function () { if (ro) ro.disconnect(); root.removeEventListener('resize', onResize); });
          /* 남아 있는 예약(타이머) · 반복 · 그림 저장소를 모두 정리 — 화면을 여닫아도 메모리가 쌓이지 않게 (내 필기 저장 재시도 S.mineT 만 남겨 둡니다) */
          step(function () { [S.mwT, rz, orT, wz.t, S.rsT, S.navT, S.preT, S.msgT, S.toolT, S.ldT, refetchT, scT].forEach(function (t) { if (t) clearTimeout(t); }); });
          step(function () { holdStop(); if (pvRaf && root.cancelAnimationFrame) { root.cancelAnimationFrame(pvRaf); } pvRaf = 0; });
          step(function () { if (S.task) { S.task.cancel(); } S.task = null; });
          step(function () { if (rightTask) { rightTask.cancel(); } rightTask = null; });
          step(function () { hiHide(); hiCv.width = hiCv.height = 0; });
          step(function () { pcClear(); S.pending = null; S.pre.clear(); });
          step(function () { wakeCtl && wakeCtl.destroy(); });
          step(function () { Object.keys(S.cache).forEach(function (k) { try { S.cache[k].pdf && S.cache[k].pdf.destroy(); } catch (e) {} }); });
        } finally {
          try { if (!opts.holdView) el.remove(); } catch (e) {}                          // holdView — 다음 화면이 뜰 때까지 악보를 그대로 둠 (치우는 것은 onClose 가)
          try { doc.body.classList.remove('pv-lock'); } catch (e) {}
          /* 아이폰 · 아이패드(Safari): 악보를 여는 동안 숨겨 둔(content-visibility) 뒤 화면이 닫은 뒤에도 다시 그려지지 않아 흰 화면만 남는 일이 있어, 한 번 강제로 다시 그림 */
          try { Array.prototype.forEach.call(doc.querySelectorAll('body > .shell, body > footer'), function (n) { n.style.contentVisibility = 'visible'; void n.offsetHeight; }); var unpin = function () { Array.prototype.forEach.call(doc.querySelectorAll('body > .shell, body > footer'), function (n) { n.style.contentVisibility = ''; }); }; if (root.requestAnimationFrame) root.requestAnimationFrame(function () { root.requestAnimationFrame(unpin); }); else setTimeout(unpin, 50); } catch (e) {}
          current = null;
          try { opts.onClose && opts.onClose(el); } catch (e) { if (root.console) root.console.warn('[practice onClose]', e); }
        }
      }
    };
    current = api;
    S.layer = ls('layer') === 'mine' ? 'mine' : 'team'; S.layerUser = !!ls('layer'); S.scope = ls('scope') === 'date' && S.room ? 'date' : 'song'; an.setLayer(S.layer); if (an.setFont) an.setFont(S.font); if (an.setFboxTag) an.setFboxTag(S.fboxTag);
    setCompact(calcCompact()); setNarrow(); autoFit(); applyLayout(S.layout, false); renderTools(); buildTabs(); connect(); loadCfg(); requestWake();
    /* 예배 타이머 막대 (Feature 1 · timer.js) — 헤더 바로 아래에 붙어 전체 화면에서도 보입니다. timer.js 가 없거나 opts.timer === false 면 아무것도 하지 않음 */
    var timerBar = null;
    try {
      if (root.YNTimer && opts.timer === true && S.room) {                                 // v9.7 — 예배 시간 표시(지금 · 예배 경과 · 찬양 구간)는 빼고 (opts.timer === true 일 때만)
        timerBar = root.YNTimer.mountViewer(el, { token: opts.token, room: S.room, io: opts.io, getPlan: function () { return { room: S.room, songs: songs.map(function (x) { return { t: x.title }; }) }; } });
      }
    } catch (e) { /* 타이머 막대가 없어도 세션 화면은 그대로 */ }
    /* 2026-11 Ark — 「⋯ › 방송 모드 · 예배 타이머」: 위 막대 없이 큰 글씨 방송 모드만 엽니다 (막대는 보이지 않게 만들어 두고 같은 상태를 씀) */
    function openBroadcast() {
      if (!root.YNTimer || !S.room) { toast('이 화면에서는 예배 타이머를 쓸 수 없어요.', true); return; }
      try {
        if (!timerBar) {
          timerBar = root.YNTimer.mountViewer(el, { token: opts.token, room: S.room, io: opts.io, getPlan: function () { return { room: S.room, songs: songs.map(function (x) { return { t: x.title }; }) }; } });
          if (timerBar && timerBar.el) timerBar.el.classList.add('ak-tbhide');
        }
        var n = 0; (function tryOpen() { if (S.dead || !timerBar) return; if (timerBar.controller) timerBar.openPanel(); else if (++n < 20) setTimeout(tryOpen, 100); }());
      } catch (e) { toast('예배 타이머를 열지 못했어요: ' + e.message, true); }
    }
    try { setupFloats(); } catch (e) { /* 떠 있는 창을 못 만들어도 악보 · 필기는 그대로 */ }
    /* v11 — 라이브 악보를 열 때는 늘 악보만: 오른쪽 패널 · 떠 있는 창(송폼 · 클릭 · 타이머) · 필기 도구 모두 닫힌 채로 시작.
       열어 쓰는 동안 켠 것은 이번에만 보이고, 다음에 열면 다시 깨끗하게 시작합니다. */
    if (!root.__YN_KEEP_TOOLS) try {                                   // __YN_KEEP_TOOLS = 옛 기본값으로 도는 시험 전용 (scripts/browser/e2e-lib.js)
      ls('side', '0'); el.classList.remove('pv-sideopen');
      ['form', 'metro', 'timer'].forEach(function (k) { ls('show.' + k, '0'); });
      if (typeof paintShows === 'function') paintShows();
      setTools(false, false);
    } catch (e) { /* 처음 모양을 못 맞춰도 악보는 그대로 */ }
    var g0 = typeof opts.song === 'number' ? opts.song : guessSong(sheets[S.sheetIdx].name, songs);
    if (g0 < 0 && startFirstSong && songs.length) g0 = 0;                                // 곡에 안 묶인 악보로 시작하면 1번 곡으로 (페이지에서 곡을 찾으면 그 곡으로 바뀜)
    if (g0 >= 0) setSong(g0, true);
    loadSheet(S.sheetIdx, Math.max(1, Math.round(+opts.startPage) || 1), false);
    if (S.layout === 'computer' && ls('side') === '1' && P.tabs.length) showTab(P.tabs[0].id);   // (시험 전용 옛 기본값일 때만 열림)
    return api;
  }

  root.YNPractice = { warm: warm, warmMine: warmMine, prescale: prescale, IMG_MAX: IMG_MAX, open: open, current: function () { return current; }, close: function () { if (current) current.close(); }, isOpen: function () { return !!current; }, guessSong: guessSong, namePart: namePart, cueIdFor: cueIdFor, detectLayout: detectLayout, CUE_MAP: CUE_MAP };
}(typeof self !== 'undefined' ? self : this));
