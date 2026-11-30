/* পরিবারের পেজ: শুধু নিজের রোগীর তথ্য ও সেবার ইতিহাস (শুধু পড়া যায়) */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$;
  var PAGE = 30;

  AJ.guard("family", function (user) {
    var db = AJ.db;
    var content = $("content");
    // পাতাটি ছয় ভাগে দেখানো হয় (js/panel.js): রোগীর তথ্য, সেবার রেকর্ড, ওষুধ ও রিপোর্ট, বিল ও পেমেন্ট, ভিডিও কল ও টিকিট, মতামত
    if (AJ.panel) AJ.panel.init({ key: "family", def: "info" });
    var SLOTS = ["secVisits", "secMeds", "secBill", "secCalls", "secFeedback"];
    function others(text) { // রোগী না থাকলে বা লোড না হলে বাকি ভাগগুলোর লেখা
      SLOTS.forEach(function (id) { var el = $(id); if (!el) return; AJ.clear(el); if (text) el.appendChild(h("div", { class: "empty", text: text })); });
    }
    // নিয়ম অনুযায়ী শুধু সেই রোগী আসে যার familyIds-এ এই অ্যাকাউন্ট আছে
    db.collection("patients").where("familyIds", "array-contains", user.uid).get().then(function (snap) {
      AJ.clear(content);
      if (snap.empty) {
        content.appendChild(h("div", { class: "empty", text: "আপনার অ্যাকাউন্টের সাথে এখনো কোনো রোগী যুক্ত করা হয়নি। অ্যাডমিনের সাথে যোগাযোগ করুন।" }));
        others("এখনো কোনো রোগী যুক্ত করা হয়নি।");
        return;
      }
      others("");
      var docs = snap.docs.slice().sort(function (a, b) {
        return String(a.data().name || "").localeCompare(String(b.data().name || ""), "bn");
      });
      docs.forEach(function (d, i) {
        // একাধিক রোগী থাকলে প্রতিটি ভাগে রোগীর নাম দিয়ে আলাদা করা হয়
        var parts = patientBlock(db, d.id, d.data());
        Object.keys(parts).forEach(function (id) {
          var slot = $(id); if (!slot) return;
          if (i > 0) slot.appendChild(h("hr", { class: "sep" }));
          if (docs.length > 1) slot.appendChild(h("h3", { class: "p-pt", text: "রোগী: " + AJ.val(d.data().name) }));
          slot.appendChild(parts[id]);
        });
        dueBadge(db, d.id);
      });
    }).catch(function (err) {
      AJ.clear(content).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) }));
      others("তথ্য লোড করা যায়নি।");
    });
  });

  // বাকি টাকা থাকলে "বিল ও পেমেন্ট" মেনুতে চিহ্ন (একটি ছোট ডকুমেন্ট পড়া)
  var dueAny = false;
  function dueBadge(db, id) {
    if (!AJ.panel) return;
    db.collection("patients").doc(id).collection("private").doc("billSummary").get().then(function (snap) {
      if (snap.exists && Number(snap.data().due) > 0 && !dueAny) { dueAny = true; AJ.panel.badge("bill", "!"); }
    }).catch(function () { /* চিহ্ন ছাড়াই চলবে */ });
  }

  // এক রোগীর সব অংশ, ভাগ অনুযায়ী: { content: রোগীর তথ্য, secVisits, secMeds, secBill, secCalls, secFeedback }
  function patientBlock(db, id, p) {
    var list = h("div", { class: "list" });
    var status = h("div", { class: "loading", text: "লোড হচ্ছে…" });
    var more = h("button", { class: "btn btn-soft btn-block hidden", type: "button", text: "আরও পুরোনো রেকর্ড দেখুন" });
    var last = null, count = 0;
    var chart = AJ.vitalsMount ? AJ.vitalsMount() : null, seen = []; // রক্তচাপ ও সুগারের গ্রাফ (লোড হওয়া রেকর্ড থেকে)
    var base = db.collection("patients").doc(id).collection("visits").orderBy("visitAt", "desc");

    function load() {
      more.disabled = true;
      var q = last ? base.startAfter(last).limit(PAGE) : base.limit(PAGE);
      q.get().then(function (snap) {
        status.classList.add("hidden");
        snap.docs.forEach(function (d) { list.appendChild(AJ.visitCard(d.data())); seen.push(d.data()); count++; });
        if (chart) chart.update(seen);
        if (snap.docs.length) last = snap.docs[snap.docs.length - 1];
        if (!count) { status.className = "empty"; status.textContent = "এখনো কোনো সেবার রেকর্ড লেখা হয়নি।"; }
        more.classList.toggle("hidden", snap.docs.length < PAGE);
        more.disabled = false;
      }).catch(function (err) {
        status.className = "warn-box"; status.textContent = AJ.errText(err);
        more.disabled = false;
      });
    }
    more.addEventListener("click", load);
    load();

    // নিজের রোগীর যোগাযোগের নম্বর গোপন অংশ থেকে আসে (নিয়ম অন্য রোগীরটি দেয় না)
    var prof = h("div", {}, AJ.patientProfile(p));
    db.collection("patients").doc(id).collection("private").doc("contact").get().then(function (snap) {
      if (snap.exists && snap.data().phone) { AJ.clear(prof).appendChild(AJ.patientProfile(p, { phone: snap.data().phone })); }
    }).catch(function () { /* নম্বর ছাড়াই দেখাবে */ });
    var ro = { canAdd: false, canTick: false, canDelete: false };
    return {
      content: h("section", {},
        prof,
        window.AJLOC ? window.AJLOC.distanceBox(id, p).el : null), // নার্স কত দূরে (নার্স "রওনা দিলাম" চাপলে)
      secCalls: h("div", {},
        AJ.call ? AJ.call.patientBox(Object.assign({ id: id }, p)) : h("div", { class: "empty", text: "ভিডিও কল এখন পাওয়া যাচ্ছে না।" })), // নার্স / অফিসের সাথে ভিডিও কল
      secBill: h("div", {},
        AJ.billSummaryBox(id),
        AJ.bkashBox ? AJ.bkashBox(id, p) : null), // বিকাশে টাকা পাঠিয়ে তথ্য জমা (শুধু দাবি; অফিস গ্রহণ করলে রিসিট হয়)
      secVisits: h("div", {},
        h("h3", { class: "sub", text: "সেবার ইতিহাস (নতুন থেকে পুরোনো)" }),
        chart ? chart.el : null,
        list, status, h("div", { style: "margin-top:12px" }, more)),
      secMeds: h("div", {}, AJ.medsSection(id, ro).el, h("hr", { class: "sep" }), AJ.testsSection(id, ro).el),
      secFeedback: h("div", {}, AJ.feedbackBox ? AJ.feedbackBox(id, p) : h("div", { class: "empty", text: "মতামত দেওয়ার ব্যবস্থা এখন পাওয়া যাচ্ছে না।" }))
    };
  }
})();
