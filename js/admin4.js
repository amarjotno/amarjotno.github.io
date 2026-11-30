/* অ্যাডমিন প্যানেল (চতুর্থ অংশ): স্বাস্থ্য টিপস ও সব তথ্যের ব্যাকআপ (JSON)।
   admin.js, admin2.js ও admin3.js-এর পরে লোড হয়। Firestore-এর লেখা সবসময় textContent দিয়ে দেখানো হয়। */
(function () {
  "use strict";
  var h = AJ.h, $ = AJ.$, A = window.AJA;
  if (!A) return;
  var db, me;
  var tips = [], tipsStarted = false;

  A.ready.push(function () {
    db = A.db; me = A.me;
    A.tabHooks.tips = startTips;
    $("tipNewBtn").addEventListener("click", function () { tipSheet(null); });
    $("backupBtn").addEventListener("click", function () { runBackup(this); });
  });

  // ================= স্বাস্থ্য টিপস =================
  function startTips() {
    if (tipsStarted) return;
    tipsStarted = true;
    db.collection("tips").onSnapshot(function (snap) {
      tips = snap.docs.map(function (d) { var x = d.data(); x.id = d.id; return x; });
      tips.sort(function (a, b) { return (Number(a.order) || 0) - (Number(b.order) || 0) || String(a.title || "").localeCompare(String(b.title || ""), "bn"); });
      renderTips();
    }, function (err) { AJ.clear($("tipList")).appendChild(h("div", { class: "warn-box", text: AJ.errText(err) })); });
  }
  function renderTips() {
    var list = AJ.clear($("tipList"));
    if (!tips.length) { list.appendChild(h("div", { class: "empty", text: "এখনো কোনো টিপস লেখা হয়নি। টিপস না থাকলে মূল পেজে এই অংশটি দেখায় না।" })); return; }
    tips.forEach(function (t) {
      list.appendChild(h("article", { class: "card st-" + (t.active === true ? "active" : "closed"), tabindex: "0", role: "button",
        onclick: function () { tipSheet(t); },
        onkeydown: function (e) { if (e.key === "Enter") tipSheet(t); } },
        h("div", { class: "card-top" },
          h("h4", { text: AJ.val(t.title) }),
          h("span", { class: "badge " + (t.active === true ? "active" : "off"), text: t.active === true ? "দেখানো হচ্ছে" : "বন্ধ" })),
        AJ.row("লেখা", t.text),
        AJ.row("ক্রম", AJ.bn(Number(t.order) || 0))));
    });
  }
  // ফর্মের মান যাচাই করে Firestore-এ রাখার ডেটা বানায়; ভুল হলে { error }
  function tipData(v) {
    var title = String(v.title || "").trim(), text = String(v.text || "").trim();
    var order = parseInt(AJ.asciiDigits(v.order), 10);
    if (!title) return { error: "শিরোনাম লিখুন।" };
    if (title.length > 120) return { error: "শিরোনাম ১২০ অক্ষরের মধ্যে রাখুন।" };
    if (!text) return { error: "টিপসের লেখা দিন।" };
    if (text.length > 1000) return { error: "লেখা ১০০০ অক্ষরের মধ্যে রাখুন।" };
    if (isNaN(order) || order < 0) order = 0;
    if (order > 9999) order = 9999;
    return { data: { title: title, text: text, order: order, active: v.active === true } };
  }
  function tipSheet(t) {
    var isNew = !t;
    var title = h("input", { type: "text", maxlength: "120", required: true, value: (t && t.title) || "" });
    var text = h("textarea", { maxlength: "1000", required: true, placeholder: "ছোট ও সহজ ভাষায় লিখুন" });
    text.value = (t && t.text) || "";
    var order = h("input", { type: "number", min: "0", max: "9999", value: String((t && Number(t.order)) || 0) });
    var active = h("input", { type: "checkbox", checked: isNew ? true : t.active === true });
    var msg = h("p", { class: "msg" });
    var btn = h("button", { class: "btn btn-main btn-block", type: "submit", text: "টিপস সংরক্ষণ করুন" });
    var form = h("form", { class: "f" },
      h("div", { class: "info-box", text: "এখানে শুধু সাধারণ সচেতনতার কথা লিখুন (যেমন: পানি পান, হাত ধোয়া, বিছানায় থাকা রোগীর যত্ন)। নির্দিষ্ট ওষুধ, ডোজ বা রোগ নির্ণয়ের কথা লিখবেন না। মূল পেজে লেখার নিচে সবসময় থাকবে: \"এই তথ্য সাধারণ সচেতনতার জন্য, ডাক্তারের পরামর্শের বিকল্প নয়।\"" }),
      h("label", {}, "শিরোনাম *", title),
      h("label", {}, "লেখা *", text),
      h("div", { class: "two" },
        h("label", {}, "ক্রম (ছোট সংখ্যা আগে দেখায়)", order),
        h("label", { class: "check" }, active, "মূল পেজে দেখান")),
      btn, msg);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      msg.className = "msg err"; msg.textContent = "";
      var r = tipData({ title: title.value, text: text.value, order: order.value, active: !!active.checked });
      if (r.error) { msg.textContent = r.error; return; }
      r.data.updatedAt = AJ.now(); r.data.updatedBy = me.uid;
      btn.disabled = true;
      var ref = isNew ? db.collection("tips").doc() : db.collection("tips").doc(t.id);
      ref.set(r.data).then(function () {
        AJ.toast("টিপস সংরক্ষণ হয়েছে।"); if (AJ.log) AJ.log("tip-save", "", r.data.title.slice(0, 100)); AJ.closeSheet();
      }).catch(function (err) { btn.disabled = false; msg.textContent = AJ.errText(err); });
    });
    var body = h("div", {}, form);
    if (!isNew) {
      body.appendChild(h("hr", { class: "sep" }));
      body.appendChild(h("button", { class: "btn btn-danger btn-block", type: "button", text: "এই টিপস মুছে ফেলুন", onclick: function () {
        if (!window.confirm("এই টিপসটি স্থায়ীভাবে মুছে ফেলবেন?")) return;
        db.collection("tips").doc(t.id).delete().then(function () {
          AJ.toast("টিপস মুছে ফেলা হয়েছে।"); if (AJ.log) AJ.log("tip-delete", "", String(t.title || "").slice(0, 100)); AJ.closeSheet();
        }).catch(function (err) { AJ.toast(AJ.errText(err), true); });
      } }));
    }
    AJ.openSheet(isNew ? "নতুন স্বাস্থ্য টিপস" : "টিপস সম্পাদনা", body);
  }

  // ================= সব তথ্যের ব্যাকআপ =================
  // Firestore-এর মানকে সাধারণ JSON-এ আনে: সময় → ISO লেখা, বাকি সব যেমন আছে তেমন
  function plain(v) {
    if (v === null || v === undefined) return null;
    if (typeof v.toDate === "function") { try { return v.toDate().toISOString(); } catch (e) { return null; } }
    if (v instanceof Date) return v.toISOString();
    if (Array.isArray(v)) return v.map(plain);
    if (typeof v === "object") {
      var o = {};
      Object.keys(v).sort().forEach(function (k) { o[k] = plain(v[k]); });
      return o;
    }
    return v;
  }
  function docsOf(snap) {
    var o = {};
    snap.docs.forEach(function (d) { o[d.id] = plain(d.data()); });
    return o;
  }
  var TOP = ["users", "bookings", "tracking", "team", "tips", "chatqa", "roster", "attendance", "feedback", "logs", "meta"];
  var SITE_DOCS = ["notice", "settings", "home"]; // site সংগ্রহের ডকুমেন্ট নাম ধরে পড়তে হয় (নিয়মে তালিকা পড়ার অনুমতি নেই)
  var SUB = ["private", "visits", "meds", "doses", "tests", "billing"];
  // সব সংগ্রহ পড়ে একটি অবজেক্ট বানায়। কোনো অংশ পড়া না গেলে failed তালিকায় নাম থাকে, বাকিটা তবু আসে।
  function collectBackup(onStep) {
    // বাড়তি ফাইল (js/loc.js, js/pay.js) নিজেদের নতুন সংগ্রহের নাম এখানে যোগ করে
    var X = window.AJ_BACKUP || {};
    var TOP2 = TOP.concat(X.top || []), SITE2 = SITE_DOCS.concat(X.site || []), SUB2 = SUB.concat(X.sub || []);
    var out = { app: "amar-jotno", kind: "full-backup", version: 1, createdAt: new Date().toISOString(),
      note: "এই ফাইলে রোগীর ব্যক্তিগত তথ্য আছে। গোপন রাখুন।", collections: {}, patients: {}, failed: [] };
    var count = 0;
    function step(n) { count += n; if (onStep) onStep(count); }
    var chain = TOP2.reduce(function (pr, name) {
      return pr.then(function () {
        return db.collection(name).get().then(function (snap) { out.collections[name] = docsOf(snap); step(snap.docs.length); })
          .catch(function () { out.failed.push(name); });
      });
    }, Promise.resolve());
    chain = chain.then(function () {
      out.collections.site = {};
      return SITE2.reduce(function (pr, id) {
        return pr.then(function () {
          return db.collection("site").doc(id).get().then(function (snap) { if (snap.exists) { out.collections.site[id] = plain(snap.data()); step(1); } })
            .catch(function () { out.failed.push("site/" + id); });
        });
      }, Promise.resolve());
    });
    return chain.then(function () {
      return db.collection("patients").get().then(function (snap) {
        step(snap.docs.length);
        var queue = snap.docs.slice();
        snap.docs.forEach(function (d) { out.patients[d.id] = { data: plain(d.data()), sub: {} }; });
        function worker() {
          var d = queue.shift();
          if (!d) return Promise.resolve();
          return SUB2.reduce(function (pr, name) {
            return pr.then(function () {
              return db.collection("patients").doc(d.id).collection(name).get().then(function (s) { out.patients[d.id].sub[name] = docsOf(s); step(s.docs.length); })
                .catch(function () { out.failed.push("patients/" + d.id + "/" + name); });
            });
          }, Promise.resolve()).then(worker);
        }
        return Promise.all([worker(), worker(), worker()]);
      }).catch(function () { out.failed.push("patients"); });
    }).then(function () { out.documentCount = count; return out; });
  }
  function runBackup(btn) {
    var msg = $("backupMsg"), old = btn.textContent;
    if (!window.confirm("সব তথ্যের একটি ব্যাকআপ ফাইল ডাউনলোড হবে। এতে সব রোগীর নাম, মোবাইল নম্বর, রোগের বিবরণ ও টাকার হিসাব থাকবে।\n\nফাইলটি শুধু নিজের কাছে নিরাপদ জায়গায় রাখুন; হোয়াটসঅ্যাপ, ফেসবুক বা অন্য কাউকে পাঠাবেন না।\n\nডাউনলোড করবেন?")) return;
    btn.disabled = true; btn.textContent = "তৈরি হচ্ছে…"; AJ.setMsg(msg, "", true);
    collectBackup(function (n) { msg.className = "msg"; msg.textContent = AJ.bn(n) + " টি রেকর্ড পড়া হয়েছে…"; }).then(function (out) {
      btn.disabled = false; btn.textContent = old;
      if (out.failed.indexOf("patients") !== -1 || out.failed.indexOf("users") !== -1) {
        AJ.setMsg(msg, "ব্যাকআপ তৈরি করা যায়নি: মূল তথ্য পড়া যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।", false);
        return;
      }
      AJ.download("amar-jotno-backup-" + AJ.today() + ".json", JSON.stringify(out, null, 1), "application/json;charset=utf-8");
      AJ.setMsg(msg, "ব্যাকআপ ডাউনলোড হয়েছে: মোট " + AJ.bn(out.documentCount) + " টি রেকর্ড।" +
        (out.failed.length ? " তবে " + AJ.bn(out.failed.length) + " টি অংশ পড়া যায়নি, আবার চেষ্টা করুন।" : ""), !out.failed.length);
      AJ.log("backup", "", String(out.documentCount));
    }).catch(function (err) { btn.disabled = false; btn.textContent = old; AJ.setMsg(msg, AJ.errText(err), false); });
  }
  window.AJA4 = { tipData: tipData, plain: plain, collectBackup: collectBackup };
})();
