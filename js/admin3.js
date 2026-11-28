/* অ্যাডমিন প্যানেল (তৃতীয় অংশ): হাজিরা, মতামত, কার্যক্রমের খাতা, CSV ডাউনলোড।
   admin.js ও admin2.js-এর পরে লোড হয়। */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$, A = window.AJA;
  if (!A) return;
  var S = A.S, db;
  var att = [], logs = [];

  A.ready.push(function () {
    db = A.db;
    A.tabHooks.attendance = loadAttendance;
    A.tabHooks.feedback = loadFeedback;
    A.tabHooks.logs = loadLogs;
    $("attNurse").addEventListener("change", renderAttendance);
    $("attDate").addEventListener("change", renderAttendance);
    $("attReload").addEventListener("click", loadAttendance);
    $("logReload").addEventListener("click", loadLogs);
    $("logFilter").addEventListener("change", renderLogs);
    [["expPatients", exportPatients], ["expVisits", exportVisits], ["expPayments", exportPayments], ["expAttendance", exportAttendance]].forEach(function (x) {
      $(x[0]).addEventListener("click", function () { run(this, x[1]); });
    });
  });

  function rows(snap) { return snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; }); }
  function warn(list, err) { AJ.clear(list).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); }
  function loading(list) { AJ.clear(list).appendChild(h("div", { class: "loading", text: "লোড হচ্ছে…" })); return list; }

  // ================= হাজিরা =================
  function loadAttendance() {
    var list = loading($("attList"));
    db.collection("attendance").orderBy("startAt", "desc").limit(500).get().then(function (snap) {
      att = rows(snap);
      var sel = $("attNurse"), cur = sel.value, names = {};
      att.forEach(function (a) { names[a.nurseId] = a.nurseName || a.nurseId; });
      AJ.clear(sel).appendChild(h("option", { value: "", text: "সব নার্স" }));
      Object.keys(names).forEach(function (id) { sel.appendChild(h("option", { value: id, text: names[id] })); });
      if (names[cur] !== undefined) sel.value = cur;
      renderAttendance();
    }).catch(function (err) { warn(list, err); });
  }
  function filteredAttendance() {
    var nurse = $("attNurse").value, date = $("attDate").value;
    return att.filter(function (a) {
      if (nurse && a.nurseId !== nurse) return false;
      if (date && AJ.iso(a.startAt).slice(0, 10) !== date) return false;
      return true;
    });
  }
  function renderAttendance() {
    var list = AJ.clear($("attList")), items = filteredAttendance(), total = 0;
    items.forEach(function (a) { var s = AJ.toDate(a.startAt), e = AJ.toDate(a.endAt); if (s && e) total += Math.max(0, e - s); });
    var mins = Math.round(total / 60000);
    $("attTotal").textContent = "মোট " + AJ.bn(items.length) + " টি ডিউটি · শেষ হওয়া ডিউটির মোট সময়: " + AJ.bn(Math.floor(mins / 60)) + " ঘণ্টা " + AJ.bn(mins % 60) + " মিনিট";
    if (!items.length) { list.appendChild(h("div", { class: "empty", text: "কোনো হাজিরা পাওয়া যায়নি।" })); return; }
    items.forEach(function (a) {
      list.appendChild(AJ.attendanceCard(a, h("button", { class: "btn btn-danger btn-sm", type: "button", text: "মুছুন", onclick: function () {
        if (!window.confirm("এই হাজিরাটি মুছে ফেলবেন? এটি আর ফেরত আনা যাবে না।")) return;
        db.collection("attendance").doc(a.id).delete().then(function () { AJ.log("delete", a.patientId, "attendance/" + a.id); loadAttendance(); })
          .catch(function (err) { AJ.toast(AJ.errText(err)); });
      } })));
    });
  }

  // ================= মতামত =================
  function loadFeedback() {
    var list = loading($("fbList"));
    db.collection("feedback").orderBy("createdAt", "desc").limit(300).get().then(function (snap) {
      var items = rows(snap);
      AJ.clear(list);
      if (!items.length) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো মতামত আসেনি।" })); return; }
      var sum = 0; items.forEach(function (f) { sum += Number(f.rating) || 0; });
      list.appendChild(h("div", { class: "info-box", text: "মোট " + AJ.bn(items.length) + " টি মতামত · গড় " + AJ.bn((sum / items.length).toFixed(1)) + " / ৫" }));
      items.forEach(function (f) {
        var n = Math.max(0, Math.min(5, Number(f.rating) || 0));
        list.appendChild(h("div", { class: "card" },
          h("div", { class: "card-top" }, h("strong", { text: AJ.val(f.patientLabel) }), h("span", { class: "badge", text: "★".repeat(n) + "☆".repeat(5 - n) })),
          AJ.row("অভিভাবক", f.familyName), AJ.row("সময়", AJ.fmt(f.createdAt)), f.comment ? AJ.row("মন্তব্য", f.comment) : null,
          h("div", { class: "card-actions" }, h("button", { class: "btn btn-danger btn-sm", type: "button", text: "মুছুন", onclick: function () {
            if (!window.confirm("এই মতামতটি মুছে ফেলবেন?")) return;
            db.collection("feedback").doc(f.id).delete().then(loadFeedback).catch(function (err) { AJ.toast(AJ.errText(err)); });
          } }))));
      });
    }).catch(function (err) { warn(list, err); });
  }

  // ================= কার্যক্রমের খাতা =================
  function loadLogs() {
    var list = loading($("logList"));
    db.collection("logs").orderBy("at", "desc").limit(300).get().then(function (snap) {
      logs = rows(snap);
      var sel = $("logFilter"), cur = sel.value, names = {};
      logs.forEach(function (l) { names[l.uid] = l.name || l.uid; });
      AJ.clear(sel).appendChild(h("option", { value: "", text: "সবাই" }));
      Object.keys(names).forEach(function (id) { sel.appendChild(h("option", { value: id, text: names[id] })); });
      if (names[cur] !== undefined) sel.value = cur;
      renderLogs();
    }).catch(function (err) { warn(list, err); });
  }
  function renderLogs() {
    var list = AJ.clear($("logList")), who = $("logFilter").value;
    var items = logs.filter(function (l) { return !who || l.uid === who; });
    if (!items.length) { list.appendChild(h("div", { class: "empty", text: "খাতায় এখনো কিছু লেখা হয়নি।" })); return; }
    items.forEach(function (l) {
      var p = l.patientId ? A.patientById(l.patientId) : null;
      list.appendChild(h("div", { class: "card" },
        h("div", { class: "card-top" }, h("strong", { text: AJ.LOG_ACTIONS[l.action] || AJ.val(l.action) }), h("span", { class: "badge", text: AJ.ROLE_BN[l.role] || AJ.val(l.role) })),
        AJ.row("কে", l.name), AJ.row("কখন", AJ.fmt(l.at)),
        l.patientId ? AJ.row("রোগী", p ? A.label(p) : "(মুছে ফেলা রোগী)") : null,
        l.detail ? AJ.row("বিবরণ", l.detail) : null));
    });
  }

  // ================= CSV ডাউনলোড =================
  function run(btn, fn) {
    var msg = $("expMsg"), old = btn.textContent;
    btn.disabled = true; btn.textContent = "তৈরি হচ্ছে…"; AJ.setMsg(msg, "", true);
    fn().then(function (r) {
      btn.disabled = false; btn.textContent = old;
      AJ.download(r.name + "-" + AJ.today() + ".csv", AJ.csv(r.header, r.rows));
      AJ.setMsg(msg, AJ.bn(r.rows.length) + " টি সারি ডাউনলোড হয়েছে।" + (r.failed ? " " + AJ.bn(r.failed) + " জন রোগীর তথ্য পড়া যায়নি।" : ""), !r.failed);
      AJ.log("export", "", r.name + " " + r.rows.length);
    }).catch(function (err) { btn.disabled = false; btn.textContent = old; AJ.setMsg(msg, AJ.errText(err), false); });
  }
  // প্রতি রোগীর উপ-সংগ্রহ একটি একটি করে পড়া হয় (collectionGroup ইনডেক্স লাগে না)
  function perPatient(sub, make) {
    var out = [], failed = 0, queue = S.patients.slice();
    function worker() {
      var p = queue.shift();
      if (!p) return Promise.resolve();
      return db.collection("patients").doc(p.id).collection(sub).limit(2000).get().then(function (snap) {
        rows(snap).forEach(function (x) { var r = make(p, x); if (r) out.push(r); });
      }).catch(function () { failed++; }).then(worker);
    }
    return Promise.all([worker(), worker(), worker(), worker()]).then(function () { return { rows: out, failed: failed }; });
  }
  function exportPatients() {
    return Promise.resolve({
      name: "patients",
      header: ["রোগীর আইডি", "নাম", "বয়স", "লিঙ্গ", "রক্তের গ্রুপ", "অভিভাবক", "মোবাইল", "ঠিকানা", "প্যাকেজ", "মেয়াদ", "ভর্তির তারিখ", "ছাড়পত্রের তারিখ", "অবস্থা", "রেফার করা ডাক্তার", "নার্স", "রোগের বিবরণ"],
      rows: S.patients.map(function (p) {
        return [p.patientNo, p.name, p.age, p.gender, p.bloodGroup, p.guardianName, A.phoneOf(p), p.address, p.package, p.duration, p.startDate, p.dischargeDate,
          p.status, p.refDoctor, AJ.nurseNames(p), p.condition];
      })
    });
  }
  function exportVisits() {
    return perPatient("visits", function (p, v) {
      return [AJ.iso(v.visitAt), p.patientNo, p.name, v.nurseName, v.service, v.bp, v.sugar, v.medicines,
        v.prescriptionSeen === true ? "দেখা হয়েছে" : "দেখা হয়নি", v.notes];
    }).then(function (r) {
      r.rows.sort(function (a, b) { return String(a[0]).localeCompare(String(b[0])); });
      return { name: "visits", failed: r.failed, rows: r.rows,
        header: ["সময়", "রোগীর আইডি", "রোগী", "নার্স", "সেবা", "রক্তচাপ", "সুগার", "ওষুধ/ইনজেকশন", "প্রেসক্রিপশন", "নোট"] };
    });
  }
  function exportPayments() {
    return perPatient("billing", function (p, b) {
      if (b.type !== "payment") return null;
      return [b.date, b.receiptNo, p.patientNo, p.name, b.amount, AJ.PAY_METHODS[b.method] || b.method, b.note];
    }).then(function (r) {
      r.rows.sort(function (a, b) { return String(a[1]).localeCompare(String(b[1])); });
      return { name: "payments", failed: r.failed, rows: r.rows, header: ["তারিখ", "রিসিট নম্বর", "রোগীর আইডি", "রোগী", "টাকা", "মাধ্যম", "নোট"] };
    });
  }
  function exportAttendance() {
    return db.collection("attendance").orderBy("startAt", "desc").limit(5000).get().then(function (snap) {
      return { name: "attendance", header: ["নার্স", "রোগী", "শুরু", "শেষ", "মোট মিনিট"],
        rows: rows(snap).map(function (a) {
          var s = AJ.toDate(a.startAt), e = AJ.toDate(a.endAt);
          return [a.nurseName, a.patientLabel, AJ.iso(a.startAt), AJ.iso(a.endAt), s && e ? Math.max(0, Math.round((e - s) / 60000)) : ""];
        }) };
    });
  }
  window.AJA3 = { exportPatients: exportPatients };
})();
