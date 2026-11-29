/* নার্সের আবেদন (সিভিসহ)। রোগীর অভিভাবকের অ্যাকাউন্ট এখান থেকে খোলা যায় না; সেটি শুধু অ্যাডমিন খোলেন।
   এখানে শুধু লগইন তৈরি হয় ও একটি "অপেক্ষমাণ" আবেদন জমা পড়ে; অ্যাডমিন অনুমোদন না দিলে কোনো তথ্য দেখা যায় না। */
(function () {
  "use strict";
  var $ = AJ.$, h = AJ.h;

  // ---------- যাচাই (পরীক্ষার জন্য আলাদা রাখা) ----------
  // d = { name, phone, email, password, password2, cv:{...} }, needAccount = ইমেইল/পাসওয়ার্ড লাগবে কি না
  function validate(d, needAccount) {
    if (!d.name) return "আপনার নাম লিখুন।";
    if (d.name.length > 80) return "নামটি অনেক বড়।";
    var digits = AJ.asciiDigits(d.phone).replace(/[^0-9]/g, "");
    if (digits.length < 6 || d.phone.length > 30) return "সঠিক মোবাইল নম্বর দিন।";
    if (needAccount) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email) || d.email.length > 120) return "সঠিক ইমেইল ঠিকানা দিন।";
      if (!d.password || d.password.length < 8) return "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।";
      if (d.password !== d.password2) return "দুটি পাসওয়ার্ড মিলছে না।";
    }
    var e = AJ.cvError(d.cv || {});
    if (e) return e;
    return "";
  }
  // Firestore-এ যে ডকুমেন্ট জমা হবে। নিয়ম অনুযায়ী: সবসময় বন্ধ, "pending", কোনো রোগী যুক্ত নয়।
  function buildProfile(d, email, now) {
    var c = d.cv || {};
    var p = {
      role: "nurse", active: false, status: "pending", patientIds: [],
      name: d.name, phone: AJ.asciiDigits(d.phone), email: email, createdAt: now,
      address: c.address || "", qualification: c.qualification || "", bnmcNo: c.bnmcNo || "",
      experience: c.experience || "", about: c.about || "", photo: c.photo || ""
    };
    return p;
  }
  window.AJSignup = { validate: validate, buildProfile: buildProfile };

  var form = $("signupForm");
  if (!form) return; // পরীক্ষার সময় শুধু উপরের ফাংশনগুলো লাগে

  var msg = $("suMsg"), btn = $("suBtn"), loading = $("loadingBox"), done = $("doneBox");
  if (!AJ.init()) {
    loading.classList.add("hidden");
    var box = $("setupBox");
    box.classList.remove("hidden");
    box.appendChild(AJ.setupMessage());
    return;
  }

  var cv = AJ.cvFields({});
  $("cvMount").appendChild(cv.el);
  $("suShowPw").addEventListener("change", function () {
    var t = this.checked ? "text" : "password";
    $("suPw").type = t; $("suPw2").type = t;
  });

  function say(text, ok) { msg.className = "msg " + (ok ? "ok" : "err"); msg.textContent = text; }

  var busy = false;      // জমা দেওয়ার সময় লগইন-অবস্থার পরিবর্তন উপেক্ষা করা হয়
  var current = null;    // লগইন করা ব্যবহারকারী (আবেদন শেষ করার অবস্থায়)

  // লগইন তৈরি আছে কিন্তু আবেদন জমা হয়নি: ইমেইল/পাসওয়ার্ডের ঘর লুকিয়ে শুধু আবেদন নেওয়া হয়
  function completeMode(user) {
    current = user;
    $("accountFields").classList.add("hidden");
    var note = $("completeNote");
    AJ.clear(note);
    note.appendChild(h("div", { text: "আপনার লগইন তৈরি আছে (" + (user.email || "") + "), কিন্তু আবেদন জমা হয়নি। নিচের তথ্য পূরণ করে জমা দিন।" }));
    note.appendChild(h("button", { class: "link-btn", type: "button", text: "অন্য ইমেইল দিয়ে শুরু করতে লগআউট করুন", onclick: function () {
      AJ.auth.signOut().then(function () { window.location.replace("signup.html"); });
    } }));
    note.classList.remove("hidden");
  }
  function showForm() { loading.classList.add("hidden"); form.classList.remove("hidden"); }
  // আসল ইমেইল নিশ্চিত করতে Firebase একটি যাচাইয়ের লিংক পাঠায়। ফল: "sent" | "already" | "failed"
  function sendVerify(user) {
    if (!user || user.emailVerified === true) return Promise.resolve("already");
    if (typeof user.sendEmailVerification !== "function") return Promise.resolve("failed");
    return user.sendEmailVerification().then(function () { return "sent"; }, function () { return "failed"; });
  }
  function showDone(name, verify, email) {
    form.classList.add("hidden"); loading.classList.add("hidden");
    AJ.clear(done);
    done.appendChild(h("div", { class: "ok-box" },
      h("strong", { text: "আবেদন জমা হয়েছে।" }),
      h("div", { text: (name ? name + ", " : "") + "আপনার আবেদন অনুমোদনের অপেক্ষায় আছে। অ্যাডমিন অনুমোদন দিলে এই ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করতে পারবেন।" }),
      h("div", { class: "small", text: "জরুরি প্রয়োজনে কল করুন: 01772846012" })));
    if (verify === "sent") {
      done.appendChild(h("div", { class: "warn-box" },
        h("strong", { text: "এখনই আপনার ইমেইল নিশ্চিত করুন" }),
        h("div", { text: "আপনার ইমেইলে (" + (email || "") + ") একটি যাচাইয়ের লিংক পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার খুলে লিংকে চাপ দিন। ইমেইল নিশ্চিত না করলে অনুমোদনের পরেও লগইন করা যাবে না।" })));
    } else if (verify === "failed") {
      done.appendChild(h("div", { class: "warn-box" },
        h("strong", { text: "যাচাইয়ের লিংক এখন পাঠানো যায়নি" }),
        h("div", { text: "লগইন পাতায় এই ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করুন, সেখানে \"লিংক আবার পাঠান\" বোতাম পাবেন। ইমেইল নিশ্চিত না করলে লগইন করা যাবে না।" })));
    }
    done.appendChild(h("a", { class: "btn btn-main btn-block", href: "login.html", text: "লগইন পাতায় যান" }));
    done.classList.remove("hidden");
  }

  var first = true;
  AJ.auth.onAuthStateChanged(function (user) {
    if (busy) return;
    if (!first) return;
    first = false;
    if (!user) { showForm(); return; }
    AJ.db.collection("users").doc(user.uid).get().then(function (snap) {
      if (snap.exists) { window.location.replace("login.html"); return; } // আবেদন বা অ্যাকাউন্ট আগে থেকেই আছে
      completeMode(user); showForm();
    }).catch(function (err) {
      loading.classList.add("hidden");
      var box = $("setupBox");
      box.classList.remove("hidden");
      box.appendChild(h("div", { class: "warn-box", text: AJ.errText(err) }));
    });
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    var d = {
      name: $("suName").value.trim(), phone: $("suPhone").value.trim(),
      email: $("suEmail").value.trim().toLowerCase(), password: $("suPw").value, password2: $("suPw2").value,
      cv: cv.values()
    };
    var err = validate(d, !current);
    if (err) { say(err); return; }
    busy = true; btn.disabled = true;
    say("জমা হচ্ছে…", true);

    var getUser = current
      ? Promise.resolve(current)
      : AJ.auth.createUserWithEmailAndPassword(d.email, d.password).then(function (cred) { return cred.user; });

    getUser.then(function (user) {
      // টোকেনের ইমেইলই লেখা হয় (নিয়মে মিলিয়ে দেখা হয়)
      var profile = buildProfile(d, user.email || d.email, AJ.now());
      return AJ.db.collection("users").doc(user.uid).set(profile).then(function () {
        // আবেদন জমা হওয়ার পরে যাচাইয়ের লিংক, তারপর লগআউট
        return sendVerify(user).then(function (v) {
          return AJ.auth.signOut().catch(function () { /* ignore */ }).then(function () { return { verify: v, email: user.email || d.email }; });
        });
      }, function (werr) {
        // লগইন তৈরি হয়েছে কিন্তু আবেদন জমা হয়নি: একই পাতায় আবার জমা দেওয়ার সুযোগ
        completeMode(user);
        werr.ajStage = "profile";
        throw werr;
      });
    }).then(function (r) {
      busy = false;
      showDone(d.name, r && r.verify, r && r.email);
    }).catch(function (err2) {
      busy = false; btn.disabled = false;
      if (err2 && err2.ajStage === "profile") {
        say("লগইন তৈরি হয়েছে, কিন্তু আবেদন জমা হয়নি। আবার \"আবেদন জমা দিন\" চাপুন। (" + AJ.errText(err2) + ")");
      } else if (err2 && err2.code === "auth/email-already-in-use") {
        say("এই ইমেইলে আগে থেকেই একটি অ্যাকাউন্ট আছে। লগইন পাতা থেকে লগইন করুন।");
      } else say(AJ.errText(err2));
    });
  });
})();
