/* ============================================================
   바벨 원판 계산기 — v0.4.0 S6
   · 빈 봉 20kg(기본) / 15kg / 10kg 기준, "한쪽" 원판 조합을 계산합니다.
   · 원판은 헬스장 표준: 25 · 20 · 15 · 10 · 5 · 2.5 · 1.25kg
   · 총 무게는 (빈 봉 + 한쪽 합 × 2)입니다. 남는 무게가 있으면 그대로 알려 줍니다.
   ============================================================ */
(function () {
  "use strict";

  var PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];
  var BAR = { "20": 20, "15": 15, "10": 10 };

  function round2(v) { return Math.round(Number(v) * 100) / 100; }

  function solve(totalKg, barKg) {
    var bar = Number(barKg) || 20;
    var total = round2(totalKg);
    var perSide = round2((total - bar) / 2);
    var out = { bar: bar, total: total, perSide: perSide, plates: [], made: bar, rest: 0, ok: true, note: "" };
    if (!isFinite(total) || total <= 0) { out.ok = false; out.note = "무게를 입력해 주세요."; return out; }
    if (perSide < 0) {
      out.ok = false;
      out.note = "빈 봉(" + bar + "kg)보다 가벼워요. 봉 없이 덤벨·맨몸으로 하거나 15kg 봉을 쓰세요.";
      return out;
    }
    var left = perSide;
    for (var i = 0; i < PLATES.length && left > 0; i++) {
      var n = Math.floor((left + 1e-9) / PLATES[i]);
      if (n > 0) {
        out.plates.push({ kg: PLATES[i], n: n, side: n * PLATES[i] });
        left = round2(left - n * PLATES[i]);
      }
    }
    out.rest = round2(left);
    out.made = round2(bar + (perSide - out.rest) * 2);
    if (out.rest > 0.001) {
      out.ok = false;
      out.note = "1.25kg 원판으로도 딱 맞지 않아 " + out.made + "kg으로 맞췄어요(차이 " + out.rest + "kg/한쪽).";
    }
    return out;
  }

  /* "20+10+2.5" 형태 — 같은 무게 원판은 ×2로 묶습니다. */
  function text(totalKg, barKg) {
    var r = solve(totalKg, barKg);
    if (!r.ok && !r.plates.length) return r.note || "—";
    if (!r.plates.length) return "원판 없이 빈 봉만 (" + r.bar + "kg)";
    return r.plates.map(function (p) { return p.kg + (p.n > 1 ? "×" + p.n : ""); }).join("+") + "kg";
  }

  /* 인라인 표시용 한 줄 — "한쪽 20+10+2.5kg · 총 85kg" */
  function line(totalKg, barKg) {
    var r = solve(totalKg, barKg);
    if (!r.ok && !r.plates.length) return r.note || "";
    var s = "한쪽 " + text(totalKg, barKg);
    if (r.plates.length) s += " · 총 " + r.made + "kg";
    if (r.note) s += " · " + r.note;
    return s;
  }

  window.Plates = {
    PLATES: PLATES,
    BARS: BAR,
    solve: solve,
    text: text,
    line: line
  };
})();
