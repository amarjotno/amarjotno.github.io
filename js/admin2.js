/* অ্যাডমিন প্যানেল (দ্বিতীয় অংশ): ড্যাশবোর্ড, বিল ও রিসিট, ওষুধ/পরীক্ষা, রোস্টার, সাইট সেটিংস, পুরোনো নম্বর সরানো।
   admin.js-এর পরে লোড হয় এবং window.AJA থেকে অবস্থা নেয়। */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$, A = window.AJA;
  if (!A) return;
  var S = A.S, db, me, profile, FV;

  A.ready.push(function () {
    db = A.db; me = A.me; profile = A.profile; FV = A.FV;
    A.patientExtras = patientExtras;
    A.takePayment = takePayment; A.refreshSummary = refreshSummary; A.billSum = billSum;
    A.tabHooks.dashboard = loadDashboard;
    A.tabHooks.roster = startRoster;
    A.dataHooks.push(renderDashboard);
    A.dataHooks.push(renderMigrate);
    initSettings();
    initRosterForm();
    $("dashReload").addEventListener("click", function () { S.sumLoaded = false; loadDashboard(); });
    $("migrateBtn").addEventListener("click", migratePhones);
    A.dataHooks.push(function () { if (S.patients.length) loadDashboard(); });
    renderDashboard();
  });

  // ================= ড্যাশবোর্ড =================
  S.summaries = {}; S.sumLoaded = false;
  function stat(label, value, tab) {
    return h("button", { class: "stat", type: "button", onclick: function () { if (tab) A.showTab(tab); } },
      h("span", { class: "stat-v", text: value }), h("span", { class: "stat-k", text: label }));
  }
  function renderDashboard() {
    var box = $("dashStats");
    if (!box) return;
    AJ.clear(box);
    var start = new Date(); start.setHours(0, 0, 0, 0);
    var today = S.bookings.filter(function (b) { var d = AJ.toDate(b.createdAt); return d && d >= start; }).length;
    var newB = S.bookings.filter(function (b) { return b.status === "new"; }).length;
    var active = S.patients.filter(function (p) { return p.status !== "closed"; }).length;
    var pending = S.users.filter(function (u) { return u.active !== true && u.status === "pending"; }).length;
    box.appendChild(stat("আজকের নতুন বুকিং", AJ.bn(today), "bookings"));
    box.appendChild(stat("অপেক্ষমাণ বুকিং", AJ.bn(newB), "bookings"));
    box.appendChild(stat("চলমান রোগী", AJ.bn(active), "patients"));
    box.appendChild(stat("নার্সের নতুন আবেদন", AJ.bn(pending), "users"));
    var month = AJ.today().slice(0, 7), got = 0, due = 0;
    Object.keys(S.summaries).forEach(function (pid) {
      var s = S.summaries[pid]; if (!s) return;
      due += Number(s.due) || 0;
      (s.receipts || []).forEach(function (r) { if (String(r.date || "").slice(0, 7) === month) got += Number(r.amount) || 0; });
    });
    box.appendChild(stat("এই মাসে টাকা জমা", S.sumLoaded ? AJ.money(got) : "…", "patients"));
    box.appendChild(stat("মোট বাকি", S.sumLoaded ? AJ.money(due) : "…", "patients"));
  }
  function loadDashboard() {
    if (S.sumLoaded || S.sumLoading) return;
    S.sumLoading = true;
    Promise.all(S.patients.map(function (p) {
      return db.collection("patients").doc(p.id).collection("private").doc("billSummary").get()
        .then(function (snap) { S.summaries[p.id] = snap.exists ? snap.data() : null; }, function () { /* ignore */ });
    })).then(function () { S.sumLoading = false; S.sumLoaded = true; renderDashboard(); });
  }

  // ================= পুরোনো রোগীর নম্বর সরানো =================
  function oldPhonePatients() { return S.patients.filter(function (p) { return typeof p.phone === "string" || p.guardianPhone !== undefined; }); }
  function renderMigrate() {
    var box = $("migrateBox");
    if (!box) return;
    var n = oldPhonePatients().length;
    box.classList.toggle("hidden", n === 0);
    $("migrateText").textContent = AJ.bn(n) + " জন পুরোনো রোগীর মোবাইল নম্বর এখনো নার্সরা দেখতে পারেন। নিচের বোতাম চাপলে নম্বরগুলো গোপন অংশে সরে যাবে (হারাবে না)।";
  }
  function migratePhones() {
    var rows = oldPhonePatients();
    if (!rows.length) return;
    if (!window.confirm(AJ.bn(rows.length) + " জন রোগীর নম্বর গোপন অংশে সরানো হবে। এরপর নার্সরা এই নম্বর দেখতে পাবেন না। চালিয়ে যাবেন?")) return;
    var btn = $("migrateBtn"), msg = $("migrateMsg");
    btn.disabled = true; msg.className = "msg"; msg.textContent = "সরানো হচ্ছে…";
    var done = 0, failed = 0;
    // প্রতি রোগী আলাদা ব্যাচ: নম্বর গোপন অংশে লেখা ও মূল ডকুমেন্ট থেকে মোছা একসাথে হয়, নইলে কিছুই হয় না
    rows.reduce(function (pr, p) {
      return pr.then(function () {
        var ref = db.collection("patients").doc(p.id);
        var phone = AJ.asciiDigits(String(p.phone || p.guardianPhone || ""));
        var b = db.batch();
        // গোপন অংশে আগে থেকে নম্বর থাকলে সেটি রাখা হয়, খালি থাকলে পুরোনোটি বসে
        return ref.collection("private").doc("contact").get().then(function (snap) {
          var cur = snap.exists ? (snap.data().phone || "") : "";
          b.set(ref.collection("private").doc("contact"), { phone: cur || phone, updatedAt: AJ.now(), updatedBy: me.uid, migratedFrom: phone });
          b.update(ref, { phone: FV.delete(), guardianPhone: FV.delete(), updatedAt: AJ.now(), updatedBy: me.uid });
          return b.commit();
        }).then(function () { S.contacts[p.id] = S.contacts[p.id] || phone; done++; }, function () { failed++; });
      });
    }, Promise.resolve()).then(function () {
      btn.disabled = false;
      msg.className = "msg " + (failed ? "err" : "ok");
      msg.textContent = AJ.bn(done) + " জনের নম্বর সরানো হয়েছে।" + (failed ? " " + AJ.bn(failed) + " জনের হয়নি, আবার চাপুন।" : "");
      if (AJ.log) AJ.log("phone-migrate", null, String(done));
    });
  }

  // ================= রোগীর পাতার বাড়তি অংশ =================
  // ---- টাকা জমা: একটিই পথ। হাতে নেওয়া জমা ও বিকাশের দাবি গ্রহণ, দুটোই এখান দিয়ে যায়। ----
  // বিলের সারি থেকে মোট/জমা/বাকি ও রিসিটের তালিকা (পরিবার এই সারাংশই দেখে)
  function billSum(rows) {
    var total = 0, paid = 0, receipts = [];
    rows.forEach(function (r) {
      if (r.type === "payment") { paid += Number(r.amount) || 0; receipts.push({ no: r.receiptNo || "", date: r.date || "", amount: Number(r.amount) || 0, method: r.method || "" }); }
      else total += Number(r.amount) || 0;
    });
    return { total: total, paid: paid, due: Math.round((total - paid) * 100) / 100, receipts: receipts.slice(0, 300) };
  }
  // রোগীর পাতা খোলা না থাকলেও পরিবারের সারাংশ হালনাগাদ করে (খোলা থাকলে সেখানকার শ্রোতাও একই মান লেখে)
  function refreshSummary(pid) {
    return db.collection("patients").doc(pid).collection("billing").get().then(function (snap) {
      var rows = snap.docs.map(function (d) { return d.data(); });
      rows.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
      var sum = billSum(rows);
      S.summaries[pid] = sum;
      return db.collection("patients").doc(pid).collection("private").doc("billSummary")
        .set({ total: sum.total, paid: sum.paid, due: sum.due, receipts: sum.receipts, updatedAt: AJ.now() });
    });
  }
  // রিসিট নম্বর ও জমার লেখা একই লেনদেনে হয়, তাই একই নম্বর দুবার বসে না।
  // claimRef দিলে (বিকাশের দাবি) একই লেনদেনে দাবিটি "pending" আছে কি না দেখা হয় ও "accepted" করা হয়:
  // তাই একই দাবি দুবার গ্রহণ করলেও দুটি জমা তৈরি হয় না।
  function takePayment(pid, o, claimRef) {
    var bref = db.collection("patients").doc(pid).collection("billing");
    var cref = db.collection("meta").doc("counters"), nref = bref.doc(), no = "";
    return db.runTransaction(function (tx) {
      return Promise.all([tx.get(cref), claimRef ? tx.get(claimRef) : null]).then(function (r) {
        var snap = r[0], claim = r[1];
        if (claimRef && (!claim.exists || claim.data().status !== "pending")) {
          var e = new Error("claim already decided"); e.code = "aj/claim-done"; throw e;
        }
        var n = (snap.exists ? Number(snap.data().receipt) || 0 : 0) + 1;
        no = "MR-" + ("000" + n).slice(-4);
        if (n > 9999) no = "MR-" + n;
        tx.set(cref, { receipt: n }, { merge: true });
        tx.set(nref, { type: "payment", amount: o.amount, date: o.date || AJ.today(), method: o.method, note: o.note || "",
          receiptNo: no, createdAt: AJ.now(), createdBy: me.uid });
        if (claimRef) tx.update(claimRef, { status: "accepted", decidedAt: AJ.now(), decidedBy: me.uid, receiptNo: no, billingId: nref.id });
      });
    }).then(function () {
      if (AJ.log) AJ.log("payment", pid, no + " " + o.amount);
      return refreshSummary(pid).catch(function () { /* সারাংশ পরে রোগীর পাতা খুললে ঠিক হয় */ }).then(function () { return no; });
    });
  }

  function patientExtras(patient, body) {
    var stops = [];
    var pid = patient.id;
    body.appendChild(h("hr", { class: "sep" }));
    body.appendChild(h("div", { class: "card-actions" },
      h("a", { class: "btn btn-soft btn-sm", target: "_blank", rel: "noopener", href: "print.html?pid=" + encodeURIComponent(pid), text: "রোগীর ফাইল প্রিন্ট করুন" })));

    // ---- বিল ও রিসিট ----
    body.appendChild(h("h3", { class: "sub", text: "বিল ও টাকা জমা" }));
    var sumBox = h("div", { class: "card" });
    var list = h("div", { class: "list" }, h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    var bref = db.collection("patients").doc(pid).collection("billing");

    var iDesc = h("input", { type: "text", maxlength: "200", placeholder: "যেমন: ১২ ঘণ্টা সেবা, ৫ দিন" });
    var iAmt = h("input", { type: "text", inputmode: "decimal", maxlength: "12" });
    var iDate = h("input", { type: "date", value: AJ.today() });
    var iMsg = h("p", { class: "msg err" });
    var iBtn = h("button", { class: "btn btn-soft btn-block", type: "submit", text: "বিলে যোগ করুন" });
    var itemForm = h("form", { class: "f card" }, h("strong", { text: "বিলের খাত যোগ" }),
      h("label", {}, "বিবরণ *", iDesc),
      h("div", { class: "two" }, h("label", {}, "টাকা *", iAmt), h("label", {}, "তারিখ", iDate)), iBtn, iMsg);
    itemForm.addEventListener("submit", function (e) {
      e.preventDefault(); iMsg.textContent = "";
      var amt = AJ.num(iAmt.value);
      if (!iDesc.value.trim() || !amt) { iMsg.textContent = "বিবরণ ও টাকার পরিমাণ দিন।"; return; }
      iBtn.disabled = true;
      bref.add({ type: "item", desc: iDesc.value.trim(), amount: amt, date: iDate.value || AJ.today(), createdAt: AJ.now(), createdBy: me.uid })
        .then(function () { iDesc.value = ""; iAmt.value = ""; AJ.toast("বিলে যোগ হয়েছে।"); if (AJ.log) AJ.log("bill-item", pid, String(amt)); })
        .catch(function (err) { iMsg.textContent = AJ.errText(err); }).then(function () { iBtn.disabled = false; });
    });

    var pAmt = h("input", { type: "text", inputmode: "decimal", maxlength: "12" });
    var pDate = h("input", { type: "date", value: AJ.today() });
    var pMethod = h("select", {});
    Object.keys(AJ.PAY_METHODS).forEach(function (k) { pMethod.appendChild(h("option", { value: k, text: AJ.PAY_METHODS[k] })); });
    var pNote = h("input", { type: "text", maxlength: "200" });
    var pMsg = h("p", { class: "msg err" });
    var pBtn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "টাকা জমা নিন ও রিসিট বানান" });
    var payForm = h("form", { class: "f card" }, h("strong", { text: "টাকা জমা" }),
      h("div", { class: "two" }, h("label", {}, "টাকা *", pAmt), h("label", {}, "তারিখ", pDate)),
      h("div", { class: "two" }, h("label", {}, "মাধ্যম", pMethod), h("label", {}, "নোট", pNote)), pBtn, pMsg);
    payForm.addEventListener("submit", function (e) {
      e.preventDefault(); pMsg.textContent = "";
      var amt = AJ.num(pAmt.value);
      if (!amt) { pMsg.textContent = "টাকার পরিমাণ দিন।"; return; }
      // রিসিট নম্বর সার্ভারের কাউন্টার থেকে আসে, তাই ইন্টারনেট ছাড়া জমা নেওয়া যায় না
      if (AJ.offline && AJ.offline()) { pMsg.textContent = "ইন্টারনেট নেই। রিসিট নম্বর বসাতে ইন্টারনেট লাগে; সংযোগ ফিরলে আবার চাপুন।"; return; }
      pBtn.disabled = true;
      takePayment(pid, { amount: amt, date: pDate.value || AJ.today(), method: pMethod.value, note: pNote.value.trim() }, null).then(function (no) {
        pAmt.value = ""; pNote.value = ""; AJ.toast("জমা হয়েছে। রিসিট: " + no);
      }).catch(function (err) { pMsg.textContent = AJ.errText(err); }).then(function () { pBtn.disabled = false; });
    });
    body.appendChild(sumBox); body.appendChild(itemForm); body.appendChild(payForm); body.appendChild(list);

    var lastSum = "";
    stops.push(bref.onSnapshot(function (snap) {
      var rows = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      rows.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
      var sum = billSum(rows);
      AJ.clear(sumBox);
      sumBox.appendChild(AJ.row("মোট বিল", AJ.money(sum.total)));
      sumBox.appendChild(AJ.row("জমা", AJ.money(sum.paid)));
      sumBox.appendChild(AJ.row("বাকি", AJ.money(sum.due)));
      sumBox.appendChild(h("div", { class: "small muted", text: "রোগীর পরিবার শুধু এই তিনটি অঙ্ক ও রিসিটের তালিকা দেখতে পায়। নার্সরা টাকার কোনো তথ্য দেখেন না।" }));
      // পরিবারের দেখার সারাংশ হালনাগাদ (বদল হলে তবেই লেখা হয়)
      var key = JSON.stringify(sum);
      if (key !== lastSum && !snap.metadata.hasPendingWrites) {
        lastSum = key;
        S.summaries[pid] = sum;
        var w = { total: sum.total, paid: sum.paid, due: sum.due, receipts: sum.receipts, updatedAt: AJ.now() };
        db.collection("patients").doc(pid).collection("private").doc("billSummary").set(w).catch(function () { lastSum = ""; });
      }
      AJ.clear(list);
      if (!rows.length) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো বিল বা জমা লেখা হয়নি।" })); return; }
      rows.forEach(function (r) {
        var isPay = r.type === "payment";
        var acts = h("div", { class: "card-actions" });
        if (isPay) acts.appendChild(h("a", { class: "btn btn-soft btn-sm", target: "_blank", rel: "noopener",
          href: "print.html?pid=" + encodeURIComponent(pid) + "&receipt=" + encodeURIComponent(r.id), text: "রিসিট প্রিন্ট" }));
        acts.appendChild(h("button", { class: "btn btn-danger btn-sm", type: "button", text: "মুছুন", onclick: function () {
          if (!window.confirm(isPay ? "এই জমার লেখা (রিসিট " + (r.receiptNo || "") + ") মুছবেন?" : "বিলের এই খাতটি মুছবেন?")) return;
          bref.doc(r.id).delete().then(function () { AJ.toast("মুছে ফেলা হয়েছে।"); if (AJ.log) AJ.log(isPay ? "payment-delete" : "bill-item-delete", pid, (r.receiptNo || r.desc || "") + " " + r.amount); })
            .catch(function (err) { AJ.toast(AJ.errText(err), true); });
        } }));
        list.appendChild(h("div", { class: "card" },
          h("div", { class: "card-top" },
            h("strong", { text: (isPay ? "জমা: " : "বিল: ") + AJ.money(r.amount) }),
            h("span", { class: "badge " + (isPay ? "yes" : ""), text: isPay ? (r.receiptNo || "রিসিট") : "বিলের খাত" })),
          AJ.row("তারিখ", AJ.dateBn(r.date)),
          isPay ? AJ.row("মাধ্যম", AJ.PAY_METHODS[r.method] || r.method) : AJ.row("বিবরণ", r.desc),
          (isPay && r.note) ? AJ.row("নোট", r.note) : null, acts));
      });
    }, function (err) { AJ.clear(list).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); }));

    // ---- ওষুধ ও পরীক্ষা ----
    var o = { canAdd: true, canTick: true, canDelete: true, uid: me.uid, name: (profile.name || "অ্যাডমিন") };
    var m = AJ.medsSection(pid, o), t = AJ.testsSection(pid, o);
    body.appendChild(h("hr", { class: "sep" })); body.appendChild(m.el);
    body.appendChild(h("hr", { class: "sep" })); body.appendChild(t.el);
    stops.push(m.stop); stops.push(t.stop);
    if (A.patientExtras3) stops.push(A.patientExtras3(patient, body));
    return function () { stops.forEach(function (f) { if (typeof f === "function") f(); }); };
  }

  // ================= ডিউটি রোস্টার =================
  var rosterUnsub = null;
  S.roster = [];
  function fillRosterSelects() {
    var ns = $("rosNurse"), ps = $("rosPatient"), nv = ns.value, pv = ps.value;
    AJ.clear(ns); AJ.clear(ps);
    S.users.filter(function (u) { return u.role === "nurse" && u.active === true; }).forEach(function (u) {
      ns.appendChild(h("option", { value: u.id, text: u.name || u.email || u.id }));
    });
    S.patients.filter(function (p) { return p.status !== "closed"; }).forEach(function (p) {
      ps.appendChild(h("option", { value: p.id, text: A.label(p) }));
    });
    if (nv) ns.value = nv; if (pv) ps.value = pv;
  }
  function initRosterForm() {
    var sh = $("rosShift");
    AJ.SHIFTS.forEach(function (s) { sh.appendChild(h("option", { value: s, text: s })); });
    $("rosDate").value = AJ.today();
    A.dataHooks.push(fillRosterSelects);
    $("rosterForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = $("rosMsg"); msg.className = "msg err"; msg.textContent = "";
      var u = A.userById($("rosNurse").value), p = A.patientById($("rosPatient").value), date = $("rosDate").value;
      if (!u || !p || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { msg.textContent = "তারিখ, নার্স ও রোগী বেছে নিন।"; return; }
      var btn = $("rosBtn"); btn.disabled = true;
      db.collection("roster").add({ date: date, shift: $("rosShift").value, nurseId: u.id, nurseName: u.name || "", patientId: p.id,
        patientLabel: A.label(p), note: $("rosNote").value.trim().slice(0, 200), createdAt: AJ.now(), createdBy: me.uid })
        .then(function () { $("rosNote").value = ""; AJ.toast("ডিউটি যোগ হয়েছে।"); })
        .catch(function (err) { msg.textContent = AJ.errText(err); }).then(function () { btn.disabled = false; });
    });
  }
  function startRoster() {
    fillRosterSelects();
    if (rosterUnsub) return;
    var list = $("rosterList");
    rosterUnsub = db.collection("roster").orderBy("date", "desc").limit(300).onSnapshot(function (snap) {
      AJ.clear(list);
      if (snap.empty) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো ডিউটি দেওয়া হয়নি।" })); return; }
      snap.docs.forEach(function (d) {
        list.appendChild(AJ.rosterCard(d.data(), h("button", { class: "btn btn-danger btn-sm", type: "button", text: "মুছুন", onclick: function () {
          if (!window.confirm("এই ডিউটি মুছবেন?")) return;
          d.ref.delete().catch(function (err) { AJ.toast(AJ.errText(err), true); });
        } })));
      });
    }, function (err) { AJ.clear(list).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
  }

  // ================= সাইটের সেটিংস =================
  function initSettings() {
    var box = $("setPackages"), fields = {};
    A.PACKAGES.forEach(function (name) {
      var price = h("input", { type: "text", maxlength: "60", placeholder: "যেমন: ৫০০ টাকা / দিন" });
      var text = h("input", { type: "text", maxlength: "200", placeholder: "খালি রাখলে আগের লেখাই থাকবে" });
      fields[name] = { price: price, text: text };
      box.appendChild(h("fieldset", {}, h("legend", { text: name }),
        h("label", {}, "মূল্য", price), h("label", {}, "ছোট বিবরণ", text)));
    });
    var ref = db.collection("site").doc("settings"), msg = $("setMsg");
    ref.get().then(function (snap) {
      if (!snap.exists) return;
      var s = snap.data();
      $("setPhone").value = s.phone || ""; $("setWhatsapp").value = s.whatsapp || "";
      A.PACKAGES.forEach(function (name) {
        var p = (s.packages || {})[name] || {};
        fields[name].price.value = p.price || ""; fields[name].text.value = p.text || "";
      });
    }).catch(function (err) { msg.className = "msg err"; msg.textContent = AJ.errText(err); });
    $("settingsForm").addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var phone = AJ.asciiDigits($("setPhone").value.trim()), wa = AJ.asciiDigits($("setWhatsapp").value.trim());
      if (phone && !/^[0-9+]{6,20}$/.test(phone)) { msg.textContent = "ফোন নম্বরে শুধু সংখ্যা দিন।"; return; }
      if (wa && !/^[0-9]{8,20}$/.test(wa)) { msg.textContent = "হোয়াটসঅ্যাপ নম্বর দেশের কোডসহ শুধু সংখ্যায় দিন, যেমন 8801772846012।"; return; }
      var packages = {};
      A.PACKAGES.forEach(function (name) {
        packages[name] = { price: fields[name].price.value.trim().slice(0, 60), text: fields[name].text.value.trim().slice(0, 200) };
      });
      var btn = $("setBtn"); btn.disabled = true;
      // "মূল্য তালিকা" ট্যাবের সংরক্ষিত দাম (packages._prices) যেন মুছে না যায়: আগে সর্বশেষ ডকুমেন্ট পড়ে নেওয়া
      ref.get({ source: "server" }).then(function (snap) {
        var old = snap.exists && snap.data().packages && typeof snap.data().packages === "object" ? snap.data().packages : {};
        if (old._prices && typeof old._prices === "object") packages._prices = old._prices;
        return ref.set({ phone: phone, whatsapp: wa, packages: packages, updatedAt: AJ.now(), updatedBy: me.uid });
      })
        .then(function () { msg.className = "msg ok"; msg.textContent = "সেটিংস সংরক্ষণ হয়েছে। মূল পেজ নতুন করে খুললে দেখা যাবে।"; })
        .catch(function (err) { msg.textContent = AJ.errText(err); }).then(function () { btn.disabled = false; });
    });
  }
})();
