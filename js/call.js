/* সাইটের ভেতরে ভিডিও কল (WebRTC, সরাসরি দুই ফোনের মধ্যে; কোনো পেইড সেবা নয়)।
   সংকেত (offer/answer) Firestore-এর calls/{id} ডকুমেন্টে যায়; কল শেষ হলে সেটি মুছে ফেলা হয়, থাকে শুধু ছোট খাতা calllog/{id}।
   কল রেকর্ড হয় না: ছবি/শব্দ সার্ভারে যায় না, কোথাও জমা থাকে না। কারো ফোন নম্বর বা ইমেইল অপর পক্ষকে দেখানো হয় না।
   কে কাকে কল করতে পারে তা firestore.rules ঠিক করে; এই ফাইল শুধু বোতাম দেখায়।
   common.js-এর পরে এবং পাতার নিজস্ব ফাইলের (nurse.js / family.js / admin.js) আগে লোড হবে। */
(function () {
  "use strict";
  var AJ = window.AJ;
  if (!AJ || !AJ.h || !AJ.guard) return;
  var h = AJ.h;
  var C = (AJ.call = {});
  var OFFICE = "01772846012";

  // ---------- এক জায়গায় সব সেটিং। পরে TURN রিলে যোগ করতে হলে শুধু iceServers তালিকায় একটি লাইন যোগ করলেই হবে:
  //   { urls: "turn:example.com:3478", username: "...", credential: "..." }
  C.CONFIG = {
    iceServers: [
      { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
      { urls: "stun:stun.cloudflare.com:3478" }
    ],
    ringMs: 40000,        // এত সময় কেউ না ধরলে "মিসড কল"
    connectMs: 30000,     // ধরার পরে এত সময়ে জোড়া না লাগলে "জোড়া লাগছে না"
    gatherMs: 2500,       // ঠিকানা (ICE) জোগাড়ের জন্য অপেক্ষা
    cooldownMs: 60000,    // না ধরা / বাতিল হওয়া কলের পরে একই জনকে আবার কল করার আগে বিরতি
    maxPerHour: 6,        // এক ঘণ্টায় সর্বোচ্চ কল (অ্যাডমিন ছাড়া)
    maxOpenReq: 3,        // একসাথে সর্বোচ্চ খোলা অনুরোধ
    maxLateIce: 10
  };
  (function () { var o = window.AJ_CALL_CONFIG || {}, k; for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) C.CONFIG[k] = o[k]; })();
  var CFG = C.CONFIG;

  C.FAIL_TEXT = "এই নেটওয়ার্কে ভিডিও কল জোড়া লাগছে না। ওয়াইফাই দিয়ে চেষ্টা করুন বা অফিসে কল করুন: " + OFFICE;
  C.KEEP_TEXT = "কলের তথ্য (কে, কাকে, কখন) অফিসে সংরক্ষিত থাকে।";
  C.OPEN_TEXT = "কল তখনই পৌঁছায় যখন অপর পক্ষের এই সাইটের পাতা খোলা থাকে (ফোনে আলাদা কোনো ঘণ্টা বাজে না)। না পেলে তিনি পরে পাতা খুললে \"মিসড কল\" দেখবেন।";
  C.OUTCOME = { answered: "কথা হয়েছে", missed: "ধরেননি (মিসড)", rejected: "কেটে দিয়েছেন", busy: "ব্যস্ত ছিলেন", failed: "জোড়া লাগেনি", cancelled: "কলকারী কেটে দিয়েছেন" };
  C.REQ_STATUS = { open: "অপেক্ষায়", called: "কল করা হয়েছে", cancelled: "বাতিল" };

  // ব্যাকআপ ও কার্যক্রমের খাতায় নতুন নাম
  var BK = (window.AJ_BACKUP = window.AJ_BACKUP || { top: [], site: [], sub: [] });
  ["calllog", "callreq", "callcomplaint"].forEach(function (n) { if (BK.top.indexOf(n) < 0) BK.top.push(n); });
  if (BK.site.indexOf("callgate") < 0) BK.site.push("callgate");
  if (AJ.LOG_ACTIONS) {
    AJ.LOG_ACTIONS["call"] = "ভিডিও কল"; AJ.LOG_ACTIONS["callreq-add"] = "কলের অনুরোধ";
    AJ.LOG_ACTIONS["callreq-called"] = "অনুরোধে কল করা"; AJ.LOG_ACTIONS["callreq-cancel"] = "কলের অনুরোধ বাতিল";
    AJ.LOG_ACTIONS["call-switch"] = "ভিডিও কলের সুইচ বদল"; AJ.LOG_ACTIONS["call-block"] = "একজনের ভিডিও কল বন্ধ/চালু";
    AJ.LOG_ACTIONS["call-complaint"] = "কল নিয়ে অভিযোগ";
  }

  var db = null, me = null, profile = null, role = "";
  var gate = { enabled: false, on: false, adminId: "", adminName: "" }, gateLoaded = false;
  var gateSubs = [], myReqs = [], reqSubs = [];
  var cur = null;          // চলতি কল
  var ringing = null;      // বাজতে থাকা (এখনো না ধরা) আগত কল
  var handled = {};        // যে আগত কলের ব্যবস্থা হয়ে গেছে
  C.state = function () { return cur ? cur.state : (ringing ? "incoming" : "idle"); };
  C.current = function () { return cur; };
  C.gate = function () { return gate; };

  function roleLabel(r) { return (AJ.ROLE_LABEL && AJ.ROLE_LABEL[r]) || ""; }
  function who(name, r) { return (name || "নাম নেই") + (roleLabel(r) ? " · " + roleLabel(r) : ""); }
  function ms(t) { try { if (!t) return 0; if (typeof t.toMillis === "function") return t.toMillis(); if (t instanceof Date) return t.getTime(); } catch (e) { /* ignore */ } return 0; }
  function when(t) { return AJ.fmt ? AJ.fmt(t) : ""; }
  function ls(key, val) {
    try { if (val === undefined) return window.localStorage.getItem(key); if (val === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, val); } catch (e) { /* ignore */ }
    return null;
  }
  function durText(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    var t = (m ? m + " মিনিট " : "") + s + " সেকেন্ড";
    return AJ.bn ? AJ.bn(t) : t;
  }
  function clock(sec) { var m = Math.floor(sec / 60), s = sec % 60; var t = (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s; return AJ.bn ? AJ.bn(t) : t; }
  function label(p) { return p ? ((p.name || "") + (p.patientNo ? " (" + p.patientNo + ")" : "")).slice(0, 120) : ""; }
  function notify(list) { list.slice().forEach(function (f) { try { f(); } catch (e) { /* ignore */ } }); }
  // অন্য ফাইলের (js/tix.js টিকিট, js/push.js অ্যাপের ঘণ্টা) জন্য ছোট সংযোগ-বিন্দু। এগুলো না থাকলে কল আগের মতোই চলে।
  C.hooks = { init: [], created: [], incoming: [], answered: [], ended: [] };
  function fire(name, arg) { (C.hooks[name] || []).slice().forEach(function (f) { try { f(arg); } catch (e) { /* ignore */ } }); }
  C.ctx = function () { return { db: db, me: me, profile: profile, role: role, gate: gate, gateLoaded: gateLoaded }; };
  C.util = { who: who, ms: ms, when: when, label: label, roleLabel: roleLabel, live: function (el, draw) { live(el, gateSubs, draw); } };

  // ---------- স্টাইল ----------
  (function () {
    var st = document.createElement("style"); st.id = "ajCallStyle";
    st.textContent =
      "#ajCall{position:fixed;inset:0;z-index:2147482000;background:#0b1020;color:#fff;display:flex;flex-direction:column;font-family:'Hind Siliguri','Segoe UI',sans-serif}" +
      "#ajCall .cv-stage{position:relative;flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}" +
      "#ajCall video.cv-remote{width:100%;height:100%;object-fit:contain;background:#0b1020}" +
      "#ajCall video.cv-local{position:absolute;right:12px;top:12px;width:28vw;max-width:170px;min-width:92px;aspect-ratio:3/4;object-fit:cover;border-radius:14px;border:2px solid rgba(255,255,255,.7);background:#111;box-shadow:0 8px 22px rgba(0,0,0,.4)}" +
      "#ajCall .cv-info{position:absolute;left:0;right:0;top:0;padding:14px 16px 26px;padding-right:calc(28vw + 26px);background:linear-gradient(#0b1020cc,#0b102000);pointer-events:none}" +
      "#ajCall .cv-name{font-size:1.25rem;font-weight:800;overflow-wrap:anywhere;text-shadow:0 1px 4px #000}" +
      "#ajCall .cv-status{font-size:1rem;font-weight:600;opacity:.95;margin-top:2px;text-shadow:0 1px 4px #000}" +
      "#ajCall .cv-center{position:absolute;left:16px;right:16px;top:50%;transform:translateY(-50%);text-align:center;font-size:1.05rem;font-weight:700;line-height:1.6;text-shadow:0 1px 4px #000}" +
      "#ajCall .cv-center .cv-big{font-size:1.5rem;font-weight:800;margin-bottom:6px;overflow-wrap:anywhere}" +
      "#ajCall .cv-foot{flex:0 0 auto;padding:10px 12px calc(12px + env(safe-area-inset-bottom,0px));background:#0b1020;display:grid;gap:8px}" +
      "#ajCall .cv-keep{font-size:.8rem;text-align:center;opacity:.85;margin:0}" +
      "#ajCall .cv-btns{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}" +
      "#ajCall .cv-btns button{font:inherit;font-weight:800;font-size:.92rem;border:0;border-radius:14px;padding:10px 12px;min-height:48px;min-width:74px;flex:1 1 74px;max-width:150px;cursor:pointer;background:#273050;color:#fff}" +
      "#ajCall .cv-btns button.on{background:#f59e0b;color:#1f1d3a}" +
      "#ajCall .cv-btns button.end{background:#dc2626}" +
      "#ajCall .cv-btns button.ok{background:#16a34a}" +
      "#ajCall .cv-btns button:disabled{opacity:.5}" +
      "#ajCall textarea{width:100%;box-sizing:border-box;border-radius:12px;border:0;padding:10px;font:inherit;min-height:84px}" +
      "#ajCall .cv-pulse{width:86px;height:86px;border-radius:50%;margin:0 auto 14px;background:#16a34a;animation:cvPulse 1.2s infinite;display:flex;align-items:center;justify-content:center;font-size:2rem}" +
      "@keyframes cvPulse{0%{box-shadow:0 0 0 0 rgba(22,163,74,.7)}100%{box-shadow:0 0 0 26px rgba(22,163,74,0)}}" +
      "@media (prefers-reduced-motion:reduce){#ajCall .cv-pulse{animation:none}}" +
      ".call-box .card-actions{margin-top:8px}.call-box .call-note{font-size:.84rem;color:var(--muted,#6b7280);margin:8px 0 0}" +
      ".call-req{display:grid;gap:8px;margin-top:10px}.call-req textarea{width:100%;box-sizing:border-box;min-height:70px}" +
      ".call-counts{width:100%;border-collapse:collapse;font-size:.88rem}.call-counts th,.call-counts td{border-bottom:1px solid #e5e7eb;padding:6px 4px;text-align:left;vertical-align:top}" +
      ".call-scroll{overflow-x:auto}";
    document.head.appendChild(st);
  })();

  // ---------- ঘণ্টার শব্দ (ব্রাউজার শব্দ আটকালে শুধু পর্দার বার্তা ও কাঁপুনি থাকে) ----------
  var audio = { ctx: null, timer: null };
  function actx() {
    try {
      if (!audio.ctx) { var A = window.AudioContext || window.webkitAudioContext; if (!A) return null; audio.ctx = new A(); }
      if (audio.ctx.state === "suspended") audio.ctx.resume().catch(function () { /* ignore */ });
      return audio.ctx;
    } catch (e) { return null; }
  }
  function beep(freq, len, vol) {
    var c = actx(); if (!c || c.state !== "running") return false;
    try {
      var o = c.createOscillator(), g = c.createGain();
      o.type = "sine"; o.frequency.value = freq; g.gain.value = vol;
      o.connect(g); g.connect(c.destination);
      var t = c.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.start(t); o.stop(t + len + 0.02);
      return true;
    } catch (e) { return false; }
  }
  function ringStart(incoming) {
    ringStop();
    var tick = function () {
      if (incoming) { beep(880, 0.35, 0.25); setTimeout(function () { beep(660, 0.35, 0.25); }, 380); try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) { /* ignore */ } }
      else beep(440, 0.5, 0.06);
    };
    tick(); audio.timer = setInterval(tick, incoming ? 1800 : 2600);
  }
  function ringStop() { if (audio.timer) { clearInterval(audio.timer); audio.timer = null; } try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) { /* ignore */ } }
  // প্রথম স্পর্শেই শব্দ চালু করে রাখা হয়, যাতে পরে কল এলে ঘণ্টা বাজতে পারে
  ["pointerdown", "keydown"].forEach(function (ev) { document.addEventListener(ev, function () { actx(); }, { passive: true }); });

  // ---------- কলের পর্দা ----------
  var ui = null;
  function screen() {
    if (ui) return ui;
    var u = (ui = {});
    u.remote = h("video", { class: "cv-remote", autoplay: "", playsinline: "" });
    u.local = h("video", { class: "cv-local", autoplay: "", playsinline: "" });
    u.local.muted = true; u.remote.autoplay = true; u.local.autoplay = true;
    u.remote.setAttribute("playsinline", ""); u.local.setAttribute("playsinline", "");
    u.name = h("div", { class: "cv-name" }); u.status = h("div", { class: "cv-status", role: "status" });
    u.center = h("div", { class: "cv-center" });
    u.btns = h("div", { class: "cv-btns" });
    u.extra = h("div", {});
    u.root = h("div", { id: "ajCall", role: "dialog", "aria-label": "ভিডিও কল" },
      h("div", { class: "cv-stage" }, u.remote, u.local, h("div", { class: "cv-info" }, u.name, u.status), u.center),
      h("div", { class: "cv-foot" }, u.extra, u.btns, h("p", { class: "cv-keep", text: C.KEEP_TEXT })));
    document.body.appendChild(u.root);
    return u;
  }
  function closeScreen() {
    if (!ui) return;
    try { ui.remote.srcObject = null; ui.local.srcObject = null; } catch (e) { /* ignore */ }
    if (ui.root.parentNode) ui.root.parentNode.removeChild(ui.root);
    ui = null;
  }
  function btn(text, cls, fn, id) { return h("button", { type: "button", class: cls || "", "data-act": id || "", text: text, onclick: fn }); }
  function setStatus(t) { if (ui) ui.status.textContent = t || ""; }
  function setCenter(big, small) {
    if (!ui) return;
    AJ.clear(ui.center);
    if (big) ui.center.appendChild(h("div", { class: "cv-big", text: big }));
    if (small) ui.center.appendChild(h("div", { text: small }));
  }

  // ---------- ক্যামেরা ও মাইক্রোফোন ----------
  function mediaError(err) {
    var n = (err && err.name) || "";
    if (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError") return "ক্যামেরা ও মাইক্রোফোন ব্যবহারের অনুমতি দেওয়া হয়নি। ফোনের/ব্রাউজারের সেটিংসে এই সাইটের জন্য অনুমতি দিয়ে আবার চেষ্টা করুন।";
    if (n === "NotFoundError" || n === "DevicesNotFoundError" || n === "OverconstrainedError") return "এই ফোনে ক্যামেরা বা মাইক্রোফোন পাওয়া যায়নি।";
    if (n === "NotReadableError" || n === "TrackStartError" || n === "AbortError") return "ক্যামেরা বা মাইক্রোফোন অন্য অ্যাপ ব্যবহার করছে। সেটি বন্ধ করে আবার চেষ্টা করুন।";
    return "ক্যামেরা/মাইক্রোফোন চালু করা যায়নি। আবার চেষ্টা করুন।";
  }
  function supported() { return !!(window.RTCPeerConnection && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  // ফেরত: { stream, audioOnly, note }
  function getMedia(audioOnly, facing) {
    if (!supported()) {
      var e = new Error("unsupported");
      e.bn = (window.isSecureContext === false) ? "নিরাপদ (https) ঠিকানা ছাড়া ভিডিও কল চলে না।" : "এই ব্রাউজারে ভিডিও কল চলে না। Chrome ব্রাউজার বা নতুন অ্যাপ দিয়ে চেষ্টা করুন।";
      return Promise.reject(e);
    }
    var md = navigator.mediaDevices;
    var a = { echoCancellation: true, noiseSuppression: true };
    if (audioOnly) return md.getUserMedia({ audio: a, video: false }).then(function (s) { return { stream: s, audioOnly: true }; }, function (err) { err.bn = mediaError(err); throw err; });
    return md.getUserMedia({ audio: a, video: { facingMode: facing || "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 20, max: 24 } } })
      .then(function (s) { return { stream: s, audioOnly: false }; }, function (err) {
        // ক্যামেরা না পেলে শুধু কথার কল
        return md.getUserMedia({ audio: a, video: false }).then(function (s) {
          return { stream: s, audioOnly: true, note: "ক্যামেরা চালু করা যায়নি, তাই শুধু কথার কল হচ্ছে।" };
        }, function () { err.bn = mediaError(err); throw err; });
      });
  }

  // ---------- সীমা: একই জনকে বারবার কল ও ঘণ্টায় সর্বোচ্চ কল (অ্যাডমিনের জন্য নয়) ----------
  function tries() { try { var a = JSON.parse(ls("aj_call_tries_" + me.uid) || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function limitText(toUid) {
    if (role === "admin") return "";
    var now = Date.now(), list = tries().filter(function (t) { return now - t.at < 3600000; });
    if (list.length >= CFG.maxPerHour) return "এক ঘণ্টায় সর্বোচ্চ " + (AJ.bn ? AJ.bn(CFG.maxPerHour) : CFG.maxPerHour) + "টি কল করা যায়। কিছুক্ষণ পরে চেষ্টা করুন। জরুরি হলে অফিসে কল করুন: " + OFFICE;
    var last = null;
    list.forEach(function (t) { if (t.to === toUid && t.bad && (!last || t.at > last.at)) last = t; });
    if (last && now - last.at < CFG.cooldownMs) {
      var left = Math.ceil((CFG.cooldownMs - (now - last.at)) / 1000);
      return "একটু আগে তিনি কল ধরেননি। " + (AJ.bn ? AJ.bn(left) : left) + " সেকেন্ড পরে আবার চেষ্টা করুন।";
    }
    return "";
  }
  function noteTry(toUid, bad) {
    var now = Date.now(), list = tries().filter(function (t) { return now - t.at < 3600000; });
    list.push({ to: toUid, at: now, bad: !!bad });
    ls("aj_call_tries_" + me.uid, JSON.stringify(list.slice(-40)));
  }
  C.limitText = limitText;

  // ---------- সংযোগ ----------
  function newSession(id, ref, side, other, data) {
    return { id: id, ref: ref, side: side, other: other, data: data, state: "starting", audioOnly: !!data.audioOnly, facing: "user",
      pc: null, dc: null, stream: null, startedAt: 0, done: false, remoteSet: false, iceIn: [], iceOut: [], lateIce: 0, docReady: false,
      unsub: [], timers: [], muted: false, camOff: false, logP: null };
  }
  function later(s, f, t) { var id = setTimeout(f, t); s.timers.push(id); return id; }
  function makePc(s) {
    var pc = (s.pc = new RTCPeerConnection({ iceServers: CFG.iceServers }));
    pc.onicecandidate = function (e) {
      if (!e.candidate || s.done) return;
      // জোগাড় শেষ হওয়ার আগের ঠিকানাগুলো offer/answer-এর ভেতরেই যায়; পরে আসা কয়েকটি আলাদা করে পাঠানো হয়
      if (!s.docReady) return;
      if (s.lateIce >= CFG.maxLateIce) return;
      s.lateIce++;
      var c = JSON.stringify(e.candidate.toJSON ? e.candidate.toJSON() : e.candidate);
      if (c.length <= 2000) s.ref.collection("ice").add({ from: me.uid, cand: c, at: AJ.now() }).catch(function () { /* ignore */ });
    };
    pc.ontrack = function (e) {
      if (!ui) return;
      var st = (e.streams && e.streams[0]) || null;
      if (!st) { st = ui.remote.srcObject || new MediaStream(); st.addTrack(e.track); }
      ui.remote.srcObject = st;
      var p = ui.remote.play(); if (p && p.catch) p.catch(function () { /* ignore */ });
    };
    var onState = function () {
      if (s.done) return;
      var st = pc.iceConnectionState;
      if (st === "connected" || st === "completed") connected(s);
      else if (st === "failed") finish(s, "failed", "failed", C.FAIL_TEXT);
      else if (st === "disconnected" && s.state === "connected") {
        setStatus("সংযোগ দুর্বল, আবার জোড়া লাগানোর চেষ্টা চলছে…");
        later(s, function () { if (!s.done && pc.iceConnectionState !== "connected" && pc.iceConnectionState !== "completed") finish(s, "failed", "failed", "সংযোগ কেটে গেছে। " + C.FAIL_TEXT); }, 12000);
      }
    };
    pc.oniceconnectionstatechange = onState;
    return pc;
  }
  function wireDc(s, dc) {
    s.dc = dc;
    dc.onmessage = function (e) {
      var m; try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m && m.t === "ao") setAudioOnly(s, !!m.on, true);
      if (m && m.t === "bye") remoteEnded(s, "hangup");
    };
  }
  function send(s, m) { try { if (s.dc && s.dc.readyState === "open") s.dc.send(JSON.stringify(m)); } catch (e) { /* ignore */ } }
  // ঠিকানা জোগাড় শেষ হওয়া (বা অল্প অপেক্ষা) পর্যন্ত থেমে সম্পূর্ণ বিবরণ ফেরত দেয়
  function gathered(pc) {
    return new Promise(function (resolve) {
      if (pc.iceGatheringState === "complete") return resolve();
      var t = setTimeout(done, CFG.gatherMs);
      function done() { clearTimeout(t); pc.removeEventListener("icegatheringstatechange", chk); resolve(); }
      function chk() { if (pc.iceGatheringState === "complete") done(); }
      pc.addEventListener("icegatheringstatechange", chk);
    });
  }
  function addIce(s) {
    if (!s.remoteSet || !s.pc) return;
    s.iceIn.splice(0).forEach(function (c) { try { s.pc.addIceCandidate(JSON.parse(c)).catch(function () { /* ignore */ }); } catch (e) { /* ignore */ } });
  }
  function listen(s) {
    s.unsub.push(s.ref.onSnapshot(function (snap) {
      if (s.done) return;
      if (!snap.exists) { if (!snap.metadata.fromCache) remoteEnded(s, "gone"); return; }
      var d = snap.data();
      if (d.status === "ended") { remoteEnded(s, d.endReason || "hangup"); return; }
      if (s.side === "caller" && d.answer && !s.remoteSet) {
        s.remoteSet = true; ringStop();
        s.state = "connecting"; setStatus("তিনি কল ধরেছেন, জোড়া লাগছে…"); setCenter("", "");
        s.pc.setRemoteDescription(d.answer).then(function () { addIce(s); }).catch(function () { finish(s, "failed", "failed", C.FAIL_TEXT); });
        later(s, function () { if (!s.done && s.state !== "connected") finish(s, "failed", "failed", C.FAIL_TEXT); }, CFG.connectMs);
      }
    }, function () { /* অনুমতি চলে গেলে বা ডকুমেন্ট মুছে গেলে */ if (!s.done) remoteEnded(s, "gone"); }));
    s.unsub.push(s.ref.collection("ice").onSnapshot(function (snap) {
      snap.docChanges().forEach(function (ch) {
        if (ch.type !== "added") return;
        var d = ch.doc.data();
        if (d.from === me.uid || typeof d.cand !== "string") return;
        s.iceIn.push(d.cand); addIce(s);
      });
    }, function () { /* ignore */ }));
  }
  function connected(s) {
    if (s.state === "connected") { setStatus(s.audioOnly ? "শুধু কথার কল চলছে" : "কল চলছে"); return; }
    s.state = "connected"; ringStop();
    if (!s.startedAt) s.startedAt = Date.now();
    setCenter("", s.audioOnly ? "শুধু কথার কল (ভিডিও বন্ধ)" : "");
    var tick = function () { if (s.done || !ui) return; setStatus((s.audioOnly ? "শুধু কথার কল · " : "কল চলছে · ") + clock(Math.floor((Date.now() - s.startedAt) / 1000))); };
    tick(); s.tick = setInterval(tick, 1000);
    drawButtons(s);
  }
  function drawButtons(s) {
    if (!ui || s.done) return;
    AJ.clear(ui.btns); AJ.clear(ui.extra);
    var live = s.state === "connected" || s.state === "connecting" || s.state === "ringing" || s.state === "starting";
    if (!live) return;
    ui.btns.appendChild(btn(s.muted ? "মাইক চালু করুন" : "মাইক বন্ধ", s.muted ? "on" : "", function () {
      s.muted = !s.muted; if (s.stream) s.stream.getAudioTracks().forEach(function (t) { t.enabled = !s.muted; }); drawButtons(s);
    }, "mute"));
    var hasVideo = s.stream && s.stream.getVideoTracks().length > 0;
    if (hasVideo && !s.audioOnly) {
      ui.btns.appendChild(btn(s.camOff ? "ক্যামেরা চালু করুন" : "ক্যামেরা বন্ধ", s.camOff ? "on" : "", function () {
        s.camOff = !s.camOff; s.stream.getVideoTracks().forEach(function (t) { t.enabled = !s.camOff; }); drawButtons(s);
      }, "cam"));
      ui.btns.appendChild(btn("ক্যামেরা ঘোরান", "", function () { flip(s); }, "flip"));
    }
    if (hasVideo) ui.btns.appendChild(btn(s.audioOnly ? "ভিডিও চালু করুন" : "শুধু কথা (দুর্বল নেটে)", s.audioOnly ? "on" : "", function () { setAudioOnly(s, !s.audioOnly, false); }, "ao"));
    ui.btns.appendChild(btn("কল শেষ করুন", "end", function () { hangup(); }, "end"));
    ui.local.style.display = hasVideo && !s.audioOnly ? "" : "none";
  }
  // দুর্বল নেটে দুই পক্ষেরই ভিডিও বন্ধ করে শুধু কথা চালু রাখা
  function setAudioOnly(s, on, fromRemote) {
    if (s.done) return;
    s.audioOnly = !!on;
    if (s.stream) s.stream.getVideoTracks().forEach(function (t) { t.enabled = !on && !s.camOff; });
    if (!fromRemote) send(s, { t: "ao", on: !!on });
    if (ui) ui.remote.style.visibility = on ? "hidden" : "";
    setCenter("", on ? (fromRemote ? "অপর পক্ষ শুধু কথার কল চালু করেছেন (ভিডিও বন্ধ)।" : "শুধু কথার কল (ভিডিও বন্ধ)।") : "");
    drawButtons(s);
  }
  function flip(s) {
    if (s.flipping || !s.stream || !s.pc) return;
    s.flipping = true;
    var next = s.facing === "user" ? "environment" : "user";
    var old = s.stream.getVideoTracks()[0];
    // কিছু ফোন একসাথে দুই ক্যামেরা খুলতে দেয় না, তাই আগেরটি আগে বন্ধ করা হয়
    if (old) { old.stop(); s.stream.removeTrack(old); }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: next }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false }).then(function (ns) {
      var t = ns.getVideoTracks()[0];
      t.enabled = !s.camOff && !s.audioOnly;
      s.stream.addTrack(t); s.facing = next;
      var sender = s.pc.getSenders().filter(function (x) { return x.track === old || (x.track && x.track.kind === "video") || (!x.track && x === s.vSender); })[0] || s.vSender;
      if (sender) return sender.replaceTrack(t);
    }).catch(function () { AJ.toast("ক্যামেরা ঘোরানো যায়নি।", true); }).then(function () { s.flipping = false; if (ui) ui.local.srcObject = s.stream; });
  }
  function attach(s, m) {
    s.stream = m.stream; s.audioOnly = s.audioOnly || m.audioOnly;
    m.stream.getTracks().forEach(function (t) { var sn = s.pc.addTrack(t, m.stream); if (t.kind === "video") s.vSender = sn; });
    if (s.audioOnly) m.stream.getVideoTracks().forEach(function (t) { t.enabled = false; });
    var u = screen(); u.local.srcObject = m.stream;
    if (m.note) AJ.toast(m.note);
  }

  // ---------- কল শুরু (কলকারী) ----------
  // target: { uid, name, role } ; patient: রোগীর ডকুমেন্ট বা null ; ফেরত: Promise<true/false> (কল তৈরি হয়েছে কি না)
  // ticket (ঐচ্ছিক): { id } দিলে কলটি সেই টিকিটের অনুমতিতে হয় (পুরো সাইটের সুইচ বন্ধ থাকলেও); নিয়ম সার্ভারে যাচাই হয়
  C.start = function (target, patient, audioOnly, ticket) {
    if (!me || !target || !target.uid) return Promise.resolve(false);
    if (AJ.offline && AJ.offline()) { AJ.toast("ইন্টারনেট নেই। ভিডিও কল করতে ইন্টারনেট লাগে।", true); return Promise.resolve(false); }
    if (cur || ringing) { AJ.toast("আরেকটি কল চলছে।", true); return Promise.resolve(false); }
    if (!gate.enabled && !(ticket && ticket.id)) { AJ.toast("ভিডিও কল এখন বন্ধ আছে। জরুরি হলে অফিসে কল করুন: " + OFFICE, true); return Promise.resolve(false); }
    if (profile.callBlocked === true) { AJ.toast("আপনার অ্যাকাউন্ট থেকে ভিডিও কল বন্ধ রাখা হয়েছে। অফিসে কল করুন: " + OFFICE, true); return Promise.resolve(false); }
    var lim = limitText(target.uid);
    if (lim) { AJ.toast(lim, true); return Promise.resolve(false); }
    var ref = db.collection("calls").doc();
    var data = { from: me.uid, to: target.uid, fromName: String(profile.name || "").slice(0, 80), fromRole: role,
      toName: String(target.name || "").slice(0, 80), toRole: target.role, patientId: (patient && patient.id) || "", patientLabel: label(patient),
      audioOnly: !!audioOnly, status: "ringing" };
    if (ticket && ticket.id) data.ticketId = String(ticket.id);
    var s = (cur = newSession(ref.id, ref, "caller", { uid: target.uid, name: target.name, role: target.role }, data));
    var u = screen();
    u.name.textContent = who(target.name, target.role);
    setStatus("ক্যামেরা ও মাইক্রোফোন চালু হচ্ছে…"); setCenter("", "");
    AJ.clear(u.btns).appendChild(btn("বাতিল", "end", function () { hangup(); }, "end"));
    return getMedia(!!audioOnly).then(function (m) {
      if (s.done) { m.stream.getTracks().forEach(function (t) { t.stop(); }); return false; }
      makePc(s); wireDc(s, s.pc.createDataChannel("aj")); attach(s, m);
      data.audioOnly = s.audioOnly;
      return s.pc.createOffer().then(function (o) { return s.pc.setLocalDescription(o); }).then(function () { return gathered(s.pc); }).then(function () {
        if (s.done) return false;
        var sdp = s.pc.localDescription.sdp;
        if (sdp.length > 20000) throw new Error("sdp too long");
        data.offer = { type: "offer", sdp: sdp }; data.createdAt = AJ.now();
        return ref.set(data).then(function () {
          if (s.done) { cleanupDoc(ref, 0); return false; }
          s.docReady = true; s.state = "ringing";
          fire("created", { id: ref.id, data: data });
          setStatus("কল যাচ্ছে…"); setCenter(who(target.name, target.role), "তাঁর পাতা খোলা থাকলে ঘণ্টা বাজবে। ৪০ সেকেন্ডে না ধরলে কল নিজে থেকে কেটে যাবে।");
          ringStart(false); drawButtons(s); listen(s);
          later(s, function () { if (!s.done && s.state === "ringing") finish(s, "missed", "timeout", "তিনি কল ধরেননি। তিনি পাতা খুললে \"মিসড কল\" দেখবেন।"); }, CFG.ringMs);
          return true;
        });
      });
    }).catch(function (err) {
      var denied = err && (err.code === "permission-denied");
      var t = (err && err.bn) || (denied ? (data.ticketId ? "এই টিকিটে এখন কল করা যাচ্ছে না (সময়ের বাইরে, টিকিট বাতিল, অথবা অনুমতি নেই)।" : "এই কলটি করার অনুমতি নেই, অথবা ভিডিও কল এখন বন্ধ আছে।") : "কল শুরু করা যায়নি। " + (AJ.errText ? AJ.errText(err) : ""));
      localEnd(s, t, false);
      return false;
    });
  };

  // ---------- আগত কল ----------
  function showIncoming(id, ref, d) {
    ringing = { id: id, ref: ref, data: d };
    var u = screen();
    u.name.textContent = who(d.fromName, d.fromRole); setStatus(d.audioOnly ? "কথার কল আসছে…" : "ভিডিও কল আসছে…");
    AJ.clear(u.center);
    u.center.appendChild(h("div", { class: "cv-pulse", "aria-hidden": "true", text: "☎" }));
    u.center.appendChild(h("div", { class: "cv-big", text: who(d.fromName, d.fromRole) }));
    if (d.patientLabel) u.center.appendChild(h("div", { text: "রোগী: " + d.patientLabel }));
    u.local.style.display = "none";
    AJ.clear(u.extra); AJ.clear(u.btns);
    u.btns.appendChild(btn("গ্রহণ", "ok", function () { accept(false); }, "accept"));
    if (!d.audioOnly) u.btns.appendChild(btn("শুধু কথায় গ্রহণ", "", function () { accept(true); }, "accept-audio"));
    u.btns.appendChild(btn("বাতিল", "end", function () { reject(); }, "reject"));
    ringStart(true);
    fire("incoming", { id: id, data: d });
    ringing.timer = setTimeout(function () { if (ringing && ringing.id === id) { hideIncoming(); } }, CFG.ringMs + 8000);
  }
  function hideIncoming() {
    if (!ringing) return;
    clearTimeout(ringing.timer); ringing = null; ringStop();
    if (!cur) closeScreen();
    C.refreshMissed();
  }
  function reject() {
    if (!ringing) return;
    var r = ringing; handled[r.id] = true;
    r.ref.update({ status: "ended", endReason: "rejected", endedAt: AJ.now() }).catch(function () { /* ignore */ }).then(function () { fire("ended", { id: r.id, side: "callee" }); });
    clearTimeout(r.timer); ringing = null; ringStop(); closeScreen();
  }
  // অ্যাপের নোটিফিকেশনে "ধরুন" চাপলে: ঐ কলটি এখনো বাজতে থাকলে গ্রহণ করা
  C.ringingId = function () { return ringing ? ringing.id : ""; };
  C.acceptIncoming = function (id, audioOnly) { if (ringing && ringing.id === id && !cur) { accept(!!audioOnly); return true; } return false; };
  function accept(audioOnly) {
    if (!ringing || cur) return;
    var r = ringing; clearTimeout(r.timer); ringing = null; ringStop(); handled[r.id] = true;
    var d = r.data;
    var s = (cur = newSession(r.id, r.ref, "callee", { uid: d.from, name: d.fromName, role: d.fromRole }, d));
    s.audioOnly = !!d.audioOnly; s.docReady = false;
    var u = screen();
    u.local.style.display = "";
    u.name.textContent = who(d.fromName, d.fromRole); setStatus("ক্যামেরা ও মাইক্রোফোন চালু হচ্ছে…"); setCenter("", "");
    AJ.clear(u.btns).appendChild(btn("কল শেষ করুন", "end", function () { hangup(); }, "end"));
    getMedia(!!d.audioOnly || !!audioOnly).then(function (m) {
      if (s.done) { m.stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      makePc(s); s.pc.ondatachannel = function (e) { wireDc(s, e.channel); };
      attach(s, m);
      return s.pc.setRemoteDescription(d.offer).then(function () {
        s.remoteSet = true;
        return s.pc.createAnswer();
      }).then(function (a) { return s.pc.setLocalDescription(a); }).then(function () { return gathered(s.pc); }).then(function () {
        if (s.done) return;
        var sdp = s.pc.localDescription.sdp;
        if (sdp.length > 20000) throw new Error("sdp too long");
        return r.ref.update({ status: "accepted", answer: { type: "answer", sdp: sdp }, acceptedAt: AJ.now() });
      }).then(function () {
        if (s.done) return;
        s.docReady = true; s.state = "connecting"; setStatus("জোড়া লাগছে…"); drawButtons(s); listen(s);
        fire("answered", { id: r.id });
        if (!d.audioOnly && audioOnly) later(s, function () { setAudioOnly(s, true, false); }, 1500);
        later(s, function () { if (!s.done && s.state !== "connected") finish(s, "failed", "failed", C.FAIL_TEXT); }, CFG.connectMs);
      });
    }).catch(function (err) {
      var t = (err && err.bn) || "কলটি ধরা যায়নি (হয়তো কলকারী কেটে দিয়েছেন)।";
      // ক্যামেরা/মাইক না পেলে কলকারীকে জানানো হয় যে কল ধরা যায়নি
      r.ref.update({ status: "ended", endReason: "rejected", endedAt: AJ.now() }).catch(function () { /* ignore */ });
      localEnd(s, t, true);
    });
  }

  // ---------- কল শেষ ----------
  function stopLocal(s) {
    s.done = true; ringStop();
    s.timers.forEach(clearTimeout); if (s.tick) clearInterval(s.tick);
    s.unsub.forEach(function (f) { try { f(); } catch (e) { /* ignore */ } });
    try { if (s.stream) s.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* ignore */ }
    try { if (s.pc) { s.pc.onicecandidate = s.pc.ontrack = s.pc.oniceconnectionstatechange = null; s.pc.close(); } } catch (e) { /* ignore */ }
  }
  // ছোট খাতা: কলের ডকুমেন্ট থাকা অবস্থায় একবারই লেখা যায় (যে আগে লেখে); অন্য পক্ষের চেষ্টা নিয়মে আটকে যায়, সেটি স্বাভাবিক
  function writeLog(ref, outcome, duration) {
    return ref.get().then(function (snap) {
      if (!snap.exists) return false;
      var c = snap.data();
      return db.collection("calllog").doc(ref.id).set({ from: c.from, to: c.to, fromName: c.fromName, fromRole: c.fromRole, toName: c.toName, toRole: c.toRole,
        patientId: c.patientId, patientLabel: c.patientLabel, audioOnly: !!c.audioOnly, startAt: c.createdAt,
        duration: Math.max(0, Math.min(86400, Math.round(duration || 0))), outcome: outcome, at: AJ.now() }).then(function () { return true; });
    }).catch(function () { return false; });
  }
  // সংকেতের তথ্য মুছে ফেলা (কল শেষ হলে কিছুই পড়ে থাকে না)
  function cleanupDoc(ref, wait) {
    setTimeout(function () {
      ref.collection("ice").get().then(function (snap) {
        return Promise.all(snap.docs.map(function (d) { return d.ref.delete().catch(function () { /* ignore */ }); }));
      }).catch(function () { /* ignore */ }).then(function () { return ref.delete(); }).catch(function () { /* ignore */ });
    }, wait || 0);
  }
  var END_TEXT = { hangup: "কল শেষ হয়েছে।", rejected: "তিনি কলটি ধরেননি (কেটে দিয়েছেন)।", busy: "তিনি এখন অন্য কলে আছেন। একটু পরে চেষ্টা করুন।",
    timeout: "কলটি ধরা হয়নি।", cancelled: "কলকারী কল কেটে দিয়েছেন।", failed: C.FAIL_TEXT, left: "অপর পক্ষ পাতা বন্ধ করেছেন, কল শেষ।", gone: "কল শেষ হয়েছে।" };
  // নিজের দিক থেকে শেষ: খাতা লেখা -> "ended" -> মুছে ফেলা
  function finish(s, outcome, reason, text) {
    if (s.done) return;
    var dur = s.startedAt ? (Date.now() - s.startedAt) / 1000 : 0;
    if (s.startedAt) outcome = "answered";
    send(s, { t: "bye" });
    stopLocal(s);
    var ref = s.ref;
    s.logP = writeLog(ref, outcome, dur).then(function (ok) {
      return ref.update({ status: "ended", endReason: reason, endedAt: AJ.now() }).catch(function () { /* ignore */ }).then(function () { if (!s.startedAt) fire("ended", { id: s.id, side: s.side }); cleanupDoc(ref, 2500); return ok; });
    });
    afterEnd(s, outcome, dur, text);
  }
  // অপর পক্ষ শেষ করেছেন
  function remoteEnded(s, reason) {
    if (s.done) return;
    var dur = s.startedAt ? (Date.now() - s.startedAt) / 1000 : 0;
    var outcome = s.startedAt ? "answered" : (reason === "rejected" ? "rejected" : reason === "busy" ? "busy" : reason === "failed" ? "failed" : reason === "timeout" ? "missed" : "cancelled");
    stopLocal(s);
    var ref = s.ref;
    // অপর পক্ষ খাতা লিখে থাকলে এটি নিয়মে আটকে যায়; না লিখে থাকলে (যেমন কেটে দেওয়া বা ব্যস্ত) এখান থেকে লেখা হয়
    s.logP = (reason === "gone" ? Promise.resolve(false) : writeLog(ref, outcome, dur)).then(function (ok) { cleanupDoc(ref, 4000); return ok; });
    afterEnd(s, outcome, dur, END_TEXT[reason] || END_TEXT.hangup);
  }
  // ডকুমেন্ট তৈরিই হয়নি (ক্যামেরা পাওয়া যায়নি ইত্যাদি)
  function localEnd(s, text, hadDoc) {
    stopLocal(s);
    if (cur === s) cur = null;
    var u = screen();
    setStatus(""); setCenter("কল হয়নি", text);
    u.local.style.display = "none";
    AJ.clear(u.extra); AJ.clear(u.btns).appendChild(btn("বন্ধ করুন", "", function () { closeScreen(); }, "close"));
    if (hadDoc) C.refreshMissed();
  }
  function afterEnd(s, outcome, dur, text) {
    if (cur === s) cur = null;
    if (s.side === "caller") {
      noteTry(s.other.uid, outcome === "missed" || outcome === "rejected" || outcome === "busy");
      if (AJ.log) AJ.log("call", s.data.patientId || "", (C.OUTCOME[outcome] || outcome) + " · " + who(s.other.name, s.other.role));
    }
    var u = screen();
    u.local.style.display = "none"; try { u.remote.srcObject = null; u.local.srcObject = null; } catch (e) { /* ignore */ }
    setStatus("");
    setCenter(outcome === "answered" ? "কল শেষ" : "কল হয়নি", text + (outcome === "answered" ? " সময়: " + durText(dur) : ""));
    AJ.clear(u.extra); AJ.clear(u.btns);
    u.btns.appendChild(btn("অভিযোগ জানান", "", function () { complaintForm(s); }, "complain"));
    u.btns.appendChild(btn("বন্ধ করুন", "ok", function () { closeScreen(); }, "close"));
    C.lastEnded = { id: s.id, outcome: outcome };
    notify(endSubs);
  }
  var endSubs = [];
  function hangup() {
    var s = cur; if (!s || s.done) return;
    if (!s.docReady && s.side === "caller") { localEnd(s, "কলটি বাতিল করা হয়েছে।", false); closeScreen(); return; }
    if (s.state === "connected") finish(s, "answered", "hangup", "কল শেষ হয়েছে।");
    else if (s.side === "caller") finish(s, "cancelled", "cancelled", "কলটি বাতিল করা হয়েছে।");
    else finish(s, "failed", "hangup", "কল শেষ হয়েছে।");
  }
  C.hangup = hangup;

  // ---------- অভিযোগ (শুধু অ্যাডমিন দেখেন) ----------
  function complaintForm(s) {
    if (!ui) return;
    var ta = h("textarea", { maxlength: "300", placeholder: "কী সমস্যা হয়েছে সংক্ষেপে লিখুন (সর্বোচ্চ ৩০০ অক্ষর)", "aria-label": "অভিযোগ" });
    var msg = h("p", { class: "cv-keep", text: "অভিযোগ শুধু অফিস (অ্যাডমিন) দেখতে পাবেন, অপর পক্ষ নয়।" });
    var sendBtn = btn("অভিযোগ পাঠান", "ok", function () {
      var text = ta.value.trim().slice(0, 300);
      if (!text) { msg.textContent = "অভিযোগটি লিখুন।"; return; }
      if (AJ.offline && AJ.offline()) { msg.textContent = "ইন্টারনেট নেই। সংযোগ ফিরলে আবার চাপুন।"; return; }
      sendBtn.disabled = true;
      (s.logP || Promise.resolve()).then(function () {
        return db.collection("callcomplaint").doc(s.id + "_" + me.uid).set({ callId: s.id, userId: me.uid, userName: String(profile.name || "").slice(0, 80), userRole: role,
          aboutName: String(s.other.name || "").slice(0, 80), aboutRole: String(s.other.role || "").slice(0, 10), text: text, createdAt: AJ.now() });
      }).then(function () {
        if (AJ.log) AJ.log("call-complaint", s.data.patientId || "", who(s.other.name, s.other.role));
        AJ.toast("অভিযোগ অফিসে পাঠানো হয়েছে।"); closeScreen();
      }).catch(function () { sendBtn.disabled = false; msg.textContent = "অভিযোগ পাঠানো যায়নি (এই কলের জন্য আগে একবার পাঠিয়ে থাকলে আর পাঠানো যায় না)। অফিসে কল করুন: " + OFFICE; });
    }, "complain-send");
    AJ.clear(ui.extra); ui.extra.appendChild(ta); ui.extra.appendChild(msg);
    AJ.clear(ui.btns); ui.btns.appendChild(sendBtn); ui.btns.appendChild(btn("বন্ধ করুন", "", function () { closeScreen(); }, "close"));
    ta.focus();
  }

  // ---------- আগত কলের শ্রোতা ও পুরোনো কল পরিষ্কার ----------
  function watchIncoming() {
    db.collection("calls").where("to", "==", me.uid).onSnapshot(function (snap) {
      var now = Date.now(), seen = {};
      snap.docs.forEach(function (doc) {
        var d = doc.data({ serverTimestamps: "estimate" }), id = doc.id, age = now - (ms(d.createdAt) || now);
        seen[id] = d.status;
        if (cur && cur.id === id) return;
        if (d.status === "ringing") {
          if (age > CFG.ringMs + 35000) { // পুরোনো, কলকারী পাতা বন্ধ করে চলে গেছেন: মিসড কল হিসেবে লিখে মুছে ফেলা
            if (!handled[id]) { handled[id] = true; writeLog(doc.ref, "missed", 0).then(function () { cleanupDoc(doc.ref, 0); C.refreshMissed(); }); }
            return;
          }
          if (handled[id] || (ringing && ringing.id === id)) return;
          if (cur || ringing) { handled[id] = true; doc.ref.update({ status: "ended", endReason: "busy", endedAt: AJ.now() }).catch(function () { /* ignore */ }); return; }
          showIncoming(id, doc.ref, d);
          // কলকারী হঠাৎ হারিয়ে গেলে নির্দিষ্ট সময় পরে এটি মিসড কল হিসেবে লেখা হয়
          setTimeout(function () {
            if (handled[id] || (cur && cur.id === id)) return;
            doc.ref.get().then(function (s2) { if (s2.exists && s2.data().status === "ringing") { handled[id] = true; return writeLog(doc.ref, "missed", 0).then(function () { cleanupDoc(doc.ref, 0); C.refreshMissed(); }); } }).catch(function () { /* ignore */ });
          }, Math.max(1000, CFG.ringMs + 36000 - age));
        } else if (d.status === "ended") {
          if (age > 20000 && !handled["x" + id]) { handled["x" + id] = true; cleanupDoc(doc.ref, 0); }
        } else if (d.status === "accepted" && age > 6 * 3600000 && !handled["x" + id]) { handled["x" + id] = true; cleanupDoc(doc.ref, 0); }
      });
      if (ringing && seen[ringing.id] !== "ringing") hideIncoming();
    }, function () { /* নিয়ম এখনো চালু না থাকলে চুপচাপ থাকে */ });
    // নিজের করা পুরোনো কল (পাতা বন্ধ হয়ে পড়ে থাকা) পরিষ্কার
    db.collection("calls").where("from", "==", me.uid).get().then(function (snap) {
      var now = Date.now();
      snap.docs.forEach(function (doc) {
        var d = doc.data(), age = now - (ms(d.createdAt) || now);
        if (cur && cur.id === doc.id) return;
        if (d.status === "ringing" && age > CFG.ringMs + 20000) writeLog(doc.ref, "missed", 0).then(function () { cleanupDoc(doc.ref, 0); });
        else if (d.status === "ended" && age > 20000) cleanupDoc(doc.ref, 0);
        else if (d.status === "accepted" && age > 6 * 3600000) cleanupDoc(doc.ref, 0);
      });
    }).catch(function () { /* ignore */ });
  }
  // পাতা বন্ধ করলে কল কেটে দেওয়ার শেষ চেষ্টা
  window.addEventListener("pagehide", function () {
    try {
      if (cur && !cur.done && cur.docReady) { send(cur, { t: "bye" }); cur.ref.update({ status: "ended", endReason: cur.state === "connected" ? "left" : (cur.side === "caller" ? "cancelled" : "left"), endedAt: AJ.now() }).catch(function () { /* ignore */ }); }
    } catch (e) { /* ignore */ }
  });

  // ---------- মিসড কল ----------
  var missedBox = null;
  C.refreshMissed = function () {
    if (!missedBox || !db) return;
    db.collection("calllog").where("to", "==", me.uid).get().then(function (snap) {
      var seenAt = Number(ls("aj_call_seen_" + me.uid) || 0), now = Date.now();
      var rows = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; })
        .filter(function (x) { return (x.outcome === "missed" || x.outcome === "cancelled") && now - ms(x.at) < 14 * 86400000 && ms(x.at) > seenAt; })
        .sort(function (a, b) { return ms(b.at) - ms(a.at); }).slice(0, 8);
      AJ.clear(missedBox);
      missedBox.classList.toggle("hidden", !rows.length);
      if (!rows.length) return;
      missedBox.appendChild(h("strong", { text: "মিসড কল (" + (AJ.bn ? AJ.bn(rows.length) : rows.length) + ")" }));
      rows.forEach(function (x) {
        var line = h("div", { class: "card-actions", "data-missed": x.id },
          h("span", { text: who(x.fromName, x.fromRole) + (x.patientLabel ? " · রোগী: " + x.patientLabel : "") + " · " + when(x.at) }));
        if (role === "admin" || x.fromRole !== "admin") {
          line.appendChild(h("button", { class: "btn btn-soft btn-sm", type: "button", text: "কল ব্যাক করুন", onclick: function () {
            C.start({ uid: x.from, name: x.fromName, role: x.fromRole }, x.patientId ? { id: x.patientId, name: x.patientLabel } : null, false);
          } }));
        }
        missedBox.appendChild(line);
      });
      missedBox.appendChild(h("div", { class: "card-actions" }, h("button", { class: "btn btn-soft btn-sm", type: "button", text: "দেখেছি", onclick: function () {
        ls("aj_call_seen_" + me.uid, String(Date.now())); C.refreshMissed();
      } })));
    }).catch(function () { /* ignore */ });
  };

  // ---------- বোতাম ----------
  function callButtons(target, patient, text) {
    return h("div", { class: "card-actions", "data-call-to": target.uid },
      h("button", { class: "btn btn-main btn-sm", type: "button", text: text + " ভিডিও কল", onclick: function () { C.start(target, patient, false); } }),
      h("button", { class: "btn btn-soft btn-sm", type: "button", text: "শুধু কথার কল", onclick: function () { C.start(target, patient, true); } }));
  }
  function live(el, list, draw) {
    var wasIn = false;
    var f = function () {
      if (el.isConnected) wasIn = true; else if (wasIn) { var i = list.indexOf(f); if (i >= 0) list.splice(i, 1); return; }
      draw();
    };
    list.push(f); draw();
  }
  function offText() {
    if (!gateLoaded) return "";
    if (!gate.enabled) return "ভিডিও কল এখন বন্ধ আছে (অফিস চালু করলে বোতাম আসবে)। জরুরি হলে অফিসে কল করুন: " + OFFICE;
    if (profile && profile.callBlocked === true) return "আপনার অ্যাকাউন্ট থেকে ভিডিও কল বন্ধ রাখা হয়েছে। দরকার হলে অফিসে কল করুন: " + OFFICE;
    return "";
  }
  // অ্যাডমিনের সাথে যোগাযোগ: সুইচ চালু থাকলে সরাসরি কল, নইলে কারণ লিখে অনুরোধ
  function adminContact(patient) {
    var box = h("div", { class: "call-admin" });
    var formOpen = false;
    function draw() {
      AJ.clear(box);
      var canDirect = gate.enabled && gate.on && gate.adminId && profile.callBlocked !== true;
      if (canDirect) {
        box.appendChild(callButtons({ uid: gate.adminId, name: "অফিস", role: "admin" }, patient, "অফিসে"));
        box.appendChild(h("p", { class: "call-note", text: "অফিস এখন কল নিচ্ছে।" }));
        return;
      }
      var open = myReqs.filter(function (r) { return r.status === "open"; }).length;
      box.appendChild(h("div", { class: "card-actions" }, h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": "req-open", text: "অ্যাডমিনের সাথে কথা বলতে চাই", onclick: function () { formOpen = !formOpen; draw(); } })));
      if (!formOpen) return;
      var ta = h("textarea", { maxlength: "200", placeholder: "কী বিষয়ে কথা বলতে চান সংক্ষেপে লিখুন (সর্বোচ্চ ২০০ অক্ষর)", "aria-label": "কথা বলার কারণ" });
      var msg = h("p", { class: "msg" });
      var sendBtn = h("button", { class: "btn btn-main btn-sm", type: "button", "data-act": "req-send", text: "অনুরোধ পাঠান", onclick: function () {
        var reason = ta.value.trim().slice(0, 200);
        if (!reason) { msg.textContent = "কারণটি লিখুন।"; return; }
        if (AJ.offline && AJ.offline()) { msg.textContent = "ইন্টারনেট নেই। সংযোগ ফিরলে আবার চাপুন।"; return; }
        if (open >= CFG.maxOpenReq) { msg.textContent = "আপনার " + (AJ.bn ? AJ.bn(CFG.maxOpenReq) : CFG.maxOpenReq) + "টি অনুরোধ অপেক্ষায় আছে। অফিস সাড়া দিলে আবার পাঠাতে পারবেন। জরুরি হলে কল করুন: " + OFFICE; return; }
        sendBtn.disabled = true;
        db.collection("callreq").add({ userId: me.uid, userName: String(profile.name || "").slice(0, 80), userRole: role,
          patientId: (patient && patient.id) || "", patientLabel: label(patient), reason: reason, status: "open", createdAt: AJ.now() }).then(function () {
          if (AJ.log) AJ.log("callreq-add", (patient && patient.id) || "", reason.slice(0, 60));
          formOpen = false; AJ.toast("অনুরোধ অফিসে পাঠানো হয়েছে। অফিস সময়মতো আপনাকে কল করবে; তখন এই পাতা খোলা রাখুন।"); draw();
        }).catch(function (err) { sendBtn.disabled = false; msg.textContent = AJ.errText ? AJ.errText(err) : "পাঠানো যায়নি।"; });
      } });
      box.appendChild(h("div", { class: "call-req" }, ta, sendBtn, msg,
        h("p", { class: "call-note", text: "অফিস অনুরোধ দেখে নিজে আপনাকে কল করবে। জরুরি হলে সরাসরি ফোন করুন: " + OFFICE })));
    }
    live(box, gateSubs, draw); reqSubs.push(function () { if (box.isConnected && !formOpen) draw(); });
    return box;
  }
  // রোগীর পাতায়: নার্স -> পরিবার, পরিবার -> নার্স, অ্যাডমিন -> পরিবার
  C.patientBox = function (p) {
    var box = h("div", { class: "info-box call-box", "data-call-patient": p.id });
    function draw() {
      AJ.clear(box);
      box.appendChild(h("strong", { text: "ভিডিও কল" }));
      var off = offText();
      if (off) box.appendChild(h("p", { class: "call-note", text: off }));
      else if (gateLoaded) {
        var n = 0;
        if (role === "nurse" || role === "admin") {
          (p.familyIds || []).forEach(function (fid, i) {
            var u = (role === "admin" && window.AJA && window.AJA.userById) ? window.AJA.userById(fid) : null;
            if (role === "admin" && (!u || u.active !== true || u.role !== "family")) return;
            var nm = u ? (u.name || "রোগীর পরিবার") : "রোগীর পরিবার" + ((p.familyIds || []).length > 1 ? " " + (AJ.bn ? AJ.bn(i + 1) : i + 1) : "");
            box.appendChild(callButtons({ uid: fid, name: nm, role: "family" }, p, role === "admin" ? nm + "-কে" : "রোগীর পরিবারকে")); n++;
          });
          if (!n) box.appendChild(h("p", { class: "call-note", text: "এই রোগীর সাথে কোনো অভিভাবকের অ্যাকাউন্ট যুক্ত নেই, তাই পরিবারকে ভিডিও কল করা যাবে না।" }));
        }
        if (role === "family") {
          (p.nurseIds || []).forEach(function (nid) {
            var nm = (p.nurseNames && p.nurseNames[nid]) || "নার্স";
            box.appendChild(callButtons({ uid: nid, name: nm, role: "nurse" }, p, "নার্স " + nm + "-কে")); n++;
          });
          if (!n) box.appendChild(h("p", { class: "call-note", text: "এই রোগীর জন্য এখনো কোনো নার্স ঠিক করা হয়নি।" }));
        }
      }
      if (role !== "admin") box.appendChild(adminContact(p));
      if (C.tix && C.tix.patientPart) { try { box.appendChild(C.tix.patientPart(p)); } catch (e) { /* ignore */ } }
      box.appendChild(h("p", { class: "call-note", text: C.OPEN_TEXT }));
      box.appendChild(h("p", { class: "call-note", text: "কারো ফোন নম্বর দেখানো হয় না। কল রেকর্ড হয় না। " + C.KEEP_TEXT }));
    }
    live(box, gateSubs, draw);
    return box;
  };
  // নার্স/পরিবারের পাতার উপরের বাক্স: মিসড কল, নিজের অনুরোধের অবস্থা, অফিসের সাথে যোগাযোগ
  function homeBox() {
    var main = document.querySelector("main"); if (!main) return;
    missedBox = h("div", { class: "warn-box hidden", id: "callMissed" });
    var reqList = h("div", { id: "callMyReqs" });
    var box = h("div", { class: "info-box call-box", id: "callHome" }, h("strong", { text: "অফিসের সাথে ভিডিও কল" }), adminContact(null), reqList);
    function drawReqs() {
      AJ.clear(reqList);
      var rows = myReqs.slice().sort(function (a, b) { return ms(b.createdAt) - ms(a.createdAt); }).slice(0, 5);
      if (!rows.length) return;
      reqList.appendChild(h("p", { class: "call-note", text: "আপনার অনুরোধ:" }));
      rows.forEach(function (r) {
        reqList.appendChild(h("div", { class: "card-actions", "data-req": r.id },
          h("span", { class: "badge " + (r.status === "open" ? "warn" : r.status === "called" ? "yes" : "off"), text: C.REQ_STATUS[r.status] || r.status }),
          h("span", { text: r.reason + " · " + when(r.createdAt) })));
      });
    }
    reqSubs.push(drawReqs);
    main.insertBefore(box, main.firstChild); main.insertBefore(missedBox, box);
  }

  // ---------- অ্যাডমিন ----------
  function adminMount() {
    var A = window.AJA, $ = AJ.$, tabs = document.getElementById("tabs");
    if (!A || !tabs) return false;
    var after = tabs.querySelector("[data-tab=users]");
    tabs.insertBefore(h("button", { class: "tab", type: "button", "data-tab": "calls" }, "ভিডিও কল ", h("span", { class: "count", id: "callReqCount" })), after ? after.nextSibling : null);
    missedBox = h("div", { class: "warn-box hidden", id: "callMissed" });
    var sec = h("section", { id: "tab-calls", class: "hidden" },
      h("div", { class: "sec-title" }, h("h2", { text: "ভিডিও কল" })),
      missedBox,
      h("div", { class: "f card" },
        h("label", { class: "check" }, h("input", { type: "checkbox", id: "callEnabled" }), " পুরো সাইটে ভিডিও কল চালু (বন্ধ থাকলে কেউ কল করতে পারবে না)"),
        h("label", { class: "check" }, h("input", { type: "checkbox", id: "callGateOn" }), " এখন কল নিচ্ছি (চালু থাকলে নার্স ও অভিভাবক আমাকে সরাসরি কল করতে পারবেন; বন্ধ থাকলে তাঁরা শুধু অনুরোধ পাঠাতে পারবেন)"),
        h("p", { class: "msg", id: "callSwitchMsg" }),
        h("p", { class: "small", text: C.OPEN_TEXT + " এই পাতা বন্ধ করার আগে \"এখন কল নিচ্ছি\" বন্ধ করে দিন। কল রেকর্ড হয় না; শুধু কে, কাকে, কখন, কতক্ষণ: এই খাতা থাকে।" })),
      h("div", { class: "sec-title", style: "margin-top:18px" }, h("h2", { text: "কথা বলার অনুরোধ" })),
      h("div", { class: "list", id: "callReqList" }, h("div", { class: "loading", text: "লোড হচ্ছে…" })),
      h("div", { class: "sec-title", style: "margin-top:18px" }, h("h2", { text: "কল করুন / কল বন্ধ রাখুন" })),
      h("div", { class: "info-box", text: "চালু থাকা নার্স ও অভিভাবকদের তালিকা। \"ভিডিও কল বন্ধ\" করলে সেই ব্যক্তি নিজে কাউকে কল করতে পারবেন না (তবে আপনার কল ধরতে পারবেন)।" }),
      h("div", { class: "list", id: "callUserList" }),
      h("div", { class: "sec-title", style: "margin-top:18px" }, h("h2", { text: "কলের খাতা ও অভিযোগ" }),
        h("button", { class: "btn btn-soft btn-sm", type: "button", id: "callLogBtn", text: "খাতা দেখুন / নতুন করে আনুন" })),
      h("div", { id: "callLogBox" }, h("div", { class: "empty", text: "\"খাতা দেখুন\" চাপলে সব কল ও কলের চেষ্টা (কে, কাকে, রোগী, সময়, কতক্ষণ, ফল) এবং অভিযোগ দেখা যাবে।" })));
    var main = document.querySelector("main"), ref = document.getElementById("tab-users");
    main.insertBefore(sec, ref ? ref.nextSibling : null);
    var dash = document.getElementById("tab-dashboard"), stats = document.getElementById("dashStats");
    if (dash) dash.insertBefore(h("button", { class: "warn-box hidden", type: "button", id: "callDash", style: "display:block;width:100%;text-align:left;border:0;cursor:pointer;font:inherit" }), stats || dash.firstChild);

    A.ready.push(function () {
      var open = [];
      var en = $("callEnabled"), on = $("callGateOn"), sm = $("callSwitchMsg");
      if ($("callDash")) $("callDash").addEventListener("click", function () { A.showTab("calls"); });
      function saveSwitch() {
        if (AJ.offline && AJ.offline()) { sm.textContent = "ইন্টারনেট নেই।"; drawSwitch(); return; }
        var v = { enabled: en.checked, on: en.checked && on.checked, adminId: me.uid, adminName: String(profile.name || "").slice(0, 80), updatedAt: AJ.now() };
        en.disabled = on.disabled = true;
        db.collection("site").doc("callgate").set(v).then(function () {
          sm.className = "msg ok"; sm.textContent = "সংরক্ষণ হয়েছে।";
          if (AJ.log) AJ.log("call-switch", "", (v.enabled ? "কল চালু" : "কল বন্ধ") + " · " + (v.on ? "কল নিচ্ছি" : "কল নিচ্ছি না"));
        }).catch(function (err) { sm.className = "msg err"; sm.textContent = AJ.errText(err); }).then(function () { en.disabled = false; drawSwitch(); });
      }
      function drawSwitch() { en.checked = !!gate.enabled; on.checked = !!gate.enabled && !!gate.on && gate.adminId === me.uid; on.disabled = !gate.enabled; }
      en.addEventListener("change", saveSwitch); on.addEventListener("change", saveSwitch);
      gateSubs.push(drawSwitch); drawSwitch();

      // অনুরোধ
      function drawReqs() {
        var list = AJ.clear($("callReqList"));
        $("callReqCount").textContent = open.length ? (AJ.bn ? AJ.bn(open.length) : open.length) : "";
        var d = $("callDash");
        if (d) { d.classList.toggle("hidden", !open.length); d.textContent = open.length ? "কথা বলার " + (AJ.bn ? AJ.bn(open.length) : open.length) + "টি অনুরোধ অপেক্ষায় আছে। দেখতে এখানে চাপুন।" : ""; }
        if (!open.length) { list.appendChild(h("div", { class: "empty", text: "এখন কোনো অনুরোধ অপেক্ষায় নেই।" })); return; }
        open.forEach(function (r) {
          var decide = function (status) { return db.collection("callreq").doc(r.id).update({ status: status, decidedAt: AJ.now(), decidedBy: me.uid }); };
          list.appendChild(h("article", { class: "card", "data-req": r.id },
            h("div", { class: "card-top" }, h("h4", { text: who(r.userName, r.userRole) }), h("span", { class: "badge warn", text: C.REQ_STATUS.open })),
            r.patientLabel ? AJ.row("রোগী", r.patientLabel) : null, AJ.row("কারণ", r.reason), AJ.row("সময়", when(r.createdAt)),
            h("div", { class: "card-actions" },
              h("button", { class: "btn btn-main btn-sm", type: "button", "data-act": "req-call", text: "কল করুন", onclick: function () {
                C.start({ uid: r.userId, name: r.userName, role: r.userRole }, r.patientId ? { id: r.patientId, name: r.patientLabel } : null, false).then(function (ok) {
                  if (!ok) return;
                  decide("called").then(function () { if (AJ.log) AJ.log("callreq-called", r.patientId || "", who(r.userName, r.userRole)); }).catch(function () { /* ignore */ });
                });
              } }),
              h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": "req-cancel", text: "বাতিল", onclick: function () {
                if (!window.confirm("এই অনুরোধটি বাতিল করবেন?")) return;
                decide("cancelled").then(function () { if (AJ.log) AJ.log("callreq-cancel", r.patientId || "", who(r.userName, r.userRole)); }).catch(function (err) { AJ.toast(AJ.errText(err), true); });
              } }))));
        });
      }
      db.collection("callreq").where("status", "==", "open").onSnapshot(function (snap) {
        open = snap.docs.map(function (d) { var x = d.data({ serverTimestamps: "estimate" }); x.id = d.id; return x; }).sort(function (a, b) { return ms(a.createdAt) - ms(b.createdAt); });
        drawReqs();
      }, function () { AJ.clear($("callReqList")).appendChild(h("div", { class: "warn-box", text: "অনুরোধ আনা যায়নি (নতুন নিয়ম চালু আছে কি না দেখুন)।" })); });

      // ব্যবহারকারী: কল করা ও কল বন্ধ রাখা
      function drawUsers() {
        var list = AJ.clear($("callUserList"));
        var users = (A.S.users || []).filter(function (u) { return (u.role === "nurse" || u.role === "family") && u.active === true && u.status !== "deleted"; });
        if (!users.length) { list.appendChild(h("div", { class: "empty", text: "চালু থাকা কোনো নার্স বা অভিভাবক নেই।" })); return; }
        users.sort(function (a, b) { return String(a.role).localeCompare(String(b.role)) || String(a.name || "").localeCompare(String(b.name || ""), "bn"); });
        users.forEach(function (u) {
          var blocked = u.callBlocked === true;
          var card = h("article", { class: "card", "data-call-user": u.id },
            h("div", { class: "card-top" }, h("h4", { text: AJ.val ? AJ.val(u.name) : (u.name || "") }),
              h("span", {}, h("span", { class: "badge", text: roleLabel(u.role) }), blocked ? " " : null, blocked ? h("span", { class: "badge no", text: "ভিডিও কল বন্ধ" }) : null)));
          var acts = callButtons({ uid: u.id, name: u.name || "", role: u.role }, null, "");
          acts.appendChild(h("button", { class: "btn btn-soft btn-sm", type: "button", "data-act": "block", text: blocked ? "ভিডিও কল আবার চালু করুন" : "ভিডিও কল বন্ধ", onclick: function () {
            if (!blocked && !window.confirm((u.name || "এই ব্যক্তি") + " আর নিজে থেকে কাউকে ভিডিও কল করতে পারবেন না। বন্ধ করবেন?")) return;
            db.collection("users").doc(u.id).update({ callBlocked: !blocked }).then(function () {
              if (AJ.log) AJ.log("call-block", "", (u.name || "") + (blocked ? " · চালু" : " · বন্ধ"));
              AJ.toast(blocked ? "ভিডিও কল আবার চালু করা হয়েছে।" : "এই অ্যাকাউন্টের ভিডিও কল বন্ধ করা হয়েছে।");
            }).catch(function (err) { AJ.toast(AJ.errText(err), true); });
          } }));
          if (C.tix && C.tix.userButton) { try { acts.appendChild(C.tix.userButton(u)); } catch (e) { /* ignore */ } }
          card.appendChild(acts);
          list.appendChild(card);
        });
      }
      A.dataHooks.push(function () { if (!$("tab-calls").classList.contains("hidden")) drawUsers(); });
      A.tabHooks.calls = function () { drawUsers(); C.refreshMissed(); };

      // খাতা ও অভিযোগ
      $("callLogBtn").addEventListener("click", function () {
        var box = AJ.clear($("callLogBox")); box.appendChild(h("div", { class: "loading", text: "লোড হচ্ছে…" }));
        Promise.all([db.collection("calllog").orderBy("at", "desc").limit(300).get(), db.collection("callcomplaint").get()]).then(function (r) {
          var logs = r[0].docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
          var comps = r[1].docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
          AJ.clear(box);
          if (!logs.length && !comps.length) { box.appendChild(h("div", { class: "empty", text: "এখনো কোনো কল হয়নি।" })); return; }
          // কে কতবার কল করেছেন (বারবার বিরক্ত করা সহজে চোখে পড়ে)
          var per = {};
          logs.forEach(function (x) {
            var k = x.from; if (!per[k]) per[k] = { name: x.fromName, role: x.fromRole, total: 0, answered: 0, bad: 0, last: 0 };
            per[k].total++; if (x.outcome === "answered") per[k].answered++; else per[k].bad++;
            per[k].last = Math.max(per[k].last, ms(x.at));
          });
          var tbl = h("table", { class: "call-counts", id: "callCounts" }, h("tr", {}, h("th", { text: "কে কল করেছেন" }), h("th", { text: "মোট" }), h("th", { text: "কথা হয়েছে" }), h("th", { text: "হয়নি" }), h("th", { text: "অভিযোগ" })));
          Object.keys(per).sort(function (a, b) { return per[b].total - per[a].total; }).forEach(function (k) {
            var p = per[k], against = comps.filter(function (c) { var l = logs.filter(function (x) { return x.id === c.callId; })[0]; return l && ((l.from === k && c.userId !== k) || (l.to === k && c.userId !== k)); }).length;
            var n = function (v) { return AJ.bn ? AJ.bn(v) : String(v); };
            tbl.appendChild(h("tr", {}, h("td", { text: who(p.name, p.role) }), h("td", { text: n(p.total) }), h("td", { text: n(p.answered) }), h("td", { text: n(p.bad) }), h("td", { text: n(against) })));
          });
          box.appendChild(h("h3", { class: "sub", text: "কে কতবার কল করেছেন (সর্বশেষ ৩০০টি কলের মধ্যে)" }));
          box.appendChild(h("div", { class: "call-scroll" }, tbl));
          if (comps.length) {
            box.appendChild(h("h3", { class: "sub", style: "margin-top:14px", text: "অভিযোগ" }));
            comps.sort(function (a, b) { return ms(b.createdAt) - ms(a.createdAt); }).forEach(function (c) {
              var l = logs.filter(function (x) { return x.id === c.callId; })[0];
              box.appendChild(h("article", { class: "card st-new", "data-complaint": c.id },
                h("div", { class: "card-top" }, h("h4", { text: who(c.userName, c.userRole) }), h("span", { class: "badge no", text: "অভিযোগ" })),
                AJ.row("যাঁর বিরুদ্ধে", who(c.aboutName, c.aboutRole)), AJ.row("অভিযোগ", c.text), AJ.row("সময়", when(c.createdAt)),
                l ? AJ.row("কল", who(l.fromName, l.fromRole) + " → " + who(l.toName, l.toRole) + " · " + (C.OUTCOME[l.outcome] || l.outcome) + " · " + durText(l.duration)) : null,
                h("div", { class: "card-actions" }, h("button", { class: "btn btn-soft btn-sm", type: "button", text: "অভিযোগ মুছুন", onclick: function () {
                  if (!window.confirm("অভিযোগটি মুছে ফেলবেন?")) return;
                  db.collection("callcomplaint").doc(c.id).delete().then(function () { $("callLogBtn").click(); }).catch(function (err) { AJ.toast(AJ.errText(err), true); });
                } }))));
            });
          }
          box.appendChild(h("h3", { class: "sub", style: "margin-top:14px", text: "সব কল ও কলের চেষ্টা (নতুন থেকে পুরোনো)" }));
          var list = h("div", { class: "list", id: "callLogList" });
          logs.forEach(function (x) {
            list.appendChild(h("article", { class: "card", "data-log": x.id },
              h("div", { class: "card-top" }, h("h4", { text: who(x.fromName, x.fromRole) + " → " + who(x.toName, x.toRole) }),
                h("span", { class: "badge " + (x.outcome === "answered" ? "yes" : "off"), text: C.OUTCOME[x.outcome] || x.outcome })),
              x.patientLabel ? AJ.row("রোগী", x.patientLabel) : null,
              AJ.row("সময়", when(x.startAt || x.at)), AJ.row("কতক্ষণ", x.outcome === "answered" ? durText(x.duration) : "—"),
              x.audioOnly ? AJ.row("ধরন", "শুধু কথা") : null));
          });
          box.appendChild(list);
        }).catch(function (err) { AJ.clear(box).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
      });

      // রোগীর পাতায় পরিবারকে কল করার বোতাম
      var old = A.patientExtras;
      A.patientExtras = function (patient, body) {
        var stop = old ? old(patient, body) : null;
        try { body.insertBefore(C.patientBox(patient), body.firstChild); } catch (e) { /* ignore */ }
        return stop;
      };
    });
    return true;
  }

  // ---------- শুরু ----------
  C.init = function (user, p) {
    if (me) return;
    db = AJ.db; me = user; profile = p || {}; role = profile.role || "";
    if (role !== "admin") homeBox();
    db.collection("site").doc("callgate").onSnapshot(function (snap) {
      var d = snap.exists ? snap.data() : {};
      gate = { enabled: d.enabled === true, on: d.on === true, adminId: d.adminId || "", adminName: d.adminName || "" };
      gateLoaded = true; notify(gateSubs);
    }, function () { gateLoaded = true; notify(gateSubs); });
    if (role !== "admin") {
      db.collection("callreq").where("userId", "==", me.uid).onSnapshot(function (snap) {
        myReqs = snap.docs.map(function (d) { var x = d.data({ serverTimestamps: "estimate" }); x.id = d.id; return x; });
        notify(reqSubs);
      }, function () { /* ignore */ });
      // অ্যাডমিন "ভিডিও কল বন্ধ" বসালে বা তুললে সাথে সাথে বোতাম বদলায়
      db.collection("users").doc(me.uid).onSnapshot(function (snap) {
        if (!snap.exists) return;
        var b = snap.data().callBlocked === true;
        if (b !== (profile.callBlocked === true)) { profile.callBlocked = b; notify(gateSubs); }
      }, function () { /* ignore */ });
    }
    watchIncoming();
    C.refreshMissed();
    fire("init", { user: me, profile: profile });
  };

  // অ্যাডমিনের ট্যাব এখনই বসে (admin.js ট্যাবের বোতাম পরে বাঁধে); admin.js-এর পরে লোড হলে তবেই AJA থাকে
  var isAdminPage = !!document.getElementById("tabs") && !!window.AJA;
  if (isAdminPage) {
    window.AJA.ready.push(function () { C.init(window.AJA.me || AJ.me, window.AJA.profile || AJ.profile); });
    adminMount();
  } else {
    // নার্স/পরিবারের পাতা: guard পাশ করার পরে চালু হয়
    var g = AJ.guard;
    AJ.guard = function (r, cb) {
      return g.call(AJ, r, function (user, p) {
        var out = cb(user, p);
        try { if (p && (p.role === "nurse" || p.role === "family")) C.init(user, p); } catch (e) { /* ignore */ }
        return out;
      });
    };
  }
})();
