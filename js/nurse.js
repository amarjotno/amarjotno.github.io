/* নার্স প্যানেল: শুধু নিজের দায়িত্বের রোগী, ভিজিট লেখা, নিজের সেবার রেকর্ড, নিজের সিভি */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$;
  var db, me, profile;
  var patients = [];

  AJ.guard("nurse", function (user, p) {
    me = user; profile = p; db = AJ.db;
    bindTabs();
    mountProfile();
    if (window.AJLOC) window.AJLOC.cleanupStale(); // আগেরবার পাতা বন্ধ হয়ে গিয়ে পড়ে থাকা অবস্থান মুছে ফেলা
    // নিয়ম অনুযায়ী শুধু সেই রোগী আসে যার nurseIds-এ এই নার্স আছে
    db.collection("patients").where("nurseIds", "array-contains", me.uid).onSnapshot(function (snap) {
      patients = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      patients.sort(function (a, b) {
        var sa = a.status === "closed" ? 1 : 0, sb = b.status === "closed" ? 1 : 0;
        if (sa !== sb) return sa - sb;
        return String(a.name || "").localeCompare(String(b.name || ""), "bn");
      });
      render();
      if (!gotPatients) { gotPatients = true; if ((!AJ.panel || AJ.panel.current() === "records") && !recordsLoaded) loadRecords(); }
    }, function (err) {
      AJ.clear($("patientList")).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) }));
    });
  });

  // ---------- ট্যাব ----------
  var recordsLoaded = false, gotPatients = false;
  function bindTabs() {
    // ভাগ দেখানো/লুকানো, নিচের মেনু, # ঠিকানা ও শেষ খোলা ভাগ মনে রাখা: js/panel.js
    if (AJ.panel) AJ.panel.init({ key: "nurse", def: "patients", onShow: onTab });
    else loadDuty(); // panel.js না এলে সব ভাগ এক পাতায় দেখায়; ডিউটি তখনই লোড হয়
    $("recordsReload").addEventListener("click", function () { loadRecords(); });
  }

  function onTab(name) {
    if (name === "records" && !recordsLoaded && gotPatients) loadRecords(); // রোগীর তালিকা আসার আগে খুললে তালিকা এলে লোড হয়
    if (name === "duty") loadDuty();
  }

  // ---------- আমার ডিউটি (রোস্টার) ----------
  function loadDuty() {
    var list = AJ.clear($("dutyList"));
    list.appendChild(h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    // শুধু নিজের ডিউটি চাওয়া হয়; নিয়ম অন্য কারও ডিউটি দেয় না
    db.collection("roster").where("nurseId", "==", me.uid).get().then(function (snap) {
      AJ.clear(list);
      var rows = snap.docs.map(function (d) { return d.data(); });
      rows.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
      if (!rows.length) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো ডিউটি দেওয়া হয়নি।" })); return; }
      var today = AJ.today();
      var next = rows.filter(function (r) { return String(r.date) >= today; }).reverse();
      var past = rows.filter(function (r) { return String(r.date) < today; }).slice(0, 60);
      if (next.length) list.appendChild(h("h3", { class: "sub", text: "আজ ও সামনের ডিউটি" }));
      next.forEach(function (r) { list.appendChild(AJ.rosterCard(r)); });
      if (past.length) list.appendChild(h("h3", { class: "sub", text: "আগের ডিউটি" }));
      past.forEach(function (r) { list.appendChild(AJ.rosterCard(r)); });
    }).catch(function (err) { AJ.clear(list).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
  }

  // ---------- আমার সেবার রেকর্ড ----------
  // প্রতিটি নিজের রোগীর সাম্প্রতিক ভিজিট পড়ে শুধু নিজের লেখাগুলো রাখা হয় (আলাদা ইনডেক্স লাগে না)
  function loadRecords() {
    var list = AJ.clear($("recordList"));
    list.appendChild(h("div", { class: "loading", text: "লোড হচ্ছে…" }));
    var btn = $("recordsReload");
    btn.disabled = true;
    var all = [], failed = 0;
    Promise.all(patients.map(function (p) {
      return db.collection("patients").doc(p.id).collection("visits").orderBy("visitAt", "desc").limit(50).get()
        .then(function (snap) {
          snap.docs.forEach(function (d) {
            var v = d.data();
            if (v.nurseId !== me.uid) return;
            all.push({ v: v, label: (p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : ""), ms: (AJ.toDate(v.visitAt) || new Date(0)).getTime() });
          });
        }, function () { failed++; });
    })).then(function () {
      recordsLoaded = true; btn.disabled = false;
      all.sort(function (a, b) { return b.ms - a.ms; });
      AJ.clear(list);
      if (failed) list.appendChild(h("div", { class: "warn-box", text: AJ.bn(failed) + " জন রোগীর রেকর্ড লোড করা যায়নি। \"আবার লোড করুন\" চাপুন।" }));
      if (!all.length) { list.appendChild(h("div", { class: "empty", text: "আপনার লেখা কোনো সেবার রেকর্ড এখনো নেই।" })); return; }
      list.appendChild(h("div", { class: "small muted", text: "মোট " + AJ.bn(all.length) + " টি রেকর্ড" }));
      all.slice(0, 200).forEach(function (x) { list.appendChild(AJ.visitCard(x.v, null, x.label)); });
    });
  }

  // ---------- আমার প্রোফাইল / সিভি ----------
  function mountProfile() {
    var mount = AJ.clear($("profileMount"));
    var phone = h("input", { type: "tel", maxlength: "30", value: profile.phone || "" });
    var cv = AJ.cvFields(profile);
    var msg = h("p", { class: "msg" });
    var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "সিভি সংরক্ষণ করুন" });
    var form = h("form", { class: "f card" },
      AJ.row("নাম", profile.name),
      AJ.row("ইমেইল", profile.email || me.email),
      h("div", { class: "small muted", text: "নাম বা ইমেইল বদলাতে হলে অ্যাডমিনকে জানান।" }),
      h("label", {}, "মোবাইল নম্বর", phone),
      cv.el,
      h("div", { class: "info-box", text: "সিভি বদলালে তা অ্যাডমিন দেখতে পান। ওয়েবসাইটের \"আমাদের টিম\" অংশে নতুন তথ্য দেখাতে অ্যাডমিনের অনুমোদন লাগে।" }),
      btn, msg);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var v = cv.values();
      var err = AJ.cvError(v);
      if (err) { msg.textContent = err; return; }
      var up = {
        phone: AJ.asciiDigits(phone.value.trim()), address: v.address, qualification: v.qualification,
        bnmcNo: v.bnmcNo, experience: v.experience, about: v.about, photo: v.photo, updatedAt: AJ.now()
      };
      btn.disabled = true;
      db.collection("users").doc(me.uid).update(up).then(function () {
        Object.keys(up).forEach(function (k) { if (k !== "updatedAt") profile[k] = up[k]; });
        msg.className = "msg ok"; msg.textContent = "সিভি সংরক্ষণ হয়েছে।";
      }).catch(function (err2) { msg.textContent = AJ.errText(err2); })
        .then(function () { btn.disabled = false; });
    });
    mount.appendChild(form);
  }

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
        AJ.row("রোগীর আইডি", p.patientNo),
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
        var w = visits.add(d).then(function (r) { if (AJ.log) AJ.log("visit-add", p.id, d.service); return r; });
        // ইন্টারনেট না থাকলে লেখাটি এই ফোনে জমা থাকে এবং সংযোগ ফিরলে নিজে থেকে সার্ভারে যায়; ততক্ষণ ফর্ম আটকে থাকে না
        if (AJ.offline && AJ.offline() && AJ.canQueue && AJ.canQueue()) {
          w.catch(function (err) { AJ.toast("একটি ভিজিট সার্ভারে জমা হয়নি: " + AJ.errText(err), true); });
          AJ.toast("ইন্টারনেট নেই। ভিজিটটি এই ফোনে রাখা হয়েছে; সংযোগ ফিরলে নিজে থেকে জমা হবে।");
          return Promise.resolve();
        }
        return w;
      }
    });
    var chart = AJ.vitalsMount ? AJ.vitalsMount() : null; // রক্তচাপ ও সুগারের গ্রাফ
    var o = { canAdd: true, canTick: true, canDelete: false, uid: me.uid, name: profile.name || "" };
    var meds = AJ.medsSection(p.id, o), tests = AJ.testsSection(p.id, o);
    var body = h("div", {},
      AJ.patientProfile(p),
      AJ.officeNote(),
      h("div", { class: "info-box", text: "মনে রাখুন: রেজিস্টার্ড চিকিৎসকের লিখিত প্রেসক্রিপশন ছাড়া কোনো ইনজেকশন বা ওষুধ দেওয়া নিষিদ্ধ। প্রতিটি সেবার তথ্য এখানে লিখে রাখুন।" }),
      h("h3", { class: "sub", text: "নতুন ভিজিট লিখুন" }),
      form,
      h("hr", { class: "sep" }),
      h("h3", { class: "sub", text: "আগের ভিজিট" }),
      chart ? chart.el : null,
      visitList,
      h("hr", { class: "sep" }), meds.el,
      h("hr", { class: "sep" }), tests.el);
    if (window.AJ.attendanceBox) body.insertBefore(AJ.attendanceBox(p, me, profile), body.children[2]);
    if (window.AJLOC) body.insertBefore(window.AJLOC.nurseBox(p), body.children[2]); // পথ ও "রওনা দিলাম" (হাজিরার উপরে)
    if (AJ.call) body.insertBefore(AJ.call.patientBox(p), body.children[2]); // রোগীর পরিবার / অফিসের সাথে ভিডিও কল
    // includeMetadataChanges: জমার অপেক্ষায় থাকা লেখা সার্ভারে পৌঁছালে চিহ্নটি নিজে থেকে সরে যায়
    var unsub = visits.orderBy("visitAt", "desc").limit(50).onSnapshot({ includeMetadataChanges: true }, function (snap) {
      AJ.clear(visitList);
      if (chart) chart.update(snap.docs.map(function (d) { return d.data(); }));
      if (snap.empty) { visitList.appendChild(h("div", { class: "empty", text: "এখনো কোনো ভিজিট লেখা হয়নি।" })); return; }
      snap.docs.forEach(function (d) {
        var waiting = d.metadata && d.metadata.hasPendingWrites;
        var card = AJ.visitCard(d.data({ serverTimestamps: "estimate" }));
        if (waiting) card.insertBefore(h("div", { class: "badge warn pending-sync", text: "জমার অপেক্ষায় (ইন্টারনেট ফিরলে সার্ভারে যাবে)" }), card.firstChild);
        visitList.appendChild(card);
      });
    }, function (err) {
      AJ.clear(visitList).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) }));
    });
    AJ.openSheet("রোগী: " + (p.name || ""), body, function () { unsub(); meds.stop(); tests.stop(); });
  }
})();
