/* রক্তচাপ ও ব্লাড সুগারের গ্রাফ (অ্যাডমিন, নার্স ও অভিভাবকের রোগীর পাতায়)।
   ভিজিটে লেখা bp ও sugar ঘরের লেখা থেকে সংখ্যা বের করা হয়; পড়া না গেলে সেই মান বাদ যায়।
   বাইরের কোনো লাইব্রেরি নেই, নিজের আঁকা SVG। এখানে কোনো রোগ নির্ণয় বা "স্বাভাবিক/অস্বাভাবিক" মন্তব্য নেই; শুধু লেখা সংখ্যাগুলো দেখায়।
   common.js-এর পরে লোড হয়। */
(function () {
  "use strict";
  var AJ = window.AJ, h = AJ.h;
  var NS = "http://www.w3.org/2000/svg";

  function clean(s) { return AJ.asciiDigits(s).replace(/[٫،]/g, ".").trim(); }
  // "120/80", "১২০/৮০", "120-80 mmHg", "BP 130 / 85" → { sys, dia }; না বোঝা গেলে null
  AJ.parseBp = function (raw) {
    var m = /(\d{2,3})\s*[\/\\|\-–—]\s*(\d{2,3})/.exec(clean(raw));
    if (!m) return null;
    var sys = Number(m[1]), dia = Number(m[2]);
    if (!(sys >= 50 && sys <= 300 && dia >= 20 && dia <= 200 && sys > dia)) return null;
    return { sys: sys, dia: dia };
  };
  // "7.2", "৭.২ mmol", "6,5", "130 mg/dl" → সংখ্যা; না বোঝা গেলে null
  AJ.parseSugar = function (raw) {
    var m = /(\d{1,3}(?:[.,]\d{1,2})?)/.exec(clean(raw));
    if (!m) return null;
    var v = Number(m[1].replace(",", "."));
    if (!(v >= 1 && v <= 1000)) return null;
    return v;
  };
  // ভিজিটের তালিকা থেকে গ্রাফের বিন্দু। ৩৫-এর বেশি সুগারের মান আলাদা রাখা হয় (সম্ভবত mg/dL এককে লেখা)
  AJ.vitalsData = function (visits) {
    var bp = [], sugarLow = [], sugarHigh = [];
    (visits || []).forEach(function (v) {
      var d = v ? AJ.toDate(v.visitAt) : null;
      if (!d) return;
      var t = d.getTime();
      var b = AJ.parseBp(v.bp);
      if (b) bp.push({ t: t, sys: b.sys, dia: b.dia });
      var s = AJ.parseSugar(v.sugar);
      if (s !== null) (s > 35 ? sugarHigh : sugarLow).push({ t: t, v: s });
    });
    function byTime(a, b) { return a.t - b.t; }
    bp.sort(byTime); sugarLow.sort(byTime); sugarHigh.sort(byTime);
    return { bp: bp, sugarLow: sugarLow, sugarHigh: sugarHigh };
  };

  function svg(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, String(attrs[k])); });
    if (text !== undefined && text !== null) e.textContent = String(text);
    return e;
  }
  function num(n) { return AJ.bn(Math.round(n * 10) / 10); }
  function day(t) {
    try { return new Intl.DateTimeFormat("bn-BD", { day: "numeric", month: "short" }).format(new Date(t)); }
    catch (e) { return new Date(t).toLocaleDateString(); }
  }
  // series = [{ name, color, points: [{ t, v }] }]
  function lineChart(title, series, unit) {
    var W = 320, H = 170, L = 38, R = 12, T = 12, B = 26;
    var all = [];
    series.forEach(function (s) { s.points.forEach(function (p) { all.push(p); }); });
    if (!all.length) return null;
    var t0 = Infinity, t1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    all.forEach(function (p) { t0 = Math.min(t0, p.t); t1 = Math.max(t1, p.t); v0 = Math.min(v0, p.v); v1 = Math.max(v1, p.v); });
    var pad = Math.max(1, (v1 - v0) * 0.15);
    v0 = Math.max(0, v0 - pad); v1 = v1 + pad;
    function x(t) { return t1 === t0 ? (L + (W - R)) / 2 : L + (t - t0) / (t1 - t0) * (W - L - R); }
    function y(v) { return T + (v1 - v) / (v1 - v0) * (H - T - B); }
    var root = svg("svg", { viewBox: "0 0 " + W + " " + H, class: "chart-svg", role: "img", "aria-label": title });
    [0, 0.5, 1].forEach(function (f) {
      var v = v0 + (v1 - v0) * f, yy = y(v);
      root.appendChild(svg("line", { x1: L, y1: yy, x2: W - R, y2: yy, class: "chart-grid" }));
      root.appendChild(svg("text", { x: L - 5, y: yy + 4, "text-anchor": "end", class: "chart-ax" }, num(v)));
    });
    root.appendChild(svg("text", { x: L, y: H - 7, "text-anchor": "start", class: "chart-ax" }, day(t0)));
    if (t1 !== t0) root.appendChild(svg("text", { x: W - R, y: H - 7, "text-anchor": "end", class: "chart-ax" }, day(t1)));
    series.forEach(function (s) {
      if (s.points.length > 1) {
        root.appendChild(svg("polyline", { fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round",
          points: s.points.map(function (p) { return x(p.t).toFixed(1) + "," + y(p.v).toFixed(1); }).join(" ") }));
      }
      s.points.forEach(function (p) {
        var c = svg("circle", { cx: x(p.t).toFixed(1), cy: y(p.v).toFixed(1), r: 3.5, fill: s.color });
        c.appendChild(svg("title", {}, s.name + ": " + num(p.v) + " · " + AJ.fmt(new Date(p.t))));
        root.appendChild(c);
      });
    });
    var legend = h("div", { class: "chart-legend" });
    series.forEach(function (s) {
      var last = s.points[s.points.length - 1];
      legend.appendChild(h("span", {}, h("i", { style: "background:" + s.color }),
        s.name + (last ? " · সর্বশেষ " + num(last.v) + (unit ? " " + unit : "") : "")));
    });
    return h("div", { class: "chart" }, h("div", { class: "chart-title", text: title }), root, legend);
  }

  // রোগীর পাতায় বসানোর বাক্স। কোনো মান পড়া না গেলে null (কিছুই দেখায় না)
  AJ.vitalsChart = function (visits) {
    var d = AJ.vitalsData(visits);
    var n = d.bp.length + d.sugarLow.length + d.sugarHigh.length;
    if (!n) return null;
    var box = h("div", { class: "card chart-box" }, h("h3", { class: "sub", text: "রক্তচাপ ও সুগারের গ্রাফ" }));
    function sys(p) { return { t: p.t, v: p.sys }; }
    function dia(p) { return { t: p.t, v: p.dia }; }
    var parts = [
      lineChart("রক্তচাপ", [{ name: "উপরের (সিস্টোলিক)", color: "#e11d48", points: d.bp.map(sys) }, { name: "নিচের (ডায়াস্টোলিক)", color: "#2563eb", points: d.bp.map(dia) }], ""),
      lineChart("ব্লাড সুগার", [{ name: "সুগার", color: "#7c3aed", points: d.sugarLow }], ""),
      lineChart("ব্লাড সুগার (৩৫-এর বেশি লেখা মান)", [{ name: "সুগার", color: "#b45309", points: d.sugarHigh }], "")
    ];
    parts.forEach(function (p) { if (p) box.appendChild(p); });
    box.appendChild(h("p", { class: "small muted", text: "ভিজিটে লেখা সংখ্যাগুলোই এখানে আঁকা হয়েছে (মোট " + AJ.bn(n) + " টি মান)। যে লেখা থেকে সংখ্যা বোঝা যায়নি সেটি বাদ গেছে। " +
      (d.sugarHigh.length && d.sugarLow.length ? "সুগারের ছোট ও বড় মান আলাদা এককে লেখা হতে পারে, তাই আলাদা গ্রাফে দেখানো হয়েছে। " : "") +
      "এটি শুধু তথ্য দেখার জন্য; চিকিৎসার সিদ্ধান্ত ডাক্তার নেবেন।" }));
    return box;
  };
  // একটি ধারক ফেরত দেয় যেটিকে নতুন ভিজিটের তালিকা দিয়ে বারবার হালনাগাদ করা যায়
  AJ.vitalsMount = function () {
    var holder = h("div", { class: "chart-holder" });
    return {
      el: holder,
      update: function (visits) {
        AJ.clear(holder);
        var c = AJ.vitalsChart(visits);
        if (c) holder.appendChild(c);
      }
    };
  };
})();
