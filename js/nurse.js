/* নার্স প্যানেল: শুধু নিজের দায়িত্বের রোগী, ভিজিট লেখা */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$;
  var db, me, profile;
  var patients = [];

  AJ.guard("nurse", function (user, p) {
    me = user; profile = p; db = AJ.db;
    // নিয়ম অনুযায়ী শুধু সেই রোগী আসে যার nurseIds-এ এই নার্স আছে
    db.collection("patients").where("nurseIds", "array-contains", me.uid).onSnapshot(function (snap) {
      patients = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      patients.sort(function (a, b) {
        var sa = a.status === "closed" ? 1 : 0, sb = b.status === "closed" ? 1 : 0;
        if (sa !== sb) return sa - sb;
        return String(a.name || "").localeCompare(String(b.name || ""), "bn");
      });
      render();
    }, function (err) {
      AJ.clear($("patientList")).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) }));
    });
  });

  function render() {
    var list = AJ.clear($("patientList"));
    if (!patients.length) {
      list.appendChild(h("div", { class: "empty", text: "এখনো কোনো রোগীর দায়িত্ব দেওয়া হয়নি। অ্যাডমিনের সাথে যোগাযোগ করুন।" }));
      return;
    }
    patients.forEach(function (p) {
      var st = p.status === "closed" ? "closed" : "active";
      list.appendChild(h("article", { class: "card clickable st-" + st, tabindex: "0", role: "button",
        onclick: function () { openPatient(p); },
        onkeydown: function (e) { if (e.key === "Enter") openPatient(p); } },
        h("div", { class: "card-top" },
          h("h4", { text: AJ.val(p.name) }),
          h("span", { class: "badge " + st, text: AJ.PATIENT_STATUS[st] })),
        AJ.row("ঠিকানা", p.address),
        AJ.row("প্যাকেজ", [p.package, p.duration].filter(Boolean).join(" · ")),
        h("div", { class: "card-actions" }, h("span", { class: "btn btn-main btn-sm", text: "ভিজিট লিখুন / ইতিহাস দেখুন" }))));
    });
  }

  function openPatient(p) {
    var visitList = h("div", { class: "list" }, h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    var visits = db.collection("patients").doc(p.id).collection("visits");
    var form = AJ.visitForm({
      onSubmit: function (d) {
        d.nurseId = me.uid;
        d.nurseName = profile.name || "";
        d.createdAt = AJ.now();
        d.createdBy = me.uid;
        return visits.add(d);
      }
    });
    var body = h("div", {},
      AJ.patientProfile(p),
      h("div", { class: "info-box", text: "মনে রাখুন: রেজিস্টার্ড চিকিৎসকের লিখিত প্রেসক্রিপশন ছাড়া কোনো ইনজেকশন বা ওষুধ দেওয়া নিষিদ্ধ। প্রতিটি সেবার তথ্য এখানে লিখে রাখুন।" }),
      h("h3", { class: "sub", text: "নতুন ভিজিট লিখুন" }),
      form,
      h("hr", { class: "sep" }),
      h("h3", { class: "sub", text: "আগের ভিজিট" }),
      visitList);
    var unsub = visits.orderBy("visitAt", "desc").limit(50).onSnapshot(function (snap) {
      AJ.clear(visitList);
      if (snap.empty) { visitList.appendChild(h("div", { class: "empty", text: "এখনো কোনো ভিজিট লেখা হয়নি।" })); return; }
      snap.docs.forEach(function (d) { visitList.appendChild(AJ.visitCard(d.data())); });
    }, function (err) {
      AJ.clear(visitList).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) }));
    });
    AJ.openSheet("রোগী: " + (p.name || ""), body, function () { unsub(); });
  }
})();
