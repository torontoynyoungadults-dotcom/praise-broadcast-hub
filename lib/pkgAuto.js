/**
 * 악보 PDF 자동 저장 (2026-12-22) — 청년부 앱 · Praise Broadcast Hub 가 똑같은 파일을 씁니다
 * ------------------------------------------------------------
 *  라이브 악보에서 팀 필기 · 송폼 · BPM 등이 저장되면 touch(key). 그 콘티의 마지막 저장에서 2시간이 지나면 run(key) 로 PDF 를 한 번만 새로 만들어 저장합니다.
 *   · 저장이 이어지면 시계가 다시 0부터 (매번 만들지 않음)
 *   · 때가 됐는데 그 콘티를 여럿이 함께 보고 있으면(예배 · 연습 중) 20분씩 미룸 — 서버가 느려지지 않게. 최대 3시간
 *   · 한 번에 하나씩 만듦. 실패하면 15분 뒤 다시, 세 번까지
 *   · 마지막 저장 시각은 deps.mark 로 적어 둠 (10분에 한 번만) → 서버가 다시 켜져도 deps.pending 으로 이어서 함
 *
 *  create({ run(key) → Promise, busy(key) → bool, mark(key, ms|0), pending() → [{key, at}], log, delayMs … }) → { touch, start, stop, state }
 */
const HOUR = 3600 * 1000;

function create(deps) {
  const D = Object.assign({ delayMs: 2 * HOUR, busyMs: 20 * 60000, busyMaxMs: 3 * HOUR, retryMs: 15 * 60000, retries: 3, markMs: 10 * 60000, bootMs: 3 * 60000 }, deps);
  const log = D.log || (() => {});
  const jobs = new Map();                                   // key → { last, marked, timer, tries, running, again }
  let chain = Promise.resolve(), stopped = false;

  const later = (key, j, ms) => {
    clearTimeout(j.timer);
    j.timer = setTimeout(() => { j.timer = null; due(key); }, Math.max(0, ms));
    if (j.timer.unref) j.timer.unref();
  };
  const mark = (key, at) => { try { const r = D.mark && D.mark(key, at); if (r && r.catch) r.catch((e) => log('[악보 PDF 자동 저장] 표시 실패', key, e && e.message)); } catch (e) { log('[악보 PDF 자동 저장] 표시 실패', key, e && e.message); } };

  function touch(key, at) {
    key = String(key || ''); if (!key || stopped) return;
    let j = jobs.get(key); if (!j) { j = { last: 0, marked: 0, timer: null, tries: 0, running: false, again: false }; jobs.set(key, j); }
    j.last = at || Date.now(); j.tries = 0;
    if (j.running) { j.again = true; return; }              // 만드는 중에 또 바뀜 → 끝난 뒤 다시 셈
    if (!at && j.last - j.marked >= D.markMs) { j.marked = j.last; mark(key, j.last); }
    later(key, j, j.last + D.delayMs - Date.now());
  }
  function due(key) {
    const j = jobs.get(key); if (!j || j.running || stopped) return;
    const over = Date.now() - (j.last + D.delayMs);
    let busy = false; try { busy = !!(D.busy && D.busy(key)); } catch (e) { busy = false; }
    if (busy && over < D.busyMaxMs) { later(key, j, D.busyMs); return; }
    j.running = true; j.again = false;
    const p = chain.then(() => (stopped ? null : D.run(key)));
    chain = p.then(() => {
      j.running = false;
      if (j.again) { j.marked = Date.now(); mark(key, j.last); later(key, j, j.last + D.delayMs - Date.now()); return; }
      jobs.delete(key); mark(key, 0);
    }, (e) => {
      j.running = false; j.tries++;
      log('[악보 PDF 자동 저장] 실패 (' + j.tries + '번째)', key, e && e.message);
      if (j.tries < D.retries || j.again) later(key, j, j.again ? j.last + D.delayMs - Date.now() : D.retryMs); else { jobs.delete(key); mark(key, 0); }
    });
  }
  /** 서버가 켜질 때 — 꺼지기 전에 남아 있던 것을 이어서 (때가 이미 지났으면 3분 뒤) */
  async function start() {
    try {
      const list = (await (D.pending ? D.pending() : [])) || [];
      list.forEach((x) => {
        if (!x || !x.key || !(x.at > 0) || jobs.has(x.key)) return;
        const at = Math.max(x.at, Date.now() - D.delayMs + D.bootMs);
        touch(x.key, at); const j = jobs.get(x.key); if (j) j.marked = x.at;
      });
      return list.length;
    } catch (e) { log('[악보 PDF 자동 저장] 남은 일 읽기 실패', e && e.message); return 0; }
  }
  function stop() { stopped = true; jobs.forEach((j) => clearTimeout(j.timer)); jobs.clear(); }
  return { touch, start, stop, idle: () => chain, state: () => Array.from(jobs, ([key, j]) => ({ key, last: j.last, running: j.running, tries: j.tries })) };
}
module.exports = { create };
