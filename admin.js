// 마을 관리 앱 — 전체 관리자(앱 제작자·읍사무소)와 마을 관리자(이장·마을 사무소)가 함께 씁니다.
// 전체 관리자: 이메일로 로그인 → 마을 추가, 마을 관리자 초대, 읍 전체 공지, 모든 마을 관리
// 마을 관리자: 초대 링크로 한 번 등록 → 자기 마을의 공지·일정·문의·연락처만 관리
(function () {
  'use strict';
  var APP_VERSION = '14';

  var app = document.getElementById('app');
  var toastEl = document.getElementById('toast');
  var DAYS = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  var KINDS = ['행사', '건강', '모임', '교육', '기타'];

  var state = {
    user: null,        // 로그인한 사람
    me: null,          // admins 문서 (마을 관리자일 때)
    role: null,        // 'super' | 'village' | null
    authKnown: false,
    draft: null,       // 쓰는 중인 공지
    eupDraft: null,    // 쓰는 중인 읍 전체 공지
    newInvite: null,   // 방금 만든 초대 코드
    contactsDirty: false,
    reads: {},         // 공지별 확인 수
    navCount: 0,
    recog: null,
    busy: false,
    pub: { mode: 'now', date: '', time: '08:00' }  // 언제 등록할지
  };

  // ---------- 작은 도구들 ----------
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function parseYmd(s) { var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function fmtDate(s) { var d = parseYmd(s); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAYS[d.getDay()]; }
  function timeText(hm) {
    if (!hm) return '';
    var p = hm.split(':').map(Number), h = p[0], m = p[1] || 0, h12 = h % 12 === 0 ? 12 : h % 12;
    return (h < 12 ? '오전 ' : '오후 ') + h12 + '시' + (m ? ' ' + m + '분' : '');
  }
  function stamp(ts) {
    var d = new Date(ts), same = ymd(d) === ymd(new Date());
    return (same ? '오늘 ' : (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ') + timeText(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
  }
  function paras(t) {
    return String(t || '').split(/\n+/).filter(function (p) { return p.trim(); }).map(function (p) { return '<p>' + esc(p.trim()) + '</p>'; }).join('');
  }
  // 숫자만 눌러도 064-783-0000, 010-1234-5678 처럼 빼기(-)를 넣어 줍니다
  function formatPhone(v) {
    var d = String(v || '').replace(/[^0-9]/g, '').slice(0, 11);
    if (/^02/.test(d)) {
      if (d.length <= 2) return d;
      if (d.length <= 5) return d.slice(0, 2) + '-' + d.slice(2);
      if (d.length <= 9) return d.slice(0, 2) + '-' + d.slice(2, 5) + '-' + d.slice(5);
      return d.slice(0, 2) + '-' + d.slice(2, 6) + '-' + d.slice(6, 10);
    }
    if (/^1[5-9]/.test(d) && d.length <= 8) return d.length <= 4 ? d : d.slice(0, 4) + '-' + d.slice(4);
    if (d.length <= 3) return d;
    if (d.length <= 6) return d.slice(0, 3) + '-' + d.slice(3);
    if (d.length <= 10) return d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6);
    return d.slice(0, 3) + '-' + d.slice(3, 7) + '-' + d.slice(7);
  }
  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
  var toastTimer;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2800);
  }
  function errMsg(e) {
    var c = (e && e.code) || '';
    if (/invalid-credential|wrong-password|user-not-found|invalid-email/.test(c)) return '이메일이나 비밀번호가 맞지 않아요';
    if (/too-many-requests/.test(c)) return '여러 번 틀려서 잠시 막혔어요. 조금 뒤에 다시 해 주세요';
    if (/permission-denied/.test(c)) return '이 일을 할 권한이 없어요';
    if (/unavailable|network/.test(c)) return '인터넷 연결을 확인해 주세요';
    return '잘 되지 않았어요. 다시 해 주세요';
  }
  function inviteLink(code) { return location.origin + location.pathname + '#/invite/' + code; }

  // ---------- 아이콘 ----------
  function svg(path, size, sw) {
    return '<svg width="' + (size || 26) + '" height="' + (size || 26) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (sw || 2.3) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg>';
  }
  var I = {
    back: function () { return svg('<path d="m15 6-6 6 6 6"/>', 26, 2.6); },
    chev: function () { return svg('<path d="m9 6 6 6-6 6"/>', 26, 2.6); },
    check: function () { return svg('<path d="M5 12.5 10 17 19 7"/>', 26, 2.8); },
    mic: function () { return svg('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v4"/>', 28); },
    pen: function () { return svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', 26, 2.3); },
    plus: function () { return svg('<path d="M12 5v14M5 12h14"/>', 26, 2.6); },
    megaphone: function () { return svg('<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M17 9a4 4 0 0 1 0 6"/>', 28); },
    cal: function () { return svg('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', 28); },
    chat: function () { return svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/>', 28); },
    book: function () { return svg('<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5z"/><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><circle cx="12" cy="9" r="2.5"/><path d="M8.5 14a3.5 3.5 0 0 1 7 0"/>', 28, 2.1); },
    people: function () { return svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14a6.5 6.5 0 0 1 3.5 6"/>', 24, 2.2); },
    link: function () { return svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', 22, 2.3); },
    share: function () { return svg('<path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>', 22, 2.4); },
    phone: function () { return svg('<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>', 22); }
  };

  // ---------- 서버 구독 (보고 있는 화면에 필요한 것만 받아 옵니다) ----------
  var live = {};   // key → { unsub, data, ok }
  function want(map) {
    Object.keys(live).forEach(function (k) {
      if (!map[k]) { try { live[k].unsub(); } catch (e) { /* 무시 */ } delete live[k]; }
    });
    Object.keys(map).forEach(function (k) {
      if (live[k]) return;
      var slot = { data: null, ok: false, unsub: function () {} };
      live[k] = slot;
      slot.unsub = map[k](function (d) { slot.data = d; slot.ok = true; onData(); }, function (e) { slot.err = e; slot.ok = true; onData(); });
    });
  }
  function got(k) { return live[k] && live[k].ok ? live[k].data : null; }
  function loaded(keys) { return keys.every(function (k) { return live[k] && live[k].ok; }); }
  var dataTimer;
  function onData() { clearTimeout(dataTimer); dataTimer = setTimeout(function () { render(true); }, 30); }

  function villagesSub(cb, e) { return API.watchVillages(cb, e); }
  function vSubs(vid) {
    var m = {};
    m['v:' + vid] = function (cb, e) { return API.watchVillage(vid, cb, e); };
    m['n:' + vid] = function (cb, e) { return API.watchNotices(vid, cb, e); };
    m['s:' + vid] = function (cb, e) { return API.watchSchedule(vid, cb, e); };
    m['q:' + vid] = function (cb, e) { return API.watchInquiries(vid, cb, e); };
    return m;
  }

  // ---------- 공통 조각 ----------
  // 화면 아래에 늘 보이는 버튼 막대 (아래로 내리지 않아도 버튼이 보이게)
  function bar(inner) { return '<div class="bottombar">' + inner + '</div>'; }
  function submitBtn(formId, label) { return '<button class="btn-main" type="submit" form="' + formId + '">' + label + '</button>'; }
  function top(title, backHref, right) {
    return '<div class="admin-top">' +
      (backHref ? '<a class="pill-btn back" href="' + backHref + '" data-action="back">' + I.back() + ' 뒤로</a>' : '') +
      '<span class="page-title">' + esc(title) + '</span>' + (right || '<span></span>') + '</div>';
  }
  function loadingView(title) {
    return top(title || '마을 관리') + '<div class="scroll"><div class="status-box"><span class="spinner" aria-hidden="true"></span><span class="et-title">불러오는 중이에요</span></div></div>';
  }
  function vNav(vid, active) {
    var q = got('q:' + vid) || [];
    var waiting = q.filter(function (x) { return !x.done; }).length;
    var items = [
      ['notices', I.megaphone(), '공지'],
      ['schedule', I.cal(), '일정'],
      ['inq', I.chat(), '문의' + (waiting ? ' <span class="badge">' + waiting + '</span>' : '')],
      ['contacts', I.book(), '연락처']
    ];
    return '<nav class="nav" aria-label="메뉴">' + items.map(function (it) {
      var on = it[0] === active;
      return '<a href="#/v/' + vid + '/' + it[0] + '" class="' + (on ? 'on' : '') + '"' + (on ? ' aria-current="page"' : '') + '>' + it[1] + '<span>' + it[2] + '</span></a>';
    }).join('') + '</nav>';
  }
  function villageName(vid) {
    var v = got('v:' + vid);
    var n = v && v.name ? v.name : vid;
    return /마을$/.test(n) ? n : n + ' 마을';
  }

  // ---------- 로그인 ----------
  function viewLogin() {
    want({});
    var anonNote = state.user && state.user.anonymous
      ? '<p class="help">이 휴대폰은 아직 마을 관리자로 등록되지 않았어요. 읍사무소에서 받은 <b>초대 링크</b>를 눌러 주세요.</p>' : '';
    return top('마을 관리') + '<div class="scroll">' +
      '<form class="form card login-card" data-form="login" novalidate>' +
        '<h2>전체 관리자 로그인</h2>' +
        '<div class="field"><label for="l-email">이메일</label><input id="l-email" type="email" autocomplete="username" inputmode="email"></div>' +
        '<div class="field"><label for="l-pw">비밀번호</label><input id="l-pw" type="password" autocomplete="current-password"></div>' +
        '<button class="btn-main" type="submit">' + I.check() + ' 로그인</button>' +
      '</form>' +
      '<div class="demo-note">이장님·마을 사무소는 로그인하지 않아요. 읍사무소에서 보내 드린 <b>초대 링크</b>를 한 번 누르면 이 휴대폰이 마을 관리자로 등록됩니다.</div>' +
      anonNote + '<p class="help pad ver">앱 버전 ' + APP_VERSION + '</p></div>';
  }

  // ---------- 초대 받기 ----------
  var inviteCache = {};
  function viewInvite(code) {
    if (state.role === 'super') {
      return top('초대 링크') + '<div class="scroll"><div class="guide card"><h2>전체 관리자로 로그인된 상태예요</h2>' +
        '<p>초대 링크는 이장님 휴대폰에서 열어 주세요. 이 창에서 등록하면 전체 관리자 계정이 바뀌지 않아요.</p>' +
        '<p class="help">초대 링크: ' + esc(inviteLink(code)) + '</p><a class="btn-line" href="#/">처음 화면으로</a></div></div>';
    }
    var c = inviteCache[code];
    if (!c) {
      inviteCache[code] = { loading: true };
      API.getInvite(code).then(function (inv) {
        if (!inv) { inviteCache[code] = { bad: '없는 초대 링크예요' }; render(); return; }
        if (inv.used) { inviteCache[code] = { bad: '이미 사용한 초대 링크예요' }; render(); return; }
        if (inv.expiresAt && inv.expiresAt < Date.now()) { inviteCache[code] = { bad: '기간(7일)이 지난 초대 링크예요' }; render(); return; }
        inviteCache[code] = { inv: inv };
        want({ ['v:' + inv.villageId]: function (cb, e) { return API.watchVillage(inv.villageId, cb, e); } });
        render();
      }).catch(function () { inviteCache[code] = { bad: '초대 정보를 불러오지 못했어요' }; render(); });
      return loadingView('초대 받기');
    }
    if (c.loading) return loadingView('초대 받기');
    if (c.bad) {
      return top('초대 받기') + '<div class="scroll"><div class="guide card"><h2>' + esc(c.bad) + '</h2>' +
        '<p>읍사무소에 새 초대 링크를 부탁해 주세요.</p></div></div>';
    }
    var vid = c.inv.villageId;
    want({ ['v:' + vid]: function (cb, e) { return API.watchVillage(vid, cb, e); } });
    if (state.me && state.me.villageId === vid) { redirect('#/v/' + vid); return ''; }
    return top('초대 받기') + '<div class="scroll"><div class="guide card">' +
      '<h2>' + esc(villageName(vid)) + ' 관리자로 등록할까요?</h2>' +
      '<p>등록하면 이 휴대폰에서 공지를 쓰고, 일정을 넣고, 주민 문의를 볼 수 있어요.</p>' +
      '<div class="fact"><span class="fact-txt"><span class="fact-k">이름</span><span class="fact-v">' + esc(c.inv.name) + '</span></span></div>' +
      '<button class="btn-main" data-action="claim" data-id="' + esc(code) + '">' + I.check() + ' 관리자로 등록하기</button>' +
      '<p class="help">등록한 뒤에는 이 화면을 <b>휴대폰 홈 화면에 추가</b>해 두세요. 인터넷 창의 기록을 지우면 다시 초대를 받아야 해요.</p>' +
      '</div></div>';
  }

  // ---------- 전체 관리자: 처음 화면 ----------
  function viewOwnerHome() {
    want({ villages: villagesSub, admins: function (cb, e) { return API.watchAdmins(cb, e); }, invites: function (cb, e) { return API.watchInvites(cb, e); } });
    if (!loaded(['villages', 'admins', 'invites'])) return loadingView('전체 관리');
    var vs = got('villages') || [], ads = got('admins') || [], inv = got('invites') || [];
    var now = Date.now();
    var cards = vs.map(function (v) {
      var nAd = ads.filter(function (a) { return a.villageId === v.id; }).length;
      var nInv = inv.filter(function (i) { return i.villageId === v.id && !i.used && i.expiresAt > now; }).length;
      var status = nAd ? '<span class="st ok">운영 중</span>' : (nInv ? '<span class="st wait">초대 보냄</span>' : '<span class="st none">관리자 없음</span>');
      return '<div class="a-row">' +
        '<div class="a-row-top"><span><span class="a-title">' + esc(v.name) + '</span> <span class="a-meta">(' + esc(v.id) + ')</span></span>' + status + '</div>' +
        '<span class="a-meta">관리자 ' + nAd + '명' + (nInv ? ' · 초대 대기 ' + nInv + '건' : '') + '</span>' +
        '<div class="a-btns"><a class="mini-btn strong" href="#/v/' + esc(v.id) + '">마을 관리 들어가기</a>' +
        '<a class="mini-btn" href="#/v/' + esc(v.id) + '/admins">' + I.people() + ' 관리자 초대</a></div>' +
      '</div>';
    }).join('');
    return top('전체 관리', '', '<button class="pill-btn" data-action="logout">로그아웃</button>') +
      '<div class="scroll">' +
        '<div class="admin-actions">' +
          '<a class="btn-main" href="#/eup">' + I.megaphone() + '<span>읍 전체 공지</span></a>' +
          '<a class="btn-main alt" href="#/add-village">' + I.plus() + '<span>마을 추가</span></a>' +
        '</div>' +
        '<div class="sec-title">마을 ' + vs.length + '곳</div>' +
        '<div class="list">' + (cards || '<div class="empty">아직 등록한 마을이 없어요. 위의 "마을 추가"를 눌러 첫 마을을 만들어 주세요.</div>') + '</div>' +
        '<p class="help pad">로그인: ' + esc(state.user && state.user.email) + ' · 앱 버전 ' + APP_VERSION + '</p>' +
      '</div>';
  }

  function viewAddVillage() {
    want({ villages: villagesSub });
    return top('마을 추가', '#/') + '<div class="scroll"><form class="form" id="frm-village" data-form="village" novalidate>' +
      '<div class="field"><label for="v-name">마을 이름</label><input id="v-name" maxlength="20" placeholder="예: 한동리"></div>' +
      '<div class="field"><label for="v-id">영문 이름 (주소에 쓰임)</label><input id="v-id" maxlength="30" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="예: handong">' +
        '<span class="help">영어 소문자·숫자·빼기(-)만 쓸 수 있어요. 한 번 정하면 바꿀 수 없어요.<br>주민 앱 주소: …/?v=<b>영문이름</b></span></div>' +
    '</form></div>' + bar(submitBtn('frm-village', I.check() + ' 마을 만들기'));
  }

  // ---------- 전체 관리자: 읍 전체 공지 ----------
  function viewEup(preview) {
    want({ villages: villagesSub });
    if (!loaded(['villages'])) return loadingView('읍 전체 공지');
    var vs = got('villages') || [];
    var d = state.eupDraft || { vids: vs.map(function (v) { return v.id; }), title: '', body: '', author: '구좌읍사무소', eventDate: '', eventTime: '', place: '', bring: '' };
    if (preview) {
      if (!state.eupDraft) { redirect('#/eup'); return ''; }
      var names = vs.filter(function (v) { return d.vids.indexOf(v.id) >= 0; }).map(function (v) { return v.name; }).join(', ');
      return top('등록 전 확인', '#/eup') + '<div class="scroll"><div class="preview-wrap">' +
        '<span class="preview-label">받는 마을 (' + d.vids.length + '곳): ' + esc(names) + '</span>' +
        previewCard(d) + pubBox() + '</div></div>' +
        bar('<button class="btn-main" data-action="send-eup">' + I.check() + ' ' + d.vids.length + '개 마을에 등록하기</button>' +
        '<a class="btn-line" href="#/eup">고치기</a>');
    }
    var boxes = vs.map(function (v) {
      return '<label class="chk"><input type="checkbox" name="eup-v" value="' + esc(v.id) + '"' + (d.vids.indexOf(v.id) >= 0 ? ' checked' : '') + '> ' + esc(v.name) + '</label>';
    }).join('');
    return top('읍 전체 공지', '#/') + '<div class="scroll"><form class="form" id="frm-eup" data-form="eup" novalidate>' +
      '<div class="group-box"><span class="group-title">받는 마을</span><div class="chk-grid">' + (boxes || '<span class="help">마을을 먼저 추가해 주세요</span>') + '</div></div>' +
      noticeFields(d) +
      '<div class="field"><label for="f-author">보내는 곳</label><input id="f-author" maxlength="20" value="' + esc(d.author) + '"></div>' +
      '</form></div>' + bar(submitBtn('frm-eup', I.check() + ' 확인'));
  }

  // ---------- 쉬운 날짜·시간 고르기 ----------
  // 날짜: 월·일만 고릅니다 (지난 날짜를 고르면 내년으로 봅니다)
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function opts(list, cur) {
    return list.map(function (o) { return '<option value="' + o[0] + '"' + (String(o[0]) === String(cur) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
  }
  function datePick(px, ymdVal, allowEmpty, noChips) {
    var m = '', d = '';
    if (ymdVal) { var p = ymdVal.split('-'); m = +p[1]; d = +p[2]; }
    var months = [], days = [];
    for (var i = 1; i <= 12; i++) months.push([i, i + '월']);
    for (var j = 1; j <= 31; j++) days.push([j, j + '일']);
    if (allowEmpty) { months.unshift(['', '월']); days.unshift(['', '일']); }
    var chips = [['0', '오늘'], ['1', '내일'], ['2', '모레']];
    if (allowEmpty) chips.push(['none', '날짜 없음']);
    return '<div class="pick" data-pick="date" data-px="' + px + '">' +
      (noChips ? '' : '<div class="chips">' + chips.map(function (c) { return '<button type="button" class="chip" data-action="pick-day" data-px="' + px + '" data-add="' + c[0] + '">' + c[1] + '</button>'; }).join('') + '</div>') +
      '<div class="pick-row"><select id="' + px + '-m" aria-label="월">' + opts(months, m) + '</select>' +
      '<select id="' + px + '-d" aria-label="일">' + opts(days, d) + '</select></div>' +
      '<div class="pick-say" id="' + px + '-say">' + esc(dateSay(px, m, d)) + '</div></div>';
  }
  function ymdFrom(m, d) {
    if (!m || !d) return '';
    var t = new Date(), y = t.getFullYear();
    if (d > new Date(y, m, 0).getDate()) return 'bad';
    var x = new Date(y, m - 1, d);
    if (x < new Date(t.getFullYear(), t.getMonth(), t.getDate())) x = new Date(y + 1, m - 1, d);
    return ymd(x);
  }
  function dateSay(px, m, d) {
    var v = ymdFrom(+m, +d);
    if (!m && !d) return '날짜를 정하지 않았어요';
    if (!m || !d) return '월과 일을 모두 골라 주세요';
    if (v === 'bad') return m + '월에는 ' + d + '일이 없어요';
    var diff = Math.round((parseYmd(v) - parseYmd(ymd(new Date()))) / 86400000);
    var rel = diff === 0 ? ' (오늘)' : diff === 1 ? ' (내일)' : diff === 2 ? ' (모레)' : '';
    return '→ ' + (parseYmd(v).getFullYear() !== new Date().getFullYear() ? parseYmd(v).getFullYear() + '년 ' : '') + fmtDate(v) + rel;
  }
  function readDate(px) {
    var m = document.getElementById(px + '-m'), d = document.getElementById(px + '-d');
    if (!m || !d) return '';
    if (!m.value && !d.value) return '';
    if (!m.value || !d.value) return 'bad';
    return ymdFrom(+m.value, +d.value);
  }
  // 시간: 오전/오후 · 시 · 분(5분 단위)
  function timePick(px, hm, allowEmpty) {
    var ap = '', h = '', mi = '0';
    if (hm) {
      var p = hm.split(':').map(Number), H = p[0], M = Math.round((p[1] || 0) / 5) * 5;
      if (M === 60) { M = 0; H = (H + 1) % 24; }
      ap = H < 12 ? 'am' : 'pm'; h = H % 12 === 0 ? 12 : H % 12; mi = M;
    }
    var aps = [['am', '오전'], ['pm', '오후']];
    if (allowEmpty) aps.unshift(['', '시간 없음']);
    var hs = [], ms = [];
    for (var i = 1; i <= 12; i++) hs.push([i, i + '시']);
    for (var j = 0; j < 60; j += 5) ms.push([j, (j < 10 ? '0' : '') + j + '분']);
    return '<div class="pick" data-pick="time" data-px="' + px + '"><div class="pick-row three">' +
      '<select id="' + px + '-ap" aria-label="오전 오후">' + opts(aps, ap) + '</select>' +
      '<select id="' + px + '-h" aria-label="시"' + (allowEmpty && !ap ? ' disabled' : '') + '>' + opts(hs, h || 9) + '</select>' +
      '<select id="' + px + '-mi" aria-label="분"' + (allowEmpty && !ap ? ' disabled' : '') + '>' + opts(ms, mi) + '</select></div></div>';
  }
  function readTime(px) {
    var ap = document.getElementById(px + '-ap');
    if (!ap || !ap.value) return '';
    var h = +document.getElementById(px + '-h').value % 12 + (ap.value === 'pm' ? 12 : 0);
    var m = +document.getElementById(px + '-mi').value;
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
  }
  function setPickDate(px, x) {
    var m = document.getElementById(px + '-m'), d = document.getElementById(px + '-d');
    m.value = x ? x.getMonth() + 1 : ''; d.value = x ? x.getDate() : '';
    updateSay(px);
  }
  function updateSay(px) {
    var say = document.getElementById(px + '-say');
    if (say) say.textContent = dateSay(px, document.getElementById(px + '-m').value, document.getElementById(px + '-d').value);
  }

  // ---------- 언제 등록할까요? (바로 / 예약) ----------
  function pubBox(editing) {
    var p = state.pub;
    var later = p.mode === 'later';
    return '<div class="group-box when-box"><span class="group-title">언제 등록할까요?</span>' +
      '<div class="seg"><button type="button" class="' + (later ? '' : 'on') + '" data-action="pub-mode" data-mode="now">' + (later ? '' : I.check()) + ' 지금 바로</button>' +
      '<button type="button" class="' + (later ? 'on' : '') + '" data-action="pub-mode" data-mode="later">' + (later ? I.check() : '') + ' 예약하기</button></div>' +
      (later ? '<span class="label">등록할 날짜</span>' + datePick('pub', p.date, false, true) +
        '<span class="label">등록할 시간</span>' + timePick('pubt', p.time, false) +
        '<span class="help">정한 시간이 되면 주민 앱에 공지가 나타나요. 그 전에는 주민에게 보이지 않아요.</span>'
        : '<span class="help">' + (editing ? '등록하기를 누르면 고친 내용이 바로 주민 앱 맨 위에 다시 나타나요.' : '등록하기를 누르면 바로 주민 앱에 나타나요.') + '</span>') +
      '</div>';
  }
  function keepPub() {
    if (state.pub.mode === 'later' && document.getElementById('pub-m')) {
      var d = readDate('pub'); if (d && d !== 'bad') state.pub.date = d;
      state.pub.time = readTime('pubt') || state.pub.time;
    }
  }
  function resetPub() { state.pub = { mode: 'now', date: ymd(addDays(new Date(), 1)), time: '08:00' }; }
  // 등록 시각(밀리초). 문제가 있으면 안내하고 null
  function pubTime() {
    if (state.pub.mode !== 'later') return Date.now();
    var d = readDate('pub'), t = readTime('pubt');
    if (!d || d === 'bad') { toast('등록할 날짜를 다시 골라 주세요'); return null; }
    var p = d.split('-').map(Number), q = t.split(':').map(Number);
    var at = new Date(p[0], p[1] - 1, p[2], q[0], q[1]).getTime();
    if (at < Date.now() + 60000) { toast('지금보다 뒤의 시간을 골라 주세요'); return null; }
    return at;
  }
  function whenText(ts) {
    var d = new Date(ts);
    return fmtDate(ymd(d)) + ' ' + timeText(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
  }

  // ---------- 공지 입력 칸 (마을 공지·읍 공지 함께 씀) ----------
  function noticeFields(d) {
    var hasSR = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
    return '<div class="field"><label for="f-title">제목</label><input id="f-title" maxlength="40" placeholder="예: 토요일 마을 대청소" value="' + esc(d.title) + '"></div>' +
      '<div class="field"><label for="f-body">내용</label>' +
        '<button type="button" class="mic" data-action="mic" data-target="f-body">' + I.mic() + '<span class="mic-label">말로 입력하기</span></button>' +
        '<textarea id="f-body" maxlength="2000" placeholder="주민들께 알릴 내용을 써 주세요">' + esc(d.body) + '</textarea>' +
        (hasSR ? '' : '<span class="help">키보드의 마이크 버튼을 눌러 말씀하셔도 글로 적힙니다.</span>') + '</div>' +
      '<div class="group-box"><span class="group-title">행사가 있으면 <span class="opt">(없으면 비워 두세요)</span></span>' +
        '<div class="field"><span class="label">날짜</span>' + datePick('ev', d.eventDate, true, true) + '</div>' +
        '<div class="field"><span class="label">시간</span>' + timePick('evt', d.eventTime, true) + '</div>' +
        '<div class="field"><label for="f-place">어디서</label><input id="f-place" maxlength="40" placeholder="예: 마을회관 앞" value="' + esc(d.place) + '"></div>' +
        '<div class="field"><label for="f-bring">준비물</label><input id="f-bring" maxlength="80" placeholder="예: 목장갑, 모자" value="' + esc(d.bring) + '"></div>' +
      '</div>';
  }
  function readNoticeFields() {
    return { title: val('f-title'), body: val('f-body'), eventDate: readDate('ev'), eventTime: readTime('evt'), place: val('f-place'), bring: val('f-bring'), author: val('f-author') || '이장' };
  }
  function checkNotice(d) {
    if (!d.title) { toast('제목을 써 주세요'); return false; }
    if (!d.body) { toast('내용을 써 주세요'); return false; }
    if (d.eventDate === 'bad') { toast('행사 날짜의 월과 일을 다시 골라 주세요'); return false; }
    if (d.eventTime && !d.eventDate) { toast('행사 날짜도 골라 주세요'); return false; }
    return true;
  }
  function previewCard(d, editing) {
    var facts = '';
    if (d.eventDate) facts += '<div class="fact"><span class="fact-txt"><span class="fact-k">언제</span><span class="fact-v">' + esc(fmtDate(d.eventDate) + (d.eventTime ? ' ' + timeText(d.eventTime) : '')) + '</span></span></div>';
    if (d.place) facts += '<div class="fact"><span class="fact-txt"><span class="fact-k">어디서</span><span class="fact-v">' + esc(d.place) + '</span></span></div>';
    if (d.bring) facts += '<div class="fact"><span class="fact-txt"><span class="fact-k">준비물</span><span class="fact-v">' + esc(d.bring) + '</span></span></div>';
    return '<div class="preview-card"><div class="card pv">' +
      '<span class="tag">' + (editing ? '고친 공지' : '새 공지') + '</span><h3 class="pv-title">' + esc(d.title) + '</h3>' +
      '<div class="pv-body">' + paras(d.body) + '</div>' + facts +
      '<span class="a-meta">보내는 사람: ' + esc(d.author || '이장') + '</span></div></div>';
  }

  // ---------- 마을: 공지 ----------
  function guardVillage(vid) {
    if (state.role === 'super') return true;
    if (state.role === 'village' && state.me.villageId === vid) return true;
    redirect(state.role === 'village' ? '#/v/' + state.me.villageId : '#/');
    return false;
  }
  function vTop(vid) {
    var right = state.role === 'super' ? '<a class="pill-btn" href="#/v/' + vid + '/admins">' + I.people() + ' 관리자</a>' : '<span></span>';
    return top(villageName(vid), state.role === 'super' ? '#/' : '', right);
  }

  function viewNotices(vid) {
    var keys = Object.keys(vSubs(vid));
    if (!loaded(keys)) return loadingView(villageName(vid));
    if (!got('v:' + vid)) return top('마을 관리', state.role === 'super' ? '#/' : '') + '<div class="scroll"><div class="empty" style="margin-top:1rem">없는 마을이에요</div></div>';
    var now = Date.now();
    function at(n) { return n.publishAt || n.createdAt || 0; }
    var all = (got('n:' + vid) || []).slice().sort(function (a, b) { return at(b) - at(a); });
    var waiting = all.filter(function (n) { return at(n) > now; }).reverse();
    var ns = all.filter(function (n) { return at(n) <= now; });
    function row(n, isWait) {
      var r = state.reads[n.id];
      return '<div class="a-row' + (isWait ? ' wait-row' : '') + '"><div class="a-row-top"><span class="a-title">' + esc(n.title) + '</span>' +
        (isWait ? '<span class="st wait">예약</span>' : '<span class="reads">확인<b>' + (r == null ? '…' : r + '명') + '</b></span>') + '</div>' +
        (isWait ? '<span class="a-meta strong">' + esc(whenText(at(n))) + '에 등록돼요</span>' : '') +
        '<span class="a-meta">' + (isWait ? '' : esc(stamp(at(n))) + (n.rev ? ' (' + n.rev + '번 고침)' : '') + ' · ') + esc(n.author || '이장') + (n.eventDate ? ' · 행사 ' + esc(fmtDate(n.eventDate)) : '') + '</span>' +
        '<span class="a-body clamp2">' + esc(n.body) + '</span>' +
        '<div class="a-btns"><a class="mini-btn strong" href="#/v/' + vid + '/edit/' + esc(n.id) + '">' + I.pen() + ' 고치기</a>' +
        '<button class="del" data-action="del-notice" data-id="' + esc(n.id) + '">' + (isWait ? '예약 취소' : '지우기') + '</button></div></div>';
    }
    var rows = ns.map(function (n) { return row(n, false); }).join('');
    var waitRows = waiting.map(function (n) { return row(n, true); }).join('');
    loadReads(vid, ns);
    if (waiting.length) { clearTimeout(state.waitTimer); state.waitTimer = setTimeout(function () { render(true); }, Math.min(at(waiting[0]) - now + 500, 3600000)); }
    return vTop(vid) + '<div class="scroll">' +
      '<div class="pad-top"><a class="btn-main big-write" href="#/v/' + vid + '/new">' + I.pen() + ' 새 공지 쓰기</a></div>' +
      (waitRows ? '<div class="sec-title">예약된 공지 ' + waiting.length + '개</div><div class="list">' + waitRows + '</div>' : '') +
      '<div class="sec-title">보낸 공지 ' + ns.length + '개</div>' +
      '<div class="list">' + (rows || '<div class="empty">아직 보낸 공지가 없어요</div>') + '</div>' +
      '<p class="help pad ver">앱 버전 ' + APP_VERSION + '</p>' +
      '</div>' + vNav(vid, 'notices');
  }
  var readsLoading = {};
  function loadReads(vid, ns) {
    ns.slice(0, 20).forEach(function (n) {
      if (state.reads[n.id] != null || readsLoading[n.id]) return;
      readsLoading[n.id] = true;
      API.countReads(vid, n.id, n.rev || 0).then(function (c) { state.reads[n.id] = c; onData(); }).catch(function () { state.reads[n.id] = 0; });
    });
  }

  // 공지 고치기: 보낸 공지의 내용을 불러와서 같은 화면에서 고칩니다
  function viewEdit(vid, nid) {
    want(vSubs(vid));
    if (!(state.draft && state.draft.editId === nid)) {
      if (!loaded(['n:' + vid])) return loadingView('공지 고치기');
      var n = (got('n:' + vid) || []).find(function (x) { return x.id === nid; });
      if (!n) return top('공지 고치기', '#/v/' + vid) + '<div class="scroll"><div class="empty" style="margin-top:1rem">지워졌거나 없는 공지예요</div></div>';
      state.draft = { vid: vid, editId: nid, title: n.title || '', body: n.body || '', eventDate: n.eventDate || '', eventTime: n.eventTime || '', place: n.place || '', bring: n.bring || '', author: n.author || '이장' };
    }
    return viewNew(vid, false);
  }
  function viewNew(vid, preview) {
    want(vSubs(vid));
    var d = state.draft && state.draft.vid === vid ? state.draft : { vid: vid, title: '', body: '', eventDate: '', eventTime: '', place: '', bring: '', author: '이장' };
    var editing = !!d.editId;
    var formHref = '#/v/' + vid + (editing ? '/edit/' + d.editId : '/new');
    if (preview) {
      if (!state.draft) { redirect('#/v/' + vid + '/new'); return ''; }
      return top(editing ? '고친 공지 확인' : '등록 전 확인', formHref) + '<div class="scroll"><div class="preview-wrap">' +
        '<span class="preview-label">주민 휴대폰에 이렇게 보여요</span>' + previewCard(d, editing) + pubBox(editing) + '</div></div>' +
        bar('<button class="btn-main" data-action="send-notice" data-id="' + vid + '">' + I.check() + ' 등록하기</button>' +
        '<a class="btn-line" href="' + formHref + '">고치기</a>');
    }
    return top(editing ? '공지 고치기' : '새 공지 쓰기', '#/v/' + vid) + '<div class="scroll">' +
      (editing ? '<p class="demo-note">고친 뒤 등록하면 주민 앱 맨 위에 <b>"고친 공지"</b>로 다시 나타나고, 주민들은 다시 "확인했어요"를 누르게 돼요.</p>' : '') +
      '<form class="form" id="frm-notice" data-form="notice" data-vid="' + vid + '" novalidate>' +
      noticeFields(d) +
      '<div class="field"><label for="f-author">보내는 사람</label><input id="f-author" maxlength="20" value="' + esc(d.author) + '"></div>' +
      '</form></div>' + bar(submitBtn('frm-notice', I.check() + ' 확인'));
  }

  // ---------- 마을: 일정 ----------
  function viewSchedule(vid) {
    if (!loaded(Object.keys(vSubs(vid)))) return loadingView(villageName(vid));
    var today = ymd(new Date());
    var all = (got('s:' + vid) || []).slice().sort(function (a, b) { return (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')); });
    var up = all.filter(function (s) { return s.date >= today; });
    var past = all.filter(function (s) { return s.date < today; }).reverse();
    function row(s) {
      return '<div class="a-row"><div class="a-row-top"><span class="a-title">' + esc(s.title) + '</span><span class="st none">' + esc(s.kind || '행사') + '</span></div>' +
        '<span class="a-meta">' + esc(fmtDate(s.date) + (s.time ? ' ' + timeText(s.time) : '') + (s.place ? ' · ' + s.place : '')) + '</span>' +
        (s.memo ? '<span class="a-body">' + esc(s.memo) + '</span>' : '') +
        '<div class="a-btns"><button class="del" data-action="del-sched" data-id="' + esc(s.id) + '" data-vid="' + vid + '">지우기</button></div></div>';
    }
    return vTop(vid) + '<div class="scroll">' +
      '<div class="pad-top"><a class="btn-main big-write" href="#/v/' + vid + '/sched-new">' + I.plus() + ' 일정 넣기</a></div>' +
      '<p class="help pad">주민 앱에는 오늘부터 한 달 안의 일정이 보여요. 행사 날짜를 넣은 공지도 일정에 함께 보여요.</p>' +
      '<div class="sec-title">다가오는 일정 ' + up.length + '개</div>' +
      '<div class="list">' + (up.map(row).join('') || '<div class="empty">다가오는 일정이 없어요</div>') + '</div>' +
      (past.length ? '<details class="past"><summary>지난 일정 ' + past.length + '개 보기</summary><div class="list">' + past.slice(0, 30).map(row).join('') + '</div></details>' : '') +
      '</div>' + vNav(vid, 'schedule');
  }
  function viewSchedNew(vid) {
    want(vSubs(vid));
    return top('일정 넣기', '#/v/' + vid + '/schedule') + '<div class="scroll"><form class="form" id="frm-sched" data-form="sched" data-vid="' + vid + '" novalidate>' +
      '<div class="field"><label for="s-title">무슨 일정인가요?</label><input id="s-title" maxlength="40" placeholder="예: 경로당 건강 체조"></div>' +
      '<div class="field-row"><div class="field"><label for="s-date">날짜</label><input id="s-date" type="date" value="' + ymd(new Date()) + '"></div>' +
      '<div class="field"><label for="s-time">시간 <span class="opt">(선택)</span></label><input id="s-time" type="time"></div></div>' +
      '<div class="field"><label for="s-place">어디서 <span class="opt">(선택)</span></label><input id="s-place" maxlength="40"></div>' +
      '<div class="field"><label for="s-kind">종류</label><select id="s-kind">' + KINDS.map(function (k) { return '<option>' + k + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="s-memo">알릴 말 <span class="opt">(선택)</span></label><textarea id="s-memo" maxlength="300" style="min-height:6rem" placeholder="예: 편한 옷을 입고 오세요"></textarea></div>' +
      '</form></div>' + bar(submitBtn('frm-sched', I.check() + ' 일정 저장하기'));
  }

  // ---------- 마을: 문의 ----------
  function viewInq(vid) {
    if (!loaded(Object.keys(vSubs(vid)))) return loadingView(villageName(vid));
    var q = (got('q:' + vid) || []).slice().sort(function (a, b) { return (a.done - b.done) || (b.createdAt - a.createdAt); });
    var rows = q.map(function (x) {
      var tel = String(x.phone || '').replace(/[^0-9+]/g, '');
      return '<div class="a-row' + (x.done ? ' done' : '') + '"><div class="a-row-top"><span class="a-title">' + esc(x.name) + '</span>' +
        (x.done ? '<span class="st ok">확인함</span>' : '<span class="st wait">새 문의</span>') + '</div>' +
        '<span class="a-meta">' + esc(stamp(x.createdAt)) + '</span>' +
        '<span class="a-body">' + esc(x.text) + '</span>' +
        '<div class="a-btns">' + (tel ? '<a class="mini-btn" href="tel:' + esc(tel) + '">' + I.phone() + ' ' + esc(x.phone) + '</a>' : '<span class="a-meta">번호 없음</span>') +
        (x.done ? '' : '<button data-action="inq-done" data-id="' + esc(x.id) + '" data-vid="' + vid + '">확인함</button>') +
        '<button class="del" data-action="del-inq" data-id="' + esc(x.id) + '" data-vid="' + vid + '">지우기</button></div></div>';
    }).join('');
    return vTop(vid) + '<div class="scroll"><p class="help pad">주민이 "사무소에 문의"로 남긴 글이에요. 확인함을 누르면 주민 휴대폰에 "사무소 확인함"으로 보여요.</p>' +
      '<div class="list">' + (rows || '<div class="empty">받은 문의가 없어요</div>') + '</div></div>' + vNav(vid, 'inq');
  }

  // ---------- 마을: 연락처 ----------
  var contactRows = null;
  function viewContacts(vid) {
    if (!loaded(Object.keys(vSubs(vid)))) return loadingView(villageName(vid));
    if (!state.contactsDirty || !contactRows) {
      var v = got('v:' + vid) || {};
      contactRows = (v.contacts && v.contacts.length ? v.contacts : [{ name: '마을 사무소', role: '마을 일, 공지 문의', phone: '' }]).map(function (c) { return { name: c.name || '', role: c.role || '', phone: c.phone || '' }; });
    }
    var rows = contactRows.map(function (c, i) {
      return '<div class="group-box">' +
        '<div class="field"><label for="c-name-' + i + '">이름</label><input id="c-name-' + i + '" data-c="name" data-i="' + i + '" maxlength="20" value="' + esc(c.name) + '" placeholder="예: 청년회 회장"></div>' +
        '<div class="field"><label for="c-role-' + i + '">하는 일 <span class="opt">(선택)</span></label><input id="c-role-' + i + '" data-c="role" data-i="' + i + '" maxlength="30" value="' + esc(c.role) + '"></div>' +
        '<div class="field"><label for="c-phone-' + i + '">전화번호</label><input id="c-phone-' + i + '" data-c="phone" data-i="' + i + '" type="tel" inputmode="tel" maxlength="20" value="' + esc(c.phone) + '" placeholder="예: 064-000-0000"></div>' +
        '<div class="a-btns"><button type="button" data-action="c-up" data-i="' + i + '"' + (i ? '' : ' disabled') + '>위로</button>' +
        '<button type="button" class="del" data-action="c-del" data-i="' + i + '">이 연락처 빼기</button></div></div>';
    }).join('');
    return vTop(vid) + '<div class="scroll"><form class="form" id="frm-contacts" data-form="contacts" data-vid="' + vid + '" novalidate>' +
      '<p class="help">주민 앱 "연락처" 화면에 위에서부터 순서대로 보여요.</p>' + rows +
      '<button type="button" class="btn-line" data-action="c-add">' + I.plus() + ' 연락처 더하기</button>' +
      '</form></div>' + bar(submitBtn('frm-contacts', I.check() + ' 연락처 저장하기' + (state.contactsDirty ? ' (고친 내용 있음)' : ''))) + vNav(vid, 'contacts');
  }

  // ---------- 전체 관리자: 마을 관리자 초대 ----------
  function viewAdmins(vid) {
    var m = vSubs(vid);
    m.admins = function (cb, e) { return API.watchAdmins(cb, e); };
    m.invites = function (cb, e) { return API.watchInvites(cb, e); };
    want(m);
    if (!loaded(['v:' + vid, 'admins', 'invites'])) return loadingView('관리자 초대');
    var now = Date.now();
    var ads = (got('admins') || []).filter(function (a) { return a.villageId === vid; });
    var inv = (got('invites') || []).filter(function (i) { return i.villageId === vid && !i.used; });
    var adRows = ads.map(function (a) {
      return '<div class="a-row"><div class="a-row-top"><span class="a-title">' + esc(a.name || '이름 없음') + '</span><span class="st ok">등록됨</span></div>' +
        '<span class="a-meta">' + (a.createdAt ? esc(stamp(a.createdAt)) + ' 등록' : '') + '</span>' +
        '<div class="a-btns"><button class="del" data-action="del-admin" data-id="' + esc(a.id) + '" data-name="' + esc(a.name || '') + '">관리자에서 빼기</button></div></div>';
    }).join('');
    var invRows = inv.map(function (i) {
      var expired = i.expiresAt < now;
      var fresh = state.newInvite === i.id;
      return '<div class="a-row' + (fresh ? ' fresh' : '') + '"><div class="a-row-top"><span class="a-title">' + esc(i.name) + '</span>' +
        (expired ? '<span class="st none">기간 지남</span>' : '<span class="st wait">초대 보냄</span>') + '</div>' +
        '<span class="a-meta">' + (expired ? '기간이 지났어요. 지우고 새로 만들어 주세요' : new Date(i.expiresAt).toLocaleDateString('ko-KR') + '까지 쓸 수 있어요') + '</span>' +
        (expired ? '' : '<input class="link-box" readonly value="' + esc(inviteLink(i.id)) + '" aria-label="초대 링크">') +
        '<div class="a-btns">' + (expired ? '' :
          '<button data-action="copy-link" data-id="' + esc(i.id) + '">' + I.link() + ' 링크 복사</button>' +
          (navigator.share ? '<button data-action="share-link" data-id="' + esc(i.id) + '" data-name="' + esc(i.name) + '">' + I.share() + ' 보내기</button>' : '')) +
        '<button class="del" data-action="del-invite" data-id="' + esc(i.id) + '">초대 취소</button></div></div>';
    }).join('');
    return top(villageName(vid) + ' 관리자', '#/') + '<div class="scroll">' +
      '<form class="form card pad-card" data-form="invite" data-vid="' + vid + '" novalidate>' +
        '<span class="group-title">새로 초대하기</span>' +
        '<div class="field"><label for="i-name">누구를 초대하나요?</label><input id="i-name" maxlength="30" placeholder="예: 이장 홍길동"></div>' +
        '<button class="btn-main" type="submit">' + I.link() + ' 초대 링크 만들기</button>' +
        '<span class="help">만든 링크를 문자나 카카오톡으로 보내 주세요. 받은 분이 휴대폰에서 링크를 누르면 등록돼요. 링크는 한 번만, 7일 안에 쓸 수 있어요.</span>' +
      '</form>' +
      '<div class="sec-title">보낸 초대</div><div class="list">' + (invRows || '<div class="empty">기다리는 초대가 없어요</div>') + '</div>' +
      '<div class="sec-title">등록된 관리자</div><div class="list">' + (adRows || '<div class="empty">아직 등록된 관리자가 없어요</div>') + '</div>' +
      '<p class="help pad"><a href="#/v/' + vid + '">이 마을 관리 화면으로 가기 ›</a></p>' +
      '</div>';
  }

  // ---------- 말로 입력하기 ----------
  function setMic(on) {
    var b = app.querySelector('[data-action="mic"]');
    if (!b) return;
    b.classList.toggle('on', on);
    b.querySelector('.mic-label').textContent = on ? '듣고 있어요 · 눌러서 멈추기' : '말로 입력하기';
  }
  function stopMic() { if (state.recog) { try { state.recog.stop(); } catch (e) { /* 무시 */ } state.recog = null; } }
  function toggleMic(targetId) {
    if (state.recog) { stopMic(); setMic(false); return; }
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('이 휴대폰은 이 버튼을 지원하지 않아요. 키보드의 마이크 버튼을 눌러 주세요.'); return; }
    var ta = document.getElementById(targetId);
    var base = ta.value ? ta.value.replace(/\s*$/, '') + ' ' : '';
    var finalText = '';
    var r = new SR();
    r.lang = 'ko-KR'; r.continuous = true; r.interimResults = true;
    r.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interim += t;
      }
      ta.value = base + finalText + interim;
    };
    r.onerror = function (e) { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('마이크 사용을 허용해 주세요'); };
    r.onend = function () { if (state.recog === r) { state.recog = null; setMic(false); } };
    try { r.start(); state.recog = r; setMic(true); } catch (e) { toast('마이크를 켜지 못했어요'); }
  }

  // ---------- 큰 확인 창 ----------
  var pendingConfirm = null;
  function askConfirm(msg, okLabel, onOk) {
    pendingConfirm = onOk;
    var box = document.createElement('div');
    box.className = 'modal-bg';
    box.innerHTML = '<div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="m-msg"><p id="m-msg">' + esc(msg).replace(/\n/g, '<br>') + '</p>' +
      '<button class="btn-main danger" data-action="m-ok">' + esc(okLabel) + '</button><button class="btn-line" data-action="m-cancel">취소</button></div>';
    app.appendChild(box);
    box.querySelector('[data-action="m-cancel"]').focus();
  }
  function closeConfirm() { var b = app.querySelector('.modal-bg'); if (b) b.remove(); pendingConfirm = null; }

  // ---------- 화면 이동 (뒤로 가기가 꼬이지 않게) ----------
  // 지나온 화면을 기억해 두었다가, 저장·등록 뒤에는 앞서 있던 화면으로 "되돌아가고",
  // 쓸모없어진 화면(확인 화면 등)은 기록에서 지웁니다.
  function norm(h) { h = h || '#/'; if (h === '#' || h === '') h = '#/'; return h.replace(/\/notices$/, ''); }
  var stack = [norm(location.hash)], replacing = false, goingTo = null;
  function redirect(h) { replacing = true; location.replace(h); }
  function goTo(h) {
    var t = norm(h);
    for (var i = stack.length - 2; i >= 0; i--) {
      if (stack[i] === t) { goingTo = i; history.go(i - (stack.length - 1)); return; }
    }
    location.hash = h;
  }
  function trackNav() {
    var h = norm(location.hash);
    if (goingTo != null) { stack.length = goingTo + 1; stack[goingTo] = h; goingTo = null; }
    else if (replacing) { stack[stack.length - 1] = h; replacing = false; }
    else if (stack.length > 1 && stack[stack.length - 2] === h) stack.pop();
    else if (stack[stack.length - 1] !== h) stack.push(h);
  }

  // ---------- 화면 고르기 ----------
  function route() { return (location.hash.replace(/^#\/?/, '') || '').split('/').filter(Boolean); }
  var FORM_ROUTES = /^(new|edit|sched-new|preview|admins)$/;
  function render(fromData) {
    var r = route();
    if (fromData) {
      // 글을 쓰는 화면이나 확인 창이 열려 있을 때는 그대로 둡니다
      if (app.querySelector('.modal-bg')) return;
      if (r[0] === 'add-village' || r[0] === 'eup' || r[0] === 'invite' || r[0] === 'login') return;
      if (r[0] === 'v' && (FORM_ROUTES.test(r[2] || '') && r[2] !== 'admins')) return;
      if (r[0] === 'v' && r[2] === 'contacts' && state.contactsDirty) return;
      var f = document.activeElement;
      if (f && app.contains(f) && /INPUT|TEXTAREA|SELECT/.test(f.tagName)) return;
    } else { stopMic(); }

    var html;
    if (!window.API) html = loadingView();
    else if (!state.authKnown) html = loadingView();
    else if (r[0] === 'invite' && r[1]) html = viewInvite(r[1]);
    else if (!state.role) html = viewLogin();
    else if (r[0] === 'v' && r[1]) {
      var vid = r[1];
      if (!guardVillage(vid)) return;
      var tab = r[2] || 'notices';
      if (tab !== 'admins' || state.role !== 'super') want(vSubs(vid));
      if (tab === 'new') { if (state.draft && state.draft.editId) state.draft = null; html = viewNew(vid, false); }
      else if (tab === 'edit' && r[3]) html = viewEdit(vid, r[3]);
      else if (tab === 'preview') html = viewNew(vid, true);
      else if (tab === 'sched-new') html = viewSchedNew(vid);
      else if (tab === 'schedule') html = viewSchedule(vid);
      else if (tab === 'inq') html = viewInq(vid);
      else if (tab === 'contacts') html = viewContacts(vid);
      else if (tab === 'admins' && state.role === 'super') html = viewAdmins(vid);
      else html = viewNotices(vid);
    }
    else if (state.role === 'village') { redirect('#/v/' + state.me.villageId);  return; }
    else if (r[0] === 'add-village') html = viewAddVillage();
    else if (r[0] === 'eup') html = viewEup(r[1] === 'preview');
    else html = viewOwnerHome();
    if (html === '' || html == null) return;

    var sc = app.querySelector('.scroll');
    var keep = fromData && sc ? sc.scrollTop : 0;
    app.innerHTML = html;
    sc = app.querySelector('.scroll');
    if (sc) sc.scrollTop = keep;
    var t = app.querySelector('.page-title');
    document.title = (t ? t.textContent + ' · ' : '') + '마을 관리';
  }

  window.addEventListener('hashchange', function () {
    state.navCount++;
    trackNav();
    var r = route();
    if (!(r[0] === 'v' && (r[2] === 'new' || r[2] === 'edit' || r[2] === 'preview'))) state.draft = null;
    if (r[0] !== 'eup') state.eupDraft = null;
    if (!(r[0] === 'v' && r[2] === 'contacts')) { state.contactsDirty = false; contactRows = null; }
    if (!(r[0] === 'v' && r[2] === 'admins')) state.newInvite = null;
    // 공지 목록을 열 때마다 확인 수를 새로 셉니다
    if (r[0] === 'v' && (!r[2] || r[2] === 'notices')) { state.reads = {}; readsLoading = {}; }
    render();
  });

  // ---------- 눌렀을 때 ----------
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    return new Promise(function (res, rej) {
      var t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand('copy') ? res() : rej(); } catch (e) { rej(e); } t.remove();
    });
  }
  function readContactInputs() {
    app.querySelectorAll('[data-c]').forEach(function (el) { contactRows[+el.getAttribute('data-i')][el.getAttribute('data-c')] = el.value; });
  }

  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var a = el.getAttribute('data-action'), id = el.getAttribute('data-id'), vid = el.getAttribute('data-vid') || route()[1];

    if (a === 'back') {
      e.preventDefault();
      goTo(el.getAttribute('href') || '#/');
    } else if (a === 'mic') {
      toggleMic(el.getAttribute('data-target'));
    } else if (a === 'pick-day') {
      var add = el.getAttribute('data-add');
      setPickDate(el.getAttribute('data-px'), add === 'none' ? null : addDays(new Date(), +add));
      var f0 = el.closest('[data-form]'); if (f0) f0.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (a === 'pub-mode') {
      keepPub();
      state.pub.mode = el.getAttribute('data-mode');
      var sc0 = app.querySelector('.scroll'), top0 = sc0 ? sc0.scrollTop : 0;
      render();
      sc0 = app.querySelector('.scroll'); if (sc0) sc0.scrollTop = state.pub.mode === 'later' ? sc0.scrollHeight : top0;
    } else if (a === 'm-ok') {
      var fn = pendingConfirm; closeConfirm(); if (fn) fn();
    } else if (a === 'm-cancel') {
      closeConfirm();
    } else if (a === 'logout') {
      askConfirm('로그아웃할까요?', '로그아웃', function () { API.auth.signOut().then(function () { location.hash = '#/'; }); });
    } else if (a === 'claim') {
      if (state.busy) return;
      var c = inviteCache[id];
      state.busy = true; el.disabled = true;
      API.claimInvite(id, c.inv).then(function () { return API.getMyAdmin(); }).then(function (me) {
        state.busy = false; setRole(me); toast('관리자로 등록됐어요');
        redirect('#/v/' + c.inv.villageId);
      }).catch(function (err) { state.busy = false; el.disabled = false; toast(errMsg(err)); });
    } else if (a === 'send-notice') {
      if (state.busy || !state.draft) return;
      var at = pubTime(); if (at == null) return;
      state.busy = true; el.disabled = true;
      var later = state.pub.mode === 'later';
      var dr = Object.assign({}, state.draft, { publishAt: later ? at : 0 });
      var editId = dr.editId; delete dr.editId; delete dr.vid;
      (editId ? API.updateNotice(id, editId, dr) : API.addNotice(id, dr)).then(function () {
        state.busy = false; state.draft = null;
        if (editId) { delete state.reads[editId]; delete readsLoading[editId]; }
        toast(later ? whenText(at) + '에 ' + (editId ? '다시 알리도록' : '등록되도록') + ' 예약했어요' : (editId ? '고친 공지를 주민 앱에 다시 알렸어요' : '주민 앱에 등록했어요'));
        goTo('#/v/' + id);
      }).catch(function (err) { state.busy = false; el.disabled = false; toast(errMsg(err)); });
    } else if (a === 'send-eup') {
      if (state.busy || !state.eupDraft) return;
      var at2 = pubTime(); if (at2 == null) return;
      state.busy = true; el.disabled = true;
      var later2 = state.pub.mode === 'later';
      var d = Object.assign({}, state.eupDraft, { publishAt: later2 ? at2 : 0 });
      API.addNoticeMany(d.vids, d).then(function () {
        state.busy = false; state.eupDraft = null;
        toast(later2 ? d.vids.length + '개 마을에 ' + whenText(at2) + ' 등록 예약' : d.vids.length + '개 마을에 등록했어요');
        goTo('#/');
      }).catch(function (err) { state.busy = false; el.disabled = false; toast(errMsg(err)); });
    } else if (a === 'del-notice') {
      var n = (got('n:' + vid) || []).find(function (x) { return x.id === id; });
      var isWait = n && (n.publishAt || 0) > Date.now();
      askConfirm(isWait ? '"' + n.title + '" 예약을 취소할까요?\n이 공지는 등록되지 않고 지워져요.' : '"' + (n ? n.title : '') + '" 공지를 지울까요?\n주민 화면에서도 사라지고 되돌릴 수 없어요.', isWait ? '예약 취소' : '공지 지우기', function () {
        API.deleteNotice(vid, id).then(function () { toast(isWait ? '예약을 취소했어요' : '공지를 지웠어요'); }).catch(function (err) { toast(errMsg(err)); });
      });
    } else if (a === 'del-sched') {
      askConfirm('이 일정을 지울까요?\n되돌릴 수 없어요.', '일정 지우기', function () {
        API.deleteSchedule(vid, id).then(function () { toast('일정을 지웠어요'); }).catch(function (err) { toast(errMsg(err)); });
      });
    } else if (a === 'inq-done') {
      API.setInquiryDone(vid, id).then(function () { toast('확인함으로 표시했어요'); }).catch(function (err) { toast(errMsg(err)); });
    } else if (a === 'del-inq') {
      askConfirm('이 문의를 지울까요?\n되돌릴 수 없어요.', '문의 지우기', function () {
        API.deleteInquiry(vid, id).then(function () { toast('문의를 지웠어요'); }).catch(function (err) { toast(errMsg(err)); });
      });
    } else if (a === 'c-add' || a === 'c-del' || a === 'c-up') {
      readContactInputs();
      var i = +el.getAttribute('data-i');
      if (a === 'c-add') contactRows.push({ name: '', role: '', phone: '' });
      if (a === 'c-del') contactRows.splice(i, 1);
      if (a === 'c-up' && i > 0) { var t = contactRows[i - 1]; contactRows[i - 1] = contactRows[i]; contactRows[i] = t; }
      state.contactsDirty = true; render();
      if (a === 'c-add') { var last = app.querySelector('#c-name-' + (contactRows.length - 1)); if (last) last.focus(); }
    } else if (a === 'copy-link') {
      copyText(inviteLink(id)).then(function () { toast('링크를 복사했어요. 문자나 카카오톡에 붙여 넣어 보내 주세요'); }, function () { toast('복사하지 못했어요. 링크를 길게 눌러 복사해 주세요'); });
    } else if (a === 'share-link') {
      navigator.share({ title: '마을 관리자 초대', text: el.getAttribute('data-name') + '님, 마을 앱 관리자 초대 링크예요. 휴대폰에서 눌러 주세요.', url: inviteLink(id) }).catch(function () { /* 취소 */ });
    } else if (a === 'del-invite') {
      askConfirm('이 초대를 취소할까요?\n보낸 링크를 더 쓸 수 없게 돼요.', '초대 취소', function () {
        API.deleteInvite(id).then(function () { toast('초대를 취소했어요'); }).catch(function (err) { toast(errMsg(err)); });
      });
    } else if (a === 'del-admin') {
      askConfirm((el.getAttribute('data-name') || '이 관리자') + '님을 관리자에서 뺄까요?\n그 휴대폰에서는 더 이상 공지를 쓸 수 없어요.', '관리자에서 빼기', function () {
        API.removeAdmin(id).then(function () { toast('관리자에서 뺐어요'); }).catch(function (err) { toast(errMsg(err)); });
      });
    }
  });

  app.addEventListener('change', function (e) {
    var pk = e.target.closest('[data-pick]');
    if (!pk) return;
    var px = pk.getAttribute('data-px');
    if (pk.getAttribute('data-pick') === 'date') updateSay(px);
    else if (e.target.id === px + '-ap') {
      var off = !e.target.value;
      document.getElementById(px + '-h').disabled = off;
      document.getElementById(px + '-mi').disabled = off;
    }
  });

  app.addEventListener('input', function (e) {
    var f = e.target.closest('[data-form]');
    if (!f) return;
    var k = f.getAttribute('data-form');
    if (k === 'contacts') {
      state.contactsDirty = true;
      if (e.target.getAttribute('data-c') === 'phone') {
        var atEnd = e.target.selectionStart === e.target.value.length;
        var nv = formatPhone(e.target.value);
        if (nv !== e.target.value && atEnd) e.target.value = nv;
      }
    }
    if (k === 'notice') { state.draft = Object.assign(readNoticeFields(), { vid: f.getAttribute('data-vid'), editId: state.draft && state.draft.editId }); }
  });

  app.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-form]');
    if (!f) return;
    e.preventDefault();
    var k = f.getAttribute('data-form'), vid = f.getAttribute('data-vid');
    var btn = f.querySelector('[type="submit"]') || (f.id && document.querySelector('[form="' + f.id + '"]'));
    function busy(on) { state.busy = on; if (btn) btn.disabled = on; }
    if (state.busy) return;

    if (k === 'login') {
      var email = val('l-email'), pw = document.getElementById('l-pw').value;
      if (!email || !pw) { toast('이메일과 비밀번호를 넣어 주세요'); return; }
      busy(true);
      API.auth.signInEmail(email, pw).then(function () { busy(false); }).catch(function (err) { busy(false); toast(errMsg(err)); });
    } else if (k === 'village') {
      var name = val('v-name'), vidNew = val('v-id').toLowerCase();
      if (!name) { toast('마을 이름을 써 주세요'); return; }
      if (!/^[a-z0-9][a-z0-9-]{1,29}$/.test(vidNew)) { toast('영문 이름은 영어 소문자·숫자·빼기(-)로 2글자 이상 써 주세요'); return; }
      if ((got('villages') || []).some(function (v) { return v.id === vidNew; })) { toast('이미 있는 영문 이름이에요'); return; }
      busy(true);
      API.createVillage(vidNew, name).then(function () { busy(false); toast(name + ' 마을을 만들었어요'); redirect('#/v/' + vidNew + '/admins'); })
        .catch(function (err) { busy(false); toast(errMsg(err)); });
    } else if (k === 'notice') {
      stopMic();
      var d = Object.assign(readNoticeFields(), { vid: vid, editId: state.draft && state.draft.editId });
      if (!checkNotice(d)) return;
      state.draft = d;
      resetPub();
      location.hash = '#/v/' + vid + '/preview';
    } else if (k === 'eup') {
      stopMic();
      var ed = readNoticeFields();
      ed.vids = Array.prototype.map.call(app.querySelectorAll('input[name="eup-v"]:checked'), function (x) { return x.value; });
      if (!ed.vids.length) { toast('받는 마을을 하나 이상 골라 주세요'); return; }
      if (!checkNotice(ed)) return;
      state.eupDraft = ed;
      resetPub();
      location.hash = '#/eup/preview';
    } else if (k === 'sched') {
      var s = { title: val('s-title'), date: val('s-date'), time: val('s-time'), place: val('s-place'), kind: val('s-kind'), memo: val('s-memo') };
      if (!s.title) { toast('무슨 일정인지 써 주세요'); return; }
      if (!s.date) { toast('날짜를 골라 주세요'); return; }
      busy(true);
      API.addSchedule(vid, s).then(function () { busy(false); toast('일정을 저장했어요'); goTo('#/v/' + vid + '/schedule'); })
        .catch(function (err) { busy(false); toast(errMsg(err)); });
    } else if (k === 'contacts') {
      readContactInputs();
      var list = contactRows.map(function (c) { return { name: c.name.trim(), role: c.role.trim(), phone: c.phone.trim() }; }).filter(function (c) { return c.name; });
      busy(true);
      API.updateContacts(vid, list).then(function () { busy(false); state.contactsDirty = false; contactRows = null; toast('연락처를 저장했어요'); render(); })
        .catch(function (err) { busy(false); toast(errMsg(err)); });
    } else if (k === 'invite') {
      var who = val('i-name');
      if (!who) { toast('초대할 분의 이름을 써 주세요'); return; }
      busy(true);
      API.createInvite(vid, who).then(function (code) {
        busy(false); state.newInvite = code;
        document.getElementById('i-name').value = '';
        document.activeElement && document.activeElement.blur && document.activeElement.blur();
        render();
        copyText(inviteLink(code)).then(function () { toast('초대 링크를 만들고 복사했어요. 문자나 카카오톡에 붙여 넣어 주세요'); }, function () { toast('초대 링크를 만들었어요'); });
      }).catch(function (err) { busy(false); toast(errMsg(err)); });
    }
  });

  // ---------- 로그인 상태 ----------
  function setRole(me) {
    state.me = me;
    var u = state.user;
    if (u && !u.anonymous && API.isOwner(u.uid)) state.role = 'super';
    else if (me && me.role === 'super') state.role = 'super';
    else if (me && me.role === 'village' && me.villageId) state.role = 'village';
    else state.role = null;
  }
  function boot() {
    API.auth.onChange(function (u) {
      state.user = u;
      want({});
      var p = u ? API.getMyAdmin().catch(function () { return null; }) : Promise.resolve(null);
      p.then(function (me) { setRole(me); state.authKnown = true; render(); });
    });
  }

  var BUSY_ROUTE = /^#\/(v\/[^/]+\/(new|edit|preview|sched-new|contacts)|eup|add-village|invite)/;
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
  window.addEventListener('api-error', function () {
    app.innerHTML = top('마을 관리') + '<div class="scroll"><div class="status-box"><span class="et-title">서버에 연결하지 못했어요</span><span class="et-sub">인터넷 연결을 확인하고 다시 열어 주세요</span></div></div>';
  });
  if (window.API) boot(); else window.addEventListener('api-ready', boot, { once: true });
  render();
})();
