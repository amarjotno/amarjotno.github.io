/* পরিবারের পেজ: শুধু নিজের রোগীর তথ্য ও সেবার ইতিহাস (শুধু পড়া যায়) */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$;
  var PAGE = 30;

  AJ.guard("family", function (user) {
    var db = AJ.db;
    var content = $("content");
    // নিয়ম অনুযায়ী শুধু সেই রোগী আসে যার familyIds-এ এই অ্যাকাউন্ট আছে
    db.collection("patients").where("familyIds", "array-contains", user.uid).get().then(function (snap) {
      AJ.clear(content);
      if (snap.empty) {
        content.appendChild(h("div", { class: "empty", text: "আপনার অ্যাকাউন্টের সাথে এখনো কোনো রোগী যুক্ত করা হয়নি। অ্যাডমিনের সাথে যোগাযোগ করুন।" }));
        return;
      }
      var docs = snap.docs.slice().sort(function (a, b) {
        return String(a.data().name || "").localeCompare(String(b.data().name || ""), "bn");
      });
      docs.forEach(function (d, i) {
        if (i > 0) content.appendChild(h("hr", { class: "sep" }));
        content.appendChild(patientBlock(db, d.id, d.data()));
      });
    }).catch(function (err) {
      AJ.clear(content).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) }));
    });
  });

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
    var sec = h("section", {},
      prof,
      window.AJLOC ? window.AJLOC.distanceBox(id, p).el : null, // নার্স কত দূরে (নার্স "রওনা দিলাম" চাপলে)
      AJ.call ? AJ.call.patientBox(Object.assign({ id: id }, p)) : null, // নার্স / অফিসের সাথে ভিডিও কল
      h("h3", { class: "sub", style: "margin-top:16px", text: "বিল ও পেমেন্ট" }),
      AJ.billSummaryBox(id),
      AJ.bkashBox ? AJ.bkashBox(id, p) : null, // বিকাশে টাকা পাঠিয়ে তথ্য জমা (শুধু দাবি; অফিস গ্রহণ করলে রিসিট হয়)
      h("h3", { class: "sub", style: "margin-top:16px", text: "সেবার ইতিহাস (নতুন থেকে পুরোনো)" }),
      chart ? chart.el : null,
      list, status, h("div", { style: "margin-top:12px" }, more),
      h("hr", { class: "sep" }), AJ.medsSection(id, ro).el,
      h("hr", { class: "sep" }), AJ.testsSection(id, ro).el);
    if (AJ.feedbackBox) { sec.appendChild(h("hr", { class: "sep" })); sec.appendChild(AJ.feedbackBox(id, p)); }
    return sec;
  }
})();
