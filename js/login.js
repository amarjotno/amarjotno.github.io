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
  function signOutThen(text) {
    return AJ.auth.signOut().then(function () {
      routing = false; loginBtn.disabled = false;
      hideState();
      say(loginMsg, text);
    });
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
      if (p.active === true && AJ.ROLE_LABEL[p.role]) {
        window.location.replace(AJ.homeFor(p.role));
        return;
      }
      if (p.status === "pending") {
        routing = false; loginBtn.disabled = false; loginMsg.textContent = "";
        showState([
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
