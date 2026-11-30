/* অফলাইন সহায়তা: "ইন্টারনেট নেই" ব্যানার, সার্ভিস ওয়ার্কার (sw.js) চালু করা ও নতুন সংস্করণের বার্তা,
   হোম স্ক্রিনে যোগ করার ম্যানিফেস্ট, প্যানেলে Firestore-এর অফলাইন সংরক্ষণ, এবং মূল পেজের বুকিং জমিয়ে রেখে পরে পাঠানো।
   কোনো পাতার উপর নির্ভর করে না; common.js-এর আগে লোড হলে প্যানেলেও কাজ করে। সব লেখা textContent দিয়ে বসে।
   যা অফলাইনে হয় না: প্রথমবার লগইন, লোকেশন শেয়ার, বুকিং ট্র্যাকিং, হাজিরা, রিসিট/টাকা জমা, নতুন রোগী, বিকাশ পেমেন্ট জমা। */
(function () {
  "use strict";
  var O = (window.AJ_OFFLINE = { persistOk: null });
  var OFFICE = "01772846012";
  var QKEY = "aj_booking_queue", UKEY = "aj_uid";
  var MAX_QUEUE = 5, MAX_TRIES = 5;

  function el(tag, props) {
    var e = document.createElement(tag), k;
    props = props || {};
    for (k in props) {
      if (!Object.prototype.hasOwnProperty.call(props, k) || props[k] === null || props[k] === undefined) continue;
      if (k === "text") e.textContent = props[k];
      else if (k === "class") e.className = props[k];
      else if (k.indexOf("on") === 0 && typeof props[k] === "function") e.addEventListener(k.slice(2), props[k]);
      else e.setAttribute(k, props[k]);
    }
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); }
    return e;
  }
  function ls(get, key, val) {
    try { if (get) return window.localStorage.getItem(key); if (val === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, val); } catch (e) { /* ignore */ }
    return null;
  }
  function ready(f) { if (document.body) f(); else document.addEventListener("DOMContentLoaded", f); }

  O.isOffline = function () { return navigator.onLine === false; };

  // ---------- স্টাইল, ম্যানিফেস্ট ----------
  (function head() {
    var st = el("style", { id: "ajOfflineStyle" });
    st.textContent =
      "#ajOffBar{position:fixed;left:0;right:0;top:0;z-index:2147483000;background:#7f1d1d;color:#fff;font:600 13px/1.45 'Hind Siliguri','Segoe UI',sans-serif;padding:7px 12px;text-align:center;box-shadow:0 2px 10px rgba(0,0,0,.25)}" +
      "#ajOffBar strong{font-weight:800;font-size:14px}#ajOffBar a{color:#fff;font-weight:800;text-decoration:underline;white-space:nowrap}" +
      "html.aj-offline body{padding-top:var(--aj-off,0px)}html.aj-offline header,html.aj-offline .app-bar{top:var(--aj-off,0px)}" +
      "#ajSayBar{position:fixed;left:10px;right:10px;bottom:12px;z-index:2147483001;max-width:560px;margin:0 auto;background:#1f1d3a;color:#fff;border-radius:14px;padding:12px 14px;font:600 14px/1.5 'Hind Siliguri','Segoe UI',sans-serif;box-shadow:0 12px 30px rgba(0,0,0,.3);display:flex;gap:10px;align-items:center;flex-wrap:wrap}" +
      "#ajSayBar span{flex:1 1 200px}#ajSayBar button{font:inherit;font-weight:800;border:0;border-radius:10px;padding:8px 14px;min-height:40px;cursor:pointer;background:#fff;color:#1f1d3a}" +
      "#ajSayBar button.x{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.5)}";
    document.head.appendChild(st);
    if (!document.querySelector("link[rel=manifest]")) document.head.appendChild(el("link", { rel: "manifest", href: "manifest.webmanifest" }));
    if (!document.querySelector("meta[name=theme-color]")) document.head.appendChild(el("meta", { name: "theme-color", content: "#ff5c8a" }));
    if (!document.querySelector("link[rel=apple-touch-icon]")) document.head.appendChild(el("link", { rel: "apple-touch-icon", href: "img/icon-192.png" }));
  })();

  // ---------- "ইন্টারনেট নেই" ব্যানার ----------
  function isPanel() { return !!document.getElementById("btnLogout") || /\/(login|signup|print)\.html$/.test(window.location.pathname); }
  function paintBar() {
    var bar = document.getElementById("ajOffBar"), root = document.documentElement;
    if (!O.isOffline()) {
      if (bar) bar.parentNode.removeChild(bar);
      root.classList.remove("aj-offline");
      return;
    }
    if (!bar) {
      bar = el("div", { id: "ajOffBar", role: "status" });
      bar.appendChild(el("strong", { text: "ইন্টারনেট নেই। " }));
      bar.appendChild(document.createTextNode(isPanel()
        ? "আগে লোড হওয়া তথ্য দেখা যাচ্ছে; ভিজিটের লেখা ফোনে জমা থেকে পরে যাবে। লগইন, লোকেশন শেয়ার, হাজিরা, টাকা জমা ও বিকাশ পেমেন্ট এখন হবে না। "
        : "আগে খোলা পাতা দেখা যাচ্ছে। বুকিং দিলে ফোনে জমা থাকবে, সংযোগ ফিরলে নিজে থেকে যাবে; বুকিং ট্র্যাকিং এখন হবে না। "));
      bar.appendChild(el("a", { href: "tel:" + OFFICE, text: "কল করুন: " + OFFICE }));
      document.body.appendChild(bar);
    }
    root.style.setProperty("--aj-off", bar.offsetHeight + "px");
    root.classList.add("aj-offline");
  }
  O.paintBar = paintBar;
  ready(paintBar);
  window.addEventListener("offline", function () { ready(paintBar); });
  window.addEventListener("online", function () { ready(paintBar); setTimeout(O.flushBookings, 1200); });
  window.addEventListener("resize", function () { if (O.isOffline()) ready(paintBar); });

  // ---------- নিচের ছোট বার্তা (নতুন সংস্করণ, জমা বুকিং পাঠানো) ----------
  O.say = function (text, btnText, onBtn) {
    ready(function () {
      var old = document.getElementById("ajSayBar");
      if (old) old.parentNode.removeChild(old);
      var bar = el("div", { id: "ajSayBar", role: "status" }, el("span", { text: text }));
      if (btnText) bar.appendChild(el("button", { type: "button", text: btnText, onclick: onBtn }));
      bar.appendChild(el("button", { type: "button", class: "x", text: "বন্ধ", "aria-label": "বার্তা বন্ধ করুন", onclick: function () { if (bar.parentNode) bar.parentNode.removeChild(bar); } }));
      document.body.appendChild(bar);
    });
  };
  // ---------- সাজানো আপডেট: "নতুন আপডেট এসেছে" কার্ড -> "আপডেট ইনস্টল হচ্ছে…" -> "আপডেট সম্পন্ন" ----------
  // কার্ড শুধু তখনই আসে যখন সার্ভিস ওয়ার্কার সত্যিই বদলানো ফাইল পেয়েছে। ব্যবহারকারী না চাপলে পাতা কখনো নিজে থেকে
  // রিলোড হয় না (আধা-ভরা ফর্ম নষ্ট হয় না)। অগ্রগতির বৃত্ত আসল ফাইল নামার হিসাবে চলে; সার্ভিস ওয়ার্কার নতুন ফাইল
  // বসিয়ে "হয়ে গেছে" বলার আগে "সম্পন্ন" দেখানো হয় না।
  var UPD_NOTE = "সাইটে নতুন সুবিধা ও উন্নতি যোগ হয়েছে।";
  var UPD_TIMEOUT_MS = 30000, LATER_MS = 6 * 60 * 60 * 1000, LKEY = "aj_upd_later";
  var updState = (O.updState = "none"); // none | card | installing | done | failed
  function setUpd(v) { updState = O.updState = v; }
  function updStyle() {
    if (document.getElementById("ajUpdStyle")) return;
    var st = el("style", { id: "ajUpdStyle" });
    st.textContent =
      "#ajUpd{position:fixed;inset:0;z-index:2147483002;display:flex;align-items:flex-end;justify-content:center;padding:14px;background:rgba(20,16,45,.45);font-family:'Hind Siliguri','Segoe UI',sans-serif}" +
      "#ajUpd.full{align-items:center;background:rgba(20,16,45,.78)}" +
      "#ajUpd .upd-card{width:100%;max-width:420px;background:#fff;color:#1f1d3a;border-radius:22px;padding:20px 18px 16px;box-shadow:0 18px 50px rgba(0,0,0,.35);text-align:center;box-sizing:border-box}" +
      "#ajUpd .upd-badge{display:inline-block;background:linear-gradient(135deg,#ff5c8a,#ff8a3d);color:#fff;font-weight:800;font-size:12px;border-radius:999px;padding:4px 12px;margin-bottom:8px}" +
      "#ajUpd h2{margin:0 0 6px;font-size:1.25rem;font-weight:800;line-height:1.3}" +
      "#ajUpd p{margin:0 0 14px;font-size:.98rem;line-height:1.55;color:#4b4968;overflow-wrap:anywhere}" +
      "#ajUpd .upd-btns{display:flex;gap:10px;flex-wrap:wrap}" +
      "#ajUpd button{flex:1 1 120px;min-height:46px;border-radius:14px;border:0;font:inherit;font-weight:800;font-size:1rem;cursor:pointer}" +
      "#ajUpd .upd-go{background:linear-gradient(135deg,#ff5c8a,#ff8a3d);color:#fff}" +
      "#ajUpd .upd-later{background:#efeef7;color:#1f1d3a}" +
      "#ajUpd .upd-ring{width:112px;height:112px;margin:4px auto 12px;position:relative}" +
      "#ajUpd .upd-ring svg{width:112px;height:112px;transform:rotate(-90deg)}" +
      "#ajUpd .upd-ring circle{fill:none;stroke-width:9}" +
      "#ajUpd .upd-ring .bg{stroke:#f1eef9}#ajUpd .upd-ring .fg{stroke:#ff5c8a;stroke-linecap:round;transition:stroke-dashoffset .35s ease}" +
      "#ajUpd .upd-ring.ok .fg{stroke:#16a34a}" +
      "#ajUpd .upd-pct{position:absolute;inset:0;display:grid;place-items:center;font-weight:800;font-size:1.25rem}" +
      "#ajUpd .upd-ring.busy::after{content:'';position:absolute;inset:-6px;border-radius:50%;border:3px solid transparent;border-top-color:#ff8a3d;animation:ajUpdSpin 1.1s linear infinite}" +
      "@keyframes ajUpdSpin{to{transform:rotate(360deg)}}" +
      "@media (prefers-reduced-motion:reduce){#ajUpd .upd-ring.busy::after{animation:none;display:none}#ajUpd .upd-ring .fg{transition:none}}";
    document.head.appendChild(st);
  }
  function closeUpd() { var o = document.getElementById("ajUpd"); if (o && o.parentNode) o.parentNode.removeChild(o); }
  function swMsg(type, onMsg) {
    var c = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!c || typeof MessageChannel === "undefined") return false;
    var ch = new MessageChannel();
    ch.port1.onmessage = function (ev) { onMsg(ev.data || {}); };
    c.postMessage({ type: type }, [ch.port2]);
    return true;
  }
  // "কী নতুন" লেখা: সাইটের update.json ফাইল থেকে (প্রতিবার আপলোডের সাথে বদলানো যায়); না পেলে বাঁধা লাইন
  function readNote() {
    if (typeof window.fetch !== "function") return Promise.resolve(UPD_NOTE);
    var timeout = new Promise(function (r) { setTimeout(function () { r(UPD_NOTE); }, 3000); });
    var get = window.fetch("update.json", { cache: "no-store" }).then(function (r) { return r && r.ok ? r.json() : null; })
      .then(function (j) { var t = j && typeof j.note === "string" ? j.note.trim().slice(0, 200) : ""; return t || UPD_NOTE; })
      .catch(function () { return UPD_NOTE; });
    return Promise.race([get, timeout]);
  }
  function install() {
    if (updState === "installing") return;
    setUpd("installing");
    closeUpd(); updStyle();
    var R = 46, LEN = 2 * Math.PI * R;
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", "0 0 112 112"); svg.setAttribute("aria-hidden", "true");
    var bg = document.createElementNS(ns, "circle"), fg = document.createElementNS(ns, "circle");
    [bg, fg].forEach(function (c) { c.setAttribute("cx", "56"); c.setAttribute("cy", "56"); c.setAttribute("r", String(R)); });
    bg.setAttribute("class", "bg"); fg.setAttribute("class", "fg");
    fg.setAttribute("stroke-dasharray", String(LEN)); fg.setAttribute("stroke-dashoffset", String(LEN));
    svg.appendChild(bg); svg.appendChild(fg);
    var pct = el("div", { class: "upd-pct", text: "০%" });
    var ring = el("div", { class: "upd-ring busy" }); ring.appendChild(svg); ring.appendChild(pct);
    var title = el("h2", { id: "ajUpdTitle", text: "আপডেট ইনস্টল হচ্ছে…" });
    var line = el("p", { text: "একটু অপেক্ষা করুন। পাতাটি বন্ধ করবেন না।" });
    var card = el("div", { class: "upd-card", role: "status", "aria-live": "polite" }, ring, title, line);
    var ov = el("div", { id: "ajUpd", class: "full" }, card);
    document.body.appendChild(ov);
    var bn = function (n) { return String(n).replace(/\d/g, function (d) { return "০১২৩৪৫৬৭৮৯"[d]; }); };
    var show = function (f) { f = Math.max(0, Math.min(1, f)); fg.setAttribute("stroke-dashoffset", String(LEN * (1 - f))); pct.textContent = bn(Math.round(f * 100)) + "%"; };
    var started = Date.now(), finished = false;
    var hardReload = function () { // অনেক দেরি হলে: জমা খোলস ফেলে দিয়ে সাধারণ রিলোড (নতুন ফাইল সরাসরি ইন্টারনেট থেকে আসে)
      if (finished) return; finished = true;
      var go = function () { window.location.reload(); };
      if (window.caches) Promise.all([window.caches.delete("aj-shell-v1"), window.caches.delete("aj-next-v1"), window.caches.delete("aj-meta-v1")]).then(go, go); else go();
    };
    var timer = setTimeout(hardReload, UPD_TIMEOUT_MS);
    var sent = swMsg("aj-apply", function (m) {
      if (finished) return;
      if (m.type === "progress" && m.total) { show(0.95 * m.done / m.total); return; } // শেষ ৫% = ফাইল বসানো
      if (m.type !== "done") return;
      clearTimeout(timer);
      if (!m.ok) { // ইন্টারনেট ছিল না বা একটি ফাইল আসেনি: কিছুই বদলায়নি
        finished = true; setUpd("failed");
        ring.className = "upd-ring";
        title.textContent = "আপডেট এখন করা গেল না";
        line.textContent = "ইন্টারনেট সংযোগ দুর্বল বা নেই। আগের সংস্করণই চালু আছে; পরে আবার চেষ্টা করুন।";
        card.appendChild(el("div", { class: "upd-btns" }, el("button", { type: "button", class: "upd-later", text: "ঠিক আছে", onclick: closeUpd })));
        return;
      }
      var wait = Math.max(0, 900 - (Date.now() - started)); // খুব দ্রুত হলে চোখে পড়ার মতো সময়
      setTimeout(function () {
        if (finished) return; finished = true; setUpd("done");
        show(1); ring.className = "upd-ring ok"; pct.textContent = "✓";
        title.textContent = "আপডেট সম্পন্ন";
        line.textContent = "নতুন সংস্করণ খুলছে…";
        ls(false, LKEY, null);
        setTimeout(function () { window.location.reload(); }, 900);
      }, wait);
    });
    if (!sent) { clearTimeout(timer); hardReload(); }
  }
  O.installUpdate = install;
  var updateShown = false;
  O.showUpdate = function (force) {
    if (updateShown || updState === "installing") return;
    if (!force) { var later = Number(ls(true, LKEY)) || 0; if (later && Date.now() - later < LATER_MS) return; }
    updateShown = true;
    readNote().then(function (note) {
      ready(function () {
        if (updState === "installing" || document.getElementById("ajUpd")) return;
        setUpd("card"); updStyle();
        var card = el("div", { class: "upd-card", role: "dialog", "aria-modal": "true", "aria-labelledby": "ajUpdTitle" },
          el("div", { class: "upd-badge", text: "আমার যত্ন" }),
          el("h2", { id: "ajUpdTitle", text: "নতুন আপডেট এসেছে" }),
          el("p", { id: "ajUpdNote", text: note }),
          el("div", { class: "upd-btns" },
            el("button", { type: "button", class: "upd-go", id: "ajUpdGo", text: "আপডেট করুন", onclick: install }),
            el("button", { type: "button", class: "upd-later", id: "ajUpdLater", text: "পরে", onclick: function () { ls(false, LKEY, String(Date.now())); setUpd("none"); closeUpd(); } })));
        document.body.appendChild(el("div", { id: "ajUpd" }, card));
      });
    });
  };

  // ---------- সার্ভিস ওয়ার্কার ----------
  O.swState = "none";
  if ("serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
    var updTimer = null;
    navigator.serviceWorker.addEventListener("message", function (ev) {
      if (!ev.data || ev.data.type !== "aj-update-ready") return;
      clearTimeout(updTimer); updTimer = setTimeout(function () { O.showUpdate(false); }, 1500); // একসাথে কয়েকটি ফাইল বদলালে একটিই কার্ড
    });
    var reg = function () {
      navigator.serviceWorker.register("sw.js").then(function () { O.swState = "registered"; }, function () { O.swState = "failed"; });
      // আগেরবার "পরে" করে রাখা আপডেট থাকলে
      setTimeout(function () { swMsg("aj-check", function (m) { if (m.type === "pending" && m.pending) O.showUpdate(false); }); }, 2500);
    };
    if (document.readyState === "complete") reg(); else window.addEventListener("load", reg);
  } else { O.swState = "unsupported"; }

  // ---------- Firestore অফলাইন সংরক্ষণ (প্যানেল) ----------
  var persisted = false;
  O.persist = function (db) {
    if (persisted || !db || typeof db.enablePersistence !== "function") return;
    persisted = true;
    try {
      db.enablePersistence({ synchronizeTabs: true }).then(function () { O.persistOk = true; }, function () { O.persistOk = false; });
    } catch (e) { O.persistOk = false; }
  };
  // লগআউটের সময়: এই ফোনে জমা থাকা রোগীর তথ্য মুছে ফেলা (terminate-এর পরে clearPersistence)
  O.wipe = function (db) {
    ls(false, UKEY, null);
    if (!db || typeof db.terminate !== "function") return Promise.resolve();
    return db.terminate().then(function () { return db.clearPersistence(); }).catch(function () { /* অন্য ট্যাব খোলা থাকলে মোছা না-ও যেতে পারে */ });
  };
  // এই ফোনে আগে অন্য অ্যাকাউন্ট লগইন করে থাকলে তার জমা তথ্য মুছে পাতা নতুন করে খোলা হয়। false = অপেক্ষা করুন (পাতা আবার খুলছে)
  O.sameUser = function (uid, db) {
    var prev = ls(true, UKEY);
    if (!prev || prev === uid) { ls(false, UKEY, uid); return true; }
    O.wipe(db).then(function () { ls(false, UKEY, uid); window.location.reload(); });
    return false;
  };
  // জমা না হওয়া লেখা আছে কি না (২.৫ সেকেন্ডের মধ্যে সব জমা না হলে "আছে" ধরা হয়)
  O.pendingWrites = function (db) {
    if (O.persistOk !== true || !db || typeof db.waitForPendingWrites !== "function") return Promise.resolve(false);
    return Promise.race([
      db.waitForPendingWrites().then(function () { return false; }, function () { return false; }),
      new Promise(function (r) { setTimeout(function () { r(true); }, 2500); })
    ]);
  };

  // ---------- মূল পেজ: অফলাইনে দেওয়া বুকিং জমিয়ে রেখে পরে পাঠানো ----------
  function readQ() {
    try { var a = JSON.parse(ls(true, QKEY) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function writeQ(a) { ls(false, QKEY, a.length ? JSON.stringify(a) : null); }
  O.queued = function () { return readQ().length; };
  // true = জমা রাখা গেছে
  O.queueBooking = function (booking) {
    try {
      var q = readQ();
      if (q.length >= MAX_QUEUE) return false;
      q.push({ b: booking, tries: 0, at: Date.now() });
      window.localStorage.setItem(QKEY, JSON.stringify(q));
      return readQ().length === q.length;
    } catch (e) { return false; }
  };
  var flushing = false;
  O.flushBookings = function () {
    if (flushing || O.isOffline() || !window.AJ_BOOK || typeof window.AJ_BOOK.save !== "function") return;
    var q = readQ();
    if (!q.length) return;
    flushing = true;
    var guard = setTimeout(function () { flushing = false; }, 30000);
    var item = q[0];
    window.AJ_BOOK.save(item.b).then(function (ok) {
      clearTimeout(guard); flushing = false;
      var now = readQ().filter(function (x) { return !(x.b && item.b && x.b.bookingNo === item.b.bookingNo); });
      var no = (item.b && item.b.bookingNo) || "";
      var note = document.getElementById("formNote");
      if (ok) {
        writeQ(now);
        var t = "ইন্টারনেট ফিরেছে। আপনার জমা রাখা বুকিং পাঠানো হয়েছে (বুকিং নম্বর: " + no + ")। আমরা দ্রুত যোগাযোগ করব।";
        if (note) note.textContent = t;
        O.say(t);
      } else {
        item.tries = (item.tries || 0) + 1;
        if (item.tries >= MAX_TRIES) {
          writeQ(now);
          var f = "জমা রাখা বুকিংটি (" + no + ") পাঠানো যায়নি। অনুগ্রহ করে আবার বুকিং দিন অথবা কল করুন: " + OFFICE;
          if (note) note.textContent = f;
          O.say(f);
        } else { now.unshift(item); writeQ(now); setTimeout(O.flushBookings, 15000); return; }
      }
      if (now.length) setTimeout(O.flushBookings, 1500);
    }, function () { clearTimeout(guard); flushing = false; });
  };
  window.addEventListener("load", function () {
    setTimeout(function () {
      var n = O.queued();
      if (!n) return;
      if (O.isOffline()) {
        var note = document.getElementById("formNote");
        if (note && !note.textContent) note.textContent = "আপনার একটি বুকিং এই ফোনে জমা আছে। ইন্টারনেট ফিরলে নিজে থেকে পাঠানো হবে।";
      } else O.flushBookings();
    }, 1500);
  });
})();
