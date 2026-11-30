/* অ্যাডমিন প্যানেল (ষষ্ঠ অংশ): "মূল্য তালিকা" ট্যাব। মূল পেজের "সেবা ও মূল্য তালিকা"-র প্রতিটি সারির
   নাম, দাম ও দেখানো/লুকানো এখান থেকে বদলানো যায়। তালিকাটি index.html থেকেই পড়া হয় (আলাদা কপি নেই)।
   সংরক্ষণ হয় site/settings -> packages._prices-এ (নিয়ম বদলাতে হয় না)। সব লেখা textContent/value দিয়ে বসে। */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$, A = window.AJA;
  if (!A) return;
  var db, me, started = false, items = [], fields = {};
  if (AJ.LOG_ACTIONS) AJ.LOG_ACTIONS["price-save"] = "মূল্য তালিকা বদল";

  A.ready.push(function () {
    db = A.db; me = A.me;
    A.tabHooks.prices = start;
    $("priceForm").addEventListener("submit", save);
    $("prResetBtn").addEventListener("click", function () {
      items.forEach(function (it) { var f = fields[it.pid]; f.n.value = it.n; f.p.value = it.p; f.on.checked = true; });
      var msg = $("priceMsg"); msg.className = "msg"; msg.textContent = "ঘরগুলোতে শুরুর নাম ও দাম বসানো হয়েছে। চালু করতে \"মূল্য তালিকা সংরক্ষণ করুন\" চাপুন।";
    });
  });

  function clean(v, max) { return typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : ""; }
  function ref() { return db.collection("site").doc("settings"); }

  // index.html থেকে সারিগুলো পড়া: ভাগ (একক সেবা / সাপ্তাহিক / বিশেষ), কার্ডের নাম, সারির শুরুর নাম ও দাম
  function readPage() {
    return fetch("index.html", { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("page");
      return r.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, "text/html"), out = [];
      var sec = doc.getElementById("prices");
      if (!sec) throw new Error("page");
      var block = "একক সেবা";
      Array.prototype.forEach.call(sec.querySelectorAll(".pr-block, .pr-card"), function (el) {
        if (el.classList.contains("pr-block")) { block = el.textContent.trim(); return; }
        var h3 = el.querySelector("h3"), no = h3 ? h3.querySelector(".pr-no") : null;
        var title = h3 ? h3.textContent.trim() : "";
        if (no) title = title.slice(no.textContent.length).trim();
        var sub = "";
        Array.prototype.forEach.call(el.children, function (ch) {
          if (ch.classList.contains("pr-sub")) { sub = ch.textContent.trim(); return; }
          if (!ch.classList.contains("pr-row") || !ch.getAttribute("data-pid")) return;
          var n = ch.querySelector(".pr-name"), p = ch.querySelector(".pr-price");
          if (!n || !p) return;
          out.push({ pid: ch.getAttribute("data-pid"), block: block, card: title, sub: sub, n: n.textContent.trim(), p: p.textContent.trim() });
        });
      });
      if (!out.length) throw new Error("page");
      return out;
    });
  }

  function start() {
    if (started) return;
    started = true;
    var list = $("prList"), msg = $("priceMsg");
    AJ.clear(list).appendChild(h("p", { class: "muted", text: "লোড হচ্ছে..." }));
    Promise.all([readPage(), ref().get()]).then(function (res) {
      items = res[0];
      var s = res[1].exists ? res[1].data() : {};
      var saved = s.packages && s.packages._prices && typeof s.packages._prices.items === "object" && s.packages._prices.items ? s.packages._prices.items : {};
      AJ.clear(list);
      var lastBlock = "", lastCard = "", box = null;
      items.forEach(function (it) {
        if (it.block !== lastBlock) { list.appendChild(h("h3", { class: "pr-ed-block", text: it.block })); lastBlock = it.block; lastCard = ""; }
        if (it.card !== lastCard) { box = h("div", { class: "card pr-ed-card" }, h("h4", { text: it.card })); list.appendChild(box); lastCard = it.card; }
        var cur = Object.prototype.hasOwnProperty.call(saved, it.pid) && saved[it.pid] && typeof saved[it.pid] === "object" ? saved[it.pid] : {};
        var n = h("input", { type: "text", maxlength: "40" }), p = h("input", { type: "text", maxlength: "30" }), on = h("input", { type: "checkbox" });
        n.value = clean(cur.n, 40) || it.n; p.value = clean(cur.p, 30) || it.p; on.checked = cur.h !== true;
        n.setAttribute("data-pr-n", it.pid); p.setAttribute("data-pr-p", it.pid); on.setAttribute("data-pr-on", it.pid);
        fields[it.pid] = { n: n, p: p, on: on };
        box.appendChild(h("fieldset", { class: "pr-ed-row" },
          h("legend", { text: (it.sub ? it.sub + ": " : "") + it.n + " (শুরুর দাম: " + it.p + ")" }),
          h("div", { class: "two" }, h("label", {}, "নাম", n), h("label", {}, "দাম", p)),
          h("label", { class: "check" }, on, " সাইটে দেখান")));
      });
      $("priceBtn").disabled = false; $("prResetBtn").disabled = false;
    }).catch(function (err) {
      started = false;
      AJ.clear(list).appendChild(h("div", { class: "warn-box", text: err && err.message === "page" ? "মূল পেজ থেকে তালিকাটি পড়া যায়নি। ইন্টারনেট দেখে ট্যাবটি আবার খুলুন।" : AJ.errText(err) }));
      msg.textContent = "";
    });
  }

  function save(e) {
    e.preventDefault();
    var msg = $("priceMsg"), btn = $("priceBtn");
    msg.className = "msg err"; msg.textContent = "";
    if (!items.length) { msg.textContent = "তালিকা এখনো লোড হয়নি। একটু পরে আবার চেষ্টা করুন।"; return; }
    var out = {}, bad = "", hidden = 0, changed = 0;
    items.forEach(function (it) {
      var f = fields[it.pid], n = clean(f.n.value, 40), p = clean(f.p.value, 30);
      if (!n || !p) { if (!bad) bad = it.card + ": " + it.n; return; }
      out[it.pid] = { n: n, p: p, h: !f.on.checked };
      if (!f.on.checked) hidden++;
      if (n !== it.n || p !== it.p) changed++;
    });
    if (bad) { msg.textContent = "নাম ও দাম খালি রাখা যাবে না (" + bad + ")। সারিটি না দেখাতে চাইলে \"সাইটে দেখান\" থেকে টিক তুলে দিন।"; return; }
    btn.disabled = true;
    // ফোন নম্বর ও পুরোনো চার প্যাকেজের সেটিংস যেমন আছে তেমনই থাকে: আগে সর্বশেষ ডকুমেন্ট পড়ে তারপর লেখা
    ref().get({ source: "server" }).then(function (snap) {
      var s = snap.exists ? snap.data() : {};
      var packages = {}, old = s.packages && typeof s.packages === "object" ? s.packages : {};
      Object.keys(old).forEach(function (k) { if (k !== "_prices") packages[k] = old[k]; });
      packages._prices = { v: 1, items: out };
      return ref().set({ phone: typeof s.phone === "string" ? s.phone : "", whatsapp: typeof s.whatsapp === "string" ? s.whatsapp : "", packages: packages, updatedAt: AJ.now(), updatedBy: me.uid });
    }).then(function () {
      msg.className = "msg ok"; msg.textContent = "মূল্য তালিকা সংরক্ষণ হয়েছে। মূল পেজ নতুন করে খুললে দেখা যাবে।";
      AJ.log("price-save", "", ("বদলানো " + changed + "টি, লুকানো " + hidden + "টি").slice(0, 200));
    }).catch(function (err) { msg.textContent = AJ.errText(err); })
      .then(function () { btn.disabled = false; });
  }
})();
