/**
 * 주일 외 예배(특새 · 송구영신 · 부흥회 …) 자동 메일 — 콘티(곡 + 곡마다 악보)가 다 올라오고 마지막으로 올린 지 1시간이 지나면
 *   · 미디어팀: 콘티 + 악보 PDF (lib/mediaMail 과 같은 메일 · 버튼으로 이미 보냈고 그 뒤 안 바뀌었으면 건너뜀)
 *   · 그날 서는 사람: 폰 알림 + 이메일(악보 PDF 첨부) — 불참으로 표시한 사람은 빼고. 보낸 뒤 새로 편성된 사람에게도 한 번
 *   · 전날 오후 6시 이후: 그 사이 콘티가 바뀌었으면 바뀐 곳을 표시한 [변경] 메일을 한 번 더 (안 바뀌었으면 안 보냄)
 *   · 아침 7시 ~ 밤 11시에만. 예배가 시작했으면(시간을 안 적었으면 그날 낮 12시부터) 안 보냄
 *   · 켜고 끄기: '설정' 탭 '주일외메일' = 꺼짐 (관리에서). 기본은 켜짐. 미디어팀 메일이 꺼져 있으면 미디어팀에는 안 감
 *   · 보낸 기록: '설정' 탭 '주일외안내보냄:<팀>:ev-<ID>' = { at, snap, names, tries, checkedAt }
 */
const sheetsDb = require('./sheetsDb');
const week = require('./weekUtil');
const prac = require('./practice');
const notify = require('./notify');
const mailer = require('./mailer');
const mailPref = require('./mailPref');
const honorific = require('./honorific');
const timeSettings = require('./timeSettings');
const mm = require('./mediaMail');
const pr = require('./practiceReminder');
const { canonicalPosition } = require('./positions');
const { esc, mdShort } = pr;

const ON_KEY = '주일외메일', FROM = 7, UNTIL = 23, CHANGE_HOUR = 18, MAX_TRY = 3;
const SENT_KEY = (team, ev) => `주일외안내보냄:${team}:ev-${ev['ID']}`;
const base = () => String(process.env.BASE_URL || '').replace(/\/+$/, '');
const nameOf = (ev) => String(ev['이름'] || '').trim() || '주일 외 예배';
const WD = '일월화수목금토';

async function enabled() { return String(await sheetsDb.getSetting(ON_KEY, '') || '').trim() !== '꺼짐'; }
async function setEnabled(on) { return pr.setSetting(ON_KEY, on ? '켜짐' : '꺼짐', '주일 외 예배 콘티가 다 올라오면 미디어팀 · 서는 사람에게 자동 메일 — 관리에서 켜고 끔'); }
async function record(team, ev) { try { const v = await sheetsDb.getSetting(SENT_KEY(team, ev), ''); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
const save = (team, ev, rec) => pr.setSetting(SENT_KEY(team, ev), JSON.stringify(rec), '주일 외 예배 안내를 보낸 기록 (같은 사람에게 두 번 안 가게 · 바뀐 곳 비교)');

/** 이 팀의 다가오는 주일 외 예배 (오늘 포함) */
async function upcoming(team, today) {
  return (await sheetsDb.readAll('특별예배')).filter((r) => r['팀ID'] === team && r['ID'] && String(r['날짜'] || '') >= (today || week.todayStr()))
    .sort((a, b) => String(a['날짜']).localeCompare(String(b['날짜'])) || String(a['예배시간'] || '').localeCompare(String(b['예배시간'] || '')));
}
/** 그 예배에 서는 사람 — 예배 불참 · 둘 다 불참은 빼고, 이메일이 있는 회원만 */
async function people(team, ev) {
  const [assign, offs, members] = await Promise.all([sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), pr.teamMembers(team)]);
  const off = new Set(offs.filter((r) => r['팀ID'] === team && String(r['날짜']) === 'ev-' + ev['ID'] && String(r['구분'] || '').trim() !== '연습').map((r) => String(r['이름'] || '').trim()));
  const by = new Map();
  assign.filter((r) => r['팀ID'] === team && r['행사ID'] === ev['ID']).forEach((r) => {
    const n = String(r['이름'] || '').trim(), pos = canonicalPosition(String(r['포지션'] || '').trim()); if (!n || !pos || off.has(n)) return;
    const l = by.get(n) || by.set(n, []).get(n); if (!l.includes(pos)) l.push(pos);
  });
  const seen = new Set();
  return members.map((m) => ({ name: String(m['이름']).trim(), email: String(m['이메일']).trim().toLowerCase(), pastor: honorific.isPastorRoles(m['역할']) }))
    .filter((p) => by.has(p.name) && !seen.has(p.email) && seen.add(p.email)).map((p) => Object.assign(p, { pos: by.get(p.name) }));
}

/** 서는 사람에게 갈 메일 한 통 — { subject, html, text, push } */
function compose(team, ev, p, g, pkg, chg, last) {
  const date = ev['날짜'], dt = new Date(date + 'T12:00:00'), name = nameOf(ev);
  const dayK = `${dt.getMonth() + 1}월 ${dt.getDate()}일 ${dt.getDay() === 0 ? '주일' : WD[dt.getDay()] + '요일'}`;
  const you = p.pastor ? `${p.name} 목사님` : `${p.name}님`, q = `team=${encodeURIComponent(team)}&event=${encodeURIComponent(ev['ID'])}`;
  const heading = chg ? `${name} 콘티가 바뀌었어요` : `${name} 콘티가 올라왔어요`;
  const subject = `${chg ? '[변경] ' : ''}[${team}] ${mdShort(date)} ${name} 콘티 · 악보 PDF`;
  const lead = chg ? `${you}, ${dayK} ${name} 콘티가 바뀌어서 새 악보 PDF를 다시 보내 드려요.\n이 메일의 PDF로 준비해 주세요.`
    : `${you}, ${dayK} ${name}에 ${pr.posPhrase(p.pos)} 섬겨요.\n콘티와 악보가 다 올라왔으니 아래 곡으로 미리 준비해 주세요.`;
  const { worship, rehearsal } = g.ts, yt = pr.ytPlaylist([g.s]), href = `${base()}/conti?${q}`, live = `${base()}/conti/practice?${q}`;
  const lines = [worship && rehearsal ? `리허설 ${rehearsal}` : '', `찬양 ${g.s.conti.length + g.s.final.length + g.s.closing.length}곡`];
  const body = pr.dateCard(date, [name, worship || (rehearsal && '리허설 ' + rehearsal)].filter(Boolean).join(' · '), lines, p.pos)
    + (chg ? `<p style="margin:18px 0 0;padding:10px 12px;background:#F7EEE2;font-size:14px;line-height:1.6;color:#5C3A14;"><b style="color:#8A4A12;">바뀐 곳 ${chg.count}곳</b><br>${chg.summary.map(esc).join('<br>')}</p>` : '')
    + mm.songList(g.s, chg) + (pkg ? mm.attachBox(pkg.name, pkg.pages || 0) : '') + pr.lineupTable('함께 서는 분', g.lineup, p.name, g.pastors)
    + pr.buttons([[href, '콘티 열기', true], [live, '라이브 악보', false]]) + (yt ? pr.buttons([[yt, '유튜브로 전곡 듣기', false]]).replace('margin:22px 0 4px', 'margin:8px 0 4px') : '');
  const html = pr.shell({ title: subject, kicker: `${team} · 주일 외 예배 안내`, heading, lead, body,
    note: '서기 어려운 일이 생기면 인도자께 바로 알려 주세요.' + (chg || last ? '' : ' 콘티가 바뀌면 전날 오후 6시에 바뀐 곳과 새 PDF를 다시 보내 드려요.'),
    footer: `이 메일은 ${team} 스케줄표에서 이 예배에 편성된 분께 콘티가 다 올라오면 자동으로 보내져요.` });
  const all = g.s.conti.map((x, i) => [x, String(i + 1)]).concat(g.s.final.map((x) => [x, '설교 후']), g.s.closing.map((x) => [x, '폐회송']));
  const text = `${lead}${chg ? `\n\n바뀐 곳 ${chg.count}곳:\n` + chg.summary.map((l) => '  · ' + l).join('\n') : ''}\n\n■ ${dayK} ${name}${worship ? ' · 예배 ' + worship : ''}${rehearsal ? ' · 리허설 ' + rehearsal : ''} — ${p.pos.join(' · ')}\n`
    + all.map(([x, m]) => `  ${m}. ${x.title}${x.key ? ' · ' + x.key : ''}${x.bpm ? ' · ' + x.bpm + ' BPM' : ''}${x.form ? '\n     ' + pr.fmtForm(x.form) : ''}`).join('\n')
    + `\n  함께 서는 분: ${pr.lineupText(g.lineup, g.pastors)}\n\n콘티: ${href}\n라이브 악보: ${live}${yt ? '\n유튜브로 전곡 듣기: ' + yt : ''}\n— ${team} · 토론토영락교회 찬양팀 허브`;
  return { subject, html, text, fromName: pr.fromName(team),
    push: { title: `${mdShort(date)} ${heading}`, body: chg ? chg.summary.join(' / ').slice(0, 140) : [worship && '예배 ' + worship, p.pos.join(' · '), g.s.conti.map((x) => x.title).join(', ')].filter(Boolean).join(' · ').slice(0, 140), url: `/conti?${q}` } };
}

/** 여러 사람에게 — 폰 알림 + 메일. → { okNames, failNames } */
async function sendPeople(team, ev, list, g, chg, by, last) {
  let pkg = null; try { pkg = await mm.pdfFor(team, ev['날짜'], ev); } catch (e) { console.error('[주일 외 예배 메일 PDF 실패]', e && e.message); throw e; }      // 악보 없이 보내지 않고 다음에 다시
  const okNames = [], failNames = [], to = []; let pushed = 0, mailed = 0, subject = '';
  for (const p of list) {
    const m = compose(team, ev, p, g, pkg, chg, last), t = { n: p.name, p: 0, m: 0 }; subject = subject || m.subject; to.push(t);
    if (mailer.configured() && await mailPref.wants(p.email)) {
      try { await mailer.send({ to: p.email, subject: m.subject, html: m.html, text: m.text, fromName: m.fromName, attachments: [{ filename: pkg.name + '.pdf', content: pkg.pdf }] }); mailed++; t.m = 1; }
      catch (e) { t.m = -1; failNames.push(p.name); console.error('[주일 외 예배 메일 실패]', p.name, e && e.message); continue; }
    }
    okNames.push(p.name);
    try { const r = await notify.send(team, { kind: '주일 외', title: m.push.title, body: m.push.body, url: m.push.url, by: '자동 (주일 외 예배 안내)', to: [p.email] }); if (r && r.sent) { pushed++; t.p = 1; } } catch (e) { console.error('[주일 외 예배 푸시 실패]', p.name, e && e.message); }
  }
  if (list.length) await pr.logSend(team, { kind: 'event', by, subject, via: 'both', pushed, mailed, failed: failNames.length, to });
  console.log(`[주일 외 예배 메일] ${team} ${ev['날짜']} ${nameOf(ev)} — ${list.length}명 · 푸시 ${pushed} · 메일 ${mailed}${failNames.length ? ' · 실패 ' + failNames.length : ''}`);
  return { okNames, failNames };
}

function nowParts() {
  const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
  return { today: week.todayStr(), hour: h % 24, minute: m };
}
const started = (ev, t) => { if (ev['날짜'] !== t.today) return ev['날짜'] < t.today; const w = String(ev['예배시간'] || '').trim(), [h, m] = (/^\d{1,2}:\d{2}$/.test(w) ? w : timeSettings.parse(w) || '12:00').split(':').map(Number); return t.hour * 60 + t.minute >= h * 60 + m; };

async function one(team, ev, t, nowMs) {
  const date = ev['날짜'], out = { team, event: nameOf(ev), date };
  let rec = await record(team, ev);
  const g = await mm.gather(team, date, ev), list = await people(team, ev);
  const checkTime = t.today === date || (t.today === prac.addDays(date, -1) && t.hour >= CHANGE_HOUR);
  if (!g.state.ready) return Object.assign(out, { ran: false, why: '콘티 준비 중' + (g.state.missing.length ? ' (악보 없음: ' + g.state.missing.join(', ') + ')' : '') });
  if (nowMs - g.state.last < pr.READY_WAIT) return Object.assign(out, { ran: false, why: '마지막 업로드 1시간 전' });
  const r = { media: false, people: 0, failed: 0 };
  const first = !rec;
  if (!rec) rec = { at: new Date(nowMs).toISOString(), snap: g.snap, names: [], tries: {}, mediaTry: 0, media: false, checkedAt: checkTime ? new Date(nowMs).toISOString() : '' };
  // ① 바뀐 곳 — 전날 오후 6시 뒤에 한 번
  const doCheck = !first && checkTime && !rec.checkedAt, chg = doCheck ? mm.diff(rec.snap, g.snap) : null;
  if (doCheck) {
    const had = new Set(rec.names); rec.checkedAt = new Date(nowMs).toISOString();
    if (chg) { rec.snap = g.snap; rec.changedAt = rec.checkedAt; rec.media = false; rec.mediaTry = 0; }
    await save(team, ev, rec);                                              // 먼저 적어 둠 — 겹쳐 불려도 두 번 안 감
    if (chg) { const s = await sendPeople(team, ev, list.filter((p) => had.has(p.name)), g, chg, '자동 · 변경 확인'); r.people += s.okNames.length; r.failed += s.failNames.length; r.changed = true; }
  }
  // ② 미디어팀 — 버튼으로 이미 보냈으면 그 뒤 바뀐 것이 있을 때만
  if (!rec.media && rec.mediaTry < MAX_TRY && await mm.enabled() && !mm.isSending(team, date, ev)) {
    rec.mediaTry++; await save(team, ev, rec);
    try {
      const prev = await mm.lastSent(team, mm.keyOf(date, ev));
      const s = await mm.sendOne(team, date, Object.assign({ ev, by: '자동' }, prev ? { changedFrom: prev.snap, prevSig: prev.sig, onlyIfChanged: true } : {}));
      rec.media = true; r.media = !!s.sent;
    } catch (e) { console.error('[주일 외 예배 — 미디어팀 메일 실패]', e && e.message); r.failed++; }
    await save(team, ev, rec);
  }
  // ③ 서는 사람 — 아직 안 받은 사람
  const todo = list.filter((p) => !rec.names.includes(p.name) && (rec.tries[p.name] || 0) < MAX_TRY);
  if (todo.length) {
    todo.forEach((p) => { rec.tries[p.name] = (rec.tries[p.name] || 0) + 1; }); await save(team, ev, rec);
    const s = await sendPeople(team, ev, todo, g, null, first ? '자동 · 콘티 올라옴' : '자동 · 새로 편성된 분', !!rec.checkedAt);
    rec.names = rec.names.concat(s.okNames); s.okNames.forEach((n) => { delete rec.tries[n]; }); await save(team, ev, rec);
    r.people += s.okNames.length; r.failed += s.failNames.length;
  } else if (first) await save(team, ev, rec);
  return Object.assign(out, { ran: r.media || r.people > 0 }, r);
}
async function run(o = {}) {
  const t = Object.assign(nowParts(), o), nowMs = o.nowMs || Date.now(), out = [];
  if (t.hour < FROM || t.hour >= UNTIL) return out;
  if (!mailer.configured() || !(await enabled())) return out;
  for (const team of await pr.activeTeams()) {
    for (const ev of await upcoming(team, t.today)) {
      if (started(ev, t)) continue;
      try { out.push(await one(team, ev, t, nowMs)); } catch (e) { console.error('[주일 외 예배 메일 실패]', team, nameOf(ev), e && e.message); out.push({ team, event: nameOf(ev), ran: false, why: e && e.message }); }
    }
  }
  return out;
}
/** 관리 화면 — 다가오는 예배마다 보냈는지 · 무엇을 기다리는지 */
async function status(team) {
  const evs = (await upcoming(team)).slice(0, 12), out = [];
  for (const ev of evs) {
    const [rec, g, list] = await Promise.all([record(team, ev), mm.gather(team, ev['날짜'], ev), people(team, ev)]);
    out.push({ ev, name: nameOf(ev), rec, people: list.length, songs: g.state.songs, ready: g.state.ready, missing: g.state.missing });
  }
  return out;
}
/** 미리보기 — 서는 사람 한 명(본인이 서면 본인)에게 갈 메일 */
async function preview(team, id, me) {
  const ev = (await upcoming(team)).find((r) => r['ID'] === id); if (!ev) return { why: '예배를 찾지 못했어요' };
  const g = await mm.gather(team, ev['날짜'], ev); if (!g.state.songs) return { why: '콘티에 곡이 없어요' };
  const list = await people(team, ev), p = list.find((x) => x.name === me) || list[0] || { name: me || '팀원', pos: ['(포지션)'] };
  const pkg = await mm.pdfFor(team, ev['날짜'], ev);
  return { m: compose(team, ev, p, g, pkg, null), pkg, people: list.map((x) => x.name), state: g.state };
}
let running = null;
function ensure(o) { if (!running) running = run(o).catch((e) => { console.error('[주일 외 예배 메일 실패]', e && e.message); return []; }).finally(() => { running = null; }); return running; }
function start() { setTimeout(() => ensure(), 180000); setInterval(() => ensure(), 15 * 60 * 1000).unref(); }
module.exports = { run, ensure, start, enabled, setEnabled, status, preview, people, record, upcoming };
