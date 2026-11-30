/* পর্ব ৩-এর যৌথ অংশ: কার্যক্রমের খাতা (AJ.log), নার্সের হাজিরা, অভিভাবকের মতামত, CSV।
   common.js ও care.js-এর পরে লোড হয়। Firestore-এর লেখা সবসময় textContent দিয়ে দেখানো হয়। */
(function () {
  "use strict";
  var AJ = window.AJ, h = AJ.h;

  AJ.LOG_ACTIONS = {
    "patient-add": "নতুন রোগী যোগ", "patient-edit": "রোগীর তথ্য বদল", "patient-delete": "রোগী মুছে ফেলা",
    "visit-add": "সেবার রেকর্ড যোগ", "visit-delete": "সেবার রেকর্ড মোছা",
    "bill-item": "বিলে খরচ যোগ", "bill-item-delete": "বিলের খরচ মোছা", "payment": "টাকা জমা", "payment-delete": "টাকা জমা মোছা",
    "account-approve": "নার্সের আবেদন অনুমোদন", "account-reject": "নার্সের আবেদন বাতিল",
    "med-add": "ওষুধ যোগ", "test-add": "পরীক্ষার রিপোর্ট যোগ", "delete": "রেকর্ড মোছা", "phone-migrate": "পুরোনো নম্বর সরানো",
    "booking-status": "বুকিংয়ের অবস্থা বদল", "booking-delete": "বুকিং মোছা", "booking-note": "ট্র্যাকিং বার্তা বদল", "track-backfill": "পুরোনো বুকিংয়ের ট্র্যাকিং তৈরি",
    "tip-save": "স্বাস্থ্য টিপস সংরক্ষণ", "tip-delete": "স্বাস্থ্য টিপস মোছা", "backup": "সব তথ্যের ব্যাকআপ ডাউনলোড",
    "loc-share-start": "লোকেশন শেয়ার শুরু", "loc-share-stop": "লোকেশন শেয়ার বন্ধ",
    "bkash-claim": "বিকাশ পেমেন্টের তথ্য জমা", "bkash-accept": "বিকাশ পেমেন্ট গ্রহণ", "bkash-reject": "বিকাশ পেমেন্ট বাতিল",
    "bkash-delete": "বিকাশের দাবি মোছা", "bkash-settings": "বিকাশ সেটিংস বদল",
    "duty-start": "ডিউটি শুরু", "duty-end": "ডিউটি শেষ", "feedback": "মতামত দেওয়া", "export": "ডেটা ডাউনলোড"
  };
  AJ.setMsg = function (el, text, ok) { el.className = "msg " + (ok ? "ok" : "err"); el.textContent = text; };
  AJ.ROLE_BN = { admin: "অ্যাডমিন", nurse: "নার্স", family: "অভিভাবক" };

  // খাতায় এক লাইন যোগ করে। ব্যর্থ হলে মূল কাজ আটকায় না।
  // সতর্কতা: এটি ব্রাউজার থেকে লেখা হয়; বদলানো ব্রাউজার এই লেখা বাদ দিতে পারে। তাই এটি সতর্কতামূলক, প্রমাণ নয়।
  AJ.logEntry = function (user, profile, action, pid, detail) {
    return {
      uid: user.uid, name: String((profile && profile.name) || "").slice(0, 80), role: String((profile && profile.role) || ""),
      action: String(action || "?").slice(0, 40), patientId: String(pid || "").slice(0, 128), detail: String(detail || "").slice(0, 200),
      at: firebase.firestore.FieldValue.serverTimestamp()
    };
  };
  AJ.log = function (action, pid, detail) {
    try {
      if (!AJ.me || !AJ.profile || !AJ.db) return;
      AJ.db.collection("logs").add(AJ.logEntry(AJ.me, AJ.profile, action, pid, detail)).catch(function () { /* ignore */ });
    } catch (e) { /* ignore */ }
  };

  // ---------- সময়ের হিসাব ----------
  AJ.durationText = function (start, end) {
    var a = AJ.toDate(start), b = AJ.toDate(end);
    if (!a || !b) return "";
    var min = Math.max(0, Math.round((b - a) / 60000));
    var hr = Math.floor(min / 60), m = min % 60;
    return (hr ? AJ.bn(hr) + " ঘণ্টা " : "") + AJ.bn(m) + " মিনিট";
  };
  AJ.attendanceCard = function (a, extra) {
    var open = !a.endAt;
    return h("div", { class: "card" },
      h("div", { class: "card-top" }, h("strong", { text: AJ.val(a.nurseName) }),
        h("span", { class: "badge " + (open ? "new" : "done"), text: open ? "ডিউটি চলছে" : AJ.durationText(a.startAt, a.endAt) })),
      AJ.row("রোগী", a.patientLabel), AJ.row("শুরু", AJ.fmt(a.startAt)), AJ.row("শেষ", open ? "এখনো শেষ হয়নি" : AJ.fmt(a.endAt)),
      extra ? h("div", { class: "card-actions" }, extra) : null);
  };

  // ---------- নার্স: ডিউটি শুরু / ডিউটি শেষ ----------
  // সময় সার্ভারের ঘড়ি থেকে বসে; নিয়ম অনুযায়ী নার্স পরে বদলাতে বা মুছতে পারেন না।
  AJ.attendanceBox = function (p, user, profile) {
    var db = AJ.db, col = db.collection("attendance"), FV = firebase.firestore.FieldValue;
    var label = (p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : "");
    var box = h("div", { class: "card" }), busy = false;
    function fail(err) { busy = false; AJ.toast(AJ.errText(err)); load(); }
    // হাজিরার সময় সার্ভারের ঘড়ি থেকে বসে, তাই ইন্টারনেট ছাড়া লেখা হয় না (জমিয়ে রাখলে ভুল সময় বসত)
    function noNet() {
      if (!(AJ.offline && AJ.offline())) return false;
      AJ.toast("ইন্টারনেট নেই। হাজিরার সময় সার্ভারের ঘড়ি থেকে বসে, তাই সংযোগ ফিরলে আবার চাপুন।", true);
      return true;
    }
    // ডিউটি শুরু বা শেষ করলে "রওনা দিলাম" লোকেশন শেয়ার নিজে থেকে বন্ধ হয়
    function stopShare() {
      var L = window.AJLOC;
      if (L && L.share && L.share.pid === p.id) L.share.stop("ডিউটির হাজিরা লেখা হয়েছে, তাই লোকেশন শেয়ার বন্ধ করা হয়েছে।");
    }
    function draw(open) {
      AJ.clear(box);
      box.appendChild(h("h3", { class: "sub", text: "ডিউটির হাজিরা" }));
      if (open) {
        box.appendChild(h("p", { class: "small", text: "ডিউটি শুরু হয়েছে: " + AJ.fmt(open.startAt) }));
        box.appendChild(h("button", { class: "btn btn-danger btn-block", type: "button", text: "ডিউটি শেষ", onclick: function () {
          if (busy || noNet()) return; busy = true;
          col.doc(open.id).update({ endAt: FV.serverTimestamp() }).then(function () {
            busy = false; AJ.toast("ডিউটি শেষ লেখা হয়েছে।"); stopShare(); AJ.log("duty-end", p.id, label); load();
          }).catch(fail);
        } }));
      } else {
        box.appendChild(h("button", { class: "btn btn-main btn-block", type: "button", text: "ডিউটি শুরু", onclick: function () {
          if (busy || noNet()) return; busy = true;
          col.add({ nurseId: user.uid, nurseName: String(profile.name || "").slice(0, 80), patientId: p.id, patientLabel: label.slice(0, 120),
            startAt: FV.serverTimestamp(), endAt: null }).then(function () {
            busy = false; AJ.toast("ডিউটি শুরু লেখা হয়েছে।"); stopShare(); AJ.log("duty-start", p.id, label); load();
          }).catch(fail);
        } }));
      }
      box.appendChild(h("p", { class: "small", text: "সময় নিজে থেকে লেখা হয়। একবার লেখা হলে বদলানো বা মোছা যায় না; ভুল হলে অফিসে জানান।" }));
    }
    function load() {
      AJ.clear(box).appendChild(h("div", { class: "loading", text: "লোড হচ্ছে…" }));
      // শুধু নিজের হাজিরা চাওয়া হয় (এক ঘরের শর্ত, আলাদা ইনডেক্স লাগে না)
      col.where("nurseId", "==", user.uid).get().then(function (snap) {
        var open = null;
        snap.docs.forEach(function (d) { var x = d.data(); if (x.patientId === p.id && !x.endAt) { x.id = d.id; open = x; } });
        draw(open);
      }).catch(function (err) { AJ.clear(box).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
    }
    load();
    return box;
  };

  // ---------- অভিভাবক: মতামত (শুধু অ্যাডমিন পড়েন) ----------
  AJ.feedbackData = function (pid, p, user, profile, rating, comment) {
    return {
      patientId: pid, patientLabel: ((p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : "")).slice(0, 120),
      rating: rating, comment: String(comment || "").trim().slice(0, 600),
      familyId: user.uid, familyName: String((profile && profile.name) || "").slice(0, 80),
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
  };
  AJ.feedbackBox = function (pid, p) {
    var rating = 0, stars = h("div", { class: "stars" }), msg = h("p", { class: "msg" });
    var comment = h("textarea", { rows: "3", maxlength: "600", placeholder: "সেবা কেমন লাগছে লিখুন (না লিখলেও চলবে)" });
    function paint() { Array.prototype.forEach.call(stars.children, function (b, i) { b.classList.toggle("on", i < rating); b.setAttribute("aria-pressed", i < rating ? "true" : "false"); }); }
    [1, 2, 3, 4, 5].forEach(function (n) {
      stars.appendChild(h("button", { type: "button", class: "star", "aria-label": AJ.bn(n) + " তারা", text: "★", onclick: function () { rating = n; paint(); } }));
    });
    var btn = h("button", { class: "btn btn-main btn-block", type: "button", text: "মতামত পাঠান", onclick: function () {
      if (rating < 1 || rating > 5) { AJ.setMsg(msg, "১ থেকে ৫ এর মধ্যে তারা বেছে নিন।", false); return; }
      btn.disabled = true;
      AJ.db.collection("feedback").add(AJ.feedbackData(pid, p, AJ.me, AJ.profile, rating, comment.value)).then(function () {
        btn.disabled = false; rating = 0; comment.value = ""; paint();
        AJ.setMsg(msg, "ধন্যবাদ। আপনার মতামত অফিসে পৌঁছেছে।", true); AJ.log("feedback", pid, "");
      }).catch(function (err) { btn.disabled = false; AJ.setMsg(msg, AJ.errText(err), false); });
    } });
    return h("div", { class: "card f" },
      h("h3", { class: "sub", text: "সেবা সম্পর্কে আপনার মতামত" }),
      h("p", { class: "small", text: "আপনার মতামত শুধু অফিস (অ্যাডমিন) দেখতে পায়; নার্স বা অন্য কেউ দেখতে পায় না।" }),
      stars, comment, btn, msg);
  };

  // ---------- CSV (UTF-8 + BOM, যাতে Excel-এ বাংলা ঠিক দেখায়) ----------
  AJ.csvCell = function (v) {
    if (v === undefined || v === null) v = "";
    v = String(v);
    // Excel যেন লেখাকে ফর্মুলা না ভাবে
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return '"' + v.replace(/"/g, '""') + '"';
  };
  AJ.csv = function (header, rows) {
    return "\uFEFF" + [header].concat(rows).map(function (r) { return r.map(AJ.csvCell).join(","); }).join("\r\n") + "\r\n";
  };
  AJ.download = function (name, text, type) {
    var blob = new Blob([text], { type: type || "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = h("a", { href: url, download: name });
    document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1000);
  };
  AJ.iso = function (ts) {
    var d = AJ.toDate(ts);
    if (!d) return "";
    function z(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate()) + " " + z(d.getHours()) + ":" + z(d.getMinutes());
  };
})();
