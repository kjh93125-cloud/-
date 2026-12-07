/* ============================================================
   다중 종목 병행 — 시너지 · 주의점 · 주간 최적 배분 · 안전 증량
   · 2개 이상 종목을 고르면 1순위를 중심으로 주간 세션을 나눕니다.
   · 과부하 브레이크(회복·부하 겹침)를 함께 계산합니다.
   ============================================================ */
(function () {
  "use strict";

  var LABEL = { swim: "수영", run: "러닝", golf: "골프·라켓", weight: "웨이트" };
  var LOAD = { swim: 0.50, run: 0.85, golf: 0.60, weight: 0.75 };
  var JOINT = { swim: "어깨·흉추", run: "무릎·발목", golf: "허리·회전", weight: "허리·전신" };

  var PAIR = {
    "swim|weight": {
      good: "수영의 당기기와 웨이트의 로우·풀다운이 같은 방향이라 상체 안정성이 빨리 올라갑니다. 어깨 가동성은 수영이, 힘 전달은 웨이트가 채워 줍니다.",
      bad: "어깨 부하가 겹칩니다. 같은 주에 무거운 프레스와 고볼륨 풀을 몰아넣지 마세요."
    },
    "run|swim": {
      good: "심폐 기반을 공유하면서 상·하체 부하가 갈립니다. 러닝 다음 날 수영을 회복 세션으로 쓰기 좋습니다.",
      bad: "주 총량이 쉽게 늘어납니다. 수면·식사가 부족하면 두 종목이 같이 무너집니다."
    },
    "run|weight": {
      good: "러닝의 둔근·햄스트링·코어를 웨이트가 받쳐 줘 후반 자세 유지와 부상 예방에 직접 도움이 됩니다.",
      bad: "하체 중량과 러닝 충격이 같은 날 겹치면 회복이 밀립니다. 하체 무게는 러닝 다음 날로 미루세요."
    },
    "golf|weight": {
      good: "안티로테이션 코어와 둔근·흉추 가동성이 스윙 파워와 일관성에 직결됩니다.",
      bad: "허리 회전 부하가 겹칩니다. 스윙 연습이 많은 날은 데드리프트·굿모닝을 가볍게 두세요."
    },
    "golf|swim": {
      good: "흉추 회전·어깨 가동성은 두 종목의 공통 과제라 함께 올라갑니다.",
      bad: "어깨와 허리 회전을 같이 많이 쓰는 주에는 상체 볼륨을 줄이세요."
    },
    "golf|run": {
      good: "유산소 기반이 라운드 후반 집중력을 받쳐 줍니다.",
      bad: "무릎·발목 충격과 회전 부하가 겹칩니다. 라운드 전날 러닝은 짧게 줄이세요."
    }
  };

  function label(k) { return LABEL[k] || k; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function key2(a, b) { return [a, b].sort().join("|"); }

  function order(sports, main) {
    var out = (sports || []).slice();
    if (main && out.indexOf(main) >= 0) {
      out.splice(out.indexOf(main), 1);
      out.unshift(main);
    }
    return out;
  }

  /* 주간 세션을 1순위 중심으로 나눕니다. 2종목 65:35, 3종목 55:30:15 기준을
     실제 세션 수에 맞춰 정수로 맞춥니다. 세션이 종목 수보다 적으면 1순위부터 채웁니다. */
  function split(sessions, sports, main) {
    var list = order(sports, main);
    if (!list.length) return [];
    var n = clamp(Math.round(sessions) || 3, 1, 5);
    var k = list.length;
    if (k === 1) return [{ key: list[0], label: label(list[0]), sessions: n, pct: 100 }];

    var ratios = k === 2 ? [0.65, 0.35] : k === 3 ? [0.55, 0.30, 0.15] : [0.45, 0.25, 0.20, 0.10];
    var alloc;
    if (n >= k) {
      var rest = n - k;
      alloc = ratios.map(function (r) { return 1 + Math.floor(rest * r); });
    } else {
      alloc = ratios.map(function (r) { return Math.floor(n * r); });
    }
    var used = alloc.reduce(function (a, b) { return a + b; }, 0);
    var left = n - used;
    var fracs = ratios.map(function (r, i) { return { i: i, f: (n >= k ? rest * r : n * r) - Math.floor(n >= k ? rest * r : n * r) }; });
    fracs.sort(function (a, b) { return b.f - a.f; });
    var p = 0, guard = 0;
    while (left > 0 && guard++ < 20) { alloc[fracs[p % k].i]++; left--; p++; }
    while (left < 0 && guard++ < 40) {
      for (var i = k - 1; i >= 0 && left < 0; i--) {
        if (alloc[i] > (n >= k ? 1 : 0)) { alloc[i]--; left++; }
      }
    }

    return list.map(function (key, i) {
      return { key: key, label: label(key), sessions: alloc[i], pct: Math.round(alloc[i] / n * 100) };
    });
  }

  function splitLine(sessions, sports, main) {
    var sp = split(sessions, sports, main);
    if (sp.length < 2) return "";
    var active = sp.filter(function (s) { return s.sessions > 0; });
    var zero = sp.filter(function (s) { return s.sessions === 0; }).map(function (s) { return s.label; });
    var line = active.map(function (s, i) {
      return (i === 0 ? "1순위 " : i === 1 ? "보조 " : "서브 ") + s.label + " " + s.pct + "%";
    }).join(" · ");
    if (zero.length) line += " · " + zero.join("·") + "는 격주 회복";
    return line;
  }

  function build(o) {
    o = o || {};
    var list = order(o.sports || [], o.main);
    if (list.length < 2) return null;

    var n = clamp(Math.round(o.sessions) || 3, 1, 5);
    var level = o.level || "novice";
    var sp = split(n, list, o.main);
    var mainKey = list[0];

    var synergy = [];
    var risks = [];
    var seenJoint = {};

    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        var p = PAIR[key2(list[i], list[j])];
        if (p) {
          if (synergy.length < 4) synergy.push(label(list[i]) + " + " + label(list[j]) + " — " + p.good);
          if (risks.length < 4) risks.push(label(list[i]) + " + " + label(list[j]) + " — " + p.bad);
        } else {
          synergy.push(label(list[i]) + " + " + label(list[j]) + " — 부하가 다른 부위라 상호 회복에 도움이 됩니다.");
        }
      }
    }

    // 같은 관절을 쓰는 종목이 겹치는지
    list.forEach(function (k) {
      var jn = JOINT[k];
      if (seenJoint[jn]) {
        risks.push(jn + " 부하가 " + seenJoint[jn] + "·" + label(k) + "에서 겹칩니다. 같은 주에 두 종목을 연속으로 두지 마세요.");
      } else {
        seenJoint[jn] = label(k);
      }
    });

    // 볼륨 분산 · 회복
    if (n < list.length) {
      risks.push("주 " + n + "회로 " + list.length + "종목은 종목당 1회도 채워지지 않습니다. 지금은 1순위만 정식 세션으로 두고 보조는 격주로 돌리세요.");
    } else if (n === list.length) {
      risks.push("주 " + n + "회면 종목마다 1회씩이라 보조 종목은 '유지' 수준입니다. 늘리려면 총 세션을 먼저 늘리세요.");
    }
    var loadSum = list.reduce(function (a, k) { return a + (LOAD[k] || 0.6); }, 0);
    if (n >= 5 && loadSum >= 1.7) {
      risks.push("주 5회 + 부하 합 " + loadSum.toFixed(2) + "는 회복일이 사라지기 쉬운 조합입니다. 1일은 완전 휴식으로 두세요.");
    }    if (level === "starter" || level === "novice") {
      risks.push("입문·초보 구간에서는 1순위 종목 위주로 하고, 보조 종목은 주 1회 20분 이내로만 넣는 편이 안전합니다.");
    }
    if (level === "adv") {
      risks.push("상급은 두 종목 모두 고볼륨이 되기 쉽습니다. 한 주에 한 종목만 고볼륨 주간으로 두고, 다른 종목은 유지 주간으로 돌리세요.");
    }

    var allocLines = sp.map(function (s, idx) {
      var who = idx === 0 ? "1순위 " : idx === 1 ? "보조 " : "서브 ";
      return who + s.label + " — " + (s.sessions > 0 ? "주 " + s.sessions + "회 (" + s.pct + "%)" : "격주 회복(이번 주 0회)");
    });
    var t = Number(o.sessionMin) || 40;
    var secLen = t <= 25 ? Math.max(10, t - 5) : Math.max(20, t - 10);
    allocLines.push("세션 길이도 1순위에 더 줍니다. 1회 " + t + "분 기준으로 1순위는 그대로, 보조는 약 " + secLen + "분으로 줄이면 총량이 안 터집니다.");

    var ramp = [
      "1~2주: 1순위 " + (sp[0] ? sp[0].sessions : 2) + "회 중심 + 보조 0~1회, 보조는 RPE 5~6(대화 가능)로만.",
      "3~4주: 보조 세션을 20~30분으로 늘리고, 주 총 볼륨 증가는 10% 이내로 제한.",
      "5~8주: 1순위 " + (sp[0] ? sp[0].pct : 65) + "% 배분 유지. 4주마다 1주는 −40% 디로드.",
      "9~12주: 12주 재측정 + 통증 0 확인 후에 종목 추가나 볼륨 인상 여부를 결정."
    ];

    var brake = null;
    var names = list.map(label).join("·");
    if (n >= 5 && list.length >= 2) {
      brake = "과부하 브레이크: 주 5회 이상 다종목은 회복일이 사라지기 쉽습니다. 최소 1일 완전 휴식 + 4주마다 디로드 1주를 넣으세요.";
    } else if (n >= 4 && loadSum >= 1.6) {
      brake = "과부하 브레이크: " + names + " 조합은 부하가 큽니다. 같은 날 겹쳐 하지 말고, 보조 종목 주간 볼륨을 20% 낮춰 시작하세요.";
    } else if (level === "starter") {
      brake = "과부하 브레이크: 입문 구간은 1순위 1종목으로 4주 적응 후 보조를 넣으세요.";
    }

    return {
      sports: list,
      mainKey: mainKey,
      split: sp,
      splitLine: splitLine(n, list, mainKey),
      blocks: [
        { icon: "🤝", title: "병행 장점(시너지)", items: synergy },
        { icon: "⚠️", title: "주의할 단점", items: risks },
        { icon: "📊", title: "주간 최적 배분 (주 " + n + "회 기준)", items: allocLines },
        { icon: "🪜", title: "안전하게 늘리는 순서", items: ramp }
      ],
      brake: brake
    };
  }

  window.MultiSport = {
    LABEL: LABEL,
    build: build,
    split: split,
    splitLine: splitLine,
    label: label
  };
})();
