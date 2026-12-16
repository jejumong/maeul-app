// 서버(Firebase) 연결 — 앱에서 서버를 부르는 곳은 이 파일 하나뿐입니다.
// 준비가 끝나면 window.API 를 만들고 'api-ready' 이벤트를 보냅니다.
(function () {
  'use strict';
  var SDK = window.FB_SDK;

  function fail(err) {
    window.API_ERROR = err;
    window.dispatchEvent(new CustomEvent('api-error', { detail: err }));
  }

  Promise.all([
    import(SDK + '/firebase-app.js'),
    import(SDK + '/firebase-auth.js'),
    import(SDK + '/firebase-firestore.js')
  ]).then(function (m) {
    var appMod = m[0], A = m[1], F = m[2];
    var app = appMod.initializeApp(window.FB_CONFIG);
    var auth = A.getAuth(app);
    var db;
    try {
      // 휴대폰에 저장해 두어 인터넷이 약해도 마지막 공지를 볼 수 있게 합니다
      db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
    } catch (e) {
      db = F.getFirestore(app);
    }

    var OWNERS = window.FB_OWNERS || [];
    var DAY = 86400000;

    function col() { return F.collection.apply(null, [db].concat([].slice.call(arguments))); }
    function ref() { return F.doc.apply(null, [db].concat([].slice.call(arguments))); }
    function list(snap) { return snap.docs.map(function (d) { var o = d.data(); o.id = d.id; return o; }); }
    function user() {
      var u = auth.currentUser;
      return u ? { uid: u.uid, email: u.email || '', anonymous: u.isAnonymous } : null;
    }
    // 휴대폰에 저장된 로그인 상태를 다 불러온 뒤에만 새 익명 로그인을 만듭니다
    // (먼저 만들면 초대로 등록된 이장님 휴대폰이 관리자 자격을 잃습니다)
    var authReady = auth.authStateReady ? auth.authStateReady() : new Promise(function (r) {
      var un = A.onAuthStateChanged(auth, function () { un(); r(); });
    });
    function ensureAnon() {
      return authReady.then(function () {
        if (auth.currentUser) return auth.currentUser.uid;
        return A.signInAnonymously(auth).then(function (c) { return c.user.uid; });
      });
    }
    function code(n) {
      var chars = 'abcdefghjkmnpqrstuvwxyz23456789';
      var a = new Uint32Array(n); crypto.getRandomValues(a);
      return Array.prototype.map.call(a, function (x) { return chars[x % chars.length]; }).join('');
    }
    function cleanNotice(n) {
      return {
        title: String(n.title || '').slice(0, 80), body: String(n.body || '').slice(0, 3000),
        author: String(n.author || '이장').slice(0, 30), createdAt: Date.now(),
        publishAt: n.publishAt && n.publishAt > Date.now() ? n.publishAt : Date.now(),
        eventDate: n.eventDate || '', eventTime: n.eventTime || '', place: String(n.place || '').slice(0, 60), bring: String(n.bring || '').slice(0, 120)
      };
    }

    window.API = {
      mode: 'firebase',

      // ---------- 로그인 ----------
      auth: {
        current: user,
        onChange: function (cb) { return A.onAuthStateChanged(auth, function () { cb(user()); }); },
        ensureAnon: ensureAnon,
        signInEmail: function (email, pw) { return A.signInWithEmailAndPassword(auth, email, pw).then(function () { return user(); }); },
        signOut: function () { return A.signOut(auth); }
      },
      isOwner: function (uid) { return OWNERS.indexOf(uid) >= 0; },

      // ---------- 마을 ----------
      watchVillages: function (cb, onErr) {
        return F.onSnapshot(col('villages'), function (s) { cb(list(s).sort(function (a, b) { return (a.name || '').localeCompare(b.name || ''); })); }, onErr);
      },
      watchVillage: function (vid, cb, onErr) {
        return F.onSnapshot(ref('villages', vid), function (s) {
          // 처음 여는 휴대폰이 인터넷이 안 될 때는 "없는 마을"로 착각하지 않고 서버 답을 기다립니다
          if (!s.exists() && s.metadata.fromCache) return;
          cb(s.exists() ? Object.assign({ id: s.id }, s.data()) : null);
        }, onErr);
      },
      createVillage: function (vid, name) {
        return F.setDoc(ref('villages', vid), { name: name, active: true, contacts: [], createdAt: Date.now() });
      },
      updateContacts: function (vid, contacts) {
        return F.updateDoc(ref('villages', vid), { contacts: contacts, updatedAt: Date.now() });
      },

      // ---------- 공지 ----------
      watchNotices: function (vid, cb, onErr) {
        var q = F.query(col('villages', vid, 'notices'), F.orderBy('createdAt', 'desc'), F.limit(100));
        return F.onSnapshot(q, function (s) { cb(list(s)); }, onErr);
      },
      addNotice: function (vid, n) { return F.addDoc(col('villages', vid, 'notices'), cleanNotice(n)); },
      addNoticeMany: function (vids, n) {
        var b = F.writeBatch(db), data = cleanNotice(n);
        vids.forEach(function (v) { b.set(F.doc(col('villages', v, 'notices')), data); });
        return b.commit();
      },
      // 공지 고치기: 고친 횟수(rev)가 하나 올라가고, 주민 앱에 다시 "고친 공지"로 맨 위에 나타납니다
      updateNotice: function (vid, id, n) {
        var data = cleanNotice(n);
        delete data.createdAt;
        data.updatedAt = Date.now();
        data.rev = F.increment(1);
        return F.updateDoc(ref('villages', vid, 'notices', id), data);
      },
      deleteNotice: function (vid, id) { return F.deleteDoc(ref('villages', vid, 'notices', id)); },
      // "확인했어요" 기록 — 고친 공지는 다시 확인받습니다 (문서 이름: 사용자번호_고친횟수)
      markRead: function (vid, id, rev) {
        rev = rev || 0;
        return ensureAnon().then(function (uid) {
          return F.setDoc(ref('villages', vid, 'notices', id, 'reads', uid + '_' + rev), { at: Date.now(), rev: rev });
        });
      },
      countReads: function (vid, id, rev) {
        var q = F.query(col('villages', vid, 'notices', id, 'reads'), F.where('rev', '==', rev || 0));
        return F.getCountFromServer(q).then(function (s) { return s.data().count; });
      },

      // ---------- 일정 ----------
      watchSchedule: function (vid, cb, onErr) {
        return F.onSnapshot(col('villages', vid, 'schedule'), function (s) { cb(list(s)); }, onErr);
      },
      addSchedule: function (vid, s) {
        return F.addDoc(col('villages', vid, 'schedule'), {
          date: s.date, time: s.time || '', title: String(s.title).slice(0, 60), place: String(s.place || '').slice(0, 60),
          kind: s.kind || '행사', memo: String(s.memo || '').slice(0, 500), createdAt: Date.now()
        });
      },
      deleteSchedule: function (vid, id) { return F.deleteDoc(ref('villages', vid, 'schedule', id)); },

      // ---------- 문의 ----------
      addInquiry: function (vid, q) {
        return ensureAnon().then(function (uid) {
          return F.addDoc(col('villages', vid, 'inquiries'), {
            uid: uid, name: String(q.name).slice(0, 40), phone: String(q.phone || '').slice(0, 30),
            text: String(q.text).slice(0, 1000), done: false, createdAt: Date.now()
          });
        });
      },
      watchMyInquiries: function (vid, cb, onErr) {
        var u = auth.currentUser;
        if (!u) { cb([]); return function () {}; }
        var q = F.query(col('villages', vid, 'inquiries'), F.where('uid', '==', u.uid));
        return F.onSnapshot(q, function (s) { cb(list(s)); }, onErr);
      },
      watchInquiries: function (vid, cb, onErr) {
        var q = F.query(col('villages', vid, 'inquiries'), F.orderBy('createdAt', 'desc'), F.limit(200));
        return F.onSnapshot(q, function (s) { cb(list(s)); }, onErr);
      },
      setInquiryDone: function (vid, id) { return F.updateDoc(ref('villages', vid, 'inquiries', id), { done: true }); },
      deleteInquiry: function (vid, id) { return F.deleteDoc(ref('villages', vid, 'inquiries', id)); },

      // ---------- 관리자 ----------
      getMyAdmin: function () {
        var u = auth.currentUser;
        if (!u) return Promise.resolve(null);
        return F.getDoc(ref('admins', u.uid)).then(function (s) { return s.exists() ? s.data() : null; });
      },
      watchAdmins: function (cb, onErr) {
        return F.onSnapshot(col('admins'), function (s) { cb(list(s)); }, onErr);
      },
      removeAdmin: function (uid) { return F.deleteDoc(ref('admins', uid)); },

      // ---------- 초대 ----------
      createInvite: function (villageId, name) {
        var c = code(12), u = auth.currentUser;
        return F.setDoc(ref('invites', c), {
          villageId: villageId, name: String(name).slice(0, 40), role: 'village', used: false,
          createdBy: u ? u.uid : '', createdAt: Date.now(), expiresAt: F.Timestamp.fromMillis(Date.now() + 7 * DAY)
        }).then(function () { return c; });
      },
      watchInvites: function (cb, onErr) {
        return F.onSnapshot(col('invites'), function (s) {
          cb(list(s).map(function (i) { i.expiresAt = i.expiresAt && i.expiresAt.toMillis ? i.expiresAt.toMillis() : 0; return i; }));
        }, onErr);
      },
      getInvite: function (c) {
        return ensureAnon().then(function () { return F.getDoc(ref('invites', c)); }).then(function (s) {
          if (!s.exists()) return null;
          var d = s.data(); d.id = s.id; d.expiresAt = d.expiresAt && d.expiresAt.toMillis ? d.expiresAt.toMillis() : 0;
          return d;
        });
      },
      claimInvite: function (c, invite) {
        return ensureAnon().then(function (uid) {
          var b = F.writeBatch(db);
          b.set(ref('admins', uid), { role: 'village', villageId: invite.villageId, name: invite.name, inviteCode: c, createdAt: Date.now() });
          b.update(ref('invites', c), { used: true, usedBy: uid, usedAt: Date.now() });
          return b.commit();
        });
      },
      deleteInvite: function (c) { return F.deleteDoc(ref('invites', c)); }
    };

    return authReady.then(function () { window.dispatchEvent(new Event('api-ready')); });
  }).catch(fail);
})();
