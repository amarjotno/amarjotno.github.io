/* বুকিং ট্র্যাকিং (সবার জন্য খোলা পাতা): বুকিং নম্বর দিলে শুধু অবস্থা দেখায়।
   tracking/{বুকিং নম্বর} ডকুমেন্টে শুধু status, updatedAt ও অ্যাডমিনের ছোট নোট থাকে; নাম-মোবাইল-ঠিকানা কখনো নয়।
   Firestore-এর লেখা সবসময় textContent দিয়ে বসে। */
(function () {
  "use strict";
  var OFFICE = "01772846012";
  var STATUS = {
    "new": ["নতুন", "আপনার বুকিং অনুরোধ আমরা পেয়েছি। শিগগিরই যোগাযোগ করা হবে।"],
    contacted: ["যোগাযোগ করা হয়েছে", "আমাদের প্রতিনিধি আপনার সাথে যোগাযোগ করেছেন।"],
    confirmed: ["নিশ্চিত", "আপনার বুকিং নিশ্চিত করা হয়েছে।"],
    ongoing: ["সেবা চলছে", "আপনার সেবা এখন চলছে।"],
    done: ["সম্পন্ন", "সেবা সম্পন্ন হয়েছে। আমাদের সাথে থাকার জন্য ধন্যবাদ।"],
    cancelled: ["বাতিল", "এই বুকিংটি বাতিল করা হয়েছে।"]
  };
  var NOT_FOUND = "এই নম্বরের বুকিং পাওয়া যায়নি। নম্বরটি মিলিয়ে দেখুন, অথবা অফিসে কল করুন: " + OFFICE;

  function asciiDigits(s) {
    return String(s || "").replace(/[০-৯]/g, function (d) { return String("০১২৩৪৫৬৭৮৯".indexOf(d)); });
  }
  // লেখা নম্বরকে AJ-000000-XXXXX রূপে আনে; ঠিক না হলে ""
  function normalize(raw) {
    var s = asciiDigits(raw).toUpperCase().replace(/[\s_]+/g, "").replace(/[–—]/g, "-");
    var m = /^AJ-?([0-9]{6})-?([A-Z0-9]{5})$/.exec(s);
    return m ? "AJ-" + m[1] + "-" + m[2] : "";
  }
  function fmt(ts) {
    var d = ts && typeof ts.toDate === "function" ? ts.toDate() : null;
    if (!d) return "";
    try { return new Intl.DateTimeFormat("bn-BD", { dateStyle: "medium", timeStyle: "short" }).format(d); }
    catch (e) { return d.toLocaleString(); }
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }
  function row(k, v) {
    var r = el("div", "row");
    r.appendChild(el("span", "k", k));
    r.appendChild(el("span", "v", v));
    return r;
  }
  // অবস্থার কার্ড বানায়। data = tracking ডকুমেন্ট; অজানা অবস্থা হলে অফিসে কল করতে বলে
  function resultCard(no, data) {
    var key = data && typeof data.status === "string" && STATUS[data.status] ? data.status : "";
    var card = el("div", "card st-" + (key || "new"));
    var top = el("div", "card-top");
    top.appendChild(el("strong", "", no));
    top.appendChild(el("span", "badge " + (key || "new"), key ? STATUS[key][0] : "অজানা"));
    card.appendChild(top);
    card.appendChild(el("p", "", key ? STATUS[key][1] : "এই বুকিংয়ের অবস্থা জানতে অফিসে কল করুন: " + OFFICE));
    var when = fmt(data && data.updatedAt);
    if (when) card.appendChild(row("সর্বশেষ আপডেট", when));
    var note = data && typeof data.note === "string" ? data.note.trim().slice(0, 200) : "";
    if (note) card.appendChild(row("অফিসের বার্তা", note));
    return card;
  }
  window.AJTrack = { normalize: normalize, resultCard: resultCard, STATUS: STATUS, NOT_FOUND: NOT_FOUND };

  function $(id) { return document.getElementById(id); }
  function start() {
    var form = $("trackForm"), input = $("trackNo"), msg = $("trackMsg"), out = $("trackResult"), btn = $("trackBtn");
    if (!form) return;
    function fail(text) { msg.className = "msg err"; msg.textContent = text; out.classList.add("hidden"); }
    function look(raw) {
      var no = normalize(raw);
      msg.textContent = ""; msg.className = "msg";
      while (out.firstChild) out.removeChild(out.firstChild);
      if (!no) { fail("বুকিং নম্বরটি ঠিক নয়। উদাহরণ: AJ-261129-K7QXM"); return; }
      input.value = no;
      var ok = typeof window.AJ_IS_CONFIGURED === "function" && window.AJ_IS_CONFIGURED() &&
        typeof window.firebase !== "undefined" && firebase.firestore;
      if (!ok) { fail("এখন অবস্থা দেখানো যাচ্ছে না। অফিসে কল করুন: " + OFFICE); return; }
      btn.disabled = true;
      try { if (!firebase.apps.length) firebase.initializeApp(window.AJ_FIREBASE_CONFIG); } catch (e) { /* আগে থেকেই চালু */ }
      firebase.firestore().collection("tracking").doc(no).get().then(function (snap) {
        btn.disabled = false;
        if (!snap.exists) { fail(NOT_FOUND); return; }
        out.appendChild(resultCard(no, snap.data()));
        out.classList.remove("hidden");
      }).catch(function () {
        btn.disabled = false;
        fail("সার্ভারে পৌঁছানো যাচ্ছে না। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন, অথবা অফিসে কল করুন: " + OFFICE);
      });
    }
    form.addEventListener("submit", function (e) { e.preventDefault(); look(input.value); });
    var q = "";
    try { q = new URLSearchParams(window.location.search).get("no") || ""; } catch (e) { q = ""; }
    if (q) { input.value = q; look(q); }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
