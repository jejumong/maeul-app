// 시험용 가짜 서버 — api.js와 똑같은 함수를 이 브라우저 안에서만 흉내 냅니다.
// 실제로 올릴 때는 쓰지 않습니다. (주소 끝에 ?mock=1 을 붙이면 이 파일을 씁니다)
(function () {
  'use strict';
  var KEY = 'mock.db.v1', AUTH = 'mock.auth.v1';
  var db; try { db = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { db = null; }
  if (!db) db = { villages: {}, notices: {}, reads: {}, schedule: {}, inquiries: {}, admins: {}, invites: {} };
  var me; try { me = JSON.parse(localStorage.getItem(AUTH) || 'null'); } catch (e) { me = null; }
  var subs = [], authSubs = [];
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); localStorage.setItem(AUTH, JSON.stringify(me)); subs.forEach(function (s) { s(); }); }
  function id() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function watch(fn) { subs.push(fn); setTimeout(fn, 0); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; }
  function vals(o) { return Object.keys(o).map(function (k) { return Object.assign({ id: k }, o[k]); }); }
  function setMe(u) { me = u; save(); authSubs.forEach(function (f) { f(me); }); }
  function ensureAnon() { if (!me) setMe({ uid: 'anon-' + id(), email: '', anonymous: true }); return Promise.resolve(me.uid); }
  function later(v) { return new Promise(function (r) { setTimeout(function () { r(v); }, 30); }); }

  window.API = {
    mode: 'mock',
    auth: {
      current: function () { return me; },
      onChange: function (cb) { authSubs.push(cb); setTimeout(function () { cb(me); }, 0); return function () {}; },
      ensureAnon: ensureAnon,
      signInEmail: function (email, pw) {
        if (email === 'owner@test.kr' && pw === 'test1234') { setMe({ uid: (window.FB_OWNERS || [])[0], email: email, anonymous: false }); return later(me); }
        return Promise.reject({ code: 'auth/invalid-credential' });
      },
      signOut: function () { setMe(null); return later(); }
    },
    isOwner: function (uid) { return (window.FB_OWNERS || []).indexOf(uid) >= 0; },

    watchVillages: function (cb) { return watch(function () { cb(vals(db.villages).sort(function (a, b) { return a.name.localeCompare(b.name); })); }); },
    watchVillage: function (vid, cb) { return watch(function () { cb(db.villages[vid] ? Object.assign({ id: vid }, db.villages[vid]) : null); }); },
    createVillage: function (vid, name) { db.villages[vid] = { name: name, active: true, contacts: [], createdAt: Date.now() }; save(); return later(); },
    updateContacts: function (vid, c) { db.villages[vid].contacts = c; save(); return later(); },

    watchNotices: function (vid, cb) { return watch(function () { cb(vals(db.notices).filter(function (n) { return n.vid === vid; }).sort(function (a, b) { return b.createdAt - a.createdAt; })); }); },
    addNotice: function (vid, n) { var o = Object.assign({}, n, { vid: vid, createdAt: Date.now(), publishAt: n.publishAt || Date.now() }); delete o.vids; db.notices[id()] = o; save(); return later(); },
    addNoticeMany: function (vids, n) { vids.forEach(function (v) { var o = Object.assign({}, n, { vid: v, createdAt: Date.now(), publishAt: n.publishAt || Date.now() }); delete o.vids; db.notices[id()] = o; }); save(); return later(); },
    deleteNotice: function (vid, nid) { delete db.notices[nid]; save(); return later(); },
    updateNotice: function (vid, nid, n) {
      var o = db.notices[nid]; if (!o) return Promise.reject({ code: 'not-found' });
      ['title', 'body', 'author', 'eventDate', 'eventTime', 'place', 'bring'].forEach(function (k) { o[k] = n[k] || ''; });
      o.publishAt = n.publishAt && n.publishAt > Date.now() ? n.publishAt : Date.now();
      o.updatedAt = Date.now(); o.rev = (o.rev || 0) + 1; save(); return later();
    },
    markRead: function (vid, nid, rev) { return ensureAnon().then(function (uid) { db.reads[nid + '/' + uid + '_' + (rev || 0)] = { at: Date.now(), rev: rev || 0 }; save(); }); },
    countReads: function (vid, nid, rev) { return later(Object.keys(db.reads).filter(function (k) { return k.indexOf(nid + '/') === 0 && (db.reads[k].rev || 0) === (rev || 0); }).length); },

    watchSchedule: function (vid, cb) { return watch(function () { cb(vals(db.schedule).filter(function (s) { return s.vid === vid; })); }); },
    addSchedule: function (vid, s) { db.schedule[id()] = Object.assign({ kind: '행사', memo: '' }, s, { vid: vid, createdAt: Date.now() }); save(); return later(); },
    deleteSchedule: function (vid, sid) { delete db.schedule[sid]; save(); return later(); },

    addInquiry: function (vid, q) { return ensureAnon().then(function (uid) { db.inquiries[id()] = { vid: vid, uid: uid, name: q.name, phone: q.phone || '', text: q.text, done: false, createdAt: Date.now() }; save(); }); },
    watchMyInquiries: function (vid, cb) { return watch(function () { cb(vals(db.inquiries).filter(function (q) { return q.vid === vid && me && q.uid === me.uid; })); }); },
    watchInquiries: function (vid, cb) { return watch(function () { cb(vals(db.inquiries).filter(function (q) { return q.vid === vid; }).sort(function (a, b) { return b.createdAt - a.createdAt; })); }); },
    setInquiryDone: function (vid, qid) { db.inquiries[qid].done = true; save(); return later(); },
    deleteInquiry: function (vid, qid) { delete db.inquiries[qid]; save(); return later(); },

    getMyAdmin: function () { return later(me && db.admins[me.uid] ? db.admins[me.uid] : null); },
    watchAdmins: function (cb) { return watch(function () { cb(vals(db.admins)); }); },
    removeAdmin: function (uid) { delete db.admins[uid]; save(); return later(); },

    createInvite: function (vid, name) { var c = id(); db.invites[c] = { villageId: vid, name: name, role: 'village', used: false, createdAt: Date.now(), expiresAt: Date.now() + 7 * 86400000 }; save(); return later(c); },
    watchInvites: function (cb) { return watch(function () { cb(vals(db.invites)); }); },
    getInvite: function (c) { return ensureAnon().then(function () { return db.invites[c] ? Object.assign({ id: c }, db.invites[c]) : null; }); },
    claimInvite: function (c, inv) { return ensureAnon().then(function (uid) { db.admins[uid] = { role: 'village', villageId: inv.villageId, name: inv.name, inviteCode: c, createdAt: Date.now() }; db.invites[c].used = true; db.invites[c].usedBy = uid; save(); }); },
    deleteInvite: function (c) { delete db.invites[c]; save(); return later(); }
  };
  // 다른 창(다른 사람 역할)에서 바꾼 내용도 실제 서버처럼 바로 보이게 합니다
  window.addEventListener('storage', function (e) {
    if (e.key === KEY && e.newValue) { db = JSON.parse(e.newValue); subs.forEach(function (f) { f(); }); }
  });
  setTimeout(function () { window.dispatchEvent(new Event('api-ready')); }, 0);
})();
