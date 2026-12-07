/* ============================================================
   PREVIEW UI — v0.5.0 검증용 화면 장치 (preview/ 전용 · 승격 시 제외)
   · 상단 `PREVIEW 검증용` 배지
   · 저장소 격리 안내 + preview 데이터만 초기화
   · [온보딩 처음부터 테스트] — 기록은 백업·유지하고 Step 1부터 다시
   · 3D 체형·수영/러닝·원판 카드는 feature-ui.js(운영 공용)가 담당합니다.
   ============================================================ */
(function () {
  "use strict";

  var ONB_KEY = "fitplace.bodyscan.onboard.v2";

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

  /* ---------- 3. 온보딩 처음부터 테스트 ---------- */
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
    addOnbTestButtons();
    document.addEventListener("click", function (e) {
      if (e.target.closest("[data-tab]")) setTimeout(addOnbTestButtons, 70);
    });
    console.log("[preview] v0.5.0 검증 모드 · 저장소 접두사 preview.");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
