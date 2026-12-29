/**
 * 찬양방송팀 허브 — Render(Node.js) 서버
 * ------------------------------------------------------------
 *   /                   로그인 전: 로그인 화면 / 로그인 후: 소속팀 허브
 *   /auth/google        구글 로그인 시작
 *   /auth/google/callback  구글 로그인 콜백
 *   /signup             최초 로그인 시 가입 폼
 *   /profile            내 정보 수정 (본인 전화번호·성별·사진·역할)
 *   /admin              관리자 화면 (관리자만 — 찬양팀 · 멤버 · 태그라인 관리)
 *   /roster             팀원관리 (팀원 명단 — 회원가입 화이트리스트, 아이콘·사진·이름으로 가입현황 보기)
 *   /healthz            서버 상태 확인 (Render 헬스체크)
 *   /conti              예배콘티 (콘티 · 결단찬양 · 악보 · 녹음 · 댓글)
 *   /conti/practice     라이브 악보 (church-app 라이브 악보 그대로 — 필기 · 메트로놈 · 콜아웃 · 화음 · 함께 보기, Socket.io 실시간)
 *   /sheet/:id · /audio/:id   라이브 악보가 여는 악보 · 녹음 파일 (같은 출처)
 *   /api/*              라이브 악보의 서버 호출 (church-app callServer 와 같은 약속)
 *   /b/<열쇠>           방송팀(PPT) 보기 전용 — 로그인 없이 예배콘티 · 스케줄표만 (고칠 수 없음 · 댓글만 가능)
 *   /g/<열쇠>           객원 공유 링크 — 로그인 없이 그 날(예배 · 행사) 하나의 콘티 · 라이브 악보 · 녹음만 (객원이 스케줄에 있는 날 예배콘티에 링크가 나옴)
 *   /socket.io/         실시간 (연습 화면 동기화)
 *   /notices            공지 및 모임 (공지사항 + 토요모임 기도제목 나누기)
 *   /schedule           스케줄표 (주차별 포지션 편성 + 내가 안 되는 날)
 *   /events             행사 (주일 외 서는 날 — 성탄절 · 송구영신예배 · 특별새벽기도 · 부흥회 등)
 *   /library            라이브러리 (지난 콘티 · 악보 · 녹음 모아보기 + 곡 순위)
 *   /equipment          장비 · 수리 (오늘 점검 + 수리 요청, 단일 페이지 — iframe 없음)
 *
 * 관리자 대시보드는 다음 단계에서 이어 붙입니다.
 */
process.env.TZ = process.env.TZ || 'America/Toronto';

const path = require('path');
const http = require('http');
const express = require('express');
const session = require('./lib/session');
const compression = require('compression');

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
// 글자 파일(HTML · CSS · JS · JSON)은 압축해서 보냄 — 악보(PDF) · 녹음 · 사진 · 실시간 연결은 이미 압축돼 있거나 부분 요청이라 제외
app.use(compression({
  threshold: 1024,
  filter: (req, res) => {
    const p = req.path || '';
    if (p.indexOf('/sheet/') === 0 || p.indexOf('/audio/') === 0 || p.indexOf('/photo/') === 0 || p.indexOf('/socket.io/') === 0 || req.headers.range) return false;
    return compression.filter(req, res);
  },
}));
app.use(express.urlencoded({ extended: true }));
app.use('/api/worshipRepoSave', express.json({ limit: '20mb' }));
app.use('/api/worshipMySheetAdd', express.json({ limit: '30mb' }));   // v9.6 — 라이브 악보 "나만 보는 악보" (20MB → base64)   // 라이브러리 "＋ 악보 PDF" (12MB PDF → base64) — 아래 기본(2MB)보다 먼저
app.use('/live/sheetfix', express.json({ limit: '30mb' }));   // v12 — 악보 화질 보정 PDF (최대 20MB → base64)
app.use('/api/worshipClaude', express.json({ limit: '16mb' }));   // V873 — 라이브 악보 Claude AI (악보 그림 최대 4장)
app.use(express.json({ limit: '2mb' })); // 필기(연습 화면) 저장처럼 JS가 JSON으로 보내는 요청용 — 폼 전송(urlencoded)과 공존
app.use(session.middleware);
// 오프라인 일꾼 — 늘 새 것을 확인하게 (public/sw.js · 범위는 사이트 전체)
app.get('/sw.js', (req, res) => { res.set({ 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' }); res.type('application/javascript').sendFile(path.join(__dirname, 'public', 'sw.js')); });
// 화면 파일(js/css)은 주소에 ?v=<수정시각> 이 붙어 있어서 내용이 바뀌면 주소가 달라집니다 → 1년 동안 다시 묻지 않음. 라이브러리(vendor) · 큐 소리는 7일.
app.use((req, res, next) => {
  if (req.method === 'GET') {
    const cur = req.query && req.query.v ? require('./lib/pageShell').ASSET_V.get(req.path) : '';
    if (cur && cur !== req.query.v) res.set('Cache-Control', 'no-store');                          // 새 버전을 올리는 사이 — 주소의 버전과 이 서버의 파일이 다르면 기억해 두지 않게
    else if (req.query && req.query.v && /\.(js|css|svg|png|woff2?)$/i.test(req.path)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
    else if (/\/manifest\.json$/.test(req.path)) res.set('Cache-Control', 'no-cache');            // 큐 목록 — 목소리를 다시 녹음하면 바로 새 목록을 받게 (소리 파일 이름은 -k4 처럼 바뀜)
    else if (/^\/(vendor|worship\/cues|icons)\//.test(req.path)) res.set('Cache-Control', 'public, max-age=604800');
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

app.use(require('./lib/guestGate').middleware);   // 접속 일시 중지 · 객원 멤버(서는 날만)
app.get('/healthz', (req, res) => res.type('text').send('ok' + (process.env.RENDER_GIT_COMMIT ? ' ' + String(process.env.RENDER_GIT_COMMIT).slice(0, 7) : '')));   // 어느 버전이 떠 있는지(Render 가 커밋 번호를 넣어 줌)

const live = require('./routes/live');     // 라이브 악보 (/conti/practice · /sheet · /audio · /api/*) — conti 보다 먼저
const conti = require('./routes/conti');

app.use(require('./routes/photo'));    // /photo/:id — 드라이브 사진을 이 앱 주소로 (깨진 "?" 방지)
app.use(require('./routes/auth'));
app.use(require('./routes/profile'));
app.use(require('./routes/roster'));
app.use(require('./routes/notify'));   // /notify/* — 종 아이콘 알림 (받은 알림 · 푸시 구독 · 알림 보내기)
app.use(live);
app.use(conti);
app.use(require('./routes/guest'));   // /b/<열쇠> — 방송팀 보기 전용 (로그인 없음 · 예배콘티 + 스케줄표 · 댓글만)
app.use(require('./routes/guide'));   // /guide — 사용설명서
app.use(require('./routes/notices'));
app.use(require('./routes/scheduleImport'));   // /schedule/import (관리자) — /schedule 보다 먼저
app.use(require('./routes/schedule'));
app.use(require('./routes/events'));
app.use(require('./routes/library'));
app.get('/version.json', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ b: String(require('./lib/pageShell').BUILD).split(' · ')[0] }); });   // 새 버전 안내 (public/js/theme.js)
app.use(require('./routes/sub'));     // /sub — 대신 서 줄 사람 찾기
app.use(require('./routes/sound'));   // /sound — 마이크 · 인이어 · P16 설정
app.use(require('./routes/equipment'));
app.use(require('./routes/drive'));   // /drive — 미디어팀 NAS(Synology) 파일 보기 · 재생 (lib/nas.js)
app.use(require('./routes/share'));   // /share — 카톡에서 녹음 바로 올리기 (안드로이드 공유 · 아이폰 단축어)
app.use(require('./routes/visit'));   // /visit — 페이지 방문 기록 (관리자만 봄)
app.use(require('./routes/admin'));
app.use(require('./routes/home'));

app.use((req, res) => res.status(404).type('text').send('Not found'));
app.use((err, req, res, next) => {
  const grant = err && (err.message === 'invalid_grant' || (err.response && err.response.data && err.response.data.error === 'invalid_grant'));
  // 로그에는 요약만 (구글 오류 객체에는 리프레시 토큰이 통째로 들어 있어 그대로 찍으면 로그에 비밀이 남음)
  console.error('[서버 오류]', grant ? 'invalid_grant — 구글 연결(GOOGLE_REFRESH_TOKEN)이 만료 · 취소됨. npm run auth 로 새로 발급해 Render 환경변수를 바꿔주세요.' : (err && err.stack ? String(err.stack).split('\n').slice(0, 6).join('\n') : err));
  res.status(500).type('text').send(grant ? '구글 시트 연결이 만료되었습니다. 관리자가 연결을 다시 해야 해요. (잠시 후 다시 시도해 주세요)' : '서버 오류가 발생했습니다.');
});

const server = http.createServer(app);

// 실시간(Socket.io) — 라이브 악보(church-app 그대로)의 페이지 · 클릭 컨트롤, 팀 필기, 메트로놈, 큐, 예배 타이머.
// lib/realtime.js 는 church-app 파일에 "팀 구분"만 더한 것이고, 시트와는 아래 세 함수로만 만납니다.
const realtime = require('./lib/realtime');
const liveStore = require('./lib/liveStore');
const liveAuth = require('./lib/liveAuth');
const rt = realtime.attach(server, {
  log: (...a) => console.error(...a),
  auth: (token) => liveAuth.verify(token),
  loadAnno: (file, scope, team) => liveStore.readLayer(team, file, scope, '*'),
  saveAnno: (file, scope, items, by, team) => liveStore.writeLayer(team, file, scope, '*', items, by),
  onAnnoSaved: (x) => pdfAuto.touchRoom(x.team, x.room),
});
app.set('rtFlush', () => rt.flushAll());                 // 인쇄용 PDF 에 필기를 넣기 전에 실시간 필기를 먼저 저장
require('./lib/appRef').set(app);                       // 자동 메일에 악보 PDF 를 붙일 때 (lib/mediaMail.js · lib/practiceReminder.js)
live.setRealtime(rt);
// 악보 PDF 자동 저장 — 라이브 악보의 마지막 저장에서 2시간 뒤 한 번 (lib/pkgAutoHub.js)
const pdfAuto = require('./lib/pkgAutoHub').create({ app, rt, conti });
live.setPdfAuto(pdfAuto);
conti.setLiveNotify(live.songsChanged);
liveStore.loadAnnos().catch((e) => console.error('[찬양주석 불러오기 실패 — 필기를 열 때 다시 시도합니다]', e && e.message));

// 서버가 꺼질 때(Render 배포 · 재시작) — 아직 시트에 안 쓴 팀 필기를 마저 저장합니다
let stopping = false;
async function shutdown(sig) {
  if (stopping) return; stopping = true;
  console.log(`[${sig}] 남은 필기를 저장하고 끕니다…`);
  try { rt.flushAll(); } catch (e) { console.error('[종료 저장]', e && e.message); }
  try { await Promise.race([require('./lib/notify').flushPending(), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* 끄는 중 */ }
  try { await Promise.race([require('./lib/liveUsageStore').flush(), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* 끄는 중 — 라이브 악보 사용 기록 */ }
  try { await Promise.race([require('./lib/visitLog').flush(), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* 끄는 중 — 방문 기록 */ }
  try { await liveStore.drain(8000); } catch (e) { /* 끄는 중 */ }
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => { console.log(`찬양방송팀 허브 — http://localhost:${PORT}`); if (process.env.NODE_ENV !== 'test') { require('./lib/weeklyDefaults').start(); require('./lib/practiceReminder').start(); require('./lib/mediaMail').start(); require('./lib/eventMail').start(); require('./lib/calSync').start(); require('./lib/liveUsageStore').start(); require('./lib/visitLog').start(); pdfAuto.start(); } });
