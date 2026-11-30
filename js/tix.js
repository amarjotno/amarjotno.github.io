/* আমার যত্ন — ভিডিও কলের টিকিট (সময় ঠিক করে কল)।
   টিকিট = দুই জনের মধ্যে একটি নির্দিষ্ট সময়ের কলের অনুমতি। টিকিট খোলার ১৫ মিনিট পরে কলের সময় শুরু হয় এবং ১৫ মিনিট খোলা থাকে।
   সেই সময়ের ভেতরে দুই পক্ষ একে অপরকে কল করতে পারেন, পুরো সাইটের ভিডিও কলের সুইচ বন্ধ থাকলেও।
   অফিসের (অ্যাডমিনের) কাছে খোলা টিকিট অ্যাডমিন গ্রহণ করলে তবেই চালু হয়; তিনি অন্য সময়ও ঠিক করে দিতে পারেন।
   সব নিয়ম সার্ভারে (firestore.rules) যাচাই হয়; এই ফাইল শুধু পর্দা সাজায়। js/call.js-এর পরে লোড হয়। */
(function () {
  "use strict";
  var AJ = window.AJ;
  if (!AJ || !AJ.call || !AJ.h) return;
  var h = AJ.h, C = AJ.call, U = C.util;
  var T = (C.tix = {});
  var OFFICE = "01772846012";
  var MIN = 60000;
  T.CONFIG = {
    waitMs: 15 * MIN,      // টিকিট খোলার কত পরে কলের সময় শুরু (নিয়মেও একই মান আছে)
    windowMs: 15 * MIN,    // কলের সময় কতক্ষণ খোলা থাকে (নিয়মেও একই মান আছে)
    maxOpen: 3,            // একজনের একসাথে সর্বোচ্চ খোলা টিকিট (অ্যাডমিন ছাড়া)
    pendingMs: 24 * 60 * MIN, // অফিস এত সময়ে সাড়া না দিলে টিকিট "মেয়াদ শেষ" দেখায়
    keepDays: 30
  };
  (function () { var o = window.AJ_TIX_CONFIG || {}, k; for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) T.CONFIG[k] = o[k]; })();
  var CFG = T.CONFIG;
  T.STATUS = { pending: "অফিসের অপেক্ষায়", waiting: "গৃহীত · সময়ের অপেক্ষায়", open: "এখন কল করা যাবে", expired: "মেয়াদ শেষ", declined: "গ্রহণ করা হয়নি", cancelled: "বাতিল" };
  T.hooks = { changed: [] };
  function fire(arg) { T.hooks.changed.slice().forEach(function (f) { try { f(arg); } catch (e) { /* ignore */ } }); }

  var BK = (window.AJ_BACKUP = window.AJ_BACKUP || { top: [], site: [], sub: [] });
  if (BK.top.indexOf("calltix") < 0) BK.top.push("calltix");
  if (AJ.LOG_ACTIONS) {
    AJ.LOG_ACTIONS["tix-add"] = "কলের টিকিট খোলা"; AJ.LOG_ACTIONS["tix-accept"] = "কলের টিকিট গ্রহণ";
    AJ.LOG_ACTIONS["tix-decline"] = "কলের টিকিট ফিরিয়ে দেওয়া"; AJ.LOG_ACTIONS["tix-cancel"] = "কলের টিকিট বাতিল";
    AJ.LOG_ACTIONS["tix-time"] = "কলের টিকিটের সময় বদল";
  }

  (function () {
    var st = document.createElement("style"); st.id = "ajTixStyle";
    st.textContent =
      ".tix-box .tix-list{display:grid;gap:10px;margin-top:10px}" +
      ".tix-card{border:1px solid var(--line,#e5e7eb);border-radius:14px;padding:10px 12px;background:#fff}" +
      ".tix-card.is-open{border-color:#16a34a;box-shadow:0 0 0 2px rgba(22,163,74,.18)}" +
      ".tix-card.is-old{opacity:.72}" +
      ".tix-head{display:flex;gap:8px;justify-content:space-between;align-items:flex-start;flex-wrap:wrap}" +
      ".tix-head strong{overflow-wrap:anywhere}" +
      ".tix-line{font-size:.9rem;margin:4px 0 0;overflow-wrap:anywhere}" +
      ".tix-count{font-weight:800;font-size:1rem;margin:6px 0 0}" +
      ".tix-form{display:grid;gap:8px;margin-top:10px}.tix-form textarea{width:100%;box-sizing:border-box;min-height:70px}" +
      ".tix-form input[type=datetime-local]{width:100%;box-sizing:border-box;max-width:280px}" +
      ".tix-note{font-size:.84rem;color:var(--muted,#6b7280);margin:8px 0 0}";
    document.head.appendChild(st);
  })();

  var db = null, me = null, profile = null, role = "";
  var tix = [], loaded = false, parts = { a: [], b: [] }, drawers = [], tickers = [];
  var skew = 0; // সার্ভারের ঘড়ি - এই ফোনের ঘড়ি (মিলিসেকেন্ড); শুধু গোনা দেখানোর জন্য, অনুমতি সার্ভারই ঠিক করে
  function bn(v) { return AJ.bn ? AJ.bn(v) : String(v); }
  function now() { return Date.now() + skew; }
  T.now = now;
  function syncClock() {
    try {
      var t0 = Date.now();
      fetch("update.json?t=" + t0, { method: "HEAD", cache: "no-store" }).then(function (r) {
        var d = r && r.headers ? Date.parse(r.headers.get("date") || "") : NaN, t1 = Date.now();
        if (!isNaN(d) && t1 - t0 < 8000 && !(Number(r.headers.get("age")) > 0)) { var s = d + 500 - (t0 + t1) / 2; skew = Math.abs(s) < 2500 ? 0 : s; redraw(); }
      }).catch(function () { /* ignore */ });
    } catch (e) { /* ignore */ }
  }
  function startOf(t) { return U.ms(t.startAt) || ((U.ms(t.createdAt) || now()) + CFG.waitMs); }
  T.startOf = startOf;
  // পর্দায় দেখানোর অবস্থা
  function phase(t) {
    if (t.status === "declined" || t.status === "cancelled") return t.status;
    var n = now();
    if (t.status === "pending") return n - (U.ms(t.createdAt) || n) > CFG.pendingMs ? "expired" : "pending";
    if (t.status !== "accepted") return "expired";
    var s = startOf(t);
    if (n < s) return "waiting";
    if (n < s + CFG.windowMs) return "open";
    return "expired";
  }
  T.phase = phase;
  function isLive(t) { var p = phase(t); return p === "pending" || p === "waiting" || p === "open"; }
  function mine(t) { return t.from === me.uid; }
  function otherOf(t) {
    if (mine(t)) return { uid: t.to, name: t.to ? t.toName : "অফিস", role: t.toRole };
    return { uid: t.from, name: t.fromName, role: t.fromRole };
  }
  function clock(msLeft) {
    var sec = Math.max(0, Math.ceil(msLeft / 1000)), hr = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    var two = function (v) { return (v < 10 ? "0" : "") + v; };
    return bn((hr ? hr + ":" + two(m) : String(m)) + ":" + two(s));
  }
  function timeText(msv) { return AJ.fmt ? AJ.fmt(new Date(msv - skew)) : new Date(msv - skew).toLocaleString("bn-BD"); }
  function countText(t) {
    var p = phase(t), s = startOf(t), n = now();
    if (p === "waiting") return "কল শুরু হতে বাকি: " + clock(s - n);
    if (p === "open") return "এখন কল করুন · সময় বাকি: " + clock(s + CFG.windowMs - n);
    return "";
  }
  function openCount() { return tix.filter(function (t) { return mine(t) && isLive(t); }).length; }
  T.openCount = openCount;
  T.list = function () { return tix.slice(); };

  function redraw() { tickers = []; drawers.slice().forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); }
  function merge() {
    var seen = {}, out = [];
    parts.a.concat(parts.b).forEach(function (t) { if (!seen[t.id]) { seen[t.id] = 1; out.push(t); } });
    out.sort(function (x, y) { return (U.ms(y.createdAt) || 0) - (U.ms(x.createdAt) || 0); });
    tix = out; loaded = true; redraw();
  }
  function rows(snap) { return snap.docs.map(function (d) { var x = d.data({ serverTimestamps: "estimate" }); x.id = d.id; return x; }); }

  // ---------- লেখা ----------
  function stamp(o) { o.updatedAt = AJ.now(); o.updatedBy = me.uid; return o; }
  function fail(err) { AJ.toast(err && err.code === "permission-denied" ? "এই কাজটির অনুমতি নেই (টিকিটের অবস্থা বদলে গিয়ে থাকতে পারে)।" : (AJ.errText ? AJ.errText(err) : "কাজটি করা যায়নি।"), true); }
  function offline() { if (AJ.offline && AJ.offline()) { AJ.toast("ইন্টারনেট নেই। টিকিটের কাজে ইন্টারনেট লাগে।", true); return true; } return false; }

  // target: { uid, name, role }; অফিসের টিকিটে uid ফাঁকা। patient: { id, name, patientNo } বা null
  T.create = function (target, patient, reason) {
    reason = String(reason || "").trim().slice(0, 200);
    if (!me || !target) return Promise.resolve(false);
    if (!reason) { AJ.toast("কী বিষয়ে কথা বলবেন সংক্ষেপে লিখুন।", true); return Promise.resolve(false); }
    if (offline()) return Promise.resolve(false);
    if (profile.callBlocked === true) { AJ.toast("আপনার অ্যাকাউন্ট থেকে ভিডিও কল বন্ধ রাখা হয়েছে। অফিসে কল করুন: " + OFFICE, true); return Promise.resolve(false); }
    if (role !== "admin" && openCount() >= CFG.maxOpen) {
      AJ.toast("আপনার " + bn(CFG.maxOpen) + "টি টিকিট এখনো খোলা আছে। সেগুলো শেষ বা বাতিল হলে নতুন টিকিট খুলতে পারবেন।", true); return Promise.resolve(false);
    }
    var office = target.role === "admin";
    var ref = db.collection("calltix").doc();
    var data = stamp({ from: me.uid, fromName: String(profile.name || "").slice(0, 80), fromRole: role,
      to: office ? "" : target.uid, toName: office ? "অফিস" : String(target.name || "").slice(0, 80), toRole: target.role,
      patientId: (patient && patient.id) || "", patientLabel: U.label(patient), reason: reason,
      status: office ? "pending" : "accepted", createdAt: AJ.now(), reminded: false });
    return ref.set(data).then(function () {
      if (AJ.log) AJ.log("tix-add", data.patientId, (U.who(data.toName, data.toRole) + " · " + reason).slice(0, 200));
      AJ.toast(office ? "টিকিট অফিসে পাঠানো হয়েছে। অফিস গ্রহণ করলে কলের সময় এখানে দেখাবে।" : "টিকিট খোলা হয়েছে। ১৫ মিনিট পরে কল করা যাবে; তখন এই পাতা বা অ্যাপ খোলা রাখুন।");
      fire({ id: ref.id, event: "new" });
      return true;
    }).catch(function (err) { fail(err); return false; });
  };
  function change(t, patch, action, okText, event) {
    if (offline()) return Promise.resolve(false);
    return db.collection("calltix").doc(t.id).update(stamp(patch)).then(function () {
      if (AJ.log) AJ.log(action, t.patientId || "", (U.who(t.fromName, t.fromRole) + " → " + U.who(t.to ? t.toName : "অফিস", t.toRole)).slice(0, 200));
      if (okText) AJ.toast(okText);
      fire({ id: t.id, event: event });
      return true;
    }).catch(function (err) { fail(err); return false; });
  }
  T.cancel = function (t) { return change(t, { status: "cancelled" }, "tix-cancel", "টিকিট বাতিল করা হয়েছে।", "cancelled"); };
  T.decline = function (t) { return change(t, { status: "declined" }, "tix-decline", "টিকিটটি ফিরিয়ে দেওয়া হয়েছে।", "declined"); };
  T.accept = function (t, when) {
    return change(t, { status: "accepted", to: me.uid, toName: String(profile.name || "").slice(0, 80), startAt: firebase.firestore.Timestamp.fromMillis(when) },
      "tix-accept", "টিকিট গ্রহণ করা হয়েছে। ঠিক করা সময়ে দুই পক্ষ কল করতে পারবেন।", "accepted");
  };
  T.retime = function (t, when) {
    return change(t, { startAt: firebase.firestore.Timestamp.fromMillis(when), reminded: false }, "tix-time", "কলের সময় বদলানো হয়েছে।", "accepted");
  };
  T.call = function (t, audioOnly) {
    var o = otherOf(t);
    if (!o.uid) return Promise.resolve(false);
    return C.start({ uid: o.uid, name: o.name, role: o.role }, t.patientId ? { id: t.patientId, name: t.patientLabel } : null, !!audioOnly, { id: t.id });
  };

  // ---------- সময় বাছাই (অ্যাডমিন) ----------
  function pad(v) { return (v < 10 ? "0" : "") + v; }
  function toLocalInput(msv) { var d = new Date(msv - skew); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function fromLocalInput(v) { var d = new Date(v); return isNaN(d.getTime()) ? 0 : d.getTime() + skew; }
  function goodTime(msv) {
    if (!msv) return "কলের সময়টি ঠিকভাবে বসান।";
    if (msv < now() - 10 * MIN) return "সময়টি পার হয়ে গেছে। সামনের একটি সময় দিন।";
    if (msv > now() + 6.9 * 24 * 60 * MIN) return "সর্বোচ্চ ৭ দিনের ভেতরের সময় দেওয়া যায়।";
    return "";
  }
  function defaultTime(t) { return Math.ceil(Math.max((U.ms(t.createdAt) || now()) + CFG.waitMs, now() + 2 * MIN) / MIN) * MIN; }

  // ---------- একটি টিকিটের কার্ড ----------
  function card(t, opts) {
    var p = phase(t), o = otherOf(t), admin = role === "admin";
    var partyA = U.who(t.fromName, t.fromRole), partyB = U.who(t.to ? t.toName : "অফিস", t.toRole);
    var title = (admin && !mine(t) && t.to !== me.uid) ? partyA + " → " + partyB
      : (mine(t) ? "আপনি → " + U.who(o.name, o.role) : U.who(o.name, o.role) + " → আপনি");
    var badge = p === "open" ? "yes" : (p === "pending" || p === "waiting") ? "warn" : p === "expired" ? "off" : "no";
    var el = h("div", { class: "tix-card" + (p === "open" ? " is-open" : "") + (isLive(t) ? "" : " is-old"), "data-tix": t.id, "data-phase": p },
      h("div", { class: "tix-head" }, h("strong", { text: title }), h("span", { class: "badge " + badge, "data-tix-status": "", text: T.STATUS[p] || p })));
    if (t.patientLabel) el.appendChild(h("p", { class: "tix-line", text: "রোগী: " + t.patientLabel }));
    el.appendChild(h("p", { class: "tix-line", text: "বিষয়: " + t.reason }));
    if (t.status === "accepted" || p === "expired") el.appendChild(h("p", { class: "tix-line", text: "কলের সময়: " + timeText(startOf(t)) + " (১৫ মিনিট খোলা থাকে)" }));
    else if (p === "pending") el.appendChild(h("p", { class: "tix-line", text: "খোলা হয়েছে: " + U.when(t.createdAt) + " · অফিস গ্রহণ করলে কলের সময় দেখাবে।" }));
    if (p === "waiting" || p === "open") {
      var cnt = h("p", { class: "tix-count", "data-tix-count": "", text: countText(t) });
      el.appendChild(cnt);
      tickers.push(function () { if (cnt.isConnected) cnt.textContent = countText(t); });
    }
    var acts = h("div", { class: "card-actions" });
    var party = mine(t) || t.to === me.uid;
    if (party && (p === "waiting" || p === "open") && o.uid) {
      var blocked = profile.callBlocked === true;
      var mk = function (text, cls, audio, act) {
        var b = h("button", { class: "btn " + cls + " btn-sm", type: "button", "data-act": act, text: text, onclick: function () { T.call(t, audio); } });
        b.disabled = p !== "open" || blocked; return b;
      };
      acts.appendChild(mk("কল করুন", "btn-main", false, "tix-call"));
      acts.appendChild(mk("শুধু কথার কল", "btn-soft", true, "tix-call-audio"));
      if (blocked) el.appendChild(h("p", { class: "tix-note", text: "আপনার অ্যাকাউন্ট থেকে কল করা বন্ধ আছে; অপর পক্ষ কল করলে ধরতে পারবেন।" }));
    }
    if (isLive(t)) {
      if (admin && p === "pending" && !mine(t)) {
        var inp = h("input", { type: "datetime-local", "aria-label": "কলের সময়", value: toLocalInput(defaultTime(t)) });
        var msg = h("p", { class: "msg" });
        el.appendChild(h("div", { class: "tix-form" }, h("label", { class: "small", text: "কলের সময় (চাইলে বদলান):" }), inp, msg));
        acts.appendChild(h("button", { class: "btn btn-main btn-sm", type: "button", "data-act": "tix-accept", text: "গ্রহণ করুন", onclick: function () {
          var w = fromLocalInput(inp.value), bad = goodTime(w);
          if (bad) { msg.textContent = bad; return; }
          T.accept(t, w);
        } }));
        acts.appendChild(h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": "tix-decline", text: "ফিরিয়ে দিন", onclick: function () { if (window.confirm("এই টিকিটটি ফিরিয়ে দেবেন?")) T.decline(t); } }));
      } else {
        if (admin && t.status === "accepted" && party) {
          acts.appendChild(h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": "tix-time", text: "সময় বদলান", onclick: function () {
            var box = el.querySelector(".tix-retime");
            if (box) { box.remove(); return; }
            var inp2 = h("input", { type: "datetime-local", "aria-label": "নতুন কলের সময়", value: toLocalInput(Math.max(startOf(t), defaultTime(t))) });
            var msg2 = h("p", { class: "msg" });
            el.appendChild(h("div", { class: "tix-form tix-retime" }, inp2,
              h("button", { class: "btn btn-main btn-sm", type: "button", "data-act": "tix-time-save", text: "নতুন সময় সংরক্ষণ", onclick: function () {
                var w = fromLocalInput(inp2.value), bad = goodTime(w);
                if (bad) { msg2.textContent = bad; return; }
                T.retime(t, w);
              } }), msg2));
          } }));
        }
        if (mine(t) || admin) acts.appendChild(h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": "tix-cancel", text: "বাতিল করুন", onclick: function () { if (window.confirm("এই টিকিটটি বাতিল করবেন?")) T.cancel(t); } }));
        else if (t.to === me.uid && t.status === "accepted") acts.appendChild(h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": "tix-decline", text: "এই সময়ে পারব না", onclick: function () { if (window.confirm("এই টিকিটে কল করা যাবে না বলে জানাবেন?")) T.decline(t); } }));
      }
    }
    if (opts && opts.del && !isLive(t)) acts.appendChild(h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": "tix-del", text: "মুছুন", onclick: function () {
      if (window.confirm("এই পুরোনো টিকিটটি মুছে ফেলবেন?")) db.collection("calltix").doc(t.id).delete().catch(fail);
    } }));
    if (acts.childNodes.length) el.appendChild(acts);
    return el;
  }

  // ---------- কারণ লিখে টিকিট খোলার ছোট ফর্ম ----------
  function opener(text, target, patient, act) {
    var wrap = h("div", { class: "tix-open" }), open = false;
    function draw() {
      AJ.clear(wrap);
      wrap.appendChild(h("div", { class: "card-actions" }, h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": act || "tix-new", "data-tix-to": target.uid || "office", text: text, onclick: function () { open = !open; draw(); } })));
      if (!open) return;
      var ta = h("textarea", { maxlength: "200", placeholder: "কী বিষয়ে কথা বলবেন সংক্ষেপে লিখুন (সর্বোচ্চ ২০০ অক্ষর)", "aria-label": "টিকিটের বিষয়" });
      var send = h("button", { class: "btn btn-main btn-sm", type: "button", "data-act": "tix-send", text: "টিকিট খুলুন", onclick: function () {
        send.disabled = true;
        T.create(target, patient, ta.value).then(function (ok) { send.disabled = false; if (ok) { open = false; draw(); } });
      } });
      wrap.appendChild(h("div", { class: "tix-form" }, ta, send,
        h("p", { class: "tix-note", text: target.role === "admin" ? "অফিস টিকিট গ্রহণ করলে কলের সময় ঠিক হবে। জরুরি হলে সরাসরি ফোন করুন: " + OFFICE : "টিকিট খোলার ১৫ মিনিট পরে কলের সময় শুরু হবে এবং ১৫ মিনিট খোলা থাকবে।" })));
      try { ta.focus(); } catch (e) { /* ignore */ }
    }
    draw();
    return wrap;
  }

  // রোগীর বাক্সে: সেই রোগীর নার্স / পরিবার / অফিসের সাথে টিকিট
  T.patientPart = function (p) {
    var box = h("div", { class: "tix-part", "data-tix-patient": p.id });
    if (!me) return box;
    box.appendChild(h("p", { class: "tix-note", text: "সময় ঠিক করে কল (টিকিট): টিকিট খুললে ১৫ মিনিট পরে দুই পক্ষ কল করতে পারবেন, ভিডিও কল বন্ধ থাকলেও।" }));
    if (profile.callBlocked === true) return box;
    if (role === "family") {
      (p.nurseIds || []).forEach(function (nid) {
        var nm = (p.nurseNames && p.nurseNames[nid]) || "নার্স";
        box.appendChild(opener("নার্স " + nm + "-এর সাথে কলের টিকিট", { uid: nid, name: nm, role: "nurse" }, p));
      });
      box.appendChild(opener("এই রোগী নিয়ে অফিসের সাথে কলের টিকিট", { uid: "", name: "অফিস", role: "admin" }, p));
    } else if (role === "nurse") {
      (p.familyIds || []).forEach(function (fid, i) {
        var nm = "রোগীর পরিবার" + ((p.familyIds || []).length > 1 ? " " + bn(i + 1) : "");
        box.appendChild(opener(nm + "-এর সাথে কলের টিকিট", { uid: fid, name: nm, role: "family" }, p));
      });
      box.appendChild(opener("এই রোগী নিয়ে অফিসের সাথে কলের টিকিট", { uid: "", name: "অফিস", role: "admin" }, p));
    } else if (role === "admin") {
      (p.familyIds || []).forEach(function (fid) {
        var u = window.AJA && window.AJA.userById ? window.AJA.userById(fid) : null;
        if (!u || u.active !== true || u.role !== "family") return;
        box.appendChild(opener((u.name || "রোগীর পরিবার") + "-এর সাথে কলের টিকিট", { uid: fid, name: u.name || "রোগীর পরিবার", role: "family" }, p));
      });
    }
    return box;
  };
  // অ্যাডমিনের ব্যবহারকারী-তালিকায়
  T.userButton = function (u) { return opener("কলের টিকিট খুলুন", { uid: u.id, name: u.name || "", role: u.role }, null); };

  // ---------- নার্স / পরিবারের পাতার বাক্স ----------
  function homeBox() {
    var main = document.querySelector("main"); if (!main || document.getElementById("tixHome")) return;
    var list = h("div", { class: "tix-list", id: "tixMyList" });
    var box = h("div", { class: "info-box call-box tix-box", id: "tixHome" },
      h("strong", { text: "ভিডিও কলের টিকিট (সময় ঠিক করে কল)" }),
      h("p", { class: "tix-note", text: "টিকিট খুললে একটি নির্দিষ্ট সময়ে দুই পক্ষ কল করতে পারেন। অফিসের সাথে টিকিট অফিস গ্রহণ করলে চালু হয়। রোগীর নার্স বা পরিবারের সাথে টিকিট খুলতে নিচে রোগীর বাক্সে যান।" }),
      opener("অফিসের সাথে কলের টিকিট খুলুন", { uid: "", name: "অফিস", role: "admin" }, null, "tix-new-office"),
      list);
    var ref = document.getElementById("callHome");
    main.insertBefore(box, ref ? ref.nextSibling : main.firstChild);
    drawers.push(function () {
      AJ.clear(list);
      if (!loaded) return;
      var live = tix.filter(isLive), old = tix.filter(function (t) { return !isLive(t); }).slice(0, 5);
      if (AJ.panel) AJ.panel.badge("calls", live.length); // চালু/অপেক্ষমাণ টিকিটের সংখ্যা মেনুতে
      if (!live.length && !old.length) { list.appendChild(h("p", { class: "tix-note", text: "আপনার কোনো টিকিট নেই।" })); return; }
      live.sort(function (a, b) { return startOf(a) - startOf(b); }).forEach(function (t) { list.appendChild(card(t)); });
      if (old.length) { list.appendChild(h("p", { class: "tix-note", text: "আগের টিকিট:" })); old.forEach(function (t) { list.appendChild(card(t)); }); }
    });
  }

  // ---------- অ্যাডমিন ----------
  function adminMount() {
    var sec = document.getElementById("tab-calls"), tabs = document.getElementById("tabs");
    if (!sec || document.getElementById("tixAdmin")) return;
    var tabBtn = tabs && tabs.querySelector("[data-tab=calls]");
    if (tabBtn) tabBtn.appendChild(h("span", { class: "count", id: "tixCount" }));
    var wrap = h("div", { id: "tixAdmin", class: "tix-box" },
      h("div", { class: "sec-title", style: "margin-top:18px" }, h("h2", { text: "ভিডিও কলের টিকিট" })),
      h("div", { class: "info-box", text: "টিকিট = সময় ঠিক করে কল। টিকিটের সময়ে দুই পক্ষ একে অপরকে কল করতে পারেন, উপরের \"পুরো সাইটে ভিডিও কল চালু\" সুইচ বন্ধ থাকলেও। অফিসের কাছে আসা টিকিট আপনি গ্রহণ করলে তবেই চালু হয়; চাইলে সময় বদলে দিন। যে কোনো টিকিট আপনি বাতিল করতে পারেন। কাউকে টিকিট দিতে নিচের তালিকায় তাঁর নামের পাশে \"কলের টিকিট খুলুন\" চাপুন।" }),
      h("h3", { class: "sub", text: "অফিসের অপেক্ষায়" }), h("div", { class: "tix-list", id: "tixPending" }),
      h("h3", { class: "sub", style: "margin-top:14px", text: "চালু টিকিট" }), h("div", { class: "tix-list", id: "tixLive" }),
      h("h3", { class: "sub", style: "margin-top:14px", text: "আগের টিকিট (সর্বশেষ ৩০টি)" }), h("div", { class: "tix-list", id: "tixOld" }),
      h("div", { class: "card-actions", style: "margin-top:8px" }, h("button", { class: "btn btn-soft btn-sm", type: "button", id: "tixPurge", text: "৩০ দিনের বেশি পুরোনো টিকিট মুছুন", onclick: function () {
        var cut = now() - CFG.keepDays * 24 * 60 * MIN;
        var old = tix.filter(function (t) { return !isLive(t) && (U.ms(t.createdAt) || now()) < cut; });
        if (!old.length) { AJ.toast("৩০ দিনের বেশি পুরোনো কোনো টিকিট নেই।"); return; }
        if (!window.confirm(bn(old.length) + "টি পুরোনো টিকিট মুছে ফেলবেন?")) return;
        Promise.all(old.map(function (t) { return db.collection("calltix").doc(t.id).delete(); })).then(function () { AJ.toast("পুরোনো টিকিট মুছে ফেলা হয়েছে।"); }).catch(fail);
      } })));
    var anchor = document.getElementById("callReqList");
    sec.insertBefore(wrap, anchor ? anchor.nextSibling : null);
    var dash = document.getElementById("tab-dashboard"), stats = document.getElementById("dashStats");
    if (dash) {
      var d = h("button", { class: "warn-box hidden", type: "button", id: "tixDash", style: "display:block;width:100%;text-align:left;border:0;cursor:pointer;font:inherit" });
      d.addEventListener("click", function () { if (window.AJA && window.AJA.showTab) window.AJA.showTab("calls"); T.focus(); });
      dash.insertBefore(d, stats || dash.firstChild);
    }
    drawers.push(function () {
      var pend = document.getElementById("tixPending"), live = document.getElementById("tixLive"), old = document.getElementById("tixOld");
      if (!pend) return;
      AJ.clear(pend); AJ.clear(live); AJ.clear(old);
      if (!loaded) { pend.appendChild(h("div", { class: "loading", text: "লোড হচ্ছে…" })); return; }
      var P = tix.filter(function (t) { return phase(t) === "pending"; }).reverse();
      var L = tix.filter(function (t) { var p = phase(t); return p === "waiting" || p === "open"; }).sort(function (a, b) { return startOf(a) - startOf(b); });
      var O = tix.filter(function (t) { return !isLive(t); }).slice(0, 30);
      var c = document.getElementById("tixCount"); if (c) c.textContent = P.length ? bn(P.length) : "";
      var dd = document.getElementById("tixDash");
      if (dd) { dd.classList.toggle("hidden", !P.length); dd.textContent = P.length ? "ভিডিও কলের " + bn(P.length) + "টি টিকিট আপনার গ্রহণের অপেক্ষায় আছে। দেখতে এখানে চাপুন।" : ""; }
      if (!P.length) pend.appendChild(h("div", { class: "empty", text: "এখন কোনো টিকিট অপেক্ষায় নেই।" })); else P.forEach(function (t) { pend.appendChild(card(t)); });
      if (!L.length) live.appendChild(h("div", { class: "empty", text: "এখন কোনো চালু টিকিট নেই।" })); else L.forEach(function (t) { live.appendChild(card(t)); });
      if (!O.length) old.appendChild(h("div", { class: "empty", text: "আগের কোনো টিকিট নেই।" })); else O.forEach(function (t) { old.appendChild(card(t, { del: true })); });
    });
  }
  // নোটিফিকেশন থেকে এলে টিকিটের জায়গায় নিয়ে যাওয়া
  T.focus = function () {
    if (AJ.panel) AJ.panel.go("calls"); // নার্স/পরিবারের প্যানেলে আগে "ভিডিও কল ও টিকিট" ভাগ খোলা
    var el = document.getElementById("tixAdmin") || document.getElementById("tixHome");
    if (el && el.scrollIntoView) { try { el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { el.scrollIntoView(); } }
  };

  // ---------- শুরু ----------
  var sig = "";
  function tick() {
    var s = tix.map(function (t) { return t.id + ":" + phase(t); }).join("|");
    if (s !== sig) { sig = s; tickers = []; redraw(); return; }
    tickers = tickers.filter(function (f) { try { f(); } catch (e) { /* ignore */ } return true; });
  }
  T.init = function () {
    if (me) return;
    var x = C.ctx();
    if (!x.me || !x.db) return;
    db = x.db; me = x.me; profile = x.profile || {}; role = x.role;
    if (role === "admin") adminMount(); else homeBox();
    var err = function () { loaded = true; redraw(); };
    if (role === "admin") {
      db.collection("calltix").orderBy("createdAt", "desc").limit(300).onSnapshot(function (snap) { parts.a = rows(snap); merge(); }, err);
    } else {
      db.collection("calltix").where("from", "==", me.uid).onSnapshot(function (snap) { parts.a = rows(snap); merge(); }, err);
      db.collection("calltix").where("to", "==", me.uid).onSnapshot(function (snap) { parts.b = rows(snap); merge(); }, err);
    }
    // কলের সুইচ বা নিজের "কল বন্ধ" অবস্থা বদলালে বোতাম নতুন করে আঁকা
    var anchor = document.getElementById("tixAdmin") || document.getElementById("tixHome");
    if (anchor && U.live) U.live(anchor, function () { profile = C.ctx().profile || profile; tickers = []; redraw(); });
    drawers.push(function () { sig = tix.map(function (t) { return t.id + ":" + phase(t); }).join("|"); });
    redraw();
    setInterval(tick, 1000);
    syncClock();
  };
  C.hooks.init.push(function () { T.init(); });
})();
