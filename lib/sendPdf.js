/** PDF 보내기 — 일부만 달라는 요청(Range)도 받음: 화면(pdf.js)이 다 받기 전에 첫 장부터 그릴 수 있게 */
module.exports = function sendPdf(req, res, pdf, name) {
  const total = pdf.length, m = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range || ''));
  res.set({ 'Content-Type': 'application/pdf', 'Cache-Control': 'private, no-store', 'Accept-Ranges': 'bytes', 'Content-Encoding': 'identity',
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(name)}.pdf` });
  if (m) {
    const a = Number(m[1]), b = Math.min(total - 1, m[2] ? Number(m[2]) : total - 1);
    if (a > b) return res.status(416).set('Content-Range', `bytes */${total}`).end();
    return res.status(206).set({ 'Content-Range': `bytes ${a}-${b}/${total}`, 'Content-Length': String(b - a + 1) }).end(pdf.subarray(a, b + 1));
  }
  res.set('Content-Length', String(total)).end(pdf);
};
