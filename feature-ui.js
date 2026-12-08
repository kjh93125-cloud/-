/* ============================================================
   기능 카드 삽입 — v0.5.0 (운영 승격 대상)
   · 체형 탭: 3D 체형 마네킹 카드
   · 기록 탭: 수영·러닝 기록 카드, 원판 계산기 카드, 바벨 줄 원판 한 줄
   · v0.4.0까지는 preview-ui.js(검증 전용)가 이 일을 했기 때문에
     승격하면 카드가 사라지는 문제가 있었습니다. v0.5.0에서 이 파일로 옮겼습니다.
   · preview/ 와 운영 루트 어디에서든 상대 경로로 동작합니다.
   ============================================================ */
(function () {
  "use strict";

  /* 키 이름은 constants.js/state.js 한 곳에서만 정합니다(W1). */
  var BAR_KEY = (window.Store ? window.Store.key("BAR") : "fitplace.bodyscan.bar");

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }

  /* ---------- 3D 체형 카드 ---------- */
  function addBody3DCard() {
    var compare = $("bodyCompare");
    if (!compare || $("body3dCard")) return;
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
      '<p class="b3d-note tiny">2D 영상·사진에서 추정한 비율로 만든 미리보기입니다. 실제 치수와 다를 수 있어 추세 참고용으로만 봐 주세요.</p>';
    compare.parentNode.insertBefore(card, compare.nextSibling);
  }

  /* ---------- 수영 · 러닝 카드 ---------- */
  function addEnduranceCard() {
    var custom = $("customCard");
    if (!custom || $("enduranceCard")) return;
    var card = el("div", "card");
    card.id = "enduranceCard";
    if (custom.parentNode) custom.parentNode.insertBefore(card, custom);
    if (window.Endurance) window.Endurance.render();
  }

  /* ---------- 원판 계산기 ---------- */
  function barKg() {
    var v = parseFloat(window.Store ? window.Store.get("BAR") : "20");
    return v === 15 || v === 10 ? v : 20;
  }
  function setBarKg(v) {
    if (window.Store) window.Store.set("BAR", String(v));
  }

  function addPlateCard() {
    var list = $("dailyList");
    if (!list || $("plateCard")) return;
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

  /* ---------- 바벨 운동 줄에 원판 한 줄 ---------- */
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

  function boot() {
    addBody3DCard();
    addEnduranceCard();
    addPlateCard();
    watchPlates();
    document.addEventListener("click", function (e) {
      if (!e.target.closest("[data-tab]")) return;
      setTimeout(function () {
        addBody3DCard();
        addEnduranceCard();
        addPlateCard();
        schedulePlates();
      }, 60);
    });
  }

  window.FeatureUI = { boot: boot, addBody3DCard: addBody3DCard, addEnduranceCard: addEnduranceCard, addPlateCard: addPlateCard };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
