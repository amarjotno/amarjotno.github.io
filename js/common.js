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
    return true;
  };
  AJ.now = function () { return firebase.firestore.FieldValue.serverTimestamp(); };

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
      AJ.db.collection("users").doc(user.uid).get().then(function (snap) {
        var p = snap.exists ? snap.data() : null;
        if (!p || p.active !== true || !AJ.ROLE_LABEL[p.role]) {
          return AJ.auth.signOut().then(function () { window.location.replace("login.html?e=noaccess"); });
        }
        if (p.role !== role) { window.location.replace(AJ.homeFor(p.role)); return; }
        if (started) return;
        started = true;
        AJ.mountBar(user, p);
        var ld = AJ.$("loading");
        if (ld) ld.classList.add("hidden");
        if (root) root.classList.remove("hidden");
        onReady(user, p);
      }).catch(function (err) {
        var ld = AJ.$("loading");
        if (ld) ld.textContent = AJ.errText(err);
      });
    });
  };

  AJ.logout = function () {
    AJ.auth.signOut().then(function () { window.location.replace("login.html"); });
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

  AJ.patientProfile = function (p) {
    return AJ.h("div", { class: "card st-" + (p.status === "closed" ? "closed" : "active") },
      AJ.h("div", { class: "card-top" },
        AJ.h("h4", { text: AJ.val(p.name) }),
        AJ.h("span", { class: "badge " + (p.status === "closed" ? "closed" : "active"), text: AJ.PATIENT_STATUS[p.status] || AJ.PATIENT_STATUS.active })),
      AJ.row("রোগীর আইডি", p.patientNo),
      AJ.row("বয়স", p.age), AJ.row("লিঙ্গ", p.gender),
      AJ.row("রক্তের গ্রুপ", p.bloodGroup),
      AJ.row("অভিভাবক", p.guardianName),
      AJ.row("মোবাইল", p.phone, AJ.telHref(p.phone)),
      AJ.row("ঠিকানা", p.address),
      AJ.row("রোগের বিবরণ", p.condition),
      AJ.row("প্যাকেজ", [p.package, p.duration].filter(Boolean).join(" · ")),
      AJ.row("ভর্তির তারিখ", p.startDate),
      AJ.row("ছাড়পত্রের তারিখ", p.dischargeDate),
      AJ.row("রেফার করা ডাক্তার", p.refDoctor),
      AJ.row("নার্স", nurseNames(p)));
  };
  function nurseNames(p) {
    var m = p.nurseNames || {};
    var names = (p.nurseIds || []).map(function (id) { return m[id]; }).filter(Boolean);
    return names.length ? names.join(", ") : "";
  }
  AJ.nurseNames = nurseNames;

  // একটি ভিজিট রেকর্ডের কার্ড। extra = অতিরিক্ত বোতাম (ঐচ্ছিক)
  AJ.visitCard = function (v, extra) {
    var gaveMeds = !!(v.medicines && String(v.medicines).trim());
    var flag = gaveMeds && v.prescriptionSeen !== true;
    return AJ.h("div", { class: "card" + (flag ? " flag" : "") },
      AJ.h("div", { class: "card-top" },
        AJ.h("strong", { text: AJ.fmt(v.visitAt) }),
        AJ.h("span", { class: "badge " + (v.prescriptionSeen === true ? "yes" : "no"),
          text: v.prescriptionSeen === true ? "প্রেসক্রিপশন দেখা হয়েছে" : "প্রেসক্রিপশন দেখা হয়নি" })),
      AJ.row("নার্স", v.nurseName),
      AJ.row("সেবা", v.service),
      AJ.row("রক্তচাপ", v.bp),
      AJ.row("ব্লাড সুগার", v.sugar),
      AJ.row("ওষুধ/ইনজেকশন", v.medicines),
      AJ.row("নোট", v.notes),
      flag ? AJ.h("div", { class: "warn-box", text: "সতর্কতা: প্রেসক্রিপশন না দেখে ওষুধ/ইনজেকশন দেওয়ার তথ্য লেখা হয়েছে।" }) : null,
      extra ? AJ.h("div", { class: "card-actions" }, extra) : null);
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
