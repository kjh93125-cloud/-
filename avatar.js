/* ============================================================
   아바타 프리뷰 — 내 비율(SWR·어깨/골반·하체 비율)로 만든 SVG 실루엣
   · 절대 cm·체적은 그리지 않습니다. 비율만 보간합니다.
   · 얼굴은 선택: 기기 메모리에 있는 썸네일을 원형으로만 씁니다.
   ============================================================ */
(function () {
  "use strict";

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function f(v) { return (Math.round(v * 100) / 100).toFixed(2); }

  function mirror(d, fn) { return d + " " + fn; }

  function build(p) {
    var sh = p.shoulderFrac * 50;
    var wa = p.waistFrac * 50;
    var hip = p.hipFrac * 50;
    var neck = Math.max(1.5, sh * 0.19);
    var chest = sh * 0.93;
    var thighTop = Math.max(2.8, hip * 0.62);
    var kneeW = Math.max(2.0, thighTop * 0.62);
    var ankleW = Math.max(1.3, thighTop * 0.36);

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

    function leg(sign) {
      return [
        "M " + f(50 + sign * thighTop) + " " + f(y.crotch - 2.2),
        "C " + f(50 + sign * (thighTop + 0.3)) + " 54 " + f(50 + sign * (kneeW + 0.6)) + " 62 " + f(50 + sign * kneeW) + " " + f(y.knee),
        "C " + f(50 + sign * kneeW * 1.05) + " 77 " + f(50 + sign * ankleW * 1.55) + " 84 " + f(50 + sign * ankleW) + " " + f(y.ankle),
        "L " + f(50 + sign * (ankleW + 1.7)) + " " + f(y.sole),
        "L " + f(50 + sign * 0.45) + " " + f(y.sole),
        "C " + f(50 + sign * 0.5) + " 78 " + f(50 + sign * 0.9) + " 58 " + f(50 + sign * 1.15) + " " + f(y.crotch - 2.2),
        "Z"
      ].join(" ");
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
      hip: hip, sh: sh, waist: wa, thighTop: thighTop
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
        '<path d="' + b.armL + '" fill="none" stroke="#aeb9c6" stroke-width="' + f(b.armW * 0.82) + '" stroke-linecap="round" stroke-dasharray="2 1.7"/>' +
        '<path d="' + b.armR + '" fill="none" stroke="#aeb9c6" stroke-width="' + f(b.armW * 0.82) + '" stroke-linecap="round" stroke-dasharray="2 1.7"/>' +
        '<path d="' + b.legL + '" fill="#e7ecf2" stroke="#a9b6c5" stroke-width="0.55" stroke-dasharray="2 1.8"/>' +
        '<path d="' + b.legR + '" fill="#e7ecf2" stroke="#a9b6c5" stroke-width="0.55" stroke-dasharray="2 1.8"/>' +
        '<path d="' + b.torso + '" fill="#eef2f7" stroke="#a9b6c5" stroke-width="0.6" stroke-dasharray="2 1.8"/>' +
        '<path d="' + b.shorts + '" fill="#dde4ec" stroke="#a9b6c5" stroke-width="0.5" stroke-dasharray="2 1.8"/>' +
        '<circle cx="' + f(50 + headShift) + '" cy="' + headY + '" r="3.9" fill="#e7ecf2" stroke="#a9b6c5" stroke-width="0.5" stroke-dasharray="2 1.8"/>';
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

  function lerp(a, b, t) { return a + (b - a) * t; }

  function mix(from, to, t) {
    return {
      shoulderFrac: lerp(from.shoulderFrac, to.shoulderFrac, t),
      waistFrac: lerp(from.waistFrac, to.waistFrac, t),
      hipFrac: lerp(from.hipFrac, to.hipFrac, t),
      legRatio: lerp(from.legRatio || 0.5, to.legRatio || 0.5, t),
      cva: lerp(from.cva || 48, to.cva || 48, t)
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

  window.Avatar = { render: render, morph: morph, mix: mix, build: build };
})();
