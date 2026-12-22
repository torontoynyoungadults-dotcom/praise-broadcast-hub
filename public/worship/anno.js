/**
 * 악보 필기 엔진 — PDF 위에 펜 · 형광펜 · 글자/코드 · 음악 기호를 얹고, 팀과 실시간으로 나눕니다
 * ------------------------------------------------------------
 *  · 모든 좌표는 "페이지 크기에 대한 비율(0~1)"로 저장 → 화면 크기 · 확대 · 다른 기기에서도 같은 자리에 그려짐
 *  · 필기 항목 형식은 서버(lib/realtime.js cleanItem)와 같습니다 — { id, t:'pen'|'hl'|'text'|'sym', pg, c, w, p[], x, y, sz, s, chord, k, w2 … }
 *  · 층(layer): 'team' = 모두에게 보임(실시간 공유) / 'mine' = 나만 보임
 *  · 이 파일은 (1) 순수 함수(좌표 · 판정 · 기호 그리기) (2) create() 엔진(포인터 입력 · 되돌리기 · 그리기)으로 되어 있습니다
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YNAnno = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 펜 · 글자 · 코드 · 기호 색: 빨강 · 파랑 · 초록 · 보라 · 검정 · 흰색(흰색은 틀린 곳을 덮는 "수정액"). 예전에 쓴 다른 색(주황 등)의 필기도 그대로 그려집니다 */
  var PALETTE = ['#e53935', '#2563eb', '#16a34a', '#7c3aed', '#111111', '#ffffff'];
  var COLOR_NAMES = { '#e53935': '빨강', '#2563eb': '파랑', '#16a34a': '초록', '#7c3aed': '보라', '#111111': '검정', '#ffffff': '흰색 (수정액)' };
  var HL_COLORS = ['#ffe14d', '#7dff8a', '#ff9ad5', '#7fd4ff', '#ffb066'];
  /* v10 — 색 더 고르기 (색 · 굵기 창): 펜 · 글자 16색, 형광펜 10색. 서버는 #rrggbb 면 무엇이든 받으므로 예전 기기와도 그대로 호환 */
  var PALETTE_X = ['#111111', '#4b5563', '#9ca3af', '#ffffff', '#e53935', '#f97316', '#d97706', '#ca8a04', '#16a34a', '#0d9488', '#0891b2', '#2563eb', '#1e3a8a', '#7c3aed', '#c026d3', '#db2777'];
  var HL_COLORS_X = ['#ffe14d', '#ffd166', '#ffb066', '#ff9a8a', '#ff9ad5', '#d7a6ff', '#7fd4ff', '#86e3ce', '#7dff8a', '#c9d1d9'];
  /** 글자 바탕 · 테두리 빠른 색 (바탕은 연한 색 위주) */
  var TEXT_BG_COLORS = ['#ffffff', '#fff3b0', '#ffe0e0', '#dff5e1', '#dbeafe', '#ede4ff', '#111111', '#1e3a8a'];
  var TEXT_BD_COLORS = ['#111111', '#e53935', '#2563eb', '#16a34a', '#7c3aed', '#f97316', '#9ca3af', '#ffffff'];
  var MORE_NAMES = { '#4b5563': '진회색', '#9ca3af': '회색', '#f97316': '주황', '#d97706': '호박', '#ca8a04': '겨자', '#0d9488': '청록', '#0891b2': '하늘', '#1e3a8a': '남색', '#c026d3': '자홍', '#db2777': '분홍',
    '#ffe14d': '노랑', '#ffd166': '살구', '#ffb066': '주황', '#ff9a8a': '산호', '#ff9ad5': '분홍', '#d7a6ff': '라벤더', '#7fd4ff': '하늘', '#86e3ce': '민트', '#7dff8a': '연두', '#c9d1d9': '회색',
    '#fff3b0': '연노랑', '#ffe0e0': '연분홍', '#dff5e1': '연초록', '#dbeafe': '연파랑', '#ede4ff': '연보라' };
  var STRETCH = { tie: 1, cresc: 1, decresc: 1 };
  /** 송폼 라벨 글자 — 서버(lib/realtime.js FBOX_TAG_RE)는 이 글자들과 같은 모양(영문 · 숫자 · 한글 8자 이내)만 받습니다. Int=인트로 V=절 P=프리코러스 C=후렴 B=브릿지 */
  var FBOX_TAGS = ['Int', 'V', 'V1', 'V2', 'V3', 'V4', 'P', 'C', 'C2', 'C3', 'B', 'B2', 'Inst', 'Itld', 'Solo', 'Tag', 'Turn', 'Out', 'Coda', 'End'];
  var FBOX_NAMES = { Int: '인트로', V: '절', V1: '1절', V2: '2절', V3: '3절', V4: '4절', P: '프리코러스', C: '후렴', C2: '후렴 2', C3: '후렴 3', B: '브릿지', B2: '브릿지 2', Inst: '연주', Itld: '간주', Solo: '솔로', Tag: '태그', Turn: '턴어라운드', Out: '아웃트로', Coda: '코다', End: '끝' };
  /** 글꼴 — 글자 · 코드 · 글자 모양 기호(음표 도장 · 다이내믹)에 씁니다. 서버는 이 키(sans · serif · hand)만 받습니다 */
  var FONT_KEYS = ['sans', 'paperlogy', 'pretendard', 'scdream', 'gowunbatang', 'suit', 'kopubdotum', 'chosungu', 'seoyun', 'yuntaeng', 'yeeun', 'popcorn', 'konkon', 'goding', 'positive', 'serif', 'hand', 'pen', 'dodum'];
  var FONT_NAMES = { sans: '고딕 (기기 글꼴)', paperlogy: '페이퍼로지', pretendard: '프리텐다드', scdream: '에스코어 드림', gowunbatang: '고운바탕', suit: '수트', kopubdotum: 'KoPub 돋움', chosungu: '조선굴림체', seoyun: '이서윤체', yuntaeng: '온글잎 윤탱체', yeeun: '그리운 예은체', popcorn: '그리운 팝콘체', konkon: '온글잎 콘콘체', goding: '고딕 아니고 고딩', positive: '온글잎 긍정체', serif: '명조 (Serif)', hand: '손글씨 (기기 글꼴)', pen: '나눔 펜 손글씨', dodum: '고운돋움 (손글씨체)' };
  /** 한글 손글씨 웹폰트 (구글 폰트) — 화면 글자 · 코드에 고를 수 있고, 못 받으면 아래 대체 글꼴로 보입니다 */
  var WEBFONT_URL = 'https://fonts.googleapis.com/css2?family=Nanum+Pen+Script&family=Gowun+Dodum&display=swap';
  var WEBFONT_FACES = ['Nanum Pen Script', 'Gowun Dodum'];
  var FONTS = {
    paperlogy: '"YN Paperlogy","Apple SD Gothic Neo","Malgun Gothic",sans-serif',
    scdream: '"YN SCDream","Apple SD Gothic Neo","Malgun Gothic",sans-serif',
    gowunbatang: '"YN GowunBatang","Noto Serif KR","Apple Myungjo","Batang",serif',
    suit: '"YN SUIT","Apple SD Gothic Neo","Malgun Gothic",sans-serif',
    kopubdotum: '"YN KoPubDotum","Apple SD Gothic Neo","Malgun Gothic",sans-serif',
    yuntaeng: '"YN Yuntaeng","Nanum Pen Script","Apple SD Gothic Neo","Malgun Gothic",cursive',
    yeeun: '"YN Yeeun","Nanum Pen Script","Apple SD Gothic Neo","Malgun Gothic",cursive',
    popcorn: '"YN Popcorn","Nanum Pen Script","Apple SD Gothic Neo","Malgun Gothic",cursive',
    konkon: '"YN Konkon","Nanum Pen Script","Apple SD Gothic Neo","Malgun Gothic",cursive',
    goding: '"YN Goding","Nanum Pen Script","Apple SD Gothic Neo","Malgun Gothic",cursive',
    chosungu: '"YN Chosungu","Gulim","Apple SD Gothic Neo",sans-serif',
    pretendard: '"YN Pretendard","Apple SD Gothic Neo","Malgun Gothic","Segoe UI",Arial,sans-serif',
    seoyun: '"YN Seoyun","Nanum Pen Script","Apple SD Gothic Neo","Malgun Gothic",cursive',
    positive: '"YN Positive","Nanum Pen Script","Apple SD Gothic Neo","Malgun Gothic",cursive',
    pen: '"Nanum Pen Script","Segoe Print","Bradley Hand","Noteworthy","Apple SD Gothic Neo",cursive',
    dodum: '"Gowun Dodum","Nanum Gothic","Apple SD Gothic Neo","Malgun Gothic",sans-serif',
    sans: '"Segoe UI","Apple SD Gothic Neo","Malgun Gothic",Arial,sans-serif',
    serif: '"Times New Roman","Noto Serif KR","Apple Myungjo","Batang",Georgia,serif',
    hand: '"Segoe Print","Bradley Hand","Noteworthy","Nanum Pen Script","Comic Sans MS","Apple SD Gothic Neo",cursive'
  }
  var HEADS = { 'n:hd': 1, 'n:ho': 1 };       // 음표 머리만 (화음 표시) — 찍은 뒤 선택하지 않고 계속 찍음;
  var GLYPH_FALLBACK = ',"Segoe UI Symbol","Apple Symbols","Noto Music","DejaVu Sans"';
  var GLYPHS = { quarter: '\u2669', eighth: '\u266a', sharp: '\u266f', flat: '\u266d' };     // ♩ ♪ ♯ ♭
  /** 웹폰트를 한 번만 불러오고, 다 받으면 바로 다시 그리도록 알려 줍니다 (캔버스는 글꼴이 늦게 오면 예전 모양 그대로라서) */
  var _fontsAsked = false;
  function ensureWebFonts(done) {
    if (typeof document === 'undefined') return;
    try {
      if (!_fontsAsked) {
        _fontsAsked = true;
        if (!document.getElementById('yn-anno-fonts')) {
          var pc = document.createElement('link'); pc.rel = 'preconnect'; pc.href = 'https://fonts.gstatic.com'; pc.crossOrigin = 'anonymous'; document.head.appendChild(pc);
          var lk = document.createElement('link'); lk.id = 'yn-anno-fonts'; lk.rel = 'stylesheet'; lk.href = WEBFONT_URL; document.head.appendChild(lk);
          lk.onload = function () { if (done) done(); };
        }
      }
      if (document.fonts && document.fonts.load) {
        Promise.all(WEBFONT_FACES.map(function (f) { return document.fonts.load('24px "' + f + '"', '\uAC00\uB098\uB2E4'); })).then(function () { if (done) done(); }, function () {});
      }
    } catch (e) { /* 글꼴을 못 받아도 대체 글꼴로 계속 동작 */ }
  }
  /** v11 — 앱에 담아 둔 글꼴 (프리텐다드 · 이서윤체 · 온글잎 긍정체). 쓰이는 순간에만 한 번 받고(필요한 글자만 줄인 woff2, 각 160~590KB),
   *  받는 동안엔 대체 글꼴로 보이다가 다 받으면 바로 다시 그립니다. 못 받으면(오프라인 등) 대체 글꼴로 계속 동작하고 20초 뒤 다시 시도합니다. */
  var LOCAL_FONT_BASE = '/fonts/anno/';
  var LOCAL_FONTS = {
    pretendard: { fam: 'YN Pretendard', faces: [['Pretendard-SemiBold.woff2', '100 700'], ['Pretendard-Bold.woff2', '701 900']] },
    seoyun: { fam: 'YN Seoyun', faces: [['LeeSeoyun.woff2', null]] },
    positive: { fam: 'YN Positive', faces: [['OwnglyphPositive.woff2', null]] },
    /* v9.26 — 선교 문서와 같은 글꼴 파일 (public/fonts/doc) */
    paperlogy: { fam: 'YN Paperlogy', faces: [['/fonts/doc/paperlogy-400.woff2', '100 550'], ['/fonts/doc/paperlogy-700.woff2', '551 900']] },
    scdream: { fam: 'YN SCDream', faces: [['/fonts/doc/scdream-400.woff2', null]] },
    gowunbatang: { fam: 'YN GowunBatang', faces: [['/fonts/doc/gowunbatang-400.woff2', '100 550'], ['/fonts/doc/gowunbatang-700.woff2', '551 900']] },
    suit: { fam: 'YN SUIT', faces: [['/fonts/doc/suit-400.woff2', '100 550'], ['/fonts/doc/suit-700.woff2', '551 900']] },
    kopubdotum: { fam: 'YN KoPubDotum', faces: [['/fonts/doc/kopubdotum-400.woff2', '100 550'], ['/fonts/doc/kopubdotum-700.woff2', '551 900']] },
    chosungu: { fam: 'YN Chosungu', faces: [['/fonts/doc/chosungu-400.woff2', null]] },
    yuntaeng: { fam: 'YN Yuntaeng', faces: [['/fonts/doc/yuntaeng-400.woff2', null]] },
    yeeun: { fam: 'YN Yeeun', faces: [['/fonts/doc/yeeun-400.woff2', null]] },
    popcorn: { fam: 'YN Popcorn', faces: [['/fonts/doc/popcorn-400.woff2', null]] },
    konkon: { fam: 'YN Konkon', faces: [['/fonts/doc/konkon-400.woff2', null]] },
    goding: { fam: 'YN Goding', faces: [['/fonts/doc/goding-400.woff2', null]] }
  };
  var _lf = {}, _lfT = {}, _lfSubs = [];
  function _lfNotify() { _lfSubs.slice().forEach(function (f) { try { f(); } catch (e) {} }); }
  function onLocalFont(fn) { _lfSubs.push(fn); return function () { var i = _lfSubs.indexOf(fn); if (i >= 0) _lfSubs.splice(i, 1); }; }
  /** 글꼴이 준비됐으면 true. 아직이면 받기 시작하고 false (다 받으면 onLocalFont 로 알림) */
  function fontReady(key) {
    var d = LOCAL_FONTS[key]; if (!d) return true;
    var st = _lf[key];
    if (st === 2) return true;
    if (st === 1) return false;
    if (st === 3 && Date.now() - (_lfT[key] || 0) < 20000) return false;
    if (typeof document === 'undefined' || typeof FontFace === 'undefined' || !document.fonts) { _lf[key] = 3; _lfT[key] = Date.now(); return false; }
    _lf[key] = 1;
    try {
      Promise.all(d.faces.map(function (f) {
        var ff = new FontFace(d.fam, 'url(' + (f[0].charAt(0) === '/' ? '' : LOCAL_FONT_BASE) + f[0] + ') format("woff2")', f[1] ? { weight: f[1] } : {});
        return ff.load().then(function (x) { document.fonts.add(x); });
      })).then(function () { _lf[key] = 2; _lfNotify(); }, function () { _lf[key] = 3; _lfT[key] = Date.now(); });
    } catch (e) { _lf[key] = 3; _lfT[key] = Date.now(); }
    return false;
  }
  function textLike(k) { return k.indexOf('dyn:') === 0 || k.indexOf('g:') === 0; }
  function fontOf(it) { return FONTS[it && it.f] ? it.f : 'sans'; }

  /** 기호 목록 (서버 SYMBOLS 와 동일해야 함 — 시험에서 비교) */
  var SYMBOLS = [
    { k: 'sharp', n: '샵 ♯' }, { k: 'flat', n: '플랫 ♭' }, { k: 'natural', n: '제자리 ♮' }, { k: 'fermata', n: '늘임표' },
    { k: 'segno', n: '세뇨' }, { k: 'coda', n: '코다' }, { k: 'repeatStart', n: '도돌이 시작' }, { k: 'repeatEnd', n: '도돌이 끝' },
    { k: 'breath', n: '숨표' }, { k: 'cresc', n: '크레센도' }, { k: 'decresc', n: '데크레센도' }, { k: 'accent', n: '악센트' },
    { k: 'staccato', n: '스타카토' }, { k: 'tenuto', n: '테누토' }, { k: 'tie', n: '이음줄' }, { k: 'arrowDown', n: '↓ 화살표' },
    { k: 'arrowUp', n: '↑ 화살표' }, { k: 'star', n: '별' }, { k: 'check', n: '체크' }, { k: 'circle', n: '동그라미' }, { k: 'box', n: '네모' },
    { k: 'dyn:pp', n: 'pp' }, { k: 'dyn:p', n: 'p' }, { k: 'dyn:mp', n: 'mp' }, { k: 'dyn:mf', n: 'mf' }, { k: 'dyn:f', n: 'f' }, { k: 'dyn:ff', n: 'ff' },
    { k: 'dyn:dc', n: 'D.C.' }, { k: 'dyn:ds', n: 'D.S.' }, { k: 'dyn:tocoda', n: 'To Coda' }, { k: 'dyn:fine', n: 'Fine' },
    { k: 'g:quarter', n: '♩ 4분음표' }, { k: 'g:eighth', n: '♪ 8분음표' }, { k: 'g:sharp', n: '♯ 샵 (글자)' }, { k: 'g:flat', n: '♭ 플랫 (글자)' },
    /* 음표 · 쉼표 (도구 막대의 "음표") — grp: 'note' 는 음표 팔레트에만 나옵니다 */
    { k: 'n:1', n: '온음표', grp: 'note' }, { k: 'n:2', n: '2분음표', grp: 'note' }, { k: 'n:2d', n: '점2분음표', grp: 'note' }, { k: 'n:4', n: '4분음표', grp: 'note' },
    { k: 'n:4d', n: '점4분음표', grp: 'note' }, { k: 'n:8', n: '8분음표', grp: 'note' }, { k: 'n:8d', n: '점8분음표', grp: 'note' }, { k: 'n:16', n: '16분음표', grp: 'note' },
    { k: 'n:8b', n: '8분음표 2개', grp: 'note' }, { k: 'n:16b', n: '16분음표 4개', grp: 'note' }, { k: 'n:3', n: '셋잇단 (8분)', grp: 'note' },
    { k: 'n:hd', n: '음표 머리 (검은)', grp: 'note' }, { k: 'n:ho', n: '음표 머리 (흰)', grp: 'note' },     // 화음 표시용 — 기둥 없이 머리만, 누른 자리가 머리 가운데
    { k: 'n:r1', n: '온쉼표', grp: 'note' }, { k: 'n:r2', n: '2분쉼표', grp: 'note' }, { k: 'n:r4', n: '4분쉼표', grp: 'note' }, { k: 'n:r8', n: '8분쉼표', grp: 'note' }, { k: 'n:r16', n: '16분쉼표', grp: 'note' }
  ];
  var DYN_TEXT = { pp: 'pp', p: 'p', mp: 'mp', mf: 'mf', f: 'f', ff: 'ff', dc: 'D.C.', ds: 'D.S.', tocoda: 'To Coda', fine: 'Fine' };

  var _seq = 0;
  var CLIP = { item: null, items: [], n: 0, pg: 0, text: '' };          // 필기 복사 · 붙여넣기 — 열린 악보가 바뀌어도 남음 (같은 페이지 안)
  function newId() {
    var r = ''; for (var i = 0; i < 5; i++) r += Math.floor(Math.random() * 36).toString(36);
    return 'a' + Date.now().toString(36) + (++_seq).toString(36) + r;
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function doc0() { return typeof document !== 'undefined' ? document : { activeElement: null }; }
  function r4(v) { return Math.round(v * 10000) / 10000; }
  /** 0~1 좌표 점들이 아주 좁은 곳에 모여 있나 (톡 친 것인가) */
  function tinyPath(p) { if (!p || p.length < 2) return true; var x0 = p[0], x1 = p[0], y0 = p[1], y1 = p[1]; for (var i = 2; i + 1 < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); } return (x1 - x0) < 0.012 && (y1 - y0) < 0.012; }

  /** 점 줄이기 (Douglas–Peucker) — 손떨림 · 불필요한 점을 없애 전송량과 저장량을 줄입니다. p = [x,y,x,y…] (0~1), eps = 비율 */
  function simplify(p, eps) {
    var n = p.length / 2; if (n <= 2) return p.slice();
    var keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    var stack = [[0, n - 1]];
    while (stack.length) {
      var seg = stack.pop(), a = seg[0], b = seg[1], ax = p[a * 2], ay = p[a * 2 + 1], bx = p[b * 2], by = p[b * 2 + 1], dmax = 0, idx = -1;
      var dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
      for (var i = a + 1; i < b; i++) {
        var px = p[i * 2], py = p[i * 2 + 1], d;
        if (len2 === 0) d = Math.hypot(px - ax, py - ay);
        else { var t = clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1); d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy)); }
        if (d > dmax) { dmax = d; idx = i; }
      }
      if (dmax > eps && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
    }
    var out = []; for (var j = 0; j < n; j++) if (keep[j]) out.push(r4(p[j * 2]), r4(p[j * 2 + 1]));
    return out;
  }
  /** 점이 maxPts 개를 넘으면 eps 를 키워가며 줄입니다 */
  function limitPoints(p, maxPts) {
    var eps = 0.0003, out = simplify(p, eps), guard = 0;
    while (out.length / 2 > maxPts && guard++ < 20) { eps *= 1.6; out = simplify(p, eps); }
    return out;
  }
  /** 2026-11 필압 펜 — 점을 줄일 때 필압(pr)도 같은 점만 남김. 반환 { p, pr } */
  function limitPointsPr(p, pr, maxPts) {
    var n = p.length / 2;
    if (!pr || pr.length !== n) return { p: limitPoints(p, maxPts), pr: null };
    var eps = 0.0003, out = simplify(p, eps), guard = 0;
    while (out.length / 2 > maxPts && guard++ < 20) { eps *= 1.6; out = simplify(p, eps); }
    if (out.length === p.length) return { p: out, pr: pr.slice() };
    var opr = [], j = 0;                                                           // simplify 는 원래 점을 순서대로 골라 남기므로 같은 좌표를 앞에서부터 찾아 맞춤
    for (var k = 0; k < out.length / 2; k++) {
      var x = out[k * 2], y = out[k * 2 + 1];
      while (j < n && !(r4(p[j * 2]) === x && r4(p[j * 2 + 1]) === y)) j++;
      opr.push(j < n ? pr[j] : pr[n - 1]); j++;
    }
    return { p: out, pr: opr };
  }
  /* ------------------------------------------------------------ 2026-11 — 필압 펜 (굿노트 느낌)
     · 획마다 pk: 'b' 볼펜(굵기 거의 일정 · 필압 살짝) / 'f' 만년필(필압 따라 굵기 크게 · 끝이 가늘게 빠짐), pr: 점마다 필압 0~100
     · 그리기: 점 사이를 캣멀-롬 곡선으로 촘촘히 나눈 뒤, 점마다 반지름을 정해 양쪽 외곽선을 만들어 한 번에 채움(fill)
     · pk 가 없는 예전 획은 예전 그대로 (일정한 굵기의 선) */
  function penR(kind, pv, base) { return kind === 'f' ? base * (0.35 + 1.3 * pv) : base * (0.84 + 0.32 * pv); }
  function varStroke(c, p, pr, kind, W, H, wpx, live) {
    var n = p.length / 2; if (!n) return;
    var base = wpx / 2, X = [], Y = [], V = [], i, k;
    if (n === 1) { c.beginPath(); c.arc(p[0] * W, p[1] * H, Math.max(0.4, penR(kind, (pr[0] || 50) / 100, base)), 0, 7); c.fill(); return; }
    for (i = 0; i < n - 1; i++) {                                                 // 캣멀-롬으로 촘촘히 (약 2.5px 간격)
      var i0 = i > 0 ? i - 1 : 0, i3 = i + 2 < n ? i + 2 : n - 1;
      var x0 = p[i0 * 2] * W, y0 = p[i0 * 2 + 1] * H, x1 = p[i * 2] * W, y1 = p[i * 2 + 1] * H, x2 = p[i * 2 + 2] * W, y2 = p[i * 2 + 3] * H, x3 = p[i3 * 2] * W, y3 = p[i3 * 2 + 1] * H;
      var v1 = pr[i] / 100, v2 = pr[i + 1] / 100, steps = Math.max(1, Math.min(16, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 1.5)));
      for (k = 0; k < steps; k++) {
        var t = k / steps, t2 = t * t, t3 = t2 * t;
        var qx = 0.5 * (2 * x1 + (-x0 + x2) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 + (-x0 + 3 * x1 - 3 * x2 + x3) * t3);
        var qy = 0.5 * (2 * y1 + (-y0 + y2) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (-y0 + 3 * y1 - 3 * y2 + y3) * t3);
        if (X.length && Math.abs(qx - X[X.length - 1]) + Math.abs(qy - Y[Y.length - 1]) < 0.3) continue;      // 겹친 점은 건너뜀 (방향이 흔들려 외곽선이 꺾이지 않게)
        X.push(qx); Y.push(qy); V.push(v1 + (v2 - v1) * t);
      }
    }
    var ex = p[n * 2 - 2] * W, ey = p[n * 2 - 1] * H;
    if (!X.length || Math.abs(ex - X[X.length - 1]) + Math.abs(ey - Y[Y.length - 1]) >= 0.3) { X.push(ex); Y.push(ey); V.push(pr[n - 1] / 100); }
    if (X.length === 1) { c.beginPath(); c.arc(X[0], Y[0], Math.max(0.4, penR(kind, V[0], base)), 0, 7); c.fill(); return; }
    var m = X.length, L = [0];
    for (i = 1; i < m; i++) L.push(L[i - 1] + Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]));
    var tot = L[m - 1], tap = live ? (kind === 'f' ? base * 7 : base * 2.2) : kind === 'f' ? Math.min(tot * 0.22, base * 7) : Math.min(tot * 0.12, base * 2.2), tmin = kind === 'f' ? 0.32 : 0.7;   // 긋는 중(live)에는 끝을 가늘게 빼지 않음 — 펜을 뗄 때 한 번에
    var R = [];
    for (i = 0; i < m; i++) {
      var r = penR(kind, V[i], base);
      if (tap > 0) { var a = Math.min(1, L[i] / tap), b = live ? 1 : Math.min(1, (tot - L[i]) / tap); a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); r *= tmin + (1 - tmin) * Math.min(a, b); }
      R.push(Math.max(0.35, r));
    }
    var lx = [], ly = [], rx = [], ry = [], ang = [];
    for (i = 0; i < m; i++) {
      var a0 = Math.max(0, i - 1), a1 = Math.min(m - 1, i + 1), dx = X[a1] - X[a0], dy = Y[a1] - Y[a0], dl = Math.hypot(dx, dy);
      if (dl < 1e-6) { dx = 1; dy = 0; dl = 1; if (i > 0) { ang.push(ang[i - 1]); lx.push(X[i] + (lx[i - 1] - X[i - 1])); ly.push(Y[i] + (ly[i - 1] - Y[i - 1])); rx.push(X[i] + (rx[i - 1] - X[i - 1])); ry.push(Y[i] + (ry[i - 1] - Y[i - 1])); continue; } }
      var nx = -dy / dl, ny = dx / dl;
      ang.push(Math.atan2(dy, dx)); lx.push(X[i] + nx * R[i]); ly.push(Y[i] + ny * R[i]); rx.push(X[i] - nx * R[i]); ry.push(Y[i] - ny * R[i]);
    }
    c.beginPath(); c.moveTo(lx[0], ly[0]);
    for (i = 1; i < m; i++) c.lineTo(lx[i], ly[i]);
    c.arc(X[m - 1], Y[m - 1], R[m - 1], ang[m - 1] + Math.PI / 2, ang[m - 1] - Math.PI / 2, true);              // 끝 둥글게
    for (i = m - 1; i >= 0; i--) c.lineTo(rx[i], ry[i]);
    c.arc(X[0], Y[0], R[0], ang[0] - Math.PI / 2, ang[0] + Math.PI / 2, true);                                  // 시작 둥글게
    c.closePath(); c.fill();
  }

  /* ------------------------------------------------------------ 기호 그리기 (중심 (0,0), s = 기호 크기(px)) */
  function ln(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
  var SYM = {
    sharp: function (c, s) { c.lineWidth = Math.max(1.4, s * 0.06); ln(c, -.17 * s, -.5 * s, -.17 * s, .44 * s); ln(c, .17 * s, -.44 * s, .17 * s, .5 * s); c.lineWidth = Math.max(2.2, s * 0.13); ln(c, -.38 * s, .12 * s, .38 * s, -.04 * s); ln(c, -.38 * s, .34 * s, .38 * s, .18 * s); },
    flat: function (c, s) { c.lineWidth = Math.max(1.5, s * 0.07); ln(c, -.15 * s, -.55 * s, -.15 * s, .42 * s); c.beginPath(); c.moveTo(-.15 * s, .42 * s); c.bezierCurveTo(.5 * s, .2 * s, .5 * s, -.28 * s, -.15 * s, -.06 * s); c.stroke(); },
    natural: function (c, s) { c.lineWidth = Math.max(1.4, s * 0.06); ln(c, -.16 * s, -.5 * s, -.16 * s, .22 * s); ln(c, .16 * s, -.22 * s, .16 * s, .5 * s); c.lineWidth = Math.max(2.2, s * 0.12); ln(c, -.16 * s, .12 * s, .16 * s, .05 * s); ln(c, -.16 * s, -.06 * s, .16 * s, -.13 * s); },
    fermata: function (c, s) { c.lineWidth = Math.max(1.6, s * 0.08); c.beginPath(); c.arc(0, .2 * s, .42 * s, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(0, .1 * s, .07 * s, 0, 7); c.fill(); },
    segno: function (c, s) { c.lineWidth = Math.max(1.6, s * 0.08); c.beginPath(); c.moveTo(.25 * s, -.3 * s); c.bezierCurveTo(-.3 * s, -.6 * s, -.4 * s, -.05 * s, 0, 0); c.bezierCurveTo(.4 * s, .05 * s, .3 * s, .6 * s, -.25 * s, .3 * s); c.stroke(); ln(c, -.32 * s, .42 * s, .32 * s, -.42 * s); c.beginPath(); c.arc(-.3 * s, -.04 * s, .05 * s, 0, 7); c.arc(.3 * s, .04 * s, .05 * s, 0, 7); c.fill(); },
    coda: function (c, s) { c.lineWidth = Math.max(1.6, s * 0.07); c.beginPath(); c.arc(0, 0, .3 * s, 0, 7); c.stroke(); ln(c, 0, -.5 * s, 0, .5 * s); ln(c, -.5 * s, 0, .5 * s, 0); },
    repeatStart: function (c, s) { c.fillRect(-.32 * s, -.5 * s, .12 * s, s); c.lineWidth = Math.max(1.2, s * 0.04); ln(c, -.1 * s, -.5 * s, -.1 * s, .5 * s); c.beginPath(); c.arc(.12 * s, -.14 * s, .055 * s, 0, 7); c.arc(.12 * s, .14 * s, .055 * s, 0, 7); c.fill(); },
    repeatEnd: function (c, s) { c.fillRect(.2 * s, -.5 * s, .12 * s, s); c.lineWidth = Math.max(1.2, s * 0.04); ln(c, .1 * s, -.5 * s, .1 * s, .5 * s); c.beginPath(); c.arc(-.12 * s, -.14 * s, .055 * s, 0, 7); c.arc(-.12 * s, .14 * s, .055 * s, 0, 7); c.fill(); },
    breath: function (c, s) { c.lineWidth = Math.max(2, s * 0.1); c.lineCap = 'round'; c.beginPath(); c.moveTo(-.05 * s, -.3 * s); c.quadraticCurveTo(.3 * s, -.25 * s, 0, .3 * s); c.stroke(); },
    cresc: function (c, s, len) { c.lineWidth = Math.max(1.6, s * 0.07); c.beginPath(); c.moveTo(len, -.22 * s); c.lineTo(0, 0); c.lineTo(len, .22 * s); c.stroke(); },
    decresc: function (c, s, len) { c.lineWidth = Math.max(1.6, s * 0.07); c.beginPath(); c.moveTo(0, -.22 * s); c.lineTo(len, 0); c.lineTo(0, .22 * s); c.stroke(); },
    accent: function (c, s) { c.lineWidth = Math.max(1.8, s * 0.09); c.beginPath(); c.moveTo(-.38 * s, -.24 * s); c.lineTo(.38 * s, 0); c.lineTo(-.38 * s, .24 * s); c.stroke(); },
    staccato: function (c, s) { c.beginPath(); c.arc(0, 0, Math.max(2, .11 * s), 0, 7); c.fill(); },
    tenuto: function (c, s) { c.lineWidth = Math.max(2, s * 0.1); ln(c, -.38 * s, 0, .38 * s, 0); },
    tie: function (c, s, len) { c.lineWidth = Math.max(1.6, s * 0.07); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len / 2, s * .55, len, 0); c.stroke(); },
    arrowDown: function (c, s) { c.lineWidth = Math.max(1.8, s * 0.08); ln(c, 0, -.5 * s, 0, .5 * s); c.beginPath(); c.moveTo(-.25 * s, .22 * s); c.lineTo(0, .5 * s); c.lineTo(.25 * s, .22 * s); c.stroke(); },
    arrowUp: function (c, s) { c.lineWidth = Math.max(1.8, s * 0.08); ln(c, 0, -.5 * s, 0, .5 * s); c.beginPath(); c.moveTo(-.25 * s, -.22 * s); c.lineTo(0, -.5 * s); c.lineTo(.25 * s, -.22 * s); c.stroke(); },
    star: function (c, s) { c.beginPath(); for (var i = 0; i < 10; i++) { var r = i % 2 ? .22 * s : .5 * s, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); },
    check: function (c, s) { c.lineWidth = Math.max(2, s * 0.1); c.lineJoin = 'round'; c.beginPath(); c.moveTo(-.4 * s, 0); c.lineTo(-.1 * s, .34 * s); c.lineTo(.4 * s, -.4 * s); c.stroke(); },
    circle: function (c, s) { c.lineWidth = Math.max(1.8, s * 0.07); c.beginPath(); c.ellipse(0, 0, .55 * s, .42 * s, 0, 0, 7); c.stroke(); },
    box: function (c, s) { c.lineWidth = Math.max(1.8, s * 0.07); c.strokeRect(-.6 * s, -.4 * s, 1.2 * s, .8 * s); }
  };
  /* 음표 · 쉼표 — 머리(기울인 타원) 중심이 (hx, .34s), 기둥은 오른쪽에서 위로 */
  function nHead(c, s, x, y, open) {
    c.save(); c.translate(x, y); c.rotate(-0.36); c.beginPath(); c.ellipse(0, 0, .2 * s, .135 * s, 0, 0, 7);
    if (open) { c.lineWidth = Math.max(1.6, s * .075); c.stroke(); } else c.fill(); c.restore();
  }
  function nStem(c, s, x, y) { c.lineWidth = Math.max(1.3, s * .05); ln(c, x + .185 * s, y - .04 * s, x + .185 * s, y - .86 * s); return x + .185 * s; }
  function nFlag(c, s, sx, top, i) {
    var y = top + i * .26 * s; c.lineWidth = Math.max(1.5, s * .07); c.beginPath(); c.moveTo(sx, y);
    c.bezierCurveTo(sx + .05 * s, y + .2 * s, sx + .34 * s, y + .22 * s, sx + .24 * s, y + .5 * s); c.stroke();
  }
  function nDot(c, s, x, y) { c.beginPath(); c.arc(x + .36 * s, y - .04 * s, Math.max(1.6, .055 * s), 0, 7); c.fill(); }
  function nNote(c, s, open, stem, flags, dot) {
    var hx = stem ? -.1 * s : 0, hy = .34 * s; nHead(c, s, hx, hy, open);
    if (stem) { var sx = nStem(c, s, hx, hy); for (var i = 0; i < flags; i++) nFlag(c, s, sx, hy - .86 * s, i); }
    if (dot) nDot(c, s, hx + (flags ? .14 * s : 0), hy);
  }
  function nBeam(c, s, n, beams) {
    var gap = n === 2 ? .5 * s : .44 * s, x0 = -gap * (n - 1) / 2 - .1 * s, hy = .34 * s, top = hy - .86 * s, xs = [];
    for (var i = 0; i < n; i++) { nHead(c, s, x0 + i * gap, hy, false); xs.push(nStem(c, s, x0 + i * gap, hy)); }
    for (var b = 0; b < beams; b++) c.fillRect(xs[0] - .02 * s, top + b * .17 * s, xs[n - 1] - xs[0] + .04 * s, .1 * s);
  }
  function rFlags(c, s, n) {
    c.lineWidth = Math.max(1.4, s * .06);
    var x0 = .12 * s, y0 = -.36 * s; ln(c, x0 + .04 * s, y0, x0 - .2 * s - (n - 1) * .08 * s, y0 + (.5 + n * .2) * s);
    for (var i = 0; i < n; i++) { var x = x0 - i * .08 * s, y = y0 + i * .24 * s; c.beginPath(); c.arc(x - .2 * s, y + .02 * s, .075 * s, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - .2 * s, y + .08 * s); c.quadraticCurveTo(x - .05 * s, y + .1 * s, x + .04 * s, y); c.stroke(); }
  }
  var NOTE = {
    '1': function (c, s) { nHead(c, s * 1.25, 0, 0, true); },
    hd: function (c, s) { nHead(c, s, 0, 0, false); },
    ho: function (c, s) { nHead(c, s, 0, 0, true); },
    '2': function (c, s) { nNote(c, s, true, true, 0, false); },
    '2d': function (c, s) { nNote(c, s, true, true, 0, true); },
    '4': function (c, s) { nNote(c, s, false, true, 0, false); },
    '4d': function (c, s) { nNote(c, s, false, true, 0, true); },
    '8': function (c, s) { nNote(c, s, false, true, 1, false); },
    '8d': function (c, s) { nNote(c, s, false, true, 1, true); },
    '16': function (c, s) { nNote(c, s, false, true, 2, false); },
    '8b': function (c, s) { nBeam(c, s, 2, 1); },
    '16b': function (c, s) { nBeam(c, s, 4, 2); },
    '3': function (c, s) { nBeam(c, s, 3, 1); c.font = 'italic 700 ' + (.34 * s) + 'px "Times New Roman",Georgia,serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText('3', -.1 * s + .185 * s, -.62 * s); },
    r1: function (c, s) { c.lineWidth = Math.max(1.4, s * .05); ln(c, -.4 * s, -.12 * s, .4 * s, -.12 * s); c.fillRect(-.22 * s, -.12 * s, .44 * s, .18 * s); },
    r2: function (c, s) { c.lineWidth = Math.max(1.4, s * .05); ln(c, -.4 * s, .12 * s, .4 * s, .12 * s); c.fillRect(-.22 * s, -.06 * s, .44 * s, .18 * s); },
    r4: function (c, s) {
      c.lineWidth = Math.max(2, s * .11); c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
      c.moveTo(-.08 * s, -.52 * s); c.lineTo(.12 * s, -.24 * s); c.lineTo(-.1 * s, .02 * s); c.lineTo(.12 * s, .26 * s);
      c.quadraticCurveTo(-.22 * s, .14 * s, -.02 * s, .5 * s); c.stroke();
    },
    r8: function (c, s) { rFlags(c, s, 1); },
    r16: function (c, s) { rFlags(c, s, 2); }
  };
  Object.keys(NOTE).forEach(function (k) { SYM['n:' + k] = NOTE[k]; });
  function symBox(k, it, W, H) {              // 기호가 차지하는 사각형(px) — 판정 · 지우개용
    var s = (it.sz || 0.03) * W, x = it.x * W, y = it.y * H;
    if (STRETCH[k]) { var len = (it.w2 || 0.08) * W; return { x1: x - 4, y1: y - s * .5, x2: x + len + 4, y2: y + s * .6 }; }
    if (k.indexOf('g:') === 0) return { x1: x - s * .38, y1: y - s * .55, x2: x + s * .38, y2: y + s * .55 };
    if (k === 'n:hd' || k === 'n:ho') return { x1: x - s * .24, y1: y - s * .18, x2: x + s * .24, y2: y + s * .18 };
    if (k.indexOf('n:') === 0) { var wide = k === 'n:16b' ? .9 : k === 'n:3' ? .66 : k === 'n:8b' ? .5 : .36; return { x1: x - s * wide, y1: y - s * .62, x2: x + s * wide, y2: y + s * .52 }; }
    var half = k.indexOf('dyn:') === 0 ? { w: s * (DYN_TEXT[k.slice(4)].length * .3 + .2), h: s * .5 } : { w: s * .62, h: s * .55 };
    return { x1: x - half.w, y1: y - half.h, x2: x + half.w, y2: y + half.h };
  }

  /** 선택 표시 · 잡기용 — 글자 · 기호 · 송폼 라벨이 차지하는 사각형(px) */
  function itemBox(it, W, H) {
    if (it.t === 'text') {
      var px = Math.max(8, (it.sz || 0.025) * W), w = textWidth(it, W), tp = textPad(it, px);
      if (tp) { var g = textPlate(px, w, tp); return { x: it.x * W + g.x - 2, y: it.y * H + g.y - 2, w: g.w + 4, h: g.h + 4 }; }
      return { x: it.x * W - 3, y: it.y * H - px - 1, w: w + 6, h: px * 1.3 + 4 };
    }
    if (it.t === 'sym') { var b = symBox(it.k, it, W, H); return { x: b.x1, y: b.y1, w: b.x2 - b.x1, h: b.y2 - b.y1 }; }
    if (it.t === 'fbox') { var lb = fboxLabel(it, W, H); return { x: lb.x, y: lb.y, w: lb.w, h: lb.h }; }
    if (it.t === 'pen' || it.t === 'hl') { var bb = strokeBB(it.p); if (!bb) return null; var hw = Math.max(2, (it.w || 0.003) * W / 2); return { x: bb.x1 * W - hw, y: bb.y1 * H - hw, w: (bb.x2 - bb.x1) * W + hw * 2, h: (bb.y2 - bb.y1) * H + hw * 2 }; }
    return null;
  }
  /** v10 — 글자 바탕 · 테두리: 글자 둘레 여백(px). 바탕도 테두리도 없으면 0 */
  function okHex(c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c); }
  function textPad(it, px) { return (okHex(it.bg) || okHex(it.bd)) ? Math.max(3, px * 0.3) : 0; }
  /** 바탕 · 테두리 상자 (글자 기준선 (0,0) 기준) */
  function textPlate(px, w, p) { return { x: -p, y: -px * 0.95 - p * 0.5, w: w + p * 2, h: px * 1.24 + p }; }
  /** V848 — 펜 · 형광펜 획의 테두리 (0~1 좌표) */
  function strokeBB(p) {
    p = p || []; if (p.length < 2) return null;
    var x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
    for (var i = 0; i + 1 < p.length; i += 2) { if (p[i] < x1) x1 = p[i]; if (p[i] > x2) x2 = p[i]; if (p[i + 1] < y1) y1 = p[i + 1]; if (p[i + 1] > y2) y2 = p[i + 1]; }
    return { x1: x1, y1: y1, x2: x2, y2: y2 };
  }
  function isStroke(it) { return !!it && (it.t === 'pen' || it.t === 'hl'); }
  /* V848 — 선택·이동 도구로 펜 · 형광펜 획도 눌러 고를 수 있습니다 (옮기기 · 지우기 · 색 바꾸기 · 누가 썼는지 보기) */
  function movable(it, strokes) { return !!it && (it.t === 'text' || it.t === 'sym' || it.t === 'fbox' || (!!strokes && isStroke(it))); }
  var SZ_RANGE = { text: [0.012, 0.08], sym: [0.012, 0.12], fbox: [0.008, 0.06] };

  /* ------------------------------------------------------------ 송폼 박스 도우미 */
  function isLightColor(c) { var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || ''); return !!m && (parseInt(m[1], 16) * 0.3 + parseInt(m[2], 16) * 0.59 + parseInt(m[3], 16) * 0.11) > 170; }
  function rrect(c, x, y, w, h, r) { c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h); c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); }
  var _fm = null;
  /**
   * 송폼 라벨 — 박스 없이 V · C · P · B · Int 같은 글자만 악보 위에 또렷하게 씁니다 (글자 둘레의 흰(또는 어두운) 테두리로 어떤 악보 위에서도 잘 보임).
   * 저장 형식은 예전 "송폼 박스"(t:'fbox')와 같아서, 이미 그려 둔 박스도 지워지지 않고 글자 라벨만 남겨 그립니다.
   *  · 새 라벨은 w=h=0.01 로 저장하고, 누른 자리가 글자의 한가운데입니다.
   *  · 예전 박스(w · h 가 0.03 보다 큼)는 예전 이름표 자리(박스 왼쪽 위)에 그대로 글자만 그립니다.
   */
  function fboxLegacy(it) { return (it.w || 0) > 0.03 || (it.h || 0) > 0.03; }
  function fboxLabel(it, W, H) {
    var px = Math.max(12, Math.min(44, (it.sz || 0.026) * W)), pad = Math.max(3, px * 0.28), tw = 0, s = String(it.k || '');
    try { if (typeof document !== 'undefined') { _fm = _fm || document.createElement('canvas').getContext('2d'); _fm.font = '800 ' + px + 'px ' + FONTS.sans; tw = _fm.measureText(s).width; } } catch (e) {}
    if (!tw) tw = s.length * px * 0.62;
    var w = tw + pad * 2, h = px + pad, x, y;
    if (fboxLegacy(it)) { x = it.x * W; y = it.y * H - h; if (y < 0) y = it.y * H; }
    else { x = it.x * W - w / 2; y = it.y * H - h / 2; }
    x = Math.max(0, Math.min(Math.max(0, W - w), x)); y = Math.max(0, Math.min(Math.max(0, H - h), y));
    return { x: x, y: y, w: w, h: h, px: px, pad: pad };
  }

  /* ------------------------------------------------------------ 항목 그리기
     V836 — 필기 선을 캣멀-롬(Catmull-Rom) 곡선으로: 찍힌 점을 모두 정확히 지나면서 그 사이를 매끄럽게 이어 손글씨(GoodNotes) 느낌에 가깝게.
     (예전에는 "중간점만 지나는" 곡선이라 각진 곳이 깎였습니다.) 저장되는 점 데이터는 그대로라서 예전 필기도 그대로 보이고, 서버 · 다른 기기와 호환됩니다. */
  var INK_PX = 10e6;                   // V865 — 필기 캔버스 최대 화소 (iPad 캔버스 한도 1,670만보다 넉넉히 아래 · 악보 그림 한도 1,400만과 비슷한 선명도)
  function strokePath(c, p, W, H) {
    var n = p.length / 2; if (!n) return;
    function X(i) { return p[i * 2] * W; } function Y(i) { return p[i * 2 + 1] * H; }
    c.beginPath(); c.moveTo(X(0), Y(0));
    if (n === 1) { c.lineTo(X(0) + 0.01, Y(0)); return; }
    if (n === 2) { c.lineTo(X(1), Y(1)); return; }
    for (var i = 0; i < n - 1; i++) {
      var i0 = i > 0 ? i - 1 : 0, i3 = i + 2 < n ? i + 2 : n - 1;
      var p0x = X(i0), p0y = Y(i0), p1x = X(i), p1y = Y(i), p2x = X(i + 1), p2y = Y(i + 1), p3x = X(i3), p3y = Y(i3);
      c.bezierCurveTo(p1x + (p2x - p0x) / 6, p1y + (p2y - p0y) / 6, p2x - (p3x - p1x) / 6, p2y - (p3y - p1y) / 6, p2x, p2y);
    }
  }
  /* 화면에 그릴 때만 색을 바꿔 보여 주기 (저장된 색은 그대로) — 내 노트의 어두운 유리 종이에서 검정 펜이 밝게 보이도록.
     라이브 악보(흰 악보)는 설정하지 않으므로 그대로입니다. */
  var DISP = { map: null, halo: 'rgba(255,255,255,.9)' };
  function dispC(c) { if (!DISP.map) return c; try { return DISP.map(c) || c; } catch (e) { return c; } }
  /** 긋는 중인 획을 그릴 항목으로 — 예측점(pred)에는 마지막 필압을 이어 붙임 */
  function curItem(cc, pts) {
    var it = { t: cc.kind, c: cc.color, w: cc.w, p: pts, line: cc.straight };
    if (cc.pk && cc.pr && !cc.straight) { var pr = cc.pr.slice(0, pts.length / 2), last = pr.length ? pr[pr.length - 1] : 50; while (pr.length < pts.length / 2) pr.push(last); it.pk = cc.pk; it.pr = pr; it.live = 1; }
    return it;
  }
  /** 손으로 그린 획이 직선 · 동그라미 · 네모에 충분히 가까우면 반듯한 점들로 → { k, p } | null. 작은 글씨(60px 미만)는 건드리지 않음 */
  function shapeOf(p, W, H) {
    var n = p.length / 2, i, X = [], Y = []; if (n < 6) return null;
    for (i = 0; i < n; i++) { X.push(p[i * 2] * W); Y.push(p[i * 2 + 1] * H); }
    var len = 0; for (i = 1; i < n; i++) len += Math.hypot(X[i] - X[i - 1], Y[i] - Y[i - 1]);
    var x1 = Math.min.apply(null, X), x2 = Math.max.apply(null, X), y1 = Math.min.apply(null, Y), y2 = Math.max.apply(null, Y), w = x2 - x1, h = y2 - y1, big = Math.max(w, h);
    if (big < 60) return null;
    var dx = X[n - 1] - X[0], dy = Y[n - 1] - Y[0], ch = Math.hypot(dx, dy), out = [], put = function (x, y) { out.push(r4(clamp(x / W, 0, 1)), r4(clamp(y / H, 0, 1))); };
    if (ch > len * 0.9) {                                                          // 직선 — 거의 수평 · 수직이면 딱 맞춤
      var dev = 0; for (i = 0; i < n; i++) dev = Math.max(dev, Math.abs((X[i] - X[0]) * dy - (Y[i] - Y[0]) * dx) / (ch || 1));
      if (dev > Math.max(6, ch * 0.06)) return null;
      var ex = X[n - 1], ey = Y[n - 1]; if (Math.abs(dy) < Math.abs(dx) * 0.07) ey = Y[0]; else if (Math.abs(dx) < Math.abs(dy) * 0.07) ex = X[0];
      put(X[0], Y[0]); put(ex, ey); return { k: 'line', p: out };
    }
    if (ch > big * 0.28 || Math.min(w, h) < 22) return null;                        // 닫히지 않은 획
    var cx = (x1 + x2) / 2, cy = (y1 + y2) / 2, a = w / 2, b = h / 2, eE = 0, eR = 0;
    for (i = 0; i < n; i++) {
      eE += Math.abs(Math.hypot((X[i] - cx) / a, (Y[i] - cy) / b) - 1);
      eR += Math.min(Math.abs(X[i] - x1), Math.abs(X[i] - x2), Math.abs(Y[i] - y1), Math.abs(Y[i] - y2)) / Math.min(a, b);
    }
    eE /= n; eR /= n;
    if (Math.min(eE, eR) > 0.13) return null;
    if (eE <= eR) { if (Math.abs(w - h) < big * 0.12) a = b = (a + b) / 2; for (i = 0; i <= 56; i++) put(cx + a * Math.cos(i / 56 * 2 * Math.PI - Math.PI / 2), cy + b * Math.sin(i / 56 * 2 * Math.PI - Math.PI / 2)); return { k: 'ellipse', p: out }; }
    [[x1, y1], [x2, y1], [x2, y2], [x1, y2], [x1, y1]].forEach(function (q, k, all) {   // 모서리가 둥글어지지 않게 모서리 바로 앞뒤에 점을 하나씩 더
      if (k) { var o0 = all[k - 1], L = Math.hypot(q[0] - o0[0], q[1] - o0[1]) || 1, t = Math.min(0.2, 1.2 / L); put(o0[0] + (q[0] - o0[0]) * t, o0[1] + (q[1] - o0[1]) * t); put((o0[0] + q[0]) / 2, (o0[1] + q[1]) / 2); put(q[0] - (q[0] - o0[0]) * t, q[1] - (q[1] - o0[1]) * t); }
      put(q[0], q[1]);
    });
    return { k: 'rect', p: out };
  }
  function setDisplay(o) { DISP.map = (o && typeof o.map === 'function') ? o.map : null; DISP.halo = (o && o.halo) || 'rgba(255,255,255,.9)'; }
  /** 항목 하나를 ctx 에 그림. W,H = 그릴 페이지의 픽셀 크기. o.alpha = 전체 투명도 */
  function drawItem(c, it, W, H, o) {
    o = o || {};
    c.save();
    try {
      c.strokeStyle = c.fillStyle = dispC(it.c || '#ff5a1f'); c.lineCap = 'round'; c.lineJoin = 'round';
      if (o.alpha != null) c.globalAlpha = o.alpha;
      if (it.t === 'pen' && (it.pk === 'b' || it.pk === 'f') && it.pr && it.p && it.pr.length === it.p.length / 2 && !it.line) varStroke(c, it.p, it.pr, it.pk, W, H, Math.max(0.8, (it.w || 0.003) * W), !!it.live);   // 2026-11 필압 펜
      else if (it.t === 'pen') { c.lineWidth = Math.max(0.8, (it.w || 0.003) * W); strokePath(c, it.p || [], W, H); c.stroke(); }
      else if (it.t === 'hl') {
        /* v10 — 굿노트 방식: 곱하기(multiply)로 칠하면 검은 음표 · 글자는 그대로 검고 흰 종이만 물듭니다 (형광펜이 글자 "밑에" 있는 것처럼) */
        if (o.blend) c.globalCompositeOperation = 'multiply';
        c.globalAlpha = (o.alpha == null ? 1 : o.alpha) * 0.38; c.lineCap = it.line ? 'butt' : 'round'; c.lineWidth = Math.max(2, (it.w || 0.02) * W); strokePath(c, it.p || [], W, H); c.stroke();
      }
      else if (it.t === 'text') {
        var px = Math.max(8, (it.sz || 0.025) * W), tpad = textPad(it, px), a0 = (o.alpha == null ? 1 : o.alpha);
        c.translate(it.x * W, it.y * H); if (it.rot) c.rotate(it.rot * Math.PI / 180);
        fontReady(it.f); c.font = (it.chord ? '800 ' : '600 ') + px + 'px ' + FONTS[fontOf(it)]; c.textBaseline = 'alphabetic';
        if (tpad && it.s) {                                                                // v10 — 글자 바탕 · 테두리 (둥근 네모)
          var pg = textPlate(px, c.measureText(it.s).width, tpad), rr0 = Math.max(2, px * 0.2);
          c.save(); c.globalAlpha = a0; c.beginPath();
          if (c.roundRect) c.roundRect(pg.x, pg.y, pg.w, pg.h, rr0); else rrect(c, pg.x, pg.y, pg.w, pg.h, rr0);
          if (okHex(it.bg)) { c.fillStyle = it.bg; c.fill(); }
          if (okHex(it.bd)) { c.lineWidth = Math.max(1.2, px * 0.08); c.strokeStyle = okHex(it.bg) ? it.bd : dispC(it.bd); c.stroke(); }
          c.restore();
        } else if (it.chord && it.s) {                                                     // 코드는 악보에 이미 있는 코드 위에 덮어 쓰므로, 밑에 흰 바탕을 깔아 원래 코드를 가립니다
          var cw = c.measureText(it.s).width, cp = Math.max(2, px * 0.14);
          c.save(); c.globalAlpha = a0; c.fillStyle = '#FFFFFF'; c.fillRect(-cp, -px * 0.92, cw + cp * 2, px * 1.2); c.restore();
        }
        if (!okHex(it.bg)) { c.lineWidth = Math.max(2, px * 0.2); c.strokeStyle = DISP.halo; c.strokeText(it.s || '', 0, 0); }    // 바탕이 있으면 흰 테두리(번짐 방지)가 필요 없음
        c.fillStyle = okHex(it.bg) ? (it.c || '#ff5a1f') : dispC(it.c || '#ff5a1f'); c.fillText(it.s || '', 0, 0);      // 바탕 위 글자는 원래 색 그대로
      } else if (it.t === 'fbox') {                                                        // 송폼 라벨 — 글자를 네모 테두리 안에 (콜아웃 때는 깜빡)
        var lb = fboxLabel(it, W, H), fc = it.c || '#ff5a1f', rr = Math.max(3, lb.px * 0.16), fl = !!o.flash, bw = Math.max(1.6, lb.px * 0.1);
        if (fl) { var cx0 = lb.x + lb.w / 2, cy0 = lb.y + lb.h / 2; c.translate(cx0, cy0); c.scale(1.45, 1.45); c.translate(-cx0, -cy0); c.shadowColor = 'rgba(255,122,28,.95)'; c.shadowBlur = Math.max(14, lb.px * 0.9); }
        c.beginPath();
        if (c.roundRect) c.roundRect(lb.x, lb.y, lb.w, lb.h, rr); else c.rect(lb.x, lb.y, lb.w, lb.h);
        c.fillStyle = fl ? '#FF7A1C' : 'rgba(255,255,255,.94)'; c.fill();
        c.lineWidth = bw; c.strokeStyle = fl ? '#FFFFFF' : fc; c.stroke();
        c.shadowBlur = 0; c.shadowColor = 'transparent';
        c.font = '800 ' + lb.px + 'px ' + FONTS.sans; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = fl ? '#FFFFFF' : fc; c.fillText(String(it.k || ''), lb.x + lb.w / 2, lb.y + lb.h / 2 + 0.5);
      } else if (it.t === 'sym') {
        var k = it.k, s = Math.max(8, (it.sz || 0.03) * W);
        c.translate(it.x * W, it.y * H); if (it.rot) c.rotate(it.rot * Math.PI / 180);
        if (k.indexOf('g:') === 0) {                                                       // 음표 도장 ♩ ♪ ♯ ♭ — 글꼴 설정을 따름
          fontReady(it.f); c.font = '700 ' + s * 1.05 + 'px ' + FONTS[it.f && FONTS[it.f] ? it.f : 'serif'] + GLYPH_FALLBACK; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.lineWidth = Math.max(2, s * 0.14); c.strokeStyle = 'rgba(255,255,255,.9)'; c.strokeText(GLYPHS[k.slice(2)] || '', 0, 0); c.fillText(GLYPHS[k.slice(2)] || '', 0, 0);
        } else if (k.indexOf('dyn:') === 0) {
          fontReady(it.f); c.font = it.f && FONTS[it.f] ? 'italic 700 ' + s * 0.85 + 'px ' + FONTS[it.f] : 'italic 700 ' + s * 0.85 + 'px "Times New Roman",Georgia,serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
          c.lineWidth = Math.max(2, s * 0.16); c.strokeStyle = 'rgba(255,255,255,.9)'; c.strokeText(DYN_TEXT[k.slice(4)] || '', 0, 0); c.fillText(DYN_TEXT[k.slice(4)] || '', 0, 0);
        } else if (SYM[k]) { c.strokeStyle = 'rgba(255,255,255,.0)'; c.strokeStyle = it.c || '#ff5a1f'; SYM[k](c, s, (it.w2 || 0.08) * W); }
      }
    } catch (e) { /* 항목 하나가 이상해도 나머지는 그립니다 */ }
    c.restore();
  }

  /* ------------------------------------------------------------ 판정 (지우개) */
  function segDist(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    if (!l2) return Math.hypot(px - ax, py - ay);
    var t = clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  var _meas = null;
  function textWidth(it, W) {
    var px = Math.max(8, (it.sz || 0.025) * W), s = String(it.s || '');
    try {
      if (typeof document !== 'undefined') { _meas = _meas || document.createElement('canvas').getContext('2d'); fontReady(it.f); _meas.font = (it.chord ? '800 ' : '600 ') + px + 'px ' + FONTS[fontOf(it)]; return _meas.measureText(s).width; }
    } catch (e) {}
    var w = 0; for (var i = 0; i < s.length; i++) w += s.charCodeAt(i) > 0x2e80 ? px : px * 0.58;
    return w;
  }
  /** (x,y 픽셀)이 항목 위인가? tol = 허용 오차(px) */
  function hit(it, x, y, W, H, tol) {
    tol = tol == null ? 8 : tol;
    if (it.t === 'pen' || it.t === 'hl') {
      var p = it.p || [], r = Math.max(tol, ((it.w || 0.003) * W) / 2 + tol * 0.4);
      if (p.length === 2) return Math.hypot(x - p[0] * W, y - p[1] * H) <= r;
      for (var i = 0; i + 3 < p.length; i += 2) if (segDist(x, y, p[i] * W, p[i + 1] * H, p[i + 2] * W, p[i + 3] * H) <= r) return true;
      return false;
    }
    if (it.t === 'text' && textPad(it, 10)) { var tb = itemBox(it, W, H); return x >= tb.x - tol && x <= tb.x + tb.w + tol && y >= tb.y - tol && y <= tb.y + tb.h + tol; }
    if (it.t === 'text') { var px = Math.max(8, (it.sz || 0.025) * W), w = textWidth(it, W); return x >= it.x * W - tol && x <= it.x * W + w + tol && y >= it.y * H - px - tol && y <= it.y * H + px * 0.3 + tol; }
    if (it.t === 'fbox') { var lb = fboxLabel(it, W, H); return x >= lb.x - tol && x <= lb.x + lb.w + tol && y >= lb.y - tol && y <= lb.y + lb.h + tol; }   // 글자 칸만
    if (it.t === 'sym') { var b = symBox(it.k, it, W, H); return x >= b.x1 - tol && x <= b.x2 + tol && y >= b.y1 - tol && y <= b.y2 + tol; }
    return false;
  }

  /* ============================================================ 엔진 */
  var CHORD_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'B', '#', 'b', 'm', '7', 'maj7', 'sus4', 'add9', '/', '(', ')'];

  /**
   * create({ host, canvas, me, canEdit, onAdd(layer,item), onDel(layer,id), onClear(layer,ids,pg,all), onLive(msg), onChange(), onMessage(text,isError) })
   *  host   = 캔버스를 감싼 position:relative 요소 (글자 입력칸을 이 안에 띄움)
   *  canvas = PDF 화면 위에 겹쳐진 투명 canvas (크기는 resize() 로 맞춤)
   */
  function create(o) {
    var cv = o.canvas, host = o.host, ctx = cv.getContext('2d');
    var ACC = okHex(o.accent) ? o.accent : '#ff8a2a', ACR = parseInt(ACC.slice(1, 3), 16) + ',' + parseInt(ACC.slice(3, 5), 16) + ',' + parseInt(ACC.slice(5, 7), 16);      // 선택 상자 · 올가미 색
    var S = { layers: { team: new Map(), mine: new Map() }, vis: { team: true, mine: true }, page: 1, tool: 'none', color: PALETTE[0], hlColor: HL_COLORS[0],
      pw: 0.003, pk: (o.penKind === 'f' ? 'f' : 'b'), hw: 0.02, ww: 0.02, tbg: '', tbd: '', sym: 'sharp', fboxTag: 'V',  symSize: 0.032, textSize: 0.024, font: 'sans', layer: 'team', W: 1, H: 1, dpr: 1, cur: null, live: new Map(), hist: [], redo: [],
      sawPen: !!o.sawPen, penT: 0, penTap: true, prevDraw: 'pen', tapDown: null, tapLast: null, seq: 0, sel: null, fboxSize: 0.028, penMode: 'auto', straight: false, me: o.me || '', canEdit: !!o.canEdit, editor: null, raf: 0, dead: false, liveTimer: 0,
      autoSel: o.autoSelect !== false, placed: false };   // v6 — 한 번 쓰고 난 뒤 빈 곳을 톡 치면 선택·이동 도구로 (autoSel)
    /* v9.7 — 젖은 잉크(wet ink): 펜 · 형광펜 · 흰 지우개를 긋는 동안에는 "지금 화면에 보이는 크기"의 작은 캔버스에만 그리고,
       떼는 순간 한 번만 필기 캔버스에 붙입니다. 확대해 필기 캔버스가 커져도 매 프레임 바뀌는 그림이 작아서 펜이 끊기지 않습니다 (굿노트 방식). */
    var wet = null, wctx = null, W8 = { on: false, x: 0, y: 0, w: 0, h: 0, d: 1 };
    try {
      if (typeof document !== 'undefined' && cv.parentNode) {
        wet = document.createElement('canvas'); wet.className = 'yn-wetink'; wet.setAttribute('aria-hidden', 'true');
        wet.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;display:none;z-index:3';
        cv.parentNode.insertBefore(wet, cv.nextSibling); wctx = wet.getContext('2d');
      }
    } catch (e) { wet = null; wctx = null; }
    /** 보이는 부분(캔버스 ∩ 스크롤 칸 ∩ 화면) — 캔버스 기준 CSS 픽셀 */
    function visRect() {
      var r = cv.getBoundingClientRect(); if (!r.width || !r.height) return null;
      var L = Math.max(r.left, 0), T = Math.max(r.top, 0), R = Math.min(r.right, (typeof innerWidth === 'number' ? innerWidth : r.right)), B = Math.min(r.bottom, (typeof innerHeight === 'number' ? innerHeight : r.bottom));
      var cl = o.clipEl || (cv.parentNode && cv.parentNode.parentNode);
      if (cl && cl.getBoundingClientRect) { var q = cl.getBoundingClientRect(); if (q.width && q.height) { L = Math.max(L, q.left); T = Math.max(T, q.top); R = Math.min(R, q.right); B = Math.min(B, q.bottom); } }
      if (R - L < 4 || B - T < 4) return null;
      var sx = S.W / r.width, sy = S.H / r.height;                                      // 미리보기 확대(transform) 중이어도 캔버스 좌표로
      return { x: Math.floor((L - r.left) * sx), y: Math.floor((T - r.top) * sy), w: Math.ceil((R - L) * sx) + 2, h: Math.ceil((B - T) * sy) + 2 };
    }
    function wetBegin() {
      if (!wet || !wctx) return false;
      var v = visRect(); if (!v) return false;
      var d = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
      while (v.w * v.h * d * d > 6e6 && d > 0.75) d -= 0.25;                               // 보이는 부분만이라 보통 1~4백만 화소
      var pw = Math.max(1, Math.round(v.w * d)), ph = Math.max(1, Math.round(v.h * d));
      try {
        if (wet.width !== pw || wet.height !== ph) { wet.width = pw; wet.height = ph; } else { wctx.setTransform(1, 0, 0, 1, 0, 0); wctx.clearRect(0, 0, pw, ph); }
        wet.style.left = v.x + 'px'; wet.style.top = v.y + 'px'; wet.style.width = v.w + 'px'; wet.style.height = v.h + 'px'; wet.style.display = 'block';
      } catch (e) { return false; }
      W8 = { on: true, x: v.x, y: v.y, w: v.w, h: v.h, d: d, cur: null, tail: null };
      var bm = HB && S.cur && S.cur.kind === 'hl' ? 'multiply' : '';                       // v10 — 긋는 동안의 형광펜도 곱하기로 (떼기 전에도 글자가 흐려지지 않게)
      if (wet.style.mixBlendMode !== bm) wet.style.mixBlendMode = bm;
      return true;
    }
    function wetDraw() {
      var cc = S.cur; if (!W8.on || !cc) return;
      var pts = cc.straight ? cc.p.slice(0, 2).concat(cc.p.slice(-2)) : (cc.pred && cc.pred.length ? cc.p.concat(cc.pred) : cc.p), W = S.W, H = S.H, d = W8.d;
      /* 바뀐 부분(획 끝 몇 점 + 지난 프레임의 끝 부분)만 지우고, 그 칸 안에만 획을 다시 칠함 — 화면 크기 캔버스라도 매 프레임 일이 작게 */
      var full = W8.cur !== cc || cc.straight, n = cc.p.length;
      var wpx = Math.max(cc.kind === 'hl' ? 4 : 0.8, (cc.w || 0.003) * W), pad = (cc.pk === 'f' ? wpx * 0.8 : wpx / 2) + 3;
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, from = full ? 0 : Math.max(0, n - 8);
      for (var i = from; i < pts.length; i += 2) { var x = pts[i] * W, y = pts[i + 1] * H; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      var r = { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad }, prev = W8.tail;
      if (!full && prev) { r.x0 = Math.min(r.x0, prev.x0); r.y0 = Math.min(r.y0, prev.y0); r.x1 = Math.max(r.x1, prev.x1); r.y1 = Math.max(r.y1, prev.y1); }
      W8.tail = { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad }; W8.cur = cc;
      var sx = Math.max(0, Math.floor((r.x0 - W8.x) * d)), sy = Math.max(0, Math.floor((r.y0 - W8.y) * d)), ex = Math.min(wet.width, Math.ceil((r.x1 - W8.x) * d)), ey = Math.min(wet.height, Math.ceil((r.y1 - W8.y) * d));
      wctx.setTransform(1, 0, 0, 1, 0, 0);
      if (full) { wctx.clearRect(0, 0, wet.width, wet.height); sx = 0; sy = 0; ex = wet.width; ey = wet.height; }
      if (ex <= sx || ey <= sy) return;
      if (!full) wctx.clearRect(sx, sy, ex - sx, ey - sy);
      wctx.save(); wctx.beginPath(); wctx.rect(sx, sy, ex - sx, ey - sy); wctx.clip();
      wctx.setTransform(d, 0, 0, d, -W8.x * d, -W8.y * d);
      drawItem(wctx, curItem(cc, pts), W, H);
      wctx.restore();
    }
    function wetEnd() {
      if (!W8.on) return; W8.on = false;
      try { wctx.setTransform(1, 0, 0, 1, 0, 0); wctx.clearRect(0, 0, wet.width, wet.height); wet.style.display = 'none'; } catch (e) { /* 무시 */ }
    }
    function inkCur() { var c = S.cur; return !!(c && (c.kind === 'pen' || c.kind === 'hl')); }
    /* v10 — 형광펜 층 (굿노트 방식): 확정된 형광펜만 따로 그린 캔버스를 필기 캔버스 바로 밑에 두고 mix-blend-mode:multiply 로 악보와 곱합니다.
       → 검은 음표 · 글자는 흐려지지 않고 흰 종이만 물듦. 그 페이지에 형광펜이 없으면 캔버스를 비워(0×0) 메모리를 쓰지 않고,
       형광펜이 바뀔 때만 다시 그립니다 (펜을 긋는 동안 · 화면을 넘기는 동안에는 손대지 않음). o.hlBlend 를 켠 화면(라이브 악보)에서만. */
    var HB = !!o.hlBlend && typeof document !== 'undefined', hlc = null, hctx = null, HLS = { sig: '', on: false };
    function hlEnsure() {
      if (hlc) return true; if (!HB || !cv.parentNode) return false;
      try {
        hlc = document.createElement('canvas'); hlc.className = 'yn-hlink'; hlc.setAttribute('aria-hidden', 'true');
        var z = ''; try { z = getComputedStyle(cv).zIndex; } catch (e) { z = ''; }
        hlc.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;display:none;mix-blend-mode:multiply;z-index:' + (z && z !== 'auto' ? z : 'auto');
        cv.parentNode.insertBefore(hlc, cv); hctx = hlc.getContext('2d');
        return !!hctx;
      } catch (e) { hlc = null; hctx = null; HB = false; return false; }
    }
    function hlFree() { HLS.sig = ''; HLS.on = false; if (!hlc) return; try { hlc.style.display = 'none'; hlc.width = hlc.height = 0; } catch (e) { /* 무시 */ } }
    function hlList(skip) {
      var out = [];
      ['team', 'mine'].forEach(function (ly) {
        if (!S.vis[ly]) return;
        S.layers[ly].forEach(function (i) { if (i.t === 'hl' && i.pg === S.page && !(S.byFilter && (i.by || '') !== S.byFilter) && !skipped(i, skip)) out.push(i); });
      });
      return out;
    }
    /** 형광펜 층에 함께 그릴 "아직 확정되지 않은" 형광펜 — 다른 사람이 긋는 중인 획 · 손으로 옮기는 중인 획 (예전에는 필기 캔버스에 그려져 글자를 덮었음) */
    function hlExtra(skip) {
      var out = [], n = 0, add = function (i, id) { out.push({ id: id, t: 'hl', pg: S.page, c: i.c, w: i.w, p: i.p, line: i.line, ts: (i.p || []).length + '.' + (++n) }); };
      S.live.forEach(function (l, id) { if (l.t === 'hl' && l.pg === S.page && l.p && l.p.length >= 2) add(l, 'L' + id); });
      if (skip && S.cur && S.cur.item && S.cur.item.t === 'hl') add(S.cur.item, 'M');
      if (skip && S.cur && S.cur.origs) S.cur.origs.forEach(function (x) { if (x.item && x.item.t === 'hl') add(x.item, 'M' + x.item.id); });
      return out;
    }
    function hlPaint(skip) {
      if (!HB) return;
      var list = hlList(skip).concat(hlExtra(skip));
      if (!list.length) { if (HLS.on || HLS.sig) hlFree(); return; }
      if (!hlEnsure()) return;
      var d = Math.min(S.dpr, 1.5); while (S.W * S.H * d * d > 5e6 && d > 0.3) d -= 0.1;     // 형광펜은 가장자리가 부드러워서 조금 낮은 해상도로도 충분 (메모리 절약)
      var pw = Math.max(1, Math.round(S.W * d)), ph = Math.max(1, Math.round(S.H * d)), sig = pw + 'x' + ph + '|' + S.page;
      for (var k = 0; k < list.length; k++) { var i = list[k], p = i.p || [], n = p.length; sig += '|' + i.id + ':' + (i.ts || 0) + ':' + n + ':' + p[0] + ',' + p[1] + ',' + p[n - 2] + ',' + p[n - 1] + ':' + i.c + ':' + i.w + ':' + (i.line ? 1 : 0); }
      if (sig === HLS.sig && HLS.on) return;
      HLS.sig = sig;
      try {
        if (hlc.width !== pw || hlc.height !== ph) { hlc.width = pw; hlc.height = ph; }
        hctx.setTransform(1, 0, 0, 1, 0, 0); hctx.clearRect(0, 0, pw, ph); hctx.setTransform(pw / S.W, 0, 0, ph / S.H, 0, 0);
        for (var j = 0; j < list.length; j++) drawItem(hctx, list[j], S.W, S.H);
        var sw = S.W + 'px', sh = S.H + 'px'; if (hlc.style.width !== sw) hlc.style.width = sw; if (hlc.style.height !== sh) hlc.style.height = sh;
        if (!HLS.on) { hlc.style.display = 'block'; HLS.on = true; }
      } catch (e) { hlFree(); }
    }
    function say(t, bad) { try { if (o.onMessage) o.onMessage(t, !!bad); } catch (e) {} }
    function changed() { try { if (o.onChange) o.onChange(); } catch (e) {} }

    /* ---- 그리기 ---- */
    /** 다시 그리기 예약 (한 화면 프레임에 한 번으로 모읍니다). dyn=true 는 "확정된 필기는 그대로, 그리는 중인 획 · 선택 표시 · 남의 실시간 획만 바뀜" — 이때는 확정 필기를 다시 그리지 않고 저장해 둔 그림을 붙입니다 */
    function invalidate(dyn) { if (!dyn) S.dirty = true; if (S.raf || S.dead) return; S.raf = (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : function (f) { return setTimeout(f, 16); })(function () { S.raf = 0; redraw(); }); }
    function pageItems(layer, pg) { var out = []; S.layers[layer].forEach(function (it) { if (it.pg === pg) out.push(it); }); return out; }
    /** 콜아웃(큐)을 말할 때 그 송폼 라벨(V · C …)을 1~2초 깜빡여 어디를 봐야 하는지 알려줍니다. keys = 라벨 글자 목록 (대소문자 무시) */
    function flashOn() { var f = S.flash; if (!f) return null; var t = Date.now() - f.t0; if (t > f.ms) return null; return Math.floor(t / 260) % 2 === 0 ? f : null; }
    function flashTags(keys, ms) {
      var map = {}, n = 0; (keys || []).forEach(function (k) { map[String(k).toLowerCase()] = 1; });
      ['team', 'mine'].forEach(function (ly) { if (S.vis[ly]) pageItems(ly, S.page).forEach(function (it) { if (it.t === 'fbox' && map[String(it.k || '').toLowerCase()]) n++; }); });
      if (!n) return 0;
      S.flash = { keys: map, t0: Date.now(), ms: ms || 1800 }; clearInterval(S.flashTimer);
      S.flashTimer = setInterval(function () { if (S.dead || !S.flash || Date.now() - S.flash.t0 > S.flash.ms) { clearInterval(S.flashTimer); S.flash = null; S.dirty = true; if (!S.dead) invalidate(); return; } S.dirty = true; invalidate(); }, 130);
      S.dirty = true; invalidate(); return n;
    }
    /** mode: 'main' = 화면의 필기 캔버스 (형광펜 층을 쓰면 형광펜은 빼고 그림) / 그 밖(내보내기 · PDF) = 형광펜까지 한 캔버스에 (형광펜 층을 쓰는 화면이면 곱하기로) */
    function drawPage(c, W, H, pg, vis, skip, mode) {                             // skip: 그리지 않을 항목 번호 (손가락으로 옮기는 중인 항목 — 따로 위에 그림)
      // 고치는 중인 글자는 입력칸만 보이게 (밑에 원래 글자가 겹쳐 보이지 않게) — 화면에만, 내보내기에는 그대로
      var editId = !vis && S.editor && S.editor.existing ? S.editor.existing.id : null;
      var noHl = mode === 'main' && HB, hlOpt = HB && mode !== 'main' ? { blend: true } : null;
      vis = vis || S.vis;
      ['team', 'mine'].forEach(function (ly) {
        if (!vis[ly]) return;
        var list = pageItems(ly, pg);
        if (S.byFilter) list = list.filter(function (i) { return (i.by || '') === S.byFilter; });   // V842 — "이 사람 필기만 보기" (화면에서만 · 저장 · 내보내기는 그대로)
        if (!noHl) list.filter(function (i) { return i.t === 'hl' && !skipped(i, skip) && i.id !== editId; }).forEach(function (i) { drawItem(c, i, W, H, hlOpt); });
        var fl = flashOn();
        list.filter(function (i) { return i.t !== 'hl' && !skipped(i, skip) && i.id !== editId; }).forEach(function (i) { drawItem(c, i, W, H, fl && i.t === 'fbox' && fl.keys[String(i.k || '').toLowerCase()] ? { flash: true } : null); });
      });
    }
    function skipped(i, skip) { return skip != null && (typeof skip === 'object' ? !!skip[i.id] : i.id === skip); }
    /** 옮기기 · 크기 바꾸기 중인 항목 번호 (없으면 null) — 올가미로 여러 개를 옮기는 중이면 그 묶음의 표시 */
    function movingId() { var c = S.cur; return c && (c.kind === 'move' || c.kind === 'resize') && c.item ? c.item.id : c && (c.kind === 'lmove' || c.kind === 'lscale') ? 'L' + c.ptr : null; }
    function movingSkip() { var c = S.cur; if (c && c.origs) { var m = {}; c.origs.forEach(function (x) { m[x.orig.id] = 1; }); return m; } return movingId(); }
    /** 확정된 필기를 따로 그려 두는 그림 — 필기가 많은 페이지(30개↑)에서 획을 긋는 동안만 씁니다 (적은 페이지는 그냥 다시 그리는 게 더 쌉니다) */
    function baseWorth() {
      if (!S.cur && !S.live.size) return false;
      if (cv.width * cv.height > 12e6 || typeof document === 'undefined') return false;
      if (S.cur && (S.cur.kind === 'pen' || S.cur.kind === 'hl')) return !W8.on;        // v9.7 — 젖은 잉크를 쓰면 저장 그림이 필요 없음 (확대 시 메모리 절약)
      var n = 0; ['team', 'mine'].forEach(function (ly) { S.layers[ly].forEach(function (it) { if (it.pg === S.page) n++; }); });
      return n >= (movingId() ? 8 : 30);                                            // 항목을 끌 때는 8개만 넘어도 나머지를 저장해 둔 그림으로 붙임
    }
    function buildBase() {
      try {
        var bc = S.base || (S.base = document.createElement('canvas'));
        if (bc.width !== cv.width || bc.height !== cv.height) { bc.width = cv.width; bc.height = cv.height; }
        var b = bc.getContext('2d'); b.setTransform(1, 0, 0, 1, 0, 0); b.clearRect(0, 0, bc.width, bc.height); b.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
        S.baseId = movingId(); drawPage(b, S.W, S.H, S.page, null, movingSkip(), 'main'); S.baseOk = true;
      } catch (e) { S.baseOk = false; }
    }
    /* V865 — 펜 · 형광펜을 긋는 동안 화면 전체를 다시 그리지 않고, 획 끝 부분(마지막 몇 점 + 예측점)만 저장해 둔 그림으로 되돌린 뒤 그 안에만 획을 다시 그립니다.
       (확대해서 캔버스가 커질수록 전체 다시 그리기가 무거워 펜이 늦게 따라오던 문제) */
    function inkFast() {
      var cc = S.cur;
      if (!cc || (cc.kind !== 'pen' && cc.kind !== 'hl') || cc.straight || S.baseId || S.live.size || S.showBy || S.iflash || S.peek || selItem() || !S.base) return false;
      var p = cc.p || [], n = p.length; if (n < 2) return false;
      var pts = cc.pred && cc.pred.length ? p.concat(cc.pred) : p, W = S.W, H = S.H;
      var wpx = Math.max(cc.kind === 'hl' ? 4 : 0.8, (cc.w || (cc.kind === 'hl' ? 0.02 : 0.003)) * W), pad = wpx + 4;
      var full = S.inkCur !== cc;
      var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, i, from = full ? 0 : Math.max(0, n - 8);
      for (i = from; i < pts.length; i += 2) { var x = pts[i] * W, y = pts[i + 1] * H; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      var r = { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad }, prev = S.inkTail;
      if (!full && prev) { r.x0 = Math.min(r.x0, prev.x0); r.y0 = Math.min(r.y0, prev.y0); r.x1 = Math.max(r.x1, prev.x1); r.y1 = Math.max(r.y1, prev.y1); }
      S.inkTail = { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 };
      if (full) { r = { x0: 0, y0: 0, x1: W, y1: H }; S.inkCur = cc; }
      var d = S.dpr, sx = Math.max(0, Math.floor(r.x0 * d)), sy = Math.max(0, Math.floor(r.y0 * d)), ex = Math.min(cv.width, Math.ceil(r.x1 * d)), ey = Math.min(cv.height, Math.ceil(r.y1 * d));
      if (ex <= sx || ey <= sy) return true;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(sx, sy, ex - sx, ey - sy); ctx.drawImage(S.base, sx, sy, ex - sx, ey - sy, sx, sy, ex - sx, ey - sy);
      ctx.save(); ctx.beginPath(); ctx.rect(sx, sy, ex - sx, ey - sy); ctx.clip(); ctx.setTransform(d, 0, 0, d, 0, 0);
      drawItem(ctx, curItem(cc, pts), W, H);
      ctx.restore(); ctx.setTransform(d, 0, 0, d, 0, 0);
      return true;
    }
    function freeBase() { S.baseOk = false; if (S.base) { try { S.base.width = S.base.height = 0; } catch (e) { /* 무시 */ } S.base = null; } }
    function redraw() {
      if (S.dead) return;
      if (W8.on && !S.dirty && inkCur()) { wetDraw(); return; }                       // v9.7 — 긋는 동안: 작은 젖은 잉크 캔버스만
      if (hiRedraw()) return;                                                         // 2026-11 — 크게 확대했을 때: 보이는 부분만 선명하게
      var dirty = S.dirty; S.dirty = false; if (dirty) S.baseOk = false;
      if (S.baseOk && S.baseId !== movingId()) S.baseOk = false;                   // 저장해 둔 그림이 지금 옮기는 항목과 다르면 버림
      if (!dirty && !S.baseOk && baseWorth()) buildBase();
      var usedBase = !dirty && S.baseOk;
      if (usedBase && inkFast()) return;                                           // V865 — 펜을 긋는 동안: 바뀐 작은 부분만
      S.inkCur = null;
      if (usedBase) {                                                              // 획을 긋는 동안 : 확정된 필기는 저장해 둔 그림을 한 번에 붙임
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(S.base, 0, 0); ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
        hlPaint(S.baseId ? movingSkip() : null);                                    // v10 — 형광펜 층 (바뀐 게 없으면 아무것도 안 함)
        if (S.baseId && S.cur && S.cur.item) { if (!(HB && S.cur.item.t === 'hl')) drawItem(ctx, S.cur.item, S.W, S.H); }   // 옮기는 항목만 새 자리에 따로 그림
        else if (S.baseId && S.cur && S.cur.origs) S.cur.origs.forEach(function (x) { if (!(HB && x.item.t === 'hl')) drawItem(ctx, x.item, S.W, S.H); });   // v9.16 — 올가미로 옮기는 묶음
      } else {
        ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); ctx.clearRect(0, 0, S.W, S.H);
        hlPaint(null);
        drawPage(ctx, S.W, S.H, S.page, null, null, 'main');
      }
      var now = Date.now(), keep = false;
      S.live.forEach(function (l, id) { if (now - l.at > 4000) S.live.delete(id); else keep = true; });
      if (keep && !S.liveTimer) S.liveTimer = setTimeout(function () { S.liveTimer = 0; invalidate(true); }, 1200);
      if (W8.on && inkCur()) wetDraw();                                                 // 다른 까닭으로 전체를 다시 그려도 긋는 획은 젖은 잉크 쪽에
      else if (W8.on) wetEnd();                                                          // 떼어서 획이 필기 캔버스에 붙은 바로 그 프레임에 젖은 잉크를 지움 (깜빡임 없음)
      paintOver(ctx);
    }
    /** 확정된 필기 위에 그리는 것들 — 다른 사람이 긋는 중인 획 · 내가 긋는 획(젖은 잉크가 없을 때) · 기호 미리보기 · 이름표 · 선택 상자 · 올가미 */
    function paintOver(c) {
      S.live.forEach(function (l) {
        if (l.pg !== S.page || !l.p || l.p.length < 2) return;
        if (!(HB && l.t === 'hl')) drawItem(c, { t: l.t, c: l.c, w: l.w, p: l.p, pk: l.pk, pr: l.pr, live: l.live }, S.W, S.H, { alpha: 0.85 });
        var lx = l.p[l.p.length - 2] * S.W, ly = l.p[l.p.length - 1] * S.H;
        c.save(); c.font = '600 11px sans-serif'; c.fillStyle = 'rgba(20,20,26,.85)'; var tw = c.measureText(l.by || '').width; c.fillRect(lx + 6, ly - 20, tw + 8, 15); c.fillStyle = '#fff'; c.fillText(l.by || '', lx + 10, ly - 9); c.restore();
      });
      if (S.cur && (S.cur.kind === 'pen' || S.cur.kind === 'hl') && !W8.on) {
        var cc = S.cur; drawItem(c, curItem(cc, cc.straight ? cc.p.slice(0, 2).concat(cc.p.slice(-2)) : (cc.pred && cc.pred.length ? cc.p.concat(cc.pred) : cc.p)), S.W, S.H);
      } else if (S.cur && (S.cur.kind === 'sym' || S.cur.kind === 'fbox')) {
        drawItem(c, S.cur.item, S.W, S.H, { alpha: 0.75 });
      }
      if (S.showBy) drawAuthorTags(c);
      drawItemFlash(c); drawPeek(c);
      var si = selItem();
      if (si && si.pg === S.page && S.vis[S.sel.layer]) drawSel(c, si);
      if (S.msel || (S.cur && S.cur.kind === 'lasso')) drawLasso(c);
    }
    /* 2026-11 — 확대해서 쓸 때 필기가 뿌옇던 문제: 크게 확대하면 페이지 전체 필기 캔버스는 iPad 한도 때문에 해상도를 낮춰야 해서 흐려집니다.
       그래서 "지금 보이는 부분(+여유)"만 화면 해상도 그대로 다시 그리는 선명한 캔버스(yn-inkhi)를 그 자리에 겹치고,
       아래 필기 캔버스는 그 부분을 비워 둡니다(겹쳐 번져 보이지 않게). 스크롤이 멈추면 새 자리로 다시 그림 (viewChanged). */
    var HI = { cv: null, c: null, v: null };
    function hiView() {
      var real = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
      if (S.dpr >= real - 0.05 || typeof document === 'undefined') return null;
      var v = visRect(); if (!v) return null;
      var mx = Math.round(v.w * 0.2), my = Math.round(v.h * 0.2);
      var x0 = Math.max(0, v.x - mx), y0 = Math.max(0, v.y - my), x1 = Math.min(S.W, v.x + v.w + mx), y1 = Math.min(S.H, v.y + v.h + my);
      var w = x1 - x0, h = y1 - y0; if (w < 16 || h < 16) return null;
      var d = real; while (w * h * d * d > 8e6 && d > 1) d -= 0.25;
      if (d <= S.dpr + 0.05) return null;
      return { x: x0, y: y0, w: w, h: h, d: d, vx: v.x, vy: v.y, vw: v.w, vh: v.h };
    }
    function hiEnsure() {
      if (HI.cv) return true; if (!cv.parentNode) return false;
      try {
        HI.cv = document.createElement('canvas'); HI.cv.className = 'yn-inkhi'; HI.cv.setAttribute('aria-hidden', 'true');
        var z = ''; try { z = getComputedStyle(cv).zIndex; } catch (e) { z = ''; }
        HI.cv.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;display:none;z-index:' + (z && z !== 'auto' ? z : 'auto');
        cv.parentNode.insertBefore(HI.cv, wet && wet.parentNode === cv.parentNode ? wet : cv.nextSibling); HI.c = HI.cv.getContext('2d');
        return !!HI.c;
      } catch (e) { HI.cv = null; HI.c = null; return false; }
    }
    function hiOff() { if (!HI.v) return; HI.v = null; try { HI.cv.style.display = 'none'; HI.cv.width = HI.cv.height = 0; } catch (e) { /* 무시 */ } }
    /** 선명한 부분 그리기 — true 면 이번 프레임은 이걸로 끝 */
    function hiRedraw() {
      var V = hiView(); if (!V || !hiEnsure()) { hiOff(); return false; }
      try {
        S.dirty = false; S.baseOk = false; S.inkCur = null;
        ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); ctx.clearRect(0, 0, S.W, S.H);
        hlPaint(null);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, S.W, S.H); ctx.rect(V.x, V.y, V.w, V.h); ctx.clip('evenodd');   // 아래 캔버스: 선명한 부분 바깥만 (스크롤 중에 보이는 부분)
        drawPage(ctx, S.W, S.H, S.page, null, null, 'main'); paintOver(ctx);
        ctx.restore();
        var pw = Math.max(1, Math.round(V.w * V.d)), ph = Math.max(1, Math.round(V.h * V.d)), h = HI.c;
        if (HI.cv.width !== pw || HI.cv.height !== ph) { HI.cv.width = pw; HI.cv.height = ph; }
        h.setTransform(1, 0, 0, 1, 0, 0); h.clearRect(0, 0, pw, ph); h.setTransform(pw / V.w, 0, 0, ph / V.h, -V.x * pw / V.w, -V.y * ph / V.h);
        drawPage(h, S.W, S.H, S.page, null, null, 'main'); paintOver(h);
        var st = HI.cv.style; st.left = V.x + 'px'; st.top = V.y + 'px'; st.width = V.w + 'px'; st.height = V.h + 'px';
        if (st.display !== 'block') st.display = 'block';
        HI.v = V;
      } catch (e) { hiOff(); return false; }
      var now = Date.now(), keep = false;
      S.live.forEach(function (l, id) { if (now - l.at > 4000) S.live.delete(id); else keep = true; });
      if (keep && !S.liveTimer) S.liveTimer = setTimeout(function () { S.liveTimer = 0; invalidate(true); }, 1200);
      if (W8.on && inkCur()) wetDraw(); else if (W8.on) wetEnd();
      return true;
    }
    /** 스크롤 · 확대 뒤 — 보이는 부분이 선명한 칸을 벗어났으면 다시 그림 */
    function viewChanged() {
      clearTimeout(HI.t);
      HI.t = setTimeout(function () {
        if (S.dead) return;
        var want = hiView(), had = HI.v;
        if (!want && !had) return;
        if (want && had && want.d === had.d && want.vx >= had.x && want.vy >= had.y && want.vx + want.vw <= had.x + had.w && want.vy + want.vh <= had.y + had.h) return;   // 아직 선명한 칸 안
        S.dirty = true; invalidate();
      }, 160);
    }
    /* V842 — 누가 쓴 필기인지: 이름표 (짧게 · 같은 사람의 가까운 필기는 이름표 하나로) */
    function hon(n) { try { return typeof window !== 'undefined' && window.YNHon ? window.YNHon.name(n) : n; } catch (e) { return n; } }   // 찬양방송팀 허브 — 목사님 호칭
    function ago(ts) {
      var d = Math.max(0, Date.now() - (+ts || 0)) / 1000; if (!ts) return '';
      if (d < 60) return '방금'; if (d < 3600) return Math.floor(d / 60) + '분 전'; if (d < 86400) return Math.floor(d / 3600) + '시간 전';
      var t = new Date(+ts); return (t.getMonth() + 1) + '/' + t.getDate();
    }
    function byTag(c, x, y, text, strong) {
      c.save(); c.font = (strong ? '700 12px' : '600 10.5px') + ' sans-serif'; c.textBaseline = 'middle';
      var mt = c.measureText ? c.measureText(text) : null, tw = (mt && mt.width) || text.length * 6.5, h = strong ? 18 : 15, w = tw + 10;
      x = clamp(x, 2, Math.max(2, S.W - w - 2)); y = clamp(y, 2, Math.max(2, S.H - h - 2));
      c.fillStyle = strong ? 'rgba(' + ACR + ',.95)' : 'rgba(20,20,26,.78)'; c.beginPath();
      if (c.roundRect) c.roundRect(x, y, w, h, h / 2); else c.rect(x, y, w, h); c.fill();
      c.fillStyle = strong ? (o.accent && (parseInt(ACC.slice(1, 3), 16) * .3 + parseInt(ACC.slice(3, 5), 16) * .59 + parseInt(ACC.slice(5, 7), 16) * .11) < 140 ? '#fff' : '#1a0d02') : '#fff'; c.fillText(text, x + 5, y + h / 2 + .5); c.restore();
    }
    function drawAuthorTags(c) {
      var seen = {};
      ['team', 'mine'].forEach(function (ly) {
        if (!S.vis[ly]) return;
        pageItems(ly, S.page).forEach(function (it) {
          if (S.byFilter && (it.by || '') !== S.byFilter) return;
          var b = itemBox(it, S.W, S.H); if (!b) return;
          var cell = (it.by || '?') + '|' + Math.floor(b.x / 140) + ':' + Math.floor(b.y / 70); if (seen[cell]) return; seen[cell] = 1;
          byTag(c, b.x, b.y - 16, (ly === 'mine' ? '🔒 ' : '') + (hon(it.by) || '알 수 없음'), false);
        });
      });
    }
    /** 선택한 항목 둘레의 점선 테두리 + 모서리 점 (끌어서 옮길 수 있다는 표시) */
    function selItem() { return S.sel && S.layers[S.sel.layer] ? (S.layers[S.sel.layer].get(S.sel.id) || null) : null; }
    /** 선택 상자의 자리 · 손잡이 자리 (화면 가장자리에 걸려도 손잡이는 화면 안에 남게) */
    var HANDLE_R = 11;
    function handleGeom(it) {
      var b = itemBox(it, S.W, S.H); if (!b) return null;
      var pad = 5, x = b.x - pad, y = b.y - pad, w = b.w + pad * 2, h = b.h + pad * 2;
      function cl(px, py) { return { x: clamp(px, HANDLE_R, Math.max(HANDLE_R, S.W - HANDLE_R)), y: clamp(py, HANDLE_R, Math.max(HANDLE_R, S.H - HANDLE_R)) }; }
      return { x: x, y: y, w: w, h: h, tl: cl(x, y), tr: cl(x + w, y), br: cl(x + w, y + h), bl: cl(x, y + h) };
    }
    function drawHandle(c, pt, color, kind) {
      c.save(); c.translate(pt.x, pt.y);
      c.beginPath(); c.arc(0, 0, HANDLE_R, 0, 7); c.fillStyle = color; c.fill(); c.lineWidth = 2; c.strokeStyle = '#fff'; c.stroke();
      c.strokeStyle = '#fff'; c.fillStyle = '#fff'; c.lineWidth = 2; c.lineCap = 'round'; c.lineJoin = 'round';
      if (kind === 'del') { c.beginPath(); c.moveTo(-4, -4); c.lineTo(4, 4); c.moveTo(4, -4); c.lineTo(-4, 4); c.stroke(); }
      else if (kind === 'size') { c.beginPath(); c.moveTo(-4, -4); c.lineTo(4, 4); c.moveTo(4, 4); c.lineTo(0.5, 4); c.moveTo(4, 4); c.lineTo(4, 0.5); c.moveTo(-4, -4); c.lineTo(-0.5, -4); c.moveTo(-4, -4); c.lineTo(-4, -0.5); c.stroke(); }
      else if (kind === 'edit') { c.font = '800 13px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('T', 0, 1); }
      c.restore();
    }
    function drawSel(c, it) {
      var g = handleGeom(it); if (!g) return;
      var can = canModify(S.sel.layer, it);
      c.save();
      c.setLineDash([6, 4]); c.lineWidth = o.accent ? 0.01 : 3.4; c.strokeStyle = 'rgba(20,20,26,.5)'; c.strokeRect(g.x, g.y, g.w, g.h);       // 어두운 밑줄 — 흰 악보 · 어두운 악보 어디서나 보임
      c.lineWidth = 1.8; c.strokeStyle = can ? ACC : '#8b8b96'; c.strokeRect(g.x, g.y, g.w, g.h); c.setLineDash([]);
      byTag(c, g.x + (can ? 0 : 0), g.y - 22, '✎ ' + (hon(it.by) || '알 수 없음') + (it.ts ? ' · ' + ago(it.ts) : '') + (S.sel.layer === 'mine' ? ' · 나만 보기' : ''), true);   // V842 — 누가 · 언제 쓴 필기인지
      if (can) {
        drawHandle(c, g.tr, '#e5484d', 'del'); if (!isStroke(it)) drawHandle(c, g.br, ACC, 'size');
        if (it.t === 'text') drawHandle(c, g.tl, ACC, 'edit');
        else if (isStroke(it)) { /* 획은 지우기 손잡이만 (끌어서 옮기기) */ }
        else { c.fillStyle = ACC; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.rect(g.tl.x - 4, g.tl.y - 4, 8, 8); c.fill(); c.stroke(); }
        if (!isStroke(it)) { c.fillStyle = ACC; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.rect(g.bl.x - 4, g.bl.y - 4, 8, 8); c.fill(); c.stroke(); }
      }
      c.restore();
    }
    /** 누른 자리가 선택 항목의 손잡이인지 ('del' 지우기 · 'size' 크기 · 'edit' 글자 고치기) — 손가락은 넉넉하게(24px) */
    function handleAt(px, py, touch) {
      var it = selItem(); if (!it || it.pg !== S.page || !S.vis[S.sel.layer] || !canModify(S.sel.layer, it)) return null;
      var g = handleGeom(it); if (!g) return null;
      var tol = touch ? 24 : 15, best = null, bd = 1e9;
      [['del', g.tr]].concat(isStroke(it) ? [] : [['size', g.br]]).concat(it.t === 'text' ? [['edit', g.tl]] : []).forEach(function (h) { var d = Math.hypot(px - h[1].x, py - h[1].y); if (d <= tol && d < bd) { bd = d; best = h[0]; } });
      return best;
    }
    /** 누른 자리가 선택 항목의 몸통 안인지 (손가락은 넉넉하게) */
    function inSelBox(px, py, touch) {
      var it = selItem(); if (!it || it.pg !== S.page || !S.vis[S.sel.layer]) return false;
      var g = handleGeom(it); if (!g) return false; var t = touch ? 14 : 6;
      return px >= g.x - t && px <= g.x + g.w + t && py >= g.y - t && py <= g.y + g.h + t;
    }

    /* ---- 항목 추가 · 삭제 (되돌리기 기록 포함) ---- */
    function mine(it) { return it.by === S.me; }
    /** 2026-10-31 — 팀 필기를 "나만 보기"로 옮기기 (팀으로 잘못 쓴 내 필기). which: 'sel'(선택한 것) · 'lasso'(올가미로 고른 것) · 'all'(이 악보의 내 팀 필기 모두)
     *  내가 쓴 것만 옮깁니다 (다른 분 필기는 팀에서 지우게 되므로 건너뜀). 새 id 로 나만 보기 층에 넣고 팀 층에서 지움 → 한 번의 ↶ 로 되돌림.
     *  prep(old, copy) — 옮기기 직전 (화면이 범위(곡 · 날짜) 정보를 새 id 로 옮겨 적음) */
    function teamOwn(which, author) {
      var list = [];
      if (which === 'ids') {                                                         // 고른 항목들 (기록 목록에서) — 내 것만 여기서 옮김
        (author || []).forEach(function (id) { var it = S.layers.team.get(id); if (it) list.push(it); });
        return { own: list.filter(mine), others: list.filter(function (it) { return !mine(it); }).length };
      }
      if (which === 'by') {                                                         // 쓴 사람 한 분의 팀 필기 모두 — 내 것은 누구나, 다른 분 것은 팀 필기를 고칠 수 있는 분(팀장 · 인도자 · 관리자)만
        S.layers.team.forEach(function (it) { if ((it.by || '') === (author || '')) list.push(it); });
        var ok = (author || '') === S.me || S.canEdit;
        return { own: ok ? list : [], others: ok ? 0 : list.length };
      }
      if (which === 'sel') { var it0 = selItem(); if (it0 && S.sel.layer === 'team') list.push(it0); }
      else if (which === 'lasso') mselList().forEach(function (x) { if (x.layer === 'team') list.push(x.it); });
      else if (which === 'all') S.layers.team.forEach(function (it) { list.push(it); });
      return { own: list.filter(mine), others: list.filter(function (it) { return !mine(it); }).length };
    }
    /** 이 악보(모든 쪽)의 팀 필기를 쓴 사람별로 — [{ by, n, me, can }] */
    function teamAuthors() {
      var m = {};
      S.layers.team.forEach(function (it) { var k = it.by || ''; m[k] = (m[k] || 0) + 1; });
      return Object.keys(m).map(function (k) { return { by: k, n: m[k], me: k === S.me, can: k === S.me || !!S.canEdit }; })
        .sort(function (a, b) { return (b.me - a.me) || (b.n - a.n); });
    }
    function moveToMine(which, prep, author) {
      var t0 = teamOwn(which, author), ops = [];
      t0.own.forEach(function (it) {
        var t = take('team', it.id); if (!t) return;
        var c = Object.assign({}, t, { id: newId() });
        try { if (prep) prep(t, c); } catch (e) { /* 범위 정보는 덤 */ }
        put('mine', c);
        ops.push({ op: 'del', layer: 'team', item: t }, { op: 'add', layer: 'mine', item: c });
      });
      if (ops.length) { record({ op: 'batch', ops: ops }); S.sel = null; S.msel = null; if (S.vis && S.vis.mine === false) S.vis.mine = true; invalidate(); changed(); }
      return { moved: ops.length / 2, skipped: t0.others };
    }
    function canModify(layer, it) { return layer === 'mine' || mine(it) || S.canEdit; }
    function put(layer, it, notify) { S.layers[layer].set(it.id, it); if (notify !== false) { try { o.onAdd && o.onAdd(layer, it); } catch (e) {} } invalidate(); changed(); }
    function take(layer, id, notify) { var it = S.layers[layer].get(id); if (!it) return null; S.layers[layer].delete(id); if (notify !== false) { try { o.onDel && o.onDel(layer, id); } catch (e) {} } invalidate(); changed(); return it; }
    function record(op) { S.seq++; S.hist.push(op); if (S.hist.length > 200) S.hist.shift(); S.redo = []; }
    function addLocal(layer, it) { it.by = S.me; it.ts = Date.now(); put(layer, it); record({ op: 'add', layer: layer, item: it }); return it; }

    function undoOp(h) {
      if (h.op === 'add') take(h.layer, h.item.id);
      else if (h.op === 'del') put(h.layer, h.item);
      else if (h.op === 'edit') put(h.layer, h.before);
      else if (h.op === 'clear') h.items.forEach(function (i) { put(h.layer, i); });
      else if (h.op === 'batch') h.ops.slice().reverse().forEach(undoOp);                 // v9.16 — 올가미: 여러 항목을 한 번에 옮김 · 크기 · 지우기 → 한 번에 되돌림
    }
    function redoOp(h) {
      if (h.op === 'add') put(h.layer, h.item);
      else if (h.op === 'del') take(h.layer, h.item.id);
      else if (h.op === 'edit') put(h.layer, h.after);
      else if (h.op === 'clear') h.items.forEach(function (i) { take(h.layer, i.id); });
      else if (h.op === 'batch') h.ops.forEach(redoOp);
    }
    function undo() {
      var h = S.hist.pop(); if (!h) { say('되돌릴 것이 없습니다.'); return false; }
      S.msel = null; undoOp(h); S.redo.push(h); return true;
    }
    function redo() {
      var h = S.redo.pop(); if (!h) return false;
      S.msel = null; redoOp(h); S.hist.push(h); return true;
    }
    /** 이 기록이 그 층(layer)을 건드리나 (층을 통째로 새로 받을 때 되돌리기 기록에서 뺌) */
    function histTouches(h, ly) { return h.op === 'batch' ? h.ops.some(function (x) { return x.layer === ly; }) : h.layer === ly; }

    /* ---- 입력 ---- */
    var rectC = null;                                                             // 손가락을 대고 있는 동안의 캔버스 자리 (움직일 때마다 배치를 다시 재지 않으려고)
    function norm(e) { var r = (S.cur && rectC) || cv.getBoundingClientRect(); return { x: clamp((e.clientX - r.left) / (r.width || 1), 0, 1), y: clamp((e.clientY - r.top) / (r.height || 1), 0, 1) }; }
    function drawing() { return S.tool !== 'none'; }
    function notePen(e) { if (e.pointerType === 'pen') S.penT = Date.now(); }        // 애플 펜슬이 화면 위(떠 있을 때 포함)에 있는 동안 손바닥을 무시하기 위한 기록
    cv.addEventListener('pointermove', notePen); cv.addEventListener('pointerover', notePen);
    function refreshTouch() {
      cv.style.pointerEvents = drawing() ? 'auto' : 'none';
      var lockTouch = S.penMode === 'always' || (S.penMode === 'auto' && S.sawPen);
      // 그리는 캔버스는 손가락이든 애플 펜슬이든 브라우저가 스크롤 · 확대로 가로채지 못하게 항상 none (필기가 끊기는 문제).
      // 손가락을 "펜만 그림" 으로 막아 둔 경우의 스크롤 · 스와이프 · 핀치는 화면 쪽 터치 처리(practice.js)가 직접 합니다.
      void lockTouch;
      cv.style.touchAction = 'none'; cv.style.webkitUserSelect = 'none'; cv.style.userSelect = 'none'; cv.style.webkitTouchCallout = 'none';
      cv.style.cursor = toolCursor();
    }
    function toolCursor() { return !drawing() ? '' : S.tool === 'select' ? 'move' : S.tool === 'lasso' ? 'crosshair' : S.tool === 'eraser' ? 'cell' : S.tool === 'fbox' ? 'crosshair' : S.tool === 'text' || S.tool === 'chord' ? 'text' : 'crosshair'; }
    function activeColor() { return S.tool === 'hl' ? S.hlColor : S.color; }

    function eraseAt(px, py) {
      var tol = (S.cur && S.cur.touch) ? 14 : 9, gone = 0, denied = false;
      ['mine', 'team'].forEach(function (ly) {
        if (!S.vis[ly]) return;
        pageItems(ly, S.page).slice().reverse().forEach(function (it) {
          if (!hit(it, px, py, S.W, S.H, tol)) return;
          if (!canModify(ly, it)) { denied = true; return; }
          var t = take(ly, it.id); if (t) { record({ op: 'del', layer: ly, item: t }); gone++; }
        });
      });
      if (denied && !gone && S.cur && !S.cur.warned) { S.cur.warned = 1; say('다른 사람이 쓴 필기는 지울 수 없습니다. (팀장 · 인도자만 가능)', true); }
      return gone;
    }

    /** 누른 자리의 옮길 수 있는 항목 (글자 · 코드 · 기호 · 송폼 라벨) — 위에 그려진 것부터 */
    function pickMovable(px, py, touch, strokes) {
      var tol = touch ? 14 : 7, found = null, foundS = null;
      ['team', 'mine'].forEach(function (ly) {
        if (!S.vis[ly]) return;
        pageItems(ly, S.page).forEach(function (it) {
          if (!movable(it, strokes)) return;
          if (S.byFilter && (it.by || '') !== S.byFilter) return;                     // 숨긴 사람의 필기는 집지 않음
          if (isStroke(it)) { if (hit(it, px, py, S.W, S.H, tol)) foundS = { layer: ly, item: it }; return; }
          var b = itemBox(it, S.W, S.H);
          var inBox = it.t !== 'fbox' && b && px >= b.x - tol && px <= b.x + b.w + tol && py >= b.y - tol && py <= b.y + b.h + tol;
          if (inBox || hit(it, px, py, S.W, S.H, tol)) found = { layer: ly, item: it };
        });
      });
      return found || foundS;                                                          // 글자 · 기호 · 라벨이 획보다 먼저
    }
    /** V848 — 누른 자리의 필기(무엇이든) — 누가 썼는지 잠깐 보여 줄 때 */
    function pickAny(px, py, touch, skipId) {
      var tol = touch ? 12 : 7, found = null;
      ['team', 'mine'].forEach(function (ly) {
        if (!S.vis[ly]) return;
        pageItems(ly, S.page).forEach(function (it) {
          if (it.id === skipId || (S.byFilter && (it.by || '') !== S.byFilter)) return;
          if (hit(it, px, py, S.W, S.H, tol)) found = { layer: ly, item: it };
        });
      });
      return found;
    }
    /** 이름표를 잠깐 (약 2.4초) 띄움 */
    function peek(g) {
      if (!g) return false;
      S.peek = { id: g.item.id, layer: g.layer, until: Date.now() + 2400 };
      clearTimeout(S.peekT); S.peekT = setTimeout(function () { S.peek = null; if (!S.dead) invalidate(true); }, 2450);
      invalidate(true); return true;
    }
    function drawPeek(c) {
      var pk = S.peek; if (!pk || Date.now() > pk.until || !S.layers[pk.layer]) return;
      var it = S.layers[pk.layer].get(pk.id); if (!it || it.pg !== S.page) return;
      var b = itemBox(it, S.W, S.H); if (!b) return;
      c.save(); c.setLineDash([4, 3]); c.lineWidth = 1.4; c.strokeStyle = 'rgba(' + ACR + ',.85)'; c.strokeRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6); c.restore();
      byTag(c, b.x + b.w + 6, b.y - 4, '✎ ' + (it.by || '알 수 없음') + (it.ts ? ' · ' + ago(it.ts) : '') + (pk.layer === 'mine' ? ' · 나만 보기' : ''), true);
    }
    /** V848 — "기록" 에서 누른 필기를 반짝 (약 2초) */
    function flashItem(id) {
      var ly = S.layers.team.get(id) ? 'team' : S.layers.mine.get(id) ? 'mine' : ''; if (!ly) return null;
      S.iflash = { id: id, layer: ly, t0: Date.now(), ms: 2200 }; clearInterval(S.iflashT);
      S.iflashT = setInterval(function () { if (S.dead || !S.iflash || Date.now() - S.iflash.t0 > S.iflash.ms) { clearInterval(S.iflashT); S.iflash = null; if (!S.dead) invalidate(true); return; } invalidate(true); }, 120);
      invalidate(true); return { layer: ly, pg: S.layers[ly].get(id).pg };
    }
    function drawItemFlash(c) {
      var f = S.iflash; if (!f) return; var t = Date.now() - f.t0; if (t > f.ms) return;
      var it = S.layers[f.layer] && S.layers[f.layer].get(f.id); if (!it || it.pg !== S.page) return;
      var b = itemBox(it, S.W, S.H); if (!b) return;
      var on = Math.floor(t / 280) % 2 === 0, pad = 8;
      c.save();
      c.shadowColor = 'rgba(255,122,28,.95)'; c.shadowBlur = on ? 22 : 8;
      c.fillStyle = on ? 'rgba(' + ACR + ',.28)' : 'rgba(' + ACR + ',.10)';
      c.strokeStyle = on ? '#FF7A1C' : 'rgba(255,122,28,.55)'; c.lineWidth = on ? 3 : 2;
      c.beginPath(); if (c.roundRect) c.roundRect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2, 8); else c.rect(b.x - pad, b.y - pad, b.w + pad * 2, b.h + pad * 2);
      c.fill(); c.stroke(); c.restore();
      if (on) drawItem(c, it, S.W, S.H);
    }
    function startMove(e, g, p, editOnTap) {
      var was = !!(S.sel && S.sel.id === g.item.id && S.sel.layer === g.layer), fresh = S.fresh === g.item.id;
      S.sel = { layer: g.layer, id: g.item.id }; S.fresh = null;
      S.cur = { kind: 'move', ptr: e.pointerId, layer: g.layer, orig: g.item, item: Object.assign({}, g.item), x0: p.x, y0: p.y, px0: e.clientX, py0: e.clientY,
        moved: false, editOnTap: !!editOnTap && !fresh, wasSel: was && !fresh, locked: !canModify(g.layer, g.item), warned: false };     // 방금 만든 항목을 한 번 톡 치면: 고치기 대신 "옮기기 상태" 유지
      cv.style.cursor = 'grabbing'; invalidate(); changed();
    }
    /** 선택한 항목이 있을 때 빈 곳을 눌러 끌기 — 항목이 손가락을 따라 움직입니다 (작은 글자를 정확히 집지 않아도 됨). 끌지 않고 떼면 then 을 합니다 */
    function startRelMove(e, p, then) {
      var it = selItem(), ly = S.sel.layer; if (!it) return false;
      S.cur = { kind: 'move', ptr: e.pointerId, layer: ly, orig: it, item: Object.assign({}, it), x0: p.x, y0: p.y, px0: e.clientX, py0: e.clientY,
        moved: false, editOnTap: false, wasSel: true, locked: false, warned: false, rel: true, then: then || null };
      cv.style.cursor = 'grabbing'; invalidate(); return true;
    }
    /** 손잡이 누르기 — 크기(끌기) · 지우기 · 글자 고치기 (뗄 때 실행) */
    function beginHandle(e, which, p) {
      var it = selItem(), ly = S.sel.layer; if (!it) return;
      var g = handleGeom(it);
      if (which === 'size') {
        var ox = it.x * S.W, oy = it.y * S.H;
        S.cur = { kind: 'resize', ptr: e.pointerId, layer: ly, orig: it, item: Object.assign({}, it), ox: ox, oy: oy, d0: Math.max(12, Math.hypot(g.br.x - ox, g.br.y - oy)),
          gx: g.br.x - p.x * S.W, gy: g.br.y - p.y * S.H, moved: false };
        cv.style.cursor = 'nwse-resize';
      } else S.cur = { kind: 'handle', which: which, ptr: e.pointerId, px0: e.clientX, py0: e.clientY, moved: false };
      invalidate();
    }
    /* ---- v9.16 올가미(lasso) — 손으로 고리를 그려 그 안의 필기(펜 · 형광펜 획 · 글자 · 코드 · 기호 · 송폼 라벨)를 한꺼번에 고릅니다 ----
       고른 뒤: 상자 안을 끌면 함께 옮기기 · 오른쪽 아래 손잡이로 함께 크기 바꾸기 · 오른쪽 위 ✕ 로 함께 지우기. 한 번의 동작은 되돌리기 한 번으로 돌아갑니다.
       저장 형식은 그대로입니다 (항목마다 좌표 · 크기만 바뀌어 예전처럼 하나씩 저장 · 실시간 전파). 다른 사람이 쓴 필기는 고칠 권한이 있을 때만 고릅니다. */
    function mselList() {                                                          // 지금 페이지에 남아 있는 고른 항목들 [{ layer, it }] (지워진 것은 빼고)
      var m = S.msel; if (!m) return [];
      var out = [];
      m.items = m.items.filter(function (x) { var it = S.layers[x.layer] && S.layers[x.layer].get(x.id); if (!it || it.pg !== S.page) return false; if (S.vis[x.layer]) out.push({ layer: x.layer, it: it }); return true; });
      if (!m.items.length) S.msel = null;
      return out;
    }
    function mselCount() { return mselList().length; }
    function unionBox(list) {                                                      // 여러 항목을 감싸는 상자 (px)
      var x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
      list.forEach(function (x) { var b = itemBox(x.it, S.W, S.H); if (!b) return; if (b.x < x1) x1 = b.x; if (b.y < y1) y1 = b.y; if (b.x + b.w > x2) x2 = b.x + b.w; if (b.y + b.h > y2) y2 = b.y + b.h; });
      return x2 < x1 ? null : { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }
    function mselGeom() {
      var list = mselList(), b = unionBox(list); if (!b) return null;
      var pad = 7, x = b.x - pad, y = b.y - pad, w = b.w + pad * 2, h = b.h + pad * 2;
      function cl(px, py) { return { x: clamp(px, HANDLE_R, Math.max(HANDLE_R, S.W - HANDLE_R)), y: clamp(py, HANDLE_R, Math.max(HANDLE_R, S.H - HANDLE_R)) }; }
      return { list: list, x: x, y: y, w: w, h: h, tl: cl(x, y), tr: cl(x + w, y), br: cl(x + w, y + h) };
    }
    function mselHandleAt(px, py, touch) {
      var g = mselGeom(); if (!g) return null;
      var tol = touch ? 24 : 15, dd = Math.hypot(px - g.tr.x, py - g.tr.y), ds = Math.hypot(px - g.br.x, py - g.br.y);
      if (dd <= tol && dd <= ds) return 'del'; if (ds <= tol) return 'size'; return null;
    }
    function inMselBox(px, py, touch) { var g = mselGeom(); if (!g) return false; var t = touch ? 12 : 4; return px >= g.x - t && px <= g.x + g.w + t && py >= g.y - t && py <= g.y + g.h + t; }
    function inPoly(x, y, poly) {                                                  // poly = [x,y,x,y…] (px) — 짝수-홀수 규칙
      var ins = false, n = poly.length / 2;
      for (var i = 0, j = n - 1; i < n; j = i++) {
        var xi = poly[i * 2], yi = poly[i * 2 + 1], xj = poly[j * 2], yj = poly[j * 2 + 1];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-9) + xi) ins = !ins;
      }
      return ins;
    }
    /** 고리(0~1 좌표) 안의 항목 고르기 — 획은 점의 절반 이상이 안에 있으면, 글자 · 기호 · 라벨은 가운데가 안에 있으면 */
    function lassoPick(pn) {
      var poly = [], i; for (i = 0; i + 1 < pn.length; i += 2) poly.push(pn[i] * S.W, pn[i + 1] * S.H);
      var got = [], locked = 0;
      ['team', 'mine'].forEach(function (ly) {
        if (!S.vis[ly]) return;
        pageItems(ly, S.page).forEach(function (it) {
          if (S.byFilter && (it.by || '') !== S.byFilter) return;
          var inside = false;
          if (isStroke(it)) {
            var p = it.p || [], n = p.length / 2, step = Math.max(1, Math.floor(n / 60)), hitN = 0, tot = 0;
            for (var k = 0; k < n; k += step) { tot++; if (inPoly(p[k * 2] * S.W, p[k * 2 + 1] * S.H, poly)) hitN++; }
            inside = tot > 0 && hitN / tot >= 0.5;
          } else { var b = itemBox(it, S.W, S.H); inside = !!b && inPoly(b.x + b.w / 2, b.y + b.h / 2, poly); }
          if (!inside) return;
          if (!canModify(ly, it)) { locked++; return; }
          got.push({ layer: ly, id: it.id });
        });
      });
      return { items: got, locked: locked };
    }
    function moveItem(o0, dx, dy) {                                                // 항목 하나를 (dx, dy) 만큼 (0~1) — 새 사본을 돌려줌
      var it = Object.assign({}, o0);
      if (isStroke(o0)) it.p = (o0.p || []).map(function (v, k) { return r4(clamp(v + (k % 2 ? dy : dx), 0, 1)); });
      else if (o0.t === 'fbox') { it.x = r4(clamp(o0.x + dx, 0, 1 - (o0.w || 0))); it.y = r4(clamp(o0.y + dy, 0, 1 - (o0.h || 0))); }
      else { it.x = r4(clamp(o0.x + dx, 0, 1)); it.y = r4(clamp(o0.y + dy, 0, 1)); }
      return it;
    }
    function scaleItem(o0, ax, ay, r) {                                            // (ax, ay) 를 기준으로 r 배 — 위치 · 굵기 · 글자 크기를 함께
      var it = Object.assign({}, o0);
      if (isStroke(o0)) {
        it.p = (o0.p || []).map(function (v, k) { return r4(clamp(k % 2 ? ay + (v - ay) * r : ax + (v - ax) * r, 0, 1)); });
        it.w = r4(clamp((o0.w || (o0.t === 'hl' ? 0.02 : 0.003)) * r, 0.0005, 0.06));
      } else {
        it.x = r4(clamp(ax + (o0.x - ax) * r, 0, 1)); it.y = r4(clamp(ay + (o0.y - ay) * r, 0, 1));
        var rng = SZ_RANGE[o0.t] || SZ_RANGE.text; it.sz = r4(clamp((o0.sz || (o0.t === 'text' ? 0.025 : o0.t === 'fbox' ? 0.028 : 0.03)) * r, rng[0], rng[1]));
        if (o0.w2 != null) it.w2 = r4(clamp(o0.w2 * r, 0.02, 0.5));
      }
      return it;
    }
    function lassoDelete() {
      var list = mselList(); if (!list.length) return 0;
      var ops = [];
      list.forEach(function (x) { var t = take(x.layer, x.it.id); if (t) ops.push({ op: 'del', layer: x.layer, item: t }); });
      S.msel = null;
      if (ops.length) record({ op: 'batch', ops: ops });
      invalidate(); changed(); return ops.length;
    }
    function lassoDown(e, p, touch) {
      var ppx = p.x * S.W, ppy = p.y * S.H;
      if (S.msel && mselCount()) {
        var hd = mselHandleAt(ppx, ppy, touch);
        if (hd === 'del') { S.cur = { kind: 'lhandle', ptr: e.pointerId, px0: e.clientX, py0: e.clientY, moved: false }; invalidate(true); return; }
        var g = mselGeom();
        var origs = g.list.map(function (x) { return { layer: x.layer, orig: x.it, item: x.it }; });
        if (hd === 'size') {
          var ax = g.x / S.W, ay = g.y / S.H;
          S.cur = { kind: 'lscale', ptr: e.pointerId, origs: origs, ax: clamp(ax, 0, 1), ay: clamp(ay, 0, 1), d0: Math.max(16, Math.hypot(g.br.x - g.x, g.br.y - g.y)), gx: g.br.x - ppx, gy: g.br.y - ppy, moved: false };
          cv.style.cursor = 'nwse-resize'; invalidate(true); return;
        }
        if (inMselBox(ppx, ppy, touch)) {
          var bx = { x1: g.x / S.W, y1: g.y / S.H, x2: (g.x + g.w) / S.W, y2: (g.y + g.h) / S.H };
          S.cur = { kind: 'lmove', ptr: e.pointerId, origs: origs, x0: p.x, y0: p.y, px0: e.clientX, py0: e.clientY, bb: bx, moved: false };
          cv.style.cursor = 'grabbing'; invalidate(true); return;
        }
      }
      if (S.msel) { S.msel = null; changed(); }
      S.cur = { kind: 'lasso', ptr: e.pointerId, p: [p.x, p.y], touch: touch, t0: Date.now() };
      invalidate(true);
    }
    function lassoMove(e, list) {
      var c = S.cur;
      if (c.kind === 'lasso') {
        for (var i = 0; i < list.length; i++) { var q = norm(list[i]), n = c.p.length; if (n >= 4000) break; if (Math.abs(q.x - c.p[n - 2]) * S.W + Math.abs(q.y - c.p[n - 1]) * S.H < 2.5) continue; c.p.push(q.x, q.y); }
        invalidate(true); return;
      }
      if (c.kind === 'lhandle') { if (Math.hypot(e.clientX - c.px0, e.clientY - c.py0) > 12) c.moved = true; return; }
      if (c.kind === 'lmove') {
        if (!c.moved && Math.hypot(e.clientX - c.px0, e.clientY - c.py0) < 5) return;
        c.moved = true;
        var qm = norm(e), dx = clamp(qm.x - c.x0, -c.bb.x1, 1 - c.bb.x2), dy = clamp(qm.y - c.y0, -c.bb.y1, 1 - c.bb.y2);
        c.origs.forEach(function (x) { x.item = moveItem(x.orig, dx, dy); S.layers[x.layer].set(x.item.id, x.item); });
        invalidate(true); return;
      }
      if (c.kind === 'lscale') {
        var qr = norm(e), r = clamp(Math.hypot(qr.x * S.W + c.gx - c.ax * S.W, qr.y * S.H + c.gy - c.ay * S.H) / c.d0, 0.2, 6);
        if (Math.abs(r - (c.r || 1)) < 0.004) return;
        c.r = r; c.moved = true;
        c.origs.forEach(function (x) { x.item = scaleItem(x.orig, c.ax, c.ay, r); S.layers[x.layer].set(x.item.id, x.item); });
        invalidate(true);
      }
    }
    function lassoUp(c, e) {
      if (e.type === 'pointercancel') { lassoRestore(c); invalidate(); return; }
      if (c.kind === 'lasso') {
        if (c.p.length < 6 || tinyPath(c.p)) {                                       // 톡 = 그 자리의 필기 하나만 고르기 (빈 곳이면 선택 해제)
          var g1 = pickAny(c.p[0] * S.W, c.p[1] * S.H, c.touch);
          S.msel = g1 && canModify(g1.layer, g1.item) ? { items: [{ layer: g1.layer, id: g1.item.id }] } : null;
          if (g1 && !S.msel) say('다른 사람이 쓴 필기는 고를 수 없습니다. (팀장 · 인도자만 가능)', true);
        } else {
          var r = lassoPick(c.p);
          S.msel = r.items.length ? { items: r.items } : null;
          if (r.items.length) say(r.items.length + '개 골랐어요 — 끌어서 옮기기 · 모서리로 크기 · ✕ 로 지우기' + (r.locked ? ' (다른 사람 필기 ' + r.locked + '개는 빼고)' : ''));
          else say(r.locked ? '고리 안의 필기는 다른 사람이 쓴 것이라 고를 수 없습니다.' : '고리 안에 필기가 없습니다.', !!r.locked);
        }
        invalidate(true); changed(); return;
      }
      if (c.kind === 'lhandle') { if (!c.moved && e.type === 'pointerup') lassoDelete(); return; }
      if (c.kind === 'lmove' || c.kind === 'lscale') {
        if (!c.moved) { lassoRestore(c); invalidate(true); return; }
        var now = Date.now(), ops = [];
        c.origs.forEach(function (x) { var after = Object.assign({}, x.item, { ts: now }); S.layers[x.layer].set(x.orig.id, x.orig); put(x.layer, after); ops.push({ op: 'edit', layer: x.layer, before: x.orig, after: after }); });
        if (ops.length) record({ op: 'batch', ops: ops });
        invalidate(); changed();
      }
    }
    function lassoRestore(c) { if (c && c.origs) c.origs.forEach(function (x) { if (S.layers[x.layer]) S.layers[x.layer].set(x.orig.id, x.orig); }); }
    function drawLasso(c2) {
      var c = S.cur;
      if (c && c.kind === 'lasso' && c.p.length >= 4) {
        c2.save(); c2.beginPath(); c2.moveTo(c.p[0] * S.W, c.p[1] * S.H);
        for (var i = 2; i + 1 < c.p.length; i += 2) c2.lineTo(c.p[i] * S.W, c.p[i + 1] * S.H);
        c2.closePath(); c2.fillStyle = 'rgba(' + ACR + ',.08)'; c2.fill();
        c2.setLineDash([7, 5]); c2.lineWidth = 3; c2.strokeStyle = 'rgba(20,20,26,.45)'; c2.stroke();
        c2.lineWidth = 1.6; c2.strokeStyle = ACC; c2.stroke(); c2.restore();
      }
      var g = S.msel ? mselGeom() : null; if (!g) return;
      c2.save();
      c2.fillStyle = 'rgba(' + ACR + ',.06)'; c2.fillRect(g.x, g.y, g.w, g.h);
      c2.setLineDash([6, 4]); c2.lineWidth = o.accent ? 0.01 : 3.4; c2.strokeStyle = 'rgba(20,20,26,.5)'; c2.strokeRect(g.x, g.y, g.w, g.h);
      c2.lineWidth = 1.8; c2.strokeStyle = ACC; c2.strokeRect(g.x, g.y, g.w, g.h); c2.setLineDash([]);
      if (g.list.length > 1) { c2.lineWidth = 1; c2.strokeStyle = 'rgba(' + ACR + ',.55)'; g.list.forEach(function (x) { var b = itemBox(x.it, S.W, S.H); if (b) c2.strokeRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4); }); }
      c2.restore();
      byTag(c2, g.x, g.y - 22, '◌ ' + g.list.length + '개 선택', true);
      drawHandle(c2, g.tr, '#e5484d', 'del'); drawHandle(c2, g.br, ACC, 'size');
    }
    /** 그리던 것 · 옮기던 것을 버리고 원래 모양으로 (도구 · 페이지를 바꾸거나 두 번째 손가락이 닿았을 때) */
    function dropCur() { clearTimeout(S.holdT); S.holdT = 0; var c = S.cur; S.cur = null; if (W8.on) wetEnd(); if (c && (c.kind === 'move' || c.kind === 'resize') && S.layers[c.layer]) S.layers[c.layer].set(c.orig.id, c.orig); if (c && (c.kind === 'lmove' || c.kind === 'lscale')) lassoRestore(c); rectC = null; }
    /** 방금 만든 글자 · 기호 · 송폼 라벨을 바로 선택 상태(테두리 + 손잡이)로 — 곧바로 끌어서 옮기거나 크기를 바꿀 수 있음 */
    /* v6 — 자동 선택·이동: 글자 · 코드 · 기호 · 라벨 · 펜을 한 번 쓴 뒤 악보의 빈 곳을 톡 치면 선택·이동 도구로 바뀝니다 */
    function autoSelect() {
      S.tool = 'select'; S.placed = false; S.fresh = null; S.sel = null;      // 선택도 풀어서, 톡 친 손가락을 끌어도 방금 쓴 것이 따라 움직이지 않게
      refreshTouch(); cv.style.cursor = toolCursor();
      try { o.onAutoSelect && o.onAutoSelect(); } catch (e) {}
      changed();
    }
    function adopt(layer, it) {
      if (!it || (S.tool !== 'text' && S.tool !== 'chord' && S.tool !== 'sym' && S.tool !== 'fbox')) return;
      S.sel = { layer: layer, id: it.id }; S.fresh = it.id; invalidate(); changed();
    }
    /* ---- 펜 ↔ 지우개 빠른 전환 (Step 2.15) ----
       웹 페이지(사파리 포함)는 애플 펜슬의 하드웨어 "더블탭"을 받을 수 없습니다 — 그 신호는 네이티브 앱(UIPencilInteraction)에만 전달됩니다.
       그래서 페이지 안에서 받을 수 있는 신호로 같은 일을 합니다:
         ① 펜 끝으로 같은 자리를 빠르게 두 번 톡톡 (펜 · 형광펜 ↔ 지우개)  ② 펜 옆 버튼(서피스 펜 · S펜 · 와콤 등) 누르기  ③ 펜의 지우개 쪽 끝(잡고 있는 동안만 지우개)
         ④ 도구 막대의 단추 · E 키(지우개) 는 기존 그대로.
       첫 번째 톡으로 찍힌 점(또는 지워진 것)은 두 번째 톡이 확인되는 순간 자동으로 되돌립니다. */
    function swapPenEraser(via) {
      var from = S.tool, to = from === 'eraser' ? (S.prevDraw || 'pen') : (from === 'pen' || from === 'hl') ? 'eraser' : '';
      if (!to) return false;
      if (from !== 'eraser') S.prevDraw = from;
      if (o.onToolSwap) { try { o.onToolSwap(to, from, via || 'tap'); } catch (x) {} } else api.setTool(to);
      return true;
    }
    /** 펜 옆 버튼 = 펜 ↔ 지우개 (V848 — 두 번 톡 전환은 없앴습니다: 1초 누르고 있기로 바꿈) */
    function penGesture(e) {
      if (!S.penTap) return false;
      var t = S.tool; if (t !== 'pen' && t !== 'hl' && t !== 'eraser') return false;
      if ((e.buttons & 2) || e.button === 2) return swapPenEraser('barrel');
      return false;
    }
    /* V848 — 길게 누르기 (1초)
       · 펜 · 형광펜을 화면에 대고 움직이지 않은 채 1초 → 지우개 (누르고 있는 그대로 문질러 지우기 · 떼면 원래 펜으로)
       · 형광펜으로 줄을 긋고 끝에서 1초 멈춤 → 반듯한 직선(평평한 끝)으로 바뀜 · 그대로 움직이면 끝점만 따라감 */
    var HOLD_MS = 900, HOLD_PX = 9;                                                       // V859 — 0.9초
    function holdArm(c, x, y) {
      clearTimeout(S.holdT); S.holdT = 0;
      if (!S.penTap || !c) return;
      c.hx = x; c.hy = y;
      if (c.far && (c.snapped || c.straight || c.white || !(c.kind === 'hl' || (c.kind === 'pen' && o.shapeSnap)))) return;                  // 펜은 처음 자리에서만 · 형광펜은 곧게 펴기 전까지
      S.holdT = setTimeout(function () { S.holdT = 0; holdFire(c); }, c.far && c.kind === 'pen' ? 620 : HOLD_MS);
    }
    function holdFire(c) {
      if (S.cur !== c || S.dead) return;
      if (!c.far) {                                                                          // 움직이지 않고 1초 → 지우개
        var from = S.tool, q = { x: c.p[0], y: c.p[1] };
        try { S.live.delete(c.id); } catch (x) { /* 없음 */ }
        S.prevDraw = from;
        if (o.onToolSwap) { try { o.onToolSwap('eraser', from, 'hold'); } catch (x) { /* 무시 */ } } else api.setTool('eraser');
        S.tool = 'eraser'; refreshTouch();
        S.cur = { kind: 'erase', ptr: c.ptr, touch: c.touch, t0: Date.now(), seq0: S.seq, x0: q.x, y0: q.y, pen: c.pen, hold: from };
        try { cv.setPointerCapture(c.ptr); } catch (x) { /* 무시 */ }
        eraseAt(q.x * S.W, q.y * S.H); buzz(); invalidate(); return;
      }
      if (c.kind === 'pen') {
        var sh = shapeOf(c.p, S.W, S.H); if (!sh) return;
        c.p = sh.p; c.snapped = sh.k; c.pred = []; c.pr = null; c.pk = null; W8.cur = null;
        buzz(); sendLive(c, true); invalidate(true); return;
      }
      if (c.kind === 'hl' && !c.straight && c.p.length >= 4) {                               // 형광펜 줄 → 곧게
        var n = c.p.length, d = Math.hypot((c.p[n - 2] - c.p[0]) * S.W, (c.p[n - 1] - c.p[1]) * S.H);
        if (d < 24) return;
        c.p = [c.p[0], c.p[1], c.p[n - 2], c.p[n - 1]]; c.straight = true; c.snapped = true; c.pred = []; c.pr = null; c.pk = null;
        buzz(); sendLive(c, true); invalidate(true);
      }
    }
    function buzz() { try { if (navigator.vibrate) navigator.vibrate(12); } catch (x) { /* 지원 안 함 */ } }
    function onDown(e) {
      if (!drawing() || S.dead) return;
      if (e.pointerType === 'pen') { if (!S.sawPen) { S.sawPen = true; refreshTouch(); try { o.onPenSeen && o.onPenSeen(); } catch (x) {} } }
      else if (e.pointerType === 'touch') {
        /* v6.9 — 글자 · 코드 · 기호 · 송폼 · 선택·이동은 "한 번 톡"이 핵심이라 손가락(아이패드)으로도 됩니다. 펜 전용 모드는 펜 · 형광펜 · 지우개의 "그리기"에만 적용 (손바닥 방지는 그대로) */
        var palm = Date.now() - S.penT < 700 || ((e.width || 0) > 76 || (e.height || 0) > 76);
        var penOnly = S.penMode === 'always' || (S.penMode === 'auto' && S.sawPen);
        var fingerOk = S.tool === 'text' || S.tool === 'chord' || S.tool === 'sym' || S.tool === 'fbox' || S.tool === 'select' || S.tool === 'lasso';
        if (palm || (penOnly && !fingerOk)) return;
      }
      else if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (S.cur) {                                                                                                      // 두 번째 손가락 = 그리기 취소 (확대 동작)
        var palmFirst = !!(S.cur.touch && (S.cur.kind === 'pen' || S.cur.kind === 'hl') && e.pointerType === 'pen');   // v9.15 — 손바닥이 먼저 닿아 획이 시작됐는데 펜슬이 닿음: 손의 획만 버리고 펜슬은 이어서 씀
        dropCur(); invalidate();
        if (!palmFirst) return;
      }
      if (e.pointerType === 'pen' && penGesture(e)) { e.preventDefault(); return; }                                    // 펜 더블탭 · 옆 버튼 = 펜 ↔ 지우개
      var hadEd = !!S.editor;
      if (S.editor) { closeEditor(true); }
      if (S.layer === 'team' && o.teamBlocked && o.teamBlocked()) { say(o.teamBlocked(), true); return; }
      e.preventDefault();
      try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      if (e.pointerType === 'pen' && S.penTap && (e.button === 5 || (e.buttons & 32)) && (S.tool === 'pen' || S.tool === 'hl' || S.tool === 'white')) {     // 지우개 쪽 끝: 잡고 있는 동안만 지우개
        var pe = norm(e); S.cur = { kind: 'erase', ptr: e.pointerId, touch: false }; eraseAt(pe.x * S.W, pe.y * S.H); return;
      }
      var p = norm(e), touch = e.pointerType === 'touch', ppx = p.x * S.W, ppy = p.y * S.H;
      rectC = cv.getBoundingClientRect();                                                                              // 이 손가락이 떨어질 때까지 캔버스 자리를 다시 재지 않음
      if (S.autoSel && (S.placed || hadEd) && (S.tool === 'text' || S.tool === 'chord' || S.tool === 'sym' || S.tool === 'fbox')) {
        var onIt = (S.sel && selItem() && (inSelBox(ppx, ppy, touch) || handleAt(ppx, ppy, touch))) || pickMovable(ppx, ppy, touch);
        if (!onIt) {
          var si = S.sel && selItem();
          if (si && canModify(S.sel.layer, si)) { startRelMove(e, p, { kind: 'autosel' }); return; }                // 방금 쓴 것이 선택돼 있으면: 끌면 따라 움직이고(예전 그대로) · 톡 치면 선택·이동 도구로
          autoSelect();                                                                                                // 빈 곳 → 선택·이동 (아래 select 로 이어서 처리)
        }
      }
      if (S.tool === 'lasso') { if (S.sel) { S.sel = null; S.fresh = null; } lassoDown(e, p, touch); return; }      // v9.16 — 올가미
      var keepSel = S.tool === 'select' || S.tool === 'text' || S.tool === 'chord' || S.tool === 'sym' || S.tool === 'fbox';
      if (!keepSel && S.sel) { S.sel = null; S.fresh = null; changed(); }
      if (keepSel && S.sel) { var hh = handleAt(ppx, ppy, touch); if (hh) { beginHandle(e, hh, p); return; } }              // 손잡이: 크기 · 지우기 · 고치기
      var relOk = !!(S.sel && (S.tool === 'select' || S.tool === 'text' || S.tool === 'chord') && selItem() && canModify(S.sel.layer, selItem()));
      if (S.tool === 'select') {
        var g = pickMovable(ppx, ppy, touch, true);
        if (g) startMove(e, g, p, false);
        else if (relOk) startRelMove(e, p, { kind: 'deselect' });                                                       // 빈 곳을 끌면 선택한 항목이 따라옴 · 톡 치면 선택 해제
        else if (S.sel) { S.sel = null; S.fresh = null; invalidate(); changed(); }
      } else if (S.tool === 'pen' || S.tool === 'hl' || S.tool === 'white') {
        var wt = S.tool === 'white';                                                                                   // v9.7 — 흰 지우개: 굵은 흰 펜 (악보 부분을 하얗게 덮음 · 필기로 저장되어 지우개로 되돌릴 수 있음)
        S.cur = { kind: wt ? 'pen' : S.tool, id: newId(), ptr: e.pointerId, p: [p.x, p.y], color: wt ? '#ffffff' : activeColor(), w: wt ? S.ww : S.tool === 'hl' ? S.hw : S.pw, sent: 0, fresh: true, straight: S.tool === 'hl' && S.straight, touch: touch, t0: Date.now(), pen: e.pointerType === 'pen', x0: e.clientX, y0: e.clientY, far: false, white: wt };
        if (!wt && S.tool === 'pen') { S.cur.pk = S.pk; S.cur.pr = []; S.cur.pr.push(prOf(S.cur, e, 0)); }      // 2026-11 필압 펜 — 볼펜 · 만년필
        holdArm(S.cur, e.clientX, e.clientY);
        if (wetBegin()) wetDraw();
        invalidate(true);
      } else if (S.tool === 'eraser') { S.cur = { kind: 'erase', ptr: e.pointerId, touch: touch, t0: Date.now(), seq0: S.seq, x0: p.x, y0: p.y, pen: e.pointerType === 'pen' }; eraseAt(p.x * S.W, p.y * S.H); }
      else if (S.tool === 'sym' && S.sel && selItem() && canModify(S.sel.layer, selItem()) && inSelBox(ppx, ppy, touch)) startMove(e, { layer: S.sel.layer, item: selItem() }, p, false);   // 방금 놓은 기호를 다시 눌러 끌기
      else if (S.tool === 'fbox' && S.sel && selItem() && canModify(S.sel.layer, selItem()) && inSelBox(ppx, ppy, touch)) startMove(e, { layer: S.sel.layer, item: selItem() }, p, false);
      else if (S.tool === 'sym') {
        var stretch = !!STRETCH[S.sym];
        S.cur = { kind: 'sym', ptr: e.pointerId, x0: p.x, y0: p.y, stretch: stretch, item: { id: newId(), t: 'sym', pg: S.page, c: S.color, x: r4(p.x), y: r4(p.y), sz: S.symSize, k: S.sym, f: textLike(S.sym) && S.font !== 'sans' ? S.font : undefined, w2: stretch ? 0.08 : undefined } };
        invalidate();
      } else if (S.tool === 'fbox') {
        S.cur = { kind: 'fbox', ptr: e.pointerId, x0: p.x, y0: p.y, moved: false, item: { id: newId(), t: 'fbox', pg: S.page, c: S.color, x: r4(clamp(p.x, 0.005, 0.995)), y: r4(clamp(p.y, 0.005, 0.995)), w: 0.01, h: 0.01, sz: S.fboxSize, k: S.fboxTag } };
        invalidate();
      } else if (S.tool === 'text' || S.tool === 'chord') {
        var g2 = pickMovable(p.x * S.W, p.y * S.H, touch);
        if (g2 && g2.item.t === 'text' && canModify(g2.layer, g2.item)) startMove(e, g2, p, true);              // 글자를 누르면: 그냥 떼면 고치기 · 끌면 옮기기
        else if (relOk) startRelMove(e, p, { kind: 'text', x: p.x, y: p.y });                                   // 선택한 글자가 있으면: 빈 곳을 끌면 따라옴 · 톡 치면 새 글자
        else S.cur = { kind: 'textpos', ptr: e.pointerId, x: p.x, y: p.y };
      }
    }
    function onMove(e) {
      var c = S.cur; if (!c || e.pointerId !== c.ptr) return;
      var list = (e.getCoalescedEvents && e.getCoalescedEvents()) || [e]; if (!list.length) list = [e];
      if (c.kind === 'lasso' || c.kind === 'lmove' || c.kind === 'lscale' || c.kind === 'lhandle') { lassoMove(e, list); return; }
      if (c.kind === 'move') {
        if (!c.moved && Math.hypot(e.clientX - c.px0, e.clientY - c.py0) < 5) return;                           // 살짝 흔들린 것은 "누름"으로
        if (c.locked) { if (!c.warned) { c.warned = true; say('다른 사람이 쓴 필기는 옮길 수 없습니다. (팀장 · 인도자만 가능)', true); } return; }
        c.moved = true;
        var qm = norm(e), o0 = c.orig, it0 = c.item, dx = qm.x - c.x0, dy = qm.y - c.y0;
        if (o0.t === 'fbox') { it0.x = r4(clamp(o0.x + dx, 0, 1 - (o0.w || 0))); it0.y = r4(clamp(o0.y + dy, 0, 1 - (o0.h || 0))); }
        else if (isStroke(o0)) {                                                                                  // V848 — 획 옮기기: 모든 점을 같이 (페이지 밖으로 나가지 않게)
          var bb0 = c.bb || (c.bb = strokeBB(o0.p)) || { x1: 0, y1: 0, x2: 1, y2: 1 };
          var mx = clamp(dx, -bb0.x1, 1 - bb0.x2), my = clamp(dy, -bb0.y1, 1 - bb0.y2);
          it0.p = (o0.p || []).map(function (v, k) { return r4(v + (k % 2 ? my : mx)); });
        }
        else { it0.x = r4(clamp(o0.x + dx, 0, 1)); it0.y = r4(clamp(o0.y + dy, 0, 1)); }
        S.layers[c.layer].set(it0.id, it0); invalidate(true);                                                   // 미리보기: 옮기는 동안은 새 자리에 그려짐 (나머지 필기는 저장해 둔 그림)
      } else if (c.kind === 'resize') {
        var qr = norm(e), rr = clamp(Math.hypot(qr.x * S.W + c.gx - c.ox, qr.y * S.H + c.gy - c.oy) / c.d0, 0.15, 8);
        var rng = SZ_RANGE[c.orig.t] || SZ_RANGE.text, base0 = c.orig.sz || (c.orig.t === 'text' ? 0.025 : 0.03), nz = r4(clamp(base0 * rr, rng[0], rng[1]));
        if (nz !== c.item.sz) {
          c.item.sz = nz; if (c.orig.w2 != null) c.item.w2 = r4(clamp(c.orig.w2 * rr, 0.02, 0.5));
          c.moved = true; S.layers[c.layer].set(c.item.id, c.item); invalidate(true);
        }
      } else if (c.kind === 'handle') {
        if (Math.hypot(e.clientX - c.px0, e.clientY - c.py0) > 12) c.moved = true;
      } else if (c.kind === 'pen' || c.kind === 'hl') {
        if (Math.hypot(e.clientX - (c.hx == null ? c.x0 : c.hx), e.clientY - (c.hy == null ? c.y0 : c.hy)) > HOLD_PX) {   // V848 — 움직였으면 1초 누르기를 다시 셈
          if (!c.far && Math.hypot(e.clientX - c.x0, e.clientY - c.y0) > HOLD_PX) c.far = true;
          holdArm(c, e.clientX, e.clientY);
        }
        if (c.snapped && c.snapped !== true && c.snapped !== 'line') return;                                      // 동그라미 · 네모로 바뀐 뒤에는 그대로 (떼면 확정)
        if (c.snapped) { var qs = norm(e); c.p = [c.p[0], c.p[1], qs.x, qs.y]; sendLive(c); invalidate(true); return; }   // 곧게 편 뒤에는 끝점만 따라감
        for (var i = 0; i < list.length; i++) {
          var q = norm(list[i]), n = c.p.length;
          if (n >= 6000) break;
          if (!c.straight) q = stabilize(c, q);                                                                   // V836 — 손떨림 · 센서 잡음을 살짝 눌러 선이 부드럽게 (빨리 그을 땐 거의 그대로라 늦지 않음)
          if (Math.abs(q.x - c.p[n - 2]) + Math.abs(q.y - c.p[n - 1]) < 0.0004) continue;
          if (c.pr) c.pr.push(prOf(c, list[i], Math.hypot((q.x - c.p[n - 2]) * S.W, (q.y - c.p[n - 1]) * S.H)));
          c.p.push(q.x, q.y);
        }
        c.pred = [];                                                                                              // 펜이 곧 갈 곳 (브라우저가 알려 줄 때만) — 화면에만 잇고 저장하지 않음 → 펜 끝 쪽 지연이 줄어듦
        if (!c.straight && e.pointerType === 'pen' && e.getPredictedEvents) { try { (e.getPredictedEvents() || []).slice(0, 3).forEach(function (pe) { var pq = norm(pe); c.pred.push(pq.x, pq.y); }); } catch (x) { /* 지원하지 않음 */ } }
        sendLive(c); invalidate(true);
      } else if (c.kind === 'erase') { list.forEach(function (ev) { var q = norm(ev); if (c.hold && !c.hmoved && Math.hypot((q.x - c.x0) * S.W, (q.y - c.y0) * S.H) > HOLD_PX) c.hmoved = true; eraseAt(q.x * S.W, q.y * S.H); }); }
      else if (c.kind === 'fbox') {                                                            // 누른 채 끌면 글자가 손가락을 따라 다닙니다 (떼는 자리에 놓임)
        var q3 = norm(e), it3 = c.item;
        it3.x = r4(clamp(q3.x, 0.005, 0.995)); it3.y = r4(clamp(q3.y, 0.005, 0.995)); c.moved = true; invalidate(true);
      }
      else if (c.kind === 'sym' && c.stretch) { var q2 = norm(e); c.item.w2 = r4(clamp(Math.abs(q2.x - c.x0), 0.02, 0.5)); invalidate(true); }
    }
    /** 2026-11 필압 — 애플 펜슬은 누르는 힘(pressure), 손가락 · 마우스는 만년필일 때만 속도로 흉내(빠르면 가늘게). 0~100, 살짝 고르게 */
    function prOf(c, ev, dpx) {
      var raw;
      if (ev && ev.pointerType === 'pen' && ev.pressure > 0) raw = Math.pow(clamp(ev.pressure, 0, 1), 0.65);
      else if (ev && ev.pointerType === 'pen') raw = c.prv == null ? 0.45 : c.prv;                       // 처음 닿는 순간 0 이 오는 기기
      else if (c.pk === 'f') raw = clamp(1.05 - (dpx || 0) / 16, 0.4, 1);
      else raw = 0.5;
      var v = c.prv == null ? raw : c.prv + (raw - c.prv) * 0.35;
      c.prv = v; return Math.round(clamp(v, 0, 1) * 100);
    }
    /** 입력 안정화 — 직전에 그린 점에서 새 점으로 "일부만" 이동 (거리가 짧을수록 더 많이 누름). 화면 픽셀 기준이라 확대 · 페이지 크기와 무관 */
    function stabilize(c, q) {
      var n = c.p.length; if (n < 2) return q;
      var dx = (q.x - c.p[n - 2]) * S.W, dy = (q.y - c.p[n - 1]) * S.H, d = Math.hypot(dx, dy);
      var k = c.pen ? clamp(0.6 + d / 10, 0.6, 1) : clamp(0.38 + d / 14, 0.38, 1);   // 3px 안쪽 미세한 떨림은 약 45% 만 반영, 14px 넘게 빨리 움직이면 100% · v9.7 — 애플 펜슬은 입력이 이미 고와서 덜 눌러 펜 끝에 더 바짝 따라옴
      return { x: c.p[n - 2] + (q.x - c.p[n - 2]) * k, y: c.p[n - 1] + (q.y - c.p[n - 1]) * k };
    }
    function sendLive(c, final) {
      if (S.layer !== 'team' || !o.onLive) return;
      var now = Date.now(); if (!final && now - c.sent < 70) return; c.sent = now;
      var p = c.p, pr = c.pr && c.pr.length === p.length / 2 && !c.straight ? c.pr : null, n = p.length / 2;
      if (n > 200) { var lp = limitPointsPr(p, pr, 200); p = lp.p; pr = lp.pr; }
      var m = { id: c.id, t: c.kind, pg: S.page, c: c.color, w: r4(clamp(c.w, 0.0005, 0.06)), p: p, fresh: c.fresh ? 1 : 0 };
      if (pr && c.pk) { m.pk = c.pk; m.pr = pr; }
      try { o.onLive(m); } catch (e) {} c.fresh = false;
    }
    function onUp(e) {
      var c = S.cur; if (!c || e.pointerId !== c.ptr) return;
      clearTimeout(S.holdT); S.holdT = 0;
      S.cur = null; rectC = null; if (cv.style.cursor === 'grabbing' || cv.style.cursor === 'nwse-resize') cv.style.cursor = toolCursor();
      if (W8.on) { S.dirty = true; invalidate(); }                                                                     // v9.7 — 다음 프레임: 획을 필기 캔버스에 붙이고 그때 젖은 잉크를 지움
      try { cv.releasePointerCapture(e.pointerId); } catch (x) {}
      if (c.kind === 'lasso' || c.kind === 'lmove' || c.kind === 'lscale' || c.kind === 'lhandle') { lassoUp(c, e); return; }
      if (e.type === 'pointercancel') { if (c.kind === 'move' || c.kind === 'resize') S.layers[c.layer].set(c.orig.id, c.orig); invalidate(); return; }
      if (c.kind === 'move' || c.kind === 'resize') {
        if (!c.moved) {
          S.layers[c.layer].set(c.orig.id, c.orig);
          if (c.rel) {                                                                                                 // 빈 곳을 눌렀다 뗌
            var th = c.then; S.sel = null; S.fresh = null;
            if (th && th.kind === 'autosel') autoSelect();                                                             // v6 — 쓰고 난 뒤 빈 곳 톡 → 선택·이동
            else if (th && th.kind === 'text') openEditor(th.x, th.y);
          }
          else if (c.editOnTap) { S.sel = null; openEditor(c.orig.x, c.orig.y, c.orig, c.layer); }
          else if (c.wasSel && c.orig.t === 'text' && !c.locked && c.kind === 'move') openEditor(c.orig.x, c.orig.y, c.orig, c.layer);       // 선택된 글자를 한 번 더 누르면 고치기
          changed();
        } else {
          var after = Object.assign({}, c.item, { ts: Date.now() });
          put(c.layer, after); record({ op: 'edit', layer: c.layer, before: c.orig, after: after });
        }
      } else if (c.kind === 'handle') {
        if (!c.moved && e.type === 'pointerup') {
          var hs = selItem();
          if (c.which === 'del') api.deleteSelected();
          else if (c.which === 'edit' && hs && hs.t === 'text') { var hl = S.sel.layer; S.sel = null; openEditor(hs.x, hs.y, hs, hl); }
        }
        changed();
      /* v6.9 — 펜 · 형광펜은 빈 곳을 톡 쳐도 선택·이동으로 바뀌지 않고 계속 그 도구로 남습니다 (예전엔 톡 → 선택·이동). 글자 · 코드 · 기호 · 송폼만 빈 곳을 톡 치면 선택·이동. */
      } else if (c.kind === 'erase' && !c.hold && S.autoSel && !c.pen && e.type === 'pointerup' && S.seq === c.seq0 && Date.now() - c.t0 < 320 && tinyPath([c.x0, c.y0].concat(norm(e) ? [norm(e).x, norm(e).y] : []))) {
        autoSelect();                                                                                                   // 아무것도 지우지 않은 톡 → 선택·이동
      } else if ((c.kind === 'pen' || c.kind === 'hl') && e.type === 'pointerup' && !c.far && Date.now() - c.t0 < 300 && peek(pickAny(c.p[0] * S.W, c.p[1] * S.H, c.touch, c.id))) {
        try { S.live.delete(c.id); } catch (x) { /* 없음 */ }                                                         // V848 — 펜으로 다른 필기를 톡 → 점을 찍지 않고 누가 썼는지 잠깐 보여 줌
      } else if (c.kind === 'pen' || c.kind === 'hl') {
        var p = c.p, pr = c.pk && c.pr && c.pr.length === c.p.length / 2 && !c.straight ? c.pr.slice() : null;
        if (p.length < 4) { p = [p[0], p[1], p[0] + 0.0005, p[1]]; if (pr) pr = [pr[0], pr[0]]; }
        if (c.straight && p.length > 4) p = p.slice(0, 2).concat(p.slice(-2));
        var lp = limitPointsPr(p, pr, 1400); p = lp.p; pr = lp.pr;
        var it = { id: c.id, t: c.kind, pg: S.page, c: c.color, w: r4(clamp(c.w, 0.0005, 0.06)), p: p };
        if (pr && pr.length === p.length / 2) { it.pk = c.pk; it.pr = pr; }      // 2026-11 필압 펜
        if (c.straight) it.line = 1;
        addLocal(S.layer, it); S.placed = true;
      } else if (c.kind === 'fbox') {
        var fb = c.item; fb.w = 0.01; fb.h = 0.01;
        adopt(S.layer, addLocal(S.layer, fb)); S.placed = true;
      } else if (c.kind === 'sym') {
        var s = c.item; if (s.w2 == null) delete s.w2; if (s.f == null) delete s.f;
        if (HEADS[s.k]) { addLocal(S.layer, s); S.sel = null; S.fresh = null; S.placed = false; }       // 음표 머리(화음 표시) — 바로 옆을 또 눌러 쌓아 찍을 수 있게 선택하지 않음 (옮기기는 선택·이동으로)
        else { adopt(S.layer, addLocal(S.layer, s)); S.placed = true; }
      }
      else if (c.kind === 'textpos') { openEditor(c.x, c.y); }
      /* V844 — 애플 펜슬로 지우개를 쓰다가 펜슬을 떼면 (실제로 무언가를 지웠을 때만) 원래 쓰던 펜 · 형광펜으로 — 두 번 톡 전환과 겹치지 않게 지운 것이 없으면 그대로 */
      /* V859 — 길게 눌러 지우개로 바꾼 뒤 그냥 뗐다면: 지우개를 그대로 두고, 다음에 화면에 대고 지운 뒤 떼면 원래 펜 · 형광펜으로 */
      if (c.kind === 'erase' && !c.hold && S.holdArmed && (e.type === 'pointerup' || e.type === 'pointercancel')) {
        var back2 = S.holdArmed; S.holdArmed = null;
        if (o.onHoldEraseEnd) { try { o.onHoldEraseEnd(back2); } catch (x) { /* 무시 */ } } else api.setTool(back2);
        S.tool = back2; refreshTouch(); invalidate(); return;
      }
      if (c.kind === 'erase' && !c.hold && c.pen && e.type === 'pointerup' && S.seq !== c.seq0 && o.onEraseDone) { try { o.onEraseDone(); } catch (x) { /* 무시 */ } }
      if (c.kind === 'erase' && c.hold && !c.hmoved) {                                                                  // V859 — 바뀐 뒤 움직이지 않고 뗌 → 지우개 그대로 (다음 획 뒤 원래 도구로)
        S.holdArmed = c.hold;
        if (o.onMessage) { try { o.onMessage('지우개 — 지우고 떼면 원래 ' + (c.hold === 'hl' ? '형광펜' : '펜') + '으로 돌아갑니다'); } catch (x) { /* 무시 */ } }
      } else if (c.kind === 'erase' && c.hold) {                                                                               // V848 — 1초 눌러 쓴 지우개: 떼면 원래 펜 · 형광펜으로
        var back = c.hold;
        if (o.onHoldEraseEnd) { try { o.onHoldEraseEnd(back); } catch (x) { /* 무시 */ } } else api.setTool(back);
        S.tool = back; refreshTouch();
      }
      invalidate();
    }

    /* ---- 글자 · 코드 입력칸 ---- */
    function openEditor(x, y, existing, layerOf) {
      closeEditor(false);
      var r = cv.getBoundingClientRect(), hr = host.getBoundingClientRect(), chord = S.tool === 'chord' || (existing && existing.chord);
      var px = Math.max(12, (existing ? existing.sz : S.textSize) * S.W);
      var box = document.createElement('div'); box.className = 'an-editor';
      box.style.left = (r.left - hr.left + x * r.width) + 'px'; box.style.top = (r.top - hr.top + y * r.height - px) + 'px';
      var inp = document.createElement('input'); inp.type = 'text'; inp.maxLength = 200; inp.className = 'an-input' + (chord ? ' chord' : '');
      inp.value = existing ? existing.s : '';
      inp.placeholder = chord ? '코드 (예: G/B)' : '글자'; inp.setAttribute('autocomplete', 'off'); inp.setAttribute('autocapitalize', 'off'); inp.setAttribute('spellcheck', 'false');
      box.appendChild(inp);
      if (chord) {
        var bar = document.createElement('div'); bar.className = 'an-chordbar';
        CHORD_KEYS.forEach(function (k) { var b = document.createElement('button'); b.type = 'button'; b.textContent = k; b.className = 'an-ck';
          b.addEventListener('pointerdown', function (ev) { ev.preventDefault(); var s = inp.selectionStart == null ? inp.value.length : inp.selectionStart; inp.value = inp.value.slice(0, s) + k + inp.value.slice(inp.selectionEnd == null ? s : inp.selectionEnd); inp.focus(); try { inp.setSelectionRange(s + k.length, s + k.length); } catch (e) {} });
          bar.appendChild(b); });
        box.appendChild(bar);
      }
      host.appendChild(box);
      S.editor = { box: box, inp: inp, x: x, y: y, chord: !!chord, existing: existing || null, layer: layerOf || S.layer, done: false,
        color: existing ? existing.c : S.color, font: existing ? fontOf(existing) : S.font, sz: existing ? existing.sz : S.textSize, colorSet: false, fontSet: false, szSet: false,
        bg: existing ? (okHex(existing.bg) ? existing.bg : '') : S.tbg, bd: existing ? (okHex(existing.bd) ? existing.bd : '') : S.tbd, styleSet: false };
      paintEditor(); fitEditor(); invalidate(); changed();
      inp.addEventListener('input', fitEditor);
      inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); closeEditor(true); } else if (ev.key === 'Escape') { ev.preventDefault(); closeEditor(false); } ev.stopPropagation(); });
      inp.addEventListener('blur', function () {
        setTimeout(function () {
          if (!(S.editor && S.editor.inp === inp)) return;
          var a = doc0().activeElement;
          if (a === inp) return;                                                       // 다시 입력칸으로 돌아왔음
          if (o.keepEditor && a && o.keepEditor(a)) return;            // 색 · 글꼴 · 크기 조절 칸을 만지는 중이면 입력을 끝내지 않음
          closeEditor(true);
        }, 120);
      });
      try { inp.focus(); var L0 = inp.value.length; inp.setSelectionRange(L0, L0); } catch (e) {}
      setTimeout(function () { try { if (S.editor && S.editor.inp === inp && doc0().activeElement !== inp) inp.focus(); } catch (e) {} }, 0);
    }
    /** 입력칸 너비를 글자 길이에 맞춤 — 긴 글자를 고칠 때 잘리거나, 짧은데 칸만 커서 악보를 가리지 않게 */
    function fitEditor() {
      var ed = S.editor; if (!ed) return; var n = Math.max(4, Array.from(ed.inp.value || ed.inp.placeholder || '').reduce(function (a, ch) { return a + (ch.charCodeAt(0) > 0x2e80 ? 2 : 1); }, 0) + 2);
      try { ed.inp.size = Math.min(60, n); } catch (e) { /* 무시 */ }
    }
    /** 입력칸 미리보기 — 지금 고른 색 · 글꼴 · 크기 그대로 (확정된 글자와 같은 모양). 흰색은 흰 바탕에서 안 보이므로 칸 배경을 어둡게 */
    function isLight(c) { var m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || ''); return !!m && (parseInt(m[1], 16) * 0.3 + parseInt(m[2], 16) * 0.59 + parseInt(m[3], 16) * 0.11) > 200; }
    function paintEditor() {
      var ed = S.editor; if (!ed) return; var st = ed.inp.style, px = Math.max(12, ed.sz * S.W);
      st.setProperty('color', ed.color, 'important'); st.setProperty('-webkit-text-fill-color', ed.color, 'important'); st.setProperty('caret-color', ed.color, 'important');
      fontReady(ed.font); st.fontFamily = FONTS[ed.font] || FONTS.sans; st.fontSize = px + 'px'; st.background = ed.bg ? ed.bg : isLight(ed.color) ? 'rgba(40,40,48,.94)' : 'rgba(255,255,255,.96)';
      st.boxShadow = ed.bd ? 'inset 0 0 0 ' + Math.max(1.5, px * 0.08).toFixed(1) + 'px ' + ed.bd : '';
      ed.box.style.top = (parseFloat(ed.box.style.top) || 0) + 'px';
    }
    function closeEditor(commit) {
      var ed = S.editor; if (!ed || ed.done) return; ed.done = true; S.editor = null;
      var txt = ed.inp.value.replace(/\s+$/, ''); try { ed.box.remove(); } catch (e) {} invalidate(); changed();
      if (!commit || !txt.trim()) { if (commit && ed.existing && !txt.trim()) { var t = take(ed.layer, ed.existing.id); if (t) record({ op: 'del', layer: ed.layer, item: t }); } return; }
      if (ed.existing) {
        if (ed.existing.s === txt && !ed.colorSet && !ed.fontSet && !ed.szSet && !ed.styleSet) return;
        var before = ed.existing, after = Object.assign({}, before, { s: txt.slice(0, 200), ts: Date.now() });
        if (ed.colorSet) after.c = ed.color;
        if (ed.fontSet) { if (ed.font === 'sans') delete after.f; else after.f = ed.font; }
        if (ed.szSet) after.sz = ed.sz;
        if (ed.styleSet) { if (ed.bg) after.bg = ed.bg; else delete after.bg; if (ed.bd) after.bd = ed.bd; else delete after.bd; }
        put(ed.layer, after); record({ op: 'edit', layer: ed.layer, before: before, after: after }); S.placed = true;
      } else {
        S.placed = true;
        adopt(ed.layer, addLocal(ed.layer, { id: newId(), t: 'text', pg: S.page, c: ed.color, x: r4(ed.x), y: r4(ed.y), sz: ed.sz, s: txt.slice(0, 200), chord: ed.chord ? 1 : undefined, f: ed.font !== 'sans' ? ed.font : undefined, bg: ed.bg || undefined, bd: ed.bd || undefined }));
      }
    }
    /** 글자 도구로 기존 글자를 누르면 고치기 */
    var origUp = onUp;
    onUp = function (e) {
      var c = S.cur;
      if (c && c.kind === 'textpos' && e.type !== 'pointercancel') {
        var px = c.x * S.W, py = c.y * S.H, found = null, fl = null;
        ['mine', 'team'].forEach(function (ly) { if (!S.vis[ly]) return; pageItems(ly, S.page).forEach(function (it) { if (it.t === 'text' && hit(it, px, py, S.W, S.H, 4)) { found = it; fl = ly; } }); });
        if (found) { S.cur = null; try { cv.releasePointerCapture(e.pointerId); } catch (x) {} if (canModify(fl, found)) openEditor(found.x, found.y, found, fl); else say('다른 사람이 쓴 글자는 고칠 수 없습니다.', true); return; }
      }
      origUp(e);
    };
    cv.addEventListener('pointermove', function (e) {                                                            // 마우스를 올렸을 때: 손잡이는 손가락 · 크기 화살표, 몸통은 이동 커서
      if (!S.cur && e.pointerType === 'mouse' && S.tool === 'lasso' && S.msel) { var rq = cv.getBoundingClientRect(), hq = mselHandleAt(e.clientX - rq.left, e.clientY - rq.top, false); cv.style.cursor = hq === 'del' ? 'pointer' : hq === 'size' ? 'nwse-resize' : inMselBox(e.clientX - rq.left, e.clientY - rq.top, false) ? 'move' : 'crosshair'; return; }
      if (S.cur || e.pointerType !== 'mouse' || !S.sel || !drawing()) return;
      var r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, h = handleAt(px, py, false);
      cv.style.cursor = h === 'del' ? 'pointer' : h === 'size' ? 'nwse-resize' : h === 'edit' ? 'pointer' : inSelBox(px, py, false) ? 'move' : toolCursor();
    });
    /* 2026-12-22 — 선택 · 올가미 도구에서 빈 곳을 길게 누르면 「붙여넣기」 메뉴 (o.onHoldEmpty) */
    var EH = null;
    function ehStop() { if (EH) { clearTimeout(EH.t); EH = null; } }
    if (o.onHoldEmpty) {
      cv.addEventListener('pointerdown', function (e) {
        ehStop(); if (S.dead || (S.tool !== 'select' && S.tool !== 'lasso') || (e.pointerType === 'mouse' && e.button !== 0)) return;
        var r = cv.getBoundingClientRect(), px = (e.clientX - r.left) / (r.width || 1) * S.W, py = (e.clientY - r.top) / (r.height || 1) * S.H;
        if (pickMovable(px, py, true, true) || (S.sel && (inSelBox(px, py, true) || handleAt(px, py, true))) || (S.msel && (inMselBox(px, py, true) || mselHandleAt(px, py, true)))) return;
        EH = { x: e.clientX, y: e.clientY, id: e.pointerId, t: setTimeout(function () { var h = EH; EH = null; if (!h || S.dead) return; dropCur(); if (S.sel || S.msel) { S.sel = null; S.msel = null; } invalidate(); changed(); buzz(); try { o.onHoldEmpty({ cx: h.x, cy: h.y, x: px / S.W, y: py / S.H }); } catch (x) { /* 무시 */ } }, 480) };
      }, true);
      cv.addEventListener('pointermove', function (e) { if (EH && e.pointerId === EH.id && Math.hypot(e.clientX - EH.x, e.clientY - EH.y) > 9) ehStop(); }, true);
      ['pointerup', 'pointercancel'].forEach(function (n) { cv.addEventListener(n, ehStop, true); });
    }
    cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', function (e) { onUp(e); }); cv.addEventListener('pointercancel', function (e) { onUp(e); });
    cv.addEventListener('contextmenu', function (e) { if (drawing()) e.preventDefault(); });
    /* 아이패드 · 폰: 그리는 동안 글자 선택 · 스크롤 · 확대가 끼어들어 필기가 끊기는 것을 막습니다 (그리는 캔버스에만 적용) */
    ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (n) {
      cv.addEventListener(n, function (e) { if (drawing() && e.cancelable) e.preventDefault(); }, { passive: false });
    });
    cv.addEventListener('selectstart', function (e) { if (drawing()) e.preventDefault(); });
    cv.addEventListener('dragstart', function (e) { e.preventDefault(); });
    ensureWebFonts(function () { invalidate(); });
    var offLocalFont = onLocalFont(function () { if (S.dead) return; invalidate(); if (S.editor) paintEditor(); });
    refreshTouch();

    /* ---- 바깥에서 부르는 함수 ---- */
    var api = {
      /** 스크롤 · 확대가 멈춘 뒤 불러 주세요 — 크게 확대했을 때 보이는 부분을 선명하게 다시 그림 */
      viewChanged: function () { viewChanged(); },
      resize: function (cssW, cssH) {
        S.dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1);
        S.W = Math.max(1, Math.round(cssW)); S.H = Math.max(1, Math.round(cssH));
        /* V865 — 크게 확대하면 캔버스가 iPad 한도(약 1,670만 화소)를 넘어 필기가 아예 안 보이던 문제 · 버벅임:
           화소 수를 INK_PX 안으로 (확대한 만큼 화면 글자는 이미 크므로 선명도 차이는 거의 없음) */
        if (S.W * S.H * S.dpr * S.dpr > INK_PX) S.dpr = Math.max(0.2, Math.floor(Math.sqrt(INK_PX / (S.W * S.H)) * 100) / 100);
        var pw = Math.round(S.W * S.dpr), ph = Math.round(S.H * S.dpr);
        if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }            // 크기가 그대로면 캔버스를 다시 만들지 않습니다 (메모리 · 깜빡임 절약)
        var sw = S.W + 'px', sh = S.H + 'px'; if (cv.style.width !== sw) cv.style.width = sw; if (cv.style.height !== sh) cv.style.height = sh;
        rectC = null; invalidate();
      },
      setPage: function (n) { n = Math.max(1, n | 0); if (n === S.page) { invalidate(); return; } closeEditor(true); S.page = n; dropCur(); S.sel = null; S.fresh = null; S.msel = null; freeBase(); invalidate(); },      // 같은 페이지를 다시 그릴 때(확대·창 크기)는 쓰던 획을 끊지 않음
      setTool: function (t) { closeEditor(true); S.placed = false; if (t !== 'eraser') S.holdArmed = null; S.tool = ['none', 'pen', 'hl', 'white', 'select', 'lasso', 'text', 'chord', 'sym', 'fbox', 'eraser'].indexOf(t) >= 0 ? t : 'none'; dropCur(); if (S.tool !== 'lasso') S.msel = null; if (S.fresh) { S.sel = null; S.fresh = null; }      /* 방금 만들어서 자동 선택된 것은 도구를 바꾸면 선택을 풀어 예전처럼 */
      if (S.tool !== 'select' && S.tool !== 'text' && S.tool !== 'chord' && S.tool !== 'sym' && S.tool !== 'fbox') { S.sel = null; S.fresh = null; } changed(); refreshTouch(); invalidate(); },
      /** 2026-11 — 펜 종류: 'b' 볼펜 · 'f' 만년필 */
      setPenKind: function (k) { S.pk = k === 'f' ? 'f' : 'b'; return S.pk; }, penKind: function () { return S.pk; },
      setColor: function (c) {
        if (!/^#[0-9a-f]{6}$/i.test(c)) return;
        if (S.tool === 'hl') S.hlColor = c; else S.color = c;
        if (S.editor && S.tool !== 'hl') { S.editor.color = c; S.editor.colorSet = true; paintEditor(); }          // 글자를 치는 도중에 색을 바꿔도 입력칸이 바로 그 색으로
      },
      setFont: function (f) { if (!FONTS[f]) return; fontReady(f); S.font = f; if (S.editor) { S.editor.font = f; S.editor.fontSet = true; paintEditor(); } },
      /** v10 — 새로 쓸 글자의 바탕 · 테두리 색 ('' = 없음). 글자를 치는 중이면 그 입력칸에도 바로 */
      setTextStyle: function (st) {
        st = st || {};
        ['bg', 'bd'].forEach(function (k) { if (st[k] == null) return; var v = okHex(st[k]) ? st[k].toLowerCase() : ''; S['t' + k] = v; if (S.editor) { S.editor[k] = v; S.editor.styleSet = true; } });
        if (S.editor) paintEditor();
      },
      focusEditor: function () { try { if (S.editor) S.editor.inp.focus(); } catch (e) {} },
      setHlColor: function (c) { if (/^#[0-9a-f]{6}$/i.test(c)) S.hlColor = c; },
      setWidth: function (w) { w = +w; if (w > 0) { if (S.tool === 'hl') S.hw = clamp(w, 0.003, 0.06); else if (S.tool === 'white') S.ww = clamp(w, 0.004, 0.06); else S.pw = clamp(w, 0.0004, 0.02); } },
      /** v9.7 — 펜 · 형광펜 · 흰 지우개 · 지우개를 긋는 중인가 (practice.js 가 이 동안 미리 그리기 · 선명하게 다시 그리기를 미룸) */
      busy: function () { var c = S.cur; return !!(c && (c.kind === 'pen' || c.kind === 'hl' || c.kind === 'erase')); },
      setSymbol: function (k) { if (SYMBOLS.some(function (s) { return s.k === k; })) { S.sym = k; S.placed = false; } },   // 새 기호를 고르면 또 놓으려는 것 — 자동 선택·이동은 다시 한 번 쓴 뒤부터
      flashTags: function (keys, ms) { return flashTags(keys, ms); },
      /** V848 — 필기 하나를 반짝 ("기록" 에서 누름). 돌려줌: { layer, pg } 또는 null */
      flashItem: function (id) { return flashItem(id); },
      /** V848 — 화면의 (clientX, clientY) 자리의 필기를 쓴 사람을 잠깐 보여 줌 (이동 도구에서 톡). 찾았으면 true */
      peekAt: function (cx, cy, touch) { var r = cv.getBoundingClientRect(); if (!r.width) return false; var x = (cx - r.left) / r.width * S.W, y = (cy - r.top) / r.height * S.H; if (x < 0 || y < 0 || x > S.W || y > S.H) return false; return peek(pickAny(x, y, !!touch)); },
      flashing: function () { var f = S.iflash; return f && Date.now() - f.t0 < f.ms ? f.id : null; },
      peeking: function () { return S.peek && Date.now() < S.peek.until ? S.peek.id : null; },
      setFboxTag: function (k) { k = String(k || '').slice(0, 10); if (/^[A-Za-z0-9\u3131-\uD7A3()]{1,10}$/.test(k)) { S.fboxTag = k; S.placed = false; } }, setFboxSize: function (v) { S.fboxSize = clamp(+v || 0.028, 0.012, 0.06); },
      setSymSize: function (s) { S.symSize = clamp(+s || 0.032, 0.012, 0.12); }, setTextSize: function (s) { S.textSize = clamp(+s || 0.024, 0.012, 0.08); if (S.editor) { S.editor.sz = S.textSize; S.editor.szSet = true; paintEditor(); } },
      setLayer: function (ly) { if (ly === 'team' || ly === 'mine') S.layer = ly; },
      isVisible: function (ly) { return !!S.vis[ly]; },
      setVisible: function (ly, on) { S.vis[ly] = !!on; invalidate(); },
      setPenMode: function (m) { S.penMode = m === 'always' || m === 'off' ? m : 'auto'; refreshTouch(); },
      setPenTap: function (on) { S.penTap = !!on; S.tapLast = null; S.tapDown = null; }, penTap: function () { return !!S.penTap; },
      swapPenEraser: function () { return swapPenEraser('button'); },
      setSawPen: function (b) { S.sawPen = !!b; refreshTouch(); },
      setStraight: function (b) { S.straight = !!b; },
      setAutoSelect: function (b) { S.autoSel = !!b; }, autoSelect: function () { return !!S.autoSel; },
      setPerms: function (me, canEdit) { S.me = me || S.me; S.canEdit = !!canEdit; },
      setItems: function (ly, items) { var m = new Map(); (items || []).forEach(function (i) { if (i && i.id) m.set(i.id, i); }); S.layers[ly] = m; S.hist = S.hist.filter(function (h) { return !histTouches(h, ly); }); invalidate(); changed(); },
      remoteAdd: function (ly, it) { S.layers[ly].set(it.id, it); S.live.delete(it.id); invalidate(); changed(); },
      remoteDel: function (ly, id) { S.layers[ly].delete(id); invalidate(); changed(); },
      remoteClear: function (ly, ids) { (ids || []).forEach(function (id) { S.layers[ly].delete(id); }); invalidate(); changed(); },
      remoteLive: function (m) { if (!m || !m.id) return; var old = S.live.get(m.id); S.live.set(m.id, { id: m.id, t: m.t, pg: m.pg, c: m.c, w: m.w, p: m.p, pk: m.pk, pr: m.pr, live: m.pk ? 1 : 0, by: m.by, at: Date.now() }); invalidate(true); },
      undo: undo, redo: redo,
      /** 그리던 획 · 옮기던 항목을 저장하지 않고 버림 (손가락 두 개로 확대를 시작할 때) */
      cancelCurrent: function () { if (!S.cur) return false; dropCur(); invalidate(); return true; },
      /** 선택한 항목 (없으면 null) — 화면 도구줄이 크기 · 글꼴 칸을 맞추는 데 씁니다 */
      selected: function () { var it = selItem(); return it ? { layer: S.sel.layer, id: it.id, t: it.t, by: it.by || '', ts: it.ts || 0, sz: it.sz, f: it.f, c: it.c, s: it.s, chord: it.chord, bg: it.bg || '', bd: it.bd || '', w: it.w, canModify: canModify(S.sel.layer, it) } : null; },
      select: function (layer, id) { if (S.layers[layer] && S.layers[layer].get(id)) { S.sel = { layer: layer, id: id }; invalidate(); changed(); return true; } return false; },
      deselect: function () { if (S.sel || S.msel) { S.sel = null; S.fresh = null; S.msel = null; invalidate(); changed(); } },
      /** v9.16 — 올가미로 고른 항목 수 · 지우기 · (시험용) 0~1 좌표 고리로 고르기 */
      lassoCount: function () { return mselCount(); },
      lassoGeom: function () { var g = S.msel ? mselGeom() : null; return g ? { x: g.x, y: g.y, w: g.w, h: g.h, tr: g.tr, br: g.br, n: g.list.length } : null; },
      lassoDelete: function () { return lassoDelete(); },
      teamOwnCount: function (which) { var t = teamOwn(which); return { own: t.own.length, others: t.others }; },
      moveToMine: function (which, prep, author) { return moveToMine(which, prep, author); },
      teamAuthors: function () { return teamAuthors(); },
      whoami: function () { return { me: S.me, canEdit: !!S.canEdit }; },
      /** 팀 층에서 빼기만 (다른 분 필기를 그분의 「나만 보기」로 서버가 옮긴 뒤) — 실시간으로 팀에서도 지워짐. 되돌리기 기록은 남기지 않음 */
      dropTeam: function (ids) { var n = 0; (ids || []).forEach(function (id) { if (take('team', id)) n++; }); if (n && S.sel && S.sel.layer === 'team' && !S.layers.team.get(S.sel.id)) S.sel = null; return n; },
      lassoSelect: function (poly) { if (!poly || poly.length < 6) return 0; var r = lassoPick(poly); S.msel = r.items.length ? { items: r.items } : null; invalidate(true); changed(); return r.items.length; },
      /** 복사 — 선택한 글자 · 코드 · 기호 · 송폼 라벨 · 펜 획을 기억 (다른 페이지 · 다른 악보에도 붙일 수 있게 모듈 전체에서 하나). 붙일 때 쓰는 글(있으면)을 돌려줌 */
      copySelected: function () {
        var list = S.msel ? mselList().map(function (x) { return x.it; }) : [], one = selItem(); if (!list.length && one) list = [one];
        if (!list.length) return null;
        CLIP.items = list.map(function (it) { var c = JSON.parse(JSON.stringify(it)); delete c.by; delete c.ts; return c; });
        CLIP.item = CLIP.items[0]; CLIP.n = 0; CLIP.pg = list[0].pg;
        CLIP.text = list.filter(function (it) { return it.t === 'text'; }).map(function (it) { return String(it.s || ''); }).join('\n');
        return CLIP.text;
      },
      clipCount: function () { return CLIP.item ? CLIP.items.length : 0; },
      hasClip: function () { return !!CLIP.item; },
      /** 바깥 글을 붙일 자리 = 악보에서 마지막으로 누른 곳 (화면 좌표) — practice.js 가 악보 칸의 pointerdown 에서 알려줌 */
      markPoint: function (cx, cy) { var r = cv.getBoundingClientRect(); if (!r.width || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return; S.lastPt = { x: (cx - r.left) / r.width, y: (cy - r.top) / r.height, pg: S.page, n: 0 }; },
      clipText: function () { return CLIP.item ? CLIP.text : ''; },
      /** 붙여넣기 — 기억한 항목을 지금 페이지 · 지금 칸(팀 공유 / 나만 보기)에 새로 만듦. 같은 자리에 겹치지 않게 조금씩 비켜 놓음. 만든 항목을 바로 선택 */
      paste: function (at) {
        if (!CLIP.item) return null;
        var src = CLIP.items, d = 0, dx, dy, bx = { x1: 1, y1: 1, x2: 0, y2: 0 };
        src.forEach(function (i) { var b0 = itemBox(Object.assign({}, i), S.W, S.H); if (!b0) return; bx.x1 = Math.min(bx.x1, b0.x / S.W); bx.y1 = Math.min(bx.y1, b0.y / S.H); bx.x2 = Math.max(bx.x2, (b0.x + b0.w) / S.W); bx.y2 = Math.max(bx.y2, (b0.y + b0.h) / S.H); });
        if (at && bx.x2 >= bx.x1) { dx = at.x - (bx.x1 + bx.x2) / 2; dy = at.y - (bx.y1 + bx.y2) / 2; }                  // 길게 누른 자리에 붙이기
        else { CLIP.n++; d = (S.page === CLIP.pg ? 0.02 * CLIP.n : 0.02 * (CLIP.n - 1)); dx = dy = d; }
        if (bx.x2 >= bx.x1) { dx = clamp(dx, -bx.x1, Math.max(-bx.x1, 1 - bx.x2)); dy = clamp(dy, -bx.y1, Math.max(-bx.y1, 1 - bx.y2)); }       // 묶음 모양을 지키며 페이지 안으로
        var ly = S.layer, made = [], now = Date.now();
        src.forEach(function (i) {
          var it = moveItem(JSON.parse(JSON.stringify(i)), dx, dy); it.id = newId(); it.pg = S.page; it.by = S.me; it.ts = now;
          put(ly, it); made.push(it);
        });
        record(made.length === 1 ? { op: 'add', layer: ly, item: made[0] } : { op: 'batch', ops: made.map(function (it) { return { op: 'add', layer: ly, item: it }; }) });
        S.fresh = null; S.sel = null; S.msel = null;
        if (made.length === 1) S.sel = { layer: ly, id: made[0].id };
        invalidate(); changed();
        return { id: made[0].id, n: made.length, ids: made.map(function (it) { return { layer: ly, id: it.id }; }) };
      },
      /** 여러 항목을 고른 상태로 (붙여넣은 묶음을 바로 옮길 수 있게) — 올가미 도구에서 */
      selectMany: function (list) { S.sel = null; S.fresh = null; S.msel = list && list.length ? { items: list.slice() } : null; invalidate(true); changed(); return mselCount(); },
      /** 고른 것이 화면에서 차지한 자리 (clientX/Y 기준) — 바로 위에 띄우는 메뉴가 씀. 없으면 null */
      selRect: function () {
        if (S.cur || S.editor) return null;
        var g = null, it = null, n = 0, ly = '';
        if (S.msel && mselCount()) { g = mselGeom(); n = g ? g.list.length : 0; ly = g && g.list.every(function (x) { return x.layer === 'mine'; }) ? 'mine' : 'team'; }
        else { it = selItem(); if (it && it.pg === S.page && S.vis[S.sel.layer]) { g = handleGeom(it); n = 1; ly = S.sel.layer; } }
        if (!g) return null;
        var r = cv.getBoundingClientRect(), kx = r.width / (S.W || 1), ky = r.height / (S.H || 1); if (!r.width) return null;
        return { x: r.left + g.x * kx, y: r.top + g.y * ky, w: g.w * kx, h: g.h * ky, n: n, t: it ? it.t : 'many', multi: !it, layer: ly, can: it ? canModify(ly, it) : true };
      },
      /** 지금 고치는 중인 글자의 모양 (없으면 null) — 도구 줄의 색 · 글꼴 · 크기가 그 글자에 맞춰 보이게 */
      editing: function () { var ed = S.editor; return ed ? { old: !!ed.existing, c: ed.color, f: ed.font, sz: ed.sz, bg: ed.bg, bd: ed.bd } : null; },
      editText: function () { var it = selItem(); if (!it || it.t !== 'text' || !canModify(S.sel.layer, it)) return false; var ly = S.sel.layer; S.sel = null; openEditor(it.x, it.y, it, ly); return true; },
      /** 고른 「나만 보기」 필기를 팀에 보이게 (moveToMine 의 반대) */
      moveToTeam: function (prep) {
        var list = S.msel ? mselList() : (selItem() ? [{ layer: S.sel.layer, it: selItem() }] : []), ops = [];
        list.filter(function (x) { return x.layer === 'mine'; }).forEach(function (x) {
          var t = take('mine', x.it.id); if (!t) return;
          var c = Object.assign({}, t, { id: newId(), by: S.me }); try { if (prep) prep(t, c); } catch (e) { /* 덤 */ }
          put('team', c); ops.push({ op: 'del', layer: 'mine', item: t }, { op: 'add', layer: 'team', item: c });
        });
        if (ops.length) { record({ op: 'batch', ops: ops }); S.sel = null; S.msel = null; S.vis.team = true; invalidate(); changed(); }
        return ops.length / 2;
      },
      /** 바깥(다른 앱 · 메모)에서 복사해 온 글을 글자로 붙임 — 화면 가운데쯤(또는 at {x,y}) */
      pasteText: function (txt, at) {
        txt = String(txt || '').replace(/\r/g, '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean).join(' ').slice(0, 200); if (!txt) return null;
        var lp = S.lastPt && S.lastPt.pg === S.page ? S.lastPt : null;
        if (!at && lp) { lp.n = (lp.n || 0) + 1; }
        var p = at || (lp ? { x: lp.x + 0.02 * (lp.n - 1), y: lp.y + 0.025 * (lp.n - 1) } : { x: 0.35, y: 0.3 }), it = { id: newId(), t: 'text', pg: S.page, c: S.color, x: r4(clamp(p.x, 0.005, 0.95)), y: r4(clamp(p.y, 0.03, 0.99)), sz: S.textSize, s: txt };
        if (S.font !== 'sans') it.f = S.font;
        var ly = S.layer; addLocal(ly, it); S.sel = { layer: ly, id: it.id }; S.fresh = null; invalidate(); changed();
        return it;
      },
      deleteSelected: function () {
        if (S.msel && mselCount()) return lassoDelete() > 0;
        var it = selItem(); if (!it) return false;
        if (!canModify(S.sel.layer, it)) { say('다른 사람이 쓴 필기는 지울 수 없습니다.', true); return false; }
        var ly = S.sel.layer, t = take(ly, it.id); S.sel = null; S.fresh = null; if (t) record({ op: 'del', layer: ly, item: t }); return !!t;
      },
      /** 선택 항목 고치기 — patch: { sz, f, c } 중 필요한 것만. 되돌리기 가능 · 같은 자리에서 실시간 전파 */
      editSelected: function (patch) {
        var it = selItem(); if (!it || !patch) return false;
        var ly = S.sel.layer; if (!canModify(ly, it)) { say('다른 사람이 쓴 필기는 고칠 수 없습니다.', true); return false; }
        var after = Object.assign({}, it, { ts: Date.now() }), rng = SZ_RANGE[it.t] || SZ_RANGE.text, ch = false;
        if (patch.sz != null && isFinite(+patch.sz)) { var nz = r4(clamp(+patch.sz, rng[0], rng[1])); if (nz !== it.sz) { after.sz = nz; ch = true; } }
        if (patch.f != null && it.t === 'text' && FONTS[patch.f]) { fontReady(patch.f); if (patch.f === 'sans') { if (after.f != null) { delete after.f; ch = true; } } else if (after.f !== patch.f) { after.f = patch.f; ch = true; } }
        if (patch.c != null && /^#[0-9a-f]{6}$/i.test(patch.c) && after.c !== patch.c) { after.c = patch.c; ch = true; }
        if (it.t === 'text') ['bg', 'bd'].forEach(function (k) {                          // v10 — 글자 바탕 · 테두리 ('' = 없애기)
          if (patch[k] == null) return; var v = okHex(patch[k]) ? patch[k].toLowerCase() : '';
          if (v && after[k] !== v) { after[k] = v; ch = true; } else if (!v && after[k] != null) { delete after[k]; ch = true; }
        });
        if (!ch) return false;
        put(ly, after); record({ op: 'edit', layer: ly, before: it, after: after }); return true;
      },
      /** 악보 위(캔버스 밖)에서 시작된 펜슬 입력을 지금 막 켠 필기 도구로 이어받아 첫 획부터 그립니다 — 도구 "이동"에서 펜슬로 바로 쓰기 (practice.js) */
      beginExternal: function (e) { if (!S.dead && e && e.pointerType === 'pen' && drawing()) onDown(e); },
      /** 손가락으로 그려지는 상태인가 (펜만 그림 모드에서는 손가락이 화면 밀기 · 넘기기 · 확대에 쓰임) */
      fingerDraws: function () { return !(S.penMode === 'always' || (S.penMode === 'auto' && S.sawPen)); },
      clearPage: function (ly, all) {
        var ids = [], gone = [];
        pageItems(ly, S.page).forEach(function (it) { if (mine(it) || ly === 'mine' || (all && S.canEdit)) { ids.push(it.id); gone.push(it); } });
        if (!gone.length) { say('현재 페이지에 지울 필기가 없습니다.'); return 0; }
        gone.forEach(function (it) { S.layers[ly].delete(it.id); });
        record({ op: 'clear', layer: ly, items: gone }); invalidate(); changed();
        try { o.onClear && o.onClear(ly, ids, S.page, !!all); } catch (e) {}
        return gone.length;
      },
      items: function (ly) { return Array.from(S.layers[ly].values()); },
      /* V842 — 필기 기록: 쓴 사람별 개수 · 페이지 · 마지막 시각 / 이름표 보이기 / 한 사람 필기만 보기 */
      authors: function () {
        var m = {}; ['team', 'mine'].forEach(function (ly) { S.layers[ly].forEach(function (it) {
          var k = it.by || ''; var a = m[k] || (m[k] = { name: k, n: 0, pages: {}, last: 0, mine: 0 });
          a.n++; a.pages[it.pg] = (a.pages[it.pg] || 0) + 1; if ((+it.ts || 0) > a.last) a.last = +it.ts || 0; if (ly === 'mine') a.mine++;
        }); });
        return Object.keys(m).map(function (k) { var a = m[k]; a.pages = Object.keys(a.pages).map(Number).sort(function (x, y) { return x - y; }); return a; }).sort(function (x, y) { return y.last - x.last; });
      },
      setShowAuthors: function (b) { S.showBy = !!b; S.dirty = true; invalidate(); }, showAuthors: function () { return !!S.showBy; },
      setAuthorFilter: function (name) { S.byFilter = name ? String(name) : null; S.dirty = true; S.baseOk = false; invalidate(); }, authorFilter: function () { return S.byFilter || null; },
      ago: ago,
      count: function (pg) { var n = 0; ['team', 'mine'].forEach(function (ly) { S.layers[ly].forEach(function (i) { if (pg == null || i.pg === pg) n++; }); }); return n; },
      drawPage: function (c, W, H, pg, vis, skip) { return drawPage(c, W, H, pg, vis, skip, 'export'); },
      state: function () { return { fboxTag: S.fboxTag, cur: S.cur ? S.cur.kind : null, ed: !!S.editor, tool: S.tool, sel: S.sel ? { layer: S.sel.layer, id: S.sel.id } : null, layer: S.layer, page: S.page, color: S.color, font: S.font, textSize: S.textSize, textBg: S.editor ? S.editor.bg : S.tbg, textBd: S.editor ? S.editor.bd : S.tbd, pw: S.pw, hw: S.hw, symSize: S.symSize, edColor: S.editor ? S.editor.color : null, sawPen: S.sawPen, canUndo: S.hist.length > 0, canRedo: S.redo.length > 0, msel: S.msel ? mselCount() : 0, vis: Object.assign({}, S.vis), penMode: S.penMode }; },
      redraw: redraw, closeEditor: function () { closeEditor(true); },
      /** v9.14 — 화면에서 멀어진 페이지(내 노트 손글씨)의 임시 그림(젖은 잉크 · 저장 그림) 화소를 놓아 줌. 쓰는 중이면 하지 않음 */
      release: function () { if (S.cur) return false; if (W8.on) wetEnd(); if (wet) { try { wet.width = wet.height = 0; } catch (e) { /* 무시 */ } } freeBase(); hlFree(); return true; },
      destroy: function () { S.dead = true; try { offLocalFont(); } catch (e) {} if (S.raf && typeof cancelAnimationFrame === 'function') { try { cancelAnimationFrame(S.raf); } catch (e) {} } S.raf = 0; if (S.liveTimer) { clearTimeout(S.liveTimer); S.liveTimer = 0; } freeBase(); S.live.clear(); closeEditor(false); try { cv.remove(); } catch (e) {} try { if (wet) { wet.width = wet.height = 0; wet.remove(); } } catch (e) {} try { if (hlc) { hlc.width = hlc.height = 0; hlc.remove(); } } catch (e) {} }
    };
    return api;
  }

  return { create: create, shapeOf: shapeOf, setDisplay: setDisplay, newId: newId, simplify: simplify, limitPoints: limitPoints, drawItem: drawItem, hit: hit, symBox: symBox,
    SYMBOLS: SYMBOLS, FBOX_TAGS: FBOX_TAGS, FBOX_NAMES: FBOX_NAMES, fboxLabel: fboxLabel, PALETTE: PALETTE, COLOR_NAMES: COLOR_NAMES, FONTS: FONTS, FONT_KEYS: FONT_KEYS, FONT_NAMES: FONT_NAMES, fontReady: fontReady, GLYPHS: GLYPHS, HL_COLORS: HL_COLORS, PALETTE_X: PALETTE_X, HL_COLORS_X: HL_COLORS_X, TEXT_BG_COLORS: TEXT_BG_COLORS, TEXT_BD_COLORS: TEXT_BD_COLORS, MORE_NAMES: MORE_NAMES, STRETCH: STRETCH, CHORD_KEYS: CHORD_KEYS };
}));
