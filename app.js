// 한동리 마을 앱 — 화면과 동작
(function () {
  'use strict';
  var APP_VERSION = '14';

  var C = window.HD_CONFIG || {};
  var Store = window.Store;
  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');
  var DAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];

  var state = {
    dayOffset: 0,
    speakingId: null,
    installPrompt: null,
    recog: null,
    draft: null,
    navCount: 0
  };

  // ---------- 작은 도구들 ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ymd(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function parseYmd(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function fmtDate(s) { var d = parseYmd(s); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAYS[d.getDay()]; }
  function splitTime(hm) {
    if (!hm) return null;
    var p = hm.split(':').map(Number);
    var h = p[0], m = p[1] || 0;
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return { ap: h < 12 ? '오전' : '오후', hm: m ? h12 + '시 ' + m + '분' : h12 + '시' };
  }
  function daysFromToday(s) { return Math.round((parseYmd(s) - parseYmd(ymd(new Date()))) / 86400000); }
  function whenLabel(s) {
    var n = daysFromToday(s);
    if (n === 0) return '오늘';
    if (n === 1) return '내일';
    if (n === 2) return '모레';
    if (n > 0 && n % 7 === 0) return (n / 7) + '주 뒤';
    return n > 0 ? n + '일 뒤' : '';
  }
  function dateBox(s, yellow) {
    var d = parseYmd(s);
    return '<span class="timebox' + (yellow ? ' y' : '') + '"><span class="ap">' + (d.getMonth() + 1) + '월</span><span class="hm">' + d.getDate() + '일</span></span>';
  }
  function rowLink(it, inner) {
    var href = it.noticeId ? '#/notice/' + esc(it.noticeId) : '#/event/' + esc(it.id);
    return '<a class="row" href="' + href + '">' + inner + '<span class="row-chev">' + I.chev() + '</span></a>';
  }
  function upcomingRow(it, i) {
    var sub = DAYS[parseYmd(it.date).getDay()] + (it.time ? ' ' + timeText(it.time) : '') + (it.place ? ' · ' + it.place : '');
    var inner = dateBox(it.date, i % 2 === 1) +
      '<span class="row-main"><span class="row-title">' + esc(it.title) + '</span><span class="row-sub">' + esc(sub) + '</span>' +
      '<span class="when">' + esc(whenLabel(it.date)) + '</span></span>';
    return rowLink(it, inner);
  }
  function timeText(hm) { var t = splitTime(hm); return t ? t.ap + ' ' + t.hm : ''; }
  function hmOf(ts) { var d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function stampText(ts) {
    var d = new Date(ts);
    var same = ymd(d) === ymd(new Date());
    return (same ? '오늘 ' : (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ') + timeText(hmOf(ts));
  }
  function paras(text) {
    return String(text || '').split(/\n\s*\n|\n/).filter(function (p) { return p.trim(); })
      .map(function (p) { return '<p>' + esc(p.trim()) + '</p>'; }).join('');
  }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 무시 */ } }
  function ssGet(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* 무시 */ } }

  var toastTimer;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  function platform() {
    var ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document)) return 'ios';
    if (/Android/.test(ua)) return /SamsungBrowser/.test(ua) ? 'samsung' : 'android';
    return 'other';
  }

  // ---------- 아이콘 ----------
  function svg(path, size, sw) {
    return '<svg width="' + (size || 26) + '" height="' + (size || 26) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 2.3) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }
  var I = {
    home: function () { return svg('<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>', 23, 2.4); },
    speaker: function (s) { return svg('<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>', s || 30); },
    stop: function () { return svg('<rect x="6" y="6" width="12" height="12" rx="2"/>', 28); },
    cal: function () { return svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', 30); },
    megaphone: function () { return svg('<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M17 9a4 4 0 0 1 0 6"/>', 30); },
    phone: function (s) { return svg('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>', s || 30); },
    back: function () { return svg('<path d="m15 6-6 6 6 6"/>', 26, 2.6); },
    chev: function () { return svg('<path d="m9 6 6 6-6 6"/>', 26, 2.6); },
    down: function () { return svg('<path d="M12 5v14"/><path d="m6 13 6 6 6-6"/>', 24, 2.8); },
    check: function () { return svg('<path d="M5 12.5 10 17 19 7"/>', 28, 2.8); },
    clock: function () { return svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 26, 2.2); },
    pin: function (s) { return svg('<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>', s || 26, 2.2); },
    bag: function () { return svg('<path d="M20 7H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1z"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>', 26, 2.2); },
    mic: function () { return svg('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4"/>', 28); },
    list: function () { return svg('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>', 30); },
    book: function () { return svg('<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><circle cx="12" cy="9" r="2.5"/><path d="M8.5 14a3.5 3.5 0 0 1 7 0"/>', 30, 2.1); },
    sun: function () { return svg('<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>', 40, 2.2); },
    pen: function () { return svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', 26, 2.3); },
    plus: function () { return svg('<path d="M12 5v14M5 12h14"/>', 30, 2.6); },
    add: function () { return svg('<rect x="5" y="2" width="14" height="20" rx="3"/><path d="M12 8v6M9 11h6"/>', 28, 2.2); },
    share: function () { return svg('<path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>', 22, 2.4); },
    dots: function () { return svg('<circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/>', 22, 2.4); }
  };

  // ---------- 소리로 들려주기 ----------
  function speakText(n) {
    var parts = [n.title + '.', n.body];
    if (n.eventDate) parts.push('언제. ' + fmtDate(n.eventDate) + ' ' + timeText(n.eventTime) + '.');
    if (n.place) parts.push('어디서. ' + n.place + '.');
    if (n.bring) parts.push('준비물. ' + n.bring.replace(/\n/g, '. ') + '.');
    return parts.join('\n');
  }
  function eventSpeakText(e) {
    var parts = [e.title + '.', '언제. ' + fmtDate(e.date) + (e.time ? ' ' + timeText(e.time) : '') + '.'];
    if (e.place) parts.push('어디서. ' + e.place + '.');
    if (e.memo) parts.push(e.memo);
    return parts.join('\n');
  }
  function speakBtn(id) {
    var on = state.speakingId === id;
    return '<button class="btn-speak' + (on ? ' on' : '') + '" data-action="speak" data-id="' + esc(id) + '">' +
      (on ? I.stop() + ' 그만 듣기' : I.speaker() + ' 소리로 들려주기') + '</button>';
  }
  function refreshSpeakBtns() {
    var btns = app.querySelectorAll('[data-action="speak"]');
    for (var i = 0; i < btns.length; i++) btns[i].outerHTML = speakBtn(btns[i].getAttribute('data-id'));
  }
  function stopSpeak() {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    state.speakingId = null;
  }
  function toggleSpeak(id) {
    if (!('speechSynthesis' in window)) { toast('이 휴대폰에서는 소리로 들려주기를 쓸 수 없어요'); return; }
    if (state.speakingId === id) { stopSpeak(); refreshSpeakBtns(); return; }
    var n = Store.notice(id);
    var ev = n ? null : Store.event(id);
    if (!n && !ev) return;
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(n ? speakText(n) : eventSpeakText(ev));
    u.lang = 'ko-KR';
    u.rate = 0.9;
    var voices = window.speechSynthesis.getVoices() || [];
    var ko = voices.find(function (v) { return v.lang && v.lang.toLowerCase().indexOf('ko') === 0; });
    if (ko) u.voice = ko;
    u.onend = u.onerror = function () { if (state.speakingId === id) { state.speakingId = null; refreshSpeakBtns(); } };
    state.speakingId = id;
    window.speechSynthesis.speak(u);
    refreshSpeakBtns();
  }

  // ---------- 공통 조각 ----------
  function navBar(active) {
    var items = [
      ['home', '#/', I.cal(), '오늘'],
      ['schedule', '#/schedule', I.list(), '일정'],
      ['contacts', '#/contacts', I.book(), '연락처']
    ];
    return '<nav class="nav three" aria-label="메뉴">' + items.map(function (it) {
      var on = it[0] === active;
      return '<a href="' + it[1] + '" class="' + (on ? 'on' : '') + '"' + (on ? ' aria-current="page"' : '') + '>' + it[2] + it[3] + '</a>';
    }).join('') + '</nav>';
  }
  function timeBox(hm, yellow) {
    var t = splitTime(hm);
    if (!t) return '<span class="timebox' + (yellow ? ' y' : '') + '"><span class="hm sm">하루 종일</span></span>';
    return '<span class="timebox' + (yellow ? ' y' : '') + '"><span class="ap">' + t.ap + '</span><span class="hm' + (t.hm.length > 3 ? ' sm' : '') + '">' + esc(t.hm) + '</span></span>';
  }
  function topicMark(word) {
    // 어제는 / 오늘은 / 내일은
    var last = word.charCodeAt(word.length - 1) - 0xAC00;
    return word + (last >= 0 && last % 28 !== 0 ? '은' : '는');
  }

  // 화면에 보이는 마을 이름: "한동리" → "한동리 마을"
  function villageTitle() {
    var n = String(Store.villageName() || C.villageName || '우리').trim();
    return /마을$/.test(n) ? n : n + ' 마을';
  }

  // ---------- 주민: 홈 ----------
  function viewHome() {
    var today = new Date();
    var dayStr = ymd(today);
    var label = '오늘';
    var list = Store.notices();
    var n = list[0];
    var items = Store.scheduleFor(dayStr);

    var card;
    if (n) {
      var read = Store.isRead(n.id);
      card = '<section class="card notice-card" aria-label="가장 최근 공지">' +
        '<a class="tagrow preview-link" href="#/notice/' + esc(n.id) + '"><span class="tag' + (read ? ' read' : '') + '">' + (read ? '공지' : newLabel(n)) + '</span><span class="time">' + esc(stampText(n.createdAt)) + '</span></a>' +
        '<a class="n-title" href="#/notice/' + esc(n.id) + '">' + esc(n.title) + ' ›</a>' +
        '<a class="clamp3 preview-link" href="#/notice/' + esc(n.id) + '">' + esc(n.body.replace(/\n\s*\n/g, ' ').replace(/\n/g, ' ')) + '</a>' +
        '<a class="more-link" href="#/notice/' + esc(n.id) + '">전체 내용 보기 ›</a>' +
        speakBtn(n.id) +
        '</section>';
    } else {
      card = '<section class="card notice-card"><span class="n-title" style="font-size:1.375rem">아직 공지가 없어요</span></section>';
    }
    // 지난 공지는 탭 대신 공지 카드 바로 아래에서 들어갑니다
    if (list.length > 1) card += '<a class="btn-line more-btn past-btn" href="#/notices">' + I.megaphone() + ' 지난 공지 모두 보기 (' + list.length + '개)</a>';

    var rows = items.length ? '<div class="list">' + items.map(function (it, i) {
      var sub = esc(it.kind) + (it.place ? ' · ' + esc(it.place) : '');
      var inner = timeBox(it.time, i % 2 === 1) + '<span class="row-main"><span class="row-title">' + esc(it.title) + '</span><span class="row-sub">' + sub + '</span></span>';
      return rowLink(it, inner);
    }).join('') + '</div>' : emptyToday();

    var install = isStandalone() ? '' :
      '<a class="row install-row" href="#/install"><span class="ic">' + I.add() + '</span><span class="row-main"><span class="row-title">휴대폰 화면에 앱 추가하기</span><span class="row-sub">한 번만 해 두면 바로 열 수 있어요</span></span><span class="row-chev">' + I.chev() + '</span></a>';

    return '<div class="scroll">' +
      '<header class="hero">' +
        '<div class="toprow"><span class="brand">' + esc(villageTitle()) + '</span></div>' +
        '<div class="date-big">' + esc(fmtDate(dayStr)) + '</div>' +
      '</header>' +
      card +
      '<h2 class="sec-title">' + label + ' 일정</h2>' + rows +
      install +
      '</div>' + navBar('home');
  }

  function emptyToday() {
    var next = Store.upcoming(ymd(addDays(new Date(), 1)))[0];
    return '<section class="empty-today">' +
      '<span class="et-ic">' + I.sun() + '</span>' +
      '<span class="et-title">오늘은 마을 일정이 없어요</span>' +
      '<span class="et-sub">편안한 하루 보내세요</span>' +
      (next ? '<a class="et-next" href="' + (next.noticeId ? '#/notice/' + esc(next.noticeId) : '#/event/' + esc(next.id)) + '">' +
        '<span class="et-next-k">다음 일정 · ' + esc(whenLabel(next.date)) + '</span>' +
        '<span class="et-next-t">' + esc(next.title) + '</span>' +
        '<span class="et-next-d">' + esc(fmtDate(next.date) + (next.time ? ' ' + timeText(next.time) : '')) + '</span></a>' : '') +
      '<a class="btn-line more-btn" style="margin:0" href="#/schedule">' + I.list() + ' 앞으로 한 달 일정 보기</a>' +
      '</section>';
  }

  // ---------- 주민: 일정 상세 ----------
  function viewEvent(id) {
    var e = Store.event(id);
    if (!e) return viewMissing();
    var facts = [{ ic: I.clock(), k: '언제', v: fmtDate(e.date) + (e.time ? '\n' + timeText(e.time) : '') }];
    if (e.place) facts.push({ ic: I.pin(), k: '어디서', v: e.place, blue: true });
    var wl = whenLabel(e.date);
    return '<div class="topbar"><a class="pill-btn back" href="#/" data-action="back">' + I.back() + ' 뒤로</a></div>' +
      '<div class="scroll">' +
        '<header class="d-head">' +
          '<h1 class="d-title">' + esc(e.title) + '</h1>' +
          '<div class="d-meta"><span class="tag">' + esc(e.kind || '행사') + '</span>' + esc(fmtDate(e.date)) + (wl ? ' · ' + esc(wl) : '') + '</div>' +
          speakBtn(e.id) +
        '</header>' +
        (e.memo ? '<section class="card d-body"><span class="d-label">자세한 내용</span>' + paras(e.memo) + '</section>' : '') +
        '<section class="card facts" style="margin-top:.875rem" aria-label="한눈에 보기">' + facts.map(function (f) {
          return '<div class="fact"><span class="fact-ic' + (f.blue ? ' b' : '') + '">' + f.ic + '</span><span class="fact-txt"><span class="fact-k">' + f.k + '</span><span class="fact-v">' + esc(f.v) + '</span></span></div>';
        }).join('') + '</section>' +
      '</div>';
  }

  // ---------- 주민: 일정 모두 보기 ----------
  function viewScheduleAll() {
    var limit = ymd(addDays(new Date(), 30));
    var list = Store.upcoming(ymd(new Date())).filter(function (it) { return it.date <= limit; });
    var body;
    if (!list.length) body = '<div class="empty" style="margin-top:1rem">앞으로 한 달 안에 잡힌 일정이 없어요</div>';
    else {
      var groups = [];
      list.forEach(function (it) {
        var g = groups[groups.length - 1];
        var key = monthKey(it.date);
        if (!g || g.key !== key) groups.push(g = { key: key, items: [] });
        g.items.push(it);
      });
      body = groups.map(function (g) {
        return '<h2 class="sec-title">' + esc(g.key) + '</h2><div class="list">' + g.items.map(upcomingRow).join('') + '</div>';
      }).join('');
    }
    return '<div class="topbar"><span class="page-title">앞으로 한 달 일정</span></div>' +
      '<div class="scroll">' + body + '<p class="help" style="margin:.25rem 1.25rem 1rem">오늘부터 한 달 안의 일정만 보여요.</p></div>' + navBar('schedule');
  }
  function monthKey(s) {
    var d = parseYmd(s), now = new Date();
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return '이번 달';
    return (d.getFullYear() !== now.getFullYear() ? d.getFullYear() + '년 ' : '') + (d.getMonth() + 1) + '월';
  }

  // ---------- 주민: 연락처 ----------
  function viewContacts() {
    var list = (Store.contacts() || []).filter(function (c) { return c && c.name; });
    var body = list.length ? '<div class="list" style="margin-top:1rem">' + list.map(function (c) {
      var tel = String(c.phone || '').replace(/[^0-9+]/g, '');
      return '<section class="contact">' +
        '<span class="c-name">' + esc(c.name) + '</span>' +
        (c.role ? '<span class="c-role">' + esc(c.role) + '</span>' : '') +
        (tel ? '<span class="c-phone">' + esc(c.phone) + '</span>' +
          '<a class="btn-main blue c-call" href="tel:' + esc(tel) + '">' + I.phone(26) + ' 전화 걸기</a>'
          : '<span class="c-none">번호를 아직 넣지 않았어요</span>') +
        '</section>';
    }).join('') + '</div>' : '<div class="empty" style="margin-top:1rem">등록된 연락처가 없어요</div>';
    var mine = Store.myInquiries();
    var ask = '<section class="ask-card"><span class="c-name">사무소에 문의 남기기</span>' +
      '<span class="c-role">전화하기 어려우면 글이나 말로 남겨 주세요. 사무소에서 확인하고 연락드려요.</span>' +
      '<a class="btn-main" href="#/ask">' + I.pen() + ' 문의 쓰기</a></section>';
    var mineHtml = mine.length ? '<h2 class="sec-title">내가 남긴 문의</h2><div class="list">' + mine.map(function (q) {
      return '<div class="a-row"><div class="a-row-top"><span class="a-meta">' + esc(stampText(q.createdAt)) + '</span>' +
        '<span class="status' + (q.done ? ' done' : '') + '">' + (q.done ? '사무소 확인함' : '확인 기다리는 중') + '</span></div>' +
        '<p class="clamp2" style="color:var(--ink)">' + esc(q.text) + '</p></div>';
    }).join('') + '</div>' : '';
    return '<div class="topbar"><span class="page-title">마을 연락처</span></div>' +
      '<div class="scroll"><div class="list" style="margin-top:1rem">' + ask + '</div>' + body + mineHtml + '<p class="help" style="text-align:center;margin:1rem">앱 버전 ' + APP_VERSION + '</p></div>' + navBar('contacts');
  }

  // ---------- 주민: 문의 쓰기 ----------
  function viewAsk() {
    var hasSR = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    return '<div class="topbar"><a class="pill-btn back" href="#/contacts" data-action="back">' + I.back() + ' 뒤로</a><span class="page-title" style="font-size:1.25rem">사무소에 문의</span></div>' +
      '<div class="scroll"><form class="form" data-form="ask" novalidate>' +
        '<div class="field"><label for="q-name">이름</label><input id="q-name" maxlength="20" autocomplete="name" placeholder="예: 홍길동" value="' + esc(lsGet('hd.askName') || '') + '"></div>' +
        '<div class="field"><label for="q-phone">연락받을 번호 <span class="opt">(선택)</span></label><input id="q-phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" placeholder="예: 010-0000-0000" value="' + esc(lsGet('hd.askPhone') || '') + '"></div>' +
        '<div class="field"><label for="q-text">문의 내용</label>' +
          '<button type="button" class="mic" data-action="mic" data-target="q-text">' + I.mic() + '<span class="mic-label">말로 입력하기</span></button>' +
          '<textarea id="q-text" maxlength="500" placeholder="궁금한 점이나 부탁할 일을 써 주세요"></textarea>' +
          (hasSR ? '' : '<span class="help">키보드의 마이크 버튼을 눌러 말씀하셔도 글로 적힙니다.</span>') +
        '</div>' +
        '<p class="help">남겨 주신 이름과 번호는 사무소가 답을 드릴 때만 씁니다.</p>' +
        '<button class="btn-main" type="submit">' + I.check() + ' 문의 보내기</button>' +
      '</form></div>';
  }

  // ---------- 주민: 공지 상세 ----------
  function viewDetail(id) {
    var n = Store.notice(id);
    if (!n) return viewMissing();
    var read = Store.isRead(id);
    var facts = [];
    if (n.eventDate) facts.push({ ic: I.clock(), k: '언제', v: fmtDate(n.eventDate) + (n.eventTime ? '\n' + timeText(n.eventTime) : '') });
    if (n.place) facts.push({ ic: I.pin(), k: '어디서', v: n.place, blue: true });
    if (n.bring) facts.push({ ic: I.bag(), k: '준비물', v: n.bring });

    var factsHtml = facts.length ?
      '<div class="hint">아래에 ' + facts.map(function (f) { return f.k; }).join('·') + ' 안내가 있어요 ' + I.down() + '</div>' +
      '<section class="card facts" aria-label="한눈에 보기">' + facts.map(function (f) {
        return '<div class="fact"><span class="fact-ic' + (f.blue ? ' b' : '') + '">' + f.ic + '</span><span class="fact-txt"><span class="fact-k">' + f.k + '</span><span class="fact-v">' + esc(f.v) + '</span></span></div>';
      }).join('') + '</section>' : '';

    return '<div class="topbar"><a class="pill-btn back" href="#/" data-action="back">' + I.back() + ' 뒤로</a>' + '</div>' +
      '<div class="scroll">' +
        '<header class="d-head">' +
          '<h1 class="d-title">' + esc(n.title) + '</h1>' +
          '<div class="d-meta">' + (read ? '' : '<span class="tag">' + newLabel(n) + '</span>') + esc(stampText(n.createdAt)) + (n.rev ? ' (고침)' : '') + ' · ' + esc(n.author || C.authorName || '이장') + '</div>' +
          speakBtn(n.id) +
        '</header>' +
        '<section class="card d-body"><span class="d-label">공지 내용</span>' + paras(n.body) + '</section>' +
        factsHtml +
      '</div>' +
      '<div class="bottombar">' + readBtn(n.id) + '</div>';
  }
  function newLabel(n) { return n && n.rev ? '고친 공지' : '새 공지'; }
  function readBtn(id) {
    return Store.isRead(id) ?
      '<button class="btn-main done" disabled>' + I.check() + ' 확인했어요</button>' :
      '<button class="btn-main" data-action="read" data-id="' + esc(id) + '">' + I.check() + ' 확인했어요</button>';
  }

  // ---------- 주민: 지난 공지 ----------
  function viewNotices() {
    var list = Store.notices();
    var body = list.length ? '<div class="list" style="margin-top:1rem">' + list.map(function (n) {
      var read = Store.isRead(n.id);
      return '<a class="row" href="#/notice/' + esc(n.id) + '"><span class="row-main">' +
        '<span class="row-sub">' + esc(stampText(n.createdAt)) + (read ? ' · 확인함' : '') + '</span>' +
        '<span class="row-title">' + (read ? '' : '<span class="tag" style="font-size:.9375rem;padding:.125rem .5rem;margin-right:.375rem;vertical-align:middle">' + (n.rev ? '고침' : '새') + '</span>') + esc(n.title) + '</span>' +
        '<p class="clamp2">' + esc(n.body.replace(/\s+/g, ' ')) + '</p>' +
        '</span><span class="row-chev">' + I.chev() + '</span></a>';
    }).join('') + '</div>' : '<div class="empty" style="margin-top:1rem">아직 공지가 없어요</div>';
    return '<div class="topbar"><a class="pill-btn back" href="#/" data-action="back">' + I.back() + ' 뒤로</a><span class="page-title">지난 공지</span><span></span></div>' +
      '<div class="scroll">' + body + '</div>' + navBar('home');
  }

  // ---------- 주민: 설치 안내 ----------
  function viewInstall() {
    var p = platform();
    var content;
    if (isStandalone()) {
      content = '<div class="ok-box">' + I.check() + ' 이미 휴대폰 화면에 추가되어 있어요</div>';
    } else if (state.installPrompt) {
      content = '<h2>버튼 하나만 누르면 돼요</h2><p>아래 노란 버튼을 누르고, 뜨는 창에서 <b>설치</b>를 눌러 주세요.</p>' +
        '<button class="btn-main" data-action="install">' + I.add() + ' 휴대폰 화면에 추가</button>';
    } else if (p === 'ios') {
      content = '<h2>아이폰은 세 번만 누르면 돼요</h2>' +
        '<p>꼭 <b>사파리(Safari)</b>로 열어 주세요.</p>' +
        step(1, '화면 아래쪽 가운데 <span class="kbd">' + I.share() + ' 공유</span> 버튼을 눌러요') +
        step(2, '아래로 내려서 <b>홈 화면에 추가</b>를 눌러요') +
        step(3, '오른쪽 위 <b>추가</b>를 누르면 끝이에요');
    } else if (p === 'samsung') {
      content = '<h2>삼성 인터넷은 이렇게 해요</h2>' +
        step(1, '화면 아래 오른쪽 <span class="kbd">≡ 메뉴</span>를 눌러요') +
        step(2, '<b>현재 페이지 추가</b>를 눌러요') +
        step(3, '<b>홈 화면</b>을 고르면 끝이에요');
    } else if (p === 'android') {
      content = '<h2>크롬은 이렇게 해요</h2>' +
        step(1, '오른쪽 위 <span class="kbd">' + I.dots() + '</span> 버튼을 눌러요') +
        step(2, '<b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 눌러요') +
        step(3, '<b>설치</b>를 누르면 끝이에요');
    } else {
      content = '<h2>휴대폰에서 열어 주세요</h2><p>이 주소를 휴대폰에서 열면 앱처럼 추가할 수 있어요.</p><p style="font-weight:800;color:var(--ink);word-break:break-all">' + esc(location.href.replace(/#.*$/, '')) + '</p>';
    }
    return '<div class="topbar"><a class="pill-btn back" href="#/" data-action="back">' + I.back() + ' 뒤로</a>' + '</div>' +
      '<div class="scroll"><section class="card guide">' + content + '</section></div>';
  }
  function step(n, html) {
    return '<div class="step"><span class="step-num">' + n + '</span><span class="step-txt">' + html + '</span></div>';
  }

  function viewMissing() {
    return '<div class="topbar"><a class="pill-btn back" href="#/">' + I.back() + ' 처음으로</a></div>' +
      '<div class="scroll"><div class="empty" style="margin-top:1rem">찾는 공지가 없어요. 지워졌을 수 있어요.</div></div>';
  }

  // ---------- 말로 입력하기 ----------
  function setMic(on) {
    var b = app.querySelector('[data-action="mic"]');
    if (!b) return;
    b.classList.toggle('on', on);
    b.querySelector('.mic-label').textContent = on ? '듣고 있어요 · 눌러서 멈추기' : '말로 입력하기';
  }
  function stopMic() {
    if (state.recog) { try { state.recog.stop(); } catch (e) { /* 무시 */ } state.recog = null; }
  }
  function toggleMic(targetId) {
    if (state.recog) { stopMic(); setMic(false); return; }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('이 휴대폰은 이 버튼을 지원하지 않아요. 키보드의 마이크 버튼을 눌러 주세요.'); return; }
    var ta = document.getElementById(targetId || 'f-body');
    var base = ta.value ? ta.value.replace(/\s*$/, '') + ' ' : '';
    var finalText = '';
    var r = new SR();
    r.lang = 'ko-KR';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interim += t;
      }
      ta.value = base + finalText + interim;
    };
    r.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('마이크 사용을 허용해 주세요');
    };
    r.onend = function () { if (state.recog === r) { state.recog = null; setMic(false); } };
    try { r.start(); state.recog = r; setMic(true); } catch (e) { toast('마이크를 켜지 못했어요'); }
  }

  // ---------- 앱 설치 ----------
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    state.installPrompt = e;
    if (currentRoute()[0] === 'install') render();
  });
  window.addEventListener('appinstalled', function () {
    state.installPrompt = null;
    toast('휴대폰 화면에 추가했어요');
  });


  // ---------- 큰 확인 창 (휴대폰 기본 확인 창 대신) ----------
  var pendingConfirm = null;
  function askConfirm(msg, okLabel, onOk) {
    pendingConfirm = onOk;
    var box = document.createElement('div');
    box.className = 'modal-bg';
    box.innerHTML = '<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="m-msg">' +
      '<p id="m-msg">' + esc(msg).replace(/\n/g, '<br>') + '</p>' +
      '<button class="btn-main danger" data-action="m-ok">' + esc(okLabel) + '</button>' +
      '<button class="btn-line" data-action="m-cancel">취소</button></div>';
    app.appendChild(box);
    box.querySelector('[data-action="m-cancel"]').focus();
  }
  function closeConfirm() {
    var b = app.querySelector('.modal-bg');
    if (b) b.remove();
    pendingConfirm = null;
  }

  // ---------- 불러오는 중 / 연결 문제 ----------
  function viewLoading() {
    return '<div class="scroll"><div class="status-box">' +
      '<span class="spinner" aria-hidden="true"></span>' +
      '<span class="et-title">마을 소식을 불러오는 중이에요</span>' +
      '<span class="et-sub">잠시만 기다려 주세요</span></div></div>';
  }
  function viewProblem(msg) {
    return '<div class="scroll"><div class="status-box">' +
      '<span class="et-title">' + esc(msg) + '</span>' +
      '<span class="et-sub">인터넷 연결을 확인하고 다시 열어 주세요</span>' +
      '<button class="btn-main" style="max-width:20rem" data-action="reload">다시 불러오기</button></div></div>';
  }

  // ---------- 화면 고르기 ----------
  function currentRoute() {
    return (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean);
  }
  // fromData: 서버 내용이 바뀌어서 다시 그리는 경우 (읽어 주기·스크롤 위치를 그대로 둠)
  function render(fromData) {
    var r = currentRoute();
    if (fromData && (r[0] === 'ask' || r[0] === 'install')) return; // 글 쓰는 중에는 화면을 바꾸지 않음
    if (!fromData) { stopSpeak(); stopMic(); }
    if (r[0] === 'admin') { location.href = 'admin.html'; return; }
    var html;
    if (window.API_ERROR) html = viewProblem('서버에 연결하지 못했어요');
    else if (!window.API || !Store.ready()) html = (Store.error() || Date.now() - bootAt > 12000) ? viewProblem('마을 소식을 불러오지 못했어요') : viewLoading();
    else if (!Store.villageExists()) html = viewProblem('마을 정보가 아직 등록되지 않았어요');
    else if (!r.length) html = viewHome();
    else if (r[0] === 'notice' && r[1]) html = viewDetail(decodeURIComponent(r[1]));
    else if (r[0] === 'notices') html = viewNotices();
    else if (r[0] === 'install') html = viewInstall();
    else if (r[0] === 'schedule') html = viewScheduleAll();
    else if (r[0] === 'contacts') html = viewContacts();
    else if (r[0] === 'ask') html = viewAsk();
    else if (r[0] === 'event' && r[1]) html = viewEvent(decodeURIComponent(r[1]));
    else html = viewHome();
    if (html === '') return;
    var sc = app.querySelector('.scroll');
    var keep = fromData && sc ? sc.scrollTop : 0;
    app.innerHTML = html;
    sc = app.querySelector('.scroll');
    if (sc) sc.scrollTop = keep;
    var title = app.querySelector('.d-title, .page-title');
    document.title = (title ? title.textContent + ' · ' : '') + villageTitle();
  }

  window.addEventListener('hashchange', function () { state.navCount++; render(); });

  // ---------- 눌렀을 때 ----------
  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action');
    var id = el.getAttribute('data-id');

    if (a === 'back') {
      e.preventDefault();
      if (state.navCount > 0) history.back(); else location.hash = '#/';
    } else if (a === 'speak') {
      toggleSpeak(id);
    } else if (a === 'read') {
      Store.markRead(id);
      el.outerHTML = readBtn(id);
      var tag = app.querySelector('.d-meta .tag');
      if (tag) tag.remove();
      toast('확인했다고 마을에 알렸어요');
    } else if (a === 'install') {
      var p = state.installPrompt;
      if (p) { p.prompt(); p.userChoice.finally(function () { state.installPrompt = null; render(); }); }
    } else if (a === 'mic') {
      toggleMic(el.getAttribute('data-target'));
    } else if (a === 'reload') {
      location.reload();
    } else if (a === 'm-ok') {
      var fn = pendingConfirm; closeConfirm(); if (fn) fn();
    } else if (a === 'm-cancel') {
      closeConfirm();
    }
  });

  // 연락받을 번호: 숫자만 눌러도 010-1234-5678 처럼 빼기(-)를 넣어 줍니다
  app.addEventListener('input', function (e) {
    if (e.target.id !== 'q-phone' || e.target.selectionStart !== e.target.value.length) return;
    var d = e.target.value.replace(/[^0-9]/g, '').slice(0, 11), v;
    if (/^02/.test(d)) v = d.length <= 2 ? d : d.length <= 5 ? d.slice(0, 2) + '-' + d.slice(2) : d.length <= 9 ? d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5) : d.slice(0, 2) + '-' + d.slice(2, 6) + '-' + d.slice(6, 10);
    else v = d.length <= 3 ? d : d.length <= 6 ? d.slice(0, 3) + '-' + d.slice(3) : d.length <= 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
    if (v !== e.target.value) e.target.value = v;
  });

  app.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-form]');
    if (!f) return;
    e.preventDefault();
    if (f.getAttribute('data-form') !== 'ask') return;
    stopMic();
    var q = { name: document.getElementById('q-name').value.trim(), phone: document.getElementById('q-phone').value.trim(), text: document.getElementById('q-text').value.trim() };
    if (!q.name) { toast('이름을 써 주세요'); document.getElementById('q-name').focus(); return; }
    if (!q.text) { toast('문의 내용을 써 주세요'); document.getElementById('q-text').focus(); return; }
    var btn = f.querySelector('[type="submit"]');
    if (btn) { btn.disabled = true; btn.lastChild.textContent = ' 보내는 중…'; }
    lsSet('hd.askName', q.name);
    lsSet('hd.askPhone', q.phone);
    Store.addInquiry(q).then(function () {
      toast('문의를 남겼어요. 사무소에서 확인하고 연락드려요.');
      // 연락처 화면에서 왔으면 그 화면으로 되돌아갑니다 (쓰기 화면이 뒤로 가기 기록에 남지 않게)
      if (state.navCount > 0) history.back(); else location.replace('#/contacts');
    }).catch(function () {
      if (btn) { btn.disabled = false; btn.lastChild.textContent = ' 문의 보내기'; }
      toast('보내지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
    });
  });

  // 목소리 목록은 늦게 준비되는 휴대폰이 있어 미리 불러 둡니다
  if ('speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = function () { window.speechSynthesis.getVoices(); };
  }

  // 날짜가 바뀌면(자정이 지나면) 화면을 새로 그립니다
  var lastDay = ymd(new Date());
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && ymd(new Date()) !== lastDay) { lastDay = ymd(new Date()); render(); }
  });

  var BUSY_ROUTE = /^#\/ask/;
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
        // 앱을 다시 볼 때마다 새 버전이 있는지 확인합니다
        document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}); });
      }).catch(function () { /* 미리보기 환경 등에서는 무시 */ });
    });
    // 새 버전이 설치되면 화면을 한 번 새로 불러옵니다 (글을 쓰는 중이면 다 쓴 뒤에)
    var hadController = !!navigator.serviceWorker.controller, reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadController || reloading) { hadController = true; return; }
      function tryReload() {
        if (reloading) return;
        if (BUSY_ROUTE.test(location.hash) || document.querySelector('.modal-bg')) return;
        reloading = true; location.reload();
      }
      tryReload();
      window.addEventListener('hashchange', tryReload);
    });
  }

  // 서버가 준비되면 데이터를 받기 시작합니다
  Store.onChange(function () { render(true); });
  var bootAt = Date.now();
  function boot() { Store.start(); render(); }
  setTimeout(function () { if (!Store.ready()) render(true); }, 12500);
  if (window.API) boot(); else window.addEventListener('api-ready', boot, { once: true });
  window.addEventListener('api-error', function () { render(); });
  setTimeout(function () { if (!window.API && !window.API_ERROR) { window.API_ERROR = 'timeout'; render(); } }, 15000);
  render();
})();
