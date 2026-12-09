/* ============================================================
   체형스캔 v0.6.0 — P0 마무리 모듈 (승격 공용)
   · 004 실시간 촬영 코치: livecam.js (window.LiveCoach)
   · 005 촬영 실패 원인별 해법 카드
   · 006·032 비율 6슬라이더 · 수동 체형 보정(3D·2D 실시간)
   · 008 부상 이력 누적 저장(조심 부위)
   · 009 보유 기구 세부 선택 → 루틴 걸러내기
   · 071 슈퍼세트(길항근 2종목 · A→B 연속 세트 · 휴식 타이머 연동)
   · 129 운동별 히스토리 화면
   · 132 스캔 이력 저장·비교(JSON 백업 포함)
   모든 값은 이 기기(localStorage)에만 저장하며 서버로 보내지 않습니다.
   ============================================================ */
(function () {
  "use strict";

  /* 키 이름은 constants.js/state.js 한 곳에서만 정합니다(W1). */
  var KEY = {
    tune: window.Store ? window.Store.key("TUNE") : "fitplace.bodyscan.tune.v1",
    scans: window.Store ? window.Store.key("SCANS") : "fitplace.bodyscan.scans.v1",
    gear: window.Store ? window.Store.key("GEAR") : "fitplace.bodyscan.gear.v1",
    injury: window.Store ? window.Store.key("INJURY") : "fitplace.bodyscan.injury.v1",
    ss: window.Store ? window.Store.key("SUPERSET") : "fitplace.bodyscan.superset.v1",
    routines: window.Store ? window.Store.key("ROUTINES") : "fitplace.bodyscan.routines.v1"
  };
  /* KEY.<name> → Store 등록 이름 */
  var STORE_NAME = {
    tune: "TUNE", scans: "SCANS", gear: "GEAR", injury: "INJURY", ss: "SUPERSET", routines: "ROUTINES"
  };
  function nameOf(key) {
    for (var n in STORE_NAME) if (Object.prototype.hasOwnProperty.call(STORE_NAME, n) && KEY[n] === key) return STORE_NAME[n];
    return "";
  }

  function $(id) { return document.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function clamp(v, a, b) { v = Number(v); if (!isFinite(v)) v = a; return Math.max(a, Math.min(b, v)); }
  function round(v, d) { var p = Math.pow(10, d == null ? 2 : d); return Math.round(Number(v) * p) / p; }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function shortDate(iso) {
    var s = String(iso || "").slice(0, 10);
    return s ? s.slice(5).replace("-", ".") : "";
  }
  function clockOf(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  /* Store 가 parse → migrate → validate 를 마친 값만 돌려줍니다. */
  function read(key, def) {
    var n = nameOf(key);
    if (!n || !window.Store) return def;
    var v = window.Store.get(n);
    return v && typeof v === "object" ? v : def;
  }
  function write(key, val) {
    var n = nameOf(key);
    if (!n || !window.Store) return false;
    return window.Store.set(n, val);
  }
  function toast(msg) {
    if (window.BS && window.BS.toast) { try { window.BS.toast(msg); return; } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); } }
  }
  function state() { return (window.BS && window.BS.S) || null; }
  function metrics() {
    var S = state();
    return S && S.scan && S.scan.metrics ? S.scan.metrics : null;
  }
  function heightCm() {
    var S = state();
    return S && S.height ? Number(S.height) : 175;
  }

  /* ============================================================
     006 · 032 — 비율 6슬라이더 / 수동 체형 보정
     ============================================================ */
  /* 보정 6부위 목록은 constants.js 한 곳에서 정의합니다(W1: 이름이 두 곳에 적히지 않게). */
  var TUNE_PARTS = (window.BS_CONST && window.BS_CONST.PARAMS && window.BS_CONST.PARAMS.TUNE_PARTS) || [
    { key: "shoulder", label: "어깨", hint: "어깨너비" },
    { key: "chest", label: "가슴", hint: "가슴둘레" },
    { key: "waist", label: "허리", hint: "허리둘레" },
    { key: "hip", label: "골반", hint: "힙둘레" },
    { key: "thigh", label: "허벅지", hint: "허벅지둘레" },
    { key: "calf", label: "종아리", hint: "종아리둘레" }
  ];
  var tune = read(KEY.tune, { v: 1, pct: {}, at: null });
  if (!tune.pct || typeof tune.pct !== "object") tune.pct = {};
  TUNE_PARTS.forEach(function (p) { tune.pct[p.key] = clamp(tune.pct[p.key] || 0, -15, 15); });
  var tuneBase = null, tuneBaseRef = null;

  function pctOf(k) { return clamp(tune.pct[k] || 0, -15, 15); }

  function tuneEstimateCm() {
    var m = metrics();
    if (!m) return null;
    var h = heightCm();
    var w = Number(m.waistFrac) * h;
    return {
      shoulder: Number(m.shoulderFrac) * h,
      chest: Math.PI * w * 1.06,
      waist: Math.PI * w,
      hip: Math.PI * Number(m.hipFrac) * h,
      thigh: Math.PI * w * 0.62,
      calf: Math.PI * w * 0.40
    };
  }

  function resetTuneBase() {
    var m = metrics();
    if (!m) return;
    tuneBase = { shoulderFrac: Number(m.shoulderFrac), waistFrac: Number(m.waistFrac), hipFrac: Number(m.hipFrac) };
    tuneBaseRef = m;
  }

  function applyTune(silent) {
    var m = metrics();
    if (!m) return;
    if (!tuneBase || tuneBaseRef !== m) resetTuneBase();
    if (!tuneBase) return;
    m.shoulderFrac = round(tuneBase.shoulderFrac * (1 + pctOf("shoulder") / 100), 3);
    m.waistFrac = round(tuneBase.waistFrac * (1 + pctOf("waist") / 100), 3);
    m.hipFrac = round(tuneBase.hipFrac * (1 + pctOf("hip") / 100), 3);
    m.swr = round(m.shoulderFrac / m.waistFrac, 2);
    m.shoulderHip = round(m.shoulderFrac / m.hipFrac, 2);
    if (!silent) rerenderBody();
  }

  /* renderBA가 now/goal에 실어 보내는 배율 — 2D·3D가 같은 값을 씁니다.
     이름은 body3d.js(3D)와 맞춘 chestF·thighF·calfF 한 가지입니다.
     v0.7.0까지 avatar.js(2D)가 다른 이름(chestMul…)을 읽어 2D만 보정을 놓쳤으므로,
     숫자 하나에 이름 하나만 쓰는 규칙을 지키고 _scripts/preflight_promote.py 가 대조합니다. */
  function mergeParams(p) {
    if (!p) return p;
    p.chestF = 1 + pctOf("chest") / 100;
    p.thighF = 1 + pctOf("thigh") / 100;
    p.calfF = 1 + pctOf("calf") / 100;
    return p;
  }

  var rerenderRaf = 0;
  function rerenderBody() {
    if (rerenderRaf) return;
    rerenderRaf = requestAnimationFrame(function () {
      rerenderRaf = 0;
      try { if (window.BS && window.BS.renderBA) window.BS.renderBA(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); }
      try { if (window.BS && window.BS.renderBodyStats) window.BS.renderBodyStats(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); }
      try { if (window.BS && window.BS.renderTimeline) window.BS.renderTimeline(false); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); }
      paintTuneValues();
    });
  }

  function paintTuneValues() {
    var est = tuneEstimateCm();
    TUNE_PARTS.forEach(function (p) {
      var r = $("tune_" + p.key);
      var v = $("tuneV_" + p.key);
      if (r && document.activeElement !== r) r.value = String(pctOf(p.key));
      if (v) v.textContent = (pctOf(p.key) > 0 ? "+" : "") + pctOf(p.key) + "%";
      var cm = $("tuneCm_" + p.key);
      if (cm && est && document.activeElement !== cm) cm.value = est[p.key] ? est[p.key].toFixed(1) : "";
      var guide = $("tuneG_" + p.key);
      if (guide && est) guide.textContent = est[p.key] ? "추정 " + est[p.key].toFixed(1) + "cm" : "";
    });
  }

  function tuneCardHTML() {
    var rows = TUNE_PARTS.map(function (p) {
      return '<div class="tune-row"><b>' + p.label + '</b>' +
        '<input type="range" id="tune_' + p.key + '" min="-15" max="15" step="1" value="' + pctOf(p.key) + '" aria-label="' + p.label + ' 비율 미세 조정">' +
        '<span class="tune-val" id="tuneV_' + p.key + '">' + (pctOf(p.key) > 0 ? "+" : "") + pctOf(p.key) + '%</span></div>';
    }).join("");
    var cms = ["shoulder", "waist", "hip"].map(function (k) {
      var p = TUNE_PARTS.filter(function (x) { return x.key === k; })[0];
      return '<div class="tune-cm"><label for="tuneCm_' + k + '">' + p.hint + '</label>' +
        '<input type="number" id="tuneCm_' + k + '" inputmode="decimal" min="0" step="0.1" placeholder="실측 cm">' +
        '<span id="tuneG_' + k + '"></span></div>';
    }).join("");
    return '<div class="card v060-card" id="tuneCard">' +
      '<div class="row between" style="gap:8px">' +
        '<h3 class="card-title" style="margin:0">체형 수동 보정 <span class="badge">6부위</span></h3>' +
        '<button type="button" class="btn btn-outline btn-sm tune-reset" id="btnTuneReset">초기화</button>' +
      '</div>' +
      '<p class="hint" style="margin:6px 0 0">스캔이 실제와 다르게 잡혔거나 옷·자세 때문에 가려졌을 때, 부위별로 <b>±15%</b> 안에서 직접 맞춥니다. 값은 3D 마네킹과 2D 그림에 바로 반영됩니다.</p>' +
      '<div class="tune-list">' + rows + '</div>' +
      '<p class="field-label" style="margin-top:14px">실측값이 있으면 (선택)</p>' +
      cms +
      '<p class="v060-note">실측값은 <b>높이 대비 폭</b>으로 환산해 슬라이더에 반영합니다(둘레는 원으로 근사). 허벅지·종아리는 허리 폭 기준 추정값입니다. 보정값은 이 기기에만 저장됩니다.</p>' +
      '</div>';
  }

  function ensureTuneCard() {
    if ($("tuneCard") || !$("tabBody")) return;
    var host = $("btnRetakeSurvey") ? $("btnRetakeSurvey").closest(".card") : null;
    var card = el("div");
    card.innerHTML = tuneCardHTML();
    var node = card.firstChild;
    if (host && host.parentNode) host.parentNode.insertBefore(node, host);
    else $("tabBody").appendChild(node);

    TUNE_PARTS.forEach(function (p) {
      var r = $("tune_" + p.key);
      if (r) r.addEventListener("input", function () {
        tune.pct[p.key] = clamp(this.value, -15, 15);
        tune.at = new Date().toISOString();
        applyTune();
        write(KEY.tune, tune);
      });
    });
    ["shoulder", "waist", "hip"].forEach(function (k) {
      var inp = $("tuneCm_" + k);
      if (!inp) return;
      inp.addEventListener("change", function () {
        var est = tuneEstimateCm();
        if (!est || !est[k]) return;
        var v = Number(this.value);
        if (!(v > 0)) { paintTuneValues(); return; }
        var pct = round((v / est[k] - 1) * 100, 0);
        pct = clamp(pct, -15, 15);
        tune.pct[k] = pct;
        tune.at = new Date().toISOString();
        applyTune();
        write(KEY.tune, tune);
        var r = $("tune_" + k);
        if (r) r.value = String(pct);
        paintTuneValues();
        toast(pct === clamp(pct, -15, 15) && Math.abs(pct) === 15 ? "실측값이 ±15% 범위를 넘어 최대치로 맞췄습니다." : "실측값을 반영했습니다.");
      });
    });
    var rb = $("btnTuneReset");
    if (rb) rb.addEventListener("click", function () {
      TUNE_PARTS.forEach(function (p) { tune.pct[p.key] = 0; });
      tune.at = new Date().toISOString();
      applyTune();
      write(KEY.tune, tune);
      paintTuneValues();
      toast("수동 보정을 0으로 되돌렸습니다.");
    });
    paintTuneValues();
  }

  /* ============================================================
     132 — 스캔 이력 저장 · 비교
     ============================================================ */
  var scans = read(KEY.scans, { v: 1, items: [] });
  var cmpTouched = false;
  if (!Array.isArray(scans.items)) scans.items = [];

  function metricCopy(m) {
    if (!m) return null;
    return {
      shoulderFrac: round(m.shoulderFrac, 3), waistFrac: round(m.waistFrac, 3), hipFrac: round(m.hipFrac, 3),
      legRatio: round(m.legRatio == null ? 0.5 : m.legRatio, 3), cva: m.cva == null ? null : round(m.cva, 0),
      swr: round(m.swr || (m.shoulderFrac / m.waistFrac), 2),
      shoulderHip: round(m.shoulderHip || (m.shoulderFrac / m.hipFrac), 2)
    };
  }

  function captureScan(label, note, force) {
    var S = state();
    var m = metrics();
    if (!S || !S.scan || !m) return null;
    var at = new Date().toISOString();
    var item = {
      id: "s" + Date.now(),
      at: at,
      date: dayKey(),
      label: label || "스캔",
      mode: S.scan.mode || "scan",
      reliability: S.scan.reliability || "",
      gate: S.scan.gate ? { passed: S.scan.gate.passed || 0, maxErr: S.scan.gate.maxErr || 0 } : null,
      /* v0.9.0 실시간 코치 촬영 메타 — 영상·프레임은 저장하지 않고 수치만 남깁니다. */
      capture: S.scan.capture ? {
        confidence: S.scan.capture.confidence || "",
        reason: S.scan.capture.confidenceReason || "",
        stagesPassed: S.scan.capture.stagesPassed || 0,
        seconds: S.scan.capture.seconds || 0,
        light: S.scan.capture.light == null ? null : S.scan.capture.light,
        passed: !!S.scan.capture.passed
      } : null,
      metrics: metricCopy(m),
      note: note || ""
    };
    /* 20분 안에 같은 날 스캔이 있으면 새로 쌓지 않고 갱신합니다(중복 방지). */
    var last = scans.items[0];
    if (!force && last && Math.abs(new Date(at) - new Date(last.at)) < 20 * 60 * 1000 && last.date === item.date) {
      item.id = last.id;
      scans.items[0] = item;
    } else {
      scans.items.unshift(item);
    }
    if (scans.items.length > 60) scans.items = scans.items.slice(0, 60);
    write(KEY.scans, scans);
    renderScanCard();
    return item;
  }

  function scanCount() { return scans.items.length; }

  function scanOptions(sel, skipId) {
    return scans.items.map(function (it, i) {
      if (skipId && it.id === skipId) return "";
      /* 날짜가 비어 있는 옛 기록·손상 기록 하나로 카드 전체가 깨지지 않게 합니다(W5). */
      var day = String(it.date || (it.at ? String(it.at).slice(0, 10) : "") || "").slice(5);
      return '<option value="' + esc(it.id || ("s" + i)) + '">' + (day || "—") + " " + clockOf(it.at) + " · " + esc(it.label || "스캔") +
        (it.gate ? " (" + it.gate.passed + "/5)" : "") + "</option>";
    }).join("");
  }

  function findScan(id) {
    for (var i = 0; i < scans.items.length; i++) if (scans.items[i].id === id) return scans.items[i];
    return null;
  }

  function deltaRow(label, a, b, invert) {
    if (!a || !b) return "";
    var d = (b - a) / a * 100;
    var cls = Math.abs(d) < 0.05 ? "" : (d > 0 ? (invert ? "down" : "up") : (invert ? "up" : "down"));
    var txt = Math.abs(d) < 0.05 ? "0.0%" : (d > 0 ? "+" : "−") + Math.abs(d).toFixed(1) + "%";
    return '<tr><td>' + label + '</td><td>' + a.toFixed(3) + '</td><td>' + b.toFixed(3) + '</td><td class="' + cls + '">' + txt + '</td></tr>';
  }

  function paintScanCompare() {
    var A = $("scanSelA"), B = $("scanSelB");
    if (!A || !B) return;
    var a = findScan(A.value) || scans.items[1] || scans.items[0];
    var b = findScan(B.value) || scans.items[0];
    if (!a || !b || !window.Avatar) return;
    var figs = [["scanFigA", a], ["scanFigB", b]];
    figs.forEach(function (pair) {
      var svg = $(pair[0]);
      if (!svg) return;
      var m = pair[1].metrics;
      try { window.Avatar.render(svg, { shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac, legRatio: m.legRatio, cva: m.cva || 45 }, null); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); }
    });
    var la = $("scanLabelA"), lb = $("scanLabelB");
    if (la) la.textContent = a.date + " " + clockOf(a.at) + " · " + a.label;
    if (lb) lb.textContent = b.date + " " + clockOf(b.at) + " · " + b.label;
    var tb = $("scanDeltaBody");
    if (tb) {
      tb.innerHTML = [
        deltaRow("어깨 폭", a.metrics.shoulderFrac, b.metrics.shoulderFrac, false),
        deltaRow("허리 폭", a.metrics.waistFrac, b.metrics.waistFrac, true),
        deltaRow("엉덩이 폭", a.metrics.hipFrac, b.metrics.hipFrac, false),
        deltaRow("어깨/허리(SWR)", a.metrics.swr, b.metrics.swr, false)
      ].join("");
    }
  }

  function renderScanCard() {
    var box = $("scanHistList");
    if (!box) return;
    if (!scans.items.length) {
      box.innerHTML = '<div class="v060-empty">아직 저장된 스캔이 없습니다. 위에서 촬영하면 자동으로 쌓입니다.</div>';
    } else {
      box.innerHTML = scans.items.slice(0, 12).map(function (it) {
        return '<div class="scan-item"><div style="min-width:0"><b>' + it.date + ' <span style="font-weight:600;color:#667085">' + clockOf(it.at) + '</span></b> ' +
          '<span class="badge gray">' + esc(it.label) + '</span>' +
          '<small>' + (it.gate && it.gate.passed ? "각도 " + it.gate.passed + "/5 · " : "") + esc(it.reliability || "기록") +
          (it.note ? " · " + esc(it.note) : "") + '</small></div>' +
          '<button type="button" class="btn btn-outline btn-sm" data-scan-del="' + it.id + '">삭제</button></div>';
      }).join("");
    }
    var badge = $("scanCountBadge");
    if (badge) badge.textContent = scans.items.length + "개";
    var sa = $("scanSelA"), sb = $("scanSelB");
    if (sa && sb) {
      var keepA = sa.value, keepB = sb.value;
      var ids = scans.items.map(function (x) { return x.id; });
      sa.innerHTML = scanOptions(sa);
      sb.innerHTML = scanOptions(sb);
      /* 사용자가 직접 고른 적이 없으면 항상 '직전 ↔ 최신'을 보여 줍니다. */
      if (!cmpTouched) {
        sa.value = ids[1] || ids[0] || "";
        sb.value = ids[0] || "";
      } else {
        sa.value = ids.indexOf(keepA) >= 0 ? keepA : (ids[1] || ids[0] || "");
        sb.value = ids.indexOf(keepB) >= 0 ? keepB : (ids[0] || "");
      }
      paintScanCompare();
    }
    var empty = $("scanCmpEmpty");
    if (empty) empty.hidden = scans.items.length >= 1;
    var body = $("scanCmpBody");
    if (body) body.hidden = scans.items.length < 1;
  }

  function scanCardHTML() {
    return '<div class="card v060-card" id="scanHistCard">' +
      '<div class="row between" style="gap:8px">' +
        '<h3 class="card-title" style="margin:0">스캔 이력 · 비교 <span class="badge" id="scanCountBadge">0개</span></h3>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btnScanSave">지금 체형 저장</button>' +
      '</div>' +
      '<p class="hint" style="margin:6px 0 0">촬영한 스캔과 보정한 체형을 날짜별로 저장합니다. 두 시점을 골라 비율 변화를 나란히 비교할 수 있습니다.</p>' +
      '<div class="scan-list" id="scanHistList" aria-label="저장된 스캔 목록"></div>' +
      '<div class="v060-empty" id="scanCmpEmpty">스캔을 한 번 저장하면 비교가 열립니다.</div>' +
      '<div id="scanCmpBody" hidden>' +
        '<div class="scan-sel">' +
          '<div><label for="scanSelA">이전</label><select id="scanSelA"></select></div>' +
          '<div><label for="scanSelB">현재</label><select id="scanSelB"></select></div>' +
        '</div>' +
        '<div class="scan-cmp">' +
          '<div class="scan-fig"><svg id="scanFigA" viewBox="0 0 100 100" role="img" aria-label="이전 스캔 체형"></svg><span id="scanLabelA"></span></div>' +
          '<div class="scan-fig"><svg id="scanFigB" viewBox="0 0 100 100" role="img" aria-label="현재 스캔 체형"></svg><span id="scanLabelB"></span></div>' +
        '</div>' +
        '<table class="scan-delta"><thead><tr><th>항목</th><th>이전</th><th>현재</th><th>변화</th></tr></thead><tbody id="scanDeltaBody"></tbody></table>' +
      '</div>' +
      '<div class="v060-btns">' +
        '<button type="button" class="btn btn-outline btn-sm" id="btnScanExport">이력 JSON 내보내기</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btnScanImport">불러오기</button>' +
        '<input type="file" id="scanImportFile" accept=".json,application/json" hidden>' +
      '</div>' +
      '<p class="v060-note">스캔 이력도 <b>내 기록 백업(JSON)</b>에 함께 담깁니다. 폰을 바꿀 때 이 파일 하나로 옮길 수 있습니다.</p>' +
      '</div>';
  }

  function ensureScanCard() {
    if ($("scanHistCard") || !$("tabBody")) return;
    var card = el("div");
    card.innerHTML = scanCardHTML();
    var node = card.firstChild;
    var anchor = $("injuryCard") || ($("tuneCard") ? $("tuneCard").nextSibling : null);
    var host = $("btnRetakeSurvey") ? $("btnRetakeSurvey").closest(".card") : null;
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(node, anchor);
    else if (host && host.parentNode) host.parentNode.insertBefore(node, host);
    else $("tabBody").appendChild(node);

    var save = $("btnScanSave");
    if (save) save.addEventListener("click", function () {
      if (!metrics()) { toast("먼저 촬영하거나 체형 그림을 골라 주세요."); return; }
      var S = state();
      if (S && S.scan && S.scan.metrics) resetTuneBase();
      applyTune(true);
      var it = captureScan(tunePctTotal() ? "수동 보정" : "저장", tunePctTotal() ? "6부위 보정 반영" : "");
      toast(it ? "스캔 이력에 저장했습니다. 이전 스캔과 비교할 수 있어요." : "저장할 체형 값이 없습니다.");
    });
    var list = $("scanHistList");
    if (list) list.addEventListener("click", function (e) {
      var b = e.target.closest("[data-scan-del]");
      if (!b) return;
      if (!confirm("이 스캔 기록을 이력에서 지울까요? 운동 기록은 그대로 남습니다.")) return;
      scans.items = scans.items.filter(function (x) { return x.id !== b.dataset.scanDel; });
      write(KEY.scans, scans);
      renderScanCard();
      toast("스캔 한 건을 지웠습니다.");
    });
    ["scanSelA", "scanSelB"].forEach(function (id) {
      var s = $(id);
      if (s) s.addEventListener("change", function () { cmpTouched = true; paintScanCompare(); });
    });
    var ex = $("btnScanExport");
    if (ex) ex.addEventListener("click", function () {
      try {
        var blob = new Blob([JSON.stringify(scans, null, 2)], { type: "application/json" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = "체형스캔-스캔이력-" + dayKey() + ".json";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 2500);
        toast("스캔 이력 JSON을 내려받았습니다.");
      } catch (err) { toast("내보내지 못했습니다."); }
    });
    var im = $("btnScanImport");
    if (im) im.addEventListener("click", function () { var f = $("scanImportFile"); if (f) f.click(); });
    var file = $("scanImportFile");
    if (file) file.addEventListener("change", function () {
      var f = this.files && this.files[0];
      if (!f) return;
      var reader = new FileReader();
      var input = this;
      reader.onload = function () {
        var r = importScans(reader.result);
        toast(r.ok ? "스캔 " + r.added + "건을 불러왔습니다." : r.reason);
        renderScanCard();
        input.value = "";
      };
      reader.readAsText(f);
    });
    renderScanCard();
  }

  function tunePctTotal() {
    var s = 0;
    TUNE_PARTS.forEach(function (p) { s += Math.abs(pctOf(p.key)); });
    return s > 0;
  }

  function importScans(text) {
    var incoming;
    try { incoming = JSON.parse(String(text || "")); } catch (e) { return { ok: false, reason: "JSON 파일을 읽지 못했습니다." }; }
    var items = incoming && Array.isArray(incoming.items) ? incoming.items : null;
    if (!items) return { ok: false, reason: "스캔 이력 파일이 아닙니다(items 목록 없음)." };
    var have = {};
    scans.items.forEach(function (x) { have[x.id] = 1; });
    var added = 0;
    items.forEach(function (it) {
      if (!it || !it.metrics) return;
      if (have[it.id]) return;
      have[it.id] = 1;
      scans.items.push(it);
      added++;
    });
    scans.items.sort(function (a, b) { return String(b.at || "").localeCompare(String(a.at || "")); });
    if (scans.items.length > 60) scans.items = scans.items.slice(0, 60);
    write(KEY.scans, scans);
    return { ok: true, added: added };
  }

  /* ============================================================
     009 — 보유 기구 세부 선택 → 루틴 걸러내기
     ============================================================ */
  var GEAR_LABEL = {
    barbell: "바벨", dumbbell: "덤벨", machine: "머신", cable: "케이블",
    bench: "벤치", pullup: "철봉·풀업바", band: "밴드", kettlebell: "케틀벨"
  };
  var GEAR_PRESETS = {
    full: { label: "헬스장 풀세트", items: ["barbell", "dumbbell", "machine", "cable", "bench", "pullup", "band", "kettlebell"] },
    machine: { label: "머신·케이블 위주", items: ["machine", "cable", "bench"] },
    free: { label: "프리웨이트", items: ["barbell", "dumbbell", "bench", "pullup"] },
    home: { label: "홈짐 덤벨·바벨", items: ["dumbbell", "barbell", "bench", "band"] },
    band: { label: "밴드·철봉만", items: ["band", "pullup"] },
    body: { label: "맨몸 전용", items: [] }
  };
  var gear = read(KEY.gear, { v: 1, preset: "", items: [], at: null });
  if (!Array.isArray(gear.items)) gear.items = [];
  gear.items = gear.items.filter(function (k) { return GEAR_LABEL[k]; });

  function gearOf(name) {
    var n = String(name || "");
    var rules = [
      [/바벨|백스쿼트|프론트 스쿼트|데드리프트|벤치프레스|오버헤드 프레스|밀리터리|바벨 로우|랜드마인|파워 클린|스내치|스러스트/, ["barbell"]],
      [/덤벨|고블릿|아놀드|해머 컬|레터럴 레이즈|사이드 레이즈/, ["dumbbell"]],
      [/레그프레스|레그 익스텐션|레그컬|펙덱|체스트 프레스|숄더 프레스|어시스트|스미스|핵 스쿼트|머신/, ["machine"]],
      [/케이블|랫풀다운|페이스 풀|크로스오버/, ["cable"]],
      [/풀업|친업|턱걸이|철봉|매달리기/, ["pullup"]],
      [/케틀벨|스윙/, ["kettlebell"]],
      [/밴드|튜빙/, ["band"]],
      [/벤치 딥스|벤치 푸시업|벤치/, ["bench"]]
    ];
    for (var i = 0; i < rules.length; i++) if (rules[i][0].test(n)) return rules[i][1];
    return [];
  }

  function gearAllowed(name) {
    if (!gear.items.length && !gear.preset) return true;      /* 아직 안 고름 → 제한 없음 */
    var req = gearOf(name);
    for (var i = 0; i < req.length; i++) if (gear.items.indexOf(req[i]) < 0) return false;
    return true;
  }

  var SITE_CAT = {
    chest: ["가슴"], lat: ["등"], back: ["등"], shoulder: ["어깨"], lowTrap: ["어깨", "등"],
    thigh: ["하체"], glute: ["둔근", "하체"], ham: ["햄스트링", "하체"], core: ["코어"],
    cardio: ["유산소"], mobility: ["가동성"], biceps: ["팔"], triceps: ["팔"]
  };
  var BODY_ALT = {
    chest: "맨몸 푸시업", lat: "맨몸 로우(수건)", back: "맨몸 로우(수건)", shoulder: "맨몸 Y-레이즈",
    thigh: "맨몸 스쿼트", glute: "맨몸 힙 브리지", ham: "맨몸 루마니안 힌지", core: "플랭크",
    cardio: "제자리 걷기", mobility: "고관절 스트레칭", biceps: "맨몸 컬(등척성)", triceps: "벤치 딥스"
  };

  function findGearAlt(item, used) {
    var db = (window.Exercises && window.Exercises.list) ? window.Exercises.list() : [];
    var cats = SITE_CAT[item.site] || [];
    var env = item.env || "home";
    for (var i = 0; i < db.length; i++) {
      var ex = db[i];
      if (!ex || used[ex.name]) continue;
      if ((ex.env || []).indexOf(env) < 0) continue;
      if (cats.length && cats.indexOf(ex.cat) < 0) continue;
      if (!gearAllowed(ex.name)) continue;
      return ex.name;
    }
    return null;
  }

  var gearSwapCount = 0, gearNoted = false;

  function filterGear(q) {
    gearSwapCount = 0;
    if (!q || !Array.isArray(q.daily)) return q;
    if (!gear.items.length && !gear.preset) return q;
    var used = {};
    q.daily.forEach(function (g) {
      (g.items || []).forEach(function (it) { if (it && it.name) used[it.name] = 1; });
    });
    q.daily.forEach(function (g) {
      if (g.key !== "main") return;
      g.items = g.items.map(function (it) {
        if (!it || !it.name || gearAllowed(it.name)) return it;
        var alt = findGearAlt(it, used);
        if (!alt) {
          var b = BODY_ALT[it.site];
          if (!b) return it;
          alt = b;
        }
        used[alt] = 1;
        gearSwapCount++;
        var out = {};
        Object.keys(it).forEach(function (k) { out[k] = it[k]; });
        out.name = alt;
        out.load = null;
        out.gearSwap = true;
        out.detail = (it.reps || String(it.detail || "").split(" · ")[0]) + " · 보유 기구에 맞춘 대체";
        out.reps = it.reps || "";
        return out;
      });
    });
    window.__V060_GEAR_SWAPS = gearSwapCount;
    return q;
  }

  function gearFieldHTML() {
    var presets = Object.keys(GEAR_PRESETS).map(function (k) {
      return '<button type="button" class="chip' + (gear.preset === k ? " active" : "") + '" data-gear-preset="' + k + '" aria-pressed="' + (gear.preset === k ? "true" : "false") + '">' + GEAR_PRESETS[k].label + '</button>';
    }).join("");
    var items = Object.keys(GEAR_LABEL).map(function (k) {
      var on = gear.items.indexOf(k) >= 0;
      return '<button type="button" class="chip' + (on ? " on active" : "") + '" data-gear-item="' + k + '" aria-pressed="' + (on ? "true" : "false") + '">' + GEAR_LABEL[k] + '</button>';
    }).join("");
    return '<div class="field gear-field" id="gearField" style="margin-top:16px">' +
      '<span class="field-label">보유 기구 <span class="badge gray" style="font-weight:700">세부</span></span>' +
      '<p class="hint" style="margin:8px 0 0">고른 기구에 없는 동작은 같은 부위의 다른 동작으로 바꿔 루틴을 짭니다.</p>' +
      '<div class="chips gear-presets" id="gearPresets" role="group" aria-label="기구 환경 빠른 선택">' + presets + '</div>' +
      '<div class="chips gear-items" id="gearItems" role="group" aria-label="보유 기구">' + items + '</div>' +
      '<p class="hint" id="gearHint">아직 고르지 않아 모든 동작을 씁니다.</p>' +
      '</div>';
  }

  function gearHintText() {
    if (!gear.items.length && !gear.preset) return "아직 고르지 않아 모든 동작을 씁니다.";
    var names = gear.items.map(function (k) { return GEAR_LABEL[k]; });
    if (!names.length) return "맨몸 동작만 씁니다 — 바벨·덤벨·머신 동작은 같은 부위 맨몸으로 바뀝니다.";
    return "사용 기구: " + names.join(" · ") + " — 없는 기구가 필요한 동작은 대체됩니다.";
  }

  function paintGear() {
    var box = $("gearItems");
    if (box) qsa("[data-gear-item]", box).forEach(function (b) {
      var on = gear.items.indexOf(b.dataset.gearItem) >= 0;
      b.classList.toggle("on", on); b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var pre = $("gearPresets");
    if (pre) qsa("[data-gear-preset]", pre).forEach(function (b) {
      var on = gear.preset === b.dataset.gearPreset;
      b.classList.toggle("active", on); b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var hint = $("gearHint");
    if (hint) hint.textContent = gearHintText();
  }

  function saveGear() {
    gear.at = new Date().toISOString();
    write(KEY.gear, gear);
    paintGear();
    if (window.BS && window.BS.renderQuests) { try { window.BS.renderQuests(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); } }
  }

  function ensureGearField() {
    if ($("gearField") || !$("envChips")) return;
    var field = $("envChips").closest(".field");
    if (!field) return;
    var wrap = el("div");
    wrap.innerHTML = gearFieldHTML();
    field.parentNode.insertBefore(wrap.firstChild, field.nextSibling);
    var pre = $("gearPresets");
    if (pre) pre.addEventListener("click", function (e) {
      var b = e.target.closest("[data-gear-preset]"); if (!b) return;
      var k = b.dataset.gearPreset;
      gear.preset = k;
      gear.items = GEAR_PRESETS[k].items.slice();
      saveGear();
      toast("보유 기구 — " + GEAR_PRESETS[k].label + "(으)로 맞췄습니다.");
    });
    var items = $("gearItems");
    if (items) items.addEventListener("click", function (e) {
      var b = e.target.closest("[data-gear-item]"); if (!b) return;
      var k = b.dataset.gearItem, i = gear.items.indexOf(k);
      if (i >= 0) gear.items.splice(i, 1); else gear.items.push(k);
      gear.preset = "";
      saveGear();
    });
    paintGear();
  }

  function syncGearVisibility() {
    var f = $("gearField");
    if (!f) return;
    var envs = qsa("#envChips .chip.active").map(function (b) { return b.dataset.val; });
    var need = envs.indexOf("home") >= 0 || envs.indexOf("gym") >= 0 || envs.length === 0;
    f.hidden = !need;
  }

  /* ============================================================
     071 — 슈퍼세트
     ============================================================ */
  var ss = read(KEY.ss, { v: 1, on: false });
  var ANTAG = {
    chest: ["lat", "back", "lowTrap"],
    lat: ["chest"], back: ["chest"], lowTrap: ["chest"],
    shoulder: ["lat", "back"],
    thigh: ["ham", "glute"], glute: ["thigh"], ham: ["thigh"],
    biceps: ["triceps"], triceps: ["biceps"]
  };

  function siteOf(name, li) {
    if (li && li.dataset && li.dataset.site) return li.dataset.site;
    var S = state();
    var list = (S && S.customMain) || [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].name === name) return list[i].site;
    return "";
  }

  function ssBarHTML() {
    return '<div class="ss-bar" id="ssBar">' +
      '<label class="switch mini-switch" aria-label="슈퍼세트 켜기"><input type="checkbox" id="ssToggle"' + (ss.on ? " checked" : "") + '><span></span></label>' +
      '<div style="min-width:0"><b>슈퍼세트 <span class="badge gray">상급·시간 단축</span></b>' +
      '<p>길항근 2종목(예: 가슴+등)을 A→B로 이어서 합니다. A 뒤 15초만 쉬고 B, B 뒤 60초 쉽니다.</p>' +
      '<p id="ssState" class="tiny"></p></div></div>';
  }

  function ensureSSBar() {
    var list = $("dailyList");
    if (!list || $("ssBar")) return;
    var wrap = el("div");
    wrap.innerHTML = ssBarHTML();
    list.parentNode.insertBefore(wrap.firstChild, list);
    var t = $("ssToggle");
    if (t) t.addEventListener("change", function () {
      ss.on = !!this.checked;
      write(KEY.ss, ss);
      decorateSS();
      paintSSState();
      toast(ss.on ? "슈퍼세트 켜짐 — 길항근 두 종목을 A→B로 묶었습니다." : "슈퍼세트 꺼짐 — 원래 순서로 돌아갑니다.");
    });
    paintSSState();
  }

  function paintSSState() {
    var box = $("ssState");
    if (!box) return;
    if (!ss.on) { box.textContent = ""; return; }
    var n = qsa("#dailyList li[data-ss-pair]").length;
    box.textContent = n ? "묶인 종목 " + n + "개 · " + (n / 2) + "쌍" : "지금 루틴에는 길항근 짝이 없습니다(부위가 겹치지 않을 때).";
  }

  function decorateSS() {
    var host = $("dailyList");
    if (!host) return;
    qsa(".ss-head", host).forEach(function (n) { n.remove(); });
    qsa("li[data-ss-pair]", host).forEach(function (li) {
      li.classList.remove("ss-a", "ss-b", "ss-next");
      li.removeAttribute("data-ss-pair");
      li.removeAttribute("data-ss-part");
      qsa(".ss-tag", li).forEach(function (t) { t.remove(); });
    });
    if (!ss.on) { paintSSState(); return; }
    var lis = qsa("li[data-main]", host);
    var pairNo = 0;
    for (var i = 0; i < lis.length - 1; i++) {
      var a = lis[i], b = lis[i + 1];
      if (a.dataset.ssPair || b.dataset.ssPair) continue;
      var sa = siteOf(a.dataset.ex || "", a), sb = siteOf(b.dataset.ex || "", b);
      if (!sa || !sb || !ANTAG[sa] || ANTAG[sa].indexOf(sb) < 0) continue;
      pairNo++;
      var head = el("div", "ss-head");
      head.innerHTML = '<span aria-hidden="true">🔗</span>SS' + pairNo + " · " + esc(a.dataset.ex || "") + " + " + esc(b.dataset.ex || "") +
        '<span class="ss-done" data-ss-done="' + pairNo + '">0/0</span>';
      a.parentNode.insertBefore(head, a);
      [[a, "A"], [b, "B"]].forEach(function (pair) {
        var li = pair[0];
        li.setAttribute("data-ss-pair", String(pairNo));
        li.setAttribute("data-ss-part", pair[1]);
        li.classList.add(pair[1] === "A" ? "ss-a" : "ss-b");
        var top = li.querySelector(".q-top");
        if (top && !top.querySelector(".ss-tag")) {
          var tag = el("span", "ss-tag", "SS" + pairNo + "-" + pair[1]);
          top.insertBefore(tag, top.children[1] || null);
        }
      });
    }
    paintSSDone();
    paintSSState();
  }

  function paintSSDone() {
    qsa("#dailyList li[data-ss-pair]").forEach(function (li) {
      var no = li.dataset.ssPair;
      var part = li.dataset.ssPart;
      if (part !== "A") return;
      var aCount = li.querySelector(".set-count");
      var b = qsa('#dailyList li[data-ss-pair="' + no + '"][data-ss-part="B"]')[0];
      var bCount = b ? b.querySelector(".set-count") : null;
      var done = $('ssDone' + no) || qsa('[data-ss-done="' + no + '"]', $("dailyList"))[0];
      if (done) done.textContent = (aCount ? aCount.textContent : "0/0") + " · " + (bCount ? bCount.textContent : "0/0");
    });
  }

  function bindSS() {
    var list = $("dailyList");
    if (!list || list.dataset.boundSS) return;
    list.dataset.boundSS = "1";
    list.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-set], [data-sl-done]");
      if (!btn) return;
      var li = btn.closest("li[data-ss-pair]");
      if (!li) return;
      var no = li.dataset.ssPair, part = li.dataset.ssPart;
      setTimeout(function () {
        var on = btn.hasAttribute("data-set")
          ? (btn.classList.contains("on") || btn.getAttribute("aria-pressed") === "true")
          : (btn.getAttribute("aria-pressed") === "true" || !!(btn.closest(".sl-row") && btn.closest(".sl-row").classList.contains("done")));
        if (!on) return;
        if (part === "A") {
          var b = qsa('#dailyList li[data-ss-pair="' + no + '"][data-ss-part="B"]')[0];
          if (b) {
            qsa("#dailyList li.ss-next").forEach(function (n) { n.classList.remove("ss-next"); });
            b.classList.add("ss-next");
            try { b.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (err) { console.warn("[v060] 선택 기능 실패", err && err.message); }
          }
          if (window.BS && window.BS.startRest) { try { window.BS.startRest(15); } catch (err) { console.warn("[v060] 선택 기능 실패", err && err.message); } }
          toast("SS" + no + " — 15초 뒤 파트너 B 세트를 이어서 하세요.");
        } else {
          qsa("#dailyList li.ss-next").forEach(function (n) { n.classList.remove("ss-next"); });
          if (window.BS && window.BS.startRest) { try { window.BS.startRest(60); } catch (err) { console.warn("[v060] 선택 기능 실패", err && err.message); } }
          toast("SS" + no + " 한 바퀴 완료 — 60초 전체 휴식.");
        }
        paintSSDone();
      }, 80);
    });
  }

  /* ============================================================
     008 — 부상 이력(조심 부위) 누적 저장
     ============================================================ */
  var inj = read(KEY.injury, { v: 1, active: {}, items: [], at: null });
  if (!inj.active || typeof inj.active !== "object") inj.active = {};
  if (!Array.isArray(inj.items)) inj.items = [];
  var JOINT_LABEL = { shoulder: "어깨", knee: "무릎", waist: "허리" };
  var JOINT_BAN = {
    shoulder: "고중량 밀기·당기기, 뒤로 젖히는 풀다운",
    knee: "깊은 스쿼트·점프 착지·레그 익스텐션 고중량",
    waist: "바벨 데드리프트·힌지 고중량·회전 부하"
  };

  function injCardHTML() {
    var active = Object.keys(inj.active).filter(function (k) { return inj.active[k] && JOINT_LABEL[k]; });
    var chips = Object.keys(JOINT_LABEL).map(function (k) {
      var on = active.indexOf(k) >= 0;
      return '<button type="button" class="chip' + (on ? " on active" : "") + '" data-inj="' + k + '" aria-pressed="' + (on ? "true" : "false") + '">' + JOINT_LABEL[k] + '</button>';
    }).join("");
    var list = inj.items.slice(0, 6).map(function (it) {
      return '<div><b>' + (JOINT_LABEL[it.site] || it.site) + '</b><span>' + shortDate(it.at) + ' 기록</span></div>';
    }).join("");
    var ban = active.length ? active.map(function (k) { return JOINT_LABEL[k] + " — " + JOINT_BAN[k]; }).join("<br>") : "저장된 조심 부위가 없습니다. 오늘 루틴에서 부위를 고르면 자동으로 기록됩니다.";
    return '<div class="card v060-card" id="injuryCard">' +
      '<div class="row between" style="gap:8px">' +
        '<h3 class="card-title" style="margin:0">부상 이력 · 조심 부위 <span class="badge gray" id="injBadge">' + active.length + '곳</span></h3>' +
      '</div>' +
      '<p class="hint" style="margin:6px 0 0">한 번 고른 조심 부위는 다음 날에도 남아 루틴에서 위험 동작을 대체합니다. 나으면 여기서 해제하세요.</p>' +
      '<div class="inj-chips" id="injChips">' + chips + '</div>' +
      '<div class="inj-list" id="injList">' + (list || '<div class="v060-empty">아직 기록이 없습니다.</div>') + '</div>' +
      '<p class="inj-ban" id="injBan">' + ban + '</p>' +
      '</div>';
  }

  function paintInjury() {
    var active = Object.keys(inj.active).filter(function (k) { return inj.active[k] && JOINT_LABEL[k]; });
    qsa("#injChips [data-inj]").forEach(function (b) {
      var on = active.indexOf(b.dataset.inj) >= 0;
      b.classList.toggle("on", on); b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var badge = $("injBadge");
    if (badge) badge.textContent = active.length + "곳";
    var list = $("injList");
    if (list) {
      list.innerHTML = inj.items.slice(0, 6).map(function (it) {
        return '<div><b>' + (JOINT_LABEL[it.site] || it.site) + '</b><span>' + shortDate(it.at) + ' 기록</span></div>';
      }).join("") || '<div class="v060-empty">아직 기록이 없습니다.</div>';
    }
    var ban = $("injBan");
    if (ban) ban.innerHTML = active.length
      ? active.map(function (k) { return JOINT_LABEL[k] + " — " + JOINT_BAN[k]; }).join("<br>")
      : "저장된 조심 부위가 없습니다. 오늘 루틴에서 부위를 고르면 자동으로 기록됩니다.";
  }

  function ensureInjuryCard() {
    if ($("injuryCard") || !$("tabBody")) return;
    var card = el("div");
    card.innerHTML = injCardHTML();
    var node = card.firstChild;
    var host = $("btnRetakeSurvey") ? $("btnRetakeSurvey").closest(".card") : null;
    if (host && host.parentNode) host.parentNode.insertBefore(node, host);
    else $("tabBody").appendChild(node);
    var chips = $("injChips");
    if (chips) chips.addEventListener("click", function (e) {
      var b = e.target.closest("[data-inj]"); if (!b) return;
      toggleInjury(b.dataset.inj);
    });
    paintInjury();
  }

  function toggleInjury(site) {
    var S = state();
    if (!JOINT_LABEL[site]) return;
    var on = !inj.active[site];
    inj.active[site] = on;
    if (on) inj.items.unshift({ site: site, at: new Date().toISOString() });
    if (inj.items.length > 30) inj.items = inj.items.slice(0, 30);
    inj.at = new Date().toISOString();
    write(KEY.injury, inj);
    if (S) {
      var list = (S.joints || []).filter(function (j) { return j !== site; });
      if (on) list.push(site);
      S.joints = list;
      if (window.BS && window.BS.renderQuests) { try { window.BS.renderQuests(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); } }
      if (window.BS && window.BS.renderToday) { try { window.BS.renderToday(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); } }
    }
    paintInjury();
    toast(on ? JOINT_LABEL[site] + " 조심으로 저장했습니다. 다음에도 루틴에서 대체합니다." : JOINT_LABEL[site] + " 조심을 해제했습니다.");
  }

  function syncInjuryFromChips() {
    var S = state();
    if (!S) return;
    var cur = S.joints || [];
    var changed = false;
    Object.keys(JOINT_LABEL).forEach(function (k) {
      var on = cur.indexOf(k) >= 0;
      if (on && !inj.active[k]) { inj.active[k] = true; inj.items.unshift({ site: k, at: new Date().toISOString() }); changed = true; }
      if (!on && inj.active[k]) { inj.active[k] = false; changed = true; }
    });
    if (changed) {
      inj.at = new Date().toISOString();
      if (inj.items.length > 30) inj.items = inj.items.slice(0, 30);
      write(KEY.injury, inj);
      paintInjury();
    }
  }

  function restoreInjury() {
    var S = state();
    if (!S) return;
    var active = Object.keys(inj.active).filter(function (k) { return inj.active[k] && JOINT_LABEL[k]; });
    if (!active.length) return;
    var cur = S.joints || [];
    var add = active.filter(function (k) { return cur.indexOf(k) < 0; });
    if (!add.length) return;
    S.joints = cur.concat(add);
    try { if (window.BS && window.BS.renderQuests) window.BS.renderQuests(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); }
    try { if (window.BS && window.BS.renderToday) window.BS.renderToday(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); }
  }

  /* ============================================================
     076 — 내 루틴 여러 개 저장(최대 10)
     ============================================================ */
  var routines = read(KEY.routines, { v: 1, items: [], at: null });
  if (!Array.isArray(routines.items)) routines.items = [];
  var ROUTINE_MAX = 10;

  function routineRowsNow() {
    var S = state();
    var rows = (S && S.custom && Array.isArray(S.custom.rows)) ? S.custom.rows : [];
    return rows.map(function (r) {
      return { name: String((r && r.name) || "").trim(), sets: String((r && r.sets) || "").trim() };
    }).filter(function (r) { return r.name; });
  }

  function paintRoutines() {
    var box = $("routineList");
    if (!box) return;
    if (!routines.items.length) {
      box.innerHTML = '<div class="v060-empty">저장한 루틴이 없습니다. 지금 루틴에 이름을 붙여 저장해 두면 다음에 한 번에 불러옵니다.</div>';
    } else {
      box.innerHTML = routines.items.map(function (it) {
        return '<div class="routine-row"><div style="min-width:0"><b>' + esc(it.name) + '</b>' +
          '<small>' + it.rows.length + '종목 · ' + shortDate(it.at) + '</small></div>' +
          '<span class="routine-btns"><button type="button" class="btn btn-outline btn-sm" data-routine-load="' + it.id + '">불러오기</button>' +
          '<button type="button" class="btn btn-outline btn-sm" data-routine-del="' + it.id + '">삭제</button></span></div>';
      }).join("");
    }
    var cnt = $("routineCount");
    if (cnt) cnt.textContent = routines.items.length + "/" + ROUTINE_MAX;
  }

  function saveRoutine() {
    var rows = routineRowsNow();
    if (!rows.length) { toast("운동 이름을 먼저 넣어 주세요."); return; }
    var input = $("routineName");
    var name = String((input && input.value) || "").trim();
    var n = routines.items.length;
    if (!name) name = "내 루틴 " + (n + 1);
    var exist = null;
    routines.items.forEach(function (it) { if (it.name === name) exist = it; });
    var item = { id: exist ? exist.id : "r" + Date.now(), name: name, rows: rows, at: new Date().toISOString() };
    if (exist) {
      exist.rows = rows; exist.at = item.at;
      toast("'" + name + "' 루틴을 새 내용으로 바꿨습니다.");
    } else {
      if (routines.items.length >= ROUTINE_MAX) { toast("루틴은 최대 " + ROUTINE_MAX + "개까지 저장할 수 있습니다. 하나를 지우고 다시 저장해 주세요."); return; }
      routines.items.unshift(item);
      toast("'" + name + "' 루틴을 저장했습니다(" + routines.items.length + "/" + ROUTINE_MAX + ").");
    }
    routines.at = item.at;
    write(KEY.routines, routines);
    if (input) input.value = "";
    paintRoutines();
  }

  function loadRoutine(id) {
    var S = state();
    var it = null;
    routines.items.forEach(function (x) { if (x.id === id) it = x; });
    if (!S || !it) return;
    S.custom.rows = it.rows.map(function (r) { return { name: r.name, sets: r.sets || "" }; });
    S.custom.started = false;
    S.custom.done = false;
    S.custom.review = null;
    if (window.BS && window.BS.renderCustom) { try { window.BS.renderCustom(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); } }
    toast("'" + it.name + "' 루틴을 불러왔습니다. 오늘 기록에 그대로 씁니다.");
  }

  function delRoutine(id) {
    var it = null;
    routines.items.forEach(function (x) { if (x.id === id) it = x; });
    if (!it) return;
    if (!confirm("'" + it.name + "' 루틴을 지울까요? 저장한 기록은 그대로 남습니다.")) return;
    routines.items = routines.items.filter(function (x) { return x.id !== id; });
    routines.at = new Date().toISOString();
    write(KEY.routines, routines);
    paintRoutines();
    toast("루틴을 지웠습니다.");
  }

  function ensureRoutineCard() {
    var rowsBox = $("customRows");
    if (!rowsBox || $("routineBox")) return;
    var box = el("div", "routine-box");
    box.id = "routineBox";
    box.innerHTML = '<div class="row between" style="gap:8px;margin-top:14px">' +
        '<span class="field-label" style="margin:0">내 루틴 저장 <span class="badge gray" id="routineCount">0/' + ROUTINE_MAX + '</span></span>' +
      '</div>' +
      '<div class="routine-save"><input type="text" id="routineName" placeholder="루틴 이름 (예: 월요일 상체)" maxlength="24">' +
      '<button type="button" class="btn btn-outline btn-sm" id="btnRoutineSave">저장</button></div>' +
      '<div id="routineList" class="routine-list"></div>' +
      '<p class="v060-note">최대 ' + ROUTINE_MAX + '개까지 이 기기에 저장합니다. 저장한 루틴은 [불러오기]로 오늘 기록에 바로 씁니다.</p>';
    rowsBox.parentNode.insertBefore(box, rowsBox.nextSibling);
    var sb = $("btnRoutineSave");
    if (sb) sb.addEventListener("click", saveRoutine);
    var name = $("routineName");
    if (name) name.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      saveRoutine();
    });
    var list = $("routineList");
    if (list) list.addEventListener("click", function (e) {
      var l = e.target.closest("[data-routine-load]");
      if (l) { loadRoutine(l.dataset.routineLoad); return; }
      var d = e.target.closest("[data-routine-del]");
      if (d) delRoutine(d.dataset.routineDel);
    });
    paintRoutines();
  }

  /* ============================================================
     129 — 운동별 히스토리
     ============================================================ */
  function historyOf(name) {
    var out = [];
    try {
      if (window.Log) {
        var st = window.Log.exState(name);
        if (st && Array.isArray(st.history)) {
          out = st.history.map(function (h) {
            return { date: h.date, sets: h.sets || [], volume: h.volume || 0, e1rm: h.e1rm || 0 };
          });
        }
        if (!out.length) {
          (window.Log.allSessions() || []).forEach(function (day) {
            var e = day && day.exercises ? day.exercises[name] : null;
            if (!e) return;
            var sets = (e.sets || []).filter(function (s) { return s && s.done !== false && Number(s.reps) > 0; });
            if (!sets.length) return;
            out.push({ date: day.date, sets: sets, volume: e.volume || 0, e1rm: e.e1rm || 0 });
          });
        }
      }
    } catch (e) { out = []; }
    return out.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  }

  function setsText(sets) {
    var map = {};
    (sets || []).forEach(function (s) {
      var k = s.kg + "kg×" + s.reps;
      map[k] = (map[k] || 0) + 1;
    });
    return Object.keys(map).map(function (k) { return k + (map[k] > 1 ? " ×" + map[k] : ""); }).join(", ") || "—";
  }

  function sparkline(points, w, h) {
    if (!points.length) return "";
    var min = Math.min.apply(null, points), max = Math.max.apply(null, points);
    var span = max - min || 1;
    var stepX = points.length > 1 ? (w - 16) / (points.length - 1) : 0;
    var d = points.map(function (v, i) {
      var x = 8 + i * stepX;
      var y = h - 14 - ((v - min) / span) * (h - 30);
      return (i ? "L" : "M") + x.toFixed(1) + " " + y.toFixed(1);
    }).join(" ");
    var dots = points.map(function (v, i) {
      var x = 8 + i * stepX;
      var y = h - 14 - ((v - min) / span) * (h - 30);
      return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2.4" fill="#0f766e"/>';
    }).join("");
    return '<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="추정 1RM 추이">' +
      '<path d="' + d + '" fill="none" stroke="#0f766e" stroke-width="2" stroke-linecap="round"/>' + dots +
      '<text x="8" y="' + (h - 2) + '" font-size="9" fill="#94a3b8">' + min.toFixed(1) + "kg</text>" +
      '<text x="' + (w - 8) + '" y="' + (h - 2) + '" font-size="9" fill="#94a3b8" text-anchor="end">' + max.toFixed(1) + "kg</text></svg>";
  }

  function openHistory(name) {
    var list = historyOf(name);
    var recent = list.slice(-8).reverse();
    var st = null;
    try { st = window.Log ? window.Log.exState(name) : null; } catch (e) { st = null; }
    var last = list[list.length - 1];
    var chart = sparkline(list.slice(-8).map(function (h) { return Number(h.e1rm) || 0; }), 300, 96);
    var rows = recent.length ? recent.map(function (h) {
      return '<tr><td>' + shortDate(h.date) + '</td><td>' + esc(setsText(h.sets)) + '</td><td>' +
        Math.round(h.volume || 0) + '</td><td>' + (h.e1rm ? Number(h.e1rm).toFixed(1) : "—") + '</td></tr>';
    }).join("") : '<tr><td colspan="4" style="text-align:center;color:#94a3b8">아직 기록이 없습니다. 이 종목을 저장하면 여기에 쌓입니다.</td></tr>';
    var overlay = el("div", "exh-overlay");
    overlay.id = "exHistModal";
    overlay.innerHTML = '<div class="exh-card" role="dialog" aria-modal="true" aria-label="' + esc(name) + ' 히스토리">' +
      '<div class="exh-top"><h3>' + esc(name) + '</h3><span class="badge gray">' + list.length + '회</span>' +
      '<button type="button" class="exh-close" id="exhClose">닫기</button></div>' +
      '<div class="exh-stat">' +
        '<div><span>최근 무게</span><b>' + (st && st.lastKg ? st.lastKg + "kg" : last && last.sets[0] ? last.sets[0].kg + "kg" : "—") + '</b></div>' +
        '<div><span>최고 무게</span><b>' + (st && st.prKg ? st.prKg + "kg" : "—") + '</b></div>' +
        '<div><span>추정 1RM</span><b>' + (st && st.e1rm ? Number(st.e1rm).toFixed(1) + "kg" : "—") + '</b></div>' +
        '<div><span>최근</span><b>' + (st && st.lastDate ? shortDate(st.lastDate) : "—") + '</b></div>' +
      '</div>' +
      (chart ? '<div class="exh-chart">' + chart + '</div>' : "") +
      '<table class="exh-table"><thead><tr><th>날짜</th><th>세트</th><th>볼륨</th><th>1RM</th></tr></thead><tbody id="exHistRows">' + rows + '</tbody></table>' +
      '<p class="v060-note">추정 1RM은 Epley(무게 × (1 + 횟수/30)) 값입니다. 10회 이하에서 오차가 작습니다.</p>' +
      '</div>';
    document.body.appendChild(overlay);
    function close() {
      overlay.remove();
      document.removeEventListener("keydown", onKey);
    }
    function onKey(e) { if (e.key === "Escape") close(); }
    document.addEventListener("keydown", onKey);
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay || e.target.closest("#exhClose")) close();
    });
  }

  function decorateHistButtons() {
    qsa("#dailyList li[data-main]").forEach(function (li) {
      if (li.querySelector(".ex-hist")) return;
      var top = li.querySelector(".q-top");
      if (!top) return;
      var name = li.dataset.ex;
      if (!name) return;
      var b = el("button", "ex-hist", "기록");
      b.type = "button";
      b.setAttribute("data-hist", name);
      b.setAttribute("aria-label", name + " 히스토리 보기");
      top.appendChild(b);
    });
  }

  /* ============================================================
     005 — 촬영 실패 원인별 해법 카드
     ============================================================ */
  var CAUSE = {
    angle: {
      icon: "🔄", title: "회전이 너무 빠르거나 정지가 짧았어요",
      why: "각도가 목표(정면 0° · 45° · 측면 90° · 후면 180°)에서 12° 넘게 벗어났습니다.",
      fix: ["정면·측면에서 2초 이상 완전히 멈춰 주세요.", "4초에 90° 정도로 천천히 돌아 주세요.", "영상은 한 바퀴(2바퀴 권장)로 다시 찍어 주세요."]
    },
    occl: {
      icon: "🙈", title: "몸의 핵심 부위가 가려졌어요",
      why: "어깨·골반·무릎이 옷이나 팔에 가려 비율 계산이 어려웠습니다.",
      fix: ["팔을 몸에서 10~15° 벌려 주세요.", "헐렁한 옷 대신 몸선이 보이는 옷으로 찍어 주세요.", "그림자·가구가 몸을 가리지 않게 해 주세요."]
    },
    frame: {
      icon: "🖼️", title: "전신이 화면에 다 들어오지 않았어요",
      why: "머리나 발끝이 잘렸거나, 인물이 화면의 60%보다 작게 잡혔습니다.",
      fix: ["폰을 배꼽 높이에 두고 1.8~2.2m 뒤에서 찍어 주세요.", "머리 위 여백 10~15% + 발끝까지 담아 주세요.", "줌·초광각 대신 후면 1x 카메라를 써 주세요."]
    },
    miss: {
      icon: "📐", title: "빠진 각도가 있어요",
      why: "사진에 그 각도가 없거나, 영상에서 그 방향이 나오지 않았습니다.",
      fix: ["정면 · 좌 45° · 좌 90° · 후면 · 우 45° 순서로 찍어 주세요.", "사진은 5장을 같은 자리에서 찍으면 가장 정확합니다.", "빠진 각도는 아래 [다시 찍기]로 추가할 수 있습니다."]
    },
    light: {
      icon: "💡", title: "조명이 어둡거나 역광이에요",
      why: "실루엣 대비가 낮아 몸의 경계를 읽기 어려웠습니다.",
      fix: ["창가나 밝은 벽 앞에서 찍어 주세요.", "등 뒤 조명(역광)을 피하고 빛이 정면에서 오게 해 주세요.", "플래시·HDR은 끄고 AE/AF를 고정해 주세요."]
    },
    engine: {
      icon: "⚙️", title: "포즈 엔진을 불러오지 못했어요",
      why: "네트워크 또는 기기 성능 때문에 온디바이스 분석 엔진이 뜨지 않았습니다.",
      fix: ["Wi-Fi에서 한 번 더 시도해 주세요(처음 9MB 내려받음).", "다른 브라우저(Chrome·Safari 최신)로 열어 주세요.", "지금 결과로도 화면은 이어서 볼 수 있습니다."]
    }
  };

  function causeFromPick(p) {
    if (!p) return "frame";
    var why = String(p.why || "");
    if (why.indexOf("각도") >= 0) return "angle";
    if (why.indexOf("가려") >= 0) return "occl";
    if (why.indexOf("전신") >= 0) return "frame";
    if (why.indexOf("사진 없음") >= 0 || why.indexOf("각도 사진") >= 0) return "miss";
    return "frame";
  }

  function failureCardHTML(res, failed) {
    if (!res || res.mode === "demo") return "";
    if (failed || res.mode === "fallback") {
      var c = CAUSE.engine;
      return '<div class="fix-card" id="scanFixCard"><h3 class="card-title" style="margin:0">다시 찍는 방법</h3>' +
        causeHTML(c, 1) +
        '<div class="v060-btns"><button type="button" class="btn btn-primary btn-sm" id="fixRetry">다시 찍기</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="fixSkip">지금 결과로 계속</button></div></div>';
    }
    var passed = (res.gate && res.gate.passed) || 0;
    var hasMetrics = !!res.metrics;
    if (passed >= 5 && hasMetrics && !failed) {
      return '<div class="fix-ok" id="scanFixCard">✅ <b>5각도 확보</b> — 이 스캔은 이력에 저장되었습니다. 체형 탭에서 이전 스캔과 비교해 보세요.</div>';
    }
    var counts = {};
    (res.picks || []).forEach(function (p) {
      if (p.ok) return;
      var k = causeFromPick(p);
      counts[k] = counts[k] || { n: 0, labels: [] };
      counts[k].n++;
      if (p.label) counts[k].labels.push(p.label);
    });
    if (!hasMetrics) counts.frame = counts.frame || { n: 0, labels: [] };
    var keys = Object.keys(counts);
    if (!keys.length) keys = ["frame"];
    var cards = keys.map(function (k) {
      var c = CAUSE[k] || CAUSE.frame;
      var info = counts[k] || { n: 0, labels: [] };
      return causeHTML(c, info.n, info.labels);
    }).join("");
    return '<div class="fix-card" id="scanFixCard">' +
      '<h3 class="card-title" style="margin:0">촬영을 더 잘하려면 <span class="badge warn">' + passed + '/5 각도</span></h3>' +
      '<p class="hint" style="margin:6px 0 0">원인별로 무엇을 바꾸면 되는지 정리했습니다. 지금 결과로도 추천·체형 화면은 이어서 볼 수 있습니다.</p>' +
      cards +
      '<div class="v060-btns">' +
        '<button type="button" class="btn btn-primary btn-sm" id="fixRetry">다시 찍기</button>' +
        (hasMetrics ? '<button type="button" class="btn btn-outline btn-sm" id="fixSkip">건너뛰고 계속</button>' : '<button type="button" class="btn btn-outline btn-sm" id="fixShape">그림으로 고르기</button>') +
        '<button type="button" class="btn btn-outline btn-sm" id="fixLive">실시간 코치로 찍기</button>' +
      '</div></div>';
  }

  function causeHTML(c, n, labels) {
    return '<div class="fix-cause"><h4><span aria-hidden="true">' + c.icon + '</span>' + esc(c.title) +
      (n > 1 ? ' <span class="fix-tag">' + n + '곳</span>' : "") + '</h4>' +
      (labels && labels.length ? '<p>해당 각도: ' + esc(labels.join(", ")) + '</p>' : '<p>' + esc(c.why) + '</p>') +
      '<ul>' + c.fix.map(function (f) { return "<li>" + esc(f) + "</li>"; }).join("") + '</ul></div>';
  }

  function renderFailure(res, failed) {
    var host = $("gateCard");
    if (!host) return;
    var old = $("scanFixCard");
    if (old) old.remove();
    var html = failureCardHTML(res, failed);
    if (!html) return;
    var wrap = el("div");
    wrap.innerHTML = html;
    host.appendChild(wrap.firstChild);
    var r = $("fixRetry"), s = $("fixSkip"), sh = $("fixShape"), lv = $("fixLive");
    if (r) r.addEventListener("click", function () { goOnb(2); });
    if (s) s.addEventListener("click", function () { goOnb(3); });
    if (sh) sh.addEventListener("click", function () { goOnb(2); setTimeout(function () { var b = $("btnSkipScan"); if (b) b.click(); }, 80); });
    if (lv) lv.addEventListener("click", function () {
      goOnb(2);
      setTimeout(function () {
        if (window.LiveCoach) { try { window.LiveCoach.open(); } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); } }
      }, 120);
    });
  }

  function goOnb(n) {
    if (window.BS && window.BS.goOnb) { try { window.BS.goOnb(n); return; } catch (e) { console.warn("[v060] 선택 기능 실패", e && e.message); } }
  }

  function onScan(res, failed) {
    var m = metrics();
    if (m) { tuneBaseRef = null; resetTuneBase(); }
    if (res && res.metrics && (res.mode === "video" || res.mode === "photos" || res.mode === "mediapipe")) {
      captureScan("촬영 스캔", res.gate ? res.gate.passed + "/5 각도" : "");
    }
    renderFailure(res, failed);
  }

  /* ============================================================
     초기화 · 관찰
     ============================================================ */
  function onBodyTab() {
    ensureTuneCard();
    ensureScanCard();
    ensureInjuryCard();
    if (metrics()) { applyTune(true); paintTuneValues(); }
    renderScanCard();
    paintInjury();
  }

  function onTodayTab() {
    ensureSSBar();
    bindSS();
    decorateSS();
    decorateHistButtons();
    applyGearNote();
  }

  function applyGearNote() {
    var list = $("dailyList");
    if (!list) return;
    var old = $("gearLine");
    var n = window.__V060_GEAR_SWAPS || 0;
    if (!gear.items.length && !gear.preset) { if (old) old.remove(); return; }
    if (!old) {
      old = el("p", "gear-line");
      old.id = "gearLine";
      list.parentNode.insertBefore(old, list);
    }
    old.innerHTML = "🧰 <b>보유 기구</b> " + esc(gearHintText()) + (n ? " · 이번 루틴 " + n + "종목을 대체했습니다." : "");
  }

  var mo = null;
  function watchList() {
    var list = $("dailyList");
    if (!list || mo) return;
    var timer = 0;
    mo = new MutationObserver(function () {
      if (timer) return;
      timer = setTimeout(function () {
        timer = 0;
        decorateSS();
        decorateHistButtons();
        applyGearNote();
      }, 60);
    });
    mo.observe(list, { childList: true, subtree: false });
  }

  function boot() {
    ensureGearField();
    ensureTuneCard();
    ensureScanCard();
    ensureInjuryCard();
    ensureLiveButton();
    ensureRoutineCard();
    if (metrics()) { applyTune(true); }
    restoreInjury();
    onBodyTab();
    watchList();
    syncGearVisibility();

    document.addEventListener("click", function (e) {
      var tab = e.target.closest("[data-tab]");
      if (!tab) return;
      var name = tab.dataset.tab;
      setTimeout(function () {
        if (name === "body") onBodyTab();
        if (name === "today") onTodayTab();
        if (name === "record") ensureRoutineCard();
      }, 80);
    });

    var envs = $("envChips");
    if (envs) envs.addEventListener("click", function () { setTimeout(syncGearVisibility, 30); });

    var joints = $("jointChips");
    if (joints) joints.addEventListener("click", function () { setTimeout(syncInjuryFromChips, 40); });

    var list = $("dailyList");
    if (list) {
      list.addEventListener("click", function (e) {
        var h = e.target.closest("[data-hist]");
        if (!h) return;
        e.preventDefault();
        openHistory(h.dataset.hist);
      });
    }
    if (document.body.dataset.v060Boot !== "1") document.body.dataset.v060Boot = "1";
  }

  function ensureLiveButton() {
    if ($("btnLiveCoach") || !$("mediaInput")) return;
    var card = $("mediaInput").closest(".card");
    if (!card) return;
    var row = el("div", "btn-row");
    row.style.marginTop = "10px";
    var b = el("button", "btn btn-outline", "🎥 실시간 촬영 코치");
    b.type = "button";
    b.id = "btnLiveCoach";
    row.appendChild(b);
    var status = $("fileStatus");
    if (status && status.parentNode === card) card.insertBefore(row, status);
    else card.appendChild(row);
    b.addEventListener("click", function () {
      if (!window.LiveCoach) { toast("이 화면에서는 실시간 코치를 열 수 없습니다."); return; }
      try { window.LiveCoach.open(); } catch (e) { toast("카메라를 열지 못했습니다 — 사진 촬영으로 진행해 주세요."); }
    });
  }

  window.V060 = {
    onScan: onScan,
    onEnterMain: function () {
      restoreInjury();
      if (metrics()) applyTune(true);
    },
    filterGear: filterGear,
    mergeParams: mergeParams,
    tuneValues: function () { return tune.pct; },
    applyTune: applyTune,
    paintTune: paintTuneValues,
    scans: {
      capture: captureScan,
      count: scanCount,
      list: function () { return scans.items.slice(); },
      exportData: function () { return { v: 1, items: scans.items.slice() }; },
      importData: importScans,
      render: renderScanCard
    },
    gear: { state: function () { return gear; }, allowed: gearAllowed, of: gearOf },
    routines: { list: function () { return routines.items.slice(); }, save: saveRoutine, load: loadRoutine },
    injury: { state: function () { return inj; }, toggle: toggleInjury },
    superset: { on: function () { return ss.on; } },
    openHistory: openHistory,
    failure: renderFailure
  };
  window.BS_V060 = window.V060;

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
