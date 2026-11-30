/* বিকাশ "Send Money" পেমেন্ট (হাতে যাচাই; কোনো গেটওয়ে বা API নেই, খরচ নেই)।
   অভিভাবক টাকা পাঠিয়ে TrxID জমা দেন = শুধু একটি "দাবি" (pending)। এতে বিল, জমা বা বাকি বদলায় না, রিসিটও হয় না।
   অ্যাডমিন নিজের বিকাশ অ্যাপে মিলিয়ে "গ্রহণ করুন" চাপলে তবেই আসল জমা ও রিসিট তৈরি হয় (admin2.js-এর একই পথ দিয়ে)।
   common.js, care.js, extra.js-এর পরে লোড হয়; অ্যাডমিন পাতায় admin2.js-এরও পরে। সব লেখা textContent দিয়ে বসে। */
(function () {
  "use strict";
  var AJ = window.AJ;
  if (!AJ) return;
  var h = AJ.h;
  var B = (AJ.bkash = {});
  B.DEFAULT = { enabled: true, number: "01772846012", type: "পার্সোনাল" };
  B.MAX_PENDING = 5;       // একজন রোগীর জন্য একসাথে এতগুলোর বেশি অপেক্ষমাণ দাবি জমা দেওয়া যায় না
  B.MAX_AMOUNT = 500000;
  B.STATUS = { pending: "অপেক্ষায়", accepted: "গৃহীত", rejected: "বাতিল" };
  B.WARN = "নিজের বিকাশ অ্যাপে TrxID ও টাকার অঙ্ক মিলিয়ে তারপর গ্রহণ করুন। সাইট নিজে থেকে টাকা যাচাই করতে পারে না।";

  // ---------- যাচাই ----------
  B.cleanTrx = function (v) { return AJ.asciiDigits(String(v || "")).replace(/\s+/g, "").toUpperCase(); };
  B.trxOk = function (v) { return /^[A-Z0-9]{8,12}$/.test(v); };
  B.cleanPhone = function (v) {
    var d = AJ.asciiDigits(String(v || "")).replace(/[^0-9]/g, "");
    if (d.indexOf("880") === 0 && d.length === 13) d = d.slice(2);
    return d;
  };
  B.phoneOk = function (v) { return /^01[3-9][0-9]{8}$/.test(v); };
  function today() { return AJ.today(); }
  function label(p) { return ((p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : "")).slice(0, 120); }
  // ফর্মের মান যাচাই করে। ভুল হলে { error }, ঠিক হলে { trx, amount, sender, payDate }
  B.check = function (v) {
    var amount = AJ.num(v.amount), trx = B.cleanTrx(v.trx), sender = B.cleanPhone(v.sender), date = String(v.payDate || "");
    if (!amount || amount < 1) return { error: "টাকার অঙ্ক লিখুন।" };
    if (amount > B.MAX_AMOUNT) return { error: "টাকার অঙ্ক অনেক বেশি। আবার দেখে লিখুন।" };
    if (!trx) return { error: "বিকাশের TrxID লিখুন।" };
    if (!B.trxOk(trx)) return { error: "TrxID ঠিক নয়। বিকাশের বার্তায় যে TrxID আছে (৮ থেকে ১২ অক্ষর, শুধু ইংরেজি বড় হাতের অক্ষর ও সংখ্যা) সেটি হুবহু লিখুন।" };
    if (sender && !B.phoneOk(sender)) return { error: "যে বিকাশ নম্বর থেকে টাকা পাঠিয়েছেন সেটি ঠিক নয় (যেমন 017XXXXXXXX)। না জানলে ঘরটি খালি রাখুন।" };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "টাকা পাঠানোর তারিখ দিন।" };
    if (date > today()) return { error: "ভবিষ্যতের তারিখ দেওয়া যাবে না।" };
    return { trx: trx, amount: Math.round(amount * 100) / 100, sender: sender, payDate: date };
  };
  B.claimData = function (pid, p, user, profile, c) {
    return {
      trxId: c.trx, patientId: pid, patientLabel: label(p), amount: c.amount, sender: c.sender, payDate: c.payDate,
      familyId: user.uid, familyName: String((profile && profile.name) || "").slice(0, 80),
      status: "pending", createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
  };
  function offline() { return !!(window.AJ_OFFLINE && window.AJ_OFFLINE.isOffline && window.AJ_OFFLINE.isOffline()); }
  function settings(snap) {
    var d = snap && snap.exists ? snap.data() : null;
    if (!d) return { enabled: B.DEFAULT.enabled, number: B.DEFAULT.number, type: B.DEFAULT.type };
    return { enabled: d.enabled === true, number: B.phoneOk(String(d.number || "")) ? String(d.number) : B.DEFAULT.number, type: String(d.type || B.DEFAULT.type) };
  }
  B.readSettings = settings;
  function ms(c) { var d = AJ.toDate(c.createdAt); return d ? d.getTime() : Date.now(); }
  function claimCard(c, extra, showPatient) {
    var st = B.STATUS[c.status] ? c.status : "pending";
    return h("div", { class: "card st-" + (st === "accepted" ? "done" : st === "rejected" ? "cancelled" : "new") },
      h("div", { class: "card-top" }, h("strong", { text: AJ.money(c.amount) }),
        h("span", { class: "badge " + (st === "accepted" ? "done" : st === "rejected" ? "cancelled" : "new"), text: B.STATUS[st] })),
      showPatient ? AJ.row("রোগী", c.patientLabel) : null,
      AJ.row("TrxID", c.trxId),
      showPatient ? AJ.row("প্রেরকের নম্বর", c.sender || "দেওয়া হয়নি") : (c.sender ? AJ.row("প্রেরকের নম্বর", c.sender) : null),
      AJ.row("পাঠানোর তারিখ", AJ.dateBn(c.payDate)),
      AJ.row("জমা দেওয়ার সময়", AJ.fmt(c.createdAt)),
      showPatient ? AJ.row("জমা দিয়েছেন", c.familyName) : null,
      st === "accepted" && c.receiptNo ? AJ.row("রিসিট", c.receiptNo) : null,
      st === "rejected" ? AJ.row("বাতিলের কারণ", c.reason || "উল্লেখ নেই") : null,
      extra || null);
  }
  B.claimCard = claimCard;

  // ================= অভিভাবকের পাতা =================
  // নিজের যুক্ত রোগীর জন্য: বাকি টাকা, বিকাশ নম্বর, ধাপ, ফর্ম ও নিজের দাবির তালিকা।
  AJ.bkashBox = function (pid, p) {
    var db = AJ.db, box = h("div", { class: "card f bkash-box" }, h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    var claims = [];
    var listEl = h("div", { class: "list" });
    function loadClaims() {
      // এক ঘরের শর্ত (patientId), তাই আলাদা ইনডেক্স লাগে না; নিয়ম অন্য রোগীর দাবি দেয় না
      return db.collection("bkash").where("patientId", "==", pid).get().then(function (snap) {
        claims = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
        claims.sort(function (a, b) { return ms(b) - ms(a); });
        AJ.clear(listEl);
        if (!claims.length) { listEl.appendChild(h("div", { class: "small muted", text: "আপনি এখনো কোনো বিকাশ পেমেন্টের তথ্য জমা দেননি।" })); return; }
        claims.slice(0, 30).forEach(function (c) { listEl.appendChild(claimCard(c, null, false)); });
      }).catch(function (err) { AJ.clear(listEl).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
    }
    function build(set, due) {
      AJ.clear(box);
      box.appendChild(h("h3", { class: "sub", text: "বিকাশে টাকা পাঠান" }));
      if (due !== null) box.appendChild(AJ.row("এখন বাকি", AJ.money(due)));
      var num = h("strong", { class: "bkash-num", text: set.number });
      var copy = h("button", { class: "btn btn-soft btn-sm", type: "button", text: "নম্বর কপি করুন", onclick: function () {
        var done = function () { AJ.toast("নম্বর কপি হয়েছে: " + set.number); };
        var fail = function () { AJ.toast("কপি করা যায়নি। নম্বরটি দেখে লিখে নিন: " + set.number, true); };
        try { navigator.clipboard.writeText(set.number).then(done, fail); } catch (e) { fail(); }
      } });
      box.appendChild(h("div", { class: "bkash-line" }, h("span", { text: "বিকাশ নম্বর (" + set.type + "): " }), num, copy));
      box.appendChild(h("div", { class: "info-box", text: "বিকাশ অ্যাপে Send Money করুন, তারপর নিচে টাকার অঙ্ক ও TrxID লিখুন।" }));
      box.appendChild(h("ol", { class: "bkash-steps" },
        h("li", { text: "বিকাশ অ্যাপ খুলে \"Send Money\" (সেন্ড মানি) চাপুন। এটি পার্সোনাল নম্বর, তাই \"Payment\" বা \"Cash Out\" নয়।" }),
        h("li", { text: "উপরের নম্বরে টাকা পাঠান।" }),
        h("li", { text: "বিকাশের বার্তায় আসা TrxID ও টাকার অঙ্ক নিচের ফর্মে লিখে জমা দিন।" }),
        h("li", { text: "অফিস নিজের বিকাশে মিলিয়ে দেখে গ্রহণ করলে তবেই টাকা জমা ধরা হবে ও রিসিট তৈরি হবে।" })));
      var amt = h("input", { type: "text", inputmode: "decimal", maxlength: "9", placeholder: "যেমন: 1500" });
      var trx = h("input", { type: "text", maxlength: "14", autocapitalize: "characters", autocomplete: "off", spellcheck: "false", placeholder: "যেমন: 9A7B6C5D4E" });
      var sender = h("input", { type: "tel", maxlength: "17", placeholder: "017XXXXXXXX (না দিলেও চলবে)" });
      var date = h("input", { type: "date", value: today(), max: today() });
      var msg = h("p", { class: "msg" });
      var btn = h("button", { class: "btn btn-main btn-block", type: "button", text: "পেমেন্টের তথ্য জমা দিন" });
      trx.addEventListener("input", function () { var v = B.cleanTrx(trx.value); if (v !== trx.value) trx.value = v; });
      btn.addEventListener("click", function () {
        AJ.setMsg(msg, "", false);
        if (offline()) { AJ.setMsg(msg, "ইন্টারনেট নেই। বিকাশ পেমেন্টের তথ্য ইন্টারনেট ছাড়া জমা দেওয়া যায় না; সংযোগ ফিরলে আবার চাপুন।", false); return; }
        var c = B.check({ amount: amt.value, trx: trx.value, sender: sender.value, payDate: date.value });
        if (c.error) { AJ.setMsg(msg, c.error, false); return; }
        if (claims.some(function (x) { return x.id === c.trx; })) { AJ.setMsg(msg, "এই TrxID আগেই জমা দেওয়া হয়েছে। নিচের তালিকায় অবস্থা দেখুন।", false); return; }
        if (claims.filter(function (x) { return x.status === "pending"; }).length >= B.MAX_PENDING) {
          AJ.setMsg(msg, "আপনার " + AJ.bn(B.MAX_PENDING) + "টি পেমেন্ট এখনো যাচাইয়ের অপেক্ষায় আছে। অফিস সেগুলো দেখা পর্যন্ত অপেক্ষা করুন বা কল করুন: " + AJ.OFFICE, false); return;
        }
        if (!window.confirm("টাকা: " + AJ.money(c.amount) + "\nTrxID: " + c.trx + "\n\nতথ্য ঠিক আছে? জমা দেওয়ার পরে বদলানো যাবে না।")) return;
        btn.disabled = true;
        db.collection("bkash").doc(c.trx).set(B.claimData(pid, p, AJ.me, AJ.profile, c)).then(function () {
          btn.disabled = false; amt.value = ""; trx.value = ""; sender.value = "";
          AJ.setMsg(msg, "তথ্য জমা হয়েছে। অফিস মিলিয়ে দেখে গ্রহণ করলে রিসিট তৈরি হবে। এখন অবস্থা: অপেক্ষায়।", true);
          if (AJ.log) AJ.log("bkash-claim", pid, c.trx + " " + c.amount);
          loadClaims();
        }).catch(function (err) {
          btn.disabled = false;
          AJ.setMsg(msg, err && err.code === "permission-denied"
            ? "জমা দেওয়া যায়নি। এই TrxID আগেই জমা দেওয়া হয়ে থাকতে পারে। TrxID আবার মিলিয়ে দেখুন, না হলে অফিসে কল করুন: " + AJ.OFFICE
            : AJ.errText(err), false);
        });
      });
      box.appendChild(h("div", { class: "two" }, h("label", {}, "কত টাকা পাঠিয়েছেন *", amt), h("label", {}, "TrxID *", trx)));
      box.appendChild(h("div", { class: "two" }, h("label", {}, "যে বিকাশ নম্বর থেকে পাঠিয়েছেন", sender), h("label", {}, "পাঠানোর তারিখ *", date)));
      box.appendChild(btn); box.appendChild(msg);
      box.appendChild(h("p", { class: "small", text: "এখানে তথ্য জমা দিলেই টাকা জমা ধরা হয় না। অফিস যাচাই করে গ্রহণ করার পরে উপরের \"জমা দিয়েছেন\" ও \"বাকি\" অঙ্ক বদলাবে। ইন্টারনেট ছাড়া এই ফর্ম কাজ করে না।" }));
      box.appendChild(h("h3", { class: "sub", text: "আপনার জমা দেওয়া বিকাশ পেমেন্ট" }));
      box.appendChild(listEl);
      loadClaims();
    }
    // সেটিংস পড়া না গেলে (নিয়ম এখনো চালু হয়নি বা বন্ধ) বাক্সটি দেখানোই হয় না
    db.collection("site").doc("bkash").get().then(function (snap) {
      var set = settings(snap);
      if (!set.enabled) { box.classList.add("hidden"); return null; }
      return db.collection("patients").doc(pid).collection("private").doc("billSummary").get()
        .then(function (s) { return s.exists ? Number(s.data().due) : null; }, function () { return null; })
        .then(function (due) { build(set, (due === null || !isFinite(due)) ? null : due); });
    }).catch(function () { box.classList.add("hidden"); });
    return box;
  };

  // ================= অ্যাডমিন =================
  var A = window.AJA;
  if (!A || !document.getElementById("tabs")) return;
  var $ = AJ.$;
  // ট্যাব ও তার অংশ এই ফাইল নিজেই বসায় (admin.js ট্যাবের বোতামগুলো পরে বাঁধে)
  (function mount() {
    var tabs = $("tabs"), after = tabs.querySelector("[data-tab=patients]");
    var tab = h("button", { class: "tab", type: "button", "data-tab": "bkash" }, "বিকাশ পেমেন্ট যাচাই ", h("span", { class: "count", id: "bkashCount" }));
    tabs.insertBefore(tab, after ? after.nextSibling : null);
    var sec = h("section", { id: "tab-bkash", class: "hidden" },
      h("div", { class: "sec-title" }, h("h2", { text: "বিকাশ পেমেন্ট যাচাই" }),
        h("button", { class: "btn btn-soft btn-sm", type: "button", id: "bkashAllBtn", text: "আগের সব দাবি দেখুন" })),
      h("div", { class: "warn-box", id: "bkashWarn", text: B.WARN }),
      h("div", { class: "info-box", text: "অভিভাবক বিকাশে টাকা পাঠিয়ে TrxID জমা দিলে এখানে আসে। \"গ্রহণ করুন\" চাপলে ওই রোগীর খাতায় বিকাশ মাধ্যমে টাকা জমা হয় ও রিসিট তৈরি হয়। \"বাতিল করুন\" চাপলে কিছুই জমা হয় না; অভিভাবক কারণটি দেখতে পান।" }),
      h("div", { class: "list", id: "bkashList" }, h("div", { class: "loading", text: "লোড হচ্ছে…" })),
      h("div", { class: "list", id: "bkashOld" }),
      h("div", { class: "sec-title", style: "margin-top:22px" }, h("h2", { text: "বিকাশ সেটিংস" })),
      h("div", { class: "f card", id: "bkashSetForm" },
        h("label", { class: "check" }, h("input", { type: "checkbox", id: "bkashOn" }), " অভিভাবকের পাতায় বিকাশ পেমেন্ট দেখানো চালু"),
        h("div", { class: "two" },
          h("label", {}, "বিকাশ নম্বর", h("input", { type: "tel", id: "bkashNumber", maxlength: "11", placeholder: B.DEFAULT.number })),
          h("label", {}, "অ্যাকাউন্টের ধরন", h("input", { type: "text", id: "bkashType", maxlength: "30", placeholder: B.DEFAULT.type }))),
        h("button", { class: "btn btn-main btn-block", type: "button", id: "bkashSetBtn", text: "বিকাশ সেটিংস সংরক্ষণ করুন" }),
        h("p", { class: "msg", id: "bkashSetMsg" }),
        h("p", { class: "small", text: "এটি শুধু \"Send Money\" (পার্সোনাল নম্বর)। সাইট বিকাশের সাথে যুক্ত নয়; টাকা এসেছে কি না আপনাকেই নিজের বিকাশ অ্যাপে দেখে নিতে হবে।" })));
    var main = document.querySelector("main");
    var ref = $("tab-patients");
    main.insertBefore(sec, ref ? ref.nextSibling : null);
    var dash = $("tab-dashboard"), stats = $("dashStats");
    if (dash) {
      var note = h("button", { class: "warn-box hidden", type: "button", id: "bkashDash", style: "display:block;width:100%;text-align:left;border:0;cursor:pointer;font:inherit" });
      dash.insertBefore(note, stats || dash.firstChild);
    }
  })();

  var db, me, pending = [];
  A.ready.push(function () {
    db = A.db; me = A.me;
    $("bkashDash").addEventListener("click", function () { A.showTab("bkash"); });
    $("bkashAllBtn").addEventListener("click", loadOld);
    initSettings();
    // অপেক্ষমাণ দাবি সরাসরি শোনা হয় (এক ঘরের শর্ত, আলাদা ইনডেক্স লাগে না)
    db.collection("bkash").where("status", "==", "pending").onSnapshot(function (snap) {
      pending = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      pending.sort(function (a, b) { return ms(a) - ms(b); });
      render();
    }, function (err) { AJ.clear($("bkashList")).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
    // রোগী মুছলে তার বিকাশ দাবিগুলোও মোছা হয়
    (A.deleteHooks = A.deleteHooks || []).push(function (patient) {
      return db.collection("bkash").where("patientId", "==", patient.id).get().then(function (snap) {
        if (snap.empty) return null;
        var b = db.batch();
        snap.docs.slice(0, 400).forEach(function (d) { b.delete(d.ref); });
        return b.commit();
      });
    });
  });
  function render() {
    var n = pending.length, list = AJ.clear($("bkashList"));
    $("bkashCount").textContent = n ? AJ.bn(n) : "";
    var dash = $("bkashDash");
    dash.classList.toggle("hidden", !n);
    dash.textContent = n ? "বিকাশ পেমেন্ট যাচাইয়ের অপেক্ষায়: " + AJ.bn(n) + "টি। দেখতে এখানে চাপুন।" : "";
    if (!n) { list.appendChild(h("div", { class: "empty", text: "যাচাইয়ের অপেক্ষায় কোনো বিকাশ পেমেন্ট নেই।" })); return; }
    pending.forEach(function (c) { list.appendChild(claimCard(c, actions(c), true)); });
  }
  function actions(c) {
    var msg = h("p", { class: "msg err" });
    var ok = h("button", { class: "btn btn-main btn-sm", type: "button", text: "গ্রহণ করুন" });
    var no = h("button", { class: "btn btn-danger btn-sm", type: "button", text: "বাতিল করুন" });
    function busy(b) { ok.disabled = b; no.disabled = b; }
    ok.addEventListener("click", function () {
      msg.textContent = "";
      if (offline()) { msg.textContent = "ইন্টারনেট নেই। রিসিট নম্বর বসাতে ইন্টারনেট লাগে; সংযোগ ফিরলে আবার চাপুন।"; return; }
      if (!A.patientById(c.patientId)) { msg.textContent = "এই রোগী আর তালিকায় নেই। দাবিটি বাতিল করুন।"; return; }
      if (!A.takePayment) { msg.textContent = "পাতাটি আবার খুলে (রিফ্রেশ করে) চেষ্টা করুন।"; return; }
      if (!window.confirm(B.WARN + "\n\nরোগী: " + (c.patientLabel || "") + "\nটাকা: " + AJ.money(c.amount) + "\nTrxID: " + c.trxId +
        "\n\nনিজের বিকাশে এই টাকা এসেছে দেখে নিয়েছেন? গ্রহণ করলে রিসিট তৈরি হবে।")) return;
      busy(true);
      A.takePayment(c.patientId, {
        amount: Number(c.amount), date: c.payDate || today(), method: "bkash",
        note: ("বিকাশ TrxID " + c.trxId + (c.sender ? " · প্রেরক " + c.sender : "")).slice(0, 200)
      }, db.collection("bkash").doc(c.id)).then(function (no2) {
        AJ.toast("গ্রহণ করা হয়েছে। রিসিট: " + no2);
        if (AJ.log) AJ.log("bkash-accept", c.patientId, c.trxId + " " + c.amount + " " + no2);
      }).catch(function (err) {
        busy(false);
        msg.textContent = err && err.code === "aj/claim-done" ? "এই দাবিটি আগেই নিষ্পত্তি করা হয়েছে; নতুন করে কিছু জমা হয়নি।" : AJ.errText(err);
      });
    });
    no.addEventListener("click", function () {
      msg.textContent = "";
      var reason = window.prompt("বাতিলের কারণ লিখুন (অভিভাবক এটি দেখবেন), যেমন: এই TrxID-তে টাকা পাওয়া যায়নি", "এই TrxID-তে টাকা পাওয়া যায়নি");
      if (reason === null) return;
      busy(true);
      db.collection("bkash").doc(c.id).update({ status: "rejected", reason: String(reason).trim().slice(0, 200), decidedAt: AJ.now(), decidedBy: me.uid })
        .then(function () { AJ.toast("দাবিটি বাতিল করা হয়েছে।"); if (AJ.log) AJ.log("bkash-reject", c.patientId, c.trxId + " " + c.amount); })
        .catch(function (err) { busy(false); msg.textContent = AJ.errText(err); });
    });
    return h("div", {}, h("div", { class: "card-actions" }, ok, no), msg);
  }
  function loadOld() {
    var list = AJ.clear($("bkashOld")), btn = $("bkashAllBtn");
    list.appendChild(h("div", { class: "loading", text: "লোড হচ্ছে…" })); btn.disabled = true;
    db.collection("bkash").orderBy("createdAt", "desc").limit(100).get().then(function (snap) {
      AJ.clear(list);
      var rows = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; }).filter(function (c) { return c.status !== "pending"; });
      list.appendChild(h("h3", { class: "sub", text: "নিষ্পত্তি হওয়া দাবি (সর্বশেষ)" }));
      if (!rows.length) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো দাবি গ্রহণ বা বাতিল করা হয়নি।" })); return; }
      rows.forEach(function (c) {
        var del = h("button", { class: "btn btn-danger btn-sm", type: "button", text: "তালিকা থেকে মুছুন", onclick: function () {
          if (!window.confirm("TrxID " + c.trxId + " এর দাবিটি তালিকা থেকে মুছবেন? (জমা হওয়া টাকা বা রিসিট এতে বদলায় না; মুছলে এই TrxID আবার জমা দেওয়া যাবে।)")) return;
          db.collection("bkash").doc(c.id).delete().then(function () { AJ.toast("মুছে ফেলা হয়েছে।"); if (AJ.log) AJ.log("bkash-delete", c.patientId, c.trxId); loadOld(); })
            .catch(function (err) { AJ.toast(AJ.errText(err), true); });
        } });
        list.appendChild(claimCard(c, h("div", { class: "card-actions" }, del), true));
      });
    }).catch(function (err) { AJ.clear(list).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); })
      .then(function () { btn.disabled = false; });
  }
  function initSettings() {
    var on = $("bkashOn"), num = $("bkashNumber"), type = $("bkashType"), btn = $("bkashSetBtn"), msg = $("bkashSetMsg");
    db.collection("site").doc("bkash").get().then(function (snap) {
      var s = settings(snap);
      on.checked = s.enabled; num.value = s.number; type.value = s.type;
      if (!snap.exists) AJ.setMsg(msg, "এখনো সংরক্ষণ করা হয়নি; আপাতত নম্বর " + B.DEFAULT.number + " (" + B.DEFAULT.type + ") দিয়ে চালু ধরা হচ্ছে।", true);
    }).catch(function (err) { AJ.setMsg(msg, AJ.errText(err), false); });
    btn.addEventListener("click", function () {
      var n = B.cleanPhone(num.value);
      if (!B.phoneOk(n)) { AJ.setMsg(msg, "বিকাশ নম্বরটি ঠিক নয় (যেমন 017XXXXXXXX)।", false); return; }
      btn.disabled = true;
      db.collection("site").doc("bkash").set({ enabled: !!on.checked, number: n, type: (type.value.trim() || B.DEFAULT.type).slice(0, 30), updatedAt: AJ.now(), updatedBy: me.uid })
        .then(function () { num.value = n; AJ.setMsg(msg, "বিকাশ সেটিংস সংরক্ষণ হয়েছে।", true); if (AJ.log) AJ.log("bkash-settings", "", n + (on.checked ? " চালু" : " বন্ধ")); })
        .catch(function (err) { AJ.setMsg(msg, AJ.errText(err), false); })
        .then(function () { btn.disabled = false; });
    });
  }
  // ব্যাকআপে নতুন সংগ্রহ (admin4.js এই তালিকা পড়ে)
  var BK = (window.AJ_BACKUP = window.AJ_BACKUP || { top: [], site: [], sub: [] });
  if (BK.top.indexOf("bkash") === -1) BK.top.push("bkash");
  if (BK.site.indexOf("bkash") === -1) BK.site.push("bkash");
})();
