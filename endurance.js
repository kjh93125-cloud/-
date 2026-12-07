/* ============================================================
   수영 · 러닝 실기록 — v0.4.0 S5
   · 수영: 영법 · 풀 길이 · 거리(m) · 소요시간 → /100m 페이스 자동
   · 러닝: 거리(km) · 소요시간 → /km 페이스 자동
   · 이번 주(월~일) 누적 거리와 평균 페이스를 함께 보여 줍니다.
   · 저장 위치: 이 기기 localStorage `fitplace.bodyscan.endurance.v1`
     (preview/에서는 scope.js가 `preview.` 접두사를 자동으로 붙입니다)
   ============================================================ */
(function () {
  "use strict";

  var KEY = "fitplace.bodyscan.endurance.v1";
  var KEEP = 400;
  var STROKES = ["자유형", "배영", "평영", "접영", "혼영", "드릴·킥"];

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }
  function shiftKey(key, days) {
    var p = String(key).split("-");
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + days);
    return dayKey(d);
  }
  /* 이번 주 월요일 */
  function weekStart(key) {
    var p = String(key).split("-");
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var dow = d.getDay();            // 0=일
    var back = dow === 0 ? 6 : dow - 1;
    return shiftKey(key, -back);
  }
  function clock(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h > 0 ? h + ":" + pad(m) + ":" + pad(s) : m + ":" + pad(s);
  }
  function pace(sec, dist, per) {
    if (!(dist > 0) || !(sec > 0)) return "—";
    return clock((sec / dist) * per);
  }
  function round2(v) { return Math.round(Number(v) * 100) / 100; }

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      var d = raw ? JSON.parse(raw) : null;
      if (!d || typeof d !== "object" || !Array.isArray(d.items)) return { v: 1, items: [] };
      return d;
    } catch (e) { return { v: 1, items: [] }; }
  }
  function write(d) {
    try {
      var floor = shiftKey(dayKey(), -KEEP);
      d.items = (d.items || []).filter(function (x) { return x && x.date >= floor; }).slice(-500);
      d.v = 1;
      d.savedAt = new Date().toISOString();
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    } catch (e) { return false; }
  }

  function add(entry) {
    var d = read();
    d.items.push(entry);
    d.items.sort(function (a, b) { return (a.date + (a.at || "")) < (b.date + (b.at || "")) ? -1 : 1; });
    write(d);
    return true;
  }
  function remove(id) {
    var d = read();
    d.items = d.items.filter(function (x) { return x.id !== id; });
    write(d);
  }

  function weekStats() {
    var ws = weekStart(dayKey());
    var items = read().items.filter(function (x) { return x.date >= ws; });
    var sw = { dist: 0, sec: 0, n: 0 }, run = { dist: 0, sec: 0, n: 0 };
    items.forEach(function (x) {
      var t = x.sport === "swim" ? sw : run;
      t.dist += Number(x.dist) || 0;
      t.sec += Number(x.sec) || 0;
      t.n++;
    });
    return { start: ws, swim: sw, run: run };
  }

  function recent(n) {
    var items = read().items.slice();
    items.sort(function (a, b) { return (a.date + (a.at || "")) < (b.date + (b.at || "")) ? 1 : -1; });
    return items.slice(0, n || 6);
  }

  /* ---------- 화면 ---------- */
  var state = { sport: "swim", bound: false };

  function markup() {
    var today = dayKey();
    return '<div class="row between">' +
        '<h3 class="card-title" style="margin:0">수영 · 러닝 기록 <span class="badge gray" id="endWeekBadge">이번 주</span></h3>' +
        '<span class="badge" id="endPaceBadge">—</span>' +
      '</div>' +
      '<div class="end-summary" id="endSummary"></div>' +
      '<div class="segmented two compact" id="endSport" role="radiogroup" aria-label="종목">' +
        '<button type="button" class="seg active" data-sport="swim" role="radio" aria-checked="true">수영</button>' +
        '<button type="button" class="seg" data-sport="run" role="radio" aria-checked="false">러닝</button>' +
      '</div>' +
      '<div class="end-form">' +
        '<div class="grid2">' +
          '<div class="field"><label for="endDate">날짜</label><input id="endDate" type="date" value="' + today + '"></div>' +
          '<div class="field" data-sport-only="swim"><label for="endStroke">영법</label>' +
            '<select id="endStroke">' + STROKES.map(function (s) { return '<option>' + s + '</option>'; }).join("") + '</select></div>' +
          '<div class="field" data-sport-only="run" hidden><label for="endType">종류</label>' +
            '<select id="endType"><option>이지런</option><option>템포런</option><option>인터벌</option><option>LSD</option><option>트레드밀</option></select></div>' +
        '</div>' +
        '<div class="grid2">' +
          '<div class="field"><label for="endDist"><span id="endDistLabel">거리 (m)</span></label>' +
            '<input id="endDist" type="number" inputmode="decimal" min="0" step="any" placeholder="예: 1000"></div>' +
          '<div class="field" data-sport-only="swim"><label for="endPool">풀 길이</label>' +
            '<select id="endPool"><option value="25">25m</option><option value="50">50m</option><option value="33">33m</option></select></div>' +
          '<div class="field" data-sport-only="run" hidden><label for="endFeel">몸 상태</label>' +
            '<select id="endFeel"><option>좋음</option><option selected>보통</option><option>무거움</option></select></div>' +
        '</div>' +
        '<div class="grid2">' +
          '<div class="field"><label for="endMin">소요시간 (분)</label>' +
            '<input id="endMin" type="number" inputmode="numeric" min="0" max="600" step="1" placeholder="예: 25"></div>' +
          '<div class="field"><label for="endSec">+ 초</label>' +
            '<input id="endSec" type="number" inputmode="numeric" min="0" max="59" step="1" placeholder="예: 30"></div>' +
        '</div>' +
        '<p class="end-pace" id="endPacePreview">거리와 시간을 입력하면 페이스를 자동 계산합니다.</p>' +
        '<button type="button" class="btn btn-primary" id="endSave" style="margin-top:4px">기록 저장</button>' +
      '</div>' +
      '<div class="end-list" id="endList"></div>';
  }

  function render() {
    var box = $("enduranceCard");
    if (!box) return;
    if (!box.dataset.ready) {
      box.innerHTML = markup();
      box.dataset.ready = "1";
      bind();
    }
    paintSport();
    paintSummary();
    paintList();
    paintPreview();
  }

  function paintSport() {
    var swim = state.sport === "swim";
    Array.prototype.forEach.call(document.querySelectorAll("#endSport .seg"), function (b) {
      var on = b.dataset.sport === state.sport;
      b.classList.toggle("active", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
    });
    Array.prototype.forEach.call(document.querySelectorAll("#enduranceCard [data-sport-only]"), function (el) {
      el.hidden = el.dataset.sportOnly !== state.sport;
    });
    if ($("endDistLabel")) $("endDistLabel").textContent = swim ? "거리 (m)" : "거리 (km)";
    if ($("endDist")) $("endDist").placeholder = swim ? "예: 1000" : "예: 5";
  }

  function paintSummary() {
    var w = weekStats();
    var box = $("endSummary");
    if (!box) return;
    var rows = [];
    if (w.swim.n) {
      rows.push('<div class="end-sum"><b>수영</b><span>' + Math.round(w.swim.dist) + 'm</span><em>' +
        w.swim.n + '회 · 평균 ' + pace(w.swim.sec, w.swim.dist, 100) + '/100m</em></div>');
    }
    if (w.run.n) {
      rows.push('<div class="end-sum"><b>러닝</b><span>' + round2(w.run.dist) + 'km</span><em>' +
        w.run.n + '회 · 평균 ' + pace(w.run.sec, w.run.dist, 1) + '/km</em></div>');
    }
    box.innerHTML = rows.length ? rows.join("") :
      '<p class="hint" style="margin:0">이번 주 기록이 아직 없습니다. 수영 거리(m)나 러닝 거리(km)를 남겨 보세요.</p>';
    if ($("endWeekBadge")) $("endWeekBadge").textContent = w.start.slice(5).replace("-", "/") + "~ 이번 주";
    if ($("endPaceBadge")) {
      var main = w.swim.dist >= w.run.dist * 100 ? "swim" : "run";
      var t = main === "swim" ? w.swim : w.run;
      $("endPaceBadge").textContent = t.n
        ? (main === "swim" ? "평균 " + pace(t.sec, t.dist, 100) + "/100m" : "평균 " + pace(t.sec, t.dist, 1) + "/km")
        : "기록 없음";
    }
  }

  function paintList() {
    var box = $("endList");
    if (!box) return;
    var items = recent(6);
    if (!items.length) { box.innerHTML = ""; return; }
    box.innerHTML = '<p class="end-list-title">최근 기록</p>' + items.map(function (x) {
      var swim = x.sport === "swim";
      var paceTxt = swim ? pace(x.sec, x.dist, 100) + "/100m" : pace(x.sec, x.dist, 1) + "/km";
      var distTxt = swim ? Math.round(x.dist) + "m" : round2(x.dist) + "km";
      var tag = swim ? (x.stroke || "수영") + (x.pool ? " · " + x.pool + "m" : "") : (x.type || "러닝");
      return '<div class="end-item">' +
        '<div class="end-item-main"><b>' + (swim ? "🏊" : "🏃") + ' ' + distTxt + '</b>' +
        '<span>' + clock(x.sec) + ' · ' + paceTxt + '</span></div>' +
        '<div class="end-item-meta"><span>' + esc(x.date.slice(5)) + ' · ' + esc(tag) + '</span>' +
        '<button type="button" class="end-del" data-end-del="' + esc(x.id) + '" aria-label="이 기록 삭제">삭제</button></div>' +
        '</div>';
    }).join("");
  }

  function paintPreview() {
    var out = $("endPacePreview");
    if (!out) return;
    var dist = Number($("endDist") && $("endDist").value);
    var sec = (Number($("endMin") && $("endMin").value) || 0) * 60 + (Number($("endSec") && $("endSec").value) || 0);
    if (!(dist > 0) || !(sec > 0)) {
      out.textContent = "거리와 시간을 입력하면 페이스를 자동 계산합니다.";
      out.classList.remove("on");
      return;
    }
    if (state.sport === "swim") {
      var per = dist / 100;
      out.innerHTML = '거리 <b>' + Math.round(dist) + 'm</b> · 시간 <b>' + clock(sec) + '</b> · <b>' +
        pace(sec, dist, 100) + '/100m</b>' + (per >= 1 ? ' <em>(' + Math.round(dist / (Number($("endPool").value) || 25)) + '레인)</em>' : "");
    } else {
      out.innerHTML = '거리 <b>' + round2(dist) + 'km</b> · 시간 <b>' + clock(sec) + '</b> · <b>' +
        pace(sec, dist, 1) + '/km</b>';
    }
    out.classList.add("on");
  }

  function save() {
    var dist = Number($("endDist").value);
    var sec = (Number($("endMin").value) || 0) * 60 + (Number($("endSec").value) || 0);
    if (!(dist > 0)) { toastEnd("거리를 입력해 주세요."); return; }
    if (!(sec > 0)) { toastEnd("시간을 입력해 주세요."); return; }
    var swim = state.sport === "swim";
    if (!swim && dist > 200) { toastEnd("러닝 거리는 km 단위입니다(예: 5.2)."); return; }
    if (swim && dist < 25) { toastEnd("수영 거리는 m 단위입니다(예: 1000)."); return; }
    var entry = {
      id: "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      date: $("endDate").value || dayKey(),
      sport: state.sport,
      dist: round2(dist),
      sec: Math.round(sec),
      at: new Date().toISOString()
    };
    if (swim) {
      entry.stroke = $("endStroke").value;
      entry.pool = Number($("endPool").value) || 25;
    } else {
      entry.type = $("endType").value;
      entry.feel = $("endFeel").value;
    }
    add(entry);
    $("endDist").value = "";
    $("endMin").value = "";
    $("endSec").value = "";
    paintSummary(); paintList(); paintPreview();
    toastEnd((swim ? "수영 " + Math.round(dist) + "m" : "러닝 " + round2(dist) + "km") + " 기록을 저장했습니다.");
  }

  function toastEnd(msg) {
    var t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastEnd._t);
    toastEnd._t = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }

  function bind() {
    var box = $("enduranceCard");
    box.addEventListener("click", function (e) {
      var seg = e.target.closest("#endSport .seg");
      if (seg) { state.sport = seg.dataset.sport; paintSport(); paintPreview(); return; }
      var del = e.target.closest("[data-end-del]");
      if (del) {
        remove(del.dataset.endDel);
        paintSummary(); paintList();
        toastEnd("기록을 삭제했습니다.");
        return;
      }
      if (e.target.closest("#endSave")) save();
    });
    box.addEventListener("input", function (e) {
      if (e.target.id === "endDist" || e.target.id === "endMin" || e.target.id === "endSec") paintPreview();
    });
    box.addEventListener("change", function (e) {
      if (e.target.id === "endPool") paintPreview();
    });
  }

  /* 다른 모듈(백업)에서 함께 담을 수 있도록 내보냅니다. */
  function exportData() { return read(); }
  function importData(obj) {
    if (!obj || !Array.isArray(obj.items)) return false;
    write({ v: 1, items: obj.items });
    return true;
  }

  window.Endurance = {
    KEY: KEY,
    mount: render,
    render: render,
    weekStats: weekStats,
    recent: recent,
    exportData: exportData,
    importData: importData,
    paceText: pace,
    clock: clock
  };
})();
