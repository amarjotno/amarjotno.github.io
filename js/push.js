/* আমার যত্ন — অ্যাপে (APK) পাতা বন্ধ থাকলেও কলের ঘণ্টা ও টিকিটের নোটিফিকেশন।
   কীভাবে কাজ করে:
   ১) অ্যাপের ভেতরে (window.AJPush থাকলে) লগইনের পরে এই ফোনের নোটিফিকেশন-ঠিকানা (FCM টোকেন) নিজের অ্যাকাউন্টের নিচে জমা হয়
      (users/<নিজের আইডি>/push/<ফোনের আইডি>; শুধু নিজে পড়তে/লিখতে পারেন) এবং লগআউটে মুছে যায়।
   ২) কেউ কল করলে বা টিকিট খুললে/বদলালে তাঁর পাতা নিচের WORKER_URL ঠিকানার ছোট সার্ভারকে (Cloudflare Worker) শুধু বলে
      "এই কল/টিকিটটি দেখো"। সার্ভার নিজে যাচাই করে অপর পক্ষের ফোনে ঘণ্টা/নোটিফিকেশন পাঠায়।
   এই ফাইলে বা সাইটে কোনো গোপন চাবি নেই। WORKER_URL ফাঁকা থাকলে বা সার্ভার না পাওয়া গেলে কিছুই ভাঙে না:
   পাতা খোলা থাকলে ঘণ্টা আগের মতোই বাজে। js/call.js ও js/tix.js-এর পরে লোড হয়। */
(function () {
  "use strict";
  var AJ = window.AJ;
  if (!AJ || !AJ.call) return;
  var C = AJ.call, h = AJ.h;
  var P = (AJ.push = {});

  // ===== একমাত্র সেটিং: Cloudflare Worker-এর ঠিকানা (যেমন "https://amarjotno-push.xxxx.workers.dev")। ফাঁকা = বন্ধ। =====
  P.WORKER_URL = "";
  // =====
  if (window.AJ_PUSH_CONFIG && typeof window.AJ_PUSH_CONFIG.WORKER_URL === "string") P.WORKER_URL = window.AJ_PUSH_CONFIG.WORKER_URL;
  P.TIMEOUT_MS = 8000;

  function bridge() { var b = window.AJPush; return b && typeof b.info === "function" ? b : null; }
  P.inApp = function () { return !!bridge(); };
  function ls(key, val) {
    try { if (val === undefined) return window.localStorage.getItem(key); if (val === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, val); } catch (e) { /* ignore */ }
    return null;
  }
  function workerUrl() {
    var u = String(P.WORKER_URL || "").trim().replace(/\/+$/, "");
    return /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\/-]*)?$/i.test(u) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?/.test(u) ? u : "";
  }

  // ---------- সার্ভারকে জানানো (ব্যর্থ হলে চুপচাপ; কল বা টিকিটের কোনো ক্ষতি হয় না) ----------
  P.notify = function (kind, id) {
    var url = workerUrl();
    if (!url || !id || !AJ.auth || !AJ.auth.currentUser) return Promise.resolve(false);
    if (AJ.offline && AJ.offline()) return Promise.resolve(false);
    return AJ.auth.currentUser.getIdToken().then(function (tok) {
      var ctl = window.AbortController ? new AbortController() : null;
      var timer = setTimeout(function () { try { if (ctl) ctl.abort(); } catch (e) { /* ignore */ } }, P.TIMEOUT_MS);
      return fetch(url + "/notify", { method: "POST", mode: "cors", credentials: "omit", cache: "no-store",
        headers: { "Authorization": "Bearer " + tok, "Content-Type": "application/json" },
        body: JSON.stringify({ kind: kind, id: String(id) }), signal: ctl ? ctl.signal : undefined
      }).then(function (r) { clearTimeout(timer); return !!(r && r.ok); }, function () { clearTimeout(timer); return false; });
    }).catch(function () { return false; });
  };

  // ---------- এই ফোনের ঠিকানা জমা / মোছা (শুধু অ্যাপের ভেতরে) ----------
  var me = null, role = "", db = null, card = null;
  function info() {
    var b = bridge(); if (!b) return null;
    try {
      var o = JSON.parse(String(b.info() || "{}"));
      if (!o || typeof o !== "object") return null;
      o.token = typeof o.token === "string" ? o.token : "";
      o.deviceId = typeof o.deviceId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(o.deviceId) ? o.deviceId : "";
      o.app = String(o.app || "").slice(0, 40);
      return o;
    } catch (e) { return null; }
  }
  P.info = info;
  function keyOf() { return "aj_push_saved_" + (me ? me.uid : ""); }
  P.saveToken = function () {
    var o = info();
    if (!o || !me || !db) return Promise.resolve(false);
    drawCard(o);
    if (!o.token || o.token.length < 20 || !o.deviceId) return Promise.resolve(false);
    var mark = o.deviceId + "|" + o.token, old = String(ls(keyOf()) || "").split("|t=");
    if (old[0] === mark && Date.now() - Number(old[1] || 0) < 7 * 24 * 3600000) return Promise.resolve(true); // সপ্তাহে একবার নতুন করে লেখা যথেষ্ট
    return db.collection("users").doc(me.uid).collection("push").doc(o.deviceId)
      .set({ token: o.token, platform: "android", app: o.app, updatedAt: AJ.now() })
      .then(function () { ls(keyOf(), mark + "|t=" + Date.now()); return true; })
      .catch(function () { return false; });
  };
  P.removeToken = function () {
    var b = bridge(), o = info(), uid = me ? me.uid : (AJ.auth && AJ.auth.currentUser ? AJ.auth.currentUser.uid : "");
    try { if (b && b.setUser) b.setUser("", ""); } catch (e) { /* ignore */ }
    if (uid) ls("aj_push_saved_" + uid, null);
    if (!o || !o.deviceId || !uid || !AJ.db) return Promise.resolve(false);
    var del = AJ.db.collection("users").doc(uid).collection("push").doc(o.deviceId).delete().then(function () { return true; }, function () { return false; });
    // ইন্টারনেট না থাকলে লগআউট আটকে থাকবে না
    return Promise.race([del, new Promise(function (res) { setTimeout(function () { res(false); }, 2500); })]);
  };
  // নোটিফিকেশনের অনুমতি না থাকলে ছোট একটি কার্ড
  function drawCard(o) {
    var main = document.querySelector("main"); if (!main) return;
    if (!o || o.notif !== false) { if (card) { card.remove(); card = null; } return; }
    if (card) return;
    card = h("div", { class: "warn-box", id: "pushAsk" },
      h("strong", { text: "কল এলে ঘণ্টা বাজাতে নোটিফিকেশন চালু করুন" }),
      h("p", { class: "small", text: "এই ফোনে অ্যাপের নোটিফিকেশন বন্ধ আছে। চালু না করলে অ্যাপ বন্ধ থাকা অবস্থায় ভিডিও কল বা টিকিটের খবর পাবেন না।" }),
      h("div", { class: "card-actions" }, h("button", { class: "btn btn-main btn-sm", type: "button", id: "pushAskBtn", text: "নোটিফিকেশন চালু করুন", onclick: function () {
        try { var b = bridge(); if (b && b.askNotif) b.askNotif(); } catch (e) { /* ignore */ }
        setTimeout(function () { P.saveToken(); }, 4000);
      } })));
    main.insertBefore(card, main.firstChild);
  }

  // লগআউটের আগে এই ফোনের ঠিকানা মুছে ফেলা (অন্য কেউ একই ফোনে ঢুকলে আগের জনের কল যেন না বাজে)
  if (AJ.signOutClean) {
    var out = AJ.signOutClean;
    AJ.signOutClean = function () {
      if (!bridge()) return out.call(AJ);
      var go = function () { return out.call(AJ); };
      return P.removeToken().then(go, go);
    };
  }

  // ---------- নোটিফিকেশন চেপে অ্যাপ খুললে: #call=<id> (দেখানো), #answer=<id> (ধরা), #tickets (টিকিটের জায়গা) ----------
  var want = { id: "", until: 0 };
  function tryAnswer() {
    if (!want.id || Date.now() > want.until) { want.id = ""; return; }
    if (C.acceptIncoming && C.acceptIncoming(want.id, false)) want.id = "";
  }
  function readHash() {
    var hsh = String(window.location.hash || "");
    var m = /^#(call|answer)=([A-Za-z0-9_-]{1,128})$/.exec(hsh);
    if (m) {
      try { var b = bridge(); if (b && b.cancelRing) b.cancelRing(m[2]); } catch (e) { /* ignore */ }
      if (m[1] === "answer") { want = { id: m[2], until: Date.now() + 45000 }; tryAnswer(); }
    } else if (hsh === "#tickets") {
      setTimeout(function () {
        try { if (window.AJA && window.AJA.showTab && document.getElementById("tab-calls")) window.AJA.showTab("calls"); } catch (e) { /* ignore */ }
        if (C.tix && C.tix.focus) C.tix.focus();
      }, 600);
    } else return;
    try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) { /* ignore */ }
  }
  window.addEventListener("hashchange", readHash);

  // ---------- কল ও টিকিটের সাথে জোড়া ----------
  C.hooks.created.push(function (x) { P.notify("call", x.id); });
  C.hooks.ended.push(function (x) { P.notify("callend", x.id); });
  C.hooks.answered.push(function (x) {
    try { var b = bridge(); if (b && b.cancelRing) b.cancelRing(x.id); } catch (e) { /* ignore */ }
    P.notify("callend", x.id); // নিজের অন্য ফোনে বাজতে থাকলে থামাতে
  });
  C.hooks.incoming.push(function (x) {
    // পাতা নিজেই বাজছে: অ্যাপের আলাদা ঘণ্টা থামানো
    try { var b = bridge(); if (b && b.cancelRing) b.cancelRing(x.id); } catch (e) { /* ignore */ }
    if (want.id === x.id) setTimeout(tryAnswer, 50);
  });
  if (C.tix && C.tix.hooks) C.tix.hooks.changed.push(function (x) { P.notify("ticket", x.id); });

  C.hooks.init.push(function () {
    var x = C.ctx(); me = x.me; role = x.role; db = x.db;
    var b = bridge();
    if (b) {
      try { if (b.setUser) b.setUser(me.uid, role); } catch (e) { /* ignore */ }
      P.saveToken();
      window.addEventListener("ajpushtoken", function () { P.saveToken(); });
      document.addEventListener("visibilitychange", function () { if (!document.hidden) P.saveToken(); });
    }
    readHash();
  });
})();
