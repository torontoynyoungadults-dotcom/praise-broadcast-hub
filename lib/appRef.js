/** 서버(express app) 한 개를 기억 — 화면 밖 작업(자동 메일의 PDF 만들기 등)이 app 설정(rtFlush 등)을 쓸 수 있게. server.js 가 set */
let _app = null;
module.exports = { set(a) { _app = a; }, get() { return _app; } };
