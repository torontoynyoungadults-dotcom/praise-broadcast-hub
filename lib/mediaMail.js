/**
 * 미디어팀 메일 — 이번 주일 콘티 + 악보 PDF 패키지 첨부 → media@ynchurch.com ('설정' 탭 '미디어메일주소'로 바꿀 수 있음)
 *   · 금요일 오후 1시(토론토)부터: 콘티(곡 + 곡마다 악보)가 다 올라와 있고 마지막으로 올린 지 1시간이 지났으면 보냄.
 *     아직이면 기다렸다가 다 올라오면 그때 보냄 (주일 아침 10시까지).
 *   · 토요일 오후 6시: 보낸 뒤 곡 · 순서 · Key · BPM · 송폼 · 악보가 바뀌었으면 바뀐 곳을 적은 [변경] 메일을 새 PDF 와 함께 한 번 더.
 *   · 콘티 화면 「미디어팀에 메일 보내기」 버튼으로 언제든 바로 보낼 수 있음 (보낸 적이 있고 그 뒤 바뀌었으면 [변경] 으로).
 *   · 켜고 끄기: '설정' 탭 '미디어메일' = 꺼짐 이면 자동으로 안 보냄 (버튼은 됨). 기본은 켜짐.
 *   · 보낸 기록: '설정' 탭 '미디어메일보냄:<팀>:<날짜>' = { at, sig, snap, by, changedAt }
 * 주중 연습/주일 안내 메일과 같은 모양. 미디어팀(PPT · 자막 · 방송)이 쓰기 좋게 곡마다 송폼 · Key · BPM 을 함께 적음.
 */
const afterSermon = require('./afterSermon');
const sheetsDb = require('./sheetsDb');
const week = require('./weekUtil');
const prac = require('./practice');
const mailer = require('./mailer');
const notify = require('./notify');
const honorific = require('./honorific');
const timeSettings = require('./timeSettings');
const appRef = require('./appRef');
const pr = require('./practiceReminder');
const { esc, mdShort, fmtForm } = pr;
const WD = ['일', '월', '화', '수', '목', '금', '토'];

/** 곡 목록 — 번호 · 제목 · 원곡팀 · Key/BPM, 아래 줄에 송폼 */
const TAG = (t) => `<span style="display:inline-block;margin-left:6px;padding:1px 7px;background:#8A4A12;color:#FFFFFF;font-size:11px;font-weight:800;vertical-align:2px;">${esc(t)}</span>`;
function songList(s, chg) {
  const row = (x, mark, i) => { const c = chg && chg.bySong.get(x.id); return `<tr>
          <td style="width:26px;padding:9px 0;vertical-align:top;color:#0F1A16;font-weight:700;font-size:14px;${i ? 'border-top:1px solid #ECE6DA;' : ''}">${mark}</td>
          <td style="padding:9px 0;font-size:15px;color:#17201C;${i ? 'border-top:1px solid #ECE6DA;' : ''}">
            <b style="font-weight:700;">${esc(x.title)}</b>${c ? TAG(c.isNew ? '새 곡' : '변경') : ''}${x.team ? `<span style="color:#5C6660;"> · ${esc(x.team)}</span>` : ''}
            <span style="float:right;color:#0F1A16;font-weight:700;font-size:14px;">${esc([x.key, x.bpm && x.bpm + ' BPM'].filter(Boolean).join(' · '))}</span>
            ${x.form ? `<div style="margin-top:4px;font-size:13px;line-height:1.5;color:#6E5A2E;">${esc(fmtForm(x.form))}</div>` : ''}
            ${c && c.lines.length ? `<div style="margin-top:6px;padding:8px 10px;background:#F7EEE2;font-size:13px;line-height:1.55;color:#5C3A14;">${c.lines.map((l) => `<div>${l}</div>`).join('')}</div>` : ''}
          </td></tr>`; };
  const all = s.conti.map((x, i) => [x, i + 1]).concat(s.final.map((x) => [x, '✝']), s.closing.map((x) => [x, '♪']));
  return `<p style="margin:22px 0 4px;font-size:13px;font-weight:700;color:#6E5A2E;">찬양 순서</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${all.map(([x, m], i) => row(x, m, i)).join('')}</table>
        ${chg && chg.removed.length ? `<p style="margin:8px 0 0;font-size:13px;color:#8A4A12;">빠진 곡 · ${esc(chg.removed.join(', '))}</p>` : ''}
        <p style="margin:8px 0 0;font-size:12.5px;color:#8E9A94;">✝ 설교 후 찬양 · ♪ 폐회송</p>${s.afterText ? `<p style="margin:8px 0 0;font-size:14px;line-height:1.6;color:#17201C;"><b>설교 후</b> · ${esc(s.afterText)}</p>` : ''}`;
}
function attachBox(name, pages) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0;border:1px solid #C6A664;"><tr>
          <td style="width:44px;padding:12px 0 12px 14px;vertical-align:middle;"><div style="width:32px;height:40px;border:1px solid #0F1A16;text-align:center;font-size:10px;font-weight:800;line-height:40px;color:#0F1A16;">PDF</div></td>
          <td style="padding:12px 14px;vertical-align:middle;"><div style="font-size:14.5px;font-weight:700;color:#17201C;">${esc(name)}.pdf</div>
            <div style="margin-top:2px;font-size:13px;color:#5C6660;">첨부 · 표지 포함 ${pages}쪽 · US Letter</div></td></tr></table>`;
}

/**
 * @param {{team, date, s:{conti,final,closing}, lineup, pastors:Set, ts:{rehearsal,worship,place}, yt, pdf:{name,pages}, href, live, changed?}} d
 * @returns {{subject, html, text, fromName}}
 */
function compose(d) {
  const dt = new Date(d.date + 'T12:00:00');
  const dayK = `${dt.getMonth() + 1}월 ${dt.getDate()}일 ${dt.getDay() === 0 ? '주일' : WD[dt.getDay()] + '요일'}`;
  const tag = d.changed ? '[변경] ' : '';
  const chg = d.chg || null;
  const heading = `${dayK} ${d.team} 콘티 · 악보`;
  const subject = `${tag}[${d.team}] ${mdShort(d.date)} 주일 찬양 콘티 · 악보 PDF`;
  const n = d.s.conti.length + d.s.final.length + d.s.closing.length;
  const lead = d.changed
    ? `미디어팀께,\n보내 드린 뒤 콘티가 바뀌어서 새 악보 PDF를 다시 보내 드려요. 이 메일의 PDF를 써 주세요.`
    : `미디어팀께,\n이번 주일 ${d.team} 찬양 콘티와 악보 PDF를 보내 드려요. PPT · 자막 준비에 써 주세요.`;
  const changeTxt = chg ? `\n\n바뀐 곳 ${chg.count}곳:\n` + chg.summary.map((l) => '  · ' + l).join('\n') : '';
  const sum = chg ? `<p style="margin:18px 0 0;padding:10px 12px;background:#F7EEE2;font-size:14px;line-height:1.6;color:#5C3A14;"><b style="color:#8A4A12;">바뀐 곳 ${chg.count}곳</b><br>${chg.summary.map(esc).join('<br>')}</p>` : '';
  const body = pr.dateCard(d.date, `예배 ${d.ts.worship}`, [`리허설 ${d.ts.rehearsal}${d.ts.place ? ' · ' + d.ts.place : ''}`, `찬양 ${n}곡`], null)
    + sum + songList(d.s, chg)
    + attachBox(d.pdf.name, d.pdf.pages)
    + pr.lineupTable('찬양팀', d.lineup, '', d.pastors)
    + pr.buttons([[d.href, '예배 콘티 열기', true]].concat(d.yt ? [[d.yt, '유튜브로 전곡 듣기', false]] : []));
  const html = pr.shell({ title: subject, kicker: `${d.team} · 미디어팀 안내`, heading, lead, body,
    note: '보낸 뒤 곡 · 순서 · 송폼 · 악보가 바뀌면 토요일 오후 6시에 <b>[변경]</b> 메일로 바뀐 곳과 새 PDF를 다시 보내 드려요. 궁금한 점은 인도자께 알려 주세요.',
    footer: `이 메일은 ${d.team} 허브에서 매주 금요일 오후 1시(콘티가 다 올라온 뒤)에 미디어팀(${d.to || 'media@ynchurch.com'})으로 자동으로 보내져요.` });
  const all = d.s.conti.map((x, i) => [x, String(i + 1)]).concat(d.s.final.map((x) => [x, '설교 후']), d.s.closing.map((x) => [x, '폐회송']));
  const text = `${lead}${changeTxt}\n\n■ ${dayK} — 예배 ${d.ts.worship} · 리허설 ${d.ts.rehearsal}\n`
    + all.map(([x, m]) => `  ${m}. ${x.title}${x.team ? ' · ' + x.team : ''}${x.key ? ' · ' + x.key : ''}${x.bpm ? ' · ' + x.bpm + ' BPM' : ''}${x.form ? '\n     ' + fmtForm(x.form) : ''}`).join('\n')
    + (d.s.afterText ? `\n  설교 후. ${d.s.afterText}` : '')
    + `\n\n첨부: ${d.pdf.name}.pdf (${d.pdf.pages}쪽)\n예배 콘티: ${d.href}${d.yt ? '\n유튜브로 전곡 듣기: ' + d.yt : ''}\n\n— ${d.team} · 토론토영락교회 찬양팀 허브`;
  return { subject, html, text, fromName: pr.fromName(d.team) };
}


/* ---------------------------------------------------------------- 지금 콘티 기록 · 바뀐 곳 찾기 */
const SEND_HOUR = 13, CHANGE_HOUR = 18;                 // 금 13:00 첫 메일 · 토 18:00 바뀐 곳
const LAST_HOUR_SUN = 10;                              // 주일 아침 10시까지 기다려 봄
const ON_KEY = '미디어메일', ADDR_KEY = '미디어메일주소', DEF_ADDR = 'media@ynchurch.com';
const SENT_KEY = (team, date) => `미디어메일보냄:${team}:${date}`;
const scopeOf = (date) => ({ date, event: '' });

async function enabled() { return String(await sheetsDb.getSetting(ON_KEY, '') || '').trim() !== '꺼짐'; }
async function address() { return String(await sheetsDb.getSetting(ADDR_KEY, '') || '').trim() || DEF_ADDR; }
async function lastSent(team, date) {
  try { const v = await sheetsDb.getSetting(SENT_KEY(team, date), ''); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
async function saveSent(team, date, rec) { await pr.setSetting(SENT_KEY(team, date), JSON.stringify(rec), '미디어팀 메일을 보낸 기록 (같은 주일에 두 번 안 가게 · 바뀐 곳 비교)'); }

/** 곡 기록 — 순서 · 제목 · Key · BPM · 송폼 · 원곡팀 · 악보(파일) */
function snapOf(s, sheetRows, team, date) {
  const sheets = sheetRows.filter((r) => r['팀ID'] === team && String(r['파일링크'] || '').trim());
  const files = (id) => sheets.filter((r) => String(r['곡ID'] || '') === id).map((r) => [r['파일링크'], r['쪽'] || '', r['자르기'] || ''].join('|')).sort();
  const all = s.conti.map((x) => ['콘티', x]).concat(s.final.map((x) => ['결단', x]), s.closing.map((x) => ['폐회송', x]));
  return {
    after: s.afterRaw || '',
    songs: all.map(([k, x]) => ({ id: x.id, kind: k, title: x.title, key: x.key, bpm: x.bpm, form: x.form, team: x.team, files: files(x.id) })),
    loose: sheets.filter((r) => !String(r['곡ID'] || '').trim() && !r['행사ID'] && r['날짜'] === date).map((r) => String(r['파일링크'])).sort(),
  };
}
/** 두 기록의 차이 — { count, summary:[글], bySong: Map(id → {isNew, lines:[html]}), removed:[제목] } · 없으면 null */
function diff(a, b) {
  if (!a || !b) return null;
  const bySong = new Map(), summary = [], removed = [];
  const oldById = new Map(a.songs.map((x) => [x.id, x]));
  const newIds = new Set(b.songs.map((x) => x.id));
  const f = (v) => fmtForm(v) || '(비움)';
  b.songs.forEach((x) => {
    const o = oldById.get(x.id);
    if (!o) { bySong.set(x.id, { isNew: true, lines: [] }); summary.push(`새 곡 — ${x.title}${x.key ? ' (' + x.key + ')' : ''}`); return; }
    const lines = [], words = [];
    if (o.title !== x.title) { lines.push(`<b style="color:#8A4A12;">제목</b> <s style="color:#8E8574;">${esc(o.title)}</s> → <b>${esc(x.title)}</b>`); words.push(`제목 ${o.title} → ${x.title}`); }
    [['Key', 'key'], ['BPM', 'bpm']].forEach(([lab, k]) => { if ((o[k] || '') !== (x[k] || '')) { lines.push(`<b style="color:#8A4A12;">${lab}</b> <s style="color:#8E8574;">${esc(o[k] || '없음')}</s> → <b>${esc(x[k] || '없음')}</b>`); words.push(`${lab} ${o[k] || '없음'} → ${x[k] || '없음'}`); } });
    if ((o.form || '') !== (x.form || '')) { lines.push(`<b style="color:#8A4A12;">송폼</b> ${esc(f(x.form))}<br><s style="color:#8E8574;">${esc(f(o.form))}</s>`); words.push(`송폼 ${f(x.form)}`); }
    if (o.files.join('\n') !== x.files.join('\n')) { lines.push('<b style="color:#8A4A12;">악보</b> 바뀌었어요 — 첨부 PDF를 확인해 주세요'); words.push('악보 바뀜'); }
    if (lines.length) { bySong.set(x.id, { isNew: false, lines }); summary.push(`${x.title} — ${words.join(' / ')}`); }
  });
  a.songs.forEach((o) => { if (!newIds.has(o.id)) { removed.push(o.title); summary.push(`빠진 곡 — ${o.title}`); } });
  const kept = (list, ids) => list.filter((x) => ids.has(x.id)).map((x) => x.id).join('|');
  const both = new Set(a.songs.map((x) => x.id).filter((id) => newIds.has(id)));
  if (kept(a.songs, both) !== kept(b.songs, both)) summary.push('곡 순서가 바뀌었어요 — ' + b.songs.map((x) => x.title).join(' › '));
  if (a.loose.join('\n') !== b.loose.join('\n')) summary.push('콘티 전체 악보가 바뀌었어요');
  if (a.after !== undefined && a.after !== b.after && b.after) summary.push('설교 후 — ' + b.after);
  return summary.length ? { count: summary.length, summary, bySong, removed } : null;
}

/* ---------------------------------------------------------------- 만들고 보내기 */
async function gather(team, date) {
  const [songRows, sheetRows, assign, offs, members, ts] = await Promise.all([sheetsDb.readAll('찬양콘티', { fresh: true }), sheetsDb.readAll('악보저장소', { fresh: true }),
    sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), pr.teamMembers(team), timeSettings.get(team)]);
  const t = scopeOf(date);
  const s = pr.songsOf(songRows, team, t), note = await afterSermon.get(team, t, { fresh: true });
  if (s.conti.length && afterSermon.visible(note, s.final.length)) {
    s.afterText = afterSermon.text(note, s.conti[s.conti.length - 1].title); s.afterRaw = afterSermon.text(note, '');      // afterRaw — 곡 제목 없이 (마지막 곡만 바뀐 것을 두 번 세지 않게)
  }
  const lineup = pr.lineupOf(t, assign.filter((r) => r['팀ID'] === team), offs.filter((r) => r['팀ID'] === team), 'sun');
  const pastors = new Set(members.filter((m) => honorific.isPastorRoles(m['역할'])).map((m) => String(m['이름']).trim()));
  return { s, lineup, pastors, ts: { worship: timeSettings.fmt(ts.worship), rehearsal: timeSettings.fmt(ts.rehearsal), place: ts.place || '' },
    state: pr.contiState(songRows, sheetRows, team, t), snap: snapOf(s, sheetRows, team, date) };
}
async function pdfFor(team, date) {
  const conti = require('../routes/conti');
  return conti.buildPackageFor(appRef.get(), team, scopeOf(date));
}

/**
 * 한 통 보내기. o.changedFrom = 예전 기록(snap) — 있으면 바뀐 곳을 적은 [변경] 메일. 바뀐 게 없으면 o.onlyIfChanged 일 때 안 보냄.
 * @returns {{sent:boolean, why?:string, to?:string, changed?:boolean, pages?:number}}
 */
async function sendOne(team, date, o = {}) {
  if (!mailer.configured()) return { sent: false, why: '메일 설정이 없어요' };
  const g = await gather(team, date);
  const n = g.s.conti.length + g.s.final.length + g.s.closing.length;
  if (!n) return { sent: false, why: '콘티에 곡이 없어요' };
  const chg = o.changedFrom ? diff(o.changedFrom, g.snap) : null;
  const pkg = await pdfFor(team, date);
  if (o.onlyIfChanged && !chg && pkg.sig === o.prevSig) return { sent: false, why: '바뀐 게 없어요', sig: pkg.sig };
  const changed = !!(o.changedFrom && (chg || pkg.sig !== o.prevSig));
  const chgShow = changed ? (chg || { count: 1, summary: ['악보 PDF가 바뀌었어요 (필기 · 편성 등)'], bySong: new Map(), removed: [] }) : null;
  const to = await address();
  const base = String(process.env.BASE_URL || '').replace(/\/+$/, '');
  const m = compose({ team, date, s: g.s, lineup: g.lineup, pastors: g.pastors, ts: g.ts, yt: pr.ytPlaylist([g.s]), to,
    pdf: { name: pkg.name, pages: pkg.pages || 0 }, href: `${base}/conti?team=${encodeURIComponent(team)}&date=${encodeURIComponent(date)}`, changed, chg: chgShow });
  await mailer.send({ to, subject: m.subject, html: m.html, text: m.text, fromName: m.fromName, attachments: [{ filename: pkg.name + '.pdf', content: pkg.pdf }] });
  const prev = (await lastSent(team, date)) || {};
  await saveSent(team, date, { at: new Date().toISOString(), sig: pkg.sig, snap: g.snap, by: o.by || '자동', firstAt: prev.firstAt || prev.at || new Date().toISOString(), changedAt: changed ? new Date().toISOString() : (prev.changedAt || '') });
  try { await pr.logSend(team, { kind: 'media', by: o.by || '자동', subject: m.subject, via: 'mail', pushed: 0, mailed: 1, failed: 0, to: [{ n: '미디어팀 ' + to, p: 0, m: 1 }] }); } catch (e) { /* 기록만 실패 */ }
  console.log(`[미디어팀 메일] ${team} ${date} → ${to}${changed ? ' (변경)' : ''} · PDF ${pkg.pages}쪽 ${(pkg.pdf.length / 1024) | 0}KB`);
  return { sent: true, to, changed, pages: pkg.pages };
}

/** 콘티 화면 버튼 — 바로 보냄. 이미 보낸 적이 있으면 바뀐 곳을 적은 [변경]으로 */
async function sendNow(team, date, by) {
  const prev = await lastSent(team, date);
  return sendOne(team, date, prev ? { changedFrom: prev.snap, prevSig: prev.sig, by } : { by });
}

/* ---------------------------------------------------------------- 자동 */
function nowParts() {
  const today = week.todayStr();
  const hour = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Toronto', hour: '2-digit', hour12: false })) % 24;
  return { today, hour, dow: pr.dowOf(today) };
}
let running = null;
async function run(o = {}) {
  const { today, hour, dow } = Object.assign(nowParts(), o);
  const out = [];
  // 이번 주일: 금 → +2 · 토 → +1 · 주일 → 오늘
  const sunday = dow === 5 ? prac.addDays(today, 2) : dow === 6 ? prac.addDays(today, 1) : dow === 0 ? today : '';
  if (!sunday) return out;
  const inFirstWindow = (dow === 5 && hour >= SEND_HOUR) || dow === 6 || (dow === 0 && hour < LAST_HOUR_SUN);
  const inChangeWindow = (dow === 6 && hour >= CHANGE_HOUR) || (dow === 0 && hour < LAST_HOUR_SUN);
  if (!inFirstWindow) return out;
  if (!(await enabled())) return [{ ran: false, why: '꺼져 있음' }];
  for (const team of await pr.activeTeams()) {
    try {
      const prev = await lastSent(team, sunday);
      if (!prev) {
        const g = await gather(team, sunday);
        if (!g.state.ready) { out.push({ team, ran: false, why: '콘티 준비 중' + (g.state.missing.length ? ' (악보 없음: ' + g.state.missing.join(', ') + ')' : '') }); continue; }
        if (Date.now() - g.state.last < pr.READY_WAIT) { out.push({ team, ran: false, why: '마지막 업로드 1시간 전' }); continue; }
        out.push(Object.assign({ team }, await sendOne(team, sunday, { by: '자동' })));
        continue;
      }
      if (!inChangeWindow || prev.checkedAt) { out.push({ team, ran: false, why: '이미 보냄' }); continue; }
      // 토 18시 확인 — 그 시각 이전에 보낸 것만 (그 뒤에 보낸 건 이미 최신)
      const sentAt = Date.parse(prev.at) || 0;
      const sentLocalDay = new Date(new Date(sentAt).toLocaleString('en-US', { timeZone: 'America/Toronto' }));
      const sentAfterCheck = (sentLocalDay.getDay() === 6 && sentLocalDay.getHours() >= CHANGE_HOUR) || sentLocalDay.getDay() === 0;
      if (sentAfterCheck) { await saveSent(team, sunday, Object.assign({}, prev, { checkedAt: new Date().toISOString() })); out.push({ team, ran: false, why: '토요일 6시 뒤에 보냄' }); continue; }
      const r = await sendOne(team, sunday, { changedFrom: prev.snap, prevSig: prev.sig, onlyIfChanged: true, by: '자동 · 토요일 변경 확인' });
      const now = (await lastSent(team, sunday)) || prev;
      await saveSent(team, sunday, Object.assign({}, now, { checkedAt: new Date().toISOString() }));
      out.push(Object.assign({ team, kind: 'change' }, r));
    } catch (e) { console.error('[미디어팀 메일 실패]', team, e && e.message); out.push({ team, ran: false, why: e && e.message }); }
  }
  return out;
}
function ensure(o) { if (!running) running = run(o).catch((e) => { console.error('[미디어팀 메일 실패]', e && e.message); return []; }).finally(() => { running = null; }); return running; }
function start() { setTimeout(() => ensure(), 150000); setInterval(() => ensure(), 15 * 60 * 1000).unref(); }

module.exports = { compose, diff, snapOf, sendNow, sendOne, run, ensure, start, lastSent, enabled, address, DEF_ADDR };
