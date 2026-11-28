/* অ্যাডমিন প্যানেল: বুকিং, রোগী, ভিজিট, ব্যবহারকারী, নোটিশ */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$;
  var db, me, profile;
  var FV = null;

  var S = {
    bookings: [], patients: [], users: [],
    bookingFilter: "new", patientFilter: "active", patientSearch: ""
  };
  var BOOKING_STATUS = { "new": "নতুন", confirmed: "নিশ্চিত", done: "সম্পন্ন", cancelled: "বাতিল" };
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
  });

  // ---------- ট্যাব ----------
  function bindTabs() {
    var tabs = document.querySelectorAll("#tabs .tab");
    tabs.forEach(function (t) {
      t.addEventListener("click", function () {
        tabs.forEach(function (x) { x.classList.toggle("active", x === t); });
        ["bookings", "patients", "users", "notice"].forEach(function (name) {
          $("tab-" + name).classList.toggle("hidden", name !== t.dataset.tab);
        });
      });
    });
  }

  // ---------- লাইভ ডেটা ----------
  function listen() {
    db.collection("bookings").orderBy("createdAt", "desc").limit(300).onSnapshot(function (snap) {
      S.bookings = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      renderBookings();
    }, function (err) { showListError("bookingList", err); });

    db.collection("patients").onSnapshot(function (snap) {
      S.patients = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      S.patients.sort(function (a, b) { return String(a.name || "").localeCompare(String(b.name || ""), "bn"); });
      renderPatients(); renderUsers();
    }, function (err) { showListError("patientList", err); });

    db.collection("users").onSnapshot(function (snap) {
      S.users = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      S.users.sort(function (a, b) { return String(a.name || "").localeCompare(String(b.name || ""), "bn"); });
      renderUsers(); renderPatients();
    }, function (err) { showListError("userList", err); });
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
    var counts = { all: S.bookings.length, "new": 0, confirmed: 0, done: 0, cancelled: 0 };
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
      db.collection("bookings").doc(b.id).update({ status: next, updatedAt: AJ.now(), updatedBy: me.uid })
        .then(function () { AJ.toast("বুকিংয়ের অবস্থা: " + BOOKING_STATUS[next]); })
        .catch(function (err) { sel.value = st; AJ.toast(AJ.errText(err), true); })
        .then(function () { sel.disabled = false; });
    });
    return h("article", { class: "card st-" + st },
      h("div", { class: "card-top" },
        h("strong", { text: b.bookingNo || b.id }),
        h("span", { class: "badge " + st, text: BOOKING_STATUS[st] })),
      h("h4", { text: AJ.val(b.name) }),
      AJ.row("মোবাইল", b.phone, AJ.telHref(b.phone)),
      AJ.row("ঠিকানা", b.address),
      AJ.row("প্যাকেজ", [b.package, b.duration].filter(Boolean).join(" · ")),
      b.message ? AJ.row("অতিরিক্ত", b.message) : null,
      AJ.row("সময়", AJ.fmt(b.createdAt)),
      h("div", { class: "card-actions" },
        sel,
        h("button", { class: "btn btn-soft btn-sm", type: "button", text: "রোগী হিসেবে যোগ করুন",
          onclick: function () { patientSheet(null, b); } }),
        h("button", { class: "btn btn-danger btn-sm", type: "button", text: "মুছুন",
          onclick: function () {
            if (!window.confirm("বুকিং " + (b.bookingNo || b.id) + " স্থায়ীভাবে মুছে ফেলবেন?")) return;
            db.collection("bookings").doc(b.id).delete()
              .then(function () { AJ.toast("বুকিং মুছে ফেলা হয়েছে।"); })
              .catch(function (err) { AJ.toast(AJ.errText(err), true); });
          } })));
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
        AJ.asciiDigits(p.phone || "").indexOf(qd) !== -1;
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
        AJ.row("মোবাইল", p.phone),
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
        bookingNo: fromBooking.bookingNo || fromBooking.id || "" };
    }
    var f = {
      name: h("input", { type: "text", required: true, maxlength: "80", value: p.name || "" }),
      age: h("input", { type: "text", maxlength: "20", inputmode: "numeric", value: p.age || "" }),
      gender: selectOf(["পুরুষ", "মহিলা", "অন্যান্য"], p.gender || "", true),
      guardianName: h("input", { type: "text", maxlength: "80", value: p.guardianName || "" }),
      phone: h("input", { type: "tel", required: true, maxlength: "30", value: p.phone || "" }),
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
      h("label", {}, "রোগের বিবরণ / বিশেষ প্রয়োজন", f.condition),
      h("div", { class: "two" }, h("label", {}, "প্যাকেজ", f.package), h("label", {}, "সময়কাল", f.duration)),
      h("div", { class: "two" }, h("label", {}, "রক্তের গ্রুপ", f.bloodGroup), h("label", {}, "রেফার করা ডাক্তার", f.refDoctor)),
      h("div", { class: "two" }, h("label", {}, "ভর্তির তারিখ (সেবা শুরু)", f.startDate), h("label", {}, "ছাড়পত্রের তারিখ", f.dischargeDate)),
      h("label", {}, "অবস্থা", f.status),
      h("fieldset", {}, h("legend", { text: "দায়িত্বপ্রাপ্ত নার্স" }), nurseChecks.el),
      h("fieldset", {}, h("legend", { text: "যে পরিবারের অ্যাকাউন্ট এই রোগীর তথ্য দেখতে পারবে" }), familyChecks.el),
      btn, msg);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      if (!f.name.value.trim() || !f.phone.value.trim() || !f.address.value.trim()) {
        msg.textContent = "রোগীর নাম, মোবাইল নম্বর ও ঠিকানা দিতে হবে।"; return;
      }
      var nurseIds = nurseChecks.values(), familyIds = familyChecks.values();
      var names = {};
      nurseIds.forEach(function (id) { var u = userById(id); names[id] = u ? (u.name || "") : ""; });
      var data = {
        name: f.name.value.trim(), age: f.age.value.trim(), gender: f.gender.value,
        guardianName: f.guardianName.value.trim(), phone: AJ.asciiDigits(f.phone.value.trim()),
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
      if (isNew) { data.createdAt = AJ.now(); data.createdBy = me.uid; batch.set(ref, data); }
      else batch.update(ref, data);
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
          return db.collection("patients").doc(patient.id).collection("visits").add(d);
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
      body.appendChild(visitList);
      unsub = db.collection("patients").doc(patient.id).collection("visits")
        .orderBy("visitAt", "desc").limit(200).onSnapshot(function (snap) {
          AJ.clear(visitList);
          if (snap.empty) { visitList.appendChild(h("div", { class: "empty", text: "এখনো কোনো ভিজিট লেখা হয়নি।" })); return; }
          snap.docs.forEach(function (d) {
            var v = d.data();
            visitList.appendChild(AJ.visitCard(v, h("button", { class: "btn btn-danger btn-sm", type: "button", text: "এই রেকর্ড মুছুন",
              onclick: function () {
                if (!window.confirm("এই ভিজিট রেকর্ডটি স্থায়ীভাবে মুছে ফেলবেন?")) return;
                d.ref.delete().then(function () { AJ.toast("রেকর্ড মুছে ফেলা হয়েছে।"); })
                  .catch(function (err) { AJ.toast(AJ.errText(err), true); });
              } })));
          });
        }, function (err) { AJ.clear(visitList).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
    }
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
        function wipeVisits() {
          return pref.collection("visits").limit(400).get().then(function (snap) {
            if (snap.empty) return null;
            var b = db.batch();
            snap.docs.forEach(function (d) { b.delete(d.ref); });
            return b.commit().then(wipeVisits);
          });
        }
        wipeVisits().then(function () {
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
          AJ.toast("রোগী মুছে ফেলা হয়েছে।");
          AJ.closeSheet();
        }).catch(function (err) { delBtn.disabled = false; delMsg.textContent = AJ.errText(err); });
      });
      body.appendChild(h("hr", { class: "sep" }));
      body.appendChild(delBtn);
      body.appendChild(delMsg);
    }
    AJ.openSheet(isNew ? "নতুন রোগী ভর্তি" : "রোগী: " + (patient.name || "") + (patient.patientNo ? " (" + patient.patientNo + ")" : ""), body, function () { if (unsub) unsub(); });
  }

  // ================= ব্যবহারকারী =================
  function renderUsers() {
    var list = AJ.clear($("userList"));
    if (!S.users.length) { list.appendChild(h("div", { class: "empty", text: "কোনো ব্যবহারকারী নেই।" })); return; }
    S.users.forEach(function (u) {
      var linked = (u.patientIds || []).map(function (id) { var p = patientById(id); return p ? p.name : null; }).filter(Boolean);
      list.appendChild(h("article", { class: "card clickable", tabindex: "0", role: "button",
        onclick: function () { editUserSheet(u); },
        onkeydown: function (e) { if (e.key === "Enter") editUserSheet(u); } },
        h("div", { class: "card-top" },
          h("h4", { text: AJ.val(u.name) }),
          h("span", {},
            h("span", { class: "badge", text: AJ.ROLE_LABEL[u.role] || "অজানা" }), " ",
            h("span", { class: "badge " + (u.active === true ? "yes" : "off"), text: u.active === true ? "চালু" : "বন্ধ" }))),
        AJ.row("ইমেইল", u.email),
        u.phone ? AJ.row("মোবাইল", u.phone) : null,
        u.role !== "admin" ? AJ.row("রোগী", linked.length ? linked.join(", ") : "সংযুক্ত নেই") : null));
    });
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
    return app.auth();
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
      patient.appendChild(h("option", { value: p.id, text: (p.name || "") + (p.phone ? " · " + p.phone : "") }));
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
    function showDone(data, password) {
      var loginUrl = new URL("login.html", window.location.href).href;
      var text = "আমার যত্ন - লগইন তথ্য\nলিংক: " + loginUrl + "\nইমেইল: " + data.email + "\nসাময়িক পাসওয়ার্ড: " + password + "\nলগইনের পরে \"পাসওয়ার্ড\" বোতাম থেকে নিজের পাসওয়ার্ড বসিয়ে নিন।";
      AJ.clear(result);
      result.appendChild(h("div", { class: "ok-box" },
        h("strong", { text: "অ্যাকাউন্ট খোলা হয়েছে।" }),
        h("div", { text: "ইমেইল: " + data.email }),
        h("div", { text: "সাময়িক পাসওয়ার্ড: " + password }),
        h("div", { class: "small", text: "এই পাসওয়ার্ড আর দেখানো হবে না। এখনই কপি করে ব্যবহারকারীকে দিন।" }),
        h("div", { class: "card-actions" },
          h("button", { class: "btn btn-soft btn-sm", type: "button", text: "লগইন তথ্য কপি করুন", onclick: function () {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).then(function () { AJ.toast("কপি হয়েছে।"); }, function () { AJ.toast("কপি করা যায়নি। হাতে লিখে নিন।", true); });
            } else AJ.toast("কপি করা যায়নি। হাতে লিখে নিন।", true);
          } }))));
      form.querySelectorAll("input, select, button[type=submit]").forEach(function (el) { el.disabled = true; });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var data = {
        name: name.value.trim(), email: email.value.trim().toLowerCase(), phone: AJ.asciiDigits(phone.value.trim()),
        role: role.value, active: true, patientIds: [], createdAt: AJ.now(), createdBy: me.uid
      };
      var pid = role.value === "admin" ? "" : patient.value;
      if (!data.name || !data.email) { msg.textContent = "নাম ও ইমেইল দিন।"; return; }
      if (pw.value.length < 8) { msg.textContent = "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।"; return; }
      if (data.role === "family" && !pid) { msg.textContent = "পরিবারের অ্যাকাউন্টের জন্য রোগী বেছে নিন।"; return; }
      if (data.role === "admin" && !window.confirm("অ্যাডমিন অ্যাকাউন্ট সব রোগীর তথ্য দেখতে ও বদলাতে পারবে। নিশ্চিত?")) return;
      if (pid) data.patientIds = [pid];
      btn.disabled = true;

      if (pending && pending.email === data.email) {
        saveProfile(pending.uid, data, pid).then(function () { showDone(data, pending.password); pending = null; })
          .catch(function (err) { btn.disabled = false; msg.textContent = AJ.errText(err); });
        return;
      }
      var sAuth = secondaryAuth();
      var password = pw.value;
      sAuth.setPersistence(firebase.auth.Auth.Persistence.NONE)
        .then(function () { return sAuth.createUserWithEmailAndPassword(data.email, password); })
        .then(function (cred) {
          var uid = cred.user.uid;
          pending = { uid: uid, email: data.email, password: password };
          return sAuth.signOut().catch(function () { /* ignore */ }).then(function () { return saveProfile(uid, data, pid); });
        })
        .then(function () { showDone(data, password); pending = null; })
        .catch(function (err) {
          btn.disabled = false;
          if (pending) {
            email.readOnly = true; pw.readOnly = true;
            msg.textContent = "লগইন তৈরি হয়েছে, কিন্তু অনুমতি সংরক্ষণ হয়নি। আবার \"অ্যাকাউন্ট খুলুন\" চাপুন। (" + AJ.errText(err) + ")";
          } else msg.textContent = AJ.errText(err);
        });
    });
    syncRole();
    AJ.openSheet("নতুন অ্যাকাউন্ট", form);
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

    var form = h("form", { class: "f" },
      AJ.row("ইমেইল", u.email),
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
      h("div", { class: "info-box", text: "অ্যাকাউন্ট পুরোপুরি মুছতে চাইলে Firebase Console > Authentication থেকে মুছতে হবে। এখানে \"চালু\" টিক তুলে দিলেই প্রবেশ বন্ধ হয়ে যায়।" }));

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var newName = name.value.trim();
      if (!newName) { msg.textContent = "নাম দিন।"; return; }
      var up = { name: newName, phone: AJ.asciiDigits(phone.value.trim()), updatedAt: AJ.now(), updatedBy: me.uid };
      if (!isSelf) { up.active = !!active.checked; if (!linkedIds.length) up.role = role.value; }
      var batch = db.batch();
      batch.update(db.collection("users").doc(u.id), up);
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
