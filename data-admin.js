/* ============================================================
   데이터 관리 · 개인정보 · 오프라인 PWA — v0.5.0 S7
   · 기록 탭에 [데이터 관리] 카드: 저장 현황 · 백업 · 완전 삭제(2단계 확인)
   · 체형 탭에 측정 오차 안내(2D 영상·사진 추정치)를 붙입니다.
   · 서비스워커(sw.js) 등록과 앱 캐시 갱신을 담당합니다.
   · preview/ 에서는 scope.js가 모든 키에 preview. 접두사를 붙이므로
     여기서 지우는 데이터도 preview 저장소에만 해당합니다.
   ============================================================ */
(function () {
  "use strict";

  /* 키 이름은 state.js(KEYS)에서만 가져옵니다(W1). */
  var BACKUP_AT = (window.Store ? window.Store.key("BACKUP_AT") : "fitplace.bodyscan.backup.at");
  var PREFIX = "fitplace.bodyscan.";
  var swState = { text: "확인 중…", ready: false };

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function daysBetween(a, b) {
    var A = String(a).split("-"), B = String(b).split("-");
    var da = new Date(Number(A[0]), Number(A[1]) - 1, Number(A[2]));
    var db = new Date(Number(B[0]), Number(B[1]) - 1, Number(B[2]));
    return Math.round((db - da) / 86400000);
  }
  function num(v) { return Number(v || 0).toLocaleString("ko-KR"); }

  /* 실제 저장소 키 목록(미리보기 접두사 포함) — state.js 가 한 곳에서 계산합니다. */
  function allKeys() {
    if (window.Store) return window.Store.listStored();
    return [];
  }

  function bytesOf(keys) {
    var total = 0;
    keys.forEach(function (k) { total += (k.length + String(readRawKey(k) || "").length) * 2; });
    return total;
  }

  /* Store 에 등록된 이름이면 getRaw, 아니면(손상 보존 키 등) 직접 읽습니다. */
  function readRawKey(fullKey) {
    var ls;
    try { ls = window.localStorage; } catch (e) { console.warn("[data-admin] 저장소 접근 실패", e && e.message); return ""; }
    try { return ls.getItem(fullKey) || ""; } catch (e) { console.warn("[data-admin] 키 읽기 실패", fullKey, e && e.message); return ""; }
  }

  function stats() {
    var sets = 0, days = 0, end = 0, exNames = {};
    try {
      if (window.Log) {
        var d = window.Log.read();
        days = Object.keys(d.sessions || {}).length;
        Object.keys(d.sessions || {}).forEach(function (k) {
          var day = d.sessions[k];
          Object.keys((day && day.exercises) || {}).forEach(function (n) {
            exNames[n] = 1;
            (day.exercises[n].sets || []).forEach(function (s) {
              if (s && s.done !== false && Number(s.reps) > 0) sets++;
            });
          });
        });
      }
      if (window.Endurance) end = ((window.Endurance.exportData() || {}).items || []).length;
    } catch (e) { console.warn("[data-admin] 선택 기능 실패", e && e.message); }
    var keys = allKeys();
    return {
      days: days, sets: sets, exercises: Object.keys(exNames).length,
      endurance: end, keys: keys.length, bytes: bytesOf(keys)
    };
  }

  function lastBackup() {
    return window.Store ? (window.Store.get("BACKUP_AT") || "") : "";
  }
  /* 실제 백업 파일이 만들어진 뒤(app.js 의 bs:backup-saved)에만 호출됩니다. */
  function markBackup() {
    if (!window.Store) return false;
    var ok = window.Store.set("BACKUP_AT", new Date().toISOString());
    paintStats();
    return ok;
  }

  /* ---------- 카드 ---------- */
  function ensureCard() {
    if ($("dataCard")) return;
    var tab = $("tabRecord");
    if (!tab) return;
    var card = el("div", "card");
    card.id = "dataCard";
    card.innerHTML =
      '<div class="row between" style="gap:8px">' +
        '<h3 class="card-title" style="margin:0">데이터 관리 · 개인정보</h3>' +
        '<span class="badge gray" id="dataVer">—</span>' +
      '</div>' +
      '<p class="hint">운동 기록은 서버가 아니라 <b>이 폰의 브라우저</b>에만 저장됩니다. 폰을 바꾸거나 브라우저 데이터를 지우면 사라지므로, 가끔 백업해 주세요.</p>' +
      '<div class="data-stats" id="dataStats"></div>' +
      '<p class="tiny" id="dataBackupAt"></p>' +
      '<div class="row data-actions" style="gap:8px;flex-wrap:wrap;margin-top:10px">' +
        '<button type="button" class="btn btn-outline btn-sm" id="btnBackup2">기록 전체 백업</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btnRestore2">불러오기</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="btnRefreshApp">앱 캐시 갱신</button>' +
      '</div>' +
      '<p class="tiny" id="swState" style="margin-top:8px">오프라인 준비 상태 확인 중…</p>' +
      '<div class="wipe-box">' +
        '<button type="button" class="btn btn-outline btn-sm danger" id="btnWipeStart">모든 데이터 완전 삭제</button>' +
        '<div id="wipeStep1" hidden>' +
          '<div class="notice warn" style="margin-top:10px"><span aria-hidden="true">⚠️</span><span>' +
            '이 기기의 <b>운동 기록·프로필·수영/러닝 기록·무게·교체 설정</b>이 모두 지워집니다. 되돌릴 수 없습니다.<br>' +
            '먼저 <b>백업</b>을 받아 두는 것을 권합니다.</span></div>' +
          '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:10px">' +
            '<button type="button" class="btn btn-outline btn-sm" id="btnWipeBackup">백업 먼저 받기</button>' +
            '<button type="button" class="btn btn-dark btn-sm" id="btnWipeNext">계속 — 마지막 확인</button>' +
          '</div>' +
        '</div>' +
        '<div id="wipeStep2" hidden>' +
          '<p class="field-label" style="margin-top:12px">확인을 위해 아래에 <b>삭제</b>를 입력하세요.</p>' +
          '<input type="text" id="wipeWord" autocomplete="off" placeholder="삭제" aria-label="삭제 확인 입력" style="max-width:160px">' +
          '<div class="row" style="gap:8px;margin-top:10px">' +
            '<button type="button" class="btn btn-outline btn-sm danger" id="btnWipeGo" disabled>영구 삭제</button>' +
            '<button type="button" class="btn btn-outline btn-sm" id="btnWipeCancel">취소</button>' +
          '</div>' +
        '</div>' +
        '<p class="tiny" id="wipeMsg" style="margin:8px 0 0"></p>' +
      '</div>' +
      '<details class="acc" style="margin-top:14px">' +
        '<summary>개인정보 처리 요약 <span class="acc-ic" aria-hidden="true">▾</span></summary>' +
        '<div class="acc-body">' +
          '<ul class="privacy-list">' +
            '<li><b>영상·사진</b> — 기기 안에서만 분석합니다. 원본을 서버로 보내지 않습니다(포즈 분석 모델 파일만 내려받습니다).</li>' +
            '<li><b>운동·체형 기록</b> — 이 브라우저(localStorage)에만 저장하며 계정·클라우드로 보내지 않습니다.</li>' +
            '<li><b>백업 파일</b> — [백업]을 누를 때만 이 기기에서 JSON 파일을 만듭니다.</li>' +
            '<li><b>후기</b> — [바로 보내기]를 누를 때만 마스터님 후기함으로 전송합니다.</li>' +
            '<li><b>얼굴 사진(선택)</b> — 켜면 기기 메모리에서 그림에만 쓰고 저장하지 않습니다.</li>' +
            '<li><b>보관 기간</b> — 세트 기록 400일, 운동별 히스토리 최근 24회만 남기고 오래된 기록은 자동 정리합니다.</li>' +
            '<li><b>삭제</b> — [모든 데이터 완전 삭제]로 이 기기의 기록을 즉시 지울 수 있습니다.</li>' +
          '</ul>' +
          '<p class="tiny">체형 수치는 2D 영상·사진에서 추정한 비율로, 의료적 검사가 아닙니다.</p>' +
        '</div>' +
      '</details>';
    tab.appendChild(card);
    bind();
    paint();
  }

  function paintStats() {
    var box = $("dataStats");
    if (!box) return;
    var s = stats();
    box.innerHTML = [
      ["기록한 날", s.days + "일"],
      ["세트", num(s.sets) + "개"],
      ["종목", s.exercises + "종"],
      ["수영·러닝", s.endurance + "건"],
      /*@v060*/["스캔", (window.V060 ? window.V060.scans.count() : 0) + "건"],
      ["저장 용량", (s.bytes / 1024).toFixed(1) + "KB"]
    ].map(function (c) {
      return '<div class="data-stat"><span>' + c[0] + '</span><b>' + c[1] + '</b></div>';
    }).join("");
    var at = lastBackup();
    var line = $("dataBackupAt");
    if (line) {
      if (!at) {
        line.textContent = s.days ? "아직 백업한 적이 없습니다. 기록이 쌓였으니 한 번 백업해 두세요." : "기록이 쌓이면 백업을 권해 드립니다.";
        line.className = s.days ? "tiny data-warn" : "tiny";
      } else {
        var d = new Date(at);
        var days = Math.floor((Date.now() - d.getTime()) / 86400000);
        line.textContent = "마지막 백업: " + dayKey(d) + " (" + (days === 0 ? "오늘" : days + "일 전") + ")" +
          (days >= 30 ? " — 30일이 넘었습니다. 다시 백업해 주세요." : "");
        line.className = days >= 30 ? "tiny data-warn" : "tiny";
      }
    }
  }

  function paintVer() {
    var v = (window.APP_CONFIG && window.APP_CONFIG.version) || "0.5.0";
    if ($("dataVer")) $("dataVer").textContent = v;
  }

  function paintSw() {
    var box = $("swState");
    if (!box) return;
    if (!("serviceWorker" in navigator)) {
      box.textContent = "이 브라우저는 오프라인 저장(서비스워커)을 지원하지 않습니다. 온라인에서만 사용할 수 있습니다.";
      return;
    }
    if (location.protocol === "file:") {
      box.textContent = "로컬 파일(file://)로 열어 오프라인 캐시는 동작하지 않습니다. 웹 주소로 열면 자동 준비됩니다.";
      return;
    }
    box.textContent = swState.text;
    box.className = "tiny" + (swState.ready ? " data-ok" : "");
  }

  function paint() {
    paintVer();
    paintStats();
    paintSw();
  }

  /* ---------- 삭제 ---------- */
  function resetWipeUI() {
    if ($("wipeStep1")) $("wipeStep1").hidden = true;
    if ($("wipeStep2")) $("wipeStep2").hidden = true;
    if ($("wipeWord")) $("wipeWord").value = "";
    if ($("btnWipeGo")) $("btnWipeGo").disabled = true;
    if ($("wipeMsg")) $("wipeMsg").textContent = "";
  }

  function wipeAll() {
    if (window.Store) {
      var r = window.Store.resetAll();
      return { removed: r.removed, keys: r.keys, left: r.left, failed: [] };
    }
    return { removed: 0, keys: 0, left: allKeys(), failed: [] };
  }

  function bind() {
    if ($("btnBackup2")) {
      $("btnBackup2").addEventListener("click", function () {
        /* 실제 백업은 기록 카드의 기존 버튼이 수행합니다(중복 구현 방지).
           "마지막 백업" 시각은 bs:backup-saved 이벤트에서만 갱신합니다(#095). */
        var b = $("btnBackup");
        if (b) b.click();
      });
    }
    if ($("btnRestore2")) {
      $("btnRestore2").addEventListener("click", function () {
        var r = $("btnRestore");
        if (r) r.click();
      });
    }
    if ($("btnWipeStart")) {
      $("btnWipeStart").addEventListener("click", function () {
        resetWipeUI();
        $("wipeStep1").hidden = false;
        $("wipeStep1").scrollIntoView({ block: "nearest", behavior: "smooth" });
      });
    }
    if ($("btnWipeBackup")) {
      $("btnWipeBackup").addEventListener("click", function () {
        var b = $("btnBackup");
        if (b) b.click();
        if ($("wipeMsg")) $("wipeMsg").textContent = "백업 파일을 내려받았습니다. 계속하려면 [계속 — 마지막 확인]을 누르세요.";
      });
    }
    if ($("btnWipeNext")) {
      $("btnWipeNext").addEventListener("click", function () {
        $("wipeStep1").hidden = true;
        $("wipeStep2").hidden = false;
        if ($("wipeMsg")) $("wipeMsg").textContent = "";
        if ($("wipeWord")) $("wipeWord").focus();
      });
    }
    if ($("wipeWord")) {
      $("wipeWord").addEventListener("input", function () {
        $("btnWipeGo").disabled = this.value.trim() !== "삭제";
      });
    }
    if ($("btnWipeCancel")) {
      $("btnWipeCancel").addEventListener("click", function () {
        resetWipeUI();
        if ($("wipeMsg")) $("wipeMsg").textContent = "삭제를 취소했습니다.";
      });
    }
    if ($("btnWipeGo")) {
      $("btnWipeGo").addEventListener("click", function () {
        var r = wipeAll();
        if ($("wipeMsg")) {
          $("wipeMsg").textContent = r.left.length
            ? "일부 기록을 지우지 못했습니다(" + r.left.length + "개). 브라우저 저장소 설정을 확인해 주세요."
            : r.keys + "개 데이터를 지웠습니다. 처음 화면으로 돌아갑니다.";
        }
        if (!r.left.length) {
          setTimeout(function () { location.reload(); }, 700);
        }
        paintStats();
      });
    }
    if ($("btnRefreshApp")) {
      $("btnRefreshApp").addEventListener("click", function () {
        refreshApp();
      });
    }
  }

  /* ---------- 서비스워커 ---------- */
  /* 새 버전이 설치·대기하면 상단에 [새 버전이 있어요 · 새로고침] 배너를 띄웁니다.
     (sw.js 가 activate 때 NEW_VERSION 메시지를 보내고, updatefound 도 함께 봅니다) */
  function showUpdateBanner() {
    if (window.Store && window.Store.notice) {
      window.Store.notice("새 버전이 있어요. 새로고침하면 최신 화면으로 열립니다.", {
        kind: "update", action: "새로고침",
        onAction: function () { location.reload(); }
      });
    }
  }
  window.SWUpdater = { show: showUpdateBanner, reload: function () { location.reload(); } };

  function watchSW(reg) {
    if (!reg) return;
    if (reg.waiting && navigator.serviceWorker.controller) showUpdateBanner();
    reg.addEventListener("updatefound", function () {
      var nw = reg.installing;
      if (!nw) return;
      nw.addEventListener("statechange", function () {
        if (nw.state === "installed" && navigator.serviceWorker.controller) showUpdateBanner();
      });
    });
    if (navigator.serviceWorker.addEventListener) {
      navigator.serviceWorker.addEventListener("message", function (e) {
        if (e && e.data && e.data.type === "NEW_VERSION") showUpdateBanner();
      });
      navigator.serviceWorker.addEventListener("controllerchange", function () {
        if (window.__bsHadController) showUpdateBanner();
      });
    }
    window.__bsHadController = !!navigator.serviceWorker.controller;
  }

  function registerSW() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol === "file:") return;
    navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" })
      .then(function (reg) {
        swState.text = "오프라인 준비됨 — 앱을 닫아도 최근 화면을 열 수 있습니다.";
        swState.ready = true;
        paintSw();
        watchSW(reg);
        try { reg.update(); } catch (e) { console.warn("[data-admin] SW 갱신 요청 실패", e && e.message); }
      })
      .catch(function (err) {
        swState.text = "오프라인 저장을 준비하지 못했습니다. 온라인에서는 그대로 사용할 수 있습니다. (" +
          (err && err.message ? err.message : "등록 실패") + ")";
        paintSw();
      });
    if (navigator.serviceWorker.ready) {
      navigator.serviceWorker.ready.then(function () {
        swState.text = "오프라인 준비됨 — 앱을 닫아도 최근 화면을 열 수 있습니다.";
        swState.ready = true;
        paintSw();
      });
    }
  }

  function refreshApp() {
    var msg = $("swState");
    if (msg) { msg.textContent = "캐시를 갱신하는 중…"; msg.className = "tiny"; }
    var jobs = [];
    if ("serviceWorker" in navigator) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
        return Promise.all(regs.map(function (r) { return r.update().catch(function () { return null; }); }));
      }).catch(function () { return null; }));
    }
    if (window.caches && caches.keys) {
      jobs.push(caches.keys().then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k.indexOf("bodyscan-") === 0; })
          .map(function (k) { return caches.delete(k); }));
      }).catch(function () { return null; }));
    }
    Promise.all(jobs).then(function () {
      location.reload();
    });
  }

  /* ---------- 체형 탭 오차 안내 ---------- */
  function ensureMeasureNote() {
    var compare = $("bodyCompare");
    if (!compare || $("measureNote")) return;
    var p = el("p", "notice est-note");
    p.id = "measureNote";
    p.innerHTML = '<span aria-hidden="true">📏</span><span><b>측정 오차 안내</b> — 이 체형·비율 수치는 <b>2D 영상·사진에서 추정한 값</b>입니다. ' +
      '촬영 거리·각도·복장·조명에 따라 오차가 생기므로, 절대 치수나 하루 사이의 변화보다 <b>같은 조건에서 다시 잰 값과 비교한 추세</b>를 참고하세요. ' +
      '스캔 장비의 3D 측정이 아니며, 의료적 검사가 아닙니다.</span>';
    compare.parentNode.insertBefore(p, compare.nextSibling);
  }

  /* ---------- 실행 ---------- */
  function boot() {
    ensureCard();
    ensureMeasureNote();
    registerSW();
    /* 실제 파일이 만들어진 뒤에만 "마지막 백업"을 기록합니다(#095). */
    window.addEventListener("bs:backup-saved", function () { markBackup(); });
    /* 탭 이동 후 카드·안내가 사라졌으면 다시 붙입니다. */
    document.addEventListener("click", function (e) {
      if (!e.target.closest("[data-tab]")) return;
      setTimeout(function () {
        ensureCard();
        ensureMeasureNote();
        if (e.target.closest('[data-tab="record"]')) paint();
      }, 70);
    });
    console.log("[data-admin] v0.5.0 · 데이터 관리·개인정보 카드 준비");
  }

  window.DataAdmin = {
    refresh: function () { ensureCard(); paint(); },
    markBackup: markBackup,
    stats: stats,
    keys: allKeys,
    wipe: wipeAll,
    version: function () { return (window.APP_CONFIG && window.APP_CONFIG.version) || ""; }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
