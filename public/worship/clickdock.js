/**
 * clickdock.js — 라이브 악보: 예배 중 클릭(메트로놈) 멈춤 · BPM 조절 컨트롤 (V1300)
 *
 *  YNClickDock.mount(P)   ← practice.js 가 패널을 만든 뒤 부릅니다 (P = 연습 화면이 패널에 주는 통로)
 *
 *  원칙: 「멈춤은 한 번에, BPM 변경은 두 단계로」, 컨트롤이 악보를 가리지 않게.
 *  모든 조작은 기존 경로(P.metroKey)를 지나므로 클릭 컨트롤 잠금 · 팀 동기화 · 팀 전달이 그대로 적용됩니다.
 *
 *  설정(이 기기에만 저장 · localStorage 'yn.cdock'):
 *   view  'full'  클릭 컨트롤 전부 / 'bpm' BPM 숫자만 아주 작게 (누르는 곳 없음 — 악보 터치를 막지 않음) / 'none' 아예 안 보임   (2027-01-01)
 *   at    BPM 숫자만 볼 때의 자리 'bl' 왼쪽 아래 · 'br' · 'tl' · 'tr'
 *   size  BPM 숫자만 볼 때의 글자 크기 (px, 12 ~ 48)
 *   pos   'bar'   하단 고정 바 (악보가 바 위로 줄어듦 — 겹치지 않음)
 *         'float' 떠 있는 버튼 (악보 크기 그대로, 아래 모서리 — 손잡이 쪽)
 *         'top'   상단 바에 통합 (지금처럼 위 막대의 클릭 단추)
 *   show  'worship' 예배 모드 · 전체 화면에서만 / 'always' 항상
 *   big   true 크게 + 주변 여백 / false 기본 크기
 *   bpm   'lock' 잠금형: BPM 숫자를 눌러야 −/+ 가 열리고 3초 뒤 자동으로 닫힘 / 'show' 항상 표시
 *   auto  true 곡이 바뀌면 클릭 자동 멈춤 (다음 곡 BPM 은 미리 맞춰 둠) / false 계속 (지금처럼)
 *   keys  true 키보드 단축키 (Space 클릭 · ↑↓ BPM) 켜기 / false 끄기 (페달의 페이지 넘김 키는 그대로)
 *   pkey  클릭 시작/멈춤에 쓸 페달 키 ({k,c} 또는 null)
 */
(function (root) {
  'use strict';
  var doc = root.document;
  var KEY = 'yn.cdock';
  var SZ_MIN = 12, SZ_MAX = 48;
  var DEF = { view: 'full', at: 'bl', size: 20, pos: 'bar', show: 'worship', big: true, bpm: 'lock', auto: false, keys: true, pkey: null };
  var CLOSE_MS = 3000;

  function load() {
    var o = {}; try { o = JSON.parse(root.localStorage.getItem(KEY) || '{}') || {}; } catch (e) { o = {}; }
    var c = {}; for (var k in DEF) c[k] = Object.prototype.hasOwnProperty.call(o, k) ? o[k] : DEF[k];
    if (['full', 'bpm', 'none'].indexOf(c.view) < 0) c.view = DEF.view;
    if (['bl', 'br', 'tl', 'tr'].indexOf(c.at) < 0) c.at = DEF.at;
    c.size = Math.max(SZ_MIN, Math.min(SZ_MAX, Math.round(+c.size) || DEF.size));
    if (['bar', 'float', 'top'].indexOf(c.pos) < 0) c.pos = DEF.pos;
    if (['worship', 'always'].indexOf(c.show) < 0) c.show = DEF.show;
    if (['lock', 'show'].indexOf(c.bpm) < 0) c.bpm = DEF.bpm;
    c.big = c.big !== false; c.auto = c.auto === true; c.keys = c.keys !== false;
    if (!c.pkey || typeof c.pkey !== 'object' || !(c.pkey.k || c.pkey.c)) c.pkey = null;
    return c;
  }
  function save(c) { try { root.localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* 저장이 막혀도 이번 화면에서는 동작 */ } }
  function I(n) { return root.YNIcon ? root.YNIcon.get(n) : ''; }
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var SVG_PLAY = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M7.5 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L8.7 4.5a.8.8 0 0 0-1.2.7z" fill="currentColor"/></svg>';
  var SVG_STOP = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="5.5" y="5.5" width="13" height="13" rx="2.5" fill="currentColor"/></svg>';
  var SVG_MINUS = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 12h12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  var SVG_PLUS = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 12h12M12 6v12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  var SVG_CHEV = '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 7.5 6 4l3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SVG_X = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
  var NOTYPE = { button: 1, checkbox: 1, radio: 1, range: 1, submit: 1, reset: 1, color: 1, file: 1 };
  function isTyping(t) {
    if (!t || !t.tagName) return false; var tag = t.tagName;
    if (t.classList && t.classList.contains('pv-keysink')) return false;
    if (tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable) return true;
    return tag === 'INPUT' && !NOTYPE[String(t.type || 'text').toLowerCase()];
  }
  var IOSKEY = { UIKeyInputRightArrow: 'ArrowRight', UIKeyInputLeftArrow: 'ArrowLeft', UIKeyInputUpArrow: 'ArrowUp', UIKeyInputDownArrow: 'ArrowDown', UIKeyInputPageUp: 'PageUp', UIKeyInputPageDown: 'PageDown', UIKeyInputEscape: 'Escape', Right: 'ArrowRight', Left: 'ArrowLeft', Up: 'ArrowUp', Down: 'ArrowDown', Esc: 'Escape', Spacebar: ' ' },
    KEYCODE = { 13: 'Enter', 27: 'Escape', 32: ' ', 33: 'PageUp', 34: 'PageDown', 37: 'ArrowLeft', 38: 'ArrowUp', 39: 'ArrowRight', 40: 'ArrowDown' };
  /** v9.10 — iPad(Safari · 홈 화면 앱)은 블루투스 페달 키를 UIKeyInputRightArrow · Unidentified(keyCode 만) 처럼 보내기도 해서 표준 이름으로 맞춥니다 */
  function keyOf(e) { var k = (e && e.key) || ''; if (IOSKEY[k]) return IOSKEY[k]; if (!k || k === 'Unidentified') { var c = KEYCODE[(e && (e.keyCode || e.which)) || 0]; if (c) return c; } return k; }
  function sameKey(a, e) { return !!a && ((a.c && a.c === e.code) || (a.k && a.k === keyOf(e) && (!a.c || !e.code))); }
  function keyName(a) { if (!a) return '없음'; var m = { ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', ' ': 'Space', Enter: 'Enter' }; return m[a.k] || a.k || a.c; }
  function pagePedal() { try { return JSON.parse(root.localStorage.getItem('yn.pv.pedal') || 'null'); } catch (e) { return null; } }

  function css() {
    if (doc.getElementById('yn-cdock-css')) return;
    var st = doc.createElement('style'); st.id = 'yn-cdock-css';
    /* 라이브 악보의 유리 토큰(--lg-*)을 그대로 씀 — 허브는 샴페인 골드, 청년부 앱은 주황이 저절로 따라감 */
    st.textContent =
      '.cd{--cd-h:48px;--cd-r:14px;--cd-go-w:132px;--cd-num-w:112px;' +
        '--cd-bg:var(--lg-glass,rgba(26,28,36,.96));--cd-solid:var(--lg-sheet,#14161c);--cd-ink:var(--lg-ink,#F5F5F7);--cd-sub:var(--lg-sub,#A9ABB6);--cd-dim:var(--lg-dim,#6F7280);' +
        '--cd-edge:var(--lg-edge,rgba(255,255,255,.10));--cd-ctl:var(--lg-ctl,rgba(255,255,255,.055));--cd-ctl-hov:var(--lg-ctl-hov,rgba(255,255,255,.10));' +
        '--cd-a:var(--lg-a,#CFAE6E);--cd-a-grad:var(--lg-a-grad,linear-gradient(135deg,#D9C08D,#CFAE6E 55%,#C49C4D));--cd-a-ink:var(--lg-a-ink,#1A0E05);--cd-a-soft:var(--lg-a-soft,rgba(207,174,110,.15));--cd-a-edge:var(--lg-a-edge,rgba(211,182,124,.45));--cd-a-text:var(--lg-a-text,#E3D0AB);' +
        'display:flex;align-items:center;gap:12px;box-sizing:border-box;color:var(--cd-ink);font:600 14px/1 Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;user-select:none;-webkit-user-select:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent}' +
      '.cd *,.cd *::before,.cd *::after{box-sizing:border-box}' +
      '.cd[hidden],.cd [hidden]{display:none!important}' +
      '.cd button{margin:0;font:inherit;color:inherit;-webkit-tap-highlight-color:transparent;cursor:pointer;-webkit-appearance:none;appearance:none}' +
      '.cd button:focus-visible{outline:2px solid var(--cd-a);outline-offset:2px}' +
      '.cd button:disabled{opacity:.38;cursor:default}' +
      '.cd svg{display:block;flex:none}' +
      '.cd-big{--cd-h:56px;--cd-r:16px;--cd-go-w:156px;--cd-num-w:120px}' +
      /* 하단 바 — 위 막대와 같은 유리 · 같은 테두리, 안의 모든 컨트롤은 한 높이(--cd-h)로 가운데 정렬 */
      '.cd-bar{position:relative;flex:none;z-index:26;padding:10px max(14px,env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom,0px)) max(14px,env(safe-area-inset-left));background:var(--cd-solid);border-top:1px solid var(--cd-edge);box-shadow:inset 0 1px 0 rgba(255,255,255,.04)}' +
      '.cd-big.cd-bar{gap:16px}' +
      /* 아래 바가 있으면 접힌 패널 시트(태블릿 · 폰)가 바 뒤로 비치지 않게 */
      '.pv.pv-cdbar:not(.pv-sideopen) .pv-side{visibility:hidden;transition:transform .26s cubic-bezier(.2,.8,.2,1),visibility 0s .26s}' +
      '.pv.pv-cdock .pv-fsmc{display:none!important}' +
      /* 휴대폰: 예배 중 BPM만 · 안 보이기 → 아래 막대(BPM · 클릭)도 함께 숨김. 페이지는 악보를 눌러 넘김 */
      'html body .pv.pv-compact.pv-clickmin:not(#_):not(#__) .ak-pbar{display:none}' +
      /* 떠 있는 버튼 — 같은 부품을 알약 하나에 */
      '.cd-float{--cd-go-w:112px;--cd-num-w:96px;position:absolute;z-index:26;bottom:calc(16px + env(safe-area-inset-bottom,0px));gap:6px;padding:6px;border-radius:calc(var(--cd-r) + 6px);background:var(--cd-bg);border:1px solid var(--cd-edge);box-shadow:var(--lg-shine,inset 0 1px 0 rgba(255,255,255,.08)),var(--lg-shadow,0 18px 50px -12px rgba(0,0,0,.6))}' +
      '.cd-big.cd-float{--cd-go-w:128px;--cd-num-w:104px}' +
      '.cd-float.r{right:16px}.cd-float.l{left:16px}' +
      /* 떠 있는 버튼 손잡이 — 끌어서 옮기기 (자리는 이 기기에 기억) */
      '.cd-grip{display:none}.cd-float .cd-grip{display:block;flex:none;align-self:stretch;width:18px;margin:0 -2px 0 2px;border-radius:10px;cursor:grab;touch-action:none;background:radial-gradient(circle,var(--cd-dim) 1.3px,transparent 1.7px) center/6px 6px;background-clip:content-box;padding:10px 4px;opacity:.9}' +
      '.cd-float{touch-action:none}.cd-float button{touch-action:manipulation}' +
      '.cd-float.drag{cursor:grabbing;box-shadow:var(--lg-shine,inset 0 1px 0 rgba(255,255,255,.08)),0 26px 60px -10px rgba(0,0,0,.7)}.cd-float.drag .cd-grip{cursor:grabbing}' +
      '.cd-pop.down{bottom:auto;top:calc(100% + 10px)}' +
      /* 시작 / 멈춤 — 너비 고정(글자가 바뀌어도 옆이 밀리지 않음), 아이콘+글자 한 덩어리로 가운데 */
      '.cd-go{flex:none;width:var(--cd-go-w);height:var(--cd-h);padding:0 14px;display:inline-flex;align-items:center;justify-content:center;gap:9px;border-radius:var(--cd-r);border:1px solid var(--cd-edge);background:var(--cd-ctl);font-size:16px;font-weight:800;letter-spacing:-.01em;transition:background .15s,border-color .15s,box-shadow .12s}' +
      '.cd-big .cd-go{font-size:17px}' +
      '.cd-go .cd-gi{display:inline-flex;width:20px;height:20px;align-items:center;justify-content:center}' +
      '.cd-go.on{background:var(--cd-a-grad);color:var(--cd-a-ink);border-color:transparent;box-shadow:inset 0 1px 0 rgba(255,255,255,.3)}' +
      '.cd-go.on.b0{box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 0 0 3px var(--cd-a-soft)}' +
      '.cd-go:not(.on):not(:disabled):active{background:var(--cd-ctl-hov)}' +
      /* BPM 캡슐 — [−] 숫자 [+] 가 한 덩어리 (잠금형은 숫자만) */
      '.cd-cap{flex:none;display:flex;align-items:stretch;height:var(--cd-h);border-radius:var(--cd-r);border:1px solid var(--cd-edge);background:var(--cd-ctl);overflow:hidden}' +
      '.cd-st{flex:none;width:var(--cd-h);height:100%;padding:0;border:0;background:transparent;display:inline-flex;align-items:center;justify-content:center}' +
      '.cd-st:not(:disabled):active,.cd-num:not(:disabled):active{background:var(--cd-ctl-hov)}' +
      '.cd-cap .cd-dn{border-right:1px solid var(--cd-edge)}.cd-cap .cd-up{border-left:1px solid var(--cd-edge)}' +
      '.cd-num{position:relative;flex:none;width:auto;min-width:var(--cd-num-w);white-space:nowrap;height:100%;padding:0 10px 6px;border:0;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px}' +
      '.cd-nv{white-space:nowrap;flex-wrap:nowrap;display:flex;align-items:baseline;justify-content:center;gap:4px;font-variant-numeric:tabular-nums lining-nums}' +
      '.cd-nv b{font-size:22px;font-weight:800;letter-spacing:-.03em;line-height:1}.cd-big .cd-nv b{font-size:24px}' +
      '.cd-nv small{font-size:10.5px;font-weight:700;letter-spacing:.02em;color:var(--cd-sub)}' +
      '.cd-num.chg .cd-nv b{color:var(--cd-a-text)}' +
      /* 박 표시 — 숫자 밑 짧은 막대들 (첫 박은 강조) */
      '.cd-beats{display:flex;gap:3px;height:3px}.cd-beats i{width:10px;height:3px;border-radius:2px;background:var(--cd-edge);transition:background .05s}' +
      '.cd-beats i.on{background:var(--cd-a)}.cd-beats i.on.b0{background:var(--cd-ink)}' +
      '.cd-lockbpm .cd-num{padding-right:22px}' +
      '.cd-chev{position:absolute;right:9px;top:50%;margin-top:-6px;color:var(--cd-dim)}.cd-showbpm .cd-chev{display:none}' +
      '.cd-num[aria-expanded="true"]{background:var(--cd-a-soft)}.cd-num[aria-expanded="true"] .cd-chev{color:var(--cd-a);transform:rotate(180deg)}' +
      /* 상태 글 · 설정 */
      '.cd-note{flex:1 1 auto;min-width:0;font-size:12.5px;font-weight:600;line-height:1.3;color:var(--cd-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.cd-float .cd-note{display:none}' +
      '.cd-set{flex:none;width:44px;height:44px;margin-left:auto;padding:0;border-radius:12px;border:0;background:transparent;color:var(--cd-sub);display:inline-flex;align-items:center;justify-content:center}' +
      '.cd-set:active{background:var(--cd-ctl)}.cd-set .yi,.cd-set svg{width:22px;height:22px}' +
      '.cd-float .cd-set{width:36px;height:var(--cd-h);margin-left:0}' +
      /* BPM 바꾸기 창 — 캡슐 바로 위, 캡슐 왼쪽(떠 있는 버튼 오른쪽이면 오른쪽)에 맞춤 */
      '.cd-pop{position:absolute;bottom:calc(100% + 10px);z-index:2;display:grid;grid-template-columns:repeat(2,52px) minmax(76px,auto) repeat(2,52px);grid-auto-rows:auto;gap:6px;padding:8px;border-radius:18px;background:var(--cd-bg);border:1px solid var(--cd-edge);box-shadow:var(--lg-shine,inset 0 1px 0 rgba(255,255,255,.08)),var(--lg-shadow,0 18px 50px -12px rgba(0,0,0,.6));overflow:hidden}' +
      '.cd-pop .cd-pb{height:52px;padding:0;border-radius:12px;border:1px solid var(--cd-edge);background:var(--cd-ctl);font-size:16px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:-.01em}' +
      '.cd-pop .cd-pb:not(:disabled):active{background:var(--cd-ctl-hov)}' +
      '.cd-pop .cd-pv{display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:800;letter-spacing:-.03em;font-variant-numeric:tabular-nums}' +
      '.cd-pop .cd-tx{grid-column:span 2;height:44px;font-size:14px;font-weight:700}.cd-pop .cd-tx[data-p="save"]{grid-column:span 3}' +
      '.cd-pop .cd-bar2{position:absolute;left:0;right:0;bottom:0;height:2px}.cd-pop .cd-bar2 i{display:block;height:100%;background:var(--cd-a);transform-origin:left}' +
      '.cd-pop .cd-bar2 i.run{transition:transform ' + CLOSE_MS + 'ms linear;transform:scaleX(0)}' +
      '@media (prefers-reduced-motion:reduce){.cd-pop .cd-bar2 i.run{transition:none}.cd-go,.cd-beats i{transition:none}}' +
      /* 상단 바 모드의 −/+ */
      '.cd-hst{display:inline-flex;align-items:center;justify-content:center;min-width:36px;height:38px;padding:0 8px;border-radius:10px;font-size:18px;font-weight:800}' +
      /* BPM 숫자만 — 악보 구석의 작은 글씨. 누름은 모두 악보로 지나감 */
      '.cd-mini{position:absolute;z-index:25;display:flex;align-items:baseline;gap:.22em;padding:.22em .5em;border-radius:.55em;background:rgba(255,255,255,.8);color:#1b1f24;box-shadow:0 0 0 1px rgba(15,23,42,.08);font:700 13px/1.15 Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif;font-variant-numeric:tabular-nums lining-nums;white-space:nowrap;pointer-events:none;user-select:none;-webkit-user-select:none}' +
      '.cd-mini[hidden]{display:none!important}.cd-mini b{font-weight:800}.cd-mini small{font-size:max(9px,.42em);font-weight:700;opacity:.62}' +
      /* 클릭이 켜져 있으면 박자에 맞춰 깜빡 — 첫 박은 진하게, 나머지는 연하게 */
      '.cd-mini{overflow:hidden}.cd-mini::before{content:"";position:absolute;inset:0;background:var(--ak-go,#E8692F);opacity:0;transition:opacity .12s ease-out}.cd-mini>*{position:relative}' +
      '.cd-mini.hit::before{opacity:.38;transition:none}.cd-mini.hit.b0::before{opacity:1}.cd-mini.hit.b0{color:var(--ak-go-ink,#fff)}' +
      '.cd-size{display:flex;align-items:center;gap:12px;font-size:12.5px;color:var(--lg-sub,#A9ABB6)}.cd-size input{flex:1 1 auto;min-width:0;width:auto;height:44px;margin:0;padding:0;background:transparent;accent-color:var(--lg-a,#CFAE6E);cursor:pointer;touch-action:none}.cd-szbox{display:flex;justify-content:center;align-items:center;height:80px;margin-top:8px}.cd-szbox .cd-mini{position:static}' +
      /* 설정 창 */
      '.cd-back{position:absolute;inset:0;z-index:70;background:rgba(0,0,0,.42);display:flex;align-items:center;justify-content:center;padding:16px}' +
      '.cd-sheet{width:min(480px,100%);max-height:calc(100% - 24px);overflow:auto;-webkit-overflow-scrolling:touch;padding:20px 20px 16px;border-radius:22px;background:var(--lg-sheet,#14161c);color:var(--lg-ink,#F5F5F7);border:1px solid var(--lg-edge,rgba(255,255,255,.1));box-shadow:var(--lg-shine,none),var(--lg-shadow,0 18px 50px rgba(0,0,0,.55));font:600 14px/1.4 Pretendard,-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo",sans-serif}' +
      '.cd-sheet *{box-sizing:border-box}' +
      '.cd-sh-h{display:flex;align-items:center;gap:8px}.cd-sh-h b{flex:1;font-size:18px;font-weight:800;letter-spacing:-.01em}' +
      '.cd-sh-x{flex:none;width:36px;height:36px;padding:0;border-radius:50%;border:0;background:var(--lg-ctl,rgba(255,255,255,.08));color:inherit;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}' +
      '.cd-sh-sub{margin:4px 0 6px;font-size:13px;color:var(--lg-sub,#A9ABB6);font-weight:500}' +
      '.cd-row{padding:14px 0 0}.cd-row h6{margin:0 0 8px;font-size:13.5px;font-weight:700;color:var(--lg-ink,#F5F5F7)}' +
      '.cd-seg{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:6px}' +
      '.cd-seg button{min-height:48px;padding:8px 10px;border-radius:12px;border:1px solid var(--lg-edge,rgba(255,255,255,.12));background:var(--lg-ctl,rgba(255,255,255,.05));color:inherit;font-family:inherit;font-size:14px;font-weight:700;line-height:1.25;text-align:center;cursor:pointer}' +
      '.cd-seg button small{display:block;margin-top:2px;font-size:11.5px;font-weight:500;color:var(--lg-sub,#A9ABB6)}' +
      '.cd-seg button.on{background:var(--lg-a-soft,rgba(207,174,110,.15));border-color:var(--lg-a-edge,rgba(211,182,124,.45));color:var(--lg-a-text,#E3D0AB)}' +
      '.cd-seg button.on small{color:inherit;opacity:.85}' +
      '.cd-seg button:focus-visible,.cd-foot button:focus-visible,.cd-sh-x:focus-visible{outline:2px solid var(--lg-a,#CFAE6E);outline-offset:2px}' +
      '.cd-help{margin:8px 0 0;font-size:12.5px;line-height:1.45;color:var(--lg-sub,#A9ABB6);font-weight:500}' +
      '.cd-learn{color:var(--lg-a-text,#E3D0AB)}' +
      '.cd-foot{display:flex;justify-content:space-between;gap:8px;margin-top:18px;padding-top:14px;border-top:1px solid var(--lg-edge,rgba(255,255,255,.1))}' +
      '.cd-foot button{min-height:44px;padding:0 16px;border-radius:12px;border:1px solid var(--lg-edge,rgba(255,255,255,.12));background:var(--lg-ctl,rgba(255,255,255,.05));color:inherit;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer}' +
      '.cd-foot button[data-x]{background:var(--lg-a-grad,#CFAE6E);color:var(--lg-a-ink,#1A0E05);border-color:transparent}' +
      '@media (max-width:420px){.cd-bar{gap:8px}.cd-big{--cd-go-w:124px;--cd-num-w:100px}.cd{--cd-go-w:108px;--cd-num-w:96px}.cd-bar .cd-note{display:none}.cd-seg{grid-auto-flow:row}}';
    doc.head.appendChild(st);
  }

  function mount(P) {
    if (!P || !P.el || !P.metroKey) return null;
    css();
    var el = P.el, cfg = load(), dead = false;
    var main = el.querySelector('.pv-main');
    var dock = doc.createElement('div');
    dock.setAttribute('role', 'toolbar'); dock.setAttribute('aria-label', '클릭 · BPM');
    dock.innerHTML =
      '<span class="cd-grip" title="끌어서 옮기기" aria-hidden="true"></span>' +
      '<button type="button" class="cd-go" aria-pressed="false"><span class="cd-gi">' + SVG_PLAY + '</span><span class="cd-gt">클릭</span></button>' +
      '<div class="cd-cap" role="group" aria-label="BPM">' +
        '<button type="button" class="cd-st cd-dn" aria-label="BPM 1 내리기" title="BPM −1 (누르고 있으면 계속)">' + SVG_MINUS + '</button>' +
        '<button type="button" class="cd-num" aria-haspopup="true" aria-expanded="false"><span class="cd-nv"><b>—</b><small>BPM</small></span><span class="cd-beats" aria-hidden="true"></span><span class="cd-chev" aria-hidden="true">' + SVG_CHEV + '</span></button>' +
        '<button type="button" class="cd-st cd-up" aria-label="BPM 1 올리기" title="BPM +1 (누르고 있으면 계속)">' + SVG_PLUS + '</button>' +
      '</div>' +
      '<div class="cd-note" aria-live="polite"></div>' +
      '<button type="button" class="cd-set" aria-label="클릭 · BPM 컨트롤 설정" title="클릭 · BPM 컨트롤 설정">' + (I('sliders') || '⚙') + '</button>' +
      '<div class="cd-pop" role="group" aria-label="BPM 바꾸기" hidden>' +
        '<button type="button" class="cd-pb" data-d="-5" aria-label="BPM 5 내리기">−5</button><button type="button" class="cd-pb cd-pdn" aria-label="BPM 1 내리기">−1</button>' +
        '<span class="cd-pv" aria-live="polite">—</span>' +
        '<button type="button" class="cd-pb cd-pup" aria-label="BPM 1 올리기">+1</button><button type="button" class="cd-pb" data-d="5" aria-label="BPM 5 올리기">+5</button>' +
        '<button type="button" class="cd-pb cd-tx" data-p="reset">원래 BPM</button><button type="button" class="cd-pb cd-tx" data-p="save">이 곡에 저장</button>' +
        '<div class="cd-bar2" aria-hidden="true"><i></i></div>' +
      '</div>';
    function q(s) { return dock.querySelector(s); }
    var mini = doc.createElement('div'); mini.className = 'cd-mini'; mini.hidden = true; mini.innerHTML = '<b></b><small>BPM</small>'; el.appendChild(mini);
    var go = q('.cd-go'), gi = q('.cd-gi'), num = q('.cd-num'), numB = num.querySelector('.cd-nv b'), beatsEl = q('.cd-beats'), cap = q('.cd-cap'), nBeats = 0, dn = q('.cd-dn'), up = q('.cd-up'),
      note = q('.cd-note'), setBtn = q('.cd-set'), pop = q('.cd-pop'), pv = q('.cd-pv'), pbar = q('.cd-bar2 i');

    /* 악보로 터치가 새지 않게: 바 안의 모든 누름은 여기서 끝 (페이지 넘김 · 필기로 처리되지 않음) */
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'dblclick'].forEach(function (k) { dock.addEventListener(k, function (e) { e.stopPropagation(); }, { passive: true }); });

    /* ---------- 상태 ---------- */
    function state() { try { return P.metroState ? P.metroState() : null; } catch (e) { return null; } }
    function locked() { try { return P.metroLocked ? P.metroLocked() : false; } catch (e) { return false; } }
    function cur() { try { return P.curBpm ? P.curBpm() : null; } catch (e) { return null; } }
    function saved() { try { return P.savedBpm ? P.savedBpm() : null; } catch (e) { return null; } }
    function clickerName() { var rt = P.rt && P.rt(); var n = rt && rt.clicker || ''; return root.YNHon ? root.YNHon.say(n || '다른 사람') : (n || '다른 사람') + ' 님이'; }

    function sync() {
      if (dead) return;
      var st = state(), run = !!(st && st.running), b = cur(), sv = saved(), lk = locked(), chg = !!(b && sv && b !== sv);
      go.classList.toggle('on', run); go.setAttribute('aria-pressed', run ? 'true' : 'false');
      gi.innerHTML = run ? SVG_STOP : SVG_PLAY; q('.cd-gt').textContent = run ? '멈춤' : '클릭';
      go.setAttribute('aria-label', run ? '클릭 멈추기' : '클릭 시작'); go.title = (run ? '클릭 멈추기' : '클릭 시작') + ' (한 번 누르기)';
      go.disabled = lk;
      var nb = Math.max(1, Math.min(8, (st && st.num) || 4));
      if (nb !== nBeats) { nBeats = nb; beatsEl.innerHTML = new Array(nb + 1).join('<i></i>'); }
      if (!run) Array.prototype.forEach.call(beatsEl.children, function (x) { x.className = ''; });
      numB.textContent = b ? String(b) : '—'; pv.textContent = b ? String(b) : '—';
      num.classList.toggle('chg', chg);
      mini.firstChild.textContent = b ? String(b) : ''; var mh = mini.hidden; mini.hidden = !(b && viewNow() === 'bpm' && when()); if (mh && !mini.hidden) placeMini();
      num.title = cfg.bpm === 'lock' ? 'BPM 바꾸기 — 눌러서 열기' : (chg ? '바꾼 BPM — 길게 누르면 원래 BPM(' + sv + ')으로' : 'BPM');
      num.setAttribute('aria-label', (b ? b + ' BPM' : 'BPM') + (chg ? ', 원래 ' + sv : '') + (cfg.bpm === 'lock' ? ' — 눌러서 BPM 바꾸기' : ''));
      dn.disabled = up.disabled = lk; num.disabled = lk && cfg.bpm === 'lock';
      Array.prototype.forEach.call(pop.querySelectorAll('button'), function (x) { x.disabled = lk; });
      var rb = pop.querySelector('[data-p="reset"]'); if (rb) { rb.disabled = lk || !chg; rb.textContent = sv ? '원래 ' + sv : '원래 BPM'; }
      var sb = pop.querySelector('[data-p="save"]'); if (sb) sb.disabled = lk || !chg;
      note.textContent = lk ? clickerName() + ' 클릭 컨트롤 — 자동으로 따라감' : (chg ? '원래 ' + sv + ' BPM · 이번만 바뀜' : '');
      if (lk && !pop.hidden) closePop();
      hsync();
    }
    function beat(e) {
      if (dead) return;
      var i = e && e.beat >= 0 ? e.beat : 0, ds = beatsEl.children;
      for (var k = 0; k < ds.length; k++) ds[k].className = k === i ? (k === 0 ? 'on b0' : 'on') : '';
      go.classList.toggle('b0', i === 0);
      if (!mini.hidden) {
        mini.classList.toggle('b0', i === 0); mini.classList.add('hit');
        clearTimeout(beat.m); beat.m = setTimeout(function () { mini.classList.remove('hit', 'b0'); }, Math.min(130, Math.round(27000 / (cur() || 120))));      // 빠른 곡에서도 박 사이가 비어 보이게
      }
      clearTimeout(beat.t); beat.t = setTimeout(function () { go.classList.remove('b0'); }, 140);
    }

    /* ---------- 시작 / 멈춤: 한 번 누르면 바로 ---------- */
    go.addEventListener('click', function (e) {
      e.stopPropagation(); e.preventDefault();
      var r = P.metroKey('toggle');
      if (r === null) P.toast('클릭 도구를 불러오지 못했습니다.', true);
      else if (r && r.locked) P.toast(clickerName() + ' 클릭 컨트롤입니다.', true, 1600);
      sync();
    });

    /* ---------- BPM ---------- */
    function step(d) {
      var r = P.metroKey('bpm', d);
      if (r === null) P.toast('클릭 도구를 불러오지 못했습니다.', true);
      else if (r && r.locked) P.toast(clickerName() + ' 클릭 컨트롤이라 BPM 을 바꿀 수 없어요.', true, 1400);
      sync(); kick();
    }
    function hold(btn, d) {
      if (P.bpmHold) return P.bpmHold(btn, d, function () { sync(); kick(); });
      btn.addEventListener('click', function (e) { e.stopPropagation(); step(d); });
      return function () {};
    }
    var stops = [hold(dn, -1), hold(up, 1), hold(q('.cd-pdn'), -1), hold(q('.cd-pup'), 1)];
    function resetBpm() {
      var b = cur(), sv = saved(); if (!b || !sv || b === sv) return;
      step(sv - b); P.toast('원래 BPM ' + sv + ' 으로', false, 1000);
    }

    /* 잠금형: 숫자를 눌러야 열리고, 손을 떼고 3초 뒤 자동으로 닫힘 */
    var popT = 0;
    function kick() {
      if (pop.hidden) return;
      clearTimeout(popT); popT = setTimeout(closePop, CLOSE_MS);
      pbar.classList.remove('run'); void pbar.offsetWidth; pbar.classList.add('run');
    }
    function anchorPop() {
      pop.style.left = pop.style.right = ''; pop.classList.remove('down');
      pop.style.left = cap.offsetLeft + 'px';
      var r = pop.getBoundingClientRect(), vw = root.innerWidth || 0, er = el.getBoundingClientRect();
      if (r.right > vw - 8) pop.style.left = Math.max(8 - dock.getBoundingClientRect().left, cap.offsetLeft - (r.right - (vw - 8))) + 'px';   // 화면 밖으로 나가지 않게
      r = pop.getBoundingClientRect();
      if (r.left < 8) pop.style.left = (cap.offsetLeft + (8 - r.left)) + 'px';
      if (r.top < er.top + 8) pop.classList.add('down');                          // 위쪽에 둔 떠 있는 버튼 — 창을 아래로
    }
    function openPop() { if (locked()) { P.toast(clickerName() + ' 클릭 컨트롤입니다.', true, 1400); return; } pop.hidden = false; anchorPop(); num.setAttribute('aria-expanded', 'true'); sync(); kick(); }
    function closePop() { clearTimeout(popT); pop.hidden = true; num.setAttribute('aria-expanded', 'false'); pbar.classList.remove('run'); }
    var pressT = 0, longed = false;
    num.addEventListener('pointerdown', function () {
      longed = false; clearTimeout(pressT);
      if (cfg.bpm === 'show') pressT = setTimeout(function () { longed = true; resetBpm(); }, 650);     // 항상 표시형: 길게 누르면 원래 BPM
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) { num.addEventListener(k, function () { clearTimeout(pressT); }); });
    num.addEventListener('click', function (e) {
      e.stopPropagation(); e.preventDefault();
      if (longed) { longed = false; return; }
      if (cfg.bpm === 'lock') { if (pop.hidden) openPop(); else closePop(); }
    });
    pop.addEventListener('click', function (e) {
      e.stopPropagation();
      var b = e.target.closest ? e.target.closest('button') : null; if (!b || b.disabled) return;
      if (b.dataset.d) step(+b.dataset.d);
      else if (b.dataset.p === 'reset') { resetBpm(); kick(); }
      else if (b.dataset.p === 'save') {
        var ok = P.saveBpm ? P.saveBpm() : false;
        P.toast(ok !== false ? '이 곡의 BPM 으로 저장했어요' : '저장하지 못했어요', ok === false, 1400);
        setTimeout(sync, 60); kick();
      }
    });
    pop.addEventListener('pointerdown', kick);

    /* ---------- 상단 바 모드: 위 막대 클릭 단추 옆 −/+ (항상 표시형일 때만) ---------- */
    var hb = el.querySelector('.pv-top .pv-metbtn'), hdn = null, hup = null, hstops = [];
    function hsync() {
      var want = cfg.pos === 'top' && cfg.bpm === 'show' && !!hb;
      if (want && !hdn) {
        hdn = doc.createElement('button'); hup = doc.createElement('button');
        hdn.type = hup.type = 'button'; hdn.className = 'pv-b cd-hst'; hup.className = 'pv-b cd-hst';
        hdn.textContent = '−'; hup.textContent = '+'; hdn.setAttribute('aria-label', 'BPM 1 내리기'); hup.setAttribute('aria-label', 'BPM 1 올리기');
        hb.parentNode.insertBefore(hdn, hb); hb.parentNode.insertBefore(hup, hb.nextSibling);
        hstops = [hold(hdn, -1), hold(hup, 1)];
      }
      if (hdn) { hdn.hidden = hup.hidden = !want; hdn.style.display = hup.style.display = want ? '' : 'none'; hdn.disabled = hup.disabled = locked(); }   // 위 막대 단추 규칙이 [hidden] 을 이기므로 직접 숨김
    }

    /* ---------- 보이기 · 위치 ---------- */
    /* 켜기 · 끄기 — 전체 화면 위 메뉴의 「클릭」 · ⋯ 메뉴의 「클릭 바 숨기기 / 보이기」 (전체 화면 클릭 창과 같은 기억 'yn.pv.fsmc.off') */
    var OFF_KEY = 'yn.pv.fsmc.off';
    function isOff() { try { return root.localStorage.getItem(OFF_KEY) === '1'; } catch (e) { return false; } }
    /* 2027-01-01 — 세 가지로: 전부 / BPM 숫자만 / 안 보임. 예전 기억(꺼 둠)은 「안 보임」으로 이어짐 */
    function viewNow() { return cfg.view === 'full' && isOff() ? 'none' : cfg.view; }
    function setView(v) {
      cfg.view = v; save(cfg); try { root.localStorage.setItem(OFF_KEY, v === 'full' ? '0' : '1'); } catch (e) { /* 이번 화면만 */ }
      place(); if (P.fsmcSync) P.fsmcSync(); paintToggles();
    }
    var VIEWS = { full: '클릭', bpm: 'BPM만', none: '숨김' };
    function cycleView() {
      var v = { full: 'bpm', bpm: 'none', none: 'full' }[viewNow()]; setView(v);
      P.toast(v === 'bpm' ? 'BPM 숫자만 작게 보여요' : v === 'none' ? '클릭 창을 숨겼어요 — 한 번 더 누르면 다시 보여요' : '클릭 창을 켰어요', false, 1800);
    }
    function visible() { return cfg.pos !== 'top' && viewNow() === 'full' && when(); }
    function when() {
      return cfg.show === 'always' || inWorship();
    }
    function inWorship() {
      try { return !!(P.worship && P.worship()) || !!(P.fullscreen && P.fullscreen()); } catch (e) { return false; }
    }
    /* ---------- 떠 있는 버튼: 끌어서 옮기기 — 자리는 화면 크기에 대한 비율로 이 기기에 기억 ---------- */
    var POS_KEY = 'yn.cdock.pos', dg = null;
    function savedPos() { try { var p = JSON.parse(root.localStorage.getItem(POS_KEY) || 'null'); if (p && isFinite(p.x) && isFinite(p.y)) return p; } catch (e) { /* 처음 */ } return null; }
    function bounds() {
      var r = el.getBoundingClientRect(), top = el.querySelector('.pv-top'), tb = top && top.offsetHeight && getComputedStyle(top).display !== 'none' ? top.getBoundingClientRect().bottom - r.top : 0;
      return { r: r, minY: Math.max(8, tb + 8), w: Math.max(0, r.width - dock.offsetWidth - 16), h: Math.max(0, r.height - dock.offsetHeight - 8) };
    }
    function setXY(x, y) {
      var B = bounds(); x = Math.min(B.w, Math.max(0, x)); y = Math.min(B.h, Math.max(B.minY, y));
      dock.style.left = (8 + x) + 'px'; dock.style.top = y + 'px'; dock.style.right = 'auto'; dock.style.bottom = 'auto';
    }
    function clearXY() { dock.style.left = dock.style.top = dock.style.right = dock.style.bottom = ''; }
    function placeFloat() {
      if (cfg.pos !== 'float' || dock.hidden) { clearXY(); return; }
      var p = savedPos(); if (!p) { clearXY(); return; }
      var B = bounds(); setXY(p.x * B.w, B.minY + p.y * Math.max(0, B.h - B.minY));
    }
    function savePos() {
      var B = bounds(), x = parseFloat(dock.style.left) - 8, y = parseFloat(dock.style.top);
      try { root.localStorage.setItem(POS_KEY, JSON.stringify({ x: B.w ? +(x / B.w).toFixed(4) : 1, y: B.h > B.minY ? +((y - B.minY) / (B.h - B.minY)).toFixed(4) : 1 })); } catch (e) { /* 저장이 막혀도 이번 화면에서는 그대로 */ }
    }
    dock.addEventListener('pointerdown', function (e) {
      if (cfg.pos !== 'float' || (e.target.closest && e.target.closest('button,.cd-pop'))) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault(); closePop();
      var b = dock.getBoundingClientRect(), r = el.getBoundingClientRect();
      dg = { id: e.pointerId, dx: e.clientX - b.left, dy: e.clientY - b.top, r: r };
      setXY(b.left - r.left - 8, b.top - r.top);
      try { dock.setPointerCapture(e.pointerId); } catch (x) { /* 캡처 없이도 움직임 */ }
      dock.classList.add('drag');
    });
    dock.addEventListener('pointermove', function (e) {
      if (!dg || e.pointerId !== dg.id) return; e.preventDefault();
      setXY(e.clientX - dg.r.left - dg.dx - 8, e.clientY - dg.r.top - dg.dy);
    });
    function endDrag(e) { if (!dg || (e && e.pointerId !== dg.id)) return; dg = null; dock.classList.remove('drag'); savePos(); }
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (k) { dock.addEventListener(k, endDrag); });
    function paintSize() {
      mini.style.fontSize = cfg.size + 'px'; if (!back) return;
      var pvw = back.querySelector('.cd-szbox .cd-mini'), rg = back.querySelector('.cd-size input'); if (!pvw || !rg) return;
      pvw.style.fontSize = cfg.size + 'px'; pvw.firstChild.textContent = String(cur() || 120); if (+rg.value !== cfg.size) rg.value = cfg.size;
    }
    /** BPM 숫자만 — 악보 칸의 구석에 (위 막대 · 패널을 피해서) */
    function placeMini() {
      if (dead || mini.hidden) return;
      var st = el.querySelector('.pv-stage') || main || el, r = st.getBoundingClientRect(), e = el.getBoundingClientRect(), sb = Math.max(0, st.offsetWidth - st.clientWidth), s = mini.style, n = function (v) { return Math.max(0, Math.round(v)) + 8 + 'px'; };
      s.left = s.right = s.top = s.bottom = '';
      if (cfg.at.charAt(1) === 'l') s.left = 'calc(' + n(r.left - e.left) + ' + env(safe-area-inset-left,0px))'; else s.right = 'calc(' + n(e.right - r.right + sb) + ' + env(safe-area-inset-right,0px))';
      if (cfg.at.charAt(0) === 't') s.top = r.top - e.top > 20 ? n(r.top - e.top) : 'calc(8px + env(safe-area-inset-top,0px))'; else s.bottom = e.bottom - r.bottom > 20 ? n(e.bottom - r.bottom) : 'calc(8px + env(safe-area-inset-bottom,0px))';
    }
    var ro = null; if (root.ResizeObserver && el.querySelector('.pv-stage')) { ro = new root.ResizeObserver(function () { requestAnimationFrame(placeMini); }); ro.observe(el.querySelector('.pv-stage')); }
    function onResize() { if (dead) return; requestAnimationFrame(placeMini); if (cfg.pos === 'float') requestAnimationFrame(placeFloat); }
    root.addEventListener('resize', onResize);

    function place() {
      if (dead) return;
      var vis = visible(), hand = 'right'; try { hand = P.hand ? P.hand() : 'right'; } catch (e) { /* 기본 */ }
      dock.className = 'cd ' + (cfg.pos === 'float' ? 'cd-float ' + (hand === 'left' ? 'l' : 'r') : 'cd-bar') + (cfg.big ? ' cd-big' : '') + (cfg.bpm === 'lock' ? ' cd-lockbpm' : ' cd-showbpm');
      dn.hidden = up.hidden = cfg.bpm === 'lock';
      if (cfg.bpm !== 'lock') closePop();
      if (cfg.pos === 'float') { if (dock.parentNode !== el || dock.nextSibling) el.appendChild(dock); }
      else if (main && main.parentNode === el) { if (dock.previousSibling !== main) el.insertBefore(dock, main.nextSibling); }
      else if (dock.parentNode !== el) el.appendChild(dock);
      dock.hidden = !vis; if (!vis) closePop();
      el.classList.toggle('pv-cdock', vis); el.classList.toggle('pv-cdbar', vis && cfg.pos === 'bar');
      el.classList.toggle('pv-clickmin', viewNow() !== 'full' && inWorship());
      if (cfg.pos === 'top' && P.fsmcSync) P.fsmcSync();                                 // 「위 막대」로 막 바꿨을 때 전체 화면 둥근 클릭 창의 자리를 다시 잡음 (화면 밖으로 나가던 것)
      paintSize(); sync(); placeFloat(); placeMini(); if (typeof paintToggles === 'function') paintToggles();
    }

    /* ---------- 곡이 바뀌면 클릭 멈춤 (선택) ---------- */
    var lastSong = P.songIdx ? P.songIdx() : -1;
    P.on('song', function () {
      var i = P.songIdx ? P.songIdx() : -1; if (i === lastSong) { sync(); return; }
      var prev = lastSong; lastSong = i; sync();
      if (!cfg.auto || prev < 0 || i < 0 || dead) return;
      var st = state(); if (!st || !st.running || locked()) return;
      var r = P.metroKey('toggle');
      if (r && r.ok !== false) P.toast('곡이 바뀌어 클릭을 멈췄어요 — 다음 곡 BPM 준비됨', false, 1800);
      sync();
    });

    /* ---------- 키보드 · 페달 ---------- */
    var learning = false, padT = 0;
    function onKey(e) {
      if (dead || !doc.body.contains(el)) return;
      if (learning) {
        e.preventDefault(); e.stopPropagation();
        if (keyOf(e) === 'Escape') { learning = false; paintSheet(); return; }
        var k = { k: keyOf(e), c: e.code || '' }, pp = pagePedal();
        if (pp && (sameKey(pp.n, e) || sameKey(pp.p, e))) { P.toast('이 키는 페이지 넘김 페달에 쓰고 있어요 — 다른 페달을 눌러 주세요', true, 2400); return; }
        if (!pp && /^(ArrowRight|ArrowLeft|PageDown|PageUp)$/.test(keyOf(e))) { P.toast('이 키는 페이지 넘김에 쓰여요 — 다른 페달을 눌러 주세요', true, 2400); return; }
        cfg.pkey = k; save(cfg); learning = false; paintSheet(); P.toast('클릭 페달: ' + keyName(k) + ' — 누르면 클릭 시작 / 멈춤', false, 2200); return;
      }
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (cfg.pkey && sameKey(cfg.pkey, e)) {
        e.preventDefault(); e.stopPropagation();
        if (e.repeat || Date.now() - padT < 300) return; padT = Date.now();
        var r = P.metroKey('toggle'); if (r && r.locked) P.toast(clickerName() + ' 클릭 컨트롤입니다.', true, 1400); sync(); return;
      }
      var nk = keyOf(e);
      if (!cfg.keys && (nk === ' ' || nk === 'ArrowUp' || nk === 'ArrowDown')) {
        var pp2 = pagePedal(); if (pp2 && (sameKey(pp2.n, e) || sameKey(pp2.p, e))) return;      // 페이지 넘김 페달은 그대로
        e.preventDefault(); e.stopPropagation();
      }
    }
    root.addEventListener('keydown', onKey, true);

    /* ---------- 설정 창 ---------- */
    var back = null;
    function seg(name, opts) {
      return '<div class="cd-seg" data-g="' + name + '">' + opts.map(function (o) { return '<button type="button" data-v="' + o[0] + '">' + h(o[1]) + (o[2] ? '<small>' + h(o[2]) + '</small>' : '') + '</button>'; }).join('') + '</div>';
    }
    function paintSheet() {
      if (!back) return;
      var vw = viewNow(), vals = { view: vw, at: cfg.at, pos: cfg.pos, show: cfg.show, big: cfg.big ? '1' : '0', bpm: cfg.bpm, auto: cfg.auto ? '1' : '0', keys: cfg.keys ? '1' : '0' };
      Array.prototype.forEach.call(back.querySelectorAll('.cd-seg[data-g]'), function (g) {
        Array.prototype.forEach.call(g.querySelectorAll('button[data-v]'), function (b) { var on = vals[g.dataset.g] === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      });
      var fo = back.querySelector('.cd-floatopt'); if (fo) fo.style.display = cfg.pos === 'float' ? '' : 'none';
      Array.prototype.forEach.call(back.querySelectorAll('[data-row="at"]'), function (x) { x.style.display = vw === 'bpm' ? '' : 'none'; }); paintSize();
      Array.prototype.forEach.call(back.querySelectorAll('[data-row="full"]'), function (x) { x.style.display = vw === 'full' ? '' : 'none'; });      // 컨트롤이 없을 때 쓸모없는 항목은 숨김
      var showRow = back.querySelector('[data-row="show"]'); if (showRow) { showRow.style.display = vw === 'none' ? 'none' : ''; showRow.style.opacity = vw === 'full' && cfg.pos === 'top' ? '.45' : ''; }
      var nh = back.querySelector('.cd-nonehelp'); if (nh) nh.style.display = vw === 'full' ? 'none' : '';
      var pk = back.querySelector('.cd-pk'); if (pk) { pk.textContent = learning ? '지금 페달(또는 키)을 한 번 누르세요… (Esc 취소)' : '지금: ' + keyName(cfg.pkey); pk.classList.toggle('cd-learn', learning); }
    }
    function openSheet() {
      closePop();
      if (back) { paintSheet(); return; }
      back = doc.createElement('div'); back.className = 'cd-back';
      back.innerHTML =
        '<div class="cd-sheet" role="dialog" aria-modal="true" aria-label="클릭 · BPM 컨트롤 설정">' +
          '<div class="cd-sh-h"><b>클릭 · BPM 컨트롤</b><button type="button" class="cd-sh-x" data-x="1" aria-label="닫기">' + SVG_X + '</button></div>' +
          '<p class="cd-sh-sub">이 기기에만 저장돼요. 팀 클릭 동기화는 그대로예요.</p>' +
          '<div class="cd-row"><h6>예배 모드 · 전체 화면에서</h6>' + seg('view', [['full', '클릭 창', '시작 · 멈춤 · BPM'], ['bpm', 'BPM 숫자만', '구석에 작게'], ['none', '안 보이기', '악보만']]) +
            '<p class="cd-help cd-nonehelp">클릭 소리와 팀 동기화는 그대로예요. 다시 켜려면 ⋯ 메뉴의 「클릭 창」이나 전체 화면 위 메뉴를 누르세요.</p></div>' +
          '<div class="cd-row" data-row="at"><h6>BPM 숫자 크기</h6><div class="cd-size"><span>작게</span><input type="range" min="' + SZ_MIN + '" max="' + SZ_MAX + '" step="1" aria-label="BPM 숫자 크기"><span>크게</span></div><div class="cd-szbox" aria-hidden="true"><span class="cd-mini"><b></b><small>BPM</small></span></div></div>' +
          '<div class="cd-row" data-row="at"><h6>BPM 숫자 자리</h6>' + seg('at', [['tl', '왼쪽 위'], ['tr', '오른쪽 위'], ['bl', '왼쪽 아래'], ['br', '오른쪽 아래']]) + '</div>' +
          '<div class="cd-row" data-row="full"><h6>컨트롤 위치</h6>' + seg('pos', [['bar', '아래 바', '악보와 안 겹침'], ['float', '떠 있는 버튼', '악보 크기 그대로'], ['top', '위 막대', '클릭 단추만']]) + '<div class="cd-floatopt"><p class="cd-help">떠 있는 버튼은 왼쪽 손잡이(점 무늬)를 끌어 원하는 곳에 둘 수 있어요. 자리는 이 기기에 기억돼요.</p><div class="cd-seg" style="margin-top:6px"><button type="button" data-k="repos">자리 처음으로 (오른쪽 아래)</button></div></div>' +
          '</div>' +
          '<div class="cd-row" data-row="show"><h6>보이는 때</h6>' + seg('show', [['worship', '예배 모드일 때', '전체 화면 포함'], ['always', '항상']]) + '</div>' +
          '<div class="cd-row" data-row="full"><h6>클릭 버튼 크기</h6>' + seg('big', [['1', '크게', '예배 중 실수 방지'], ['0', '보통']]) + '</div>' +
          '<div class="cd-row" data-row="full"><h6>BPM 바꾸는 방법</h6>' + seg('bpm', [['lock', '숫자를 눌러서', '3초 뒤 저절로 닫힘'], ['show', '−/+ 늘 보이게', '숫자를 길게 누르면 원래대로']]) + '</div>' +
          '<div class="cd-row"><h6>다음 곡으로 넘어가면</h6>' + seg('auto', [['0', '클릭 계속', '다음 곡 BPM 으로'], ['1', '클릭 멈춤', '다음 곡 BPM 만 맞춰 둠']]) +
            '<p class="cd-help">메들리처럼 곡이 이어지면 「클릭 계속」이 안전해요.</p></div>' +
          '<div class="cd-row"><h6>키보드 · 페달</h6>' + seg('keys', [['1', '단축키 쓰기', 'Space 클릭, ↑↓ BPM'], ['0', '단축키 끄기']]) +
            '<div class="cd-seg" style="margin-top:6px"><button type="button" data-k="learn">클릭 페달 맞추기</button><button type="button" data-k="clear">클릭 페달 지우기</button></div>' +
            '<p class="cd-help cd-pk"></p><p class="cd-help">블루투스 페달의 남는 버튼 하나를 「클릭 시작 / 멈춤」으로 쓸 수 있어요. 페이지 넘김 페달 키와는 겹치지 않게 맞춰 주세요.</p></div>' +
          '<div class="cd-foot"><button type="button" data-k="def">기본값으로</button><button type="button" data-x="1">닫기</button></div>' +
        '</div>';
      ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown'].forEach(function (k) { back.addEventListener(k, function (e) { e.stopPropagation(); }, { passive: true }); });
      back.addEventListener('click', function (e) {
        e.stopPropagation();
        if (e.target === back) { closeSheet(); return; }
        var b = e.target.closest ? e.target.closest('button') : null; if (!b) return;
        if (b.dataset.x) { closeSheet(); return; }
        var g = b.parentNode && b.parentNode.dataset ? b.parentNode.dataset.g : '';
        if (g && b.dataset.v != null) {
          var v = b.dataset.v;
          if (g === 'view') { setView(v); paintSheet(); return; }
          if (g === 'big' || g === 'auto' || g === 'keys') cfg[g] = v === '1'; else cfg[g] = v;
          save(cfg); place(); paintSheet(); return;
        }
        if (b.dataset.k === 'repos') { try { root.localStorage.removeItem(POS_KEY); } catch (x) { /* 없음 */ } placeFloat(); P.toast('떠 있는 버튼을 오른쪽 아래로 옮겼어요', false, 1400); return; }
        if (b.dataset.k === 'learn') { learning = true; paintSheet(); }
        else if (b.dataset.k === 'clear') { cfg.pkey = null; learning = false; save(cfg); paintSheet(); }
        else if (b.dataset.k === 'def') { var pk = cfg.pkey; cfg = load(); for (var k in DEF) cfg[k] = DEF[k]; cfg.pkey = pk; setView(DEF.view); paintSheet(); P.toast('기본값으로 되돌렸어요 (클릭 페달은 그대로)', false, 1600); }
      });
      var rg = back.querySelector('.cd-size input');
      rg.addEventListener('input', function () { cfg.size = +rg.value; paintSize(); });
      rg.addEventListener('change', function () { cfg.size = +rg.value; save(cfg); paintSize(); });
      rg.addEventListener('keydown', function (e) { e.stopPropagation(); });
      el.appendChild(back); paintSheet();
      var x = back.querySelector('.cd-sh-x'); try { x.focus({ preventScroll: true }); } catch (e) { /* 초점은 덤 */ }
    }
    function closeSheet() { learning = false; if (back && back.parentNode) back.parentNode.removeChild(back); back = null; }
    setBtn.addEventListener('click', function (e) { e.stopPropagation(); openSheet(); });

    /* 「⋯ 더 보기」 · 메뉴 서랍에도 설정 단추 (상단 바 모드에서도 열 수 있게) */
    var acts = el.querySelector('.pv-acts'), actBtn = null, offBtn = null;
    if (acts) {
      actBtn = doc.createElement('button'); actBtn.type = 'button'; actBtn.className = 'pv-b cd-actbtn';
      actBtn.title = '클릭 · BPM 컨트롤 (위치 · 크기 · 잠금 · 페달)'; actBtn.setAttribute('aria-label', '클릭 · BPM 컨트롤 설정');
      actBtn.innerHTML = I('metronome') + '<span class="pv-mt">클릭 · BPM 컨트롤 설정</span>';
      actBtn.addEventListener('click', function (e) { e.stopPropagation(); openSheet(); });
      var ws = acts.querySelector('.pv-pedalbtn'); acts.insertBefore(actBtn, ws ? ws.nextSibling : null);
      offBtn = doc.createElement('button'); offBtn.type = 'button'; offBtn.className = 'pv-b cd-offbtn';
      offBtn.innerHTML = I('metronome') + '<span class="pv-mt"></span>';
      offBtn.addEventListener('click', function (e) { e.stopPropagation(); cycleView(); });
      acts.insertBefore(offBtn, actBtn.nextSibling);
    }
    /* 전체 화면 위 메뉴: 「클릭」을 누를 때마다 클릭 창 → BPM만 → 숨김 (practice.js 가 P.clickDock.cycle 을 부름), 옆에 ⚙ 클릭 설정 — 위 막대 모드에서도 설정으로 돌아갈 수 있게 */
    var fsmcBtn = el.querySelector('.pv-fsbar .pv-fsmcbtn'), fsSet = null;
    if (fsmcBtn) {
      fsSet = doc.createElement('button'); fsSet.type = 'button'; fsSet.className = 'pv-b cd-fsset';
      fsSet.title = '클릭 · BPM 컨트롤 설정'; fsSet.setAttribute('aria-label', '클릭 · BPM 컨트롤 설정');
      fsSet.innerHTML = I('sliders') || '⚙';                       // 아이콘만 — 전체 화면 위 메뉴가 넘치지 않게 (이름은 title · aria-label)
      fsSet.addEventListener('click', function (e) { e.stopPropagation(); openSheet(); });
      fsmcBtn.parentNode.insertBefore(fsSet, fsmcBtn.nextSibling);
    }
    function paintToggles() {
      var v = viewNow();
      if (offBtn) {
        offBtn.querySelector('.pv-mt').textContent = '예배 화면 클릭 창: ' + { full: '보임', bpm: 'BPM 숫자만', none: '숨김' }[v];
        offBtn.title = '누를 때마다 — 클릭 창 → BPM 숫자만 → 숨김'; offBtn.setAttribute('aria-pressed', v === 'none' ? 'false' : 'true');
      }
      if (fsmcBtn) {
        fsmcBtn.innerHTML = I('metronome') + ' ' + VIEWS[v]; fsmcBtn.setAttribute('aria-pressed', v === 'none' ? 'false' : 'true');
        fsmcBtn.title = '클릭 창 → BPM 숫자만 → 숨김'; fsmcBtn.setAttribute('aria-label', '클릭 창: ' + { full: '보임', bpm: 'BPM 숫자만', none: '숨김' }[v] + ' — 눌러서 바꾸기');
      }
    }

    /* ---------- 연결 ---------- */
    var api = { el: dock, sync: sync, beat: beat, destroy: destroy };
    var unreg = null, poll = 0;
    if (P.metroWidget) unreg = P.metroWidget(api); else poll = setInterval(sync, 500);       // 예전 패널 파일이 캐시에 남아 있어도 동작
    ['worship', 'fs', 'layout'].forEach(function (n) { P.on(n, function () { setTimeout(place, 0); }); });
    P.on('clickview', function () { place(); });                                         // 전체 화면 둥근 클릭 창의 × 로 끔
    ['clicker', 'conn', 'leader', 'followm', 'manual', 'cfg', 'bpmview', 'metro'].forEach(function (n) { P.on(n, function () { setTimeout(sync, 0); }); });
    function destroy() {
      if (dead) return; dead = true;
      clearTimeout(popT); clearInterval(poll); stops.concat(hstops).forEach(function (f) { try { f && f(); } catch (e) { /* 무시 */ } });
      if (unreg) try { unreg(); } catch (e) { /* 무시 */ }
      root.removeEventListener('keydown', onKey, true); root.removeEventListener('resize', onResize); closeSheet();
      if (ro) ro.disconnect(); if (mini.parentNode) mini.parentNode.removeChild(mini);
      if (dock.parentNode) dock.parentNode.removeChild(dock);
      if (hdn && hdn.parentNode) hdn.parentNode.removeChild(hdn); if (hup && hup.parentNode) hup.parentNode.removeChild(hup);
      el.classList.remove('pv-cdock', 'pv-cdbar', 'pv-clickmin');
      if (fsSet && fsSet.parentNode) fsSet.parentNode.removeChild(fsSet); if (offBtn && offBtn.parentNode) offBtn.parentNode.removeChild(offBtn);
    }
    P.on('close', destroy);
    P.clickDock = { open: openSheet, cycle: cycleView, view: viewNow, config: function () { return JSON.parse(JSON.stringify(cfg)); } };
    place();
    return api;
  }

  root.YNClickDock = { mount: mount, load: load, DEF: DEF };
}(typeof window !== 'undefined' ? window : this));
