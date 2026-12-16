// 주민 앱 데이터 — 서버(API)에서 받아 온 공지·일정·연락처·문의를 들고 있다가 화면에 줍니다.
// 서버 내용이 바뀌면 onChange 로 화면을 다시 그리게 알려 줍니다.
window.Store = (function () {
  'use strict';
  var C = window.HD_CONFIG || {};
  var READ_KEY = 'hd.read.v2';

  var s = { village: null, notices: [], schedule: [], myInq: [], loaded: { village: false, notices: false, schedule: false }, error: '' };
  var listeners = [];
  function emit() { listeners.forEach(function (f) { try { f(); } catch (e) { /* 무시 */ } }); }

  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function safeGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function safeSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 무시 */ } }

  var readSet;
  try { readSet = new Set(JSON.parse(safeGet(READ_KEY) || '[]')); } catch (e) { readSet = new Set(); }

  function vid() {
    var m = /[?&]v=([a-z0-9-]+)/.exec(location.search);
    return m ? m[1] : (C.villageId || 'handong');
  }
  function onErr(e) { s.error = (e && e.code) || 'error'; emit(); }

  function readKey(id) {
    var n = s.notices.find(function (x) { return x.id === id; });
    return id + ':' + (n && n.rev || 0);
  }
  // 예약 공지: 등록 시간(publishAt)이 지난 공지만 주민에게 보입니다
  function shownAt(n) { return n.publishAt || n.createdAt || 0; }
  function published() {
    var now = Date.now();
    return s.notices.filter(function (n) { return shownAt(n) <= now; })
      .map(function (n) { return Object.assign({}, n, { createdAt: shownAt(n) }); });
  }
  // 다음 예약 시간이 되면 화면을 새로 그립니다
  var pubTimer = null;
  function armTimer() {
    clearTimeout(pubTimer);
    var now = Date.now(), next = Infinity;
    s.notices.forEach(function (n) { var t = shownAt(n); if (t > now && t < next) next = t; });
    if (next === Infinity) return;
    pubTimer = setTimeout(function () { emit(); armTimer(); }, Math.min(next - now + 500, 6 * 3600000));
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && s.notices.length) { emit(); armTimer(); } });

  var inqUnsub = null;
  function watchMine() {
    if (inqUnsub) inqUnsub();
    inqUnsub = window.API.watchMyInquiries(vid(), function (l) { s.myInq = l; emit(); }, function () {});
  }

  function asEvent(n) {
    return { id: n.id, date: n.eventDate, time: n.eventTime, title: n.title, place: n.place, kind: '공지', noticeId: n.id };
  }
  function asSched(x) {
    return { id: x.id, date: x.date, time: x.time, title: x.title, place: x.place, kind: x.kind || '행사', memo: x.memo || '' };
  }
  function byTime(a, b) { return ((a.date || '') + (a.time || '99:99')).localeCompare((b.date || '') + (b.time || '99:99')); }

  return {
    villageId: vid,
    onChange: function (fn) { listeners.push(fn); },

    start: function () {
      var API = window.API, v = vid();
      API.watchVillage(v, function (x) { s.village = x; s.loaded.village = true; emit(); }, onErr);
      API.watchNotices(v, function (l) { s.notices = l; s.loaded.notices = true; armTimer(); emit(); }, onErr);
      API.watchSchedule(v, function (l) { s.schedule = l; s.loaded.schedule = true; emit(); }, onErr);
      // 문의를 남긴 적이 있는 휴대폰만 "내가 남긴 문의"를 불러옵니다
      if (API.auth.current()) watchMine();
    },
    ready: function () { return s.loaded.village && s.loaded.notices && s.loaded.schedule; },
    error: function () { return s.error; },
    villageExists: function () { return !!s.village; },
    villageName: function () { return s.village && s.village.name ? s.village.name : (C.villageName || ''); },
    contacts: function () {
      var c = s.village && Array.isArray(s.village.contacts) && s.village.contacts.length ? s.village.contacts : (C.contacts || []);
      return c;
    },

    notices: function () { return published().sort(function (a, b) { return b.createdAt - a.createdAt; }); },
    notice: function (id) { return published().find(function (n) { return n.id === id; }) || null; },

    // 고친 공지는 다시 "새 공지"가 됩니다 (공지 번호 + 고친 횟수로 기억)
    isRead: function (id) { return readSet.has(readKey(id)); },
    markRead: function (id) {
      var k = readKey(id);
      if (readSet.has(k)) return;
      readSet.add(k);
      safeSet(READ_KEY, JSON.stringify(Array.from(readSet)));
      var n = s.notices.find(function (x) { return x.id === id; });
      window.API.markRead(vid(), id, n && n.rev || 0).catch(function () { /* 인터넷이 끊겨도 괜찮아요 */ });
    },

    event: function (id) { var x = s.schedule.find(function (e) { return e.id === id; }); return x ? asSched(x) : null; },
    scheduleFor: function (date) {
      var own = s.schedule.filter(function (x) { return x.date === date; }).map(asSched);
      var fromN = published().filter(function (n) { return n.eventDate === date; }).map(asEvent);
      return own.concat(fromN).sort(byTime);
    },
    upcoming: function (fromDate) {
      var own = s.schedule.filter(function (x) { return x.date >= fromDate; }).map(asSched);
      var fromN = published().filter(function (n) { return n.eventDate && n.eventDate >= fromDate; }).map(asEvent);
      return own.concat(fromN).sort(byTime);
    },

    myInquiries: function () { return s.myInq.slice().sort(function (a, b) { return b.createdAt - a.createdAt; }); },
    addInquiry: function (q) {
      return window.API.addInquiry(vid(), q).then(function () { watchMine(); });
    },

    today: function () { return ymd(new Date()); }
  };
})();
