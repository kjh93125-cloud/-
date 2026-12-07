/* ============================================================
   PREVIEW UI — v0.4.0 검증용 화면 장치 (preview/ 전용)
   · 상단 `PREVIEW 검증용` 배지
   · 3D 체형 카드 · 수영/러닝 카드 · 원판 계산기 카드 삽입
   · 바벨 운동마다 "한쪽 원판 조합" 한 줄 자동 표시
   · [온보딩 처음부터 테스트] — 기록은 백업·유지하고 Step 1부터 다시
   · preview 저장소만 초기화 (운영 기록은 건드리지 않음)
   운영 승격 시 이 파일은 배포되지 않습니다.
   ============================================================ */
(function () {
  "use strict";

  var ONB_KEY = "fitplace.bodyscan.onboard.v2";
  var BAR_KEY = "fitplace.bodyscan.bar";

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  /* ---------- 1. 배지 ---------- */
  function addBadge() {
    var brand = document.querySelector(".topbar .brand");
    if (!brand || brand.querySelector(".preview-badge")) return;
    var b = el("span", "preview-badge", "PREVIEW 검증용");
    b.style.marginLeft = "6px";
    brand.appendChild(b);
  }

  /* ---------- 2. 안내 + preview 저장소 도구 ---------- */
  function rawKeys() {
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf("preview.") !== 0) out.push(k);
      }
    } catch (e) { /* 무시 */ }
    return out;
  }

  function addPreviewNote() {
    var att = $("attCard");
    if (!att || document.getElementById("previewNote")) return;
    var opCount = rawKeys().length;
    var note = el("div", "preview-note");
    note.id = "previewNote";
    note.innerHTML =
      '<span aria-hidden="true">🧪</span><span><b>PREVIEW 검증용 화면입니다.</b> 여기서 남기는 기록은 ' +
      '<code>preview.</code> 저장소에 따로 쌓여 <b>운영 앱의 실제 기록(' + opCount + '개 키)을 건드리지 않습니다.</b><br>' +
      '검증이 끝나면 이 화면의 데이터만 지우면 됩니다.</span>' +
      '<div class="preview-tools"><button type="button" class="btn btn-outline btn-sm" id="btnPrevWipe">preview 데이터만 초기화</button></div>';
    att.parentNode.insertBefore(note, att);
    $("btnPrevWipe").addEventListener("click", function () {
      if (!confirm("preview 화면에서 만든 기록만 지웁니다. 운영 앱 기록은 그대로 남습니다. 계속할까요?")) return;
      try {
        var drop = [];
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf("preview.") === 0) drop.push(k);
        }
        drop.forEach(function (k) { localStorage.removeItem(k); });
      } catch (e) { /* 무시 */ }
      location.reload();
    });
  }

  /* ---------- 3. 3D 체형 카드 ---------- */
  function addBody3DCard() {
    var compare = $("bodyCompare");
    if (!compare || document.getElementById("body3dCard")) return;
    var card = el("div", "card b3d-card");
    card.id = "body3dCard";
    card.innerHTML =
      '<div class="row between" style="gap:8px">' +
        '<h3 class="card-title" style="margin:0">3D 체형 마네킹 <span class="badge">실시간</span></h3>' +
        '<span class="badge gray">비율 미리보기</span>' +
      '</div>' +
      '<p class="hint">실제 인체 메시(MakeHuman CC0 · 13,572정점)에 내 비율을 입혀 돌려 봅니다. ' +
      '위 시점(4주~1년)을 바꾸면 겹친 목표 체형이 함께 변합니다.</p>' +
      '<div id="body3dStage" class="b3d-stage"></div>' +
      '<p class="b3d-legend"><i class="lg-now"></i>지금(Before, 반투명) <i class="lg-goal"></i>목표(After, 솔리드)</p>' +
      '<p class="tiny" style="margin:6px 0 0">스캔이 아닌 비율 미리보기입니다. 실제 치수와 다를 수 있어요.</p>';
    compare.parentNode.insertBefore(card, compare.nextSibling);
  }

  /* ---------- 4. 수영 · 러닝 카드 ---------- */
  function addEnduranceCard() {
    var custom = $("customCard");
    if (!custom || document.getElementById("enduranceCard")) return;
    var card = el("div", "card");
    card.id = "enduranceCard";
    if (custom.parentNode) custom.parentNode.insertBefore(card, custom);
    if (window.Endurance) window.Endurance.render();
  }

  /* ---------- 5. 원판 계산기 카드 ---------- */
  function barKg() {
    try {
      var v = parseFloat(localStorage.getItem(BAR_KEY));
      return v === 15 || v === 10 ? v : 20;
    } catch (e) { return 20; }
  }
  function setBarKg(v) {
    try { localStorage.setItem(BAR_KEY, String(v)); } catch (e) { /* 무시 */ }
  }

  function addPlateCard() {
    var list = $("dailyList");
    if (!list || document.getElementById("plateCard")) return;
    var host = list.closest(".card");
    if (!host) return;
    var card = el("div", "card");
    card.id = "plateCard";
    card.innerHTML =
      '<div class="row between" style="gap:8px">' +
        '<h3 class="card-title" style="margin:0">원판 계산기 <span class="badge gray" id="plateBarBadge">20kg 봉</span></h3>' +
        '<span class="badge">헬스장</span>' +
      '</div>' +
      '<p class="hint">기구 앞에서 총 무게를 넣으면 <b>한쪽 원판 조합</b>을 바로 알려 드립니다. 바벨 운동 줄에도 자동으로 표시됩니다.</p>' +
      '<div class="plate-calc">' +
        '<div class="grid2">' +
          '<div class="field"><label for="plateTotal">총 무게 (kg)</label>' +
            '<input id="plateTotal" type="number" inputmode="decimal" min="0" step="2.5" value="60"></div>' +
          '<div class="field"><label for="plateBar">빈 봉</label>' +
            '<select id="plateBar"><option value="20">20kg</option><option value="15">15kg</option><option value="10">10kg</option></select></div>' +
        '</div>' +
        '<div class="plate-out" id="plateOut"></div>' +
      '</div>';
    host.parentNode.insertBefore(card, host.nextSibling);
    var sel = $("plateBar");
    sel.value = String(barKg());
    $("plateTotal").addEventListener("input", paintPlate);
    sel.addEventListener("change", function () {
      setBarKg(Number(sel.value));
      paintPlate();
      decoratePlates(true);
    });
    paintPlate();
  }

  function paintPlate() {
    var out = $("plateOut");
    if (!out || !window.Plates) return;
    var total = Number($("plateTotal").value);
    var bar = Number($("plateBar").value) || 20;
    var r = window.Plates.solve(total, bar);
    if ($("plateBarBadge")) $("plateBarBadge").textContent = bar + "kg 봉";
    if (!r.ok && !r.plates.length) {
      out.innerHTML = '<b>—</b> ' + r.note;
      return;
    }
    var pills = r.plates.map(function (p) {
      return '<span class="plate-pill">' + p.kg + 'kg' + (p.n > 1 ? ' ×' + p.n : '') + '</span>';
    }).join("");
    out.innerHTML =
      '<b>한쪽 ' + window.Plates.text(total, bar) + '</b><br>' +
      (pills || '<span class="plate-pill">원판 없음</span>') +
      '<br>실제 총 무게 <b>' + r.made + 'kg</b>' + (r.note ? ' · ' + r.note : '');
  }

  /* ---------- 6. 바벨 운동 줄에 원판 한 줄 ---------- */
  function decoratePlates(force) {
    if (!window.Plates) return;
    var bar = barKg();
    var items = document.querySelectorAll('#dailyList li[data-wt-kind="barbell"]');
    Array.prototype.forEach.call(items, function (li) {
      var kg = Number(li.dataset.wtKg);
      if (!(kg > 0)) return;
      var line = li.querySelector(".plate-line");
      if (!line) {
        line = el("div", "plate-line");
        var row = li.querySelector(".wt-row");
        if (row && row.parentNode) row.parentNode.insertBefore(line, row.nextSibling);
        else li.appendChild(line);
      }
      var r = window.Plates.solve(kg, bar);
      var txt = r.plates.length
        ? r.platesAgg || ("원판(한쪽) <b>" + window.Plates.text(kg, bar) + "</b> · 총 " + r.made + "kg")
        : "빈 봉만 (" + bar + "kg)";
      if (force || line.dataset.txt !== txt) {
        line.innerHTML = '<span aria-hidden="true">🏋️</span>' + txt +
          (r.note ? ' <span style="color:#b54708">· ' + r.note + '</span>' : '');
        line.dataset.txt = txt;
      }
    });
  }

  var plateRaf = 0;
  function schedulePlates() {
    if (plateRaf) return;
    plateRaf = requestAnimationFrame(function () {
      plateRaf = 0;
      decoratePlates(false);
    });
  }

  function watchPlates() {
    var list = $("dailyList");
    if (!list) return;
    var mo = new MutationObserver(function (recs) {
      var relevant = recs.some(function (r) {
        var t = r.target;
        if (t && t.closest && t.closest(".plate-line")) return false;
        return true;
      });
      if (relevant) schedulePlates();
    });
    mo.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-wt-kg"] });
    schedulePlates();
  }

  /* ---------- 7. 온보딩 처음부터 테스트 ---------- */
  function backupNow() {
    try {
      if (!window.Progress) return false;
      var txt = window.Progress.backupText();
      if (window.Log) {
        try {
          var o = JSON.parse(txt);
          o.log = window.Log.exportData();
          if (window.Endurance) o.endurance = window.Endurance.exportData();
          txt = JSON.stringify(o, null, 2);
        } catch (e) { /* v1만 담아도 진행 */ }
      }
      var blob = new Blob([txt], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "체형스캔-preview백업-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (e) { return false; }
  }

  function addOnbTestButtons() {
    var targets = [];
    var retake = $("btnRetakeSurvey");
    if (retake) targets.push(retake.closest(".card"));
    var att = $("attCard");
    if (att) targets.push(att);
    targets.forEach(function (card) {
      if (!card || card.querySelector("[data-onbtest]")) return;
      var row = el("div", "preview-tools");
      var b = el("button", "btn btn-outline btn-sm");
      b.type = "button";
      b.dataset.onbtest = "1";
      b.textContent = "온보딩 처음부터 테스트";
      b.addEventListener("click", function () {
        if (!confirm("지금 기록을 JSON으로 먼저 백업하고, 온보딩 1단계부터 다시 밟아 봅니다.\n운동 기록·무게는 그대로 남습니다. 계속할까요?")) return;
        var ok = backupNow();
        b.disabled = true;
        b.textContent = ok ? "백업 저장됨 · 다시 시작합니다" : "다시 시작합니다";
        setTimeout(function () {
          try { localStorage.removeItem(ONB_KEY); } catch (e) { /* 무시 */ }
          location.reload();
        }, ok ? 900 : 300);
      });
      row.appendChild(b);
      card.appendChild(row);
    });
  }

  /* ---------- 실행 ---------- */
  function boot() {
    addBadge();
    addPreviewNote();
    addBody3DCard();
    addEnduranceCard();
    addPlateCard();
    watchPlates();
    addOnbTestButtons();

    /* 탭 이동 후 동적 카드가 다시 그려질 때 보강 */
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-tab]")) setTimeout(function () {
        addEnduranceCard();
        addPlateCard();
        schedulePlates();
      }, 60);
    });

    console.log("[preview] v0.4.0 검증 모드 · 저장소 접두사 preview.");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
