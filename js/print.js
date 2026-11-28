/* প্রিন্টের পাতা (শুধু অ্যাডমিন): রোগীর পুরো ফাইল অথবা একটি টাকা জমার রিসিট।
   print.html?pid=<রোগী>            -> রোগীর ফাইল
   print.html?pid=<রোগী>&receipt=<জমার আইডি> -> মানি রিসিট */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$;
  function param(k) { var m = new RegExp("[?&]" + k + "=([^&]*)").exec(window.location.search); return m ? decodeURIComponent(m[1]) : ""; }
  function head(title) {
    return h("div", { class: "p-head" },
      h("h1", { text: "আমার যত্ন নার্সিং হোম সার্ভিস" }),
      h("p", { text: "নওগাঁ সদর, নওগাঁ · মোবাইল: " + AJ.OFFICE }),
      h("p", {}, h("strong", { text: title })));
  }
  function kv(pairs) {
    var box = h("div", { class: "kv" });
    pairs.forEach(function (p) { if (p[1]) box.appendChild(h("div", {}, h("b", { text: p[0] + ": " }), String(p[1]))); });
    return box;
  }
  function table(cols, rows, empty) {
    if (!rows.length) return h("p", { class: "small", text: empty });
    var t = h("table", {}), tr = h("tr", {});
    cols.forEach(function (c) { tr.appendChild(h("th", { text: c })); });
    t.appendChild(tr);
    rows.forEach(function (r) { var x = h("tr", {}); r.forEach(function (c) { x.appendChild(h("td", { text: c === undefined || c === null ? "" : String(c) })); }); t.appendChild(x); });
    return t;
  }
  function docs(snap) { return snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; }); }
  window.AJPrint = { table: table, kv: kv };
  if (!$("paper")) return;
  $("printBtn").addEventListener("click", function () { window.print(); });

  // ভূমিকা যাচাই পার হওয়ার আগে কিছুই পড়া বা দেখানো হয় না
  AJ.guard("admin", function () {
    var db = AJ.db, pid = param("pid"), rid = param("receipt"), paper = $("paper");
    function bad(text) { AJ.clear(paper).appendChild(h("div", { class: "warn-box", text: text })); }
    if (!pid) { bad("কোন রোগীর ফাইল তা বলা হয়নি।"); return; }
    var pref = db.collection("patients").doc(pid);
    Promise.all([pref.get(), pref.collection("private").doc("contact").get()]).then(function (r) {
      if (!r[0].exists) { bad("রোগীটি পাওয়া যায়নি।"); return null; }
      var p = r[0].data(), phone = r[1].exists ? (r[1].data().phone || "") : (p.phone || "");
      return rid ? receipt(p, rid) : file(p, phone);
    }).catch(function (err) { bad(AJ.errText(err)); });

    function receipt(p, id) {
      return pref.collection("billing").doc(id).get().then(function (snap) {
        if (!snap.exists || snap.data().type !== "payment") { bad("রিসিটটি পাওয়া যায়নি।"); return; }
        var b = snap.data();
        document.title = "রিসিট " + (b.receiptNo || "");
        AJ.clear(paper);
        paper.appendChild(head("মানি রিসিট"));
        paper.appendChild(kv([["রিসিট নম্বর", b.receiptNo], ["তারিখ", AJ.dateBn(b.date)], ["রোগীর নাম", p.name], ["রোগীর আইডি", p.patientNo],
          ["অভিভাবক", p.guardianName], ["মাধ্যম", AJ.PAY_METHODS[b.method] || b.method], ["নোট", b.note]]));
        paper.appendChild(h("p", {}, "গৃহীত টাকার পরিমাণ: "));
        paper.appendChild(h("div", { class: "amount", text: AJ.money(b.amount) + " (" + String(b.amount) + " টাকা)" }));
        paper.appendChild(h("div", { class: "sign" }, h("div", { text: "প্রদানকারীর স্বাক্ষর" }), h("div", { text: "গ্রহণকারীর স্বাক্ষর ও সিল" })));
        paper.appendChild(h("p", { class: "small", style: "margin-top:24px", text: "সব পেমেন্ট শুধু অফিসের নম্বরে (" + AJ.OFFICE + ") করুন। এই রিসিট ছাড়া কোনো লেনদেন গ্রহণযোগ্য নয়।" }));
      });
    }

    function file(p, phone) {
      return Promise.all([
        pref.collection("visits").orderBy("visitAt", "desc").limit(1000).get(),
        pref.collection("meds").get(), pref.collection("doses").orderBy("givenAt", "desc").limit(1000).get(),
        pref.collection("tests").get()
      ]).then(function (r) {
        var visits = docs(r[0]), meds = docs(r[1]), doses = docs(r[2]), tests = docs(r[3]);
        document.title = "রোগীর ফাইল " + (p.patientNo || "") + " " + (p.name || "");
        AJ.clear(paper);
        paper.appendChild(head("রোগীর ফাইল"));
        paper.appendChild(h("h2", { text: "ভর্তির তথ্য" }));
        paper.appendChild(kv([["রোগীর নাম", p.name], ["রোগীর আইডি", p.patientNo], ["বয়স", p.age], ["লিঙ্গ", p.gender], ["রক্তের গ্রুপ", p.bloodGroup],
          ["অভিভাবক", p.guardianName], ["মোবাইল", phone], ["ঠিকানা", p.address], ["প্যাকেজ", [p.package, p.duration].filter(Boolean).join(" · ")],
          ["ভর্তির তারিখ", AJ.dateBn(p.startDate)], ["রেফার করা ডাক্তার", p.refDoctor], ["নার্স", AJ.nurseNames(p)], ["রোগের বিবরণ", p.condition]]));
        paper.appendChild(h("h2", { text: "ছাড়পত্রের সারাংশ" }));
        if (p.dischargeDate || p.dischargeCondition || p.dischargeAdvice) {
          paper.appendChild(kv([["ছাড়পত্রের তারিখ", AJ.dateBn(p.dischargeDate)], ["ছাড়পত্রের সময় অবস্থা", p.dischargeCondition], ["পরামর্শ", p.dischargeAdvice]]));
        } else paper.appendChild(h("p", { class: "small", text: "এখনো ছাড়পত্র দেওয়া হয়নি।" }));
        paper.appendChild(h("h2", { text: "ওষুধের চার্ট" }));
        paper.appendChild(table(["ওষুধ", "মাত্রা", "কখন", "সময়কাল", "ডাক্তার", "প্রেসক্রিপশন", "দেওয়া হয়েছে"], meds.map(function (m) {
          var n = doses.filter(function (d) { return d.medId === m.id; }).length;
          return [m.medicine, m.dose, m.schedule, [AJ.dateBn(m.startDate), AJ.dateBn(m.endDate)].filter(Boolean).join(" - "), m.doctor,
            m.prescriptionSeen === true ? "দেখা হয়েছে" : "দেখা হয়নি", AJ.bn(n) + " বার"];
        }), "কোনো ওষুধ লেখা হয়নি।"));
        paper.appendChild(h("h2", { text: "পরীক্ষার রিপোর্ট" }));
        tests.sort(function (a, b) { return String(a.date || "").localeCompare(String(b.date || "")); });
        paper.appendChild(table(["তারিখ", "পরীক্ষা", "ফলাফল", "ল্যাব / ডাক্তার", "মন্তব্য"], tests.map(function (t) {
          return [AJ.dateBn(t.date), t.testName, t.result, t.lab, t.note];
        }), "কোনো রিপোর্ট লেখা হয়নি।"));
        paper.appendChild(h("h2", { text: "সেবার ইতিহাস (" + AJ.bn(visits.length) + " টি)" }));
        visits.reverse();
        paper.appendChild(table(["সময়", "নার্স", "সেবা", "রক্তচাপ", "সুগার", "ওষুধ/ইনজেকশন", "প্রেসক্রিপশন", "নোট"], visits.map(function (v) {
          return [AJ.fmt(v.visitAt), v.nurseName, v.service, v.bp, v.sugar, v.medicines, v.prescriptionSeen === true ? "দেখা হয়েছে" : "দেখা হয়নি", v.notes];
        }), "কোনো ভিজিট লেখা হয়নি।"));
        paper.appendChild(h("div", { class: "sign" }, h("div", { text: "অভিভাবকের স্বাক্ষর" }), h("div", { text: "কর্তৃপক্ষের স্বাক্ষর ও সিল" })));
        paper.appendChild(h("p", { class: "small", style: "margin-top:16px", text: "প্রিন্টের সময়: " + AJ.fmt(new Date()) }));
      });
    }
  });
})();
