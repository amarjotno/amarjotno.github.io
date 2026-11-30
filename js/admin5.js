/* অ্যাডমিন প্যানেল (পঞ্চম অংশ): "হোম পেজ" ট্যাব (আজকের খবর, মৌসুমি পরামর্শ, মালিকের কথা, ফেসবুক পেজ)
   ও "প্রশ্নোত্তর সহকারী" ট্যাব (প্রশ্ন ও উত্তর যোগ/বদল/মোছা, পুরো সহকারী চালু/বন্ধ)।
   admin.js ... admin4.js-এর পরে লোড হয়। Firestore-এর লেখা সবসময় textContent দিয়ে দেখানো হয়। */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$, A = window.AJA;
  if (!A) return;
  var db, me;
  var HOME_KEYS = ["tickerOn", "ticker", "seasonOn", "seasonTitle", "seasonText", "ownerOn", "ownerName", "ownerRole", "ownerText", "ownerPhoto", "fbOn", "chatOn"];
  var OWNER_NAME = "এস. এম. রেজুয়ান", OWNER_ROLE = "স্বত্বাধিকারী";
  var home = null, homeLoading = null, homeStarted = false, photo = "";
  var qa = [], qaStarted = false;

  if (AJ.LOG_ACTIONS) {
    AJ.LOG_ACTIONS["home-save"] = "হোম পেজের লেখা বদল";
    AJ.LOG_ACTIONS["chat-switch"] = "প্রশ্নোত্তর সহকারী চালু/বন্ধ";
    AJ.LOG_ACTIONS["chatqa-save"] = "প্রশ্নোত্তর সংরক্ষণ";
    AJ.LOG_ACTIONS["chatqa-delete"] = "প্রশ্নোত্তর মোছা";
    AJ.LOG_ACTIONS["chatqa-seed"] = "সাইটের প্রশ্নোত্তর আনা";
  }

  A.ready.push(function () {
    db = A.db; me = A.me;
    A.tabHooks.home = startHome;
    A.tabHooks.chat = startChat;
    $("homeForm").addEventListener("submit", saveHome);
    $("hmPhotoFile").addEventListener("change", pickPhoto);
    $("hmPhotoClear").addEventListener("click", function () { photo = ""; showPhoto(); });
    heroInit();
    $("chatOn").addEventListener("change", saveChatSwitch);
    $("qaNewBtn").addEventListener("click", function () { qaSheet(null); });
    $("qaSeedBtn").addEventListener("click", function () { seedQa(this); });
  });

  // ================= site/home (দুই ট্যাবের একই ডকুমেন্ট) =================
  function str(v, max) { return typeof v === "string" ? v.trim().slice(0, max) : ""; }
  // যেকোনো মান থেকে নিয়মের সাথে মেলে এমন সম্পূর্ণ ডকুমেন্ট (১২টি ঘর)
  function homeData(v) {
    v = v && typeof v === "object" ? v : {};
    var p = typeof v.ownerPhoto === "string" && v.ownerPhoto.length <= AJ.PHOTO_MAX && v.ownerPhoto.indexOf("data:image/jpeg;base64,") === 0 && AJ.safePhoto(v.ownerPhoto) ? v.ownerPhoto : "";
    return {
      tickerOn: v.tickerOn === true, ticker: str(v.ticker, 200).replace(/\s+/g, " "),
      seasonOn: v.seasonOn === true, seasonTitle: str(v.seasonTitle, 120), seasonText: str(v.seasonText, 1000),
      ownerOn: v.ownerOn === true, ownerName: str(v.ownerName, 80), ownerRole: str(v.ownerRole, 80), ownerText: str(v.ownerText, 800), ownerPhoto: p,
      fbOn: v.fbOn === true, chatOn: v.chatOn === true
    };
  }
  // চালু করা অংশে লেখা না থাকলে ভুলের বার্তা; ঠিক থাকলে ""
  function homeError(d) {
    if (d.tickerOn && !d.ticker) return "\"আজকের খবর\" চালু রাখতে হলে খবরের লেখা দিন।";
    if (d.seasonOn && !d.seasonText) return "\"মৌসুমি পরামর্শ\" চালু রাখতে হলে পরামর্শের লেখা দিন।";
    if (d.ownerOn && !d.ownerText) return "\"মালিকের কথা\" চালু রাখতে হলে আপনার কথা লিখুন।";
    return "";
  }
  function loadHome() {
    if (homeLoading) return homeLoading;
    homeLoading = db.collection("site").doc("home").get().then(function (d) {
      home = homeData(d.exists ? d.data() : { ownerName: OWNER_NAME, ownerRole: OWNER_ROLE, fbOn: true });
      home._exists = !!d.exists;
      return home;
    });
    homeLoading.catch(function () { homeLoading = null; });
    return homeLoading;
  }
  function writeHome(next) {
    var data = homeData(next);
    data.updatedAt = AJ.now(); data.updatedBy = me.uid;
    return db.collection("site").doc("home").set(data).then(function () { home = homeData(next); home._exists = true; return home; });
  }

  // ================= হোম পেজের বড় ছবি (site/hero) =================
  // ব্রাউজারেই ছোট করা JPEG; সর্বোচ্চ ৩,০০,০০০ অক্ষর (নিয়মে সীমা ৪,০০,০০০)। ডকুমেন্ট না থাকলে মূল পেজ নিজের ছবিটিই দেখায়।
  var HERO_MAX = 300000, heroNew = "", heroSaved = "";
  var HERO_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/;
  if (AJ.LOG_ACTIONS) { AJ.LOG_ACTIONS["hero-save"] = "হোম পেজের বড় ছবি বদল"; AJ.LOG_ACTIONS["hero-reset"] = "হোম পেজের বড় ছবি মূল ছবিতে ফেরানো"; }
  (function () { var BK = (window.AJ_BACKUP = window.AJ_BACKUP || { top: [], site: [], sub: [] }); if (BK.site.indexOf("hero") < 0) BK.site.push("hero"); })();
  function heroOk(v) { return typeof v === "string" && v.length > 100 && v.length <= HERO_MAX && HERO_RE.test(v); }
  function heroShow() {
    var box = AJ.clear($("heroPrev")), src = heroNew || heroSaved;
    if (heroOk(src)) { var im = document.createElement("img"); im.alt = "হোম পেজের বড় ছবি"; im.src = src; box.appendChild(im); }
    else box.appendChild(h("span", { class: "muted", text: "এখন সাইটের মূল ছবিটি দেখানো হচ্ছে।" }));
    $("heroSave").disabled = !heroNew;
    $("heroReset").classList.toggle("hidden", !heroSaved);
  }
  function heroShrink(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || "")) { reject(new Error("type")); return; }
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        try {
          var W = im.naturalWidth, H = im.naturalHeight;
          if (!W || !H || W < 300 || H < 300) { URL.revokeObjectURL(url); reject(new Error("small")); return; }
          var sizes = [1000, 800, 640], qs = [0.8, 0.7, 0.6, 0.5], out = "";
          for (var i = 0; i < sizes.length && !out; i++) {
            var k = Math.min(1, sizes[i] / W, (sizes[i] * 1.4) / H);
            var c = document.createElement("canvas"); c.width = Math.round(W * k); c.height = Math.round(H * k);
            var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
            for (var j = 0; j < qs.length; j++) { var d = c.toDataURL("image/jpeg", qs[j]); if (heroOk(d)) { out = d; break; } }
          }
          URL.revokeObjectURL(url);
          if (out) resolve(out); else reject(new Error("toobig"));
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error("load")); };
      im.src = url;
    });
  }
  function heroInit() {
    if (!$("heroFile")) return;
    var msg = $("heroMsg");
    $("heroFile").addEventListener("change", function () {
      var f = this.files && this.files[0], self = this;
      if (!f) return;
      msg.className = "msg"; msg.textContent = "ছবি ছোট করা হচ্ছে…";
      heroShrink(f).then(function (d) { heroNew = d; msg.className = "msg ok"; msg.textContent = "ছবি তৈরি। \"এই ছবি সংরক্ষণ করুন\" চাপলে মূল পেজে বসবে।"; heroShow(); })
        .catch(function (e) { msg.className = "msg err"; msg.textContent = e && e.message === "small" ? "ছবিটি খুব ছোট। অন্তত ৩০০ পিক্সেল চওড়া ও লম্বা একটি ছবি দিন।" : "ছবিটি নেওয়া যায়নি। অন্য একটি ছবি (JPG বা PNG) দিয়ে চেষ্টা করুন।"; })
        .then(function () { self.value = ""; });
    });
    $("heroSave").addEventListener("click", function () {
      if (!heroOk(heroNew)) return;
      if (AJ.offline && AJ.offline()) { msg.className = "msg err"; msg.textContent = "ইন্টারনেট নেই। সংযোগ ফিরলে আবার চাপুন।"; return; }
      var b = this; b.disabled = true; msg.className = "msg"; msg.textContent = "সংরক্ষণ হচ্ছে…";
      db.collection("site").doc("hero").set({ photo: heroNew, updatedAt: AJ.now(), updatedBy: me.uid }).then(function () {
        heroSaved = heroNew; heroNew = ""; heroShow();
        if (AJ.log) AJ.log("hero-save", "", "");
        msg.className = "msg ok"; msg.textContent = "সংরক্ষণ হয়েছে। মূল পেজ নতুন করে খুললে নতুন ছবি দেখাবে।";
      }).catch(function (err) { b.disabled = false; msg.className = "msg err"; msg.textContent = AJ.errText(err); });
    });
    $("heroReset").addEventListener("click", function () {
      if (!window.confirm("হোম পেজে আবার সাইটের মূল ছবিটি দেখানো হবে। নিশ্চিত?")) return;
      db.collection("site").doc("hero").delete().then(function () {
        heroSaved = ""; heroNew = ""; heroShow();
        if (AJ.log) AJ.log("hero-reset", "", "");
        msg.className = "msg ok"; msg.textContent = "মূল ছবিতে ফেরানো হয়েছে।";
      }).catch(function (err) { msg.className = "msg err"; msg.textContent = AJ.errText(err); });
    });
    heroShow();
  }
  var heroLoaded = false;
  function heroLoad() {
    if (heroLoaded || !$("heroFile")) return;
    heroLoaded = true;
    db.collection("site").doc("hero").get().then(function (d) {
      var v = d.exists ? d.data() : null;
      heroSaved = v && heroOk(v.photo) ? v.photo : ""; heroShow();
    }).catch(function () { heroLoaded = false; });
  }

  // ================= হোম পেজ ট্যাব =================
  function showPhoto() {
    var box = AJ.clear($("hmPhotoPrev"));
    var el = photo ? AJ.photoEl(photo) : null;
    if (el) box.appendChild(el); else box.appendChild(h("span", { class: "muted", text: "কোনো ছবি দেওয়া নেই" }));
    $("hmPhotoClear").classList.toggle("hidden", !photo);
  }
  function pickPhoto() {
    var f = this.files && this.files[0], msg = $("hmPhotoMsg"), self = this;
    if (!f) return;
    msg.className = "msg"; msg.textContent = "ছবি ছোট করা হচ্ছে…";
    AJ.compressPhoto(f).then(function (d) { photo = d; msg.className = "msg ok"; msg.textContent = "ছবি তৈরি। নিচের \"হোম পেজ সংরক্ষণ করুন\" চাপলে জমা হবে।"; showPhoto(); })
      .catch(function () { msg.className = "msg err"; msg.textContent = "ছবিটি নেওয়া যায়নি। অন্য একটি ছবি (JPG বা PNG) দিয়ে চেষ্টা করুন।"; })
      .then(function () { self.value = ""; });
  }
  function fillHome(d) {
    $("hmTickerOn").checked = d.tickerOn; $("hmTicker").value = d.ticker;
    $("hmSeasonOn").checked = d.seasonOn; $("hmSeasonTitle").value = d.seasonTitle; $("hmSeasonText").value = d.seasonText;
    $("hmOwnerOn").checked = d.ownerOn; $("hmOwnerName").value = d.ownerName || OWNER_NAME; $("hmOwnerRole").value = d.ownerRole || OWNER_ROLE; $("hmOwnerText").value = d.ownerText;
    $("hmFbOn").checked = d.fbOn;
    photo = d.ownerPhoto || ""; showPhoto();
  }
  function startHome() {
    heroLoad();
    if (homeStarted) return;
    homeStarted = true;
    var msg = $("homeMsg");
    loadHome().then(function (d) {
      fillHome(d);
      if (!d._exists) { msg.className = "msg"; msg.textContent = "এখনো কিছু সংরক্ষণ করা হয়নি। লেখা দিয়ে সংরক্ষণ করলে মূল পেজের হোম ভাগে দেখাবে।"; }
    }).catch(function (err) { homeStarted = false; msg.className = "msg err"; msg.textContent = AJ.errText(err); });
  }
  function saveHome(e) {
    e.preventDefault();
    var msg = $("homeMsg"), btn = $("homeBtn");
    if (!home) { msg.className = "msg err"; msg.textContent = "আগের লেখা এখনো লোড হয়নি। একটু পরে আবার চেষ্টা করুন।"; return; }
    var next = homeData({
      tickerOn: $("hmTickerOn").checked, ticker: $("hmTicker").value,
      seasonOn: $("hmSeasonOn").checked, seasonTitle: $("hmSeasonTitle").value, seasonText: $("hmSeasonText").value,
      ownerOn: $("hmOwnerOn").checked, ownerName: $("hmOwnerName").value, ownerRole: $("hmOwnerRole").value, ownerText: $("hmOwnerText").value, ownerPhoto: photo,
      fbOn: $("hmFbOn").checked, chatOn: home.chatOn
    });
    var err = homeError(next);
    if (err) { msg.className = "msg err"; msg.textContent = err; return; }
    btn.disabled = true;
    writeHome(next).then(function () {
      msg.className = "msg ok"; msg.textContent = "হোম পেজ সংরক্ষণ হয়েছে।";
      var on = [next.tickerOn ? "খবর" : "", next.seasonOn ? "পরামর্শ" : "", next.ownerOn ? "মালিকের কথা" : "", next.fbOn ? "ফেসবুক" : ""].filter(Boolean).join(", ");
      AJ.log("home-save", "", ("চালু: " + (on || "কিছু নয়")).slice(0, 200));
    }).catch(function (er) { msg.className = "msg err"; msg.textContent = AJ.errText(er); })
      .then(function () { btn.disabled = false; });
  }

  // ================= প্রশ্নোত্তর সহকারী ট্যাব =================
  function startChat() {
    if (qaStarted) return;
    qaStarted = true;
    var sw = $("chatOn"), smsg = $("chatMsg");
    sw.disabled = true;
    loadHome().then(function (d) { sw.checked = d.chatOn; sw.disabled = false; })
      .catch(function (err) { smsg.className = "msg err"; smsg.textContent = AJ.errText(err); });
    db.collection("chatqa").onSnapshot(function (snap) {
      qa = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      qa.sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.q || "").localeCompare(String(b.q || ""), "bn"); });
      renderQa();
    }, function (err) { AJ.clear($("qaList")).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
  }
  function saveChatSwitch() {
    var sw = this, msg = $("chatMsg"), want = !!sw.checked;
    if (!home) { sw.checked = !want; return; }
    sw.disabled = true;
    var next = homeData(home); next.chatOn = want;
    writeHome(next).then(function () {
      msg.className = "msg ok"; msg.textContent = want ? "সহকারী চালু করা হয়েছে।" : "সহকারী বন্ধ করা হয়েছে।";
      AJ.log("chat-switch", "", want ? "চালু" : "বন্ধ");
    }).catch(function (err) { sw.checked = !want; msg.className = "msg err"; msg.textContent = AJ.errText(err); })
      .then(function () { sw.disabled = false; });
  }
  function renderQa() {
    var list = AJ.clear($("qaList"));
    if (!qa.length) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো প্রশ্নোত্তর নেই। প্রশ্নোত্তর না থাকলে মূল পেজে সহকারীর বোতাম দেখায় না।" })); return; }
    qa.forEach(function (t) {
      var btns = [t.btnBook === true ? "বুকিং" : "", t.btnTrack === true ? "ট্র্যাক" : "", t.btnCall === true ? "কল" : ""].filter(Boolean).join(", ");
      list.appendChild(h("article", { class: "card st-" + (t.active === true ? "active" : "closed"), tabindex: "0", role: "button",
        onclick: function () { qaSheet(t); },
        onkeydown: function (e) { if (e.key === "Enter") qaSheet(t); } },
        h("div", { class: "card-top" },
          h("h4", { text: AJ.val(t.q) }),
          h("span", { class: "badge " + (t.active === true ? "active" : "off"), text: t.active === true ? "চালু" : "বন্ধ" })),
        AJ.row("উত্তর", t.a),
        t.keywords ? AJ.row("বাড়তি শব্দ", t.keywords) : null,
        btns ? AJ.row("বোতাম", btns) : null,
        AJ.row("ক্রম", AJ.bn(Number(t.order) || 0))));
    });
  }
  // ফর্মের মান যাচাই করে Firestore-এ রাখার ডেটা বানায়; ভুল হলে { error }
  function qaData(v) {
    var q = String(v.q || "").replace(/\s+/g, " ").trim(), a = String(v.a || "").trim(), k = String(v.keywords || "").replace(/\s+/g, " ").trim();
    var order = parseInt(AJ.asciiDigits(v.order), 10);
    if (!q) return { error: "প্রশ্ন লিখুন।" };
    if (q.length > 200) return { error: "প্রশ্ন ২০০ অক্ষরের মধ্যে রাখুন।" };
    if (!a) return { error: "উত্তর লিখুন।" };
    if (a.length > 1000) return { error: "উত্তর ১০০০ অক্ষরের মধ্যে রাখুন।" };
    if (k.length > 300) return { error: "বাড়তি শব্দ ৩০০ অক্ষরের মধ্যে রাখুন।" };
    if (isNaN(order) || order < 0) order = 0;
    if (order > 9999) order = 9999;
    return { data: { q: q, a: a, keywords: k, order: order, active: v.active === true, btnBook: v.btnBook === true, btnTrack: v.btnTrack === true, btnCall: v.btnCall === true } };
  }
  function qaSheet(t) {
    var isNew = !t;
    var q = h("input", { type: "text", maxlength: "200", required: true, value: (t && t.q) || "" });
    var a = h("textarea", { maxlength: "1000", required: true, placeholder: "দর্শক এই প্রশ্ন করলে যে উত্তরটি দেখাবে" });
    a.value = (t && t.a) || "";
    var k = h("input", { type: "text", maxlength: "300", placeholder: "যেমন: দাম price dam খরচ", value: (t && t.keywords) || "" });
    var order = h("input", { type: "number", min: "0", max: "9999", value: String((t && Number(t.order)) || 0) });
    var active = h("input", { type: "checkbox", checked: isNew ? true : t.active === true });
    var bBook = h("input", { type: "checkbox", checked: !!(t && t.btnBook === true) });
    var bTrack = h("input", { type: "checkbox", checked: !!(t && t.btnTrack === true) });
    var bCall = h("input", { type: "checkbox", checked: !!(t && t.btnCall === true) });
    var msg = h("p", { class: "msg" });
    var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "প্রশ্নোত্তর সংরক্ষণ করুন" });
    var form = h("form", { class: "f" },
      h("div", { class: "info-box", text: "সহকারী শুধু এখানে লেখা উত্তরটিই দেখায়। রোগের চিকিৎসা, ওষুধের মাত্রা বা এমন কোনো চিকিৎসা পরামর্শ এখানে লিখবেন না।" }),
      h("label", {}, "প্রশ্ন *", q),
      h("label", {}, "উত্তর *", a),
      h("label", {}, "বাড়তি শব্দ (দর্শক যেসব শব্দ লিখতে পারে; ফাঁকা দিয়ে আলাদা করুন)", k),
      h("div", { class: "two" },
        h("label", {}, "ক্রম (ছোট সংখ্যা আগে দেখায়)", order),
        h("label", { class: "check" }, active, "সহকারীতে চালু")),
      h("p", { class: "muted", text: "উত্তরের নিচে যে বোতাম দেখাবে:" }),
      h("label", { class: "check" }, bBook, "বুকিং করুন"),
      h("label", { class: "check" }, bTrack, "বুকিং ট্র্যাক করুন"),
      h("label", { class: "check" }, bCall, "কল ও হোয়াটসঅ্যাপ"),
      btn, msg);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var r = qaData({ q: q.value, a: a.value, keywords: k.value, order: order.value, active: !!active.checked, btnBook: !!bBook.checked, btnTrack: !!bTrack.checked, btnCall: !!bCall.checked });
      if (r.error) { msg.textContent = r.error; return; }
      r.data.updatedAt = AJ.now(); r.data.updatedBy = me.uid;
      btn.disabled = true;
      var ref = isNew ? db.collection("chatqa").doc() : db.collection("chatqa").doc(t.id);
      ref.set(r.data).then(function () {
        AJ.toast("প্রশ্নোত্তর সংরক্ষণ হয়েছে।"); AJ.log("chatqa-save", "", r.data.q.slice(0, 100)); AJ.closeSheet();
      }).catch(function (err) { btn.disabled = false; msg.textContent = AJ.errText(err); });
    });
    var body = h("div", {}, form);
    if (!isNew) {
      body.appendChild(h("hr", { class: "sep" }));
      body.appendChild(h("button", { class: "btn btn-danger btn-block", type: "button", text: "এই প্রশ্নোত্তর মুছে ফেলুন", onclick: function () {
        if (!window.confirm("এই প্রশ্নোত্তরটি স্থায়ীভাবে মুছে ফেলবেন?")) return;
        db.collection("chatqa").doc(t.id).delete().then(function () {
          AJ.toast("প্রশ্নোত্তর মুছে ফেলা হয়েছে।"); AJ.log("chatqa-delete", "", String(t.q || "").slice(0, 100)); AJ.closeSheet();
        }).catch(function (err) { AJ.toast(AJ.errText(err), true); });
      } }));
    }
    AJ.openSheet(isNew ? "নতুন প্রশ্নোত্তর" : "প্রশ্নোত্তর সম্পাদনা", body);
  }

  // সাইটে আগে থেকেই লেখা প্রশ্নোত্তর (প্রথম চারটি হুবহু মূল পেজের "প্রায়ই জিজ্ঞাসিত প্রশ্নোত্তর" থেকে) ও সাইটের সাধারণ তথ্য।
  // এখানে কোনো মূল্য বা চিকিৎসা পরামর্শ নেই।
  var SEED = [
    {"q": "বাড়িতে নার্সিং সেবা কীভাবে বুক করব?", "a": "উপরের বুকিং ফর্মটি পূরণ করুন অথবা সরাসরি 01772846012 নম্বরে কল করুন।", "keywords": "booking book বুকিং কীভাবে", "order": 10, "active": true, "btnBook": true, "btnTrack": false, "btnCall": true},
    {"q": "কোন সময়কাল আমার জন্য সঠিক হবে?", "a": "দিনের কয়েক ঘণ্টা সেবা লাগলে ৬ ঘণ্টা, দিন বা রাত দুটোর একটি লাগলে ১২ ঘণ্টা, আর সার্বক্ষণিক প্রয়োজন হলে ২৪ ঘণ্টা বা মাসিক প্যাকেজ উপযোগী। রোগীর অবস্থা জানালে আমরা পরামর্শ দিতে পারি।", "keywords": "time duration সময়কাল ঘণ্টা", "order": 20, "active": true, "btnBook": false, "btnTrack": false, "btnCall": false},
    {"q": "সেবার মূল্য কত?", "a": "মূল্য রোগীর প্রয়োজন, সেবার ধরন ও সময়কালের উপর নির্ভর করে। বিস্তারিত জানতে সরাসরি যোগাযোগ করুন।", "keywords": "price dam cost মূল্য দাম খরচ টাকা", "order": 30, "active": true, "btnBook": false, "btnTrack": false, "btnCall": true},
    {"q": "জরুরি অবস্থায় কী করব?", "a": "রোগীর অবস্থা হঠাৎ গুরুতর হলে অবিলম্বে নিকটস্থ হাসপাতাল বা জরুরি সেবায় যোগাযোগ করুন। আমাদের সেবা নিয়মিত যত্নের জন্য, জরুরি চিকিৎসার বিকল্প নয়।", "keywords": "emergency urgent জরুরি", "order": 40, "active": true, "btnBook": false, "btnTrack": false, "btnCall": false},
    {"q": "আপনাদের কী কী প্যাকেজ আছে?", "a": "আমাদের চারটি প্যাকেজ: রেস্ট পেশেন্ট কেয়ার, ডেইলি মেডিসিন, ইনজেকশন সেবা ও পার্সোনাল হাইজিন।", "keywords": "package pakej প্যাকেজ সেবা service", "order": 50, "active": true, "btnBook": true, "btnTrack": false, "btnCall": false},
    {"q": "কত সময়ের জন্য সেবা নেওয়া যায়?", "a": "৬ ঘণ্টা (দিনের সেবা), ১২ ঘণ্টা (দিন বা রাত), ২৪ ঘণ্টা (সার্বক্ষণিক) ও মাসিক (দীর্ঘমেয়াদি)।", "keywords": "hour ghonta monthly মাসিক", "order": 60, "active": true, "btnBook": true, "btnTrack": false, "btnCall": false},
    {"q": "কোন এলাকায় সেবা দেন?", "a": "শুধু নওগাঁ জেলার জন্য সেবা।", "keywords": "area location এলাকা নওগাঁ জেলা কোথায়", "order": 70, "active": true, "btnBook": false, "btnTrack": false, "btnCall": true},
    {"q": "যোগাযোগের নম্বর কত?", "a": "অফিসের মোবাইল নম্বর: 01772846012", "keywords": "phone number call contact ফোন নম্বর যোগাযোগ whatsapp", "order": 80, "active": true, "btnBook": false, "btnTrack": false, "btnCall": true},
    {"q": "বুকিংয়ের অবস্থা কীভাবে দেখব?", "a": "বুকিং করার সময় যে নম্বরটি পেয়েছিলেন (যেমন AJ-261129-K7QXM) সেটি \"বুকিং ট্র্যাক করুন\" বাক্সে লিখুন। সেখানে শুধু বুকিংয়ের অবস্থা দেখায়; নাম, মোবাইল বা ঠিকানা দেখায় না।", "keywords": "track tracking status ট্র্যাক অবস্থা", "order": 90, "active": true, "btnBook": false, "btnTrack": true, "btnCall": false},
    {"q": "ইনজেকশন বা ওষুধ দিতে কি প্রেসক্রিপশন লাগে?", "a": "আমাদের নীতিমালা অনুযায়ী, বিএমডিসি (বাংলাদেশ মেডিকেল ও ডেন্টাল কাউন্সিল) নিবন্ধিত রেজিস্টার্ড চিকিৎসকের বৈধ ও লিখিত প্রেসক্রিপশন ব্যতীত কোনো প্রকার ইনজেকশন (injection) পুশ করা বা ঔষধ (Medicine) প্রদান করা সম্পূর্ণ নিষিদ্ধ।", "keywords": "injection medicine prescription ইনজেকশন ওষুধ প্রেসক্রিপশন", "order": 100, "active": true, "btnBook": false, "btnTrack": false, "btnCall": true}
  ];
  function seedQa(btn) {
    var have = {};
    qa.forEach(function (t) { have[String(t.q || "").replace(/\s+/g, " ").trim()] = true; });
    var rows = SEED.filter(function (s) { return !have[s.q]; });
    var msg = $("qaSeedMsg");
    if (!rows.length) { AJ.setMsg(msg, "সাইটের সব প্রশ্নোত্তর আগে থেকেই তালিকায় আছে।", true); return; }
    if (!window.confirm("সাইটে লেখা " + AJ.bn(rows.length) + " টি প্রশ্নোত্তর তালিকায় যোগ হবে। পরে যেকোনোটি বদলাতে বা মুছতে পারবেন। যোগ করবেন?")) return;
    btn.disabled = true;
    var batch = db.batch();
    rows.forEach(function (s) {
      var r = qaData(s);
      r.data.updatedAt = AJ.now(); r.data.updatedBy = me.uid;
      batch.set(db.collection("chatqa").doc(), r.data);
    });
    batch.commit().then(function () {
      AJ.setMsg(msg, AJ.bn(rows.length) + " টি প্রশ্নোত্তর যোগ হয়েছে। দেখে নিয়ে উপরের সুইচ থেকে সহকারী চালু করুন।", true);
      AJ.log("chatqa-seed", "", String(rows.length));
    }).catch(function (err) { AJ.setMsg(msg, AJ.errText(err), false); })
      .then(function () { btn.disabled = false; });
  }

  window.AJA5 = { homeData: homeData, homeError: homeError, qaData: qaData, SEED: SEED, HOME_KEYS: HOME_KEYS };
})();
