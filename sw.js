/* আমার যত্ন — সার্ভিস ওয়ার্কার (অফলাইনে পাতা খোলা + সাজানো আপডেট)।
   নিয়ম:
   ১) নিজের সাইটের ফাইল (html, css, js, ছবি): জমা কপি থাকলে সেটিই সঙ্গে সঙ্গে দেওয়া হয় (অফলাইনেও খোলে), আর পেছনে
      ইন্টারনেট থেকে নতুনটি এনে বাইট মিলিয়ে দেখা হয়। ভিন্ন হলে নতুন ফাইলটি আলাদা জায়গায় (NEXT) রাখা হয় এবং পাতাকে
      জানানো হয়; পাতা "নতুন আপডেট এসেছে" কার্ড দেখায়। ব্যবহারকারী "আপডেট করুন" চাপলে সব ফাইল নতুন করে এনে
      একসাথে বদলে দেওয়া হয় (তাই আধা-পুরোনো আধা-নতুন মিশ্রণ হয় না)। কিছু না বদলালে কিছুই দেখানো হয় না।
      কোনো সংস্করণ-নম্বর হাতে বাড়াতে হয় না: ফাইল আপলোড করলেই ধরা পড়ে। কেউ ২৪ ঘণ্টার বেশি "পরে" করে রাখলে
      পরের বার পাতা খোলার সময় নিজে থেকেই নতুন ফাইল বসে যায়, যাতে কেউ পুরোনো সংস্করণে আটকে না থাকে।
   ২) Firebase SDK (gstatic) ও গুগল ফন্ট: সংস্করণ-বাঁধা ফাইল, তাই জমা কপি আগে।
   ৩) Firestore, লগইন (Auth) ও অন্য সব অনুরোধ এই ফাইল ছোঁয় না, কখনো জমা রাখে না।
   রোগীর কোনো তথ্য এই ক্যাশে থাকে না (শুধু সাইটের খোলস)। */
"use strict";
var VERSION = "aj-shell-v1";   // চালু ফাইল
var NEXT = "aj-next-v1";       // অপেক্ষায় থাকা নতুন ফাইল
var EXT = "aj-ext-v1";
var META = "aj-meta-v1";       // কখন থেকে আপডেট অপেক্ষায় আছে
var AUTO_APPLY_MS = 24 * 60 * 60 * 1000;
var SHELL = [
  "index.html", "login.html", "signup.html", "admin.html", "nurse.html", "family.html", "track.html", "print.html",
  "css/app.css", "css/panel.css", "img/logo.jpg", "img/hero.jpg", "img/icon-192.png", "manifest.webmanifest",
  "js/firebase-config.js", "js/common.js", "js/care.js", "js/extra.js", "js/chart.js", "js/loc.js", "js/pay.js", "js/call.js", "js/tix.js", "js/panel.js", "js/push.js", "js/offline.js",
  "js/login.js", "js/signup.js", "js/nurse.js", "js/family.js", "js/track.js", "js/print.js",
  "js/admin.js", "js/admin2.js", "js/admin3.js", "js/admin4.js", "js/admin5.js", "js/admin6.js"
];
var SDK = [
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js",
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"
];

// জমার চাবি: ঠিকানার ?v=… অংশ বাদ, "/" মানে index.html
function keyOf(url) {
  var u = new URL(url, self.location.href);
  var path = u.pathname;
  if (path.charAt(path.length - 1) === "/") path += "index.html";
  return u.origin + path;
}
function isExt(u) {
  return (u.hostname === "www.gstatic.com" && u.pathname.indexOf("/firebasejs/") === 0) ||
    u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com";
}

self.addEventListener("install", function (event) {
  event.waitUntil(Promise.all([
    caches.open(VERSION).then(function (cache) {
      // প্রথমবার: যে ফাইল এখনো জমা নেই শুধু সেগুলো আনা হয়। আগে থেকে জমা ফাইল ছোঁয়া হয় না (বদল ধরা পড়ে খোলার সময়)।
      return Promise.all(SHELL.map(function (f) {
        var key = keyOf(f);
        return cache.match(key).then(function (hit) {
          if (hit) return null;
          return fetch(f, { cache: "reload" }).then(function (r) { if (r && r.ok) return cache.put(key, r); }).catch(function () { /* ignore */ });
        });
      }));
    }),
    caches.open(EXT).then(function (cache) {
      return Promise.all(SDK.map(function (f) {
        return cache.match(f).then(function (hit) {
          if (hit) return null;
          return fetch(f, { mode: "no-cors" }).then(function (r) { if (r && (r.ok || r.type === "opaque")) return cache.put(f, r); }).catch(function () { /* ignore */ });
        });
      }));
    })
  ]).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.map(function (n) {
      if (n.indexOf("aj-") === 0 && n !== VERSION && n !== EXT && n !== NEXT && n !== META) return caches.delete(n);
      return null;
    }));
  }).then(function () { return self.clients.claim(); }));
});

function tell(msg) {
  return self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
    list.forEach(function (c) { c.postMessage(msg); });
  });
}
function sameBytes(a, b) {
  return Promise.all([a.arrayBuffer(), b.arrayBuffer()]).then(function (r) {
    if (r[0].byteLength !== r[1].byteLength) return false;
    var x = new Uint8Array(r[0]), y = new Uint8Array(r[1]);
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  });
}
function pendingSince() {
  return caches.open(META).then(function (m) { return m.match("since"); }).then(function (r) { return r ? r.text() : ""; }).then(function (t) { return Number(t) || 0; });
}
function markPending() {
  return pendingSince().then(function (t) {
    if (t) return t;
    return caches.open(META).then(function (m) { return m.put("since", new Response(String(Date.now()))); });
  });
}
function hasPending() {
  return caches.has(NEXT).then(function (h) { if (!h) return false; return caches.open(NEXT).then(function (c) { return c.keys(); }).then(function (k) { return k.length > 0; }); });
}
// NEXT-এর সব ফাইল চালু জায়গায় বসানো (এটিই "নতুন সংস্করণ চালু হওয়া")
function swap() {
  return Promise.all([caches.open(VERSION), caches.open(NEXT)]).then(function (cs) {
    return cs[1].keys().then(function (keys) {
      return Promise.all(keys.map(function (req) { return cs[1].match(req).then(function (res) { return res ? cs[0].put(req, res) : null; }); }));
    });
  }).then(function () { return caches.delete(NEXT); }).then(function () { return caches.delete(META); });
}
// "আপডেট করুন": খোলস ও জমা থাকা সব ফাইল নতুন করে এনে NEXT-এ রাখা, তারপর একসাথে বদল। একটি ফাইলও না এলে কিছুই বদলায় না।
var applying = null;
function applyUpdate(port) {
  if (applying) return applying.then(function (r) { port.postMessage(r); });
  applying = caches.open(VERSION).then(function (cache) { return cache.keys(); }).then(function (keys) {
    var seen = {}, list = [];
    SHELL.map(keyOf).concat(keys.map(function (k) { return k.url; })).forEach(function (u) { if (!seen[u]) { seen[u] = 1; list.push(u); } });
    var done = 0, missing = 0;
    return caches.open(NEXT).then(function (next) {
      return Promise.all(list.map(function (u) {
        return fetch(u, { cache: "reload", credentials: "same-origin" }).then(function (r) {
          if (r && r.ok) return next.put(u, r);
          if (r && r.status === 404) { missing++; return null; } // সাইট থেকে সরানো ফাইল: বাদ
          throw new Error("http");
        }).then(function () { done++; port.postMessage({ type: "progress", done: done, total: list.length }); });
      }));
    }).then(function () { return swap(); }).then(function () { return { type: "done", ok: true, files: list.length - missing }; });
  }).catch(function () { return { type: "done", ok: false }; }).then(function (r) { applying = null; return r; });
  return applying.then(function (r) { port.postMessage(r); });
}
self.addEventListener("message", function (event) {
  var d = event.data || {};
  if (d.type === "aj-apply" && event.ports && event.ports[0]) event.waitUntil(applyUpdate(event.ports[0]));
  if (d.type === "aj-check" && event.ports && event.ports[0]) event.waitUntil(hasPending().then(function (p) { event.ports[0].postMessage({ type: "pending", pending: p }); }));
});

// জমা কপি সঙ্গে সঙ্গে; পেছনে নতুনটি এনে মিলিয়ে দেখা
function staleWhileRevalidate(event) {
  var key = keyOf(event.request.url);
  return caches.open(VERSION).then(function (cache) {
    return cache.match(key).then(function (cached) {
      var net = fetch(event.request.url, { cache: "no-cache", credentials: "same-origin" });
      if (!cached) { // জমা কপি নেই: ইন্টারনেট থেকে, এবং জমা রাখা
        return net.then(function (res) {
          if (res && res.ok) event.waitUntil(cache.put(key, res.clone()).catch(function () { /* ignore */ }));
          return res;
        });
      }
      var old = cached.clone(); // তুলনার জন্য আলাদা কপি (মূলটি পাতাকে দেওয়া হয়)
      event.waitUntil(net.then(function (res) {
        if (!res || !res.ok) return null;
        return sameBytes(old, res.clone()).then(function (same) {
          if (same) return null;
          return caches.open(NEXT).then(function (next) { return next.put(key, res); }).then(markPending).then(function () { return tell({ type: "aj-update-ready", file: key }); });
        });
      }).catch(function () { /* অফলাইন */ }));
      return cached;
    });
  });
}
// পাতা খোলার সময়: ২৪ ঘণ্টার বেশি পুরোনো অপেক্ষমাণ আপডেট নিজে থেকে বসানো
function navigate(event) {
  return pendingSince().then(function (t) {
    if (t && Date.now() - t > AUTO_APPLY_MS) return swap().catch(function () { /* ignore */ });
    return null;
  }).then(function () { return staleWhileRevalidate(event); });
}

function cacheFirst(event) {
  return caches.open(EXT).then(function (cache) {
    return cache.match(event.request.url).then(function (hit) {
      if (hit) return hit;
      return fetch(event.request).then(function (res) {
        if (res && (res.ok || res.type === "opaque")) event.waitUntil(cache.put(event.request.url, res.clone()).catch(function () { /* ignore */ }));
        return res;
      });
    });
  });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var u;
  try { u = new URL(req.url); } catch (e) { return; }
  if (u.origin === self.location.origin) {
    if (u.pathname.indexOf("/_") === 0 || u.pathname.indexOf("/app/") === 0 || u.pathname === "/sw.js" || u.pathname === "/update.json") return; // ভেতরের ফোল্ডার, APK, sw.js ও আপডেটের লেখা জমা হয় না
    event.respondWith(req.mode === "navigate" ? navigate(event) : staleWhileRevalidate(event));
  } else if (isExt(u)) {
    event.respondWith(cacheFirst(event));
  }
  // বাকি সব (Firestore, Auth, ফেসবুক ইত্যাদি): ব্রাউজারের স্বাভাবিক পথে, জমা ছাড়া
});
