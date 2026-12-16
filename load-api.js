// 서버 연결 파일을 고릅니다. 주소 끝에 ?mock=1 이 있으면 시험용 가짜 서버를 씁니다.
(function () {
  var mock = /[?&]mock=1/.test(location.search);
  var s = document.createElement('script');
  s.src = (mock ? 'api-mock.js' : 'api.js') + '?v=14';
  s.async = false;
  document.head.appendChild(s);
})();
