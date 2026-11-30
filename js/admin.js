/* অ্যাডমিন প্যানেল: বুকিং, রোগী, ভিজিট, সেবার রেকর্ড, ব্যবহারকারী ও আবেদন, টিম, নোটিশ */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$;
  var db, me, profile;
  var FV = null;

  var S = {
    bookings: [], patients: [], users: [], team: {}, contacts: {}, visits: [], visitsLoaded: false, visitsNurse: "",
    bookingFilter: "new", patientFilter: "active", patientSearch: ""
  };
  // বুকিংয়ের অবস্থা। একই মান tracking/{বুকিং নম্বর}-এও লেখা হয়, যেটি গ্রাহক track.html-এ দেখেন।
  var BOOKING_STATUS = { "new": "নতুন", contacted: "যোগাযোগ করা হয়েছে", confirmed: "নিশ্চিত", ongoing: "সেবা চলছে", done: "সম্পন্ন", cancelled: "বাতিল" };
  var TRACK_ID = /^AJ-[0-9]{6}-[A-Z0-9]{5}$/;
  var PACKAGES = ["রেস্ট পেশেন্ট কেয়ার", "ডেইলি মেডিসিন", "ইনজেকশন সেবা", "পার্সোনাল হাইজিন"];
  var DURATIONS = ["৬ ঘণ্টা", "১২ ঘণ্টা", "২৪ ঘণ্টা", "মাসিক"];

  AJ.guard("admin", function (user, p) {
    me = user; profile = p; db = AJ.db; FV = firebase.firestore.FieldValue;
    bindTabs();
    listen();
    initNotice();
    $("newPatientBtn").addEventListener("click", function () { patientSheet(null, null); });
    $("newUserBtn").addEventListener("click", function () { newUserSheet(); });
    $("patientSearch").addEventListener("input", function () { S.patientSearch = this.value.trim().toLowerCase(); renderPatients(); });
    $("visitsReload").addEventListener("click", function () { loadVisits(); });
    $("visitsNurse").addEventListener("change", function () { S.visitsNurse = this.value; renderVisits(); });
    var tb = $("trackBackfillBtn");
    if (tb) tb.addEventListener("click", function () { trackBackfill(tb, $("trackBackfillMsg")); });
  });

  // ---------- ট্যাব ----------
  // অন্য ফাইল (admin2.js) এখান থেকে অবস্থা ও সহায়ক ফাংশন পায়
  var AJA = (window.AJA = { S: S, PACKAGES: PACKAGES, tabHooks: {}, dataHooks: [], patientExtras: null, ready: [] });
  function fire() { AJA.dataHooks.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); }
  function showTab(name) {
    document.querySelectorAll("#tabs .tab").forEach(function (x) { x.classList.toggle("active", x.dataset.tab === name); });
    document.querySelectorAll("main > section[id^='tab-']").forEach(function (sec) { sec.classList.toggle("hidden", sec.id !== "tab-" + name); });
    if (name === "visits" && !S.visitsLoaded) loadVisits();
    if (AJA.tabHooks[name]) AJA.tabHooks[name]();
  }
  function bindTabs() {
    document.querySelectorAll("#tabs .tab").forEach(function (t) {
      t.addEventListener("click", function () { showTab(t.dataset.tab); });
    });
    AJA.showTab = showTab; AJA.db = db; AJA.me = me; AJA.profile = profile; AJA.FV = FV;
    AJA.userById = userById; AJA.patientById = patientById; AJA.patientSheet = patientSheet;
    AJA.BOOKING_STATUS = BOOKING_STATUS;
    AJA.label = function (p) { return (p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : ""); };
    AJA.ready.forEach(function (f) { f(); });
  }

  // রোগীর গোপন নম্বর (private/contact) অ্যাডমিনের জন্য আলাদা করে আনা হয়; খোঁজা ও তালিকায় লাগে
  var contactAsked = {};
  function loadContacts() {
    S.patients.forEach(function (p) {
      if (contactAsked[p.id]) return;
      contactAsked[p.id] = true;
      db.collection("patients").doc(p.id).collection("private").doc("contact").get().then(function (snap) {
        S.contacts[p.id] = snap.exists ? (snap.data().phone || "") : "";
        renderPatients();
      }).catch(function () { delete contactAsked[p.id]; });
    });
  }
  // পুরোনো ডকুমেন্টে নম্বর থাকলে সেটিই (সরিয়ে নেওয়ার আগ পর্যন্ত), নইলে গোপন অংশের নম্বর
  function phoneOf(p) { return S.contacts[p.id] || p.phone || ""; }
  AJA.phoneOf = phoneOf;

  // ================= হোয়াটসঅ্যাপে "সেবা সম্পন্ন" জানানো (শুধু অ্যাডমিন প্যানেল) =================
  // এই কোড শুধু admin.js-এ আছে; নার্স বা অভিভাবকের পাতায় এই ফাইল লোড হয় না, আর নম্বর পড়ার নিয়মও বদলায়নি।
  // কিছুই নিজে থেকে যায় না: বোতাম চাপলে অ্যাডমিনের নিজের হোয়াটসঅ্যাপ তৈরি বার্তাসহ খোলে, পাঠানো তিনিই চাপেন।
  // বাংলাদেশি মোবাইল নম্বরকে wa.me-র উপযোগী (8801XXXXXXXXX) করে; ঠিক না হলে খালি
  function waNumber(raw) {
    var d = AJ.asciiDigits(raw).replace(/[^0-9]/g, "");
    if (d.indexOf("00880") === 0) d = d.slice(2);
    if (/^01[3-9][0-9]{8}$/.test(d)) d = "88" + d;
    else if (/^1[3-9][0-9]{8}$/.test(d)) d = "880" + d;
    return /^8801[3-9][0-9]{8}$/.test(d) ? d : "";
  }
  // বার্তায় শুধু তারিখ, রোগীর নাম ও আইডি, সেবার নাম, নার্সের নাম। ওষুধ, রোগ, রক্তচাপ বা নোট কখনো নয়।
  function waMessage(v, p) {
    v = v || {}; p = p || {};
    var when = AJ.toDate(v.visitAt) ? AJ.fmt(v.visitAt) : "";
    var name = String(p.name || "").trim(), no = String(p.patientNo || "").trim();
    var service = String(v.service || "").replace(/\s+/g, " ").trim();
    if (service.length > 100) service = service.slice(0, 100) + "…";
    var nurse = String(v.nurseName || "").trim();
    var who = name ? "রোগী " + name + (no ? " (" + no + ")" : "") + "-এর" : (no ? "রোগী (" + no + ")-এর" : "রোগীর");
    return "আমার যত্ন নার্সিং হোম সার্ভিস: " + (when ? when + " তারিখে " : "") + who + " " +
      (service ? service + " সেবা" : "সেবা") + " সম্পন্ন হয়েছে।" + (nurse ? " নার্স: " + nurse + "।" : "") +
      " যেকোনো প্রয়োজনে কল করুন: 01772846012";
  }
  function waUrl(number, text) { return "https://wa.me/" + number + "?text=" + encodeURIComponent(text); }
  // p = রোগী, v = ভিজিট, ref = ভিজিটের ডকুমেন্ট (থাকলে "জানানো হয়েছে" চিহ্ন রাখা হয়; ভিজিট বদলানোর অনুমতি আগে থেকেই শুধু অ্যাডমিনের)
  function waNotify(v, p, ref, mark) {
    if (!p) { AJ.toast("রোগীর তথ্য পাওয়া যায়নি।", true); return false; }
    var raw = phoneOf(p) || p.guardianPhone || "";
    if (!raw && S.contacts[p.id] === undefined) {
      loadContacts();
      AJ.toast("নম্বর লোড হচ্ছে। একটু পরে আবার চাপুন।", true);
      return false;
    }
    var num = waNumber(raw);
    if (!num) {
      AJ.toast(raw
        ? "অভিভাবকের মোবাইল নম্বরটি সঠিক নয়। রোগীর তথ্যে গিয়ে নম্বরটি ঠিক করুন (যেমন 017XXXXXXXX)।"
        : "এই রোগীর অভিভাবকের মোবাইল নম্বর নেই। রোগীর তথ্যে গিয়ে নম্বর যোগ করুন।", true);
      return false;
    }
    window.open(waUrl(num, waMessage(v, p)), "_blank", "noopener");
    if (ref && typeof ref.update === "function") {
      ref.update({ notifiedAt: AJ.now(), notifiedBy: me.uid }).then(function () {
        if (mark) mark(new Date());
        if (AJ.log) AJ.log("wa-notify", p.id, String(v.service || "").slice(0, 100));
      }).catch(function () { /* চিহ্ন রাখা না গেলেও হোয়াটসঅ্যাপ খোলা হয়েছে */ });
    }
    return true;
  }
  function waButton(v, p, ref) {
    var badge = h("span", { class: "badge confirmed", title: "হোয়াটসঅ্যাপ খোলা হয়েছিল; পাঠানো হয়েছে কি না হোয়াটসঅ্যাপে দেখুন" });
    function mark(ts) { badge.textContent = "জানানো হয়েছে" + (ts ? " · " + AJ.fmt(ts) : ""); badge.classList.remove("hidden"); }
    if (v.notifiedAt) mark(v.notifiedAt); else badge.classList.add("hidden");
    return [
      h("button", { class: "btn btn-soft btn-sm wa-btn", type: "button", text: "হোয়াটসঅ্যাপে জানান", onclick: function () { waNotify(v, p, ref, mark); } }),
      badge];
  }
  AJA.waNumber = waNumber; AJA.waMessage = waMessage; AJA.waUrl = waUrl; AJA.waNotify = waNotify;

  function listen() {
    db.collection("bookings").orderBy("createdAt", "desc").limit(300).onSnapshot(function (snap) {
      S.bookings = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      fire();
      renderBookings();
    }, function (err) { showListError("bookingList", err); });

    db.collection("patients").onSnapshot(function (snap) {
      S.patients = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      S.patients.sort(function (a, b) { return String(a.name || "").localeCompare(String(b.name || ""), "bn"); });
      loadContacts(); fire();
      renderPatients(); renderUsers();
    }, function (err) { showListError("patientList", err); });

    db.collection("users").onSnapshot(function (snap) {
      var all = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      // মুছে ফেলা অ্যাকাউন্ট (status: "deleted") তালিকা, গণনা বা রোগীর সংযোগে আসে না; শুধু একই ইমেইলে আবার খোলার সময় কাজে লাগে
      S.deletedUsers = all.filter(function (u) { return u.status === "deleted"; });
      S.users = all.filter(function (u) { return u.status !== "deleted"; });
      S.users.sort(function (a, b) { return String(a.name || "").localeCompare(String(b.name || ""), "bn"); });
      fire();
      renderUsers(); renderPatients();
    }, function (err) { showListError("userList", err); });

    // ওয়েবসাইটের টিমে কারা আছে (নার্সের অ্যাকাউন্টে টিক দেখানোর জন্য)
    db.collection("team").onSnapshot(function (snap) {
      var m = {};
      snap.docs.forEach(function (d) { m[d.id] = true; });
      S.team = m;
      renderUsers();
    }, function () { /* টিম পড়া না গেলে বাকি সব চলবে */ });
  }
  function showListError(id, err) {
    var el = AJ.clear($(id));
    el.appendChild(h("div", { class: "warn-box", text: AJ.errText(err) }));
  }
  function chips(container, options, current, onPick) {
    AJ.clear(container);
    options.forEach(function (o) {
      container.appendChild(h("button", {
        class: "chip" + (o.key === current ? " active" : ""), type: "button",
        text: o.label, onclick: function () { onPick(o.key); }
      }));
    });
  }
  function userById(id) { for (var i = 0; i < S.users.length; i++) if (S.users[i].id === id) return S.users[i]; return null; }
  function patientById(id) { for (var i = 0; i < S.patients.length; i++) if (S.patients[i].id === id) return S.patients[i]; return null; }

  // ================= বুকিং =================
  function renderBookings() {
    var counts = { all: S.bookings.length };
    Object.keys(BOOKING_STATUS).forEach(function (k) { counts[k] = 0; });
    S.bookings.forEach(function (b) { if (counts[b.status] !== undefined) counts[b.status]++; });
    $("newCount").textContent = counts["new"] ? "(" + AJ.bn(counts["new"]) + ")" : "";
    var opts = [{ key: "all", label: "সব (" + AJ.bn(counts.all) + ")" }];
    Object.keys(BOOKING_STATUS).forEach(function (k) {
      opts.push({ key: k, label: BOOKING_STATUS[k] + " (" + AJ.bn(counts[k]) + ")" });
    });
    chips($("bookingChips"), opts, S.bookingFilter, function (k) { S.bookingFilter = k; renderBookings(); });

    var list = AJ.clear($("bookingList"));
    var rows = S.bookings.filter(function (b) { return S.bookingFilter === "all" || b.status === S.bookingFilter; });
    if (!rows.length) { list.appendChild(h("div", { class: "empty", text: "এই তালিকায় কোনো বুকিং নেই।" })); return; }
    rows.forEach(function (b) { list.appendChild(bookingCard(b)); });
  }

  function bookingCard(b) {
    var st = BOOKING_STATUS[b.status] ? b.status : "new";
    var sel = h("select", { "aria-label": "অবস্থা বদলান", style: "width:auto;flex:1 1 130px" });
    Object.keys(BOOKING_STATUS).forEach(function (k) {
      var o = h("option", { value: k, text: BOOKING_STATUS[k] });
      if (k === st) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener("change", function () {
      var next = sel.value;
      sel.disabled = true;
      // বুকিং ও গ্রাহকের ট্র্যাকিং একসাথে বদলায় (ট্র্যাকিংয়ে শুধু অবস্থা যায়, ব্যক্তিগত তথ্য নয়)
      var batch = db.batch();
      batch.update(db.collection("bookings").doc(b.id), { status: next, updatedAt: AJ.now(), updatedBy: me.uid });
      if (TRACK_ID.test(b.id)) batch.set(db.collection("tracking").doc(b.id), { status: next, updatedAt: AJ.now() }, { merge: true });
      batch.commit()
        .then(function () { AJ.toast("বুকিংয়ের অবস্থা: " + BOOKING_STATUS[next]); if (AJ.log) AJ.log("booking-status", "", b.id + " " + next); })
        .catch(function (err) { sel.value = st; AJ.toast(AJ.errText(err), true); })
        .then(function () { sel.disabled = false; });
    });
    // বুকিংয়ের সাথে দেওয়া বাড়ির লোকেশন (থাকলে): শুধু অ্যাডমিন দেখেন
    var bLoc = (window.AJLOC && window.AJLOC.valid(b.loc)) ? window.AJLOC.clean(b.loc) : null;
    return h("article", { class: "card st-" + st },
      h("div", { class: "card-top" },
        h("strong", { text: b.bookingNo || b.id }),
        h("span", { class: "badge " + st, text: BOOKING_STATUS[st] })),
      h("h4", { text: AJ.val(b.name) }),
      AJ.row("মোবাইল", b.phone, AJ.telHref(b.phone)),
      AJ.row("ঠিকানা", b.address),
      bLoc ? AJ.row("লোকেশন", "দেওয়া আছে" + (bLoc.acc !== undefined ? " (আনুমানিক " + AJ.bn(bLoc.acc) + " মিটার)" : "")) : null,
      AJ.row("প্যাকেজ", [b.package, b.duration].filter(Boolean).join(" · ")),
      b.message ? AJ.row("অতিরিক্ত", b.message) : null,
      AJ.row("সময়", AJ.fmt(b.createdAt)),
      h("div", { class: "card-actions" },
        sel,
        bLoc ? window.AJLOC.mapLink(bLoc, "ম্যাপে দেখুন", "btn btn-soft btn-sm map-btn") : null,
        h("button", { class: "btn btn-soft btn-sm", type: "button", text: "রোগী হিসেবে যোগ করুন",
          onclick: function () { patientSheet(null, b); } }),
        TRACK_ID.test(b.id) ? h("button", { class: "btn btn-soft btn-sm track-note-btn", type: "button", text: "গ্রাহকের জন্য বার্তা",
          onclick: function () { trackNote(b); } }) : null,
        h("button", { class: "btn btn-danger btn-sm", type: "button", text: "মুছুন",
          onclick: function () {
            if (!window.confirm("বুকিং " + (b.bookingNo || b.id) + " স্থায়ীভাবে মুছে ফেলবেন?")) return;
            var batch = db.batch();
            batch.delete(db.collection("bookings").doc(b.id));
            if (TRACK_ID.test(b.id)) batch.delete(db.collection("tracking").doc(b.id));
            batch.commit()
              .then(function () { AJ.toast("বুকিং মুছে ফেলা হয়েছে।"); if (AJ.log) AJ.log("booking-delete", "", b.id); })
              .catch(function (err) { AJ.toast(AJ.errText(err), true); });
          } })));
  }

  // গ্রাহক track.html-এ যে ছোট বার্তাটি দেখেন (ঐচ্ছিক, সর্বোচ্চ ২০০ অক্ষর)। ব্যক্তিগত তথ্য লিখবেন না।
  function trackNote(b) {
    var st = BOOKING_STATUS[b.status] ? b.status : "new";
    var ref = db.collection("tracking").doc(b.id);
    ref.get().then(function (snap) {
      var cur = snap.exists && typeof snap.data().note === "string" ? snap.data().note : "";
      var text = window.prompt("বুকিং " + b.id + ": গ্রাহক ট্র্যাকিং পাতায় এই বার্তাটি দেখবেন (সর্বোচ্চ ২০০ অক্ষর)।\nযে কেউ বুকিং নম্বর জানলে এটি পড়তে পারে, তাই নাম, রোগ বা ঠিকানা লিখবেন না।\nখালি রাখলে বার্তা মুছে যাবে।", cur);
      if (text === null) return null;
      text = String(text).trim().slice(0, 200);
      return ref.set({ status: st, updatedAt: AJ.now(), note: text }).then(function () {
        AJ.toast(text ? "বার্তা সংরক্ষণ হয়েছে।" : "বার্তা মুছে ফেলা হয়েছে।");
        if (AJ.log) AJ.log("booking-note", "", b.id);
      });
    }).catch(function (err) { AJ.toast(AJ.errText(err), true); });
  }
  // পুরোনো বুকিংয়ের ট্র্যাকিং তৈরি ও মিলিয়ে নেওয়া: যে বুকিংয়ের ট্র্যাকিং নেই বা অবস্থা মিলছে না, সেটি ঠিক করে। বার্তা অক্ষত থাকে।
  function trackBackfill(btn, msg) {
    btn.disabled = true; msg.className = "msg"; msg.textContent = "মিলিয়ে দেখা হচ্ছে…";
    Promise.all([db.collection("bookings").get(), db.collection("tracking").get()]).then(function (r) {
      var have = {};
      r[1].docs.forEach(function (d) { have[d.id] = d.data(); });
      var todo = [];
      r[0].docs.forEach(function (d) {
        if (!TRACK_ID.test(d.id)) return;
        var st = BOOKING_STATUS[d.data().status] ? d.data().status : "new";
        if (!have[d.id] || have[d.id].status !== st) todo.push({ id: d.id, status: st });
      });
      function step() {
        var part = todo.splice(0, 400);
        if (!part.length) return Promise.resolve();
        var batch = db.batch();
        part.forEach(function (t) { batch.set(db.collection("tracking").doc(t.id), { status: t.status, updatedAt: AJ.now() }, { merge: true }); });
        return batch.commit().then(step);
      }
      var n = todo.length;
      return step().then(function () {
        msg.className = "msg ok";
        msg.textContent = n ? AJ.bn(n) + " টি বুকিংয়ের ট্র্যাকিং তৈরি বা ঠিক করা হয়েছে।" : "সব বুকিংয়ের ট্র্যাকিং আগে থেকেই ঠিক আছে।";
        if (AJ.log) AJ.log("track-backfill", "", String(n));
      });
    }).catch(function (err) { msg.className = "msg err"; msg.textContent = AJ.errText(err); })
      .then(function () { btn.disabled = false; });
  }

  // ================= রোগী =================
  function renderPatients() {
    var counts = { all: S.patients.length, active: 0, closed: 0 };
    S.patients.forEach(function (p) { counts[p.status === "closed" ? "closed" : "active"]++; });
    chips($("patientChips"), [
      { key: "active", label: "চলমান (" + AJ.bn(counts.active) + ")" },
      { key: "closed", label: "সমাপ্ত (" + AJ.bn(counts.closed) + ")" },
      { key: "all", label: "সব (" + AJ.bn(counts.all) + ")" }
    ], S.patientFilter, function (k) { S.patientFilter = k; renderPatients(); });

    var q = S.patientSearch, qd = AJ.asciiDigits(q);
    var rows = S.patients.filter(function (p) {
      var st = p.status === "closed" ? "closed" : "active";
      if (S.patientFilter !== "all" && st !== S.patientFilter) return false;
      if (!q) return true;
      return String(p.name || "").toLowerCase().indexOf(q) !== -1 ||
        String(p.patientNo || "").toLowerCase().indexOf(qd.toLowerCase()) !== -1 ||
        (qd.length > 0 && AJ.asciiDigits(phoneOf(p)).indexOf(qd) !== -1);
    });
    var list = AJ.clear($("patientList"));
    if (!rows.length) { list.appendChild(h("div", { class: "empty", text: "কোনো রোগী পাওয়া যায়নি।" })); return; }
    rows.forEach(function (p) {
      var st = p.status === "closed" ? "closed" : "active";
      var nurses = (p.nurseIds || []).map(function (id) { var u = userById(id); return u ? u.name : null; }).filter(Boolean);
      list.appendChild(h("article", { class: "card clickable st-" + st, tabindex: "0", role: "button",
        onclick: function () { patientSheet(p, null); },
        onkeydown: function (e) { if (e.key === "Enter") patientSheet(p, null); } },
        h("div", { class: "card-top" },
          h("h4", { text: AJ.val(p.name) }),
          h("span", { class: "badge " + st, text: AJ.PATIENT_STATUS[st] })),
        AJ.row("রোগীর আইডি", p.patientNo || "সংরক্ষণ করলে বসবে"),
        AJ.row("মোবাইল", phoneOf(p)),
        p.phone ? h("div", { class: "small", style: "color:#b45309", text: "নম্বরটি এখনো নার্সদের থেকে লুকানো হয়নি।" }) : null,
        AJ.row("ঠিকানা", p.address),
        AJ.row("নার্স", nurses.length ? nurses.join(", ") : "এখনো দেওয়া হয়নি"),
        AJ.row("পরিবারের লগইন", AJ.bn((p.familyIds || []).length) + " টি")));
    });
  }

  function selectOf(options, current, allowEmpty) {
    var s = h("select", {});
    if (allowEmpty) s.appendChild(h("option", { value: "", text: "নির্বাচন করুন" }));
    var found = false;
    options.forEach(function (o) {
      var el = h("option", { value: o, text: o });
      if (o === current) { el.selected = true; found = true; }
      s.appendChild(el);
    });
    if (current && !found) { var extra = h("option", { value: current, text: current }); extra.selected = true; s.appendChild(extra); }
    return s;
  }
  function checkList(users, selectedIds, emptyText) {
    var box = h("div", { class: "checks" });
    var inputs = [];
    if (!users.length) box.appendChild(h("div", { class: "small muted", style: "padding:8px 0", text: emptyText }));
    users.forEach(function (u) {
      var cb = h("input", { type: "checkbox", value: u.id });
      cb.checked = selectedIds.indexOf(u.id) !== -1;
      inputs.push(cb);
      box.appendChild(h("label", { class: "check" }, cb,
        (u.name || u.email || "") + (u.active === true ? "" : " (বন্ধ)")));
    });
    return { el: box, values: function () { return inputs.filter(function (i) { return i.checked; }).map(function (i) { return i.value; }); } };
  }

  // রোগী যোগ/সম্পাদনা + নার্স বরাদ্দ + ভিজিট ইতিহাস
  // রোগীর আইডি: AJ-0001, AJ-0002 ... (সবচেয়ে বড় নম্বরের পরেরটি)
  function nextPatientNo() {
    var max = 0;
    S.patients.forEach(function (x) {
      var m = /^AJ-(\d+)$/.exec(String(x.patientNo || ""));
      if (m) { var n = parseInt(m[1], 10); if (n > max) max = n; }
    });
    var t = String(max + 1);
    while (t.length < 4) t = "0" + t;
    return "AJ-" + t;
  }

  function patientSheet(patient, fromBooking) {
    var isNew = !patient;
    var p = patient || {};
    if (isNew && fromBooking) {
      p = { name: "", guardianName: fromBooking.name || "", phone: fromBooking.phone || "", address: fromBooking.address || "",
        package: fromBooking.package || "", duration: fromBooking.duration || "", condition: fromBooking.message || "",
        bookingNo: fromBooking.bookingNo || fromBooking.id || "", loc: fromBooking.loc || null };
    }
    // বাড়ির লোকেশনের ঘর (js/loc.js থাকলে): বুকিং থেকে, হাতে লিখে, এই ডিভাইস থেকে, বা মুছে
    var locField = window.AJLOC ? window.AJLOC.adminField(p, S.bookings) : null;
    var f = {
      name: h("input", { type: "text", required: true, maxlength: "80", value: p.name || "" }),
      age: h("input", { type: "text", maxlength: "20", inputmode: "numeric", value: p.age || "" }),
      gender: selectOf(["পুরুষ", "মহিলা", "অন্যান্য"], p.gender || "", true),
      guardianName: h("input", { type: "text", maxlength: "80", value: p.guardianName || "" }),
      phone: h("input", { type: "tel", required: true, maxlength: "30", value: (patient ? phoneOf(patient) : p.phone) || "" }),
      dischargeCondition: h("input", { type: "text", maxlength: "300", value: p.dischargeCondition || "" }),
      dischargeAdvice: h("textarea", { maxlength: "1000" }),
      address: h("input", { type: "text", required: true, maxlength: "200", value: p.address || "" }),
      condition: h("textarea", { maxlength: "1000" }),
      package: selectOf(PACKAGES, p.package || "", true),
      duration: selectOf(DURATIONS, p.duration || "", true),
      startDate: h("input", { type: "date", value: p.startDate || "" }),
      dischargeDate: h("input", { type: "date", value: p.dischargeDate || "" }),
      bloodGroup: selectOf(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"], p.bloodGroup || "", true),
      refDoctor: h("input", { type: "text", maxlength: "120", value: p.refDoctor || "" }),
      status: h("select", {})
    };
    f.condition.value = p.condition || "";
    f.dischargeAdvice.value = p.dischargeAdvice || "";
    [["active", AJ.PATIENT_STATUS.active], ["closed", AJ.PATIENT_STATUS.closed]].forEach(function (o) {
      var el = h("option", { value: o[0], text: o[1] });
      if ((p.status || "active") === o[0]) el.selected = true;
      f.status.appendChild(el);
    });

    var prevNurses = (p.nurseIds || []).slice(), prevFamily = (p.familyIds || []).slice();
    var nurses = S.users.filter(function (u) { return u.role === "nurse" && (u.active === true || prevNurses.indexOf(u.id) !== -1); });
    var families = S.users.filter(function (u) { return u.role === "family" && (u.active === true || prevFamily.indexOf(u.id) !== -1); });
    var nurseChecks = checkList(nurses, prevNurses, "কোনো নার্সের অ্যাকাউন্ট নেই। ব্যবহারকারী ট্যাব থেকে খুলুন।");
    var familyChecks = checkList(families, prevFamily, "কোনো পরিবারের অ্যাকাউন্ট নেই। ব্যবহারকারী ট্যাব থেকে খুলুন।");

    var msg = h("p", { class: "msg" });
    var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: isNew ? "রোগী যোগ করুন" : "পরিবর্তন সংরক্ষণ করুন" });
    var form = h("form", { class: "f" },
      (isNew && fromBooking) ? h("div", { class: "info-box", text: "বুকিং " + (p.bookingNo || "") + " থেকে তথ্য বসানো হয়েছে। রোগীর নাম লিখে বাকিটা মিলিয়ে নিন।" }) : null,
      h("div", { class: "info-box", text: "রোগীর আইডি: " + (p.patientNo || (nextPatientNo() + " (সংরক্ষণ করলে বসবে)")) }),
      h("label", {}, "রোগীর নাম *", f.name),
      h("div", { class: "two" }, h("label", {}, "বয়স", f.age), h("label", {}, "লিঙ্গ", f.gender)),
      h("div", { class: "two" }, h("label", {}, "অভিভাবকের নাম", f.guardianName), h("label", {}, "মোবাইল নম্বর *", f.phone)),
      h("label", {}, "ঠিকানা *", f.address),
      locField ? locField.el : null,
      h("label", {}, "রোগের বিবরণ / বিশেষ প্রয়োজন", f.condition),
      h("div", { class: "two" }, h("label", {}, "প্যাকেজ", f.package), h("label", {}, "সময়কাল", f.duration)),
      h("div", { class: "two" }, h("label", {}, "রক্তের গ্রুপ", f.bloodGroup), h("label", {}, "রেফার করা ডাক্তার", f.refDoctor)),
      h("div", { class: "two" }, h("label", {}, "ভর্তির তারিখ (সেবা শুরু)", f.startDate), h("label", {}, "ছাড়পত্রের তারিখ", f.dischargeDate)),
      h("label", {}, "অবস্থা", f.status),
      h("fieldset", {}, h("legend", { text: "ছাড়পত্রের সারাংশ (সেবা শেষে)" }),
        h("label", {}, "ছাড়পত্রের সময় রোগীর অবস্থা", f.dischargeCondition),
        h("label", {}, "পরামর্শ", f.dischargeAdvice)),
      h("div", { class: "small muted", text: "মোবাইল নম্বর নার্সরা দেখতে পান না; শুধু আপনি ও রোগীর যুক্ত পরিবার দেখেন।" }),
      h("fieldset", {}, h("legend", { text: "দায়িত্বপ্রাপ্ত নার্স" }), nurseChecks.el),
      h("fieldset", {}, h("legend", { text: "যে পরিবারের অ্যাকাউন্ট এই রোগীর তথ্য দেখতে পারবে" }), familyChecks.el),
      btn, msg);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      if (!f.name.value.trim() || !f.phone.value.trim() || !f.address.value.trim()) {
        msg.textContent = "রোগীর নাম, মোবাইল নম্বর ও ঠিকানা দিতে হবে।"; return;
      }
      var locRead = locField ? locField.read() : null;
      if (locRead && !locRead.ok) { msg.textContent = locRead.msg; return; }
      // নতুন রোগীর আইডি চলতি তালিকা দেখে বসে; ইন্টারনেট ছাড়া তালিকা পুরোনো হতে পারে, তাই তখন নতুন রোগী যোগ বন্ধ
      if (isNew && AJ.offline && AJ.offline()) { msg.textContent = "ইন্টারনেট নেই। নতুন রোগীর আইডি বসাতে ইন্টারনেট লাগে; সংযোগ ফিরলে আবার চাপুন।"; return; }
      var nurseIds = nurseChecks.values(), familyIds = familyChecks.values();
      var names = {};
      nurseIds.forEach(function (id) { var u = userById(id); names[id] = u ? (u.name || "") : ""; });
      var data = {
        name: f.name.value.trim(), age: f.age.value.trim(), gender: f.gender.value,
        guardianName: f.guardianName.value.trim(),
        dischargeCondition: f.dischargeCondition.value.trim(), dischargeAdvice: f.dischargeAdvice.value.trim(),
        address: f.address.value.trim(), condition: f.condition.value.trim(),
        package: f.package.value, duration: f.duration.value, startDate: f.startDate.value,
        dischargeDate: f.dischargeDate.value, bloodGroup: f.bloodGroup.value, refDoctor: f.refDoctor.value.trim(),
        patientNo: p.patientNo || nextPatientNo(),
        status: f.status.value === "closed" ? "closed" : "active",
        bookingNo: p.bookingNo || "",
        nurseIds: nurseIds, nurseNames: names, familyIds: familyIds,
        updatedAt: AJ.now(), updatedBy: me.uid
      };
      var ref = isNew ? db.collection("patients").doc() : db.collection("patients").doc(patient.id);
      var batch = db.batch();
      var newPhone = AJ.asciiDigits(f.phone.value.trim());
      if (locRead) { if (locRead.loc) data.loc = locRead.loc; else if (!isNew) data.loc = FV.delete(); }
      if (isNew) { data.createdAt = AJ.now(); data.createdBy = me.uid; batch.set(ref, data); }
      else { data.phone = FV.delete(); batch.update(ref, data); } // পুরোনো নম্বরের ঘর মূল ডকুমেন্ট থেকে সরে যায়
      // নম্বর থাকে গোপন অংশে, একই ব্যাচে
      batch.set(ref.collection("private").doc("contact"), { phone: newPhone, updatedAt: AJ.now(), updatedBy: me.uid });
      // users/{uid}.patientIds-এ একই সংযোগের কপি রাখা হয়
      var before = prevNurses.concat(prevFamily), after = nurseIds.concat(familyIds);
      after.forEach(function (uid) {
        if (before.indexOf(uid) === -1) batch.update(db.collection("users").doc(uid), { patientIds: FV.arrayUnion(ref.id) });
      });
      before.forEach(function (uid) {
        if (after.indexOf(uid) === -1 && userById(uid)) batch.update(db.collection("users").doc(uid), { patientIds: FV.arrayRemove(ref.id) });
      });
      btn.disabled = true;
      batch.commit().then(function () {
        S.contacts[ref.id] = newPhone; contactAsked[ref.id] = true;
        if (AJ.log) AJ.log(isNew ? "patient-add" : "patient-edit", ref.id, data.name);
        AJ.toast(isNew ? "রোগী যোগ হয়েছে।" : "রোগীর তথ্য সংরক্ষণ হয়েছে।");
        AJ.closeSheet();
        if (isNew) {
          data.id = ref.id;
          // নতুন রোগী যোগের পরে একই পাতায় ভিজিট লেখার সুযোগ দিতে আবার খোলা হয়
          setTimeout(function () { var fresh = patientById(ref.id); if (fresh) patientSheet(fresh, null); }, 600);
        }
      }).catch(function (err) { btn.disabled = false; msg.textContent = AJ.errText(err); });
    });

    var body = h("div", {}, form);
    var unsub = null;
    if (!isNew) {
      var visitList = h("div", { class: "list" }, h("div", { class: "loading", text: "লোড হচ্ছে…" }));
      var who = [{ id: me.uid, name: (profile.name || "অ্যাডমিন") + " (অ্যাডমিন)" }];
      (patient.nurseIds || []).forEach(function (id) { var u = userById(id); if (u) who.push({ id: id, name: u.name || u.email || id }); });
      var vForm = AJ.visitForm({
        nurses: who,
        onSubmit: function (d) {
          if (d.nurseId === me.uid) d.nurseName = profile.name || "অ্যাডমিন";
          d.createdAt = AJ.now(); d.createdBy = me.uid;
          return db.collection("patients").doc(patient.id).collection("visits").add(d).then(function (r) {
            if (AJ.log) AJ.log("visit-add", patient.id, d.service); return r;
          });
        }
      });
      body.appendChild(h("hr", { class: "sep" }));
      body.appendChild(h("h3", { class: "sub", text: "নতুন ভিজিট লিখুন" }));
      body.appendChild(vForm);
      body.appendChild(h("hr", { class: "sep" }));
      body.appendChild(h("h3", { class: "sub", text: "সেবার ইতিহাস" }));
      var wipeMsg = h("div", { class: "msg err" });
      var wipeBtn = h("button", { class: "btn btn-danger btn-sm", type: "button", text: "সব ইতিহাস মুছুন" });
      wipeBtn.addEventListener("click", function () {
        if (!window.confirm("এই রোগীর সেবার সব ইতিহাস স্থায়ীভাবে মুছে যাবে, রোগীর নাম-ঠিকানা থাকবে। এটা আর ফেরানো যাবে না।\n\nমুছে ফেলবেন?")) return;
        wipeBtn.disabled = true; wipeMsg.textContent = "";
        var vref = db.collection("patients").doc(patient.id).collection("visits");
        function wipeAll() {
          return vref.limit(400).get().then(function (snap) {
            if (snap.empty) return null;
            var b = db.batch();
            snap.docs.forEach(function (d) { b.delete(d.ref); });
            return b.commit().then(wipeAll);
          });
        }
        wipeAll().then(function () { AJ.toast("সব ইতিহাস মুছে ফেলা হয়েছে।"); })
          .catch(function (err) { wipeMsg.textContent = AJ.errText(err); })
          .then(function () { wipeBtn.disabled = false; });
      });
      body.appendChild(wipeBtn);
      body.appendChild(wipeMsg);
      var chart = AJ.vitalsMount ? AJ.vitalsMount() : null; // রক্তচাপ ও সুগারের গ্রাফ
      if (chart) body.appendChild(chart.el);
      body.appendChild(visitList);
      unsub = db.collection("patients").doc(patient.id).collection("visits")
        .orderBy("visitAt", "desc").limit(200).onSnapshot(function (snap) {
          AJ.clear(visitList);
          if (chart) chart.update(snap.docs.map(function (d) { return d.data(); }));
          if (snap.empty) { visitList.appendChild(h("div", { class: "empty", text: "এখনো কোনো ভিজিট লেখা হয়নি।" })); return; }
          snap.docs.forEach(function (d) {
            var v = d.data();
            visitList.appendChild(AJ.visitCard(v, [waButton(v, patientById(patient.id) || patient, d.ref), h("button", { class: "btn btn-danger btn-sm", type: "button", text: "এই রেকর্ড মুছুন",
              onclick: function () {
                if (!window.confirm("এই ভিজিট রেকর্ডটি স্থায়ীভাবে মুছে ফেলবেন?")) return;
                d.ref.delete().then(function () { AJ.toast("রেকর্ড মুছে ফেলা হয়েছে।"); if (AJ.log) AJ.log("visit-delete", patient.id, v.service); })
                  .catch(function (err) { AJ.toast(AJ.errText(err), true); });
              } })]));
          });
        }, function (err) { AJ.clear(visitList).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
    }
    var extraStop = null, locStop = null;
    if (!isNew && window.AJLOC) {
      // নার্স কত দূরে (নার্স "রওনা দিলাম" চাপলে): ফর্মের উপরে দেখায়
      var dist = window.AJLOC.distanceBox(patient.id, patient, { admin: true });
      body.insertBefore(dist.el, form); locStop = dist.stop;
    }
    if (!isNew && AJA.patientExtras) extraStop = AJA.patientExtras(patient, body);
    if (!isNew) {
      var delMsg = h("div", { class: "msg err" });
      var delBtn = h("button", { class: "btn btn-danger btn-block", type: "button", text: "এই রোগী মুছে ফেলুন" });
      delBtn.addEventListener("click", function () {
        var nm = patient.name || "";
        if (!window.confirm("রোগী \"" + nm + "\" এবং তার সেবার সব ইতিহাস স্থায়ীভাবে মুছে যাবে। এটা আর ফেরানো যাবে না।\n\nমুছে ফেলবেন?")) return;
        if (!window.confirm("আবার নিশ্চিত করুন: \"" + nm + "\" স্থায়ীভাবে মুছবেন?")) return;
        delBtn.disabled = true; delMsg.textContent = "";
        var pref = db.collection("patients").doc(patient.id);
        // আগে সব ভিজিট মোছা হয় (৪০০টি করে), তারপর সংযুক্ত অ্যাকাউন্ট থেকে রোগীর আইডি সরিয়ে রোগী মোছা হয়
        function wipeSub(name) {
          return pref.collection(name).limit(400).get().then(function (snap) {
            if (snap.empty) return null;
            var b = db.batch();
            snap.docs.forEach(function (d) { b.delete(d.ref); });
            return b.commit().then(function () { return wipeSub(name); });
          });
        }
        // ভিজিটের সাথে ওষুধ, ডোজ, পরীক্ষা, বিল ও গোপন অংশও মোছা হয়
        ["visits", "meds", "doses", "tests", "billing", "private"].reduce(function (pr, name) {
          return pr.then(function () { return wipeSub(name); });
        }, Promise.resolve()).then(function () {
          // বাড়তি অংশ (নার্সের চলতি অবস্থান, বিকাশের দাবি): নিয়ম এখনো চালু না থাকলে ব্যর্থ হলেও রোগী মোছা আটকায় না
          var extra = ((window.AJ_BACKUP && window.AJ_BACKUP.sub) || []).map(function (name) { return function () { return wipeSub(name); }; })
            .concat((AJA.deleteHooks || []).map(function (f) { return function () { return f(patient); }; }));
          return extra.reduce(function (pr, f) { return pr.then(f).catch(function () { /* ignore */ }); }, Promise.resolve());
        }).then(function () {
          var b = db.batch();
          var linked = {};
          (patient.nurseIds || []).concat(patient.familyIds || []).forEach(function (uid) { linked[uid] = true; });
          Object.keys(linked).forEach(function (uid) {
            if (userById(uid)) b.update(db.collection("users").doc(uid), { patientIds: FV.arrayRemove(patient.id) });
          });
          b.delete(pref);
          return b.commit();
        }).then(function () {
          if (unsub) { unsub(); unsub = null; }
          if (AJ.log) AJ.log("patient-delete", patient.id, nm);
          AJ.toast("রোগী মুছে ফেলা হয়েছে।");
          AJ.closeSheet();
        }).catch(function (err) { delBtn.disabled = false; delMsg.textContent = AJ.errText(err); });
      });
      body.appendChild(h("hr", { class: "sep" }));
      body.appendChild(delBtn);
      body.appendChild(delMsg);
    }
    AJ.openSheet(isNew ? "নতুন রোগী ভর্তি" : "রোগী: " + (patient.name || "") + (patient.patientNo ? " (" + patient.patientNo + ")" : ""), body, function () { if (unsub) unsub(); if (extraStop) extraStop(); if (locStop) locStop(); });
  }

  // ================= ব্যবহারকারী =================
  function isPending(u) { return u.active !== true && u.status === "pending"; }
  function createdMs(u) { var d = AJ.toDate(u.createdAt); return d ? d.getTime() : 0; }
  function renderUsers() {
    var list = AJ.clear($("userList"));
    var pending = S.users.filter(isPending).sort(function (a, b) { return createdMs(b) - createdMs(a); });
    var rest = S.users.filter(function (u) { return !isPending(u); });
    $("pendingCount").textContent = pending.length ? AJ.bn(pending.length) : "";
    if (!S.users.length) { list.appendChild(h("div", { class: "empty", text: "কোনো ব্যবহারকারী নেই।" })); return; }
    if (pending.length) list.appendChild(h("h3", { class: "sub", text: "নতুন আবেদন (" + AJ.bn(pending.length) + ")" }));
    pending.forEach(function (u) {
      list.appendChild(h("article", { class: "card clickable st-pending", tabindex: "0", role: "button",
        onclick: function () { applicationSheet(u); },
        onkeydown: function (e) { if (e.key === "Enter") applicationSheet(u); } },
        h("div", { class: "card-top" },
          h("h4", { text: AJ.val(u.name) }),
          h("span", {},
            h("span", { class: "badge", text: AJ.ROLE_LABEL[u.role] || "অজানা" }), " ",
            h("span", { class: "badge pending", text: "অনুমোদনের অপেক্ষায়" }))),
        AJ.row("ইমেইল", u.email),
        AJ.row("মোবাইল", u.phone),
        u.role === "family" ? AJ.row("রোগী ও সম্পর্ক", u.patientNote) : AJ.row("যোগ্যতা", u.qualification),
        AJ.row("আবেদনের সময়", AJ.fmt(u.createdAt)),
        h("div", { class: "card-actions" }, h("span", { class: "btn btn-main btn-sm", text: "আবেদন দেখুন" }))));
    });
    if (pending.length && rest.length) list.appendChild(h("h3", { class: "sub", text: "সব অ্যাকাউন্ট" }));
    rest.forEach(function (u) {
      var linked = (u.patientIds || []).map(function (id) { var p = patientById(id); return p ? p.name : null; }).filter(Boolean);
      list.appendChild(h("article", { class: "card clickable", tabindex: "0", role: "button",
        onclick: function () { editUserSheet(u); },
        onkeydown: function (e) { if (e.key === "Enter") editUserSheet(u); } },
        h("div", { class: "card-top" },
          h("h4", { text: AJ.val(u.name) }),
          h("span", {},
            h("span", { class: "badge", text: AJ.ROLE_LABEL[u.role] || "অজানা" }), " ",
            u.status === "rejected"
              ? h("span", { class: "badge no", text: "আবেদন বাতিল" })
              : h("span", { class: "badge " + (u.active === true ? "yes" : "off"), text: u.active === true ? "চালু" : "বন্ধ" }),
            (u.role === "nurse" && S.team[u.id]) ? " " : null,
            (u.role === "nurse" && S.team[u.id]) ? h("span", { class: "badge confirmed", text: "টিমে আছে" }) : null)),
        AJ.row("ইমেইল", u.email),
        u.phone ? AJ.row("মোবাইল", u.phone) : null,
        u.role !== "admin" ? AJ.row("রোগী", linked.length ? linked.join(", ") : "সংযুক্ত নেই") : null));
    });
  }

  // ওয়েবসাইটের টিমে যা যায়: শুধু প্রকাশযোগ্য ঘর (ফোন, ইমেইল, ঠিকানা, BNMC নম্বর কখনো নয়)
  function teamData(u, name) {
    var photo = AJ.safePhoto(u.photo) && String(u.photo).indexOf("data:image/jpeg;base64,") === 0 ? u.photo : "";
    return {
      name: String(name || u.name || "").slice(0, 80),
      qualification: String(u.qualification || "").slice(0, 200),
      experience: String(u.experience || "").slice(0, 40),
      about: String(u.about || "").slice(0, 600),
      photo: photo, updatedAt: AJ.now(), updatedBy: me.uid
    };
  }
  function patientChecks(selectedIds) {
    var box = h("div", { class: "checks" });
    var inputs = [];
    if (!S.patients.length) box.appendChild(h("div", { class: "small muted", style: "padding:8px 0", text: "এখনো কোনো রোগী ভর্তি করা হয়নি। আগে রোগী ট্যাব থেকে রোগী যোগ করুন।" }));
    S.patients.forEach(function (p) {
      var cb = h("input", { type: "checkbox", value: p.id });
      cb.checked = selectedIds.indexOf(p.id) !== -1;
      inputs.push(cb);
      box.appendChild(h("label", { class: "check" }, cb,
        (p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : "") + (phoneOf(p) ? " · " + phoneOf(p) : "") + (p.status === "closed" ? " · সমাপ্ত" : "")));
    });
    return { el: box, values: function () { return inputs.filter(function (i) { return i.checked; }).map(function (i) { return i.value; }); } };
  }

  // নিজে থেকে করা আবেদন: পুরো তথ্য পড়া, অনুমোদন বা বাতিল
  function applicationSheet(u) {
    var isNurse = u.role === "nurse";
    var msg = h("p", { class: "msg err" });
    var picks = patientChecks([]);
    var teamCb = h("input", { type: "checkbox" });
    teamCb.checked = true;
    var approve = h("button", { class: "btn btn-main btn-block", type: "button", text: "অনুমোদন দিন" });
    var reject = h("button", { class: "btn btn-danger btn-block", type: "button", text: "বাতিল করুন" });

    var body = h("div", { class: "f" },
      h("div", { class: "card st-pending" },
        h("div", { class: "card-top" },
          h("h4", { text: AJ.val(u.name) }),
          h("span", { class: "badge pending", text: (AJ.ROLE_LABEL[u.role] || "অজানা") + " · অপেক্ষমাণ" })),
        AJ.row("ইমেইল", u.email),
        AJ.row("মোবাইল", u.phone, AJ.telHref(u.phone)),
        AJ.row("আবেদনের সময়", AJ.fmt(u.createdAt)),
        isNurse ? null : AJ.row("রোগী ও সম্পর্ক", u.patientNote)),
      isNurse ? h("h3", { class: "sub", text: "সিভি" }) : null,
      isNurse ? AJ.cvCard(u) : null,
      isNurse ? h("label", { class: "check" }, teamCb, "ওয়েবসাইটের টিমে দেখান") : null,
      isNurse ? h("div", { class: "small muted", text: "টিমে শুধু নাম, যোগ্যতা, অভিজ্ঞতা, পরিচিতি ও ছবি দেখায়। ফোন, ইমেইল, ঠিকানা ও BNMC নম্বর প্রকাশ হয় না।" }) : null,
      h("fieldset", {},
        h("legend", { text: isNurse ? "কোন রোগীর দায়িত্ব দেবেন (পরে রোগীর পাতা থেকেও দেওয়া যায়)" : "কোন রোগীর তথ্য এই অভিভাবক দেখতে পাবেন" }),
        picks.el),
      h("div", { class: "info-box", text: "অনুমোদনের আগে ফোন করে পরিচয় মিলিয়ে নিন। অনুমোদন দিলে এই ব্যক্তি নিজের ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করতে পারবেন।" }),
      approve, reject, msg);

    approve.addEventListener("click", function () {
      msg.textContent = "";
      var pids = picks.values();
      if (!isNurse && !pids.length &&
          !window.confirm("কোনো রোগী বাছা হয়নি। অনুমোদন দিলেও এই অভিভাবক কিছু দেখতে পাবেন না, যতক্ষণ না রোগীর পাতা থেকে যুক্ত করেন।\n\nতবুও অনুমোদন দেবেন?")) return;
      if (!window.confirm("\"" + (u.name || "") + "\" (" + (AJ.ROLE_LABEL[u.role] || "") + ") কে অনুমোদন দেবেন?")) return;
      var batch = db.batch();
      batch.update(db.collection("users").doc(u.id), {
        active: true, status: "approved", patientIds: pids,
        approvedAt: AJ.now(), approvedBy: me.uid, updatedAt: AJ.now(), updatedBy: me.uid
      });
      pids.forEach(function (pid) {
        var up = { updatedAt: AJ.now(), updatedBy: me.uid };
        if (isNurse) { up.nurseIds = FV.arrayUnion(u.id); up["nurseNames." + u.id] = u.name || ""; }
        else up.familyIds = FV.arrayUnion(u.id);
        batch.update(db.collection("patients").doc(pid), up);
      });
      if (isNurse && teamCb.checked) batch.set(db.collection("team").doc(u.id), teamData(u));
      approve.disabled = true; reject.disabled = true;
      batch.commit().then(function () { AJ.toast("অনুমোদন দেওয়া হয়েছে।"); if (AJ.log) AJ.log("account-approve", null, u.name); AJ.closeSheet(); })
        .catch(function (err) { approve.disabled = false; reject.disabled = false; msg.textContent = AJ.errText(err); });
    });
    reject.addEventListener("click", function () {
      msg.textContent = "";
      if (!window.confirm("\"" + (u.name || "") + "\" এর আবেদন বাতিল করবেন? তিনি লগইন করতে পারবেন না।")) return;
      approve.disabled = true; reject.disabled = true;
      db.collection("users").doc(u.id).update({ active: false, status: "rejected", updatedAt: AJ.now(), updatedBy: me.uid })
        .then(function () { AJ.toast("আবেদন বাতিল করা হয়েছে।"); if (AJ.log) AJ.log("account-reject", null, u.name); AJ.closeSheet(); })
        .catch(function (err) { approve.disabled = false; reject.disabled = false; msg.textContent = AJ.errText(err); });
    });
    AJ.openSheet("আবেদন: " + (u.name || ""), body);
  }

  // ================= সেবার রেকর্ড (সব রোগীর সাম্প্রতিক ভিজিট) =================
  // collectionGroup ইনডেক্স এড়াতে প্রতিটি রোগীর visits আলাদা করে পড়া হয়
  var VISITS_PER_PATIENT = 20, VISITS_SHOW = 300;
  function loadVisits() {
    var list = AJ.clear($("visitsList"));
    list.appendChild(h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    var btn = $("visitsReload");
    btn.disabled = true;
    var pts = S.patients.slice();
    var all = [], failed = 0, idx = 0;
    function worker() {
      if (idx >= pts.length) return Promise.resolve();
      var p = pts[idx++];
      return db.collection("patients").doc(p.id).collection("visits").orderBy("visitAt", "desc").limit(VISITS_PER_PATIENT).get()
        .then(function (snap) {
          snap.docs.forEach(function (d) {
            var v = d.data();
            all.push({ v: v, pid: p.id, ref: d.ref, patientLabel: (p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : ""), ms: (AJ.toDate(v.visitAt) || new Date(0)).getTime() });
          });
        }, function () { failed++; })
        .then(worker);
    }
    var workers = [];
    for (var i = 0; i < Math.min(6, pts.length); i++) workers.push(worker());
    Promise.all(workers).then(function () {
      all.sort(function (a, b) { return b.ms - a.ms; });
      S.visits = all; S.visitsLoaded = true; S.visitsFailed = failed;
      btn.disabled = false;
      renderVisits();
    });
  }
  function renderVisits() {
    var sel = $("visitsNurse");
    var names = {};
    S.visits.forEach(function (x) { if (x.v.nurseId) names[x.v.nurseId] = x.v.nurseName || names[x.v.nurseId] || ""; });
    S.users.forEach(function (u) { if (names[u.id] !== undefined && u.name) names[u.id] = u.name; });
    AJ.clear(sel);
    sel.appendChild(h("option", { value: "", text: "সব নার্স" }));
    Object.keys(names).sort(function (a, b) { return String(names[a]).localeCompare(String(names[b]), "bn"); }).forEach(function (id) {
      var o = h("option", { value: id, text: names[id] || "নাম নেই" });
      if (id === S.visitsNurse) o.selected = true;
      sel.appendChild(o);
    });
    if (S.visitsNurse && names[S.visitsNurse] === undefined) S.visitsNurse = "";

    var list = AJ.clear($("visitsList"));
    if (S.visitsFailed) list.appendChild(h("div", { class: "warn-box", text: AJ.bn(S.visitsFailed) + " জন রোগীর রেকর্ড লোড করা যায়নি। \"আবার লোড করুন\" চাপুন।" }));
    var rows = S.visits.filter(function (x) { return !S.visitsNurse || x.v.nurseId === S.visitsNurse; });
    if (!rows.length) { list.appendChild(h("div", { class: "empty", text: "কোনো সেবার রেকর্ড পাওয়া যায়নি।" })); return; }
    list.appendChild(h("div", { class: "small muted", text: "মোট " + AJ.bn(rows.length) + " টি রেকর্ড" + (rows.length > VISITS_SHOW ? ", সর্বশেষ " + AJ.bn(VISITS_SHOW) + " টি দেখানো হচ্ছে" : "") }));
    rows.slice(0, VISITS_SHOW).forEach(function (x) { list.appendChild(AJ.visitCard(x.v, waButton(x.v, patientById(x.pid), x.ref), x.patientLabel)); });
  }

  function randomPassword() {
    var chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    var arr = new Uint32Array(10), out = "";
    window.crypto.getRandomValues(arr);
    for (var i = 0; i < arr.length; i++) out += chars[arr[i] % chars.length];
    return out;
  }
  function secondaryAuth() {
    // আলাদা Firebase অ্যাপ: এতে নতুন অ্যাকাউন্ট খুললে অ্যাডমিনের নিজের লগইন বদলায় না
    var app = null;
    firebase.apps.forEach(function (a) { if (a.name === "aj-secondary") app = a; });
    if (!app) app = firebase.initializeApp(AJ.config, "aj-secondary");
    var a = app.auth();
    try { a.languageCode = "bn"; } catch (e) { /* ignore */ }
    return a;
  }

  function newUserSheet() {
    var name = h("input", { type: "text", required: true, maxlength: "80" });
    var email = h("input", { type: "email", required: true, maxlength: "120", inputmode: "email", autocomplete: "off" });
    var phone = h("input", { type: "tel", maxlength: "30" });
    var role = h("select", {},
      h("option", { value: "family", text: AJ.ROLE_LABEL.family }),
      h("option", { value: "nurse", text: AJ.ROLE_LABEL.nurse }),
      h("option", { value: "admin", text: AJ.ROLE_LABEL.admin }));
    var patient = h("select", {}, h("option", { value: "", text: "নির্বাচন করুন" }));
    S.patients.forEach(function (p) {
      patient.appendChild(h("option", { value: p.id, text: (p.name || "") + (phoneOf(p) ? " · " + phoneOf(p) : "") }));
    });
    var patientLabel = h("label", {}, "কোন রোগীর সাথে যুক্ত হবে", patient);
    var pw = h("input", { type: "text", required: true, minlength: "8", maxlength: "60", autocomplete: "off", value: randomPassword() });
    var msg = h("p", { class: "msg" });
    var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "অ্যাকাউন্ট খুলুন" });
    var result = h("div", {});
    function syncRole() { patientLabel.classList.toggle("hidden", role.value === "admin"); }
    role.addEventListener("change", syncRole);

    var form = h("form", { class: "f" },
      h("label", {}, "নাম *", name),
      h("label", {}, "ইমেইল *", email),
      h("label", {}, "মোবাইল নম্বর", phone),
      h("label", {}, "ভূমিকা *", role),
      patientLabel,
      h("label", {}, "সাময়িক পাসওয়ার্ড * (কমপক্ষে ৮ অক্ষর)", pw),
      h("button", { class: "btn btn-soft btn-sm", type: "button", text: "নতুন পাসওয়ার্ড বানান", onclick: function () { pw.value = randomPassword(); } }),
      h("div", { class: "info-box", text: "পরিবারের অ্যাকাউন্টের জন্য রোগী বেছে দিতে হবে। নার্সের ক্ষেত্রে রোগী পরে রোগীর পাতা থেকেও দেওয়া যায়।" }),
      btn, msg, result);

    var pending = null; // লগইন তৈরি হয়েছে কিন্তু অনুমতি সংরক্ষণ বাকি থাকলে
    function saveProfile(uid, data, pid) {
      var batch = db.batch();
      batch.set(db.collection("users").doc(uid), data);
      if (pid) {
        var up = {};
        if (data.role === "family") up.familyIds = FV.arrayUnion(uid);
        if (data.role === "nurse") { up.nurseIds = FV.arrayUnion(uid); up["nurseNames." + uid] = data.name; }
        up.updatedAt = AJ.now(); up.updatedBy = me.uid;
        batch.update(db.collection("patients").doc(pid), up);
      }
      return batch.commit();
    }
    // verifySent: যাচাইয়ের লিংক পাঠানো গেছে কি না (true/false)
    function showDone(data, password, verifySent) {
      var loginUrl = new URL("login.html", window.location.href).href;
      var must = data.role !== "admin";
      var vLine = verifySent
        ? "এই ইমেইলে একটি যাচাইয়ের লিংক পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার খুলে আগে সেই লিংকে চাপ দিন" + (must ? ", নইলে লগইন হবে না।" : "।")
        : "যাচাইয়ের লিংক পাঠানো যায়নি। লগইন পাতায় ইমেইল ও পাসওয়ার্ড দিলে \"লিংক আবার পাঠান\" বোতাম আসবে" + (must ? "; ইমেইল নিশ্চিত না করলে লগইন হবে না।" : "।");
      var text = "আমার যত্ন - লগইন তথ্য\nলিংক: " + loginUrl + "\nইমেইল: " + data.email + "\nসাময়িক পাসওয়ার্ড: " + password + "\n" + vLine + "\nলগইনের পরে \"পাসওয়ার্ড\" বোতাম থেকে নিজের পাসওয়ার্ড বসিয়ে নিন।";
      AJ.clear(result);
      result.appendChild(h("div", { class: "ok-box" },
        h("strong", { text: "অ্যাকাউন্ট খোলা হয়েছে।" }),
        h("div", { text: "ইমেইল: " + data.email }),
        h("div", { text: "সাময়িক পাসওয়ার্ড: " + password }),
        h("div", { class: verifySent ? "" : "warn-box", text: vLine }),
        h("div", { class: "small", text: "এই পাসওয়ার্ড আর দেখানো হবে না। এখনই কপি করে ব্যবহারকারীকে দিন।" }),
        h("div", { class: "card-actions" },
          h("button", { class: "btn btn-soft btn-sm", type: "button", text: "লগইন তথ্য কপি করুন", onclick: function () {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).then(function () { AJ.toast("কপি হয়েছে।"); }, function () { AJ.toast("কপি করা যায়নি। হাতে লিখে নিন।", true); });
            } else AJ.toast("কপি করা যায়নি। হাতে লিখে নিন।", true);
          } }))));
      form.querySelectorAll("input, select, button[type=submit]").forEach(function (el) { el.disabled = true; });
    }
    // একই ইমেইলের মুছে ফেলা অ্যাকাউন্ট থাকলে সেটি ফিরিয়ে আনা হয়: নতুন নাম/ভূমিকা বসে, আর পাসওয়ার্ড বসানোর লিংক যায়।
    // (অন্যের লগইনের পাসওয়ার্ড এখান থেকে বদলানো যায় না, তাই ফর্মের সাময়িক পাসওয়ার্ডটি এখানে কাজে লাগে না।)
    function findDeleted(emailLc) {
      var list = S.deletedUsers || [];
      for (var i = 0; i < list.length; i++) if (String(list[i].email || "").toLowerCase() === emailLc) return list[i];
      return null;
    }
    function restore(tomb, data, pid) {
      data.restoredAt = AJ.now(); data.restoredBy = me.uid;
      return saveProfile(tomb.id, data, pid).then(function () {
        if (AJ.log) AJ.log("account-restore", null, data.email);
        return AJ.auth.sendPasswordResetEmail(data.email).then(function () { return true; }, function () { return false; });
      }).then(function (mailed) {
        AJ.clear(result);
        result.appendChild(h("div", { class: "ok-box" },
          h("strong", { text: "মুছে ফেলা অ্যাকাউন্টটি আবার চালু হয়েছে।" }),
          h("div", { text: "ইমেইল: " + data.email + " · ভূমিকা: " + (AJ.ROLE_LABEL[data.role] || "") }),
          h("div", { class: mailed ? "" : "warn-box", text: mailed
            ? "এই ইমেইলে নতুন পাসওয়ার্ড বসানোর লিংক পাঠানো হয়েছে। ব্যবহারকারী সেই লিংক থেকে নিজের পাসওয়ার্ড বসিয়ে লগইন করবেন।"
            : "পাসওয়ার্ড বসানোর লিংক পাঠানো যায়নি। ব্যবহারকারীর পাতা খুলে \"পাসওয়ার্ড রিসেটের ইমেইল পাঠান\" চাপুন।" }),
          h("div", { class: "small", text: "উপরের সাময়িক পাসওয়ার্ডটি এই অ্যাকাউন্টে কাজ করবে না। ইমেইল নিশ্চিত করা না থাকলে লগইন পাতায় যাচাইয়ের লিংক চাওয়া যাবে।" })));
        form.querySelectorAll("input, select, button[type=submit]").forEach(function (el) { el.disabled = true; });
      });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var data = {
        name: name.value.trim(), email: email.value.trim().toLowerCase(), phone: AJ.asciiDigits(phone.value.trim()),
        role: role.value, active: true, status: "approved", patientIds: [], createdAt: AJ.now(), createdBy: me.uid
      };
      var pid = role.value === "admin" ? "" : patient.value;
      if (!data.name || !data.email) { msg.textContent = "নাম ও ইমেইল দিন।"; return; }
      if (pw.value.length < 8) { msg.textContent = "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।"; return; }
      if (data.role === "family" && !pid) { msg.textContent = "পরিবারের অ্যাকাউন্টের জন্য রোগী বেছে নিন।"; return; }
      if (data.role === "admin" && !window.confirm("অ্যাডমিন অ্যাকাউন্ট সব রোগীর তথ্য দেখতে ও বদলাতে পারবে। নিশ্চিত?")) return;
      if (pid) data.patientIds = [pid];
      btn.disabled = true;

      if (pending && pending.email === data.email) {
        saveProfile(pending.uid, data, pid).then(function () { showDone(data, pending.password, pending.verifySent); pending = null; })
          .catch(function (err) { btn.disabled = false; msg.textContent = AJ.errText(err); });
        return;
      }
      var sAuth = secondaryAuth();
      var password = pw.value;
      var verifySent = false;
      sAuth.setPersistence(firebase.auth.Auth.Persistence.NONE)
        .then(function () { return sAuth.createUserWithEmailAndPassword(data.email, password); })
        .then(function (cred) {
          var uid = cred.user.uid;
          pending = { uid: uid, email: data.email, password: password, verifySent: false };
          // নতুন ঠিকানায় যাচাইয়ের লিংক (লগআউটের আগে, কারণ লিংক পাঠাতে ওই অ্যাকাউন্টে লগইন থাকা লাগে)
          var send = (typeof cred.user.sendEmailVerification === "function")
            ? cred.user.sendEmailVerification().then(function () { return true; }, function () { return false; })
            : Promise.resolve(false);
          return send.then(function (ok) {
            verifySent = ok; pending.verifySent = ok;
            return sAuth.signOut().catch(function () { /* ignore */ });
          }).then(function () { return saveProfile(uid, data, pid); });
        })
        .then(function () { showDone(data, password, verifySent); pending = null; })
        .catch(function (err) {
          btn.disabled = false;
          if (!pending && err && err.code === "auth/email-already-in-use") {
            var tomb = findDeleted(data.email);
            if (!tomb) {
              msg.textContent = "এই ইমেইলে আগে থেকেই একটি অ্যাকাউন্ট আছে। তালিকায় না থাকলে ওই ব্যক্তিকে লগইন পাতা থেকে একবার লগইন করতে বলুন।";
              return;
            }
            if (!window.confirm("এই ইমেইলের একটি মুছে ফেলা অ্যাকাউন্ট আছে। সেটি আবার চালু করবেন?\n\nনতুন নাম ও ভূমিকা বসবে, আর ওই ইমেইলে নতুন পাসওয়ার্ড বসানোর লিংক যাবে।")) {
              msg.textContent = "অ্যাকাউন্ট খোলা হয়নি। এই ইমেইলের মুছে ফেলা অ্যাকাউন্টটি আগের মতোই বন্ধ আছে।";
              return;
            }
            btn.disabled = true;
            restore(tomb, data, pid).catch(function (rerr) { btn.disabled = false; msg.textContent = AJ.errText(rerr); });
            return;
          }
          if (pending) {
            email.readOnly = true; pw.readOnly = true;
            msg.textContent = "লগইন তৈরি হয়েছে, কিন্তু অনুমতি সংরক্ষণ হয়নি। আবার \"অ্যাকাউন্ট খুলুন\" চাপুন। (" + AJ.errText(err) + ")";
          } else msg.textContent = AJ.errText(err);
        });
    });
    syncRole();
    AJ.openSheet("নতুন অ্যাকাউন্ট", form);
  }

  // অ্যাকাউন্ট মুছে ফেলা: প্রবেশ স্থায়ীভাবে বন্ধ, রোগীর সংযোগ ও টিমের নাম সরানো, ব্যক্তিগত তথ্য মোছা।
  // users/{uid} ডকুমেন্টে শুধু একটি ফাঁকা চিহ্ন থাকে (ইমেইল + ভূমিকা + status "deleted"), যাতে ওই লগইন দিয়ে
  // আর কখনো কিছু দেখা বা নতুন আবেদন করা না যায়। (ব্রাউজার থেকে অন্যের Firebase লগইন-রেকর্ড নিজে মোছা যায় না।)
  function tombstoneOf(u) {
    return {
      role: AJ.ROLE_LABEL[u.role] && u.role !== "admin" ? u.role : "family",
      email: String(u.email || "").toLowerCase(), name: "", active: false, status: "deleted", patientIds: [],
      deletedAt: AJ.now(), deletedBy: me.uid
    };
  }
  function linkedPatientsOf(uid) {
    return S.patients.filter(function (p) {
      return (p.nurseIds || []).indexOf(uid) !== -1 || (p.familyIds || []).indexOf(uid) !== -1;
    });
  }
  // পুরোনো রোগীর ডকুমেন্টে এখনো নম্বর থাকলে নিয়ম অনুযায়ী সেটি বদলানো যায় না ("পুরনো রোগীর নম্বর সরিয়ে নিন" চাপার আগে)
  function hasOldPhone(p) { return p.phone !== undefined || p.guardianPhone !== undefined; }
  AJA.tombstoneOf = tombstoneOf; AJA.deleteAccount = deleteAccount;
  AJA.editUserSheet = function (u) { return editUserSheet(u); }; AJA.newUserSheet = function () { return newUserSheet(); };
  function deleteAccount(u, msg, btnEl) {
    if (u.id === me.uid || u.role === "admin") return;
    var label = (u.name || "") + (u.email ? " (" + u.email + ")" : "");
    if (!window.confirm("\"" + label + "\" এর অ্যাকাউন্ট মুছে ফেলবেন?\n\nএই ব্যক্তি আর কখনো লগইন করে কিছু দেখতে পারবেন না, সব রোগীর সংযোগ সরে যাবে এবং জমা দেওয়া ব্যক্তিগত তথ্য মুছে যাবে।")) return;
    var linked = linkedPatientsOf(u.id);
    var doable = linked.filter(function (p) { return !hasOldPhone(p); });
    var skipped = linked.length - doable.length;
    var ops = [];
    doable.forEach(function (p) {
      var up = { nurseIds: FV.arrayRemove(u.id), familyIds: FV.arrayRemove(u.id), updatedAt: AJ.now(), updatedBy: me.uid };
      up["nurseNames." + u.id] = FV.delete();
      ops.push({ ref: db.collection("patients").doc(p.id), data: up });
    });
    // প্রথম ব্যাচেই প্রবেশ বন্ধ হয় (চিহ্ন + টিম থেকে সরানো); রোগীর সংযোগ ৪০০টি করে ব্যাচে সরানো হয়
    function run(i, first) {
      var b = db.batch();
      if (first) {
        b.set(db.collection("users").doc(u.id), tombstoneOf(u));
        if (S.team[u.id]) b.delete(db.collection("team").doc(u.id));
      }
      ops.slice(i, i + 400).forEach(function (o) { b.update(o.ref, o.data); });
      return b.commit().then(function () { return (i + 400 < ops.length) ? run(i + 400, false) : null; });
    }
    if (btnEl) btnEl.disabled = true;
    msg.className = "msg ok"; msg.textContent = "মুছে ফেলা হচ্ছে…";
    run(0, true).then(function () {
      if (AJ.log) AJ.log("account-delete", null, String(u.email || u.name || "").slice(0, 190));
      AJ.toast(skipped
        ? "অ্যাকাউন্ট মুছে ফেলা হয়েছে, প্রবেশ বন্ধ। " + AJ.bn(skipped) + " জন পুরোনো রোগীর তালিকা থেকে নামটি পরের সংরক্ষণে সরে যাবে।"
        : "অ্যাকাউন্ট মুছে ফেলা হয়েছে।");
      AJ.closeSheet();
    }).catch(function (err) {
      if (btnEl) btnEl.disabled = false;
      msg.className = "msg err"; msg.textContent = AJ.errText(err);
    });
  }

  function editUserSheet(u) {
    var isSelf = u.id === me.uid;
    var linkedIds = u.patientIds || [];
    var name = h("input", { type: "text", required: true, maxlength: "80", value: u.name || "" });
    var phone = h("input", { type: "tel", maxlength: "30", value: u.phone || "" });
    var role = h("select", {});
    ["family", "nurse", "admin"].forEach(function (r) {
      var o = h("option", { value: r, text: AJ.ROLE_LABEL[r] });
      if (u.role === r) o.selected = true;
      role.appendChild(o);
    });
    var active = h("input", { type: "checkbox" });
    active.checked = u.active === true;
    if (isSelf) { role.disabled = true; active.disabled = true; }
    else if (linkedIds.length) role.disabled = true;
    var msg = h("p", { class: "msg" });
    var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "সংরক্ষণ করুন" });
    var linkedNames = linkedIds.map(function (id) { var p = patientById(id); return p ? p.name : null; }).filter(Boolean);
    var isNurse = u.role === "nurse";
    var hasCv = !!(u.address || u.qualification || u.bnmcNo || u.experience || u.about || u.photo);
    var teamCb = h("input", { type: "checkbox" });
    teamCb.checked = !!S.team[u.id];

    var form = h("form", { class: "f" },
      u.status === "rejected" ? h("div", { class: "warn-box", text: "এই আবেদনটি বাতিল করা হয়েছিল। \"অ্যাকাউন্ট চালু\" টিক দিয়ে সংরক্ষণ করলে অনুমোদন পাবে।" }) : null,
      AJ.row("ইমেইল", u.email),
      (u.role === "family" && u.patientNote) ? AJ.row("রোগী ও সম্পর্ক (আবেদনে লেখা)", u.patientNote) : null,
      (isNurse && hasCv) ? AJ.cvCard(u) : null,
      isNurse ? h("label", { class: "check" }, teamCb, "ওয়েবসাইটের টিমে দেখান") : null,
      isNurse ? h("div", { class: "small muted", text: "টিক দিয়ে সংরক্ষণ করলে নার্সের সর্বশেষ সিভি থেকে নাম, যোগ্যতা, অভিজ্ঞতা, পরিচিতি ও ছবি ওয়েবসাইটে যায়। নার্স সিভি বদলালে আবার সংরক্ষণ করুন।" }) : null,
      h("label", {}, "নাম *", name),
      h("label", {}, "মোবাইল নম্বর", phone),
      h("label", {}, "ভূমিকা", role),
      (!isSelf && linkedIds.length) ? h("div", { class: "small muted", text: "ভূমিকা বদলাতে হলে আগে রোগীর পাতা থেকে এই অ্যাকাউন্টের সংযোগ সরান।" }) : null,
      h("label", { class: "check" }, active, "অ্যাকাউন্ট চালু (টিক তুলে দিলে আর কিছু দেখতে পারবে না)"),
      isSelf ? h("div", { class: "small muted", text: "নিজের ভূমিকা বা অবস্থা নিজে বদলানো যায় না।" }) : null,
      u.role !== "admin" ? AJ.row("সংযুক্ত রোগী", linkedNames.length ? linkedNames.join(", ") : "নেই") : null,
      btn,
      h("button", { class: "btn btn-soft btn-block", type: "button", text: "পাসওয়ার্ড রিসেটের ইমেইল পাঠান", onclick: function () {
        if (!u.email) { AJ.toast("এই অ্যাকাউন্টে ইমেইল লেখা নেই।", true); return; }
        AJ.auth.sendPasswordResetEmail(u.email)
          .then(function () { AJ.toast("রিসেট লিংক পাঠানো হয়েছে: " + u.email); })
          .catch(function (err) { AJ.toast(AJ.errText(err), true); });
      } }),
      msg,
      (!isSelf && u.role !== "admin") ? h("button", { class: "btn btn-danger btn-block", type: "button", id: "delAccountBtn", text: "অ্যাকাউন্ট মুছে ফেলুন", onclick: function () {
        deleteAccount(u, msg, this);
      } }) : null,
      (!isSelf && u.role !== "admin")
        ? h("div", { class: "info-box", text: "\"অ্যাকাউন্ট মুছে ফেলুন\" চাপলে এই ব্যক্তি আর কখনো লগইন করে কিছু দেখতে পারবেন না, সব রোগীর সংযোগ সরে যাবে, জমা দেওয়া ব্যক্তিগত তথ্য মুছে যাবে এবং নামটি এই তালিকা থেকে সরে যাবে। পরে একই ইমেইলে \"নতুন অ্যাকাউন্ট\" খুললে পুরোনোটি আবার চালু করার সুযোগ পাবেন। শুধু সাময়িকভাবে বন্ধ রাখতে চাইলে \"চালু\" টিক তুলে সংরক্ষণ করুন।" })
        : h("div", { class: "info-box", text: "অ্যাডমিন অ্যাকাউন্ট এখান থেকে মুছে ফেলা যায় না।" }));

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var newName = name.value.trim();
      if (!newName) { msg.textContent = "নাম দিন।"; return; }
      var up = { name: newName, phone: AJ.asciiDigits(phone.value.trim()), updatedAt: AJ.now(), updatedBy: me.uid };
      if (!isSelf) {
        up.active = !!active.checked;
        if (!linkedIds.length) up.role = role.value;
        if (up.active) up.status = "approved";
        else if (u.status === "approved") up.status = "disabled";
      }
      var batch = db.batch();
      batch.update(db.collection("users").doc(u.id), up);
      // ওয়েবসাইটের টিম: চালু নার্স ও টিক থাকলে লেখা হয়, নইলে সরানো হয়
      var stillNurse = (up.role || u.role) === "nurse";
      var stillActive = isSelf ? u.active === true : up.active;
      if (stillNurse && stillActive && teamCb.checked) batch.set(db.collection("team").doc(u.id), teamData(u, newName));
      else if (S.team[u.id]) batch.delete(db.collection("team").doc(u.id));
      if (u.role === "nurse" && newName !== u.name) {
        linkedIds.forEach(function (pid) {
          if (!patientById(pid)) return;
          var pu = {}; pu["nurseNames." + u.id] = newName;
          batch.update(db.collection("patients").doc(pid), pu);
        });
      }
      btn.disabled = true;
      batch.commit().then(function () { AJ.toast("সংরক্ষণ হয়েছে।"); AJ.closeSheet(); })
        .catch(function (err) { btn.disabled = false; msg.textContent = AJ.errText(err); });
    });
    AJ.openSheet("ব্যবহারকারী: " + (u.name || ""), form);
  }

  // ================= নোটিশ =================
  function initNotice() {
    var ref = db.collection("site").doc("notice");
    var en = $("noticeEnabled"), ti = $("noticeTitle"), tx = $("noticeText"), msg = $("noticeMsg"), btn = $("noticeBtn");
    ref.get().then(function (d) {
      if (!d.exists) { msg.className = "msg"; msg.textContent = "এখনো কোনো নোটিশ সংরক্ষণ করা হয়নি। মূল পেজে আগের নির্ধারিত নোটিশটি দেখাচ্ছে।"; return; }
      var n = d.data();
      en.checked = n.enabled === true; ti.value = n.title || ""; tx.value = n.text || "";
    }).catch(function (err) { msg.className = "msg err"; msg.textContent = AJ.errText(err); });

    $("noticeForm").addEventListener("submit", function (e) {
      e.preventDefault();
      if (en.checked && !tx.value.trim()) { msg.className = "msg err"; msg.textContent = "নোটিশ চালু রাখতে হলে লেখা দিন।"; return; }
      btn.disabled = true;
      ref.set({ enabled: !!en.checked, title: ti.value.trim(), text: tx.value.trim(), updatedAt: AJ.now(), updatedBy: me.uid })
        .then(function () { msg.className = "msg ok"; msg.textContent = "নোটিশ সংরক্ষণ হয়েছে।"; })
        .catch(function (err) { msg.className = "msg err"; msg.textContent = AJ.errText(err); })
        .then(function () { btn.disabled = false; });
    });
  }
})();
