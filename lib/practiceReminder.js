/**
 * 자동 안내 두 가지 — 폰 푸시(종 알림) + 이메일, 편성된 사람에게만
 *   · 화요일 아침 9시: 연습 안내 — 이번 주(월~일) 연습하는 콘티에 편성된 사람 ('연습 불참'은 빼요)
 *       콘티(곡 + 곡마다 악보)가 아직 다 안 올라왔으면 "이번 주 연습 있어요 · 콘티는 준비 중" 만 보내고,
 *       인도자가 곡 · 악보를 다 올리면 마지막으로 올린 지 1시간 뒤 "연습 콘티가 올라왔어요" 를 한 번 더 보냄 (followUps)
 *   · 연습 안내를 곡과 함께 보낼 때 곡의 Key · BPM · 송폼을 적어 두고(snapshot), 토요일 주일 안내에서 그 사이 바뀐 곳을 표시
 *   · 토요일 아침 9시: 주일 안내 — 내일 주일에 편성된 사람 ('주일 불참'은 빼요)
 *   · 켜고 끄기: '설정' 탭 '연습안내' · '주일안내' = 켜짐 (관리 화면에서 따로 바꿈). 처음엔 꺼져 있어요.
 *   · 같은 날 두 번 가지 않게 '설정' 탭 '연습안내보냄:<팀>' · '주일안내보냄:<팀>' 에 보낸 날짜를 적어 둠.
 *   · 언제 보내나: 그 요일 아침 9시(토론토) 이후 — 서버가 깨어 있으면 스스로, 잠들어 있으면
 *     GitHub Actions(.github/workflows/practice-reminder.yml)가 /cron/practice-reminder 를 불러 깨움.
 */
const crypto = require('crypto');
const sheetsDb = require('./sheetsDb');
const week = require('./weekUtil');
const prac = require('./practice');
const pv = require('./practiceView');
const honorific = require('./honorific');
const timeSettings = require('./timeSettings');
const notify = require('./notify');
const mailer = require('./mailer');
const mailPref = require('./mailPref');
const youtube = require('./youtube');
const { canonicalPosition, ALL_POSITIONS } = require('./positions');

const SEND_HOUR = 9;                                       // 그 요일(화 · 토) 이 시각(토론토) 이후에 보냄
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dowOf = (d) => new Date(d + 'T12:00:00').getDay();
const mdShort = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const baseUrl = () => String(process.env.BASE_URL || '').replace(/\/+$/, '');

/* ---------------------------------------------------------------- 로그인 없이 여는 캘린더 링크 (메일용) */
function calSig(team, pd, name) {
  return crypto.createHmac('sha256', String(process.env.SESSION_SECRET || 'dev')).update(['cal', team, pd, name].join('|')).digest('hex').slice(0, 24);
}
function calLink(team, pd, name) {
  const q = new URLSearchParams({ team, pd, n: name, s: calSig(team, pd, name) });
  return baseUrl() + '/practice-cal.ics?' + q.toString();
}

/* ---------------------------------------------------------------- 켜기 · 끄기 · 기록 */
async function setSetting(key, value, desc) {
  const rows = await sheetsDb.readAll('설정', { fresh: true });
  const hit = rows.find((r) => r['키'] === key);
  const row = { '키': key, '값': value, '설명': desc || (hit && hit['설명']) || '' };
  if (hit) await sheetsDb.updateRow('설정', hit.__row, row); else await sheetsDb.appendRow('설정', row);
}


/* ---------------------------------------------------------------- 보낸 기록 (관리 화면에 보임) */
const LOG_KEY = (team) => '안내기록:' + team;
const LOG_MAX = 40;
/** 한 번 보낸 것을 기록 — to: [{n:이름, p:폰 알림 1/0, m:메일 1 보냄 · 0 안 보냄 · -1 실패}] */
async function logSend(team, e) {
  try {
    const cur = await sendLog(team);
    cur.unshift(Object.assign({ at: new Date().toISOString() }, e));
    await setSetting(LOG_KEY(team), JSON.stringify(cur.slice(0, LOG_MAX)), '자동 안내 (폰 알림 · 이메일) 보낸 기록 — 최근 ' + LOG_MAX + '번');
  } catch (err) { console.error('[안내 기록 실패]', err && err.message); }
}
/** 기록을 만들기 전에 보낸 안내 — '알림' 시트(사람마다 한 줄)에서 자동 · 지금 보내기 묶음을 찾아 되살림 (메일은 알 수 없음) */
async function pastLog(team, before) {
  const [rows, members] = await Promise.all([sheetsDb.readAll('알림'), sheetsDb.readAll('회원')]);
  const nameOf = new Map(members.map((m) => [String(m['이메일'] || '').toLowerCase(), String(m['이름'] || '').trim()]));
  const hits = rows.filter((r) => r['팀ID'] === team && /^(자동|관리) \(/.test(String(r['보낸이'] || '')) && String(r['시각'] || '') < (before || '9'))
    .sort((a, b) => String(a['시각']).localeCompare(String(b['시각'])));
  const out = [];
  for (const r of hits) {
    const by = String(r['보낸이']), at = String(r['시각']);
    const last = out[out.length - 1];
    const g = last && last._by === by && Date.parse(at) - Date.parse(last._end) < 15 * 60 * 1000 ? last : null;
    const to = String(r['받는이'] || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean).map((e) => ({ n: nameOf.get(e) || e, p: 1, m: 0 }));
    if (g) { g.to.push(...to); g._end = at; g.pushed = g.to.length; continue; }
    const kind = /주일/.test(by) ? 'sun' : 'prac';
    out.push({ at, _end: at, _by: by, kind, by: by.replace(/^자동 \(.*\)$/, '자동').replace(/^관리 \(.*\)$/, '관리 · 지금 보내기') + (/올라옴/.test(by) ? ' · 콘티 올라옴' : ''), subject: String(r['제목'] || ''), via: 'push', pushed: to.length, mailed: 0, failed: 0, to, old: true });
  }
  return out.reverse().map((e) => { delete e._end; delete e._by; return e; });
}
async function sendLog(team) {
  try { const v = JSON.parse((await sheetsDb.getSetting(LOG_KEY(team), '')) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}

/* ---------------------------------------------------------------- 누구에게 무엇을 */
function mondayOf(d) { return prac.addDays(d, -((dowOf(d) + 6) % 7)); }

async function activeTeams() {
  return (await sheetsDb.readAll('찬양팀')).filter((t) => String(t['활성여부']).toUpperCase() !== 'FALSE').map((t) => String(t['팀명'] || '').trim()).filter(Boolean);
}
async function teamMembers(team) {
  return (await sheetsDb.readAll('회원')).filter((m) => String(m['접속중지']).toUpperCase() !== 'TRUE' && m['이메일'] && m['이름']
    && String(m['소속팀'] || '').split(',').map((s) => s.trim()).includes(team));
}
/** 그 예배의 곡 — 콘티 · 설교 후 찬양 · 폐회송 */
function songsOf(rows, team, t) {
  const inT = (r) => r['팀ID'] === team && (t.event ? r['행사ID'] === t.event : (!r['행사ID'] && r['날짜'] === t.date));
  const order = (a, b) => Number(a['순서'] || 0) - Number(b['순서'] || 0);
  const list = rows.filter(inT);
  const pick = (f) => list.filter(f).sort(order).map((r) => ({ id: String(r['ID'] || ''), title: String(r['제목'] || '제목 없음'), key: String(r['Key'] || '').trim(), team: String(r['팀'] || '').trim(), yt: youtube.idOf(r['유튜브']),
    bpm: String(r['BPM'] || '').trim(), form: String(r['송폼'] || '').trim(), made: String(r['만든시각'] || '') }));
  return { conti: pick((r) => r['구분'] !== '결단' && r['구분'] !== '폐회송'), final: pick((r) => r['구분'] === '결단'), closing: pick((r) => r['구분'] === '폐회송') };
}

/* ---------------------------------------------------------------- 콘티 준비 상태 · 곡 기록 */
const READY_WAIT = 60 * 60 * 1000;                       // 마지막으로 올린 뒤 1시간 조용하면 "다 올라왔다"
const inScopeRow = (r, team, t) => r['팀ID'] === team && (t.event ? r['행사ID'] === t.event : (!r['행사ID'] && r['날짜'] === t.date));
/**
 * 그 예배(t)의 콘티가 다 올라왔나 — 콘티 · 설교 후 찬양 곡이 하나 이상 있고, 곡마다 악보가 있음(콘티 전체 악보 한 개면 모두 있는 것으로).
 * @returns {{ready:boolean, last:number, songs:number, missing:string[]}}  last = 곡 · 악보를 마지막으로 올린 시각(ms)
 */
function contiState(songRows, sheetRows, team, t) {
  const s = songsOf(songRows, team, t), list = s.conti.concat(s.final);
  const sheets = sheetRows.filter((r) => inScopeRow(r, team, t) && String(r['파일링크'] || '').trim());
  const pkg = sheets.some((r) => !String(r['곡ID'] || '').trim());
  const ids = new Set(sheetRows.filter((r) => r['팀ID'] === team && String(r['파일링크'] || '').trim()).map((r) => String(r['곡ID'] || '').trim()).filter(Boolean));
  const missing = pkg ? [] : list.filter((x) => !ids.has(x.id)).map((x) => x.title);
  const times = list.map((x) => Date.parse(x.made)).concat(sheets.map((r) => Date.parse(r['올린시각'])), sheetRows.filter((r) => r['팀ID'] === team && list.some((x) => x.id && x.id === String(r['곡ID'] || ''))).map((r) => Date.parse(r['올린시각'])))
    .filter((n) => Number.isFinite(n));
  return { ready: list.length > 0 && !missing.length, last: times.length ? Math.max(...times) : 0, songs: list.length, missing };
}
const snapKey = (team, t) => `연습안내곡:${team}:${t.key || (t.event ? 'ev-' + t.event : t.date)}`;
/** 연습 안내를 곡과 함께 보낸 순간의 곡 정보 — 토요일 주일 안내에서 바뀐 곳을 찾을 때 씀 */
async function snapSongs(songRows, team, t) {
  const s = songsOf(songRows, team, t);
  const val = JSON.stringify(s.conti.concat(s.final, s.closing).map((x) => ({ id: x.id, t: x.title, k: x.key, b: x.bpm, f: x.form })));
  await setSetting(snapKey(team, t), val, '연습 안내 때의 곡 Key · BPM · 송폼 (주일 안내에서 바뀐 곳 표시용)');
}
async function readSnap(team, t) {
  try { const v = await sheetsDb.getSetting(snapKey(team, t), ''); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
/** 연습 안내 뒤 바뀐 곳 — 곡마다 [{field, from, to}] · 새 곡 · 빠진 곡 */
function songChanges(s, snap) {
  if (!snap) return null;
  const by = new Map(snap.map((x) => [x.id, x]));
  const changes = new Map();
  let n = 0;
  s.conti.concat(s.final, s.closing).forEach((x) => {
    const o = by.get(x.id);
    if (!o) { changes.set(x.id, [{ field: 'new' }]); n++; return; }
    const c = [];
    if ((o.k || '') !== x.key) c.push({ field: 'Key', from: o.k, to: x.key });
    if ((o.b || '') !== x.bpm) c.push({ field: 'BPM', from: o.b, to: x.bpm });
    if ((o.f || '') !== x.form) c.push({ field: '송폼', from: o.f, to: x.form });
    if (c.length) { changes.set(x.id, c); n++; }
  });
  const ids = new Set(s.conti.concat(s.final, s.closing).map((x) => x.id));
  const removed = snap.filter((x) => !ids.has(x.id)).map((x) => x.t);
  return { changes, removed, count: n + removed.length };
}

/**
 * 이 팀에서 [from, to] 연습에 서는 사람마다 안내 한 건.
 * @returns {Promise<{team,name,email,pastor,items:{g,mine:{t,pos}[]}[]}[]>}
 */
async function plan(team, from, to) {
  const gs = await pv.groups(team, from, to);
  if (!gs.length) return [];
  const [assign, offs, members] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), teamMembers(team)]);
  const A = assign.filter((r) => r['팀ID'] === team), O = offs.filter((r) => r['팀ID'] === team);
  const out = [];
  members.forEach((m) => {
    const name = String(m['이름']).trim();
    const items = gs.map((g) => ({ g, mine: g.targets.map((t) => Object.assign({ t }, pv.standing(name, t, A, O))).filter((x) => x.pos.length && !x.off) }))
      .filter((x) => x.mine.length);
    if (items.length) out.push({ team, name, email: String(m['이메일']).trim().toLowerCase(), pastor: honorific.isPastorRoles(m['역할']), items });
  });
  return out;
}

/* ---------------------------------------------------------------- 메일 내용 (연습 · 주일 공통 틀) */
function dayWord(d, today) {
  const diff = Math.round((new Date(d + 'T12:00:00') - new Date(today + 'T12:00:00')) / 864e5);
  if (diff === 0) return '오늘';
  if (diff === 1) return '내일';
  return (diff > 0 && diff < 7 && dowOf(d) >= dowOf(today) ? '이번주 ' : '') + (dowOf(d) === 0 ? '주일' : WD[dowOf(d)] + '요일');
}
/** 마지막 글자의 받침 — 없음 0 · ㄹ 8 · 그 밖은 그 번호. 한글이 아니면 영어 이름을 읽는 소리로 (PPT → 피피티 · 받침 없음) */
function jongOf(word) {
  const c = String(word || '').trim().slice(-1), code = c.charCodeAt(0) - 0xAC00;
  if (code < 0 || code > 11171) return /[lLrR]$/.test(c) ? 8 : /[mnMNkKpPtTbBgG]$/.test(c) && !/^(PPT|DJ)$/i.test(String(word).trim()) ? 1 : 0;
  return code % 28;
}
/** "피아노" → "피아노로" · "드럼" → "드럼으로" · "방송총괄" → "방송총괄로" (받침이 있으면 '으로', 받침 없음 · ㄹ 받침은 '로') */
function euro(word) { const j = jongOf(word); return word + (j === 0 || j === 8 ? '로' : '으로'); }
/** 포지션 여럿 — "남성싱어와 어쿠기타로" · "드럼과 일렉으로" · "인도자, 여성싱어와 피아노로" */
function posPhrase(list) {
  const xs = (list || []).map((x) => String(x).trim()).filter(Boolean);
  if (xs.length <= 1) return euro(xs[0] || '');
  const head = xs.slice(0, -1), last = xs[xs.length - 1], before = head[head.length - 1];
  const wa = jongOf(before) === 0 ? '와' : '과';
  return `${head.slice(0, -1).map((x) => x + ', ').join('')}${before}${wa} ${euro(last)}`;
}
/** 보내는 이름 — "3부 찬양팀" → "영락 3부찬양팀" */
const fromName = (team) => `영락 ${String(team || '').replace(/\s+/g, '')}`;
/** 포지션 아이콘 — 직접 그린 라인 아이콘 PNG (public/img/pos · 원본 그림은 scripts/mail-pos-icons.js).
 *  메일 앱이 SVG 를 막아서 PNG 로. 앱 주소(BASE_URL)가 없으면 아이콘 없이 */
const POS_FILE = { 피아노: 'piano', 신디: 'synth', 드럼: 'drums', 베이스: 'bass', 일렉: 'electric', 어쿠기타: 'acoustic', 인도자: 'leader', 남성싱어: 'vocal', 여성싱어: 'vocal', 음향: 'sound', PPT: 'slides', 방송총괄: 'director' };
const posIcon = (pos) => (baseUrl() && POS_FILE[pos] ? `<img src="${esc(baseUrl() + '/img/pos/' + POS_FILE[pos] + '.png')}" width="28" height="28" alt="" style="display:block;border:0;width:28px;height:28px;">` : '');
const chip = (x) => `<span style="display:inline-block;margin:0 4px 4px 0;padding:3px 10px;border-radius:5px;background:#0B1B3F;color:#FFFFFF;font-size:12.5px;font-weight:700;">${esc(x)}</span>`;
/** 왼쪽 날짜 칸 + 오른쪽 시간 · 장소 · 콘티 · 내 포지션 */
function dateCard(date, big, lines, pos) {
  const d = new Date(date + 'T12:00:00');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border:1px solid #CFD9EA;border-radius:8px;overflow:hidden;">
        <tr>
          <td width="104" style="background:#0B1B3F;padding:16px 10px;text-align:center;vertical-align:middle;">
            <div style="font-size:13px;color:#F0D79C;font-weight:700;">${d.getMonth() + 1}월</div>
            <div style="font-size:38px;line-height:1.1;color:#FFFFFF;font-weight:500;font-family:'Pretendard',-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;">${d.getDate()}</div>
            <div style="font-size:13px;color:#F0D79C;font-weight:700;">${d.getDay() === 0 ? '주일' : WD[d.getDay()] + '요일'}</div>
          </td>
          <td style="padding:14px 18px;vertical-align:middle;background:#EDF1F9;">
            <div style="font-size:19px;font-weight:700;color:#0B1B3F;font-family:'Pretendard',-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;">${esc(big)}</div>
            ${lines.filter(Boolean).map((l, k) => `<div style="font-size:${k ? 14 : 15}px;color:#33456B;margin-top:${k ? 6 : 2}px;">${esc(l)}</div>`).join('')}
            ${pos && pos.length ? `<div style="margin-top:8px;">${pos.map(chip).join('')}</div>` : ''}
          </td>
        </tr>
      </table>`;
}
/** 그 예배의 곡 목록 */
const fmtForm = (f) => String(f || '').split(/\s*-\s*/).filter(Boolean).join(' › ');
const CHG_TAG = (t) => `<span style="display:inline-block;margin-left:6px;padding:1px 7px;background:#8A4A12;color:#FFFFFF;font-size:11px;font-weight:800;vertical-align:2px;">${esc(t)}</span>`;
function changeLines(c) {
  if (!c) return '';
  if (c[0].field === 'new') return '';
  return `<div style="margin-top:6px;padding:8px 10px;background:#F7EEE2;font-size:13px;line-height:1.55;color:#5C3A14;">${c.map((x) => x.field === '송폼'
    ? `<div><b style="color:#8A4A12;">송폼</b> ${esc(fmtForm(x.to) || '(비움)')}${x.from ? `<br><span style="color:#8E8574;text-decoration:line-through;">${esc(fmtForm(x.from))}</span>` : ''}</div>`
    : `<div><b style="color:#8A4A12;">${esc(x.field)}</b> <span style="color:#8E8574;text-decoration:line-through;">${esc(x.from || '없음')}</span> → <b>${esc(x.to || '없음')}</b></div>`).join('')}</div>`;
}
/** 곡 목록. chg(선택) = songChanges() — 바뀐 곡에 [변경] · [새 곡] 표시와 무엇이 바뀌었는지 */
function songTable(name, s, chg) {
  const li = (x, mark) => {
    const c = chg && chg.changes.get(x.id);
    const tag = c ? CHG_TAG(c[0].field === 'new' ? '새 곡' : '변경') : '';
    return `<tr><td style="width:26px;padding:7px 0;vertical-align:top;color:#0B1B3F;font-weight:700;font-size:14px;">${mark}</td>
        <td style="padding:7px 0;font-size:15px;color:#0B1B3F;border-bottom:1px solid #CFD9EA;"><b style="font-weight:700;">${esc(x.title)}</b>${tag}${x.team ? `<span style="color:#4A5A7A;"> · ${esc(x.team)}</span>` : ''}${x.key ? `<span style="float:right;color:${c && c.some((y) => y.field === 'Key') ? '#8A4A12' : '#0B1B3F'};font-weight:700;">${esc(x.key)}</span>` : ''}${changeLines(c)}</td></tr>`;
  };
  const rows = s.conti.map((x, i) => li(x, i + 1)).concat(s.final.map((x) => li(x, '✝')), s.closing.map((x) => li(x, '♪'))).join('');
  const gone = chg && chg.removed.length ? `<p style="margin:8px 0 0;font-size:13px;color:#8A4A12;">빠진 곡 · ${esc(chg.removed.join(', '))}</p>` : '';
  return `<p style="margin:22px 0 4px;font-size:16px;font-weight:700;color:#0B1B3F;padding-bottom:6px;border-bottom:2px solid #0B1B3F;">${esc(name)} 콘티</p>
        ${rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${rows}</table>${gone}` : '<p style="margin:6px 0;font-size:14px;color:#4A5A7A;">아직 올라온 곡이 없어요. 곡이 올라오면 앱에서 알려 드려요.</p>'}`;
}
/** 콘티 준비 중 — 곡 대신 */
function pendingBox(name) {
  return `<p style="margin:22px 0 4px;font-size:16px;font-weight:700;color:#0B1B3F;padding-bottom:6px;border-bottom:2px solid #0B1B3F;">${esc(name)} 콘티</p>
        <p style="margin:6px 0;padding:12px 14px;background:#EDF1F9;font-size:14.5px;line-height:1.6;color:#33456B;">콘티는 아직 준비 중이에요.<br>인도자가 곡과 악보를 다 올리면 메일로 다시 알려 드릴게요.</p>`;
}
function changeText(s, chg) {
  if (!chg || !chg.count) return '';
  const out = [];
  s.conti.concat(s.final, s.closing).forEach((x) => {
    const c = chg.changes.get(x.id); if (!c) return;
    out.push(c[0].field === 'new' ? `  · ${x.title} — 새 곡` : `  · ${x.title} — ` + c.map((y) => y.field === '송폼' ? `송폼 ${fmtForm(y.to) || '(비움)'}` : `${y.field} ${y.from || '없음'} → ${y.to || '없음'}`).join(' / '));
  });
  if (chg.removed.length) out.push('  · 빠진 곡: ' + chg.removed.join(', '));
  return '\n  연습 뒤 바뀐 곳:\n' + out.join('\n');
}
const songText = (s) => s.conti.concat(s.final, s.closing).map((x) => x.title + (x.key ? ` (${x.key})` : '')).join(', ') || '아직 곡이 없어요';
/** 콘티 곡 전체를 유튜브 재생목록 하나로 (유튜브가 만들어 주는 임시 재생목록) — 링크 있는 곡이 없으면 '' */
function ytPlaylist(list) {
  const ids = [];
  [].concat(...list.map((s) => s.conti.concat(s.final, s.closing))).forEach((x) => { if (x.yt && !ids.includes(x.yt)) ids.push(x.yt); });
  if (!ids.length) return '';
  return ids.length === 1 ? 'https://youtu.be/' + ids[0] : 'https://www.youtube.com/watch_videos?video_ids=' + ids.slice(0, 50).join(',');
}
/** 그 예배(t)에 서는 사람 — 포지션 순서대로. mode 'prac' = 연습 불참 · 둘 다 불참을 빼고, 'sun' = 주일 불참 · 둘 다 불참을 뺌 */
/** 메일의 편성 표(찬양팀 · 함께 서는 분)에 넣지 않는 포지션 — 악보 PDF 표지와 같게 */
const MAIL_HIDE_POS = ['음향', '방송총괄'];
function lineupOf(t, A, O, mode) {
  const inT = (r) => (t.event ? r['행사ID'] === t.event : (!r['행사ID'] && r['날짜'] === t.date));
  const key = t.key || (t.event ? 'ev-' + t.event : t.date);
  const off = new Set(O.filter((r) => String(r['날짜']) === key && String(r['구분'] || '').trim() !== (mode === 'prac' ? '예배' : '연습')).map((r) => String(r['이름'] || '').trim()));
  const byName = new Map();
  A.filter(inT).forEach((r) => { const n = String(r['이름'] || '').trim(), pos = canonicalPosition(String(r['포지션'] || '').trim()); if (!n || !pos) return; const l = byName.get(n) || byName.set(n, []).get(n); if (!l.includes(pos)) l.push(pos); });
  return ALL_POSITIONS.filter((pos) => !MAIL_HIDE_POS.includes(pos)).map((pos) => ({ pos, names: Array.from(byName.entries()).filter(([n, ps]) => ps.includes(pos) && !off.has(n)).map(([n]) => n) })).filter((x) => x.names.length);
}
/** "함께 서는 분" 표 — 내 이름은 굵게 · 내 줄은 옅은 회색 바탕 */
function lineupTable(title, lineup, me, pastors) {
  if (!lineup.length) return '';
  const honor = (n, pos) => (pos === '인도자' || pastors.has(n) ? honorific.withTitle(n) : n);
  return `<p style="margin:22px 0 6px;font-size:16px;font-weight:700;color:#0B1B3F;padding-bottom:6px;border-bottom:2px solid #0B1B3F;">${esc(title)}</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #CFD9EA;">${lineup.map((x, i) => {
          const mine = x.names.includes(me);
          return `<tr style="${mine ? 'background:#DDE7F6;' : ''}">
          <td style="width:28px;padding:7px 0 7px 10px;${i ? 'border-top:1px solid #CFD9EA;' : ''}">${posIcon(x.pos)}</td>
          <td style="width:84px;padding:9px 8px;font-size:13.5px;color:#4A5A7A;font-weight:700;${i ? 'border-top:1px solid #CFD9EA;' : ''}">${esc(x.pos)}</td>
          <td style="padding:9px 12px 9px 0;font-size:15px;color:#0B1B3F;${i ? 'border-top:1px solid #CFD9EA;' : ''}">${x.names.map((n) => n === me ? `<b style="color:#0B1B3F;">${esc(honor(n, x.pos))}</b>` : esc(honor(n, x.pos))).join(' · ')}</td></tr>`;
        }).join('')}</table>`;
}
const lineupText = (lineup, pastors) => lineup.map((x) => x.pos + ' ' + x.names.map((n) => (x.pos === '인도자' || pastors.has(n) ? honorific.withTitle(n) : n)).join('·')).join(' / ');
/** 연습 녹음 — 그 주일에 올린 '연습' 녹음 (앱 주소면 앞에 앱 주소를 붙임) */
function practiceRecs(recRows, team, t) {
  return recRows.filter((r) => r['팀ID'] === team && String(r['구분'] || '연습') !== '예배' && String(r['구분'] || '') !== '참고' && String(r['링크'] || '').trim()
    && (t.event ? r['행사ID'] === t.event : (!r['행사ID'] && r['날짜'] === t.date)))
    .sort((a, b) => String(a['올린시각'] || '').localeCompare(String(b['올린시각'] || '')))
    .map((r) => { const l = String(r['링크']).trim(); return { title: String(r['제목'] || '연습 녹음').trim(), url: /^\//.test(l) ? baseUrl() + l : l }; })
    .filter((r) => /^https?:\/\//.test(r.url));
}
function recList(recs) {
  if (!recs.length) return '';
  return `<p style="margin:22px 0 6px;font-size:16px;font-weight:700;color:#0B1B3F;padding-bottom:6px;border-bottom:2px solid #0B1B3F;">연습 녹음</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${recs.map((r) => `<tr>
          <td style="padding:8px 0;font-size:15px;color:#0B1B3F;border-bottom:1px solid #CFD9EA;">${esc(r.title)}</td>
          <td style="padding:8px 0;text-align:right;border-bottom:1px solid #CFD9EA;white-space:nowrap;"><a href="${esc(r.url)}" style="color:#0B1B3F;font-weight:700;font-size:14px;text-decoration:none;">▶ 듣기</a></td></tr>`).join('')}</table>`;
}
/** 버튼 줄 — [ [href, label, primary?], … ] 를 한 줄에 같은 높이로 */
function buttons(list) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px;"><tr>${list.map(([href, label, pri], i) => `${i ? '<td style="width:8px;"></td>' : ''}
        <td style="border-radius:6px;${pri ? 'background:#0B1B3F;border:1px solid #0B1B3F;' : 'border:1px solid #0B1B3F;'}"><a href="${esc(href)}" style="display:inline-block;padding:12px 20px;color:${pri ? '#FFFFFF' : '#0B1B3F'};text-decoration:none;font-size:15px;font-weight:700;line-height:20px;">${esc(label)}</a></td>`).join('')}
      </tr></table>`;
}
const button = (href, label) => `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px;display:inline-table;"><tr>
        <td style="background:#0B1B3F;border-radius:6px;"><a href="${esc(href)}" style="display:inline-block;padding:12px 20px;color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:700;">${esc(label)}</a></td>
      </tr></table>`;
/** 메일 한 장의 틀 */
function shell({ title, kicker, heading, lead, body, note, footer }) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#EDF1F9;">
  <div style="display:none;max-height:0;overflow:hidden;">${esc(lead.replace(/\n/g, ' '))}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDF1F9;"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #CFD9EA;border-radius:8px;overflow:hidden;font-family:'Pretendard',-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;">
      <tr><td height="60" style="background:#16306B;border-bottom:3px solid #D9B56A;font-size:0;line-height:0;">${baseUrl() ? `<img src="${esc(baseUrl() + '/img/mail-mosaic.jpg')}" width="560" height="60" alt="" style="display:block;border:0;width:100%;height:60px;object-fit:cover;">` : ''}</td></tr>
      <tr><td style="padding:24px 26px 0;">
        <div style="font-size:13.5px;color:#8F6A1F;font-weight:700;">${esc(kicker)}</div>
        <div style="margin-top:6px;padding-bottom:16px;border-bottom:2px solid #0B1B3F;font-size:23px;line-height:1.45;color:#0B1B3F;font-weight:700;">${esc(heading)}</div>
      </td></tr>
      <tr><td style="padding:18px 26px 8px;">
        <p style="margin:0 0 18px;font-size:15.5px;line-height:1.65;color:#0B1B3F;">${esc(lead).replace(/\n/g, '<br>')}</p>
        ${body}
        <p style="margin:26px 0 0;padding:12px 14px;background:#EDF1F9;border-radius:6px;font-size:13.5px;line-height:1.6;color:#33456B;">${note}</p>
      </td></tr>
      <tr><td style="padding:18px 26px 24px;font-size:12.5px;line-height:1.6;color:#4A5A7A;">
        <b style="color:#1B4A8F;">영락 50년, 영원한 기쁨이 있는 교회</b><br>
        ${esc(footer)}<br>
        해외한인장로회 토론토영락교회 · 650 McNicoll Ave. Toronto, ON
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

/**
 * 연습 안내 메일 (화요일) — { subject, html, text, push, ready }
 * 콘티가 다 안 올라온 예배는 곡 대신 "준비 중". o.followup = 콘티가 다 올라온 뒤 다시 보내는 메일 (제목 · 첫 줄이 다름)
 */
async function compose(p, today, o = {}) {
  const [songRows, sheetRows, assign, offs, members] = await Promise.all([sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('악보저장소'), sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), teamMembers(p.team)]);
  const A = assign.filter((r) => r['팀ID'] === p.team), O = offs.filter((r) => r['팀ID'] === p.team);
  const pastors = new Set(members.filter((m) => honorific.isPastorRoles(m['역할'])).map((m) => String(m['이름']).trim()));
  const you = p.pastor ? `${p.name} 목사님` : `${p.name}님`;
  const first = p.items[0];
  const contiNames = (it) => it.mine.map((x) => pv.targetName(x.t)).join(' · ');
  const posOf = (it) => Array.from(new Set([].concat(...it.mine.map((x) => x.pos))));
  const when = (g) => [timeSettings.fmt(g.time), g.place].filter(Boolean).join(' ');
  const dw = dayWord(first.g.date, today), short = dw.replace(/^이번주 /, '이번 ');      // "이번주 금요일" · "이번 금요일"
  const readyOf = (it) => it.mine.every((x) => contiState(songRows, sheetRows, p.team, x.t).ready);
  const allReady = p.items.every(readyOf), noneReady = !p.items.some(readyOf);
  const heading = o.followup ? `${short} 연습 콘티가 올라왔어요` : `${dw} 연습 있습니다`;
  const subject = `[${p.team}] ${heading} — ${mdShort(first.g.date)} ${when(first.g)}`;
  const blocks = [], texts = [];
  for (const it of p.items) {
    const ready = readyOf(it);
    const g = it.g;
    const href = baseUrl() + `/practice-conti?team=${encodeURIComponent(p.team)}&pd=${encodeURIComponent(g.date)}`;
    const ev = pv.calEvent(p.team, g, it.mine.map((x) => ({ name: pv.targetName(x.t), pos: x.pos })), baseUrl());
    const google = pv.googleCalUrl(ev), ics = calLink(p.team, g.date, p.name);
    const songs = it.mine.map((x) => ({ name: pv.targetName(x.t), s: songsOf(songRows, p.team, x.t), lineup: lineupOf(x.t, A, O, 'prac') }));
    const yt = ready ? ytPlaylist(songs.map((x) => x.s)) : '';
    blocks.push(dateCard(g.date, timeSettings.fmt(g.time), [g.place, `${contiNames(it)} 콘티`], posOf(it))
      + songs.map(({ name, s, lineup }) => (ready ? songTable(name, s) : pendingBox(name)) + lineupTable(songs.length > 1 ? `${name} · 함께 서는 분` : '함께 서는 분', lineup, p.name, pastors)).join('')
      + buttons([[href, '연습 콘티 열기', true]].concat(yt ? [[yt, '유튜브로 전곡 듣기', false]] : []))
      + `<p style="margin:12px 0 0;font-size:13.5px;color:#4A5A7A;">캘린더에 넣기 · <a href="${esc(google)}" style="color:#0B1B3F;font-weight:700;">구글 캘린더</a> · <a href="${esc(ics)}" style="color:#0B1B3F;font-weight:700;">아이폰 · 맥 캘린더</a></p>`);
    texts.push(`■ ${mdShort(g.date)}(${WD[dowOf(g.date)]}) ${when(g)} — ${contiNames(it)} 콘티${posOf(it).length ? ' (' + posOf(it).join(' · ') + ')' : ''}\n`
      + songs.map(({ name, s, lineup }) => `  ${name} 콘티: ${ready ? songText(s) : '준비 중 (다 올라오면 다시 알려 드려요)'}` + (lineup.length ? `\n  함께 서는 분: ${lineupText(lineup, pastors)}` : '')).join('\n') + `\n  연습 콘티: ${href}` + (yt ? `\n  유튜브로 전곡 듣기: ${yt}` : '') + `\n  구글 캘린더: ${google}\n  아이폰 캘린더: ${ics}`);
  }
  const lead = o.followup ? `${you}, ${short} 연습할 ${contiNames(first)} 콘티와 악보가 다 올라왔어요.\n아래 곡으로 미리 준비해 주세요.`
    : noneReady ? `${you}, ${short} 연습 있습니다.\n${contiNames(first)} 콘티를 연습해요. 콘티는 아직 준비 중이라, 올라오면 다시 알려 드릴게요.`
    : `${you}, ${short} 연습 있습니다.\n${contiNames(first)} 콘티를 연습해요 — 아래 곡으로 미리 준비해 주세요.`;
  const pdfTargets = [].concat(...p.items.filter(readyOf).map((it) => it.mine.map((x) => x.t)));
  const html = shell({ title: subject, kicker: `${p.team} · 연습 안내`, heading, lead, body: blocks.join('<div style="height:28px;"></div>') + pdfNote(pdfTargets.length),
    note: '연습에 오기 어려우면 스케줄표에서 그 날을 <b>연습 불참</b>으로 표시해 주세요. 인도자와 팀이 미리 알 수 있어요.',
    footer: `이 메일은 ${p.team} 스케줄표에서 이번 주 연습에 편성된 분께 매주 화요일 아침 자동으로 보내져요.` });
  const text = `${lead}\n\n${texts.join('\n\n')}\n\n연습에 오기 어려우면 스케줄표에서 그 날을 '연습 불참'으로 표시해 주세요.\n— ${p.team} · 토론토영락교회 찬양팀 허브`;
  const shortNames = (it) => it.mine.map((x) => (x.t.event ? x.t.name : mdShort(x.t.date) + ' 주일')).join(' · ');
  const push = { title: o.followup ? `${short} 연습 콘티가 올라왔어요` : `${short}, 연습 있습니다 · ${mdShort(first.g.date)}`,
    body: `${when(first.g)} · ${shortNames(first)} 콘티${noneReady ? ' (준비 중)' : ''}${posOf(first).length ? ' · ' + posOf(first).join(' · ') : ''}`,
    url: `/practice-conti?team=${encodeURIComponent(p.team)}&pd=${encodeURIComponent(first.g.date)}` };
  return { subject, html, text, push, fromName: fromName(p.team), ready: allReady, pdfTargets };
}

/* ---------------------------------------------------------------- 주일 안내 (토요일 아침) */
/** 그 주일(date)에 서는 사람 — '주일만 불참' · '둘 다 불참'은 빼요 */
async function planSunday(team, date) {
  const [assign, offs, members] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), teamMembers(team)]);
  const A = assign.filter((r) => r['팀ID'] === team && !r['행사ID'] && r['날짜'] === date);
  const off = new Set(offs.filter((r) => r['팀ID'] === team && String(r['날짜']) === date && String(r['구분'] || '').trim() !== '연습').map((r) => String(r['이름'] || '').trim()));
  const byName = new Map();
  A.forEach((r) => { const n = String(r['이름'] || '').trim(), pos = canonicalPosition(String(r['포지션'] || '').trim()); if (!n || !pos) return; const l = byName.get(n) || byName.set(n, []).get(n); if (!l.includes(pos)) l.push(pos); });
  const lineup = ALL_POSITIONS.filter((pos) => !MAIL_HIDE_POS.includes(pos)).map((pos) => ({ pos, names: Array.from(byName.entries()).filter(([n, ps]) => ps.includes(pos) && !off.has(n)).map(([n]) => n) })).filter((x) => x.names.length);
  const pastors = members.filter((m) => honorific.isPastorRoles(m['역할'])).map((m) => String(m['이름']).trim());
  return members.map((m) => ({ m, name: String(m['이름']).trim() })).filter((x) => byName.has(x.name) && !off.has(x.name))
    .map((x) => ({ team, date, name: x.name, email: String(x.m['이메일']).trim().toLowerCase(), pastor: honorific.isPastorRoles(x.m['역할']), pos: byName.get(x.name), lineup, pastors }));
}
/** 주일 안내 메일 — { subject, html, text, push } */
async function composeSunday(p, today) {
  const [songRows, ts] = await Promise.all([sheetsDb.readAll('찬양콘티'), timeSettings.get(p.team)]);
  const you = p.pastor ? `${p.name} 목사님` : `${p.name}님`;
  const s = songsOf(songRows, p.team, { date: p.date, event: '' });
  const chg = songChanges(s, p.snap !== undefined ? p.snap : await readSnap(p.team, { date: p.date, event: '' }));
  const dw = dayWord(p.date, today);
  const when = dw === '내일' ? '내일 주일' : mdShort(p.date) + ' 주일';
  const heading = `${when}, ${p.team} ${posPhrase(p.pos)} 섬기는 주일입니다.`;
  const subject = heading;
  const meet = timeSettings.fmt(ts.rehearsal), worship = timeSettings.fmt(ts.worship);
  const href = baseUrl() + `/conti?team=${encodeURIComponent(p.team)}&date=${encodeURIComponent(p.date)}`;
  const live = baseUrl() + `/conti/practice?team=${encodeURIComponent(p.team)}&date=${encodeURIComponent(p.date)}`;
  const pastors = new Set(p.pastors || []);
  const yt = ytPlaylist([s]);
  const recs = practiceRecs(await sheetsDb.readAll('녹음'), p.team, { date: p.date, event: '' });
  const body = dateCard(p.date, `리허설 모임 ${meet}`, [`예배 ${worship}${ts.place ? ' · ' + ts.place : ''}`], p.pos)
    + (chg && chg.count ? `<p style="margin:18px 0 0;padding:10px 12px;background:#F7EEE2;font-size:14px;line-height:1.55;color:#5C3A14;"><b style="color:#8A4A12;">연습 뒤 바뀐 곳 ${chg.count}곳</b> — 아래 <b style="color:#8A4A12;">변경</b> 표시를 확인해 주세요.</p>` : '')
    + songTable(`${mdShort(p.date)} 주일`, s, chg) + lineupTable('함께 서는 분', p.lineup, p.name, pastors) + recList(recs)
    + buttons([[href, '예배 콘티 열기', true], [live, '라이브 악보', false]])
    + (yt ? buttons([[yt, '유튜브로 전곡 듣기', false]]).replace('margin:22px 0 4px', 'margin:8px 0 4px') : '');
  const lead = `${you}, ${when}, ${p.team} 섬기는 주일입니다.\n리허설 모임은 ${meet}, 예배는 ${worship}이에요.`;
  const pdfTargets = s.conti.length + s.final.length + s.closing.length ? [{ date: p.date, event: '' }] : [];
  const html = shell({ title: subject, kicker: `${p.team} · 주일 안내`, heading, lead, body: body + pdfNote(pdfTargets.length),
    note: '내일 서기 어려운 일이 생기면 인도자께 바로 알려 주세요. 스케줄표에서 그 날을 <b>주일 불참</b>으로 표시하면 팀도 함께 볼 수 있어요.',
    footer: `이 메일은 ${p.team} 스케줄표에서 이번 주일에 편성된 분께 매주 토요일 아침 자동으로 보내져요.` });
  const text = `${lead}\n\n■ ${mdShort(p.date)}(주일) 리허설 ${meet} · 예배 ${worship}${ts.place ? ' · ' + ts.place : ''} — ${p.pos.join(' · ')}\n  콘티: ${songText(s)}${changeText(s, chg)}\n  함께 서는 분: ${lineupText(p.lineup, pastors)}\n  예배 콘티: ${href}${yt ? `\n  유튜브로 전곡 듣기: ${yt}` : ''}${recs.length ? '\n  연습 녹음: ' + recs.map((r) => `${r.title} ${r.url}`).join(' · ') : ''}\n\n— ${p.team} · 토론토영락교회 찬양팀 허브`;
  const push = { title: heading, body: `리허설 모임 ${meet} · 예배 ${worship}${chg && chg.count ? ` · 연습 뒤 바뀐 곳 ${chg.count}곳` : ''}`, url: `/conti?team=${encodeURIComponent(p.team)}&date=${encodeURIComponent(p.date)}` };
  return { subject, html, text, push, fromName: fromName(p.team), pdfTargets };
}

/* ---------------------------------------------------------------- 악보 PDF 첨부 — 콘티 화면 「PDF 악보」와 같은 패키지 (콘티가 다 올라온 예배만) */
function pdfNote(n) {
  return n ? `<p style="margin:18px 0 0;font-size:13.5px;line-height:1.6;color:#33456B;"><b style="color:#0B1B3F;">악보 PDF${n > 1 ? ' ' + n + '개' : ''}를 첨부했어요.</b> 표지 + 곡마다 악보 · 인쇄용 US Letter</p>` : '';
}
/** m.pdfTargets 의 PDF 들 → mailer 첨부 목록. 만들다 실패하면 그 PDF 만 빼고 (메일은 그대로 감) */
async function attachmentsOf(team, m) {
  const out = [];
  for (const t of (m && m.pdfTargets) || []) {
    try {
      const pkg = await require('../routes/conti').buildPackageFor(require('./appRef').get(), team, { date: t.date || '', event: t.event || '' });
      out.push({ filename: pkg.name + '.pdf', content: pkg.pdf });
    } catch (e) { console.error('[안내 메일 PDF 첨부 실패]', team, t.date, e && e.message); }
  }
  return out;
}

/* ---------------------------------------------------------------- 보내기 */
/* ---------------------------------------------------------------- 보내기 — 화요일 = 연습 안내 · 토요일 = 주일 안내 */
const KINDS = {
  prac: { dow: 2, flag: '연습안내', sent: '연습안내보냄:', label: '연습 안내', push: '연습' },
  sun: { dow: 6, flag: '주일안내', sent: '주일안내보냄:', label: '주일 안내', push: '주일' },
};
async function enabledKind(kind) { return String(await sheetsDb.getSetting(KINDS[kind].flag, '')).trim() === '켜짐'; }
async function setEnabledKind(kind, on) { await setSetting(KINDS[kind].flag, on ? '켜짐' : '꺼짐', `${KINDS[kind].label} 메일 · 푸시 (${kind === 'prac' ? '화요일' : '토요일'} 아침) — 관리에서 켜고 끔`); }
async function lastSentKind(kind, team) { return String(await sheetsDb.getSetting(KINDS[kind].sent + team, '') || ''); }

/** 이 팀 · 이 종류의 받는 사람과 메일 */
async function jobs(kind, team, today) {
  if (kind === 'prac') {
    const people = await plan(team, today, prac.addDays(mondayOf(today), 6));
    return Promise.all(people.map(async (p) => ({ p, m: await compose(p, today) })));
  }
  const sunday = prac.addDays(today, (7 - dowOf(today)) % 7);
  const people = await planSunday(team, sunday);
  return Promise.all(people.map(async (p) => ({ p, m: await composeSunday(p, today) })));
}

/**
 * 지금 보내기 (관리 화면) — 요일 · 시각 · 켜짐 여부와 상관없이 바로. 연습 = 오늘부터 7일 안의 연습, 주일 = 다음 주일(오늘이 주일이면 오늘).
 * @param {{mail?:boolean, push?:boolean, changed?:boolean}} o  changed: 제목 앞에 [변경] (연습 시간 · 날짜가 바뀌어 다시 알릴 때)
 */
async function sendNow(kind, team, o = {}) {
  const K = KINDS[kind], today = week.todayStr();
  let list;
  if (kind === 'prac') {
    const people = await plan(team, today, prac.addDays(today, 6));
    list = await Promise.all(people.map(async (p) => ({ p, m: await compose(p, today) })));
  } else list = await jobs('sun', team, today);
  let pushed = 0, mailed = 0, failed = 0;
  const tag = o.changed ? '[변경] ' : '';
  const to = [];
  for (const { p, m } of list) {
    const t = { n: p.name, p: 0, m: 0 }; to.push(t);
    if (o.push !== false) {
      try { const r = await notify.send(team, { kind: K.push, title: tag + m.push.title, body: m.push.body, url: m.push.url, by: `관리 (${K.label} 지금 보내기)`, to: [p.email] }); if (r && r.sent) { pushed++; t.p = 1; } } catch (e) { console.error(`[${K.label} 지금 보내기 푸시 실패]`, p.name, e && e.message); }
    }
    if (o.mail !== false && mailer.configured() && await mailPref.wants(p.email)) {
      try { await mailer.send({ to: p.email, subject: tag + m.subject, html: m.html, text: m.text, fromName: m.fromName, attachments: await attachmentsOf(team, m) }); mailed++; t.m = 1; } catch (e) { failed++; t.m = -1; console.error(`[${K.label} 지금 보내기 메일 실패]`, p.name, e && e.message); }
    }
  }
  await logSend(team, { kind, by: o.by || '관리 · 지금 보내기', subject: list[0] ? tag + list[0].m.subject : '', via: o.push === false ? 'mail' : o.mail === false ? 'push' : 'both', pushed, mailed, failed, to });
  if (kind === 'prac') await markReady(team, today, prac.addDays(today, 6));
  console.log(`[${K.label} 지금 보내기] ${team} — ${list.length}명 · 푸시 ${pushed} · 메일 ${mailed}${failed ? ' · 실패 ' + failed : ''}`);
  return { people: list.map((x) => x.p.name), pushed, mailed, failed };
}

let running = null;
/**
 * 오늘이 그 요일(화 = 연습 · 토 = 주일)이고 아침 9시가 지났고, 켜져 있고, 이번 주에 아직 안 보냈으면 보냄.
 * @param {{now?:string, kinds?:string[]}} o
 */
async function run(o = {}) {
  const today = o.now || week.todayStr();
  const hour = o.hour != null ? o.hour : Number(new Date().toLocaleString('en-US', { timeZone: 'America/Toronto', hour: '2-digit', hour12: false }));
  const out = [];
  for (const kind of o.kinds || Object.keys(KINDS)) {
    const K = KINDS[kind];
    if (dowOf(today) !== K.dow) { out.push({ kind, ran: false, why: '보낼 요일이 아님' }); continue; }
    if (hour < SEND_HOUR) { out.push({ kind, ran: false, why: `아직 ${SEND_HOUR}시 전` }); continue; }
    if (!(await enabledKind(kind))) { out.push({ kind, ran: false, why: '꺼져 있음' }); continue; }
    for (const team of await activeTeams()) {
      if ((await lastSentKind(kind, team)) === today) { out.push({ kind, team, ran: false, why: '이미 보냄' }); continue; }
      await setSetting(K.sent + team, today, `${K.label}를 보낸 날 (같은 날 두 번 안 가게)`);     // 먼저 적어 둠 — 겹쳐 불려도 두 번 안 감
      const list = await jobs(kind, team, today);
      let pushed = 0, mailed = 0, failed = 0;
      const to = [];
      for (const { p, m } of list) {
        const t = { n: p.name, p: 0, m: 0 }; to.push(t);
        try { const r = await notify.send(team, { kind: K.push, title: m.push.title, body: m.push.body, url: m.push.url, by: `자동 (${K.label})`, to: [p.email] }); if (r && r.sent) { pushed++; t.p = 1; } } catch (e) { console.error(`[${K.label} 푸시 실패]`, p.name, e && e.message); }
        if (mailer.configured() && await mailPref.wants(p.email)) {
          try { await mailer.send({ to: p.email, subject: m.subject, html: m.html, text: m.text, fromName: m.fromName, attachments: await attachmentsOf(team, m) }); mailed++; t.m = 1; } catch (e) { failed++; t.m = -1; console.error(`[${K.label} 메일 실패]`, p.name, e && e.message); }
        }
      }
      if (list.length) await logSend(team, { kind, by: '자동', subject: list[0].m.subject, via: 'both', pushed, mailed, failed, to });
      console.log(`[${K.label}] ${team} ${today} — ${list.length}명 · 푸시 ${pushed} · 메일 ${mailed}${failed ? ' · 실패 ' + failed : ''}`);
      out.push({ kind, team, ran: true, people: list.length, pushed, mailed, failed });
      if (kind === 'prac') await markReady(team, today, prac.addDays(mondayOf(today), 6));
    }
  }
  if (!o.kinds || o.kinds.includes('prac')) out.push(...(await followUps(today, o.nowMs)));
  return { ran: out.some((x) => x.ran), teams: out };
}

/** 지금 콘티가 다 올라와 있는 연습은 "보냄" 으로 적고 곡 정보를 기록 (그 뒤로는 다시 안 보냄) */
async function markReady(team, from, to) {
  const [songRows, sheetRows, gs] = await Promise.all([sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('악보저장소'), pv.groups(team, from, to)]);
  for (const g of gs) {
    if (!g.targets.every((t) => contiState(songRows, sheetRows, team, t).ready)) continue;
    if (await sheetsDb.getSetting(READY_KEY(team, g.date), '')) continue;
    await setSetting(READY_KEY(team, g.date), new Date().toISOString(), '연습 콘티를 곡과 함께 안내한 시각 (다시 안 보내게)');
    for (const t of g.targets) await snapSongs(songRows, team, t);
  }
}
const READY_KEY = (team, pd) => `연습콘티안내:${team}:${pd}`;
/**
 * 화요일 안내 때 콘티가 준비 중이던 연습 — 곡 · 악보가 다 올라오고 마지막으로 올린 지 1시간이 지나면 "연습 콘티가 올라왔어요" 를 한 번.
 * 이번 주 화요일 안내를 보낸 뒤 · 연습 날까지만.
 */
async function followUps(today, nowMs) {
  const out = [], now = nowMs || Date.now();
  if (!(await enabledKind('prac'))) return out;
  const mon = mondayOf(today), sun = prac.addDays(mon, 6);
  for (const team of await activeTeams()) {
    const sent = await lastSentKind('prac', team);
    if (!sent || sent < mon || sent > sun) continue;                     // 이번 주 화요일 안내가 아직이면 (그때 곡과 함께 나감)
    const [songRows, sheetRows, gs] = await Promise.all([sheetsDb.readAll('찬양콘티'), sheetsDb.readAll('악보저장소'), pv.groups(team, today, sun)]);
    for (const g of gs) {
      if (await sheetsDb.getSetting(READY_KEY(team, g.date), '')) continue;
      const st = g.targets.map((t) => contiState(songRows, sheetRows, team, t));
      if (!st.every((x) => x.ready)) continue;
      const last = Math.max(...st.map((x) => x.last));
      if (now - last < READY_WAIT) { out.push({ kind: 'prac-ready', team, date: g.date, ran: false, why: '마지막 업로드 1시간 전' }); continue; }
      await setSetting(READY_KEY(team, g.date), new Date(now).toISOString(), '연습 콘티를 곡과 함께 안내한 시각 (다시 안 보내게)');
      for (const t of g.targets) await snapSongs(songRows, team, t);
      const people = (await plan(team, g.date, g.date));
      let pushed = 0, mailed = 0, failed = 0, subj = '';
      const to = [];
      for (const p of people) {
        const m = await compose(p, today, { followup: true }); subj = subj || m.subject;
        const t = { n: p.name, p: 0, m: 0 }; to.push(t);
        try { const r = await notify.send(team, { kind: '연습', title: m.push.title, body: m.push.body, url: m.push.url, by: '자동 (연습 콘티 올라옴)', to: [p.email] }); if (r && r.sent) { pushed++; t.p = 1; } } catch (e) { console.error('[연습 콘티 안내 푸시 실패]', p.name, e && e.message); }
        if (mailer.configured() && await mailPref.wants(p.email)) {
          try { await mailer.send({ to: p.email, subject: m.subject, html: m.html, text: m.text, fromName: m.fromName, attachments: await attachmentsOf(team, m) }); mailed++; t.m = 1; } catch (e) { failed++; t.m = -1; console.error('[연습 콘티 안내 메일 실패]', p.name, e && e.message); }
        }
      }
      if (people.length) await logSend(team, { kind: 'prac', by: '자동 · 콘티 올라옴', subject: subj, via: 'both', pushed, mailed, failed, to });
      console.log(`[연습 콘티 올라옴] ${team} ${g.date} — ${people.length}명 · 푸시 ${pushed} · 메일 ${mailed}${failed ? ' · 실패 ' + failed : ''}`);
      out.push({ kind: 'prac-ready', team, date: g.date, ran: true, people: people.length, pushed, mailed, failed });
    }
  }
  return out;
}
function ensure(o) { if (!running) running = run(o).catch((e) => { console.error('[자동 안내 실패]', e && e.message); return { ran: false, why: e && e.message, teams: [] }; }).finally(() => { running = null; }); return running; }
/** 서버가 깨어 있을 때 — 15분마다 확인 */
function start() { setTimeout(() => ensure(), 120000); setInterval(() => ensure(), 15 * 60 * 1000).unref(); }

/**
 * 미리보기 — kind 'prac': 이 사람의 다음 연습 · 'sun': 이 사람이 서는 다음 주일 (없으면 가장 가까운 것으로 견본)
 * @returns {Promise<null|{subject,html,text,push,sample:boolean,to:string}>}
 */
async function preview(team, member, kind) {
  const today = week.todayStr();
  const name = String(member['이름'] || '').trim();
  const me = { name, email: String(member['이메일'] || ''), pastor: honorific.isPastorRoles(member['역할']) };
  if (kind === 'sun') {
    const first = prac.addDays(today, (7 - dowOf(today)) % 7);
    for (let i = 0; i < 6; i++) {
      const d = prac.addDays(first, i * 7);
      const hit = (await planSunday(team, d)).find((x) => x.name === name);
      if (hit) return Object.assign(await composeSunday(hit, prac.addDays(d, -1)), { sample: false, to: hit.email });
    }
    const any = (await planSunday(team, first))[0];
    const p = Object.assign({ team, date: first, pos: ['(포지션)'], lineup: any ? any.lineup : [], pastors: any ? any.pastors : [] }, me);
    return Object.assign(await composeSunday(p, prac.addDays(first, -1)), { sample: true, to: me.email });
  }
  const all = await plan(team, today, prac.addDays(today, 28));
  let p = all.find((x) => x.name === name), sample = false;
  if (p) p = Object.assign({}, p, { items: [p.items[0]] });
  else {
    const g = (await pv.groups(team, today, prac.addDays(today, 28)))[0];
    if (!g) return null;
    sample = true;
    p = Object.assign({ team, items: [{ g, mine: g.targets.map((t) => ({ t, pos: ['(포지션)'] })) }] }, me);
  }
  const tue = prac.addDays(mondayOf(p.items[0].g.date), 1);
  const m = await compose(p, tue > today && tue <= p.items[0].g.date ? tue : today);
  return Object.assign(m, { sample, to: p.email });
}

module.exports = { attachmentsOf, shell, dateCard, buttons, fromName, lineupTable, fmtForm, esc, mdShort, setSetting, activeTeams, READY_WAIT, dowOf, pastLog, sendLog, logSend, contiState, songChanges, snapSongs, followUps, markReady, songsOf, lineupOf, lineupText, ytPlaylist, practiceRecs, teamMembers, posPhrase, sendNow, run, ensure, start, preview, plan, planSunday, compose, composeSunday, KINDS, enabledKind, setEnabledKind, lastSentKind, calSig, mondayOf };
