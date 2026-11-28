/* আমার যত্ন — রোগীর বাড়তি অংশ: ওষুধের চার্ট, পরীক্ষার রিপোর্ট, বিলের সারাংশ, ডিউটি রোস্টার।
   অ্যাডমিন, নার্স ও পরিবার তিন পাতাই এই ফাইল ব্যবহার করে। সব লেখা textContent দিয়ে বসে। */
(function () {
  "use strict";
  var AJ = window.AJ, h = AJ.h;

  AJ.OFFICE = "01772846012";
  AJ.SHIFTS = ["সকাল", "বিকাল", "রাত", "৬ ঘণ্টা", "১২ ঘণ্টা", "২৪ ঘণ্টা"];
  AJ.PAY_METHODS = { cash: "নগদ", bkash: "বিকাশ", nagad: "নগদ (Nagad)", other: "অন্যান্য" };

  AJ.num = function (v) {
    var n = parseFloat(AJ.asciiDigits(String(v === undefined || v === null ? "" : v)).replace(/[^0-9.]/g, ""));
    return isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
  };
  AJ.money = function (n) {
    n = Number(n) || 0;
    var s = (Math.round(n * 100) / 100).toLocaleString("en-IN");
    return "৳ " + AJ.bn(s);
  };
  AJ.today = function () {
    var d = new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  };
  // YYYY-MM-DD কে বাংলা সংখ্যায় দিন-মাস-বছর
  AJ.dateBn = function (s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
    return m ? AJ.bn(m[3] + "-" + m[2] + "-" + m[1]) : String(s || "");
  };
  // নার্সের পাতায় রোগীর নম্বরের বদলে অফিসের নম্বর
  AJ.officeNote = function () {
    return h("div", { class: "info-box" }, "যোগাযোগের দরকার হলে অফিসে কল করুন: ",
      h("a", { href: "tel:" + AJ.OFFICE, text: AJ.OFFICE }));
  };
  function fail(el) { return function (err) { AJ.clear(el).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); }; }
  function inp(type, max, ph) { return h("input", { type: type, maxlength: max ? String(max) : null, placeholder: ph || null }); }
  function delBtn(ref, text) {
    return h("button", { class: "btn btn-danger btn-sm", type: "button", text: "মুছুন", onclick: function () {
      if (!window.confirm(text)) return;
      ref.delete().then(function () { AJ.toast("মুছে ফেলা হয়েছে।"); if (AJ.log) AJ.log("delete", null, ref.path); })
        .catch(function (err) { AJ.toast(AJ.errText(err), true); });
    } });
  }

  // ---------- ওষুধের চার্ট ----------
  // o = { canAdd, canTick, canDelete, uid, name }
  AJ.medsSection = function (pid, o) {
    var pref = AJ.db.collection("patients").doc(pid);
    var list = h("div", { class: "list" }, h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    var wrap = h("div", {}, h("h3", { class: "sub", text: "ওষুধের চার্ট" }));
    var meds = [], doses = [];

    if (o.canAdd) {
      var f = { medicine: inp("text", 120), dose: inp("text", 80, "যেমন: ১টি / ৫ মি.লি."), schedule: inp("text", 120, "যেমন: দিনে ৩ বার, খাওয়ার পরে"),
        startDate: inp("date"), endDate: inp("date"), doctor: inp("text", 120) };
      var seen = h("input", { type: "checkbox" });
      var msg = h("p", { class: "msg err" });
      var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "ওষুধ যোগ করুন" });
      var form = h("form", { class: "f card" },
        h("label", {}, "ওষুধের নাম *", f.medicine),
        h("div", { class: "two" }, h("label", {}, "মাত্রা", f.dose), h("label", {}, "কখন / দিনে কয়বার", f.schedule)),
        h("div", { class: "two" }, h("label", {}, "শুরুর তারিখ", f.startDate), h("label", {}, "শেষের তারিখ", f.endDate)),
        h("label", {}, "যে ডাক্তার লিখেছেন", f.doctor),
        h("label", { class: "check" }, seen, "রেজিস্টার্ড চিকিৎসকের প্রেসক্রিপশন দেখেছি"),
        btn, msg);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        msg.textContent = "";
        if (!f.medicine.value.trim()) { msg.textContent = "ওষুধের নাম লিখুন।"; return; }
        if (!seen.checked && !window.confirm("প্রেসক্রিপশন দেখার ঘরে টিক দেননি। রেজিস্টার্ড চিকিৎসকের লিখিত প্রেসক্রিপশন ছাড়া ওষুধ দেওয়া নিষিদ্ধ।\n\nতবুও যোগ করলে এটি লাল চিহ্নসহ থাকবে এবং অ্যাডমিন দেখতে পাবেন। যোগ করবেন?")) return;
        var d = { medicine: f.medicine.value.trim(), dose: f.dose.value.trim(), schedule: f.schedule.value.trim(),
          startDate: f.startDate.value, endDate: f.endDate.value, doctor: f.doctor.value.trim(),
          prescriptionSeen: !!seen.checked, flagged: !seen.checked,
          createdAt: AJ.now(), createdBy: o.uid, createdByName: o.name || "" };
        btn.disabled = true;
        pref.collection("meds").add(d).then(function () {
          form.reset(); AJ.toast("ওষুধ যোগ হয়েছে।");
          if (AJ.log) AJ.log("med-add", pid, d.medicine);
        }).catch(function (err) { msg.textContent = AJ.errText(err); }).then(function () { btn.disabled = false; });
      });
      wrap.appendChild(form);
    }
    wrap.appendChild(list);

    function render() {
      AJ.clear(list);
      if (!meds.length) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো ওষুধ লেখা হয়নি।" })); return; }
      meds.forEach(function (m) {
        var given = doses.filter(function (d) { return d.medId === m.id; });
        var card = h("div", { class: "card" + (m.flagged ? " flag" : "") },
          h("div", { class: "card-top" },
            h("strong", { text: AJ.val(m.medicine) }),
            h("span", { class: "badge " + (m.prescriptionSeen === true ? "yes" : "no"), text: m.prescriptionSeen === true ? "প্রেসক্রিপশন দেখা হয়েছে" : "প্রেসক্রিপশন দেখা হয়নি" })),
          AJ.row("মাত্রা", m.dose), AJ.row("কখন", m.schedule),
          AJ.row("সময়কাল", [AJ.dateBn(m.startDate), AJ.dateBn(m.endDate)].filter(Boolean).join(" থেকে ")),
          AJ.row("ডাক্তার", m.doctor),
          m.flagged ? h("div", { class: "warn-box", text: "সতর্কতা: প্রেসক্রিপশন না দেখে এই ওষুধ যোগ করা হয়েছে।" }) : null,
          AJ.row("দেওয়া হয়েছে", given.length ? AJ.bn(given.length) + " বার" : "এখনো দেওয়া হয়নি"));
        given.slice(0, 5).forEach(function (d) {
          card.appendChild(h("div", { class: "small muted", text: "✓ " + AJ.fmt(d.givenAt) + (d.givenByName ? " · " + d.givenByName : "") + (d.note ? " · " + d.note : "") }));
        });
        var acts = [];
        if (o.canTick) acts.push(h("button", { class: "btn btn-main btn-sm", type: "button", text: "এখন দেওয়া হলো ✓", onclick: function () {
          if (!window.confirm("\"" + (m.medicine || "") + "\" এখন দেওয়া হয়েছে বলে লিখবেন?")) return;
          pref.collection("doses").add({ medId: m.id, medicine: m.medicine || "", givenAt: firebase.firestore.Timestamp.fromDate(new Date()),
            givenBy: o.uid, givenByName: o.name || "", note: "", createdAt: AJ.now() })
            .then(function () { AJ.toast("লেখা হয়েছে।"); })
            .catch(function (err) { AJ.toast(AJ.errText(err), true); });
        } }));
        if (o.canDelete) acts.push(delBtn(pref.collection("meds").doc(m.id), "এই ওষুধটি চার্ট থেকে মুছবেন?"));
        if (acts.length) { var a = h("div", { class: "card-actions" }); acts.forEach(function (x) { a.appendChild(x); }); card.appendChild(a); }
        list.appendChild(card);
      });
    }
    var u1 = pref.collection("meds").onSnapshot(function (snap) {
      meds = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      meds.sort(function (a, b) { return String(b.startDate || "").localeCompare(String(a.startDate || "")); });
      render();
    }, fail(list));
    var u2 = pref.collection("doses").orderBy("givenAt", "desc").limit(300).onSnapshot(function (snap) {
      doses = snap.docs.map(function (d) { return d.data(); });
      render();
    }, function () { /* ডোজ পড়া না গেলেও চার্ট দেখাবে */ });
    return { el: wrap, stop: function () { u1(); u2(); } };
  };

  // ---------- পরীক্ষার রিপোর্ট ----------
  AJ.testsSection = function (pid, o) {
    var pref = AJ.db.collection("patients").doc(pid);
    var list = h("div", { class: "list" }, h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    var wrap = h("div", {}, h("h3", { class: "sub", text: "পরীক্ষার রিপোর্ট" }));
    if (o.canAdd) {
      var f = { testName: inp("text", 120, "যেমন: CBC, RBS, X-ray"), date: inp("date"), lab: inp("text", 120), note: inp("text", 500),
        result: h("textarea", { maxlength: "2000", placeholder: "রিপোর্টের ফলাফল লিখুন" }) };
      f.date.value = AJ.today();
      var msg = h("p", { class: "msg err" });
      var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "রিপোর্ট যোগ করুন" });
      var form = h("form", { class: "f card" },
        h("div", { class: "two" }, h("label", {}, "পরীক্ষার নাম *", f.testName), h("label", {}, "তারিখ", f.date)),
        h("label", {}, "ফলাফল", f.result),
        h("div", { class: "two" }, h("label", {}, "ল্যাব / ডাক্তার", f.lab), h("label", {}, "মন্তব্য", f.note)),
        btn, msg);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        msg.textContent = "";
        if (!f.testName.value.trim()) { msg.textContent = "পরীক্ষার নাম লিখুন।"; return; }
        var d = { testName: f.testName.value.trim(), date: f.date.value, result: f.result.value.trim(), lab: f.lab.value.trim(),
          note: f.note.value.trim(), createdAt: AJ.now(), createdBy: o.uid, createdByName: o.name || "" };
        btn.disabled = true;
        pref.collection("tests").add(d).then(function () {
          form.reset(); f.date.value = AJ.today(); AJ.toast("রিপোর্ট যোগ হয়েছে।");
          if (AJ.log) AJ.log("test-add", pid, d.testName);
        }).catch(function (err) { msg.textContent = AJ.errText(err); }).then(function () { btn.disabled = false; });
      });
      wrap.appendChild(form);
    }
    wrap.appendChild(list);
    var u = pref.collection("tests").onSnapshot(function (snap) {
      AJ.clear(list);
      if (snap.empty) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো রিপোর্ট লেখা হয়নি।" })); return; }
      var rows = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      rows.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
      rows.forEach(function (t) {
        list.appendChild(h("div", { class: "card" },
          h("div", { class: "card-top" }, h("strong", { text: AJ.val(t.testName) }), h("span", { class: "badge", text: AJ.dateBn(t.date) })),
          AJ.row("ফলাফল", t.result), AJ.row("ল্যাব / ডাক্তার", t.lab), AJ.row("মন্তব্য", t.note),
          AJ.row("লিখেছেন", t.createdByName),
          o.canDelete ? h("div", { class: "card-actions" }, delBtn(pref.collection("tests").doc(t.id), "এই রিপোর্টটি মুছবেন?")) : null));
      });
    }, fail(list));
    return { el: wrap, stop: u };
  };

  // ---------- বিলের সারাংশ (পরিবার শুধু মোট/জমা/বাকি ও রিসিটের তালিকা দেখে) ----------
  AJ.billSummaryBox = function (pid) {
    var box = h("div", { class: "card" }, h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    AJ.db.collection("patients").doc(pid).collection("private").doc("billSummary").get().then(function (snap) {
      AJ.clear(box);
      if (!snap.exists) { box.appendChild(h("div", { class: "small muted", text: "এখনো কোনো বিল লেখা হয়নি।" })); return; }
      var s = snap.data();
      box.appendChild(AJ.row("মোট বিল", AJ.money(s.total)));
      box.appendChild(AJ.row("জমা দিয়েছেন", AJ.money(s.paid)));
      box.appendChild(AJ.row("বাকি", AJ.money(s.due)));
      (s.receipts || []).slice(0, 30).forEach(function (r) {
        box.appendChild(h("div", { class: "small muted", text: "রিসিট " + (r.no || "") + " · " + AJ.dateBn(r.date) + " · " + AJ.money(r.amount) }));
      });
    }).catch(fail(box));
    return box;
  };

  // ---------- ডিউটি রোস্টারের এক সারি ----------
  AJ.rosterCard = function (r, extra) {
    return h("div", { class: "card" },
      h("div", { class: "card-top" }, h("strong", { text: AJ.dateBn(r.date) }), h("span", { class: "badge", text: AJ.val(r.shift) })),
      AJ.row("নার্স", r.nurseName), AJ.row("রোগী", r.patientLabel), r.note ? AJ.row("নোট", r.note) : null,
      extra ? h("div", { class: "card-actions" }, extra) : null);
  };
})();
