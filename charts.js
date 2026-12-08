/* ============================================================
   성장 차트 — v0.5.0 S7
   · 외부 라이브러리 없이 SVG로만 그립니다(오프라인·저사양 대응).
   · ① 주간 총 볼륨(kg) 막대   ② 종목별 추정 1RM 선
     ③ 수영 /100m · 러닝 /km 페이스 선   ④ 이번 주 부위별 세트 히트
   · 데이터 출처는 이 기기의 기록뿐입니다(log.v2 · endurance.v1).
   · 기록 탭에 카드를 스스로 넣고, app.js가 탭 진입 때 Charts.render()를 부릅니다.
   ============================================================ */
(function () {
  "use strict";

  var W = 320, H = 150;
  var PAD = { l: 36, r: 10, t: 14, b: 24 };
  var PLOT_W = W - PAD.l - PAD.r;
  var PLOT_H = H - PAD.t - PAD.b;
  var COL = {
    brand: "#0f766e", brand2: "#14b8a6", ink: "#101828", sub: "#667085",
    line: "#e4e9f0", soft: "#d9f2ee", accent: "#0ea5e9", warn: "#b54708"
  };
  var GROUPS = ["가슴", "등", "어깨", "팔", "하체", "둔근·햄스트링", "코어", "전신"];
  var CAT2GROUP = {
    "가슴": "가슴", "등": "등", "어깨": "어깨", "어깨 뒤": "어깨",
    "삼두": "팔", "보조": "팔", "이두": "팔",
    "하체": "하체", "둔근": "둔근·햄스트링", "중둔근": "둔근·햄스트링", "햄스트링": "둔근·햄스트링",
    "코어": "코어", "전신": "전신"
  };

  var state = { ex: "", sport: "swim", bound: false };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function shift(key, days) {
    var p = String(key).split("-");
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + days);
    return dayKey(d);
  }
  function weekStart(key) {
    var p = String(key).split("-");
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var back = (d.getDay() + 6) % 7;   /* 월요일 시작 */
    return shift(key, -back);
  }
  function md(key) {
    var p = String(key).split("-");
    return Number(p[1]) + "/" + Number(p[2]);
  }
  function num(v) { return Number(v || 0).toLocaleString("ko-KR"); }
  function clock(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h > 0 ? h + ":" + pad2(m) + ":" + pad2(s) : m + ":" + pad2(s);
  }
  function niceMax(v) {
    if (!(v > 0)) return 10;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10));
    var n = v / p;
    var step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
    return step * p;
  }
  function r1(v) { return Math.round(Number(v) * 10) / 10; }

  /* ---------- 데이터 ---------- */
  function sessions() {
    if (!window.Log) return [];
    try { return window.Log.allSessions() || []; } catch (e) { return []; }
  }

  function volumeSeries() {
    var today = dayKey();
    var first = shift(weekStart(today), -7 * 7);
    var weeks = [];
    for (var i = 0; i < 8; i++) weeks.push({ start: shift(first, i * 7), value: 0 });
    var map = {};
    weeks.forEach(function (w) { map[w.start] = w; });
    sessions().forEach(function (s) {
      if (!s || !s.date) return;
      var ws = weekStart(s.date);
      if (map[ws]) map[ws].value += Number(s.volume || 0);
    });
    weeks.forEach(function (w) { w.label = md(w.start); w.value = Math.round(w.value); });
    return weeks;
  }

  function exerciseList() {
    var seen = {};
    sessions().forEach(function (s) {
      Object.keys((s && s.exercises) || {}).forEach(function (name) {
        var e = s.exercises[name];
        var sets = (e && e.sets || []).filter(function (x) { return x && x.done !== false && Number(x.reps) > 0; });
        if (!sets.length) return;
        if (!seen[name]) seen[name] = { name: name, last: s.date, count: 0 };
        if (s.date > seen[name].last) seen[name].last = s.date;
        seen[name].count += sets.length;
      });
    });
    if (window.Log) {
      try {
        var d = window.Log.read();
        Object.keys(d.ex || {}).forEach(function (name) {
          var st = d.ex[name];
          if (!st || !(Number(st.e1rm) > 0)) return;
          if (!seen[name]) seen[name] = { name: name, last: st.lastDate || "", count: 0 };
        });
      } catch (e) { console.warn("[charts] 선택 기능 실패", e && e.message); }
    }
    return Object.keys(seen).map(function (k) { return seen[k]; })
      .sort(function (a, b) { return a.last < b.last ? 1 : a.last > b.last ? -1 : a.count - b.count; });
  }

  function e1rmSeries(name) {
    var out = [];
    sessions().forEach(function (s) {
      var e = s && s.exercises ? s.exercises[name] : null;
      if (!e) return;
      var sets = (e.sets || []).filter(function (x) { return x && x.done !== false && Number(x.reps) > 0; });
      if (!sets.length) return;
      var v = Number(e.e1rm || 0);
      if (!(v > 0) && window.Log) v = window.Log.bestE1rm(sets);
      if (!(v > 0)) return;
      out.push({ date: s.date, value: r1(v) });
    });
    out.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    return out.slice(-12);
  }

  function enduranceItems() {
    if (!window.Endurance) return [];
    try { return (window.Endurance.exportData() || {}).items || []; } catch (e) { return []; }
  }

  function paceSeries(sport) {
    var per = sport === "swim" ? 100 : 1;
    var out = [];
    enduranceItems().forEach(function (x) {
      if (!x || x.sport !== sport) return;
      var dist = Number(x.dist || 0), sec = Number(x.sec || 0);
      if (!(dist > 0) || !(sec > 0)) return;
      out.push({ date: x.date, at: x.at || "", dist: dist, value: (sec / dist) * per });
    });
    out.sort(function (a, b) { return (a.date + a.at) < (b.date + b.at) ? -1 : 1; });
    return out.slice(-10);
  }

  function weekSets() {
    var ws = weekStart(dayKey());
    var counts = {};
    GROUPS.forEach(function (g) { counts[g] = 0; });
    sessions().forEach(function (s) {
      if (!s || s.date < ws) return;
      Object.keys(s.exercises || {}).forEach(function (name) {
        var ex = window.Exercises ? window.Exercises.find(name) : null;
        var g = ex ? CAT2GROUP[ex.cat] : null;
        if (!g || !counts.hasOwnProperty(g)) return;
        var sets = (s.exercises[name].sets || []).filter(function (x) { return x && x.done !== false && Number(x.reps) > 0; });
        counts[g] += sets.length;
      });
    });
    return { start: ws, counts: counts };
  }

  /* ---------- SVG ---------- */
  function grid(yMax, fmt, yMin, invert) {
    var out = "";
    var lo = yMin == null ? 0 : yMin;
    for (var i = 0; i <= 3; i++) {
      var y = PAD.t + (PLOT_H / 3) * i;
      /* 위에서부터: 일반 차트는 최대값, 페이스(역방향) 차트는 최소값 */
      var v = invert ? lo + ((yMax - lo) / 3) * i : yMax - ((yMax - lo) / 3) * i;
      out += '<line x1="' + PAD.l + '" y1="' + y.toFixed(1) + '" x2="' + (W - PAD.r) + '" y2="' + y.toFixed(1) + '" stroke="' + COL.line + '" stroke-width="1"/>' +
        '<text x="' + (PAD.l - 5) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end" font-size="8" fill="' + COL.sub + '">' + esc(fmt ? fmt(v) : Math.round(v)) + '</text>';
    }
    return out;
  }

  function empty(msg) {
    return '<div class="chart-empty"><span aria-hidden="true">📈</span><p>' + esc(msg) + '</p></div>';
  }

  function svgEnd(body, label) {
    return '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(label) + '" preserveAspectRatio="xMidYMid meet">' + body + '</svg>';
  }

  function drawBars(weeks) {
    var yMax = niceMax(Math.max.apply(null, weeks.map(function (w) { return w.value; })));
    var body = grid(yMax);
    var n = weeks.length;
    var slot = PLOT_W / n;
    var bw = Math.min(22, slot * 0.62);
    weeks.forEach(function (w, i) {
      var x = PAD.l + slot * i + (slot - bw) / 2;
      var h = yMax > 0 ? (w.value / yMax) * PLOT_H : 0;
      var y = PAD.t + PLOT_H - h;
      var last = i === n - 1;
      body += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0, h).toFixed(1) + '" rx="3" fill="' + (last ? COL.brand : COL.soft) + '"/>';
      if (w.value > 0) {
        body += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (y - 3).toFixed(1) + '" text-anchor="middle" font-size="7.5" fill="' + (last ? COL.brand : COL.sub) + '">' + (w.value >= 10000 ? Math.round(w.value / 1000) + "k" : w.value) + '</text>';
      }
      if (i % 2 === 0 || last) {
        body += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="middle" font-size="8" fill="' + (last ? COL.ink : COL.sub) + '">' + esc(w.label) + '</text>';
      }
    });
    body += '<line x1="' + PAD.l + '" y1="' + (PAD.t + PLOT_H) + '" x2="' + (W - PAD.r) + '" y2="' + (PAD.t + PLOT_H) + '" stroke="#c9d3e0" stroke-width="1"/>';
    return svgEnd(body, "최근 8주 주간 총 볼륨 막대 차트");
  }

  function drawLine(points, opts) {
    opts = opts || {};
    var vals = points.map(function (p) { return p.value; });
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    if (hi === lo) { hi = hi + Math.max(1, hi * 0.04); lo = Math.max(0, lo - Math.max(1, lo * 0.04)); }
    var span = hi - lo;
    hi += span * 0.12; lo -= span * 0.12;
    var yMax = hi, yMin = Math.max(0, lo);
    var invert = !!opts.invert;
    function yOf(v) {
      var t = (v - yMin) / (yMax - yMin);
      return PAD.t + PLOT_H * (invert ? t : 1 - t);
    }
    function xOf(i) {
      if (points.length === 1) return PAD.l + PLOT_W / 2;
      return PAD.l + (PLOT_W / (points.length - 1)) * i;
    }
    var body = grid(yMax, opts.fmt, yMin, invert);
    var d = "";
    var dots = "";
    points.forEach(function (p, i) {
      var x = xOf(i), y = yOf(p.value);
      d += (i ? " L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
      dots += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (i === points.length - 1 ? 3.4 : 2.4) + '" fill="' + (i === points.length - 1 ? COL.brand : "#fff") + '" stroke="' + COL.brand + '" stroke-width="1.6"/>';
    });
    body += '<path d="' + d + '" fill="none" stroke="' + COL.brand2 + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>' + dots;
    /* 값 라벨: 첫 점·마지막 점만 (좁은 화면에서 겹치지 않게) */
    var labelIdx = points.length === 1 ? [0] : [0, points.length - 1];
    labelIdx.forEach(function (i) {
      var p = points[i];
      if (!p) return;
      var x = xOf(i), y = yOf(p.value);
      var single = points.length === 1;
      var anchor = single ? "middle" : (i === 0 ? "start" : "end");
      var dx = single ? 0 : (i === 0 ? 6 : -6);
      body += '<text x="' + (x + dx).toFixed(1) + '" y="' + (y - 7).toFixed(1) + '" text-anchor="' + anchor + '" font-size="8.5" font-weight="700" fill="' + COL.ink + '" stroke="#fff" stroke-width="3" paint-order="stroke" stroke-linejoin="round">' + esc(opts.label(p.value)) + '</text>';
      body += '<text x="' + x.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + anchor + '" font-size="8" fill="' + COL.sub + '">' + esc(md(p.date)) + '</text>';
    });
    if (points.length > 2) {
      var mi = Math.floor(points.length / 2);
      body += '<text x="' + xOf(mi).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="8" fill="' + COL.sub + '">' + esc(md(points[mi].date)) + '</text>';
    }
    return svgEnd(body, opts.aria || "추이 선 차트");
  }

  function drawHeat(week) {
    var max = 1;
    GROUPS.forEach(function (g) { max = Math.max(max, week.counts[g]); });
    var scale = Math.max(10, max);
    var html = '<div class="heat-grid">' + GROUPS.map(function (g) {
      var c = week.counts[g];
      var t = Math.min(1, c / scale);
      var bg = c === 0 ? "#f2f5f8" : "rgba(15,118,110," + (0.14 + t * 0.72).toFixed(2) + ")";
      var color = c > 0 && t > 0.55 ? "#fff" : COL.ink;
      return '<div class="heat-cell" style="background:' + bg + ';color:' + color + '" title="' + esc(g) + " " + c + '세트">' +
        '<b>' + c + '</b><span>' + esc(g.replace("·햄스트링", "")) + '</span></div>';
    }).join("") + '</div>';
    var total = 0;
    GROUPS.forEach(function (g) { total += week.counts[g]; });
    return { html: html, total: total, max: max };
  }

  /* ---------- 카드 ---------- */
  function ensureCard() {
    if ($("chartsCard")) return;
    var tab = $("tabRecord");
    if (!tab) return;
    var anchor = $("volCard");
    var card = document.createElement("div");
    card.className = "card";
    card.id = "chartsCard";
    card.innerHTML =
      '<div class="row between" style="gap:8px">' +
        '<h3 class="card-title" style="margin:0">성장 차트 <span class="badge">최근 기록</span></h3>' +
        '<span class="badge gray" id="chRange">최근 8주</span>' +
      '</div>' +
      '<p class="hint">이 기기에 쌓인 기록으로 그립니다. 세트를 저장하고 수영·러닝 기록을 남기면 다음 방문에 바로 반영됩니다.</p>' +
      '<div class="chart-block">' +
        '<div class="chart-head"><b>주간 총 볼륨</b><span id="chVolSum">—</span></div>' +
        '<div id="chVol"></div>' +
        '<p class="tiny" id="chVolNote"></p>' +
      '</div>' +
      '<div class="chart-block">' +
        '<div class="chart-head"><b>주요 종목 추정 1RM</b>' +
          '<select id="chEx" aria-label="1RM을 볼 종목"></select></div>' +
        '<div id="chE1rm"></div>' +
        '<p class="tiny" id="chE1rmNote"></p>' +
      '</div>' +
      '<div class="chart-block">' +
        '<div class="chart-head"><b>수영 · 러닝 페이스</b>' +
          '<div class="segmented two compact" id="chSport" role="radiogroup" aria-label="페이스 종목">' +
            '<button type="button" class="seg active" data-sport="swim" role="radio" aria-checked="true">수영</button>' +
            '<button type="button" class="seg" data-sport="run" role="radio" aria-checked="false">러닝</button>' +
          '</div></div>' +
        '<div id="chPace"></div>' +
        '<p class="tiny" id="chPaceNote"></p>' +
      '</div>' +
      '<div class="chart-block">' +
        '<div class="chart-head"><b>이번 주 부위별 세트</b><span id="chSetsSum">—</span></div>' +
        '<div id="chHeat"></div>' +
        '<p class="tiny" id="chHeatNote">초보 기준 주 6~10세트/부위를 참고하세요. 색이 진할수록 이번 주 세트가 많습니다.</p>' +
      '</div>' +
      '<p class="tiny chart-foot">추정 1RM = Epley(무게 × (1 + 횟수/30)) · 10회 이하일 때 오차가 작습니다. 페이스는 낮을수록 빠릅니다.</p>';
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(card, anchor.nextSibling);
    else tab.appendChild(card);
    bind();
  }

  function bind() {
    if (state.bound) return;
    state.bound = true;
    var sel = $("chEx");
    if (sel) {
      sel.addEventListener("change", function () {
        state.ex = sel.value;
        paintE1rm();
      });
    }
    var seg = $("chSport");
    if (seg) {
      seg.addEventListener("click", function (e) {
        var b = e.target.closest("[data-sport]");
        if (!b) return;
        state.sport = b.dataset.sport;
        Array.prototype.forEach.call(seg.querySelectorAll("[data-sport]"), function (x) {
          var on = x.dataset.sport === state.sport;
          x.classList.toggle("active", on);
          x.setAttribute("aria-checked", on ? "true" : "false");
        });
        paintPace();
      });
    }
  }

  function paintVolume() {
    var box = $("chVol");
    if (!box) return;
    var weeks = volumeSeries();
    var sum = weeks.reduce(function (a, w) { return a + w.value; }, 0);
    var best = weeks.reduce(function (a, w) { return Math.max(a, w.value); }, 0);
    if ($("chVolSum")) $("chVolSum").textContent = sum ? "8주 " + num(sum) + "kg" : "기록 없음";
    if ($("chVolNote")) $("chVolNote").textContent = sum
      ? "가장 많았던 주 " + num(best) + "kg · 이번 주 " + num(weeks[weeks.length - 1].value) + "kg"
      : "세트를 저장하면 주간 볼륨이 쌓입니다.";
    box.innerHTML = sum ? drawBars(weeks) : empty("아직 볼륨 기록이 없습니다. 오늘 본운동에서 세트의 무게와 횟수를 저장해 보세요.");
  }

  function paintE1rm() {
    var box = $("chE1rm"), sel = $("chEx");
    if (!box || !sel) return;
    var list = exerciseList();
    if (!list.length) {
      sel.innerHTML = '<option value="">기록 없음</option>';
      box.innerHTML = empty("세트를 저장하면 종목별 추정 1RM 추이가 나타납니다.");
      if ($("chE1rmNote")) $("chE1rmNote").textContent = "";
      return;
    }
    if (!state.ex || !list.some(function (x) { return x.name === state.ex; })) state.ex = list[0].name;
    sel.innerHTML = list.slice(0, 20).map(function (x) {
      return '<option value="' + esc(x.name) + '"' + (x.name === state.ex ? " selected" : "") + '>' + esc(x.name) + '</option>';
    }).join("");
    var pts = e1rmSeries(state.ex);
    if (!pts.length) {
      box.innerHTML = empty("이 종목은 아직 추정 1RM을 계산할 기록이 없습니다.");
      if ($("chE1rmNote")) $("chE1rmNote").textContent = "";
      return;
    }
    box.innerHTML = drawLine(pts, {
      label: function (v) { return r1(v) + "kg"; },
      aria: state.ex + " 추정 1RM 추이 선 차트"
    });
    var first = pts[0], last = pts[pts.length - 1];
    var diff = r1(last.value - first.value);
    if ($("chE1rmNote")) {
      $("chE1rmNote").innerHTML = "최근 <b>" + esc(last.date.slice(5)) + "</b> · <b>" + r1(last.value) + "kg</b>" +
        (pts.length > 1 ? " · 처음(" + esc(first.date.slice(5)) + ")보다 " + (diff >= 0 ? "+" : "−") + Math.abs(diff) + "kg" : "") +
        " · " + pts.length + "회 기록";
    }
  }

  function paintPace() {
    var box = $("chPace");
    if (!box) return;
    var swim = state.sport === "swim";
    var pts = paceSeries(state.sport);
    if (!pts.length) {
      box.innerHTML = empty(swim ? "수영 기록이 없습니다. 기록 탭의 수영·러닝 카드에서 거리와 시간을 저장해 보세요." : "러닝 기록이 없습니다. 기록 탭의 수영·러닝 카드에서 거리와 시간을 저장해 보세요.");
      if ($("chPaceNote")) $("chPaceNote").textContent = "";
      return;
    }
    var per = swim ? 100 : 1;
    var unit = swim ? "/100m" : "/km";
    box.innerHTML = drawLine(pts, {
      invert: true,
      fmt: function (v) { return clock(v); },
      label: function (v) { return clock(v); },
      aria: (swim ? "수영" : "러닝") + " 페이스 추이 선 차트"
    });
    var first = pts[0], last = pts[pts.length - 1];
    var diff = Math.round(last.value - first.value);
    if ($("chPaceNote")) {
      $("chPaceNote").innerHTML = "최근 <b>" + clock(last.value) + unit + "</b> (" + esc(last.date.slice(5)) + ")" +
        (pts.length > 1 ? " · 처음보다 " + (diff <= 0 ? "빠름 " + Math.abs(diff) + "초" : "느림 " + diff + "초") : "") +
        " · 낮을수록 빠릅니다";
    }
  }

  function paintHeat() {
    var box = $("chHeat");
    if (!box) return;
    var w = weekSets();
    var r = drawHeat(w);
    box.innerHTML = r.html;
    if ($("chSetsSum")) $("chSetsSum").textContent = (w.start.slice(5).replace("-", "/") + "~ · " + r.total + "세트");
    if ($("chHeatNote")) {
      $("chHeatNote").textContent = r.total
        ? "초보 기준 주 6~10세트/부위를 참고하세요. 색이 진할수록 이번 주 세트가 많습니다."
        : "이번 주 세트 기록이 아직 없습니다. 세트를 완료하면 부위별로 채워집니다.";
    }
  }

  function render() {
    ensureCard();
    paintVolume();
    paintE1rm();
    paintPace();
    paintHeat();
  }

  window.Charts = {
    render: render,
    volumeSeries: volumeSeries,
    e1rmSeries: e1rmSeries,
    exerciseList: exerciseList,
    paceSeries: paceSeries,
    weekSets: weekSets,
    clock: clock
  };
})();
