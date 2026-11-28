/* লগইন পেজ: ইমেইল + পাসওয়ার্ড, ভূমিকা অনুযায়ী সঠিক পেজে পাঠানো, পাসওয়ার্ড রিসেট */
(function () {
  "use strict";
  var $ = AJ.$;
  var loginForm = $("loginForm"), resetForm = $("resetForm");
  var loginMsg = $("loginMsg"), resetMsg = $("resetMsg");
  var loginBtn = $("loginBtn"), resetBtn = $("resetBtn");

  if (!AJ.init()) {
    loginForm.classList.add("hidden");
    var box = $("setupBox");
    box.classList.remove("hidden");
    box.appendChild(AJ.setupMessage());
    return;
  }

  function say(el, text, ok) { el.className = "msg " + (ok ? "ok" : "err"); el.textContent = text; }

  if (/[?&]e=noaccess/.test(window.location.search)) {
    say(loginMsg, "এই অ্যাকাউন্টে এখনো অনুমতি দেওয়া হয়নি অথবা বন্ধ করা আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।");
  }

  var routing = false;
  // লগইন থাকলে ভূমিকা দেখে সঠিক পেজে পাঠাও
  function route(user) {
    if (routing) return;
    routing = true;
    loginBtn.disabled = true;
    say(loginMsg, "যাচাই করা হচ্ছে…", true);
    AJ.db.collection("users").doc(user.uid).get().then(function (snap) {
      var p = snap.exists ? snap.data() : null;
      if (!p || p.active !== true || !AJ.ROLE_LABEL[p.role]) {
        return AJ.auth.signOut().then(function () {
          routing = false; loginBtn.disabled = false;
          say(loginMsg, "এই অ্যাকাউন্টে এখনো অনুমতি দেওয়া হয়নি অথবা বন্ধ করা আছে। অ্যাডমিনের সাথে যোগাযোগ করুন।");
        });
      }
      window.location.replace(AJ.homeFor(p.role));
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
