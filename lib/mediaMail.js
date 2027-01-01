/**
 * 미디어팀 메일 — 이번 주일 콘티 + 악보 PDF 패키지 첨부 → media@ynchurch.com ('설정' 탭 '미디어메일주소'로 바꿀 수 있음)
 *   · 정한 요일 · 시각(기본 금요일 오후 1시, 토론토 · '설정' 탭 '미디어메일시간' = 5-13:00)부터: 콘티(곡 + 곡마다 악보)가 다 올라와 있고 마지막으로 올린 지 1시간이 지났으면 보냄.
 *     아직이면 기다렸다가 다 올라오면 그때 보냄 (주일 아침 10시까지).
 *   · 토요일 아침 9시: 찬양팀 주일 안내가 나갈 때 미디어팀에도 — 첫 메일 뒤 바뀐 곳을 표시해서 (기본은 꺼짐 · '미디어주일안내' = 켜짐 일 때만)
 *   · 토요일 오후 6시: 그 뒤로 보낸 뒤 곡 · 순서 · Key · BPM · 송폼 · 악보가 바뀌었으면 바뀐 곳을 적은 [변경] 메일을 새 PDF 와 함께 한 번 더.
 *   · 콘티 화면 「미디어팀에 메일 보내기」 버튼으로 언제든 바로 보낼 수 있음 (보낸 적이 있고 그 뒤 바뀌었으면 [변경] 으로).
 *   · 주일 외 예배(특별예배)는 lib/eventMail.js 가 콘티가 다 올라오면 보냄 · 콘티 화면 버튼도 됨 (o.ev = 특별예배 줄 · 기록은 날짜 대신 'ev-<ID>').
 *   · 켜고 끄기: '설정' 탭 '미디어메일' = 꺼짐 이면 자동으로 안 보냄 (버튼은 됨). 기본은 켜짐.
 *   · 보낸 기록: '설정' 탭 '미디어메일보냄:<팀>:<날짜>' = { at, sig, snap, by, changedAt }
 * 주중 연습/주일 안내 메일과 같은 모양. 미디어팀(PPT · 자막 · 방송)이 쓰기 좋게 곡마다 송폼 · Key · BPM 을 함께 적음.
 */
const afterSermon = require('./afterSermon');
const insSheets = require('./insSheets');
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
          <td style="width:26px;padding:9px 0;vertical-align:top;color:#0B1B3F;font-weight:700;font-size:14px;${i ? 'border-top:1px solid #CFD9EA;' : ''}">${mark}</td>
          <td style="padding:9px 0;font-size:15px;color:#0B1B3F;${i ? 'border-top:1px solid #CFD9EA;' : ''}">
            <b style="font-weight:700;">${esc(x.title)}</b>${c ? TAG(c.isNew ? '새 곡' : '변경') : ''}${x.team ? `<span style="color:#4A5A7A;"> · ${esc(x.team)}</span>` : ''}
            <span style="float:right;color:#0B1B3F;font-weight:700;font-size:14px;">${esc([x.key, x.bpm && x.bpm + ' BPM'].filter(Boolean).join(' · '))}</span>
            ${x.form ? `<div style="margin-top:4px;font-size:13px;line-height:1.5;color:#4A5A7A;">${esc(fmtForm(x.form))}</div>` : ''}
            ${c && c.lines.length ? `<div style="margin-top:6px;padding:8px 10px;background:#F7EEE2;font-size:13px;line-height:1.55;color:#5C3A14;">${c.lines.map((l) => `<div>${l}</div>`).join('')}</div>` : ''}
          </td></tr>`; };
  const all = s.conti.map((x, i) => [x, i + 1]).concat(s.final.map((x) => [x, '✝']), s.closing.map((x) => [x, '♪']));
  return `<p style="margin:22px 0 4px;font-size:16px;font-weight:700;color:#0B1B3F;padding-bottom:6px;border-bottom:2px solid #0B1B3F;">찬양 순서</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">${all.map(([x, m], i) => row(x, m, i)).join('')}</table>
        ${chg && chg.removed.length ? `<p style="margin:8px 0 0;font-size:13px;color:#8A4A12;">빠진 곡 · ${esc(chg.removed.join(', '))}</p>` : ''}
        <p style="margin:8px 0 0;font-size:12.5px;color:#5C6B89;">✝ 설교 후 찬양 · ♪ 폐회송</p>${s.afterText ? `<p style="margin:8px 0 0;font-size:14px;line-height:1.6;color:#0B1B3F;"><b>설교 후</b> · ${esc(s.afterText)}</p>` : ''}`;
}
function attachBox(name, pages) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 0;border:1px solid #CFD9EA;border-radius:8px;"><tr>
          <td style="width:44px;padding:12px 0 12px 14px;vertical-align:middle;"><div style="width:32px;height:40px;border:1px solid #0B1B3F;text-align:center;font-size:10px;font-weight:800;line-height:40px;color:#0B1B3F;">PDF</div></td>
          <td style="padding:12px 14px;vertical-align:middle;"><div style="font-size:14.5px;font-weight:700;color:#0B1B3F;">${esc(name)}.pdf</div>
            <div style="margin-top:2px;font-size:13px;color:#4A5A7A;">첨부 · 표지 포함 ${pages}페이지 · US Letter</div></td></tr></table>`;
}

/**
 * @param {{team, date, s:{conti,final,closing}, lineup, pastors:Set, ts:{rehearsal,worship,place}, yt, pdf:{name,pages}, href, live, changed?}} d
 * @returns {{subject, html, text, fromName}}
 */
function compose(d) {
  const dt = new Date(d.date + 'T12:00:00');
  const dayK = `${dt.getMonth() + 1}월 ${dt.getDate()}일 ${dt.getDay() === 0 ? '주일' : WD[dt.getDay()] + '요일'}`;
  const tag = d.changed ? '[변경] ' : d.sunday ? '[주일 안내] ' : '';
  const chg = d.chg || null;
  const ev = d.ev ? String(d.ev['이름'] || '').trim() || '주일 외 예배' : '';
  const heading = ev ? `${dayK} ${ev} 콘티 · 악보` : `${dayK} ${d.team} 콘티 · 악보`;
  const subject = `${tag}[${d.team}] ${mdShort(d.date)} ${ev || '주일'} 찬양 콘티 · 악보 PDF`;
  const n = d.s.conti.length + d.s.final.length + d.s.closing.length;
  const lead = d.sunday
    ? `미디어팀께,\n${d.dayWord || '이번'} 주일 ${d.team} 찬양 콘티와 악보 PDF예요.\n` + (d.changed ? '먼저 보내 드린 메일 뒤에 바뀐 곳을 표시했어요. 이 메일의 PDF를 써 주세요.' : '먼저 보내 드린 메일과 같고, 바뀐 곳은 없어요.')
    : d.changed
    ? `미디어팀께,\n보내 드린 뒤 콘티가 바뀌어서 새 악보 PDF를 다시 보내 드려요. 이 메일의 PDF를 써 주세요.`
    : `미디어팀께,\n${ev ? `${dayK} ${ev}` : '이번 주일'} ${d.team} 찬양 콘티와 악보 PDF를 보내 드려요. PPT · 자막 준비에 써 주세요.`;
  const changeTxt = chg ? `\n\n바뀐 곳 ${chg.count}곳:\n` + chg.summary.map((l) => '  · ' + l).join('\n') : '';
  const sum = chg ? `<p style="margin:18px 0 0;padding:10px 12px;background:#F7EEE2;font-size:14px;line-height:1.6;color:#5C3A14;"><b style="color:#8A4A12;">바뀐 곳 ${chg.count}곳</b><br>${chg.summary.map(esc).join('<br>')}</p>` : '';
  const body = pr.dateCard(d.date, ev ? [ev, d.ts.worship].filter(Boolean).join(' · ') : `예배 ${d.ts.worship}`, [d.ts.rehearsal && `리허설 ${d.ts.rehearsal}${d.ts.place ? ' · ' + d.ts.place : ''}`, `찬양 ${n}곡`], null)
    + sum + songList(d.s, chg)
    + attachBox(d.pdf.name, d.pdf.pages)
    + pr.lineupTable('찬양팀', d.lineup, '', d.pastors)
    + pr.buttons([[d.href, ev ? '콘티 열기' : '예배 콘티 열기', true]].concat(d.yt ? [[d.yt, '유튜브로 전곡 듣기', false]] : []));
  const html = pr.shell({ title: subject, kicker: `${d.team} · 미디어팀 안내`, heading, lead, body,
    note: ev ? '나중에 <b>[변경]</b> 메일이 다시 가면 그 메일의 새 PDF를 써 주세요. 궁금한 점은 인도자께 알려 주세요.' : (d.sunOn && !d.sunday ? '토요일 아침 9시에 바뀐 곳을 표시한 주일 안내를 한 번 더 보내 드려요. ' : '') + (d.chgOff ? '' : `${d.sunOn && !d.sunday ? '그 뒤에' : '보낸 뒤'} 곡 · 순서 · 송폼 · 악보가 바뀌면 토요일 오후 6시에 <b>[변경]</b> 메일로 바뀐 곳과 새 PDF를 다시 보내 드려요. `) + '궁금한 점은 인도자께 알려 주세요.',
    footer: ev ? `이 메일은 ${d.team} 허브에서 ${/^자동/.test(d.by || '') || !d.by ? '콘티가 다 올라와서 자동으로 ' : d.by + '님이 '}미디어팀(${d.to || DEF_ADDR})으로 보냈어요.` : `이 메일은 ${d.team} 허브에서 매주 ${d.when || '금요일 오후 1시'}(콘티가 다 올라온 뒤)에 미디어팀(${d.to || 'media@ynchurch.com'})으로 자동으로 보내져요.` });
  const all = d.s.conti.map((x, i) => [x, String(i + 1)]).concat(d.s.final.map((x) => [x, '설교 후']), d.s.closing.map((x) => [x, '폐회송']));
  const text = `${lead}${changeTxt}\n\n■ ${dayK} — ${[ev, d.ts.worship && '예배 ' + d.ts.worship, d.ts.rehearsal && '리허설 ' + d.ts.rehearsal].filter(Boolean).join(' · ')}\n`
    + all.map(([x, m]) => `  ${m}. ${x.title}${x.team ? ' · ' + x.team : ''}${x.key ? ' · ' + x.key : ''}${x.bpm ? ' · ' + x.bpm + ' BPM' : ''}${x.form ? '\n     ' + fmtForm(x.form) : ''}`).join('\n')
    + (d.s.afterText ? `\n  설교 후. ${d.s.afterText}` : '')
    + `\n\n첨부: ${d.pdf.name}.pdf (${d.pdf.pages}쪽)\n예배 콘티: ${d.href}${d.yt ? '\n유튜브로 전곡 듣기: ' + d.yt : ''}\n\n— ${d.team} · 토론토영락교회 찬양팀 허브`;
  return { subject, html, text, fromName: pr.fromName(d.team) };
}


/* ---------------------------------------------------------------- 지금 콘티 기록 · 바뀐 곳 찾기 */
const CHANGE_HOUR = 18, SUN_HOUR = 9;                   // 토 18:00 바뀐 곳 · 토 09:00 주일 안내 (찬양팀과 같이)
const WHEN_KEY = '미디어메일시간', SUN_KEY = '미디어주일안내', DEF_WHEN = { dow: 5, min: 13 * 60 };
const LAST_HOUR_SUN = 10;                              // 주일 아침 10시까지 기다려 봄
const ON_KEY = '미디어메일', ADDR_KEY = '미디어메일주소', DEF_ADDR = 'media@ynchurch.com';
const SENT_KEY = (team, date) => `미디어메일보냄:${team}:${date}`;
const scopeOf = (date, ev) => ({ date, event: ev ? String(ev['ID']) : '' });
const keyOf = (date, ev) => (ev ? 'ev-' + ev['ID'] : date);                        // 보낸 기록의 이름

async function enabled() { return String(await sheetsDb.getSetting(ON_KEY, '') || '').trim() !== '꺼짐'; }
/** 첫 메일을 보낼 요일 · 시각 { dow: 1(월)~6(토), min: 하루의 분 } — '5-13:00' 꼴 */
function parseWhen(v) {
  const m = /^([1-6])-(\d{1,2}):(\d{2})$/.exec(String(v || '').trim()), min = m ? Number(m[2]) * 60 + Number(m[3]) : -1;
  return m && min >= 0 && min < 1440 ? { dow: Number(m[1]), min } : null;
}
async function when() { return parseWhen(await sheetsDb.getSetting(WHEN_KEY, '')) || DEF_WHEN; }
async function setWhen(v) { const w = parseWhen(v); if (!w) return null; await pr.setSetting(WHEN_KEY, `${w.dow}-${String(Math.floor(w.min / 60)).padStart(2, '0')}:${String(w.min % 60).padStart(2, '0')}`, '미디어팀 메일을 보내기 시작하는 때 (요일 1=월 … 6=토 - 시각)'); return w; }
function timeWord(min) { const h = Math.floor(min / 60), m = min % 60; return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`; }
const whenWord = (w) => `${WD[w.dow]}요일 ${timeWord(w.min)}`;
async function sunEnabled() { return String(await sheetsDb.getSetting(SUN_KEY, '') || '').trim() === '켜짐'; }
/** 토요일 오후 6시 [변경] 메일 — 기본은 켜짐 */
const CHG_KEY = '미디어변경메일';
async function changeEnabled() { return String(await sheetsDb.getSetting(CHG_KEY, '') || '').trim() !== '꺼짐'; }
async function address() { return String(await sheetsDb.getSetting(ADDR_KEY, '') || '').trim() || DEF_ADDR; }
async function lastSent(team, date) {
  try { const v = await sheetsDb.getSetting(SENT_KEY(team, date), ''); return v ? JSON.parse(v) : null; } catch (e) { return null; }
}
async function saveSent(team, date, rec) { await pr.setSetting(SENT_KEY(team, date), JSON.stringify(rec), '미디어팀 메일을 보낸 기록 (같은 주일에 두 번 안 가게 · 바뀐 곳 비교)'); }

/** 곡 기록 — 순서 · 제목 · Key · BPM · 송폼 · 원곡팀 · 악보(파일) */
function snapOf(s, sheetRows, team, date, ev) {
  const sheets = sheetRows.filter((r) => r['팀ID'] === team && String(r['파일링크'] || '').trim());
  const files = (id) => sheets.filter((r) => String(r['곡ID'] || '') === id).map((r) => [r['파일링크'], r['쪽'] || '', r['자르기'] || ''].join('|')).sort();
  // 원본 기준 — 송폼 · 순서만 바뀌어도 머리말을 새로 만들어 파일 주소가 달라지므로, 그것을 「악보 바뀜」 으로 세지 않게
  const srcs = (id) => sheets.filter((r) => String(r['곡ID'] || '') === id).map((r) => { const h = require('./sheetHeaders').parse(r); return h && h.src ? ['원본', h.src, h.spec || '', h.crop || ''].join('|') : [r['파일링크'], r['쪽'] || '', r['자르기'] || ''].join('|'); }).sort();
  const all = s.conti.map((x) => ['콘티', x]).concat(s.final.map((x) => ['결단', x]), s.closing.map((x) => ['폐회송', x]));
  return {
    after: s.afterRaw || '',
    songs: all.map(([k, x]) => ({ id: x.id, kind: k, title: x.title, key: x.key, bpm: x.bpm, form: x.form, team: x.team, files: files(x.id), srcs: srcs(x.id) })),
    loose: sheets.filter((r) => !String(r['곡ID'] || '').trim() && (ev ? r['행사ID'] === ev['ID'] : !r['행사ID'] && r['날짜'] === date)).map((r) => String(r['파일링크'])).sort(),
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
    if (o.srcs && x.srcs ? o.srcs.join('\n') !== x.srcs.join('\n') : o.files.join('\n') !== x.files.join('\n')) { lines.push('<b style="color:#8A4A12;">악보</b> 바뀌었어요 — 첨부 PDF를 확인해 주세요'); words.push('악보 바뀜'); }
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
async function gather(team, date, ev) {
  const [songRows, allSheets, assign, offs, members, ts] = await Promise.all([sheetsDb.readAll('찬양콘티', { fresh: true }), sheetsDb.readAll('악보저장소', { fresh: true }),
    sheetsDb.readAll('찬양편성'), sheetsDb.readAll('불가일정'), pr.teamMembers(team), timeSettings.get(team)]);
  const t = scopeOf(date, ev);
  const sheetRows = insSheets.common(allSheets);                         // 악기별 악보는 메일 · PDF 에 안 들어감
  const s = pr.songsOf(songRows, team, t), note = await afterSermon.get(team, t, { fresh: true });
  if (s.conti.length && afterSermon.visible(note, s.final.length)) {
    s.afterText = afterSermon.text(note, s.conti[s.conti.length - 1].title); s.afterRaw = afterSermon.text(note, '');      // afterRaw — 곡 제목 없이 (마지막 곡만 바뀐 것을 두 번 세지 않게)
  }
  const lineup = pr.lineupOf(t, assign.filter((r) => r['팀ID'] === team), offs.filter((r) => r['팀ID'] === team), 'sun');
  const pastors = new Set(members.filter((m) => honorific.isPastorRoles(m['역할'])).map((m) => String(m['이름']).trim()));
  return { s, lineup, pastors, ts: ev ? { worship: timeSettings.fmt(ev['예배시간']), rehearsal: timeSettings.fmt(ev['리허설시간']), place: '' }      // 주일 외 예배는 그 예배에 적어 둔 시간만
      : { worship: timeSettings.fmt(ts.worship), rehearsal: timeSettings.fmt(ts.rehearsal), place: ts.place || '' },
    state: pr.contiState(songRows, sheetRows, team, t), snap: snapOf(s, sheetRows, team, date, ev) };
}
async function pdfFor(team, date, ev) {
  const conti = require('../routes/conti');
  return conti.buildPackageFor(appRef.get(), team, scopeOf(date, ev));
}

/**
 * 한 통 만들기 (보내지는 않음). o.changedFrom = 예전 기록(snap) — 있으면 바뀐 곳 표시. o.sunday = 토요일 아침 주일 안내
 * @returns {{why?:string, m?, pkg?, g?, chg?, changed?:boolean, to?:string}}
 */
async function build(team, date, o = {}) {
  const g = await gather(team, date, o.ev);
  const n = g.s.conti.length + g.s.final.length + g.s.closing.length;
  if (!n) return { why: '콘티에 곡이 없어요', g };
  const chg = o.changedFrom ? diff(o.changedFrom, g.snap) : null;
  const pkg = await pdfFor(team, date, o.ev);
  const changed = !!(o.changedFrom && (chg || (!o.sunday && pkg.sig !== o.prevSig)));      // 주일 안내에서는 곡 · 악보가 바뀐 것만 「바뀐 곳」 으로
  const chgShow = changed ? (chg || { count: 1, summary: ['악보 PDF가 바뀌었어요 (필기 · 편성 등)'], bySong: new Map(), removed: [] }) : null;
  const [to, w, sunOn, chgOn] = await Promise.all([address(), when(), sunEnabled(), changeEnabled()]);
  const base = String(process.env.BASE_URL || '').replace(/\/+$/, '');
  const m = compose({ team, date, ev: o.ev, by: String(o.by || '').replace(/ \(.*$/, ''), s: g.s, lineup: g.lineup, pastors: g.pastors, ts: g.ts, yt: pr.ytPlaylist([g.s]), to, when: whenWord(w), sunOn, chgOff: !chgOn, sunday: !!o.sunday, dayWord: prac.addDays(o.today || week.todayStr(), 1) === date ? '내일' : '이번',
    pdf: { name: pkg.name, pages: pkg.pages || 0 }, href: `${base}/conti?team=${encodeURIComponent(team)}&${o.ev ? 'event=' + encodeURIComponent(o.ev['ID']) : 'date=' + encodeURIComponent(date)}`, changed, chg: chgShow });
  return { m, pkg, g, chg, changed, to };
}
/**
 * 한 통 보내기. 바뀐 게 없으면 o.onlyIfChanged 일 때 안 보냄.
 * @returns {{sent:boolean, why?:string, to?:string, changed?:boolean, pages?:number}}
 */
async function sendOne(team, date, o = {}) {
  if (!mailer.configured()) return { sent: false, why: '메일 설정이 없어요' };
  const { why, m, pkg, g, chg, changed, to } = await build(team, date, o);
  if (why) return { sent: false, why };
  if (o.onlyIfChanged && !chg && pkg.sig === o.prevSig) return { sent: false, why: '바뀐 게 없어요', sig: pkg.sig };
  await mailer.send({ to, subject: m.subject, html: m.html, text: m.text, fromName: m.fromName, attachments: [{ filename: pkg.name + '.pdf', content: pkg.pdf }] });
  const key = keyOf(date, o.ev), prev = (await lastSent(team, key)) || {}, at = new Date().toISOString();
  await saveSent(team, key, { at, sig: pkg.sig, snap: g.snap, by: o.by || '자동', firstAt: prev.firstAt || prev.at || at, changedAt: changed ? at : (prev.changedAt || ''), sunAt: o.sunday ? at : (prev.sunAt || '') });
  try { await pr.logSend(team, { kind: 'media', by: o.by || '자동', subject: m.subject, via: 'mail', pushed: 0, mailed: 1, failed: 0, to: [{ n: '미디어팀 ' + to, p: 0, m: 1 }] }); } catch (e) { /* 기록만 실패 */ }
  console.log(`[미디어팀 메일] ${team} ${date} → ${to}${changed ? ' (변경)' : ''}${o.sunday ? ' (주일 안내)' : ''} · PDF ${pkg.pages}쪽 ${(pkg.pdf.length / 1024) | 0}KB`);
  return { sent: true, to, changed, pages: pkg.pages };
}

/** 바로 보내기 (콘티 화면 · 관리 버튼). 이미 보낸 적이 있으면 바뀐 곳을 적은 [변경]으로 */
async function sendNow(team, date, by, ev) {
  const prev = await lastSent(team, keyOf(date, ev));
  return sendOne(team, date, prev ? { changedFrom: prev.snap, prevSig: prev.sig, by, ev } : { by, ev });
}
/** 바로 보내고, 끝나면 누른 사람에게 알림 (PDF 를 만드느라 시간이 걸려서 화면은 먼저 돌아감) */
const sending = new Map();                             // 같은 콘티를 보내는 중에 또 눌러도 한 통만
function sendAndTell(team, date, by, email, url, ev) {
  const k = team + '|' + keyOf(date, ev); if (sending.has(k)) return sending.get(k);
  const p = sendAndTell1(team, date, by, email, url, ev).finally(() => sending.delete(k)); sending.set(k, p); return p;
}
function sendAndTell1(team, date, by, email, url, ev) {
  const tell = (title, body) => notify.send(team, { kind: '직접', title, body, url, by: '자동', to: [String(email || '').toLowerCase()] });
  return sendNow(team, date, by, ev).then((r) => tell(r.sent ? `미디어팀에 ${r.changed ? '[변경] ' : ''}메일을 보냈어요` : '미디어팀 메일을 못 보냈어요', r.sent ? `${week.shortKo(date, true)}${ev ? ' ' + (ev['이름'] || '') : ''} 콘티 · 악보 PDF ${r.pages}쪽 → ${r.to}` : (r.why || '')))
    .catch((e) => { console.error('[미디어팀 메일 (버튼) 실패]', e && e.message); return Promise.resolve(tell('미디어팀 메일을 못 보냈어요', String((e && e.message) || ''))).catch(() => {}); });
}
/** 다가오는 주일 (오늘이 주일이면 오늘) */
const nextSunday = () => { const t = week.todayStr(); return prac.addDays(t, (7 - pr.dowOf(t)) % 7); };
/** 미리보기 · 나에게 시험 — 지금 보내면 나갈 그대로. kind 'sun' = 토요일 아침 주일 안내 */
async function preview(team, kind) {
  const date = nextSunday(), prev = await lastSent(team, date), sunday = kind === 'sun';
  const r = await build(team, date, Object.assign({ sunday, today: sunday ? prac.addDays(date, -1) : undefined }, prev ? { changedFrom: prev.snap, prevSig: prev.sig } : {}));
  return Object.assign(r, { date, prev, state: r.g.state });
}

/* ---------------------------------------------------------------- 자동 */
function nowParts() {
  const today = week.todayStr();
  const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
  return { today, hour: h % 24, minute: m, dow: pr.dowOf(today) };
}
let running = null;
async function run(o = {}) {
  const { today, hour, dow, minute } = Object.assign(nowParts(), o.hour != null ? { minute: 0 } : {}, o);
  const out = [], w = await when();
  const sunday = prac.addDays(today, (7 - dow) % 7);                                     // 이번 주일 (오늘이 주일이면 오늘)
  const inFirstWindow = dow === 0 ? hour < LAST_HOUR_SUN : dow > w.dow || (dow === w.dow && hour * 60 + minute >= w.min);
  const inSunWindow = dow === 6 && hour >= SUN_HOUR && hour < CHANGE_HOUR;
  const inChangeWindow = (dow === 6 && hour >= CHANGE_HOUR) || (dow === 0 && hour < LAST_HOUR_SUN);
  if (!inFirstWindow && !inSunWindow && !inChangeWindow) return out;
  if (!(await enabled())) return [{ ran: false, why: '꺼져 있음' }];
  for (const team of await pr.activeTeams()) {
    try {
      const prev = await lastSent(team, sunday);
      if (!prev) {
        if (!inFirstWindow) { out.push({ team, ran: false, why: '아직 보낼 때가 아님' }); continue; }
        const g = await gather(team, sunday);
        if (!g.state.ready) { out.push({ team, ran: false, why: '콘티 준비 중' + (g.state.missing.length ? ' (악보 없음: ' + g.state.missing.join(', ') + ')' : '') }); continue; }
        if (Date.now() - g.state.last < pr.READY_WAIT) { out.push({ team, ran: false, why: '마지막 업로드 1시간 전' }); continue; }
        out.push(Object.assign({ team }, await sendOne(team, sunday, { by: '자동' })));
        continue;
      }
      if (inSunWindow && !prev.sunAt && await sunEnabled()) {
        // 토요일 아침 9시 주일 안내 — 그 전에 보낸 것이 있을 때만 (9시 뒤에 처음 보냈으면 그것이 최신). 같은 날 아침에 이미 보냈으면 바뀐 것이 있을 때만
        const l = new Date(new Date(Date.parse(prev.at) || 0).toLocaleString('en-US', { timeZone: 'America/Toronto' })), sat = `${l.getFullYear()}-${String(l.getMonth() + 1).padStart(2, '0')}-${String(l.getDate()).padStart(2, '0')}` === today;
        const r = sat && l.getHours() >= SUN_HOUR ? { sent: false, why: '9시 뒤에 이미 보냄' } : await sendOne(team, sunday, { changedFrom: prev.snap, prevSig: prev.sig, sunday: true, today, onlyIfChanged: sat, by: '자동 · 토요일 주일 안내' });
        if (!r.sent) await saveSent(team, sunday, Object.assign({}, prev, { sunAt: new Date().toISOString() }));
        out.push(Object.assign({ team, kind: 'sun' }, r)); continue;
      }
      if (!inChangeWindow || prev.checkedAt) { out.push({ team, ran: false, why: '이미 보냄' }); continue; }
      if (!(await changeEnabled())) { out.push({ team, ran: false, why: '[변경] 메일 꺼져 있음' }); continue; }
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

const isSending = (team, date, ev) => sending.has(team + '|' + keyOf(date, ev));

module.exports = { gather, pdfFor, songList, attachBox, isSending, compose, diff, snapOf, sendNow, sendAndTell, sendOne, keyOf, preview, nextSunday, run, ensure, start, lastSent, enabled, sunEnabled, changeEnabled, CHG_KEY, address, when, setWhen, parseWhen, whenWord, timeWord, SUN_KEY, DEF_ADDR };
