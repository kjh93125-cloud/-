/* ============================================================
   아바타 프리뷰 — 내 비율(SWR·어깨/골반·하체 비율)로 만든 SVG 실루엣
   · 절대 cm·체적은 그리지 않습니다. 비율만 보간합니다.
   · 얼굴은 선택: 기기 메모리에 있는 썸네일을 원형으로만 씁니다.
   ============================================================ */
(function () {
  "use strict";

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function f(v) { return (Math.round(v * 100) / 100).toFixed(2); }

  /* 두 점 거리 — 곡선 보간(Catmull-Rom) 파라미터용 */
  function dist(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    return Math.sqrt(dx * dx + dy * dy) || 0.0001;
  }

  /* 점 목록을 지나는 부드러운 닫힌 곡선(베지어) — 사지 실루엣용. */
  function smoothClosed(pts) {
    var n = pts.length;
    var d = "M " + f(pts[0].x) + " " + f(pts[0].y);
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      var d1 = dist(p0, p1), d2 = dist(p1, p2), d3 = dist(p2, p3);
      var c1x = p1.x + (p2.x - p0.x) * (d2 / (3 * (d1 + d2)));
      var c1y = p1.y + (p2.y - p0.y) * (d2 / (3 * (d1 + d2)));
      var c2x = p2.x - (p3.x - p1.x) * (d2 / (3 * (d2 + d3)));
      var c2y = p2.y - (p3.y - p1.y) * (d2 / (3 * (d2 + d3)));
      d += " C " + f(c1x) + " " + f(c1y) + " " + f(c2x) + " " + f(c2y) + " " + f(p2.x) + " " + f(p2.y);
    }
    return d + " Z";
  }

  function mirror(d, fn) { return d + " " + fn; }

  function build(p) {
    var sh = p.shoulderFrac * 50;
    var wa = p.waistFrac * 50;
    var hip = p.hipFrac * 50;
    var neck = Math.max(1.5, sh * 0.19);
    /*@v060:alias 수동 보정 배율 — 3D(body3d.js)와 같은 이름(chestF·thighF·calfF)을 읽습니다.
       옛 이름(*Mul)도 계속 인식합니다: 예전 저장본·구버전 모듈과 섞여도 그림이 틀어지지 않게. */
    function mul(f, legacy) { var v = Number(f); if (!(v > 0)) v = Number(legacy); return v > 0 ? v : 1; }
    var chest = sh * 0.93 * mul(p.chestF, p.chestMul);
    var thighTop = Math.max(2.9, hip * 0.82) * mul(p.thighF, p.thighMul);   // 허벅지 윗폭 — 골반 반폭의 82%
    var kneeW = Math.max(2.2, thighTop * 0.66);
    var calfW = kneeW * 1.15 * mul(p.calfF, p.calfMul);   // 종아리 근육 — 무릎보다 볼록
    var ankleW = Math.max(1.7, thighTop * 0.44);

    var y = { neck: 11.4, sh: 15.6, chest: 22.6, waist: 32.4, hip: 40.8, crotch: 47.8, knee: 70, ankle: 93.6, sole: 95.9 };

    var torso = [
      "M " + f(50 - neck) + " " + f(y.neck),
      "L " + f(50 - neck) + " " + f(y.neck + 1.8),
      "C " + f(50 - sh * 0.62) + " 13.8 " + f(50 - sh) + " 14.4 " + f(50 - sh) + " " + f(y.sh),
      "C " + f(50 - sh * 0.99) + " 18.4 " + f(50 - chest) + " 19.8 " + f(50 - chest) + " " + f(y.chest),
      "C " + f(50 - chest * 0.99) + " 26.2 " + f(50 - wa) + " 29 " + f(50 - wa) + " " + f(y.waist),
      "C " + f(50 - wa) + " 35.6 " + f(50 - hip * 0.97) + " 37.4 " + f(50 - hip) + " " + f(y.hip),
      "C " + f(50 - hip * 0.99) + " 43.4 " + f(50 - thighTop * 1.04) + " 44.4 " + f(50 - thighTop) + " " + f(y.crotch),
      "L " + f(50 + thighTop) + " " + f(y.crotch),
      "C " + f(50 + thighTop * 1.04) + " 44.4 " + f(50 + hip * 0.99) + " 43.4 " + f(50 + hip) + " " + f(y.hip),
      "C " + f(50 + hip * 0.97) + " 37.4 " + f(50 + wa) + " 35.6 " + f(50 + wa) + " " + f(y.waist),
      "C " + f(50 + wa) + " 29 " + f(50 + chest * 0.99) + " 26.2 " + f(50 + chest) + " " + f(y.chest),
      "C " + f(50 + chest) + " 19.8 " + f(50 + sh * 0.99) + " 18.4 " + f(50 + sh) + " " + f(y.sh),
      "C " + f(50 + sh) + " 14.4 " + f(50 + sh * 0.62) + " 13.8 " + f(50 + neck) + " " + f(y.neck + 1.8),
      "L " + f(50 + neck) + " " + f(y.neck),
      "Z"
    ].join(" ");

    /* 다리 — 허벅지(넓게) → 무릎 → 종아리 볼록(y≈77) → 발목 라인.
       바깥/안쪽 윤곽을 점으로 두고 곡선으로 잇습니다. */
    function leg(sign) {
      var P = function (dx, yy) { return { x: 50 + sign * dx, y: yy }; };
      var pts = [
        P(thighTop, 45.6),          // 허벅지 위 (골반 아래)
        P(thighTop * 1.02, 51),     // 허벅지 가장 두꺼운 지점
        P(thighTop * 0.94, 57.5),
        P(thighTop * 0.81, 63.5),   // 무릎 위
        P(kneeW, y.knee),           // 무릎
        P(calfW, 77.2),             // 종아리 근육
        P(thighTop * 0.57, 85.5),   // 정강이
        P(ankleW * 1.06, 92.4),     // 발목
        P(ankleW * 1.22, y.sole),   // 발 바깥
        P(0.5, y.sole),             // 발 안쪽
        P(ankleW * 0.8, 92.4),
        P(1.12, 86),
        P(1.3, 79),                 // 안쪽 종아리
        P(1.05, 71),                // 안쪽 무릎
        P(0.85, 64),
        P(0.7, 56),                 // 안쪽 허벅지 (다리 사이는 좁게)
        P(0.78, 49.5),
        P(0.8, 45.6)
      ];
      return smoothClosed(pts);
    }

    var shorts = [
      "M " + f(50 - hip - 0.15) + " 38.4",
      "L " + f(50 + hip + 0.15) + " 38.4",
      "L " + f(50 + hip - 0.6) + " 46.9",
      "L " + f(50 + 1.0) + " 47.5",
      "L " + f(50 - hip + 0.6) + " 46.9",
      "Z"
    ].join(" ");

    function arm(sign) {
      return [
        "M " + f(50 + sign * (sh - 0.6)) + " 16.6",
        "C " + f(50 + sign * (sh + 0.9)) + " 19 " + f(50 + sign * (sh + 1.0)) + " 25 " + f(50 + sign * (sh + 1.3)) + " 29.8",
        "L " + f(50 + sign * (hip + 1.4)) + " 41.2"
      ].join(" ");
    }

    return {
      torso: torso, legL: leg(-1), legR: leg(1), shorts: shorts,
      armL: arm(-1), armR: arm(1),
      armW: Math.max(1.9, sh * 0.26),
      hip: hip, sh: sh, waist: wa, thighTop: thighTop, calfW: calfW, ankleW: ankleW, y: y
    };
  }

  function render(svg, p, faceUrl, opts) {
    var uniq = "av" + (svg.dataset.uid || (svg.dataset.uid = String(Math.random()).slice(2, 8)));
    var b = build(p);
    var headShift = clamp(((p.cva || 48) - 50) * 0.045, -0.6, 0.6);
    var headY = 6.0;
    var face = "";

    // 겹쳐 보기용 — 지금 체형은 흐린 회색 점선 윤곽으로만 그립니다.
    if (opts && opts.ghost) {
      svg.innerHTML =
        '<ellipse cx="50" cy="96.6" rx="' + f(b.sh * 1.2) + '" ry="1.1" fill="rgba(16,24,40,.06)"/>' +
        '<path d="' + b.armL + '" fill="none" stroke="#9aabbb" stroke-width="' + f(b.armW * 0.9) + '" stroke-linecap="round" stroke-dasharray="1.8 1.4"/>' +
        '<path d="' + b.armR + '" fill="none" stroke="#9aabbb" stroke-width="' + f(b.armW * 0.9) + '" stroke-linecap="round" stroke-dasharray="1.8 1.4"/>' +
        '<path d="' + b.legL + '" fill="#e7ecf2" stroke="#8497a9" stroke-width="0.85" stroke-dasharray="1.8 1.4"/>' +
        '<path d="' + b.legR + '" fill="#e7ecf2" stroke="#8497a9" stroke-width="0.85" stroke-dasharray="1.8 1.4"/>' +
        '<path d="' + b.torso + '" fill="#eef2f7" stroke="#8497a9" stroke-width="0.9" stroke-dasharray="1.8 1.4"/>' +
        '<path d="' + b.shorts + '" fill="#dde4ec" stroke="#8497a9" stroke-width="0.8" stroke-dasharray="1.8 1.4"/>' +
        '<circle cx="' + f(50 + headShift) + '" cy="' + headY + '" r="3.9" fill="#e7ecf2" stroke="#8497a9" stroke-width="0.8" stroke-dasharray="1.8 1.4"/>';
      return;
    }

    if (faceUrl) {
      face =
        '<defs><clipPath id="' + uniq + 'f"><circle cx="' + f(50 + headShift) + '" cy="' + headY + '" r="4"/></clipPath></defs>' +
        '<image href="' + faceUrl + '" x="' + f(50 + headShift - 4.8) + '" y="' + f(headY - 4.8) +
        '" width="9.6" height="9.6" preserveAspectRatio="xMidYMid slice" clip-path="url(#' + uniq + 'f)"/>' +
        '<circle cx="' + f(50 + headShift) + '" cy="' + headY + '" r="4" fill="none" stroke="rgba(15,118,110,.5)" stroke-width="0.45"/>';
    } else {
      face =
        '<ellipse cx="' + f(50 + headShift) + '" cy="' + headY + '" rx="3.9" ry="5.2" fill="url(#' + uniq + 'g)"/>' +
        '<path d="M ' + f(50 + headShift - 3.3) + ' 3.8 C ' + f(50 + headShift - 2.4) + ' 0.4, ' +
        f(50 + headShift + 2.4) + ' 0.4, ' + f(50 + headShift + 3.3) + ' 3.8" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="0.6"/>';
    }

    svg.innerHTML =
      '<defs>' +
      '<linearGradient id="' + uniq + 'g" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#2f5a70"/><stop offset="100%" stop-color="#1b3544"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + uniq + 's" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="#18c2ae"/><stop offset="100%" stop-color="#0f766e"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<ellipse cx="50" cy="96.6" rx="' + f(b.sh * 1.25) + '" ry="1.2" fill="rgba(16,24,40,.10)"/>' +
      '<path d="' + b.armL + '" fill="none" stroke="#2a5266" stroke-width="' + f(b.armW) + '" stroke-linecap="round"/>' +
      '<path d="' + b.armR + '" fill="none" stroke="#2a5266" stroke-width="' + f(b.armW) + '" stroke-linecap="round"/>' +
      '<path d="' + b.legL + '" fill="url(#' + uniq + 'g)"/>' +
      '<path d="' + b.legR + '" fill="url(#' + uniq + 'g)"/>' +
      '<path d="' + b.torso + '" fill="url(#' + uniq + 'g)"/>' +
      '<rect x="' + f(50 - b.sh * 0.16) + '" y="10.4" width="' + f(b.sh * 0.32) + '" height="3.6" rx="1" fill="url(#' + uniq + 'g)"/>' +
      '<path d="' + b.shorts + '" fill="url(#' + uniq + 's)"/>' +
      '<path d="M ' + f(50 - b.waist) + ' 32.4 L ' + f(50 + b.waist) + ' 32.4" stroke="rgba(255,255,255,.34)" stroke-width="0.4" stroke-dasharray="1.1 1.2"/>' +
      face;
  }

  /* ============================================================
     겹쳐 보기 주석 — 어깨·허리·골반 높이의 가로 보조선 + 차이 음영 + 방향 화살표
     diff: { shoulder: +0.5, waist: -3.0, hip: +1.3 }  (+는 증가, −는 감소 %)
     ============================================================ */
  var MINT = "#0f766e", ORANGE = "#c2410c";

  function arrow(x, yy, dir, color) {
    var w = 1.0, h = 1.4;
    var pts = dir > 0
      ? [[x - w, yy - h], [x + w, yy], [x - w, yy + h]]
      : [[x + w, yy - h], [x - w, yy], [x + w, yy + h]];
    return '<polygon points="' + pts.map(function (p) { return f(p[0]) + "," + f(p[1]); }).join(" ") +
      '" fill="' + color + '"/>';
  }

  function annotate(svg, nowP, goalP, diff) {
    if (!svg) return;
    var a = build(nowP), b = build(goalP);
    var d = diff || {};
    var rows = [
      { yy: a.y.sh, n: a.sh, g: b.sh, pct: Number(d.shoulder || 0) },
      { yy: a.y.waist, n: a.waist, g: b.waist, pct: Number(d.waist || 0) },
      { yy: a.y.hip, n: a.hip, g: b.hip, pct: Number(d.hip || 0) }
    ];
    var out = "";
    rows.forEach(function (r) {
      // 기준선
      out += '<line x1="16" y1="' + f(r.yy) + '" x2="84" y2="' + f(r.yy) +
        '" stroke="#8f9fb0" stroke-width="0.28" stroke-dasharray="1.5 1.4" opacity="0.85"/>';
      if (Math.abs(r.pct) < 0.05) return;
      var grow = r.pct > 0;
      var color = grow ? ORANGE : MINT;
      var real = Math.abs(r.g - r.n);
      var vis = Math.max(real, 1.4);   // 아주 작은 차이도 보이게 최소 표시 폭
      var pad = (vis - real) / 2;
      [1, -1].forEach(function (sign) {
        var xn = 50 + sign * r.n, xg = 50 + sign * r.g;
        var x1 = Math.min(xn, xg) - pad, x2 = Math.max(xn, xg) + pad;
        out += '<rect x="' + f(x1) + '" y="' + f(r.yy - 1.9) + '" width="' + f(x2 - x1) +
          '" height="3.8" rx="0.8" fill="' + color + '" opacity="0.55"/>';
        var outSide = sign > 0 ? x2 + 1.15 : x1 - 1.15;
        var dir = sign > 0 ? (grow ? 1 : -1) : (grow ? -1 : 1);
        out += arrow(outSide, r.yy, dir, color);
      });
    });
    svg.innerHTML = out;
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  function mix(from, to, t) {
    function m(a, b) { var x = Number(a), y = Number(b); return lerp(x > 0 ? x : 1, y > 0 ? y : 1, t); }
    return {
      shoulderFrac: lerp(from.shoulderFrac, to.shoulderFrac, t),
      waistFrac: lerp(from.waistFrac, to.waistFrac, t),
      hipFrac: lerp(from.hipFrac, to.hipFrac, t),
      legRatio: lerp(from.legRatio || 0.5, to.legRatio || 0.5, t),
      cva: lerp(from.cva || 48, to.cva || 48, t),
      /*@v060:mix 수동 보정 배율도 보간합니다 — morph 중에 가슴·허벅지·종아리가 1.0으로 돌아가지 않게. */
      chestF: m(from.chestF, to.chestF),
      thighF: m(from.thighF, to.thighF),
      calfF: m(from.calfF, to.calfF)
    };
  }

  var raf = null;
  function morph(svg, from, to, faceUrl, dur) {
    if (raf) cancelAnimationFrame(raf);
    var t0 = null, d = dur || 700;
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { render(svg, to, faceUrl); return; }
    function step(ts) {
      if (t0 == null) t0 = ts;
      var k = Math.min(1, (ts - t0) / d);
      var e = 1 - Math.pow(1 - k, 3);
      render(svg, mix(from, to, e), faceUrl);
      if (k < 1) raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
  }

  window.Avatar = { render: render, morph: morph, mix: mix, build: build, annotate: annotate };
})();
