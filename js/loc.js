/* লোকেশন: বুকিংয়ের সময় রোগীর বাড়ির লোকেশন, নার্সের "রওনা দিলাম" শেয়ার, দূরত্ব (সোজা মাপে) ও গুগল ম্যাপের লিংক।
   কোনো ম্যাপের কি, টাইল বা বাইরের স্ক্রিপ্ট নেই: শুধু ব্রাউজারের Geolocation আর সাধারণ গুগল ম্যাপ লিংক।
   মূল পেজে (index.html) একাই চলে; প্যানেলে common.js-এর পরে লোড হয়। সব লেখা textContent দিয়ে বসে। */
(function () {
  "use strict";
  var L = (window.AJLOC = {});
  var STALE_MS = 15 * 60 * 1000;      // এর চেয়ে পুরোনো অবস্থান "শেয়ার বন্ধ" ধরা হয়
  var MIN_GAP_MS = 45 * 1000;         // দুই লেখার মাঝে কমপক্ষে এতটা সময়
  var MIN_MOVE_M = 50;                // এতটা না সরলে নতুন লেখা হয় না
  var HEARTBEAT_MS = 5 * 60 * 1000;   // না সরলেও এত সময় পরপর একবার (যাতে পুরোনো না দেখায়)
  var MAX_SHARE_MS = 90 * 60 * 1000;  // এর পরে নিজে থেকে বন্ধ
  L.STALE_MS = STALE_MS; L.MIN_GAP_MS = MIN_GAP_MS; L.MIN_MOVE_M = MIN_MOVE_M; L.HEARTBEAT_MS = HEARTBEAT_MS; L.MAX_SHARE_MS = MAX_SHARE_MS;

  // ---------- ছোট সহায়ক ----------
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
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return e;
  }
  function clear(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  function bn(n) { return String(n).replace(/\d/g, function (d) { return "০১২৩৪৫৬৭৮৯"[d]; }); }
  function ascii(s) { return String(s || "").replace(/[০-৯]/g, function (d) { return String("০১২৩৪৫৬৭৮৯".indexOf(d)); }); }
  function round(n, p) { var m = Math.pow(10, p); return Math.round(n * m) / m; }
  L.bn = bn;

  // ---------- যাচাই, দূরত্ব, লিংক ----------
  L.valid = function (loc) {
    return !!loc && typeof loc === "object" && typeof loc.lat === "number" && typeof loc.lng === "number" &&
      isFinite(loc.lat) && isFinite(loc.lng) && loc.lat >= -90 && loc.lat <= 90 && loc.lng >= -180 && loc.lng <= 180;
  };
  // Firestore-এ রাখার মতো পরিষ্কার কপি: ৬ ঘর দশমিক, নির্ভুলতা পূর্ণ মিটারে (০ থেকে ১,০০,০০০)
  L.clean = function (loc, needAcc) {
    if (!L.valid(loc)) return null;
    var o = { lat: round(loc.lat, 6), lng: round(loc.lng, 6) };
    var a = Number(loc.acc);
    if (isFinite(a) && a >= 0) o.acc = Math.min(100000, Math.round(a));
    else if (needAcc) o.acc = 0;
    return o;
  };
  // দুই বিন্দুর মাঝের সোজা দূরত্ব, কিলোমিটারে (হ্যাভারসাইন সূত্র)
  L.haversineKm = function (a, b) {
    if (!L.valid(a) || !L.valid(b)) return null;
    var R = 6371.0088, rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    var s = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
  };
  L.kmText = function (km) {
    if (km === null || km === undefined || !isFinite(km)) return "";
    if (km < 0.1) return "০.১ কিমির কম";
    if (km < 10) return bn(km.toFixed(1)) + " কিমি";
    return bn(Math.round(km)) + " কিমি";
  };
  L.fmt = function (loc) { return L.valid(loc) ? round(loc.lat, 6) + ", " + round(loc.lng, 6) : ""; };
  function pair(loc) { return round(loc.lat, 6) + "," + round(loc.lng, 6); }
  L.searchUrl = function (loc) {
    return L.valid(loc) ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(pair(loc)) : "";
  };
  // origin না দিলে গুগল ম্যাপ ফোনের নিজের অবস্থান থেকে পথ দেখায়
  L.dirUrl = function (origin, dest) {
    if (!L.valid(dest)) return "";
    return "https://www.google.com/maps/dir/?api=1" + (L.valid(origin) ? "&origin=" + encodeURIComponent(pair(origin)) : "") +
      "&destination=" + encodeURIComponent(pair(dest));
  };
  // "24.8103, 88.9414" (বাংলা অঙ্কও চলে) থেকে লোকেশন; ভুল হলে null
  L.parse = function (text) {
    var t = ascii(text).trim();
    var m = /^(-?\d{1,3}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(t);
    if (!m) return null;
    var loc = { lat: Number(m[1]), lng: Number(m[2]) };
    return L.valid(loc) ? L.clean(loc) : null;
  };
  L.mapLink = function (loc, text, cls) {
    return el("a", { class: cls || "btn btn-soft btn-sm", href: L.searchUrl(loc), target: "_blank", rel: "noopener", text: text || "ম্যাপে দেখুন" });
  };
  L.agoText = function (ms) {
    var min = Math.max(0, Math.round(ms / 60000));
    if (min < 1) return "এইমাত্র";
    return bn(min) + " মিনিট আগে";
  };

  // ---------- ফোনের অবস্থান নেওয়া (বাংলা বার্তাসহ) ----------
  L.MSG = {
    insecure: "এই পাতা নিরাপদ (https) সংযোগে খোলা নেই, তাই লোকেশন নেওয়া যাচ্ছে না।",
    unsupported: "এই ফোন বা ব্রাউজারে লোকেশন নেওয়ার ব্যবস্থা নেই।",
    denied: "লোকেশনের অনুমতি দেওয়া হয়নি। ব্রাউজার বা ফোনের সেটিংস থেকে এই সাইটের জন্য লোকেশন অনুমতি চালু করে আবার চাপুন।",
    unavailable: "লোকেশন পাওয়া যাচ্ছে না। ফোনের লোকেশন (GPS) চালু করে খোলা জায়গায় গিয়ে আবার চেষ্টা করুন।",
    timeout: "লোকেশন পেতে বেশি সময় লাগছে। ফোনের লোকেশন (GPS) চালু আছে কি না দেখে আবার চেষ্টা করুন।"
  };
  function geoErr(code) { return { code: code, message: L.MSG[code] || L.MSG.unavailable }; }
  function geoCode(err) { return err && err.code === 1 ? "denied" : err && err.code === 3 ? "timeout" : "unavailable"; }
  L.precheck = function () {
    if (window.isSecureContext === false) return geoErr("insecure");
    if (!navigator.geolocation) return geoErr("unsupported");
    return null;
  };
  L.getPosition = function (opts) {
    return new Promise(function (resolve, reject) {
      var pre = L.precheck();
      if (pre) { reject(pre); return; }
      try {
        navigator.geolocation.getCurrentPosition(function (pos) {
          var loc = L.clean({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }, true);
          if (loc) resolve(loc); else reject(geoErr("unavailable"));
        }, function (err) { reject(geoErr(geoCode(err))); },
        opts || { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
      } catch (e) { reject(geoErr("unavailable")); }
    });
  };

  // ================= মূল পেজ: বুকিং ফর্মে "আমার লোকেশন দিন" =================
  var bookLoc = null;
  window.AJ_BOOKLOC = { get: function () { return bookLoc; }, clear: function () { bookLoc = null; if (L._bookPaint) L._bookPaint(); } };
  L.mountBooking = function (form) {
    if (!form || form.querySelector(".aj-loc")) return null;
    var addr = form.querySelector("input[name=address]");
    var anchor = addr ? (addr.closest ? addr.closest("label") : addr.parentNode) : null;
    var btn = el("button", { type: "button", class: "aj-loc-btn", text: "📍 আমার লোকেশন দিন" });
    var rm = el("button", { type: "button", class: "aj-loc-rm", text: "লোকেশন সরিয়ে দিন" });
    var status = el("p", { class: "aj-loc-status", role: "status" });
    var consent = el("p", { class: "aj-loc-consent", text: "ইচ্ছা হলে দিন; না দিলেও বুকিং হবে। লোকেশন দিলে তা শুধু আমাদের অফিস ও আপনার রোগীর জন্য নির্ধারিত নার্স দেখবেন, যাতে বাড়ি খুঁজে পেতে সুবিধা হয়।" });
    var box = el("div", { class: "aj-loc" }, el("div", { class: "aj-loc-row" }, btn, rm), status, consent);
    function paint(msg, isErr) {
      rm.hidden = !bookLoc;
      btn.textContent = bookLoc ? "📍 লোকেশন আবার নিন" : "📍 আমার লোকেশন দিন";
      status.className = "aj-loc-status" + (isErr ? " err" : bookLoc ? " ok" : "");
      status.textContent = msg || (bookLoc ? "লোকেশন নেওয়া হয়েছে (আনুমানিক " + bn(bookLoc.acc || 0) + " মিটারের মধ্যে)।" : "");
    }
    L._bookPaint = function () { paint(""); };
    btn.addEventListener("click", function () {
      btn.disabled = true; paint("লোকেশন নেওয়া হচ্ছে… ফোন অনুমতি চাইলে \"অনুমতি দিন\" চাপুন।");
      L.getPosition().then(function (loc) { bookLoc = loc; btn.disabled = false; paint(""); },
        function (err) { btn.disabled = false; paint(err.message + " লোকেশন ছাড়াও বুকিং পাঠানো যাবে।", true); });
    });
    rm.addEventListener("click", function () { bookLoc = null; paint("লোকেশন সরানো হয়েছে।"); });
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(box, anchor.nextSibling);
    else form.insertBefore(box, form.firstChild);
    paint("");
    if (!document.getElementById("ajLocStyle")) {
      var st = el("style", { id: "ajLocStyle" });
      st.textContent = ".aj-loc{display:grid;gap:6px}.aj-loc-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}" +
        ".aj-loc-btn,.aj-loc-rm{font:inherit;font-weight:700;border-radius:12px;padding:10px 14px;min-height:44px;cursor:pointer;border:2px solid #ece8f7;background:#fff;color:#1f1d3a}" +
        ".aj-loc-btn{border-color:#14b8a6;color:#0f766e}.aj-loc-rm{color:#e11d48;border-color:#fecdd3}.aj-loc-btn[disabled]{opacity:.6}" +
        ".aj-loc-status{margin:0;font-size:.92rem;font-weight:600;color:#5d5b7a;min-height:0}.aj-loc-status.ok{color:#15803d}.aj-loc-status.err{color:#be123c}" +
        ".aj-loc-consent{margin:0;font-size:.82rem;color:#5d5b7a;line-height:1.5}";
      document.head.appendChild(st);
    }
    return box;
  };
  function autoMount() { var f = document.getElementById("bookingForm"); if (f) L.mountBooking(f); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", autoMount); else autoMount();

  // ব্যাকআপে নতুন ডকুমেন্ট (admin4.js এই তালিকা পড়ে)
  var BK = (window.AJ_BACKUP = window.AJ_BACKUP || { top: [], site: [], sub: [] });
  if (BK.sub.indexOf("live") === -1) BK.sub.push("live");

  // ================= প্যানেল (অ্যাডমিন / নার্স / পরিবার) =================
  function AJ() { return window.AJ; }
  function offline() { return !!(window.AJ_OFFLINE && window.AJ_OFFLINE.isOffline && window.AJ_OFFLINE.isOffline()); }
  function liveRef(pid, uid) { return AJ().db.collection("patients").doc(pid).collection("live").doc(uid); }

  // ---------- নার্স: "রওনা দিলাম" শেয়ার (একসাথে একজন রোগীর জন্য) ----------
  var share = (L.share = { pid: "", label: "", watchId: null, startedAt: 0, lastWriteAt: 0, lastLoc: null, writes: 0, timer: null, listeners: [] });
  var LS_KEY = "aj_live_share";
  function emit() { share.listeners.slice().forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); paintBanner(); }
  share.onChange = function (f) { share.listeners.push(f); return function () { var i = share.listeners.indexOf(f); if (i !== -1) share.listeners.splice(i, 1); }; };
  // লেখার দরকার আছে কি না: প্রথমবার, অথবা ৪৫ সেকেন্ড পেরিয়েছে এবং (৫০ মিটার সরেছে অথবা ৫ মিনিট হয়ে গেছে)
  L.shouldWrite = function (now, lastAt, lastLoc, loc) {
    if (!lastAt || !lastLoc) return true;
    if (now - lastAt < MIN_GAP_MS) return false;
    var km = L.haversineKm(lastLoc, loc);
    return (km !== null && km * 1000 >= MIN_MOVE_M) || (now - lastAt >= HEARTBEAT_MS);
  };
  function onPos(pos) {
    if (!share.pid) return;
    var now = Date.now();
    if (now - share.startedAt > MAX_SHARE_MS) { share.stop("অনেকক্ষণ হয়ে যাওয়ায় লোকেশন শেয়ার নিজে থেকে বন্ধ হয়েছে।"); return; }
    var loc = L.clean({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }, true);
    if (!loc || offline()) return;
    if (!L.shouldWrite(now, share.lastWriteAt, share.lastLoc, loc)) return;
    share.lastWriteAt = now; share.lastLoc = loc; share.writes++;
    var A = AJ(), pid = share.pid;
    liveRef(pid, A.me.uid).set({
      lat: loc.lat, lng: loc.lng, acc: loc.acc, nurseId: A.me.uid, nurseName: String((A.profile && A.profile.name) || "").slice(0, 80),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }).then(function () { share.sentAt = Date.now(); share.error = ""; emit(); })
      .catch(function (err) {
        if (share.pid !== pid) return;
        if (err && err.code === "permission-denied") share.stop("লোকেশন শেয়ারের অনুমতি নেই। অফিসে জানান।", true);
        else { share.error = "শেষ অবস্থানটি পাঠানো যায়নি; আবার চেষ্টা হবে।"; share.lastWriteAt = 0; emit(); }
      });
    emit();
  }
  function onPosErr(err) {
    var code = geoCode(err);
    if (code === "denied") share.stop(L.MSG.denied, true);
    else { share.error = L.MSG[code]; emit(); }
  }
  share.start = function (p) {
    var A = AJ();
    if (offline()) { A.toast("ইন্টারনেট ছাড়া লোকেশন শেয়ার করা যায় না।", true); return false; }
    var pre = L.precheck();
    if (pre) { A.toast(pre.message, true); return false; }
    if (share.pid && share.pid !== p.id) share.stop("");
    if (share.pid === p.id) return true;
    share.pid = p.id; share.label = (p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : "");
    share.startedAt = Date.now(); share.lastWriteAt = 0; share.lastLoc = null; share.writes = 0; share.sentAt = 0; share.error = "";
    try { window.localStorage.setItem(LS_KEY, p.id); } catch (e) { /* ignore */ }
    try {
      share.watchId = navigator.geolocation.watchPosition(onPos, onPosErr, { enableHighAccuracy: true, maximumAge: 15000, timeout: 60000 });
    } catch (e) { share.pid = ""; A.toast(L.MSG.unavailable, true); return false; }
    share.timer = setInterval(function () {
      if (share.pid && Date.now() - share.startedAt > MAX_SHARE_MS) share.stop("অনেকক্ষণ হয়ে যাওয়ায় লোকেশন শেয়ার নিজে থেকে বন্ধ হয়েছে।");
      else emit();
    }, 30000);
    if (A.log) A.log("loc-share-start", p.id, share.label);
    emit();
    return true;
  };
  // শেয়ার বন্ধ: নজর রাখা থামে এবং সার্ভারের ডকুমেন্টটি মুছে ফেলা হয় (কোনো ইতিহাস থাকে না)
  share.stop = function (msg, isErr) {
    var A = AJ(), pid = share.pid, label = share.label;
    if (share.watchId !== null) { try { navigator.geolocation.clearWatch(share.watchId); } catch (e) { /* ignore */ } }
    if (share.timer) clearInterval(share.timer);
    share.watchId = null; share.timer = null; share.pid = ""; share.label = ""; share.lastLoc = null; share.error = "";
    try { window.localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ }
    if (pid && A && A.me) {
      liveRef(pid, A.me.uid).delete().catch(function () { /* পরের বার পাতা খুললে আবার চেষ্টা হয় */ try { window.localStorage.setItem(LS_KEY, pid); } catch (e) { /* ignore */ } });
      if (A.log) A.log("loc-share-stop", pid, label);
    }
    if (msg && A) A.toast(msg, !!isErr);
    emit();
  };
  // আগেরবার পাতা বন্ধ হয়ে গিয়ে থাকলে পড়ে থাকা অবস্থানটি মুছে ফেলা হয়
  L.cleanupStale = function () {
    var A = AJ(), pid = "";
    try { pid = window.localStorage.getItem(LS_KEY) || ""; } catch (e) { /* ignore */ }
    if (!pid || !A || !A.me || share.pid === pid) return;
    liveRef(pid, A.me.uid).delete().then(function () { try { window.localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ } }).catch(function () { /* ignore */ });
  };
  function paintBanner() {
    var b = document.getElementById("ajShareBar");
    document.body.classList.toggle("sharing", !!share.pid);
    if (!share.pid) { if (b) b.parentNode.removeChild(b); return; }
    if (!b) {
      b = el("div", { id: "ajShareBar", class: "share-bar", role: "status" });
      document.body.appendChild(b);
    }
    clear(b);
    b.appendChild(el("span", { class: "share-dot", "aria-hidden": "true" }));
    b.appendChild(el("span", { class: "share-text", text: "লোকেশন শেয়ার চালু আছে · রোগী: " + share.label }));
    b.appendChild(el("button", { type: "button", class: "btn btn-danger btn-sm", text: "শেয়ার বন্ধ করুন", onclick: function () { share.stop("লোকেশন শেয়ার বন্ধ করা হয়েছে।"); } }));
  }

  // নার্সের রোগী-পাতার বাক্স: বাড়ির পথ + রওনা দিলাম / শেয়ার বন্ধ
  L.nurseBox = function (p) {
    var A = AJ(), h = A.h;
    var box = h("div", { class: "card loc-box" });
    function draw() {
      A.clear(box);
      box.appendChild(h("h3", { class: "sub", text: "লোকেশন ও পথ" }));
      if (L.valid(p.loc)) {
        box.appendChild(h("div", { class: "card-actions" },
          h("a", { class: "btn btn-soft btn-sm", target: "_blank", rel: "noopener", href: L.dirUrl(null, p.loc), text: "ম্যাপে পথ দেখুন" }),
          L.mapLink(p.loc, "বাড়ির লোকেশন ম্যাপে দেখুন")));
      } else {
        box.appendChild(h("p", { class: "small muted", text: "রোগীর বাড়ির লোকেশন এখনো দেওয়া হয়নি, তাই ম্যাপে পথ দেখানো যাচ্ছে না। ঠিকানা দেখে যান অথবা অফিসে জানান।" }));
      }
      var on = share.pid === p.id;
      if (on) {
        box.appendChild(h("div", { class: "ok-box", text: "লোকেশন শেয়ার চালু আছে।" + (share.sentAt ? " শেষ পাঠানো: " + L.agoText(Date.now() - share.sentAt) + "।" : " অবস্থান নেওয়া হচ্ছে…") }));
        if (share.error) box.appendChild(h("div", { class: "warn-box", text: share.error }));
        box.appendChild(h("button", { class: "btn btn-danger btn-block", type: "button", text: "শেয়ার বন্ধ করুন", onclick: function () { share.stop("লোকেশন শেয়ার বন্ধ করা হয়েছে।"); } }));
      } else {
        box.appendChild(h("button", { class: "btn btn-main btn-block", type: "button", text: "রওনা দিলাম (লোকেশন শেয়ার করুন)", onclick: function () { share.start(p); } }));
        if (share.pid) box.appendChild(h("p", { class: "small muted", text: "এখন অন্য রোগীর জন্য শেয়ার চলছে (" + share.label + ")। এখানে চালু করলে সেটি বন্ধ হবে।" }));
      }
      box.appendChild(h("p", { class: "small", text: "চালু করলে আপনার অবস্থান শুধু অফিস (অ্যাডমিন) ও এই রোগীর পরিবার দেখবেন। এই পাতা খোলা ও ফোনের পর্দা চালু থাকা পর্যন্ত চলে; \"শেয়ার বন্ধ করুন\" চাপলে, ডিউটি শুরু বা শেষ করলে, বা দেড় ঘণ্টা পরে নিজে থেকে বন্ধ হয়। কোনো ইতিহাস রাখা হয় না।" }));
    }
    var off = share.onChange(function () { if (document.body.contains(box)) draw(); else off(); });
    draw();
    return box;
  };

  // ---------- অ্যাডমিন ও পরিবার: নার্স কত দূরে ----------
  // ফেরত: { el, stop }। patients/{pid}/live শোনে; ১৫ মিনিটের বেশি পুরোনো অবস্থান দেখানো হয় না।
  L.distanceBox = function (pid, p, opts) {
    var A = AJ(), h = A.h;
    opts = opts || {};
    var box = h("div", { class: "card loc-box" }), rows = [], failed = false, loaded = false;
    function draw() {
      A.clear(box);
      box.appendChild(h("h3", { class: "sub", text: "নার্স কত দূরে" }));
      var home = L.valid(p.loc) ? p.loc : null;
      if (failed) { box.appendChild(h("p", { class: "small muted", text: "নার্সের অবস্থান এখন দেখা যাচ্ছে না।" })); }
      else if (!loaded) { box.appendChild(h("p", { class: "small muted", text: "লোড হচ্ছে…" })); }
      else {
        var now = Date.now();
        var fresh = rows.filter(function (r) { var d = A.toDate(r.updatedAt); return L.valid(r) && d && now - d.getTime() <= STALE_MS; });
        if (!fresh.length) box.appendChild(h("p", { class: "small muted", text: "নার্স এখন লোকেশন শেয়ার করছেন না। নার্স \"রওনা দিলাম\" চাপলে এখানে দূরত্ব দেখাবে।" }));
        fresh.forEach(function (r) {
          var d = A.toDate(r.updatedAt), nm = r.nurseName ? "নার্স " + r.nurseName : "নার্স";
          var km = home ? L.haversineKm(r, home) : null;
          box.appendChild(h("p", { class: "loc-dist", text: home ? nm + " আনুমানিক " + L.kmText(km) + " দূরে (সোজা মাপে)" : nm + " লোকেশন শেয়ার করছেন।" }));
          box.appendChild(h("p", { class: "small muted", text: "শেষ আপডেট: " + A.fmt(r.updatedAt) + " (" + L.agoText(now - d.getTime()) + ")" }));
          box.appendChild(h("div", { class: "card-actions" },
            home ? h("a", { class: "btn btn-main btn-sm", target: "_blank", rel: "noopener", href: L.dirUrl(r, home), text: "ম্যাপে পথ দেখুন" }) : null,
            L.mapLink(r, "নার্সের অবস্থান ম্যাপে দেখুন")));
        });
      }
      if (!home) box.appendChild(h("p", { class: "small muted", text: "রোগীর বাড়ির লোকেশন দেওয়া নেই, তাই দূরত্ব হিসাব করা যাচ্ছে না।" + (opts.admin ? " উপরের ফর্মে \"বাড়ির লোকেশন\" ঘরে যোগ করুন।" : " অফিসে জানালে যোগ করে দেওয়া হবে।") }));
      else if (!opts.admin) box.appendChild(h("div", { class: "card-actions" }, L.mapLink(home, "বাড়ির লোকেশন ম্যাপে দেখুন")));
      box.appendChild(h("p", { class: "small", text: "দূরত্বটি সোজা মাপের আনুমানিক হিসাব; রাস্তার আসল দূরত্ব ও সময় দেখতে \"ম্যাপে পথ দেখুন\" চাপুন।" }));
    }
    draw();
    var unsub = null, timer = setInterval(function () { if (loaded) draw(); }, 30000);
    try {
      unsub = A.db.collection("patients").doc(pid).collection("live").onSnapshot(function (snap) {
        loaded = true; failed = false;
        rows = snap.docs.map(function (d) { return d.data(); });
        draw();
      }, function () { failed = true; draw(); });
    } catch (e) { failed = true; draw(); }
    return { el: box, stop: function () { clearInterval(timer); if (unsub) unsub(); } };
  };

  // ---------- অ্যাডমিন: রোগীর ফর্মে "বাড়ির লোকেশন" ঘর ----------
  // ফেরত: { el, read() } যেখানে read() দেয় { ok, loc } অথবা { ok:false, msg }
  L.adminField = function (p, bookings) {
    var A = AJ(), h = A.h;
    var cur = L.valid(p.loc) ? L.clean(p.loc) : null;
    var input = h("input", { type: "text", maxlength: "40", inputmode: "text", placeholder: "যেমন: 24.8103, 88.9414", value: cur ? L.fmt(cur) : "" });
    var msg = h("p", { class: "msg" });
    var link = h("span", {});
    function say(t, ok) { msg.className = "msg " + (ok ? "ok" : "err"); msg.textContent = t || ""; }
    function paintLink() {
      A.clear(link);
      var loc = L.parse(input.value);
      if (loc) link.appendChild(L.mapLink(loc, "ম্যাপে দেখুন"));
    }
    function setLoc(loc, t) { cur = loc; input.value = loc ? L.fmt(loc) : ""; paintLink(); say(t, true); }
    input.addEventListener("input", function () { say(""); paintLink(); });
    var fromB = null;
    (bookings || []).forEach(function (b) { if (!fromB && p.bookingNo && (b.bookingNo === p.bookingNo || b.id === p.bookingNo) && L.valid(b.loc)) fromB = L.clean(b.loc); });
    var acts = h("div", { class: "card-actions" },
      fromB ? h("button", { class: "btn btn-soft btn-sm", type: "button", text: "বুকিং থেকে নিন", onclick: function () { setLoc(fromB, "বুকিংয়ের লোকেশন বসানো হয়েছে। সংরক্ষণ চাপলে জমা হবে।"); } }) : null,
      h("button", { class: "btn btn-soft btn-sm", type: "button", text: "এই ডিভাইসের লোকেশন নিন", onclick: function () {
        var b = this; b.disabled = true; say("লোকেশন নেওয়া হচ্ছে…", true);
        L.getPosition().then(function (loc) { b.disabled = false; setLoc(loc, "এই ডিভাইসের লোকেশন বসানো হয়েছে (আনুমানিক " + bn(loc.acc || 0) + " মিটার)। রোগীর বাড়িতে থাকলে তবেই এটি ব্যবহার করুন।"); },
          function (err) { b.disabled = false; say(err.message, false); });
      } }),
      h("button", { class: "btn btn-danger btn-sm", type: "button", text: "লোকেশন মুছুন", onclick: function () { setLoc(null, "লোকেশন মুছে দেওয়া হয়েছে। সংরক্ষণ চাপলে কার্যকর হবে।"); } }),
      link);
    var wrap = h("fieldset", { class: "loc-field" }, h("legend", { text: "বাড়ির লোকেশন (ইচ্ছা হলে)" }),
      h("label", {}, "অক্ষাংশ, দ্রাঘিমাংশ (গুগল ম্যাপ থেকে কপি করে বসানো যায়)", input), acts, msg,
      h("div", { class: "small muted", text: "এই লোকেশন দেখেন শুধু আপনি, এই রোগীর দায়িত্বপ্রাপ্ত নার্স ও যুক্ত পরিবার।" }));
    paintLink();
    return {
      el: wrap,
      read: function () {
        var t = input.value.trim();
        if (!t) return { ok: true, loc: null };
        var loc = L.parse(t);
        if (!loc) return { ok: false, msg: "বাড়ির লোকেশন ঠিকভাবে লেখা হয়নি। যেমন: 24.8103, 88.9414 (অথবা ঘরটি খালি রাখুন)।" };
        // আগের মান না বদলালে নির্ভুলতার ঘরটিও রেখে দেওয়া হয়
        if (cur && cur.lat === loc.lat && cur.lng === loc.lng) return { ok: true, loc: cur };
        return { ok: true, loc: loc };
      }
    };
  };
})();
