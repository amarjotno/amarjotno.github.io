/* আমার যত্ন — লগইন/অ্যাডমিন/নার্স/পরিবার পেজের যৌথ কোড */
(function () {
  "use strict";
  var AJ = (window.AJ = window.AJ || {});

  AJ.config = window.AJ_FIREBASE_CONFIG || {};
  AJ.auth = null;
  AJ.db = null;

  // ---------- Firebase চালু ----------
  AJ.ready = function () {
    return typeof window.AJ_IS_CONFIGURED === "function" && window.AJ_IS_CONFIGURED() &&
      typeof window.firebase !== "undefined";
  };
  AJ.init = function () {
    if (!AJ.ready()) return false;
    if (!firebase.apps.length) firebase.initializeApp(AJ.config);
    AJ.auth = firebase.auth();
    AJ.db = firebase.firestore();
    // অফলাইনে আগের তথ্য দেখানো ও লেখা জমিয়ে রাখা (js/offline.js থাকলে তবেই; অন্য কিছু করার আগে চালু করতে হয়)
    if (window.AJ_OFFLINE && window.AJ_OFFLINE.persist) window.AJ_OFFLINE.persist(AJ.db);
    try { AJ.auth.languageCode = "bn"; } catch (e) { /* ইমেইলের ভাষা বসানো না গেলে ডিফল্ট ভাষায় যাবে */ }
    return true;
  };
  // নার্স ও রোগীর পরিবারের জন্য ইমেইল যাচাই বাধ্যতামূলক; অ্যাডমিনের জন্য কখনো নয়।
  AJ.needsVerify = function (role) { return role === "nurse" || role === "family"; };
  AJ.now = function () { return firebase.firestore.FieldValue.serverTimestamp(); };
  // ইন্টারনেট নেই কি না (js/offline.js না থাকলে সবসময় "আছে" ধরা হয়, অর্থাৎ আগের মতোই চলে)
  AJ.offline = function () { return !!(window.AJ_OFFLINE && window.AJ_OFFLINE.isOffline && window.AJ_OFFLINE.isOffline()); };
  // লেখা এই ফোনে নিরাপদে জমা থাকবে কি না (অফলাইন সংরক্ষণ চালু হয়েছে)
  AJ.canQueue = function () { return !!(window.AJ_OFFLINE && window.AJ_OFFLINE.persistOk === true); };
  // লগআউট: এই ফোনে জমা থাকা রোগীর তথ্য মুছে তারপর বের হয়
  AJ.signOutClean = function () {
    var out = function () { return AJ.auth.signOut(); };
    if (window.AJ_OFFLINE && window.AJ_OFFLINE.wipe) return out().then(function () { return window.AJ_OFFLINE.wipe(AJ.db); });
    return out();
  };

  // ---------- DOM সহায়ক (সব লেখা textContent দিয়ে বসে, innerHTML নয়) ----------
  AJ.h = function (tag, props) {
    var el = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = String(v);
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else if (k.indexOf("on") === 0 && typeof v === "function") el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, "");
      else el.setAttribute(k, String(v));
    });
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  };
  function append(el, kid) {
    if (kid === null || kid === undefined || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { append(el, k); }); return; }
    if (kid instanceof Node) { el.appendChild(kid); return; }
    el.appendChild(document.createTextNode(String(kid)));
  }
  AJ.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  AJ.$ = function (id) { return document.getElementById(id); };

  // ---------- লেখা ও তারিখ ----------
  AJ.bn = function (n) { return String(n).replace(/\d/g, function (d) { return "০১২৩৪৫৬৭৮৯"[d]; }); };
  AJ.asciiDigits = function (s) {
    return String(s || "").replace(/[০-৯]/g, function (d) { return String("০১২৩৪৫৬৭৮৯".indexOf(d)); });
  };
  AJ.toDate = function (ts) {
    if (!ts) return null;
    if (typeof ts.toDate === "function") return ts.toDate();
    if (ts instanceof Date) return ts;
    return null;
  };
  AJ.fmt = function (ts, dateOnly) {
    var d = AJ.toDate(ts);
    if (!d) return "—";
    try {
      var o = dateOnly ? { dateStyle: "medium" } : { dateStyle: "medium", timeStyle: "short" };
      return new Intl.DateTimeFormat("bn-BD", o).format(d);
    } catch (e) { return d.toLocaleString(); }
  };
  AJ.localInputValue = function (d) {
    d = d || new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes());
  };
  AJ.telHref = function (phone) {
    var p = AJ.asciiDigits(phone).replace(/[^0-9+]/g, "");
    return p ? "tel:" + p : null;
  };
  AJ.val = function (v) { return (v === null || v === undefined || v === "") ? "—" : String(v); };

  AJ.ROLE_LABEL = { admin: "অ্যাডমিন", nurse: "নার্স", family: "রোগীর পরিবার" };
  AJ.homeFor = function (role) {
    return role === "admin" ? "admin.html" : role === "nurse" ? "nurse.html" : role === "family" ? "family.html" : "login.html";
  };

  // ---------- বার্তা ----------
  var toastTimer = null;
  AJ.toast = function (msg, isErr) {
    var t = AJ.$("toast");
    if (!t) { t = AJ.h("div", { id: "toast", role: "status" }); document.body.appendChild(t); }
    t.textContent = msg;
    t.className = isErr ? "err" : "";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = "hidden"; }, isErr ? 6000 : 3500);
  };
  AJ.errText = function (err) {
    var c = (err && err.code) || "";
    var map = {
      "auth/invalid-email": "ইমেইল ঠিকানাটি সঠিক নয়।",
      "auth/user-disabled": "এই অ্যাকাউন্টটি বন্ধ করা আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।",
      "auth/user-not-found": "ইমেইল বা পাসওয়ার্ড মিলছে না।",
      "auth/wrong-password": "ইমেইল বা পাসওয়ার্ড মিলছে না।",
      "auth/invalid-credential": "ইমেইল বা পাসওয়ার্ড মিলছে না।",
      "auth/invalid-login-credentials": "ইমেইল বা পাসওয়ার্ড মিলছে না।",
      "auth/too-many-requests": "অনেকবার চেষ্টা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।",
      "auth/network-request-failed": "ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না।",
      "auth/email-already-in-use": "এই ইমেইলে আগে থেকেই একটি অ্যাকাউন্ট আছে।",
      "auth/weak-password": "পাসওয়ার্ড খুব দুর্বল। কমপক্ষে ৮ অক্ষর দিন।",
      "auth/requires-recent-login": "নিরাপত্তার জন্য একবার লগআউট করে আবার লগইন করুন, তারপর চেষ্টা করুন।",
      "auth/operation-not-allowed": "Firebase-এ ইমেইল/পাসওয়ার্ড লগইন চালু করা নেই।",
      "permission-denied": "এই কাজের অনুমতি নেই।",
      "unavailable": "সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট সংযোগ দেখুন।",
      "resource-exhausted": "আজকের ফ্রি সীমা শেষ হয়েছে। আগামীকাল আবার চেষ্টা করুন।"
    };
    return map[c] || "কাজটি সম্পন্ন হয়নি। আবার চেষ্টা করুন।" + (c ? " (" + c + ")" : "");
  };

  AJ.setupMessage = function () {
    return AJ.h("div", { class: "setup" },
      AJ.h("div", { class: "warn-box" },
        AJ.h("strong", { text: "সিস্টেম এখনো চালু করা হয়নি।" }),
        AJ.h("div", { text: typeof window.firebase === "undefined"
          ? "প্রয়োজনীয় ফাইল লোড হয়নি। ইন্টারনেট সংযোগ দেখে পেজটি আবার খুলুন।"
          : "js/firebase-config.js ফাইলে Firebase কনফিগ বসানো হয়নি। README-bn.md দেখে কনফিগ বসান।" })),
      AJ.h("p", { class: "center" }, AJ.h("a", { class: "btn btn-soft", href: "index.html", text: "মূল পেজে ফিরে যান" })));
  };

  // ---------- লগইন পাহারা ----------
  // role মিললে onReady(user, profile) একবার ডাকা হয়; না মিললে সঠিক পেজে পাঠানো হয়।
  AJ.guard = function (role, onReady) {
    var root = AJ.$("app");
    if (!AJ.init()) {
      if (root) root.classList.add("hidden");
      var ld0 = AJ.$("loading");
      if (ld0) ld0.classList.add("hidden");
      ["btnPassword", "btnLogout"].forEach(function (id) { var b = AJ.$(id); if (b) b.classList.add("hidden"); });
      document.body.appendChild(AJ.setupMessage());
      return;
    }
    var started = false;
    AJ.auth.onAuthStateChanged(function (user) {
      if (!user) { window.location.replace("login.html"); return; }
      if (started) return;
      // এই ফোনে আগে অন্য কেউ লগইন করে থাকলে তার জমা থাকা তথ্য আগে মুছে পাতা নতুন করে খোলা হয়
      if (window.AJ_OFFLINE && window.AJ_OFFLINE.sameUser && !window.AJ_OFFLINE.sameUser(user.uid, AJ.db)) return;
      AJ.db.collection("users").doc(user.uid).get().then(function (snap) {
        var p = snap.exists ? snap.data() : null;
        // প্রোফাইল নেই (আবেদন অসম্পূর্ণ) বা অনুমোদনের অপেক্ষায়: লগআউট না করে লগইন পাতায়, সেখানে অবস্থা দেখানো হয়
        if (!p || (p.active !== true && p.status === "pending")) { window.location.replace("login.html"); return; }
        if (p.active !== true || !AJ.ROLE_LABEL[p.role]) {
          return AJ.signOutClean().then(function () { window.location.replace("login.html?e=noaccess"); });
        }
        // ইমেইল যাচাই হয়নি (নার্স/পরিবার): লগইন পাতায়, সেখানে যাচাইয়ের লিংক পাঠানোর ব্যবস্থা আছে। অ্যাডমিন বাদ।
        if (AJ.needsVerify(p.role) && user.emailVerified !== true) { window.location.replace("login.html"); return; }
        if (p.role !== role) { window.location.replace(AJ.homeFor(p.role)); return; }
        if (started) return;
        started = true;
        AJ.mountBar(user, p);
        var ld = AJ.$("loading");
        if (ld) ld.classList.add("hidden");
        if (root) root.classList.remove("hidden");
        AJ.me = user; AJ.profile = p; // কার্যক্রমের খাতা ও মতামতের জন্য
        onReady(user, p);
      }).catch(function (err) {
        var ld = AJ.$("loading");
        if (ld) ld.textContent = AJ.errText(err);
      });
    });
  };

  AJ.logout = function () {
    var go = function () { window.location.replace("login.html"); };
    var run = function () { AJ.signOutClean().then(go, go); };
    // জমা না হওয়া লেখা থাকলে আগে জানানো হয়: লগআউট করলে সেগুলো মুছে যায়
    if (window.AJ_OFFLINE && window.AJ_OFFLINE.pendingWrites) {
      window.AJ_OFFLINE.pendingWrites(AJ.db).then(function (pending) {
        if (pending && !window.confirm("কিছু লেখা এখনো সার্ভারে জমা হয়নি (ইন্টারনেট ছিল না)। এখন লগআউট করলে সেগুলো মুছে যাবে।\n\nইন্টারনেট চালু করে একটু অপেক্ষা করা ভালো। তবুও লগআউট করবেন?")) return;
        run();
      });
    } else run();
  };

  // উপরের বার: নাম, পাসওয়ার্ড বদল, লগআউট
  AJ.mountBar = function (user, profile) {
    var who = AJ.$("who");
    if (who) who.textContent = (profile.name || user.email || "") + " · " + (AJ.ROLE_LABEL[profile.role] || "");
    var out = AJ.$("btnLogout");
    if (out) out.addEventListener("click", AJ.logout);
    var pw = AJ.$("btnPassword");
    if (pw) pw.addEventListener("click", function () { AJ.passwordSheet(user); });
  };

  // ---------- শিট (প্যানেল) ----------
  AJ.openSheet = function (title, bodyEl, onClose) {
    AJ.closeSheet();
    var sheet = AJ.h("div", { class: "sheet", id: "sheet" },
      AJ.h("div", { class: "sheet-box", role: "dialog", "aria-modal": "true" },
        AJ.h("div", { class: "sheet-head" },
          AJ.h("h3", { text: title }),
          AJ.h("button", { class: "btn btn-soft btn-sm", type: "button", text: "বন্ধ করুন", onclick: function () { AJ.closeSheet(); } })),
        AJ.h("div", { class: "sheet-body" }, bodyEl)));
    sheet._onClose = onClose || null;
    document.body.appendChild(sheet);
    document.body.style.overflow = "hidden";
    return sheet;
  };
  AJ.closeSheet = function () {
    var s = AJ.$("sheet");
    if (!s) return;
    if (typeof s._onClose === "function") { try { s._onClose(); } catch (e) { /* ignore */ } }
    s.parentNode.removeChild(s);
    document.body.style.overflow = "";
  };

  AJ.passwordSheet = function (user) {
    var p1 = AJ.h("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true });
    var p2 = AJ.h("input", { type: "password", autocomplete: "new-password", minlength: "8", required: true });
    var msg = AJ.h("p", { class: "msg" });
    var btn = AJ.h("button", { class: "btn btn-main btn-block", type: "submit", text: "পাসওয়ার্ড বদলান" });
    var form = AJ.h("form", { class: "f" },
      AJ.h("div", { class: "info-box", text: "অ্যাডমিনের দেওয়া সাময়িক পাসওয়ার্ড বদলে নিজের একটি পাসওয়ার্ড দিন। কমপক্ষে ৮ অক্ষর।" }),
      AJ.h("label", {}, "নতুন পাসওয়ার্ড", p1),
      AJ.h("label", {}, "নতুন পাসওয়ার্ড আবার লিখুন", p2),
      btn, msg);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err";
      if (p1.value.length < 8) { msg.textContent = "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।"; return; }
      if (p1.value !== p2.value) { msg.textContent = "দুটি পাসওয়ার্ড মিলছে না।"; return; }
      btn.disabled = true; msg.textContent = "";
      user.updatePassword(p1.value).then(function () {
        AJ.closeSheet(); AJ.toast("পাসওয়ার্ড বদলানো হয়েছে।");
      }).catch(function (err) { btn.disabled = false; msg.textContent = AJ.errText(err); });
    });
    AJ.openSheet("পাসওয়ার্ড বদলান", form);
  };

  // ---------- ছোট UI টুকরা ----------
  AJ.row = function (label, value, href) {
    var v = AJ.h("span", { class: "v" });
    if (href) v.appendChild(AJ.h("a", { href: href, text: AJ.val(value) }));
    else v.textContent = AJ.val(value);
    return AJ.h("div", { class: "row" }, AJ.h("span", { class: "k", text: label }), v);
  };
  AJ.PATIENT_STATUS = { active: "সেবা চলমান", closed: "সেবা সমাপ্ত" };

  // opts.phone = গোপন অংশ থেকে আনা নম্বর (অ্যাডমিন ও পরিবার)। রোগীর মূল ডকুমেন্টের নম্বর কখনো দেখানো হয় না।
  AJ.patientProfile = function (p, opts) {
    opts = opts || {};
    return AJ.h("div", { class: "card st-" + (p.status === "closed" ? "closed" : "active") },
      AJ.h("div", { class: "card-top" },
        AJ.h("h4", { text: AJ.val(p.name) }),
        AJ.h("span", { class: "badge " + (p.status === "closed" ? "closed" : "active"), text: AJ.PATIENT_STATUS[p.status] || AJ.PATIENT_STATUS.active })),
      AJ.row("রোগীর আইডি", p.patientNo),
      AJ.row("বয়স", p.age), AJ.row("লিঙ্গ", p.gender),
      AJ.row("রক্তের গ্রুপ", p.bloodGroup),
      AJ.row("অভিভাবক", p.guardianName),
      opts.phone ? AJ.row("মোবাইল", opts.phone, AJ.telHref(opts.phone)) : null,
      AJ.row("ঠিকানা", p.address),
      AJ.row("রোগের বিবরণ", p.condition),
      AJ.row("প্যাকেজ", [p.package, p.duration].filter(Boolean).join(" · ")),
      AJ.row("ভর্তির তারিখ", p.startDate),
      AJ.row("ছাড়পত্রের তারিখ", p.dischargeDate),
      AJ.row("রেফার করা ডাক্তার", p.refDoctor),
      p.dischargeCondition ? AJ.row("ছাড়পত্রের সময় অবস্থা", p.dischargeCondition) : null,
      p.dischargeAdvice ? AJ.row("ছাড়পত্রের পরামর্শ", p.dischargeAdvice) : null,
      AJ.row("নার্স", nurseNames(p)));
  };
  function nurseNames(p) {
    var m = p.nurseNames || {};
    var names = (p.nurseIds || []).map(function (id) { return m[id]; }).filter(Boolean);
    return names.length ? names.join(", ") : "";
  }
  AJ.nurseNames = nurseNames;

  // একটি ভিজিট রেকর্ডের কার্ড। extra = অতিরিক্ত বোতাম (ঐচ্ছিক)
  AJ.visitCard = function (v, extra, patientLabel) {
    var gaveMeds = !!(v.medicines && String(v.medicines).trim());
    var flag = gaveMeds && v.prescriptionSeen !== true;
    return AJ.h("div", { class: "card" + (flag ? " flag" : "") },
      AJ.h("div", { class: "card-top" },
        AJ.h("strong", { text: AJ.fmt(v.visitAt) }),
        AJ.h("span", { class: "badge " + (v.prescriptionSeen === true ? "yes" : "no"),
          text: v.prescriptionSeen === true ? "প্রেসক্রিপশন দেখা হয়েছে" : "প্রেসক্রিপশন দেখা হয়নি" })),
      patientLabel ? AJ.row("রোগী", patientLabel) : null,
      AJ.row("নার্স", v.nurseName),
      AJ.row("সেবা", v.service),
      AJ.row("রক্তচাপ", v.bp),
      AJ.row("ব্লাড সুগার", v.sugar),
      AJ.row("ওষুধ/ইনজেকশন", v.medicines),
      AJ.row("নোট", v.notes),
      flag ? AJ.h("div", { class: "warn-box", text: "সতর্কতা: প্রেসক্রিপশন না দেখে ওষুধ/ইনজেকশন দেওয়ার তথ্য লেখা হয়েছে।" }) : null,
      extra ? AJ.h("div", { class: "card-actions" }, extra) : null);
  };

  // ---------- নার্সের সিভি ও ছবি ----------
  AJ.PHOTO_MAX = 60000; // data URL-এর সর্বোচ্চ অক্ষর (নিয়মে সীমা ৯০,০০০)
  // শুধু ছোট JPEG/PNG data URL-ই ছবি হিসেবে দেখানো হয়; অন্য কিছু হলে খালি
  AJ.safePhoto = function (src) {
    if (typeof src !== "string" || src.length > 120000) return "";
    return /^data:image\/(jpeg|png);base64,[A-Za-z0-9+\/=]+$/.test(src) ? src : "";
  };
  AJ.photoEl = function (src, cls) {
    var ok = AJ.safePhoto(src);
    if (!ok) return null;
    var img = AJ.h("img", { class: cls || "cv-photo", alt: "ছবি" });
    img.src = ok;
    return img;
  };
  // ফাইল থেকে ২৪০x২৪০ JPEG বানায়; মাপ সীমার নিচে না এলে মান কমিয়ে আবার চেষ্টা করে
  AJ.compressPhoto = function (file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || "")) { reject(new Error("notimage")); return; }
      if (file.size > 15 * 1024 * 1024) { reject(new Error("toobig")); return; }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var S = 240, c = document.createElement("canvas");
          c.width = S; c.height = S;
          var ctx = c.getContext("2d");
          var side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
          var sx = ((img.naturalWidth || img.width) - side) / 2, sy = ((img.naturalHeight || img.height) - side) / 2;
          ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, S, S);
          ctx.drawImage(img, sx, sy, side, side, 0, 0, S, S);
          var q = 0.82, out = c.toDataURL("image/jpeg", q);
          while (out.length > AJ.PHOTO_MAX && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
          URL.revokeObjectURL(url);
          if (out.length > AJ.PHOTO_MAX || !AJ.safePhoto(out) || out.indexOf("data:image/jpeg;base64,") !== 0) { reject(new Error("toobig")); return; }
          resolve(out);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("notimage")); };
      img.src = url;
    });
  };
  AJ.CV_LIMITS = { address: 200, qualification: 200, bnmcNo: 40, experience: 40, about: 600 };
  // সিভির ঘরগুলো (সাইন-আপ ও নার্সের প্রোফাইল দুই জায়গায় একই)। cur = আগের মান
  AJ.cvFields = function (cur) {
    cur = cur || {};
    var h = AJ.h, L = AJ.CV_LIMITS;
    var f = {
      address: h("input", { type: "text", maxlength: String(L.address), value: cur.address || "", placeholder: "গ্রাম/মহল্লা, উপজেলা, জেলা" }),
      qualification: h("input", { type: "text", maxlength: String(L.qualification), value: cur.qualification || "", placeholder: "যেমন: ডিপ্লোমা ইন নার্সিং সায়েন্স অ্যান্ড মিডওয়াইফারি" }),
      bnmcNo: h("input", { type: "text", maxlength: String(L.bnmcNo), value: cur.bnmcNo || "" }),
      experience: h("input", { type: "text", maxlength: String(L.experience), value: cur.experience || "", placeholder: "যেমন: ৩ বছর" }),
      about: h("textarea", { maxlength: String(L.about), placeholder: "কোথায় কাজ করেছেন, কোন সেবায় দক্ষ" })
    };
    f.about.value = cur.about || "";
    var photo = AJ.safePhoto(cur.photo) && cur.photo.indexOf("data:image/jpeg;base64,") === 0 ? cur.photo : "";
    var preview = h("div", { class: "cv-preview" });
    var pmsg = h("div", { class: "small muted" });
    var file = h("input", { type: "file", accept: "image/*" });
    var clearBtn = h("button", { class: "btn btn-soft btn-sm", type: "button", text: "ছবি সরান" });
    function show() {
      AJ.clear(preview);
      var el = AJ.photoEl(photo);
      if (el) preview.appendChild(el);
      clearBtn.classList.toggle("hidden", !photo);
    }
    file.addEventListener("change", function () {
      var fl = file.files && file.files[0];
      if (!fl) return;
      pmsg.textContent = "ছবি ছোট করা হচ্ছে…";
      AJ.compressPhoto(fl).then(function (d) { photo = d; pmsg.textContent = "ছবি তৈরি।"; show(); })
        .catch(function () { pmsg.textContent = "ছবিটি নেওয়া যায়নি। অন্য একটি ছবি দিন।"; file.value = ""; });
    });
    clearBtn.addEventListener("click", function () { photo = ""; file.value = ""; pmsg.textContent = ""; show(); });
    show();
    var el = h("div", { class: "f" },
      h("label", {}, "ঠিকানা *", f.address),
      h("label", {}, "শিক্ষাগত/পেশাগত যোগ্যতা *", f.qualification),
      h("div", { class: "two" },
        h("label", {}, "BNMC রেজিস্ট্রেশন নম্বর", f.bnmcNo),
        h("label", {}, "অভিজ্ঞতা (কত বছর)", f.experience)),
      h("label", {}, "নিজের সম্পর্কে সংক্ষেপে", f.about),
      h("label", {}, "ছবি (ঐচ্ছিক, ছোট করে রাখা হবে)", file),
      preview, clearBtn, pmsg);
    return {
      el: el,
      values: function () {
        return {
          address: f.address.value.trim(), qualification: f.qualification.value.trim(),
          bnmcNo: f.bnmcNo.value.trim(), experience: f.experience.value.trim(),
          about: f.about.value.trim(), photo: photo
        };
      }
    };
  };
  // সিভির মান যাচাই; ভুল থাকলে বাংলা বার্তা, না থাকলে ""
  AJ.cvError = function (v) {
    var L = AJ.CV_LIMITS;
    if (!v.address) return "ঠিকানা দিন।";
    if (!v.qualification) return "যোগ্যতা লিখুন।";
    if (v.address.length > L.address || v.qualification.length > L.qualification || v.bnmcNo.length > L.bnmcNo ||
        v.experience.length > L.experience || v.about.length > L.about) return "কোনো একটি ঘরের লেখা অনেক বড়। ছোট করে লিখুন।";
    if (v.photo && (v.photo.length > AJ.PHOTO_MAX || v.photo.indexOf("data:image/jpeg;base64,") !== 0 || !AJ.safePhoto(v.photo))) return "ছবিটি নেওয়া যায়নি। অন্য একটি ছবি দিন।";
    return "";
  };
  // সিভি পড়ার কার্ড (অ্যাডমিন দেখে)। সব লেখা textContent দিয়ে বসে
  AJ.cvCard = function (u) {
    return AJ.h("div", { class: "card" },
      AJ.photoEl(u.photo),
      AJ.row("ঠিকানা", u.address),
      AJ.row("যোগ্যতা", u.qualification),
      AJ.row("BNMC নম্বর", u.bnmcNo),
      AJ.row("অভিজ্ঞতা", u.experience),
      AJ.row("নিজের সম্পর্কে", u.about));
  };

  // ভিজিট ফর্ম। opts.nurses = [{id,name}] দিলে নার্স বাছাইয়ের ঘর দেখাবে (অ্যাডমিনের জন্য)
  AJ.visitForm = function (opts) {
    opts = opts || {};
    var h = AJ.h;
    var when = h("input", { type: "datetime-local", required: true, value: AJ.localInputValue() });
    var service = h("textarea", { required: true, maxlength: "500", placeholder: "যেমন: ড্রেসিং, ক্যাথেটার পরিচর্যা, বিছানা পরিচর্যা" });
    var bp = h("input", { type: "text", maxlength: "30", placeholder: "যেমন: 120/80", inputmode: "text" });
    var sugar = h("input", { type: "text", maxlength: "30", placeholder: "যেমন: 6.5" });
    var meds = h("textarea", { maxlength: "500", placeholder: "কোন ওষুধ বা ইনজেকশন, কত ডোজ" });
    var rx = h("input", { type: "checkbox" });
    var notes = h("textarea", { maxlength: "1000", placeholder: "রোগীর অবস্থা বা বিশেষ কিছু" });
    var nurseSel = null;
    if (opts.nurses) {
      nurseSel = h("select", {});
      opts.nurses.forEach(function (n) { nurseSel.appendChild(h("option", { value: n.id, text: n.name })); });
    }
    var msg = h("p", { class: "msg" });
    var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "ভিজিট সংরক্ষণ করুন" });
    var form = h("form", { class: "f" },
      nurseSel ? h("label", {}, "কে সেবা দিয়েছেন", nurseSel) : null,
      h("label", {}, "তারিখ ও সময়", when),
      h("label", {}, "কী সেবা দেওয়া হয়েছে", service),
      h("div", { class: "two" },
        h("label", {}, "রক্তচাপ", bp),
        h("label", {}, "ব্লাড সুগার", sugar)),
      h("label", {}, "ওষুধ/ইনজেকশন দেওয়া হলে লিখুন", meds),
      h("label", { class: "check" }, rx, "রেজিস্টার্ড চিকিৎসকের লিখিত প্রেসক্রিপশন দেখেছি"),
      h("label", {}, "নোট", notes),
      btn, msg);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var d = when.value ? new Date(when.value) : null;
      if (!d || isNaN(d.getTime())) { msg.textContent = "তারিখ ও সময় দিন।"; return; }
      if (d.getTime() > Date.now() + 5 * 60 * 1000) { msg.textContent = "ভবিষ্যতের সময় দেওয়া যাবে না।"; return; }
      if (!service.value.trim()) { msg.textContent = "কী সেবা দেওয়া হয়েছে লিখুন।"; return; }
      if (meds.value.trim() && !rx.checked) {
        var ok = window.confirm("আপনি ওষুধ/ইনজেকশন দেওয়ার কথা লিখেছেন কিন্তু প্রেসক্রিপশন দেখার ঘরে টিক দেননি।\n\nনীতিমালা অনুযায়ী রেজিস্টার্ড চিকিৎসকের লিখিত প্রেসক্রিপশন ছাড়া ওষুধ বা ইনজেকশন দেওয়া নিষিদ্ধ। এই রেকর্ডটি সতর্কতা চিহ্নসহ জমা হবে এবং কর্তৃপক্ষ দেখতে পাবে।\n\nতবুও সংরক্ষণ করবেন?");
        if (!ok) return;
      }
      var data = {
        visitAt: firebase.firestore.Timestamp.fromDate(d),
        service: service.value.trim(),
        bp: bp.value.trim(),
        sugar: sugar.value.trim(),
        medicines: meds.value.trim(),
        prescriptionSeen: !!rx.checked,
        notes: notes.value.trim()
      };
      if (nurseSel) {
        data.nurseId = nurseSel.value;
        data.nurseName = nurseSel.options[nurseSel.selectedIndex] ? nurseSel.options[nurseSel.selectedIndex].textContent : "";
      }
      btn.disabled = true;
      Promise.resolve(opts.onSubmit(data)).then(function () {
        btn.disabled = false;
        msg.className = "msg ok"; msg.textContent = "ভিজিট সংরক্ষণ হয়েছে।";
        service.value = ""; bp.value = ""; sugar.value = ""; meds.value = ""; notes.value = ""; rx.checked = false;
        when.value = AJ.localInputValue();
      }).catch(function (err) {
        btn.disabled = false;
        msg.className = "msg err"; msg.textContent = AJ.errText(err);
      });
    });
    return form;
  };
})();
