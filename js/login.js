/* লগইন পেজ: ইমেইল + পাসওয়ার্ড, ভূমিকা অনুযায়ী সঠিক পেজে পাঠানো, পাসওয়ার্ড রিসেট।
   অ্যাডমিন, নার্স ও রোগীর অভিভাবক সবাই এই এক পাতা থেকেই লগইন করেন। */
(function () {
  "use strict";
  var $ = AJ.$, h = AJ.h;
  var loginForm = $("loginForm"), resetForm = $("resetForm");
  var loginMsg = $("loginMsg"), resetMsg = $("resetMsg");
  var loginBtn = $("loginBtn"), resetBtn = $("resetBtn");
  var stateBox = $("stateBox");

  if (!AJ.init()) {
    loginForm.classList.add("hidden");
    var box = $("setupBox");
    box.classList.remove("hidden");
    box.appendChild(AJ.setupMessage());
    return;
  }

  function say(el, text, ok) { el.className = "msg " + (ok ? "ok" : "err"); el.textContent = text; }
  var NOACCESS = "এই অ্যাকাউন্টে এখনো অনুমতি দেওয়া হয়নি অথবা বন্ধ করা আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।";
  var DELETED = "এই অ্যাকাউন্টটি মুছে ফেলা হয়েছে। প্রয়োজনে অফিসে কল করুন: 01772846012";
  var SENT = "যাচাইয়ের লিংক পাঠানো হয়েছে। ইমেইলের ইনবক্স বা স্প্যাম ফোল্ডার খুলে লিংকে চাপ দিন, তারপর এখানে আবার লগইন করুন।";
  var TOO_MANY = "একটু আগেই লিংক পাঠানো হয়েছে। ইনবক্স ও স্প্যাম ফোল্ডার দেখুন; না পেলে কয়েক মিনিট পরে আবার চেষ্টা করুন।";

  if (/[?&]e=noaccess/.test(window.location.search)) say(loginMsg, NOACCESS);

  // ফর্মের জায়গায় একটি অবস্থার বাক্স দেখায় (অপেক্ষমাণ আবেদন, ভুল পাতা ইত্যাদি)
  function showState(nodes) {
    if (!stateBox) return;
    AJ.clear(stateBox);
    nodes.forEach(function (n) { if (n) stateBox.appendChild(n); });
    stateBox.classList.remove("hidden");
    loginForm.classList.add("hidden");
    resetForm.classList.add("hidden");
    var links = $("loginLinks");
    if (links) links.classList.add("hidden");
  }
  function hideState() {
    if (stateBox) { AJ.clear(stateBox); stateBox.classList.add("hidden"); }
    loginForm.classList.remove("hidden");
    var links = $("loginLinks");
    if (links) links.classList.remove("hidden");
  }
  function signOutThen(text, ok) {
    return AJ.auth.signOut().then(function () {
      routing = false; loginBtn.disabled = false;
      hideState();
      say(loginMsg, text, ok);
    });
  }

  // ---------- ইমেইল যাচাই (শুধু নার্স ও রোগীর পরিবার; অ্যাডমিনের জন্য কখনো নয়) ----------
  // অন্য ট্যাবে বা ফোনে লিংকে চাপ দেওয়া হয়ে থাকলে সার্ভার থেকে নতুন অবস্থা ও নতুন টোকেন আনা হয়।
  function ensureVerified(user) {
    if (user.emailVerified === true) return Promise.resolve(true);
    if (typeof user.reload !== "function") return Promise.resolve(false);
    return user.reload().then(function () {
      var cu = AJ.auth.currentUser || user;
      if (cu.emailVerified !== true) return false;
      return cu.getIdToken(true).then(function () { return true; });
    }).catch(function () { return false; });
  }
  // লিংক পাঠায়। সফল হলে লগআউট করে বার্তা দেখায়; বারবার চাপলে ভদ্রভাবে থামায়।
  function resendBtn(user, msgEl) {
    var b = h("button", { class: "btn btn-main btn-block", type: "button", text: "লিংক আবার পাঠান" });
    b.addEventListener("click", function () {
      b.disabled = true;
      msgEl.className = "msg ok"; msgEl.textContent = "পাঠানো হচ্ছে…";
      user.sendEmailVerification().then(function () {
        return signOutThen(SENT, true);
      }).catch(function (err) {
        b.disabled = false;
        msgEl.className = "msg err";
        msgEl.textContent = (err && err.code === "auth/too-many-requests") ? TOO_MANY : AJ.errText(err);
      });
    });
    return b;
  }
  function showVerify(user) {
    routing = false; loginBtn.disabled = false; loginMsg.textContent = "";
    var m = h("p", { class: "msg", role: "alert" });
    showState([
      h("div", { class: "warn-box" },
        h("strong", { text: "আগে ইমেইল নিশ্চিত করতে হবে" }),
        h("div", { text: "আপনার ইমেইল (" + (user.email || "") + ") এখনো যাচাই করা হয়নি। ওই ইমেইলে পাঠানো লিংকে চাপ দিলে তবেই লগইন করা যাবে। ইনবক্সের সাথে স্প্যাম ফোল্ডারও দেখুন।" }),
        h("div", { class: "small", text: "আগে থেকে খোলা অ্যাকাউন্টেও একবার ইমেইল নিশ্চিত করতে হবে। লিংক না পেয়ে থাকলে নিচের \"লিংক আবার পাঠান\" চাপুন। সাহায্যের জন্য কল করুন: 01772846012" })),
      resendBtn(user, m),
      h("button", { class: "btn btn-soft btn-block", type: "button", text: "লিংকে চাপ দিয়েছি, আবার দেখুন", onclick: function () {
        m.className = "msg ok"; m.textContent = "যাচাই করা হচ্ছে…";
        ensureVerified(user).then(function (v) {
          if (v) { hideState(); route(AJ.auth.currentUser || user); return; }
          m.className = "msg err"; m.textContent = "ইমেইল এখনো যাচাই হয়নি। ইমেইলের লিংকে চাপ দিয়ে আবার চেষ্টা করুন।";
        });
      } }),
      m,
      logoutBtn()]);
  }
  function logoutBtn() {
    return h("button", { class: "btn btn-soft btn-block", type: "button", text: "লগআউট", onclick: function () {
      AJ.auth.signOut().then(function () { routing = false; loginBtn.disabled = false; hideState(); loginMsg.textContent = ""; });
    } });
  }

  var routing = false;

  // লগইন থাকলে ভূমিকা দেখে সঠিক পেজে পাঠাও। কোনো তথ্য দেখানোর আগে ভূমিকা যাচাই হয়।
  function route(user) {
    if (routing) return;
    routing = true;
    loginBtn.disabled = true;
    say(loginMsg, "যাচাই করা হচ্ছে…", true);
    AJ.db.collection("users").doc(user.uid).get().then(function (snap) {
      var p = snap.exists ? snap.data() : null;
      if (!p) {
        // লগইন আছে কিন্তু আবেদন জমা হয়নি (আগের চেষ্টা মাঝপথে থেমেছিল): আবেদন শেষ করার পাতায়
        window.location.replace("signup.html?complete=1");
        return;
      }
      if (p.status === "deleted") return signOutThen(DELETED);
      if (p.active === true && AJ.ROLE_LABEL[p.role]) {
        // অ্যাডমিন সরাসরি ঢোকেন; ইমেইল যাচাইয়ের শর্ত তাঁর জন্য নয়
        if (!AJ.needsVerify(p.role)) { window.location.replace(AJ.homeFor(p.role)); return; }
        return ensureVerified(user).then(function (v) {
          if (v) { window.location.replace(AJ.homeFor(p.role)); return; }
          showVerify(user);
        });
      }
      if (p.status === "pending") {
        routing = false; loginBtn.disabled = false; loginMsg.textContent = "";
        var vm = h("p", { class: "msg", role: "alert" });
        var unverified = user.emailVerified !== true && typeof user.sendEmailVerification === "function";
        showState([
          unverified ? h("div", { class: "warn-box" },
            h("strong", { text: "ইমেইল নিশ্চিত করা বাকি" }),
            h("div", { text: "আপনার ইমেইলে (" + (user.email || "") + ") একটি যাচাইয়ের লিংক পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার খুলে লিংকে চাপ দিন। ইমেইল নিশ্চিত না করলে অনুমোদনের পরেও লগইন হবে না।" })) : null,
          unverified ? resendBtn(user, vm) : null,
          unverified ? vm : null,
          h("div", { class: "info-box" },
            h("strong", { text: "আপনার আবেদন অনুমোদনের অপেক্ষায় আছে" }),
            h("div", { text: (p.name ? p.name + ", " : "") + "আপনার আবেদন আমরা পেয়েছি। অ্যাডমিন যাচাই করে অনুমোদন দিলে এই একই ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করতে পারবেন।" }),
            h("div", { class: "small", text: "জরুরি প্রয়োজনে কল করুন: 01772846012" })),
          h("button", { class: "btn btn-main btn-block", type: "button", text: "আবার দেখুন", onclick: function () { window.location.reload(); } }),
          logoutBtn()]);
        return;
      }
      if (p.status === "rejected") {
        return signOutThen("দুঃখিত, আপনার আবেদনটি গ্রহণ করা হয়নি। বিস্তারিত জানতে কল করুন: 01772846012");
      }
      return signOutThen(NOACCESS);
    }).catch(function (err) {
      routing = false; loginBtn.disabled = false;
      say(loginMsg, AJ.errText(err));
    });
  }

  AJ.auth.onAuthStateChanged(function (user) { if (user) route(user); });

  $("showPw").addEventListener("change", function () {
    $("password").type = this.checked ? "text" : "password";
  });

  loginForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var email = $("email").value.trim();
    var pw = $("password").value;
    if (!email || !pw) { say(loginMsg, "ইমেইল ও পাসওয়ার্ড দুটোই দিন।"); return; }
    loginBtn.disabled = true;
    say(loginMsg, "লগইন হচ্ছে…", true);
    AJ.auth.signInWithEmailAndPassword(email, pw).catch(function (err) {
      loginBtn.disabled = false;
      say(loginMsg, AJ.errText(err));
    });
    // সফল হলে onAuthStateChanged থেকে route() চলবে
  });

  $("forgotBtn").addEventListener("click", function () {
    $("resetEmail").value = $("email").value.trim();
    loginForm.classList.add("hidden"); resetForm.classList.remove("hidden");
    resetMsg.textContent = "";
  });
  $("backBtn").addEventListener("click", function () {
    resetForm.classList.add("hidden"); loginForm.classList.remove("hidden");
  });

  resetForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var email = $("resetEmail").value.trim();
    if (!email) { say(resetMsg, "ইমেইল দিন।"); return; }
    resetBtn.disabled = true;
    var done = function () {
      resetBtn.disabled = false;
      // অ্যাকাউন্ট আছে কি নেই তা প্রকাশ না করে একই বার্তা
      say(resetMsg, "এই ইমেইলে অ্যাকাউন্ট থাকলে রিসেট লিংক পাঠানো হয়েছে। ইনবক্স ও স্প্যাম ফোল্ডার দেখুন।", true);
    };
    AJ.auth.sendPasswordResetEmail(email).then(done).catch(function (err) {
      if (err && err.code === "auth/user-not-found") { done(); return; }
      resetBtn.disabled = false;
      say(resetMsg, AJ.errText(err));
    });
  });
})();
