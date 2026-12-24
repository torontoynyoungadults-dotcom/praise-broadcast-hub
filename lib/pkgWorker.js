/**
 * 악보 PDF 만들기를 딴 줄(worker)에서 — 만드는 동안에도 라이브 악보 · 다른 화면이 멈칫하지 않게.
 * 이 파일은 두 가지로 쓰임: 앱에서는 build(info), 딴 줄에서는 받은 것을 만들어 돌려줌. 딴 줄이 안 되면 예전처럼 그 자리에서.
 */
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const pkgPdf = require('./pkgPdf');
const sheetSearch = require('./sheetSearch');

if (!isMainThread && workerData && workerData.pkgInfo) {
  const info = workerData.pkgInfo;
  (info.files || []).forEach((f) => { f.buf = Buffer.from(f.buf.buffer, f.buf.byteOffset, f.buf.byteLength); });
  info.onProgress = (p, label) => parentPort.postMessage({ p, label });
  pkgPdf.build(info, sheetSearch.imagesToPdf).then((pdf) => { parentPort.postMessage({ pdf }); }, (e) => parentPort.postMessage({ err: String((e && e.message) || e) }));
}

function build(info) {
  const onProgress = info.onProgress || (() => {}), plain = Object.assign({}, info); delete plain.onProgress;
  const here = (why) => { console.error('[악보 PDF — 딴 줄에서 못 만들어 그 자리에서]', why); return pkgPdf.build(info, sheetSearch.imagesToPdf); };
  return new Promise((ok, no) => {
    let done = false, w; const end = (fn) => { if (done) return; done = true; clearTimeout(t); if (w) w.terminate().catch(() => {}); fn(); };
    const t = setTimeout(() => end(() => no(new Error('악보 PDF 만들기가 너무 오래 걸려요'))), 150000);
    try { w = new Worker(__filename, { workerData: { pkgInfo: plain } }); } catch (e) { return end(() => here(e.message).then(ok, no)); }
    w.on('message', (m) => { if (m.pdf) end(() => ok(Buffer.from(m.pdf.buffer, m.pdf.byteOffset, m.pdf.byteLength))); else if (m.err) end(() => here(m.err).then(ok, no)); else if (!done) onProgress(m.p, m.label); });
    w.on('error', (e) => end(() => here(e && e.message).then(ok, no)));
    w.on('exit', (c) => end(() => here('exit ' + c).then(ok, no)));
  });
}
module.exports = { build };
