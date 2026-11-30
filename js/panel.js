/* নার্স ও পরিবারের প্যানেলের ভাগ: এক সময়ে একটি ভাগ দেখায়। কম্পিউটারে উপরের ট্যাব, ফোনে নিচের মেনু।
   main-এর প্রতিটি সরাসরি সন্তানের data-sec বলে সেটি কোন ভাগের ("all" = সব ভাগে)। অন্য স্ক্রিপ্ট পরে main-এ যা বসায়
   (অফিসের কল, টিকিট, মিসড কল, নোটিফিকেশনের সতর্কতা) তা-ও নিজে থেকে ঠিক ভাগে পড়ে। কিছুই সরানো বা মোছা হয় না।
   ঠিকানার # অংশ (#visits ইত্যাদি) দিয়ে ব্যাক বোতাম কাজ করে; শেষ খোলা ভাগ ফোনে মনে রাখা হয়। */
(function () {
  "use strict";
  if (!window.AJ) return;
  var ICON = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.500 8 6.5"/>',
    list: '<rect x="5" y="4" width="14" height="17" rx="2.500"/><path d="M9 4.500h6M8.500 10h7M8.500 14h7M8.500 18h4"/>',
    pill: '<rect x="3" y="9" width="18" height="7" rx="3.500" transform="rotate(-45 12 12.500)"/><path d="M9.500 9.500l5 5"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 15h2"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10.500l5-3v9l-5-3"/>',
    star: '<path d="M12 3.500l2.600 5.300 5.900.900-4.300 4.100 1 5.800L12 16.900 6.800 19.600l1-5.800L3.500 9.700l5.900-.900z"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    card: '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.500-1.500 1.700-2 3-2s2.500.500 3 2M15 10h3M15 14h3"/>',
    heart: '<path d="M12 21s-8-5-8-11a4.500 4.500 0 0 1 8-2.800A4.500 4.500 0 0 1 20 10c0 6-8 11-8 11z"/>'
  };
  var AUTO = { callHome: "calls", tixHome: "calls", callMissed: "all", pushAsk: "all" };
  var main, tabs, nav, names = [], cur = "", opts = {}, started = false;

  function svg(name) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("fill", "none"); s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "1.9"); s.setAttribute("stroke-linecap", "round"); s.setAttribute("stroke-linejoin", "round");
    s.innerHTML = ICON[name] || ICON.list; // শুধু এই ফাইলের নিজের আঁকা; বাইরের কোনো লেখা এখানে আসে না
    return s;
  }
  function valid(n) { return names.indexOf(n) !== -1; }
  function hashName() { var m = /^#([a-z]+)$/.exec(String(window.location.hash || "")); return m && valid(m[1]) ? m[1] : ""; }
  function stored() { try { var v = localStorage.getItem("aj_panel_" + opts.key); return valid(v) ? v : ""; } catch (e) { return ""; } }
  function tag() { // কোন সন্তান কোন ভাগের; এখনকার ভাগ ছাড়া বাকিগুলো লুকানো
    var kids = main.children;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i], sec = k.getAttribute("data-sec");
      if (!sec) { sec = AUTO[k.id] || "all"; k.setAttribute("data-sec", sec); }
      k.classList.toggle("p-off", sec !== "all" && sec !== cur);
    }
  }
  function mark() {
    var i, b = tabs.querySelectorAll(".tab"), a = nav.querySelectorAll("a");
    for (i = 0; i < b.length; i++) { var on = b[i].getAttribute("data-tab") === cur; b[i].classList.toggle("active", on); b[i].setAttribute("aria-current", on ? "page" : "false"); }
    for (i = 0; i < a.length; i++) {
      var on2 = a[i].getAttribute("data-go") === cur; a[i].classList.toggle("on", on2);
      if (on2) { a[i].setAttribute("aria-current", "page"); try { nav.scrollLeft = Math.max(0, a[i].offsetLeft - (nav.clientWidth - a[i].offsetWidth) / 2); } catch (e) { /* ignore */ } }
      else a[i].removeAttribute("aria-current");
    }
  }
  function show(name, keepScroll) {
    if (!started || !valid(name)) return false;
    var changed = name !== cur;
    cur = name; main.setAttribute("data-cur", cur); document.body.setAttribute("data-panel", cur);
    tag(); mark();
    try { localStorage.setItem("aj_panel_" + opts.key, cur); } catch (e) { /* ignore */ }
    if (changed && !keepScroll) { try { window.scrollTo(0, 0); } catch (e) { /* ignore */ } }
    if (changed && typeof opts.onShow === "function") { try { opts.onShow(cur); } catch (e) { /* ignore */ } }
    return true;
  }
  function go(name) { // বোতাম চাপলে: ঠিকানায় # বসে, তাই ব্যাক বোতাম আগের ভাগে ফেরায়
    if (!valid(name)) return;
    if (hashName() === name) { show(name); return; }
    if (String(window.location.hash || "") === "#" + name) show(name); else { show(name); try { window.location.hash = name; } catch (e) { /* ignore */ } }
  }
  function badge(name, value) {
    if (!started) { pending[name] = value; return; }
    var t = value === 0 || value === "" || value == null || value === false ? "" : (typeof value === "number" && window.AJ.bn ? window.AJ.bn(value) : String(value)).slice(0, 3);
    var els = document.querySelectorAll('[data-badge="' + name + '"]');
    for (var i = 0; i < els.length; i++) els[i].textContent = t;
  }
  var pending = {};

  function init(o) {
    if (started) return;
    opts = o || {};
    main = document.querySelector("main"); tabs = document.getElementById("tabs");
    if (!main || !tabs) return;
    main.classList.add("pmain");
    nav = document.createElement("nav"); nav.className = "pnav"; nav.id = "pnav"; nav.setAttribute("aria-label", tabs.getAttribute("aria-label") || "মেনু");
    var b = tabs.querySelectorAll(".tab");
    for (var i = 0; i < b.length; i++) (function (btn) {
      var name = btn.getAttribute("data-tab"); names.push(name);
      if (!btn.querySelector(".count")) { var c = document.createElement("span"); c.className = "count"; c.setAttribute("data-badge", name); btn.appendChild(c); }
      btn.addEventListener("click", function () { go(name); });
      var a = document.createElement("a"); a.href = "#" + name; a.setAttribute("data-go", name);
      var vi = document.createElement("span"); vi.className = "vi"; vi.setAttribute("aria-hidden", "true"); vi.appendChild(svg(btn.getAttribute("data-icon")));
      var lb = document.createElement("span"); lb.textContent = btn.getAttribute("data-short") || btn.textContent;
      var pb = document.createElement("b"); pb.className = "pb"; pb.setAttribute("data-badge", name);
      a.appendChild(vi); a.appendChild(lb); a.appendChild(pb);
      a.addEventListener("click", function (e) { e.preventDefault(); go(name); });
      nav.appendChild(a);
    })(b[i]);
    document.body.appendChild(nav); document.body.classList.add("has-pnav");
    started = true;
    var first = hashName();
    if (!first) {
      first = stored();
      // নোটিফিকেশনের #call= / #answer= / #tickets ঠিকানা থাকলে তাতে হাত দেওয়া হয় না
      if (first && first !== opts.def && !window.location.hash) { try { window.history.replaceState(null, "", "#" + first); } catch (e) { /* ignore */ } }
    }
    show(first || opts.def || names[0], true);
    if (window.MutationObserver) new MutationObserver(tag).observe(main, { childList: true });
    window.addEventListener("hashchange", function (e) {
      // ঘটনার নিজের ঠিকানা দেখা হয়: নোটিফিকেশনের #call= / #answer= / #tickets অন্য স্ক্রিপ্ট পড়ে মুছে ফেললেও খোলা ভাগ বদলায় না
      var u = e && typeof e.newURL === "string" ? e.newURL : String(window.location.href || "");
      var i = u.indexOf("#"), hs = i === -1 ? "" : u.slice(i + 1);
      if (valid(hs)) show(hs);
      else if (!hs) show(opts.def || names[0]);
    });
    Object.keys(pending).forEach(function (k) { badge(k, pending[k]); });
  }
  window.AJ.panel = { init: init, show: show, go: go, badge: badge, current: function () { return cur; } };
})();
