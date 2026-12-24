/**
 * 찬양방송팀 허브 — 오프라인 일꾼 (church-app public/sw.js 의 오프라인 부분을 허브에 맞게 옮김).
 *
 * 인터넷이 끊겨도 예배 화면(콘티 · 라이브 악보)이 열리도록 화면 파일 · 페이지 · 악보 · 사진을 보관합니다.
 *   · 화면 파일(js/css/이미지/음원 큐) : 늘 서버에서 새로 받고, 못 받을 때만 보관해 둔 것을 씁니다 (?v= 가 달라도 같은 파일로 봄)
 *   · 페이지 : 허용한 화면(콘티 · 라이브 악보 · 홈 …)만, 열어 볼 때마다 새로 받고 못 받을 때 보관본을 보여 줍니다 (주소 전체가 열쇠)
 *   · 악보(/sheet/<id>) : 한 번 받으면 기기에 두고 바로 보여 줍니다 (Range 요청 · 같은 악보 동시 요청은 하나로)
 *   · 사진(/photo/<id>) : 한 번 받은 것은 기기에 두고 먼저 보여 줍니다
 *   · 미리 받기는 「오프라인 저장」 을 눌렀을 때만 (public/js/offline.js) — 저장한 예배 목록은 META 에 있고, 그 화면 · 악보는 보관함이 차도 밀려나지 않습니다
 *   · 저장한 화면은 인터넷이 느릴 때 5초, 끊겼을 때는 바로 보관본으로 엽니다. 보관본이 없는 화면은 "저장해 둔 예배" 목록을 보여 줍니다
 *   · 로그아웃(/logout)을 열면 보관해 둔 페이지 · 사진은 지웁니다 (개인 정보가 남지 않게)
 *   · 서버 호출(/api) · 녹음(/audio) · 실시간(/socket.io) 은 손대지 않습니다 (필기 · 콘티의 기기 보관은 offline.js)
 */
var VER = 'v1';
var SHELL = 'ph-shell-' + VER, PAGES = 'ph-pages-v1', SHEETS = 'ph-sheets-v1', PHOTOS = 'ph-photos-v1', META = 'ph-meta-v1', META_KEY = '/__off/saved.json', PKG = 'ph-pkg-v1';
var KEEP = [SHELL, PAGES, SHEETS, PHOTOS, META, PKG];
var PAGES_MAX = 80, PHOTOS_MAX = 150;
/** 교회 앱 안(/praise/…)에서 돌 때는 범위의 앞머리를 떼고 PAGE_OK 로 봅니다 (따로 돌 때는 빈 값) */
var BASE = ''; try { BASE = new URL(self.registration.scope).pathname.replace(/\/$/, ''); } catch (e) {}
function rel(p) { return BASE && p.indexOf(BASE) === 0 ? (p.slice(BASE.length) || '/') : p; }

/** 보관한 페이지의 열쇠 — 콘티 · 라이브 악보 · 방송팀 화면은 team · date · event 만 열쇠로 씁니다.
 *  (&sheet= · &page= · &back= 같은 값이 붙은 링크도 같은 예배 화면이므로 보관본이 열리게. public/js/offline.js 의 pageKey 와 같은 규칙) */
function pageKey(href) {
  try {
    var u = new URL(href), r = rel(u.pathname);
    if (r === '/') return u.origin + u.pathname;                                     // 홈은 하나뿐
    if (!/^\/(conti(\/(practice|stage))?|practice-conti)$/.test(r)) return u.href;
    var t = u.searchParams.get('team'), ev = u.searchParams.get('event'), d = u.searchParams.get('date'), pd = u.searchParams.get('pd'), q = [];
    if (t) q.push('team=' + encodeURIComponent(t));
    if (r === '/practice-conti') { if (pd) q.push('pd=' + encodeURIComponent(pd)); return u.origin + u.pathname + (q.length ? '?' + q.join('&') : ''); }
    if (ev) q.push('event=' + encodeURIComponent(ev)); else if (d) q.push('date=' + encodeURIComponent(d));
    return u.origin + u.pathname + (q.length ? '?' + q.join('&') : '');
  } catch (e) { return href; }
}
/** 「오프라인 저장」 한 예배 목록 — [{ team, date, event, label, conti, live, prac, pages:[열쇠], sheets:['/sheet/…'], at }] */
function saved() {
  return caches.open(META).then(function (c) { return c.match(META_KEY); }).then(function (r) { return r ? r.json() : null; }).then(function (d) { return (d && d.items) || []; }).catch(function () { return []; });
}
function today() { var d = new Date(), z = function (n) { return ('0' + n).slice(-2); }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); }
/** 다가오는 예배부터 · 지난 것은 뒤로 */
function soonFirst(items) {
  var t = today();
  return items.slice().sort(function (a, b) { var x = a.date < t, y = b.date < t; return x !== y ? (x ? 1 : -1) : x ? (a.date < b.date ? 1 : -1) : (a.date < b.date ? -1 : 1); });
}
/** 서버에 닿지 못할 때 보여 줄 보관본. 날짜가 없는 주소(콘티 메뉴 · 연습 메뉴 · 시작 화면)는 저장해 둔 다가오는 예배 → 마지막으로 본 화면 순서.
 *  날짜가 있는 주소는 바로 그 화면만 — 다른 날짜를 대신 보여 주면 헷갈리므로 없으면 null (저장해 둔 예배 목록이 나옴) */
function offlineHit(cache, href) {
  var u = new URL(href), r = rel(u.pathname), team = u.searchParams.get('team'), key = pageKey(href);
  var loose = (r === '/conti' && !u.searchParams.get('date') && !u.searchParams.get('event')) || (r === '/practice-conti' && !u.searchParams.get('pd'));
  var bySaved = function (field) {
    return saved().then(function (items) {
      var it = soonFirst(items.filter(function (x) { return x[field] && (!team || !x.team || x.team === team); }))[0];
      return it ? cache.match(pageKey(new URL(it[field], u.origin).href)) : null;
    });
  };
  var sameScreen = function () {                                                                                // 같은 화면 중 가장 최근에 본 것 (라이브 악보 · 날짜 있는 콘티는 제외)
    return cache.keys().then(function (ks) { var hit = ks.filter(function (k) { return new URL(k.url).pathname === u.pathname; }).pop(); return hit ? cache.match(hit) : null; });
  };
  if (loose) return bySaved(r === '/conti' ? 'conti' : 'prac').then(function (h) { return h || cache.match(key); }).then(function (h) { return h || sameScreen(); });
  return cache.match(key).then(function (h) {
    if (h) return h;
    if (r === '/') return bySaved('conti');
    return /^\/(schedule|library|notices|roster)$/.test(r) ? sameScreen() : null;
  });
}
/** 다른 주소로 넘어온 답(redirected)을 그대로 돌려주면 브라우저가 화면을 열지 않음 — 새 답으로 옮겨 담음 */
function plain(res) {
  if (!res || !res.redirected) return Promise.resolve(res);
  return res.blob().then(function (b) { return new Response(b, { status: 200, headers: { 'Content-Type': res.headers.get('Content-Type') || 'text/html; charset=utf-8' } }); });
}

/** 보관할 수 있는 페이지 — 로그인 · 관리자 · 업로드/저장 같은 것은 제외 */
var PAGE_OK = /^\/($|conti(\/(practice|stage))?$|practice-conti$|schedule(\/.*)?$|library(\/.*)?$|notices(\/.*)?$|events(\/.*)?$|roster(\/.*)?$|equipment(\/.*)?$|b\/[A-Za-z0-9_-]+(\/(conti|schedule|stage))?$)/;

self.addEventListener('install', function (e) { e.waitUntil(self.skipWaiting()); });
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return KEEP.indexOf(k) < 0 && /^(ph|yn)-/.test(k); }).map(function (k) { return caches.delete(k); })); })
      .catch(function () {}).then(function () { return self.clients.claim(); })
  );
});

function h(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
/** 보관본이 없는 화면 — 저장해 둔 예배를 골라 열 수 있게 */
function offlinePage() {
  return saved().then(function (items) {
    var list = soonFirst(items).map(function (x) {
      return '<li><b>' + h(x.label || x.date) + '</b><span><a class="p" href="' + h(x.live) + '">라이브 악보</a><a href="' + h(x.conti) + '">콘티</a>' + (x.prac ? '<a href="' + h(x.prac) + '">연습</a>' : '') + '</span></li>';
    }).join('');
    return new Response(
      '<!doctype html><html lang="ko"><meta charset="utf-8"><title>인터넷 없음</title>' +
      '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#0F1A16">' +
      '<style>body{margin:0;font-family:Pretendard,-apple-system,"Apple SD Gothic Neo","Segoe UI",sans-serif;background:#F2F1EE;color:#17201C;line-height:1.55;word-break:keep-all}' +
      'header{background:#0F1A16;color:#ECE6D9;padding:calc(env(safe-area-inset-top) + 40px) 20px 26px}header>div,main{max-width:560px;margin:0 auto}h1{margin:0;font-size:24px;font-weight:600}header p{margin:8px 0 0;font-size:15px;color:#D9D2C3}' +
      'main{padding:16px 16px 40px}h2{font-size:18px;margin:6px 4px 10px}ul{list-style:none;margin:0;padding:0;background:#fff;border:1px solid #E4E3DF}li{padding:16px;border-bottom:1px solid #EEEDEA}li:last-child{border:0}li b{font-size:18px}' +
      'li span{display:flex;gap:8px;margin-top:10px}li a,button{flex:1;min-height:48px;display:flex;align-items:center;justify-content:center;border:1px solid #CFCDC6;background:#fff;color:#17201C;text-decoration:none;font:inherit;font-size:15px;box-sizing:border-box}' +
      'li a.p{background:#0F1A16;border-color:#0F1A16;color:#ECE6D9;font-weight:700}button{width:100%;margin-top:14px;cursor:pointer}</style>' +
      '<header><div><h1>인터넷에 연결되지 않았어요</h1><p>' + (list ? '이 화면은 이 기기에 저장되어 있지 않아요. 저장해 둔 예배는 열 수 있어요.' : '연결되면 다시 열어 주세요.') + '</p></div></header>' +
      '<main>' + (list ? '<h2>저장해 둔 예배</h2><ul>' + list + '</ul>' : '<p>저장해 둔 예배가 아직 없어요. 인터넷이 될 때 콘티에서 「저장」 을 누르면 다음부터 인터넷 없이도 열려요.</p>') +
      '<button type="button" onclick="location.reload()">다시 연결해 보기</button></main></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  });
}

/** 보관함이 차면 오래된 것부터 지움 — 「오프라인 저장」 한 예배의 화면은 남김 */
function trim(cache, name) {
  var max = name === PAGES ? PAGES_MAX : name === PHOTOS ? PHOTOS_MAX : 0;
  if (!max) return null;
  return Promise.all([cache.keys(), name === PAGES ? saved() : []]).then(function (r) {
    var hold = {}; r[1].forEach(function (x) { (x.pages || []).forEach(function (k) { hold[k] = 1; }); });
    var ks = r[0].filter(function (k) { return !hold[k.url] && !(name === PAGES && rel(new URL(k.url).pathname) === '/'); }), over = ks.length - max;
    return over > 0 ? Promise.all(ks.slice(0, over).map(function (k) { return cache.delete(k); })) : null;
  });
}
function cacheable(res) {
  if (!res || res.status !== 200 || res.type === 'opaque') return false;
  if (/no-store/.test(res.headers.get('Cache-Control') || '') && /\.(js|css)$/.test(new URL(res.url || 'http://x/').pathname)) return false;   // 버전이 어긋난 파일
  try { if (res.redirected && /\/login\/?$/.test(new URL(res.url).pathname)) return false; } catch (e) {}      // 로그인 화면으로 돌려보낸 답은 보관하지 않음
  try { if (/\/login\/?$/.test(new URL(res.url).pathname)) return false; } catch (e) {}
  return true;
}

/** 화면 — 서버 먼저. 인터넷이 없거나 서버가 고장(5xx)이면 바로 보관본, 느리면 기다리다(저장한 화면 5초 · 그 밖 9초) 보관본.
 *  보관본을 먼저 보여 준 뒤 새 화면이 도착하면 화면에 알려 줌 (public/js/offline.js 가 "새로 보기" 를 띄움) */
function pageFetch(req) {
  var key = pageKey(req.url);
  if (/[?&]_live=1(&|$)/.test(req.url)) {                                            // 라이브 악보를 닫고 콘티로 — 받아 둔 콘티를 바로 (data-held 표시 → 화면이 뒤에서 새 내용으로 바꿈)
    return caches.open(PAGES).then(function (c) { return c.match(key); }).then(function (r) { return r ? r.text() : ''; }).catch(function () { return ''; }).then(function (t) {
      return /<html/i.test(t) ? new Response(t.replace(/<html/i, '<html data-held="1"'), { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }) : pageNet(req, key);
    });
  }
  return pageNet(req, key);
}
function pageNet(req, key) {
  return Promise.all([caches.open(PAGES), saved()]).then(function (x) {
    var cache = x[0], isSaved = x[1].some(function (i) { return (i.pages || []).indexOf(key) >= 0; });
    var hit = function () { return offlineHit(cache, req.url).then(plain).catch(function () { return null; }); };
    var early = false, done = false;
    var net = fetch(req).then(function (res) {
      done = true;
      if (cacheable(res)) {
        var cp = res.clone();
        plain(cp).then(function (r) { return cache.put(key, r); }).then(function () { if (early) tell(req.url); return trim(cache, PAGES); }).catch(function () {});
      }
      return res;
    });
    net.catch(function () { done = true; });
    if (self.navigator && self.navigator.onLine === false) return hit().then(function (r) { return r || net.catch(function () { return offlinePage(); }); });
    var timed = new Promise(function (resolve) {
      setTimeout(function () { if (!done) cache.match(key).then(plain).then(function (r) { if (r && !done) { early = true; resolve(r); } }).catch(function () {}); }, isSaved ? 5000 : 9000);
    });
    var ans = net.then(function (res) { return res.status >= 500 ? hit().then(function (r) { return r || res; }) : res; }, function () { return hit().then(function (r) { return r || offlinePage(); }); });
    return Promise.race([ans, timed]);
  });
}
function tell(url) { self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) { cs.forEach(function (c) { if (c.url === url) c.postMessage({ type: 'ph-fresh', url: url }); }); }).catch(function () {}); }
/** 화면 파일 — 주소에 버전(?v=)이 있으면 같은 버전은 보관본으로 바로 (내용이 바뀌면 버전도 바뀜). 없으면 서버 먼저 · 못 받으면 같은 파일의 보관본 */
function assetFetch(req, u) {
  return caches.open(SHELL).then(function (cache) {
    var ver = u.searchParams.has('v'), key = ver ? u.href : u.origin + u.pathname, font = /\.woff2?$/i.test(u.pathname);
    var old = function () { return cache.match(key).then(function (r) { return r || cache.match(key, { ignoreSearch: true }); }); };
    return (ver || font ? cache.match(key) : Promise.resolve(null)).then(function (now) {
      if (now) return now;
      var net = fetch(req).then(function (res) {
        if (cacheable(res)) {
          var cp = res.clone();
          cache.keys(key, { ignoreSearch: true }).then(function (ks) { return cache.put(key, cp).then(function () { return Promise.all(ks.filter(function (k) { return k.url !== key; }).map(function (k) { return cache.delete(k); })); }); }).catch(function () {});
        }
        return res.status >= 500 ? old().then(function (r) { return r || res; }) : res;
      });
      net.catch(function () {});
      if (ver) return net.catch(function () { return old().then(function (r) { return r || new Response('', { status: 504 }); }); });   // 버전이 있는 파일은 느려도 기다림 — 옛 파일을 주면 새 화면에 옛 모양이 섞임 (정말 못 받을 때만 옛 것)
      var timed = new Promise(function (resolve) { setTimeout(function () { old().then(function (r) { if (r) resolve(r); }); }, 4000); });
      return Promise.race([net, timed]).catch(function () { return old().then(function (r) { return r || new Response('', { status: 504 }); }); });
    });
  });
}
/** 보관본이 있으면 바로 · 없으면 서버에서 받아 보관 */
function cacheFirst(req, cacheName, key) {
  return caches.open(cacheName).then(function (cache) {
    return cache.match(key || req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (cacheable(res)) { cache.put(key || req, res.clone()).then(function () { return trim(cache, cacheName); }).catch(function () {}); }
        return res;
      });
    });
  });
}

/** 보관해 둔 악보 전체를 Range 요청(부분 요청)에 맞게 잘라 줌 */
function rangeFrom(hit, range) {
  var m = /^bytes=(\d*)-(\d*)$/.exec(range || '');
  if (!m) return hit;
  return hit.arrayBuffer().then(function (buf) {
    var total = buf.byteLength, start = m[1] === '' ? Math.max(0, total - parseInt(m[2], 10)) : parseInt(m[1], 10);
    var end = m[1] === '' || m[2] === '' ? total - 1 : Math.min(parseInt(m[2], 10), total - 1);
    if (isNaN(start) || start >= total || end < start) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total } });
    return new Response(buf.slice(start, end + 1), { status: 206, headers: {
      'Content-Type': hit.headers.get('Content-Type') || 'application/octet-stream', 'Content-Length': String(end - start + 1),
      'Content-Range': 'bytes ' + start + '-' + end + '/' + total, 'Accept-Ranges': 'bytes' } });
  });
}
/** 같은 악보를 동시에 두 번 받지 않습니다 — 미리 받는 중에 뷰어가 같은 악보를 열면 그 내려받기를 같이 씀 */
var SHEET_INFLIGHT = {};
function sheetNet(req, url, c) {
  var p = SHEET_INFLIGHT[url];
  if (!p) {
    p = SHEET_INFLIGHT[url] = fetch(new Request(url, { credentials: 'same-origin' })).then(function (res) {
      if (res.status === 200) { c.put(url, res.clone()).catch(function () {}); }                               // 전체 응답만 보관 (부분 응답은 보관하지 않음)
      return res;
    });
    var done = function () { delete SHEET_INFLIGHT[url]; };
    p.then(done, done);
  }
  return p.then(function (res) { return res.clone(); });
}
function sheetFetch(event) {
  var req = event.request, u = new URL(req.url), url = u.pathname;
  if (/\/part$/.test(url)) url += u.search;                                                                   // 곡별 악보(/sheet/<id>/part?p=2-3)는 쪽 범위(?p=)가 곧 내용 — 빼면 전체 악보가 나옴
  return caches.open(SHEETS).then(function (c) {
    return c.match(url).then(function (hit) {
      if (hit) return req.headers.get('range') ? rangeFrom(hit, req.headers.get('range')) : hit;                 // 보관본이 있으면 바로
      if (req.headers.get('range')) return fetch(req);                                                         // 부분 요청은 그대로 서버로 (보관하지 않음)
      return sheetNet(req, url, c);
    });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  /* 카톡 등에서 "공유" → 이 앱 (site.webmanifest share_target) — 파일을 잠깐 보관하고 화면으로 넘김. 화면이 로그인된 채로 올림 */
  if (req.method === 'POST' && new URL(req.url).pathname === '/share/rec' && new URL(req.url).search.indexOf('token=') === -1 && req.mode === 'navigate') {
    event.respondWith(req.formData().then(function (fd) {
      var f = fd.get('file');
      if (!f || typeof f === 'string') return Response.redirect('/share/rec', 303);
      return caches.open('share-tmp').then(function (c) {
        return c.put('/share/rec/file', new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name || '녹음') } }));
      }).then(function () { return Response.redirect('/share/rec?sw=1', 303); });
    }).catch(function () { return Response.redirect('/share/rec', 303); }));
    return;
  }
  if (req.method !== 'GET') return;
  var u; try { u = new URL(req.url); } catch (e) { return; }
  if (u.origin !== self.location.origin) return;
  var p = u.pathname;

  if (p === '/logout') {                                                                                       // 로그아웃: 개인 정보가 담긴 보관본을 지움 (악보 · 화면 파일은 그대로)
    event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(PKG), caches.delete(PHOTOS), caches.delete(META)]).catch(function () {}));
    return;
  }
  if (p.indexOf('/sheet/') === 0 && req.mode === 'navigate') return;                                           // 콘티 화면에서 악보를 눌러 새 탭으로 열 때 — 서버가 저장소(R2)로 넘겨 주는데, 서비스워커가 그 답을 돌려주면 사파리가 "redirections" 오류를 냄 → 브라우저가 직접
  if (p.indexOf('/sheet/') === 0) { event.respondWith(sheetFetch(event).catch(function () { return new Response('offline', { status: 503 }); })); return; }
  if (p.indexOf('/photo/') === 0) {
    event.respondWith(cacheFirst(req, PHOTOS, u.pathname).catch(function () { return new Response('', { status: 504 }); }));
    return;
  }
  if (p.indexOf('/api/') === 0 || p.indexOf('/audio/') === 0 || p.indexOf('/cron') === 0 || p === '/sw.js' || p === '/healthz' || p === '/version.json') return;
  if (p.indexOf('/socket.io/') === 0 && p !== '/socket.io/socket.io.js') return;                               // 실시간 연결은 그대로
  if (u.searchParams.get('partial') === '1' || req.headers.get('X-PH-Partial')) return;                        // 탭 전환용 조각 요청은 그대로 (끊기면 화면이 알아서 페이지째 엶)

  if (req.mode === 'navigate') {
    if (!PAGE_OK.test(rel(p))) {                                                                              // 보관하지 않는 화면(관리 · 레코딩 …) — 못 열면 브라우저 오류 대신 저장해 둔 예배 목록. 파일 내려받기 · 로그인은 손대지 않음
      if (!/^\/(admin|guide|profile|sound|sub|conti\/(listen|history))\/?$/.test(rel(p)) && !(self.navigator && self.navigator.onLine === false)) return;
      event.respondWith(fetch(req).catch(function () { return offlinePage(); }));
      return;
    }
    event.respondWith(pageFetch(req).catch(function () { return offlinePage(); }));
    return;
  }
  if (/\.(js|css|png|jpe?g|gif|svg|ico|webp|woff2?|ttf|webmanifest|json|mp3)$/i.test(p)) {
    event.respondWith(assetFetch(req, u).catch(function () { return new Response('', { status: 504 }); }));
  }
});

/* ---------------------------------------------------------------- 알림 (푸시) — lib/notify.js 가 보냄 */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { try { d = { body: e.data.text() }; } catch (y) { d = {}; } }
  var title = d.title || '찬양방송팀 허브';
  e.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: d.body || '', tag: d.tag || 'ph-notify', renotify: true, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', data: { url: d.url || '/conti' },
    }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) { cs.forEach(function (c) { try { c.postMessage({ type: 'ph-push' }); } catch (x) {} }); }),
  ]));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/conti';
  try { url = new URL(url, self.location.origin).href; } catch (x) { url = self.location.origin + '/conti'; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (c.url.indexOf(self.location.origin) === 0 && 'focus' in c) {
        return c.focus().then(function (f) { return (f || c).navigate ? (f || c).navigate(url) : null; }).catch(function () { return self.clients.openWindow(url); });
      }
    }
    return self.clients.openWindow(url);
  }));
});
