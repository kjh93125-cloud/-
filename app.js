/* ============================================================
   체형스캔 BETA — 화면 흐름(Step 1~6)
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.APP_CONFIG;
  var TIMES = [0, 4, 12, 26, 52];
  var TIME_LABEL = ["현재", "4주", "12주", "6개월", "1년"];
  var CAP12 = { waist: CFG.caps.waist, shoulder: CFG.caps.shoulder, hip: CFG.caps.hip };
  var CAPABS = { waist: 0.10, shoulder: 0.018, hip: 0.040 };

  var S = {
    step: 1,
    gender: "male", height: 175, weight: 72, sport: "none", sports: [], sportMain: "none", sessions: 3,
    level: "starter", envs: ["home"], sessionMin: 40,
    consent: false, faceOn: false, faceURL: null,
    files: [], source: null,
    scan: null, scanBusy: false, scanRun: false,
    rec: null, goal: null,
    timeIdx: 0, lastParams: null,
    effort: { freq: 3, diet: "80", sleep: "hi" },
    rating: 0, intent: null,
    selfState: "normal",
    record: { actualMin: null, touched: false, saved: false },
    setMap: {}, setTotals: {}, setSig: null,
    plan: null,
    dup: false, multiSolution: "auto",
    custom: { open: false, rows: [], review: null, started: false, done: false, perf: "same", cond: "ok", note: "" },
    profileDone: false, scanDone: false, questDone: false
  };

  function $(id) { return document.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmt(v, d) { return (v == null || isNaN(v)) ? "—" : Number(v).toFixed(d == null ? 2 : d); }
  function bmi() { var h = S.height / 100; return S.weight / (h * h); }
  function profile() {
    return {
      gender: S.gender, height: S.height, weight: S.weight, bmi: bmi(),
      sport: S.sport, sports: S.sports.slice(), sportMain: S.sportMain, sessions: S.sessions, level: S.level,
      envs: S.envs.slice(), selfState: S.selfState, sessionMin: S.sessionMin
    };
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }

  /* ================= 상태 표시 ================= */
  function goStep(n) {
    S.step = n;
    qsa(".step").forEach(function (el) {
      el.classList.toggle("active", Number(el.dataset.step) === n);
    });
    $("stepCount").textContent = n + " / 6";
    $("progressFill").style.width = (n / 6 * 100).toFixed(2) + "%";
    refreshCTA();
    try { window.scrollTo({ top: 0, behavior: "auto" }); } catch (e) { window.scrollTo(0, 0); }
    if (n === 2) onEnterStep2();
    if (n === 3 && !S.scanRun && S.source && S.source !== "skip") runScan(S.source);
    if (n === 4) renderStep4();
    if (n === 5) renderStep5();
    if (n === 6) renderStep6();
  }

  function refreshCTA() {
    var b = $("ctaMain"), back = $("ctaBack"), hint = $("ctaHint");
    back.style.display = S.step > 1 ? "" : "none";
    back.disabled = false;
    b.disabled = false;
    var label = "";
    switch (S.step) {
      case 1:
        label = "다음: 촬영 가이드";
        b.disabled = !S.consent;
        hint.textContent = S.consent ? "" : "개인정보 안내에 동의하면 다음으로 넘어갑니다.";
        break;
      case 2:
        label = "분석 시작";
        b.disabled = !S.files.length;
        hint.textContent = S.files.length
          ? (S.files[0].type.indexOf("video") === 0 ? "영상 1개로 5각도를 자동 선별합니다." : "사진에서 5각도를 자동 선별합니다.")
          : "영상·사진을 올리거나, 촬영 없이 바로 시작할 수 있습니다.";
        break;
      case 3:
        label = "기록 보기";
        b.disabled = S.scanBusy || !S.scan;
        hint.textContent = S.scanBusy ? "분석 중입니다. 이 화면을 닫지 마세요." : "분석 결과를 확인하세요.";
        break;
      case 4:
        label = "이 방향으로 진행";
        b.disabled = !S.goal;
        hint.textContent = S.goal ? "" : "카탈로그에서 최종 목표를 하나 선택하세요.";
        break;
      case 5:
        label = "베타 후기 남기기";
        hint.textContent = "목표나 1회 시간을 바꾸면 미리보기·퀘스트가 다시 계산됩니다.";
        break;
      case 6:
        label = "처음부터 다시 체험";
        hint.textContent = "후기는 위 버튼으로 보내 주세요.";
        break;
    }
    b.textContent = label;
  }

  /* ================= 1회 운동 시간(자유 입력) ================= */
  function planInfo(m) {
    return window.Quests ? window.Quests.plan(m) : null;
  }

  function planBreakText(p) {
    if (!p) return "";
    if (window.Quests && window.Quests.planBreak) return window.Quests.planBreak(p);
    var parts = ["체온 " + p.warm, "가동성 " + p.mob];
    if (p.warmSet > 0) parts.push("웜업 " + p.warmSet);
    parts.push("본운동 " + p.main, "쿨다운 " + p.cool);
    return parts.join(" + ") + " = " + p.total + "분";
  }

  function actualMinutes() {
    return S.record.actualMin == null ? S.sessionMin : S.record.actualMin;
  }

  function applySessionMin(v, src, commit) {
    var n = Math.round(Number(v));
    if (isNaN(n)) return;
    if (!commit && (n < 1 || n > 90)) return;
    n = clamp(n, 1, 90);
    var changed = n !== S.sessionMin;
    S.sessionMin = n;
    S.plan = planInfo(n);
    syncTimeUI(src);
    if (!S.record.touched) S.record.actualMin = n;
    if (changed) S.record.saved = false;
    if (S.step === 5 && S.goal) {
      renderQuests();
      renderTitles();
    }
    updateRecordUI();
    refreshCTA();
  }

  function syncTimeUI(src) {
    var m = S.sessionMin;
    var p = planInfo(m);
    var label = window.Quests ? window.Quests.planLabel(m) : (m + "분");

    if (src !== "range" && $("timeRange")) $("timeRange").value = String(m);
    if (src !== "num" && $("timeNum")) $("timeNum").value = String(m);
    if (src !== "range5" && $("timeRange5")) $("timeRange5").value = String(m);
    if (src !== "num5" && $("timeNum5")) $("timeNum5").value = String(m);

    if ($("timeBand")) $("timeBand").textContent = label;
    if ($("timePlanHint")) $("timePlanHint").textContent = p ? "단계 합계 " + p.total + "분" : "";
    if ($("timeBand5")) $("timeBand5").textContent = label;
    if ($("timeTotal5")) $("timeTotal5").textContent = p ? "단계 합계 " + p.total + "분" : "";
    if ($("planBreak5")) $("planBreak5").textContent = planBreakText(p);

    qsa("#timeSeg .seg").forEach(function (x) {
      var on = Number(x.dataset.val) === m;
      x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
    });
    qsa("#timeQuick1 .chip").forEach(function (x) {
      x.classList.toggle("active", Number(x.dataset.min) === m);
    });
    qsa("#timeQuick5 .chip").forEach(function (x) {
      x.classList.toggle("active", Number(x.dataset.min) === m);
    });
    renderRoadmap();
  }

  /* ================= 입문자 점진 증가 로드맵 ================= */
  function roadmapHTML(compact) {
    if (!window.Quests || !window.Quests.roadmap) return "";
    var steps = window.Quests.roadmap();
    if (compact) {
      return '<div class="notice ok roadmap-live"><span aria-hidden="true">🪜</span><span><b>입문자 점진 증가</b> · ' +
        steps.map(function (s) { return s.week + " " + s.min; }).join(" → ") +
        ' · 지금 <b>' + S.sessionMin + '분</b></span></div>';
    }
    return steps.map(function (s) {
      var on = S.sessionMin === s.target;
      return '<div class="rm-step' + (on ? " on" : "") + '">' +
        '<div class="rm-head"><b>' + s.week + '</b><span class="badge ' + (on ? "ok" : "gray") + '">' + s.min + '</span></div>' +
        '<p class="tiny">' + s.note + '</p>' +
        '<button type="button" class="btn btn-outline btn-sm" data-rm="' + s.target + '">' + s.min + '으로 시작</button></div>';
    }).join("");
  }

  function renderRoadmap() {
    var on = S.level === "starter";
    var card = $("roadmapCard");
    if (card) {
      card.hidden = !on;
      var steps = $("roadmapSteps");
      if (steps && on) steps.innerHTML = roadmapHTML(false);
    }
    var box = $("roadmapBanner5");
    if (box) {
      if (!on) { box.innerHTML = ""; return; }
      box.innerHTML = roadmapHTML(true);
    }
  }

  /* ================= 운동 자세 가이드 ================= */
  function openGuide(name) {
    var ex = window.Exercises ? window.Exercises.find(name) : null;
    $("guideTitle").textContent = ex ? ex.name : String(name || "자세");
    var html = "";
    if (!ex) {
      html = '<div class="guide-meta"><span class="badge gray">사전에 없는 동작</span></div>' +
        '<p class="small">이 동작의 사전 항목은 아직 없습니다. 아래 기본 원칙만 지켜 주세요.</p>' +
        '<ol class="guide-cues">' +
        '<li>가벼운 무게·범위로 10회 먼저 해 자세를 확인합니다.</li>' +
        '<li>내려가는 동작은 2초에 걸쳐 천천히, 튕기지 않습니다.</li>' +
        '<li>통증이 있는 범위는 줄이고, 통증이 계속되면 그 동작은 멈춥니다.</li>' +
        '</ol>' +
        '<div class="guide-line"><b>호흡</b><span>힘을 쓰며 내쉬고, 돌아오며 들이쉽니다. 숨을 참지 않습니다.</span></div>' +
        '<div class="guide-line warn"><b>주의</b><span>무게보다 자세가 먼저입니다. 마지막 1~2회를 남기고 세트를 끝내세요.</span></div>';
    } else {
      html = '<div class="guide-meta"><span class="badge">' + esc(ex.cat) + '</span><span class="badge gray">' + esc(window.Exercises.envText(ex)) + '</span></div>' +
        '<p class="guide-label">자세 3포인트</p>' +
        '<ol class="guide-cues">' + ex.cues.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + '</ol>' +
        '<div class="guide-line"><b>호흡</b><span>' + esc(ex.breath) + '</span></div>' +
        '<div class="guide-line warn"><b>주의</b><span>' + esc(ex.caution) + '</span></div>';
    }
    $("guideBody").innerHTML = html;
    var add = $("guideAdd");
    add.hidden = !ex;
    add.dataset.add = ex ? ex.name : "";
    $("guide").hidden = false;
  }

  function closeGuide() { $("guide").hidden = true; }

  /* ================= 운동 검색 · 자동완성 ================= */
  function addExerciseToRows(name) {
    if (!name) return;
    S.custom.open = true;
    $("customPanel").hidden = false;
    if ($("btnCustomToggle")) $("btnCustomToggle").textContent = "패널 접기";
    ensureCustomRows();
    var empty = null;
    S.custom.rows.forEach(function (r) { if (!empty && !String(r.name || "").trim()) empty = r; });
    if (empty) empty.name = name;
    else S.custom.rows.push({ name: name, sets: "" });
    renderCustom();
  }

  function setActual(v, src) {
    var n = Math.round(Number(v));
    if (isNaN(n)) return;
    n = clamp(n, 0, 180);
    S.record.actualMin = n;
    S.record.touched = true;
    S.record.saved = false;
    var mainEl = $("actualMin"), cusEl = $("actualMinCustom");
    if (mainEl && mainEl !== src) mainEl.value = n;
    if (cusEl && cusEl !== src) cusEl.value = n;
    updateRecordUI();
  }

  /* ---------- 오늘 기록(로컬 저장) ---------- */
  function setsSummary() {
    var done = 0, total = 0;
    Object.keys(S.setTotals || {}).forEach(function (k) {
      var t = S.setTotals[k] || 0;
      total += t;
      done += Math.min(Number(S.setMap[k] || 0), t);
    });
    return { done: done, total: total };
  }

  function updateSetSummary() {
    var el = $("setSummary");
    if (!el) return;
    var s = setsSummary();
    el.textContent = s.total ? "세트 완료 " + s.done + "/" + s.total + " · 본운동 세트 버튼으로 1세트씩 체크합니다." : "";
  }

  function buildEntry() {
    var sm = setsSummary();
    return {
      date: window.Progress ? window.Progress.todayKey() : "",
      targetMin: S.sessionMin,
      actualMin: actualMinutes(),
      level: S.level,
      goalCode: S.goal ? S.goal.code : "",
      goalName: S.goal ? S.goal.name : "",
      mainCount: (S.customMain || []).length,
      setsDone: sm.done,
      setsTotal: sm.total,
      custom: !!S.custom.done,
      perf: S.custom.done ? S.custom.perf : "",
      cond: S.custom.done ? S.custom.cond : "",
      note: S.custom.done ? S.custom.note : "",
      profile: {
        gender: S.gender, height: S.height, weight: S.weight,
        sessions: S.sessions, level: S.level, envs: S.envs.slice()
      }
    };
  }

  function saveRecord() {
    S.record.actualMin = actualMinutes();
    S.record.saved = true;
    updateRecordUI();
    if (window.Progress) {
      window.Progress.save(buildEntry());
      window.Progress.saveSets(S.setMap);
      renderAttendance();
    }
    var t = S.sessionMin, a = S.record.actualMin, d = a - t;
    toast("오늘 기록 저장 — 실제 " + a + "분" + (d === 0 ? " (계획대로)" : d > 0 ? " (계획 +" + d + "분)" : " (계획보다 " + (-d) + "분 짧게)") + " · 출석 도장을 찍었어요");
  }

  /* ---------- 이번 주 출석 · 지난번 비교 ---------- */
  function renderAttendance() {
    if (!window.Progress || !$("attCard")) return;
    var wk = window.Progress.week();
    var st = window.Progress.streak();
    if ($("attWeek")) $("attWeek").textContent = window.Progress.shortDate(wk.from) + "~" + window.Progress.shortDate(wk.to);
    if ($("attStreak")) {
      $("attStreak").textContent = "🔥 연속 " + st + "일";
      $("attStreak").className = "badge " + (st > 0 ? "ok" : "gray");
    }
    if ($("attWeekRow")) {
      $("attWeekRow").innerHTML = wk.days.map(function (d) {
        return '<span class="att-day' + (d.done ? " done" : "") + (d.today ? " today" : "") + (d.future ? " future" : "") + '" role="listitem" title="' + d.date + (d.done ? " 출석" : "") + '">' +
          '<b>' + d.dow + '</b><span class="dot" aria-hidden="true">✓</span><span>' + d.day + '</span></span>';
      }).join("");
    }
    var prev = window.Progress.lastBefore();
    var cur = buildEntry();
    var line = window.Progress.compare(prev, cur);
    var up = !!(prev && Number(cur.actualMin) > Number(prev.actualMin));
    if ($("attCompare")) {
      $("attCompare").textContent = (up ? "✅ " : prev ? "💡 " : "🌱 ") + line;
      $("attCompare").className = "att-line" + (up ? " up" : "");
    }
    var sm = setsSummary();
    if ($("attToday")) {
      $("attToday").textContent = "오늘 목표 " + S.sessionMin + "분 · 실제 " + actualMinutes() + "분" +
        (sm.total ? " · 세트 " + sm.done + "/" + sm.total : "") +
        " · 이번 주 " + wk.count + "/7일" + (window.Progress.today() ? " (오늘 저장됨)" : " (오늘 저장 전)");
    }
  }

  function downloadBackup() {
    if (!window.Progress) { toast("저장소를 불러오지 못했습니다."); return; }
    try {
      var blob = new Blob([window.Progress.backupText()], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "체형스캔-운동기록-" + window.Progress.todayKey() + ".json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
      toast("백업 파일을 내려받았어요 — 다운로드 폴더를 확인해 주세요.");
    } catch (e) {
      toast("백업 파일을 만들지 못했습니다.");
    }
  }

  /* ---------- 휴식 타이머 ---------- */
  var rest = { endAt: 0, total: 0, left: 0, timer: null, paused: false };

  function fmtClock(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ":" + (sec % 60 < 10 ? "0" : "") + (sec % 60);
  }

  function restRemaining() {
    return rest.paused ? rest.left : Math.max(0, (rest.endAt - Date.now()) / 1000);
  }

  function paintRest() {
    var left = restRemaining();
    if ($("restTime")) $("restTime").textContent = fmtClock(left);
    if ($("restFill")) $("restFill").style.width = (rest.total ? Math.max(0, Math.min(100, left / rest.total * 100)) : 0) + "%";
  }

  function tickRest() {
    paintRest();
    if (!rest.paused && Date.now() >= rest.endAt) endRest();
  }

  function startRest(sec) {
    sec = clamp(Number(sec) || 60, 10, 600);
    rest.total = sec;
    rest.left = sec;
    rest.endAt = Date.now() + sec * 1000;
    rest.paused = false;
    if ($("restBar")) $("restBar").hidden = false;
    if ($("restPause")) $("restPause").textContent = "일시정지";
    document.body.classList.add("resting");
    clearInterval(rest.timer);
    rest.timer = setInterval(tickRest, 250);
    paintRest();
    toast("휴식 " + sec + "초 시작 — 끝나면 알려 드려요.");
  }

  function toggleRestPause() {
    if (!rest.timer && !rest.paused) return;
    if (rest.paused) {
      rest.endAt = Date.now() + rest.left * 1000;
      rest.paused = false;
      rest.timer = setInterval(tickRest, 250);
      if ($("restPause")) $("restPause").textContent = "일시정지";
    } else {
      rest.left = restRemaining();
      rest.paused = true;
      clearInterval(rest.timer);
      rest.timer = null;
      if ($("restPause")) $("restPause").textContent = "계속";
    }
    paintRest();
  }

  function stopRest(silent) {
    clearInterval(rest.timer);
    rest.timer = null;
    rest.paused = false;
    rest.left = 0;
    if ($("restBar")) $("restBar").hidden = true;
    document.body.classList.remove("resting");
    if (!silent) toast("휴식을 끝냈어요.");
  }

  function beep(times) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      var n = times || 1;
      for (var i = 0; i < n; i++) {
        (function (i) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = "sine";
          o.frequency.value = i ? 1046 : 880;
          g.gain.value = 0.05;
          o.connect(g); g.connect(ctx.destination);
          var t0 = ctx.currentTime + i * 0.28;
          o.start(t0); o.stop(t0 + 0.2);
        })(i);
      }
      setTimeout(function () { try { ctx.close(); } catch (e) { /* noop */ } }, 900);
    } catch (e) { /* 소리는 없어도 동작합니다 */ }
  }

  function endRest() {
    clearInterval(rest.timer);
    rest.timer = null;
    stopRest(true);
    beep(2);
    try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (e) { /* noop */ }
    toast("휴식 끝 — 다음 세트 시작!");
  }

  function updateRecordUI() {
    var t = S.sessionMin, a = actualMinutes(), d = a - t;
    var mainEl = $("actualMin"), cusEl = $("actualMinCustom");
    if (mainEl && document.activeElement !== mainEl) mainEl.value = a;
    if (cusEl && document.activeElement !== cusEl) cusEl.value = a;
    if ($("targetMinView")) $("targetMinView").textContent = t + "분";

    var words = d === 0
      ? "계획 " + t + "분 그대로 했습니다."
      : d > 0
        ? "계획 " + t + "분보다 " + d + "분 더 했습니다."
        : "계획 " + t + "분보다 " + (-d) + "분 짧게 했습니다. 짧아도 기록하면 다음 조정에 쓰입니다.";
    var box = $("recordCompare");
    if (box) {
      box.className = "notice " + (d < 0 ? "warn" : "ok");
      box.innerHTML = "<span aria-hidden=\"true\">" + (d < 0 ? "💡" : "✅") + "</span><span>" + words +
        (S.record.saved ? " · <b>저장됨</b>" : " · 아직 저장 전") + "</span>";
    }
    var b = $("recordBadge");
    if (b) {
      b.textContent = S.record.saved ? "저장됨 · " + a + "분" : "미기록";
      b.className = "badge " + (S.record.saved ? "ok" : "gray");
    }
    var btn = $("btnSaveRecord");
    if (btn) btn.textContent = S.record.saved ? "저장됨 ✓ 다시 저장" : "오늘 기록 저장";
    updateSetSummary();
    renderAttendance();
  }

  /* ================= STEP 1 ================= */
  function bindStep1() {
    $("genderSeg").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      S.gender = b.dataset.val;
      qsa(".seg", $("genderSeg")).forEach(function (x) {
        var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
      });
      updateBmi();
    });

    ["height", "weight"].forEach(function (k) {
      $(k).addEventListener("input", function () {
        var v = parseFloat(this.value);
        if (isNaN(v)) return;
        if (k === "height") S.height = clamp(v, 130, 210);
        else S.weight = clamp(v, 35, 160);
        updateBmi();
      });
    });

    $("sportChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      var v = b.dataset.val;
      if (v === "none") {
        S.sports = []; S.sportMain = "none";
      } else {
        var i = S.sports.indexOf(v);
        if (i >= 0) S.sports.splice(i, 1); else S.sports.push(v);
        if (!S.sports.length) S.sportMain = "none";
        else if (S.sports.indexOf(S.sportMain) < 0) S.sportMain = S.sports[0];
      }
      S.sport = S.sportMain === "none" ? "none" : S.sportMain;
      renderSportChips();
      S.rec = null; S.goal = null;
    });

    $("sportPriChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-pri]"); if (!b) return;
      S.sportMain = b.dataset.pri;
      S.sport = S.sportMain;
      renderSportChips();
      S.rec = null; S.goal = null;
    });

    $("levelSeg").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      S.level = b.dataset.val;
      qsa(".seg", this).forEach(function (x) {
        var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
      });
      S.rec = null; S.goal = null;
      renderRoadmap();
    });

    $("envChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      var v = b.dataset.val, i = S.envs.indexOf(v);
      if (i >= 0) {
        if (S.envs.length === 1) { toast("운동 환경은 최소 한 곳이 필요합니다."); return; }
        S.envs.splice(i, 1);
      } else {
        S.envs.push(v);
      }
      qsa(".chip", this).forEach(function (x) {
        var on = S.envs.indexOf(x.dataset.val) >= 0;
        x.classList.toggle("active", on); x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      S.rec = null; S.goal = null;
    });

    $("sessStep").addEventListener("click", function (e) {
      var b = e.target.closest("[data-d]"); if (!b) return;
      S.sessions = clamp(S.sessions + Number(b.dataset.d), 1, 5);
      $("sessVal").textContent = "주 " + S.sessions + "회";
      S.rec = null; S.goal = null;
    });

    $("timeSeg").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      applySessionMin(Number(b.dataset.val), "seg");
    });

    $("timeQuick1").addEventListener("click", function (e) {
      var b = e.target.closest("[data-min]"); if (!b) return;
      applySessionMin(Number(b.dataset.min), "quick1");
    });

    $("roadmapCard").addEventListener("click", function (e) {
      var b = e.target.closest("[data-rm]"); if (!b) return;
      applySessionMin(Number(b.dataset.rm), "roadmap");
      toast("입문 로드맵 " + Number(b.dataset.rm) + "분으로 맞췄습니다.");
    });

    [["timeRange", "range"], ["timeNum", "num"]].forEach(function (pair) {
      var id = pair[0], src = pair[1];
      $(id).addEventListener("input", function () { applySessionMin(this.value, src, false); });
      $(id).addEventListener("change", function () { applySessionMin(this.value, src, true); });
      $(id).addEventListener("blur", function () { applySessionMin(this.value, src, true); });
    });

    $("consentMain").addEventListener("change", function () {
      S.consent = this.checked;
      refreshCTA();
    });

    $("faceToggle").addEventListener("change", function () {
      S.faceOn = this.checked;
      $("faceBox").hidden = !this.checked;
      if (!this.checked) clearFace();
    });

    $("faceFile").addEventListener("change", function () {
      var f = this.files && this.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        S.faceURL = String(r.result);
        $("facePreview").src = S.faceURL;
        $("facePreviewRow").hidden = false;
        toast("얼굴은 이 기기 메모리에만 있습니다.");
      };
      r.readAsDataURL(f);
    });

    $("faceClear").addEventListener("click", clearFace);
    updateBmi();
    syncTimeUI();
    renderSportChips();
    S.plan = planInfo(S.sessionMin);
  }

  function renderSportChips() {
    qsa("#sportChips .chip").forEach(function (x) {
      var on = x.dataset.val === "none" ? S.sports.length === 0 : S.sports.indexOf(x.dataset.val) >= 0;
      x.classList.toggle("active", on);
      x.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var field = $("sportPriField");
    if (!field) return;
    field.hidden = S.sports.length < 2;
    if (S.sports.length < 2) {
      $("sportPriChips").innerHTML = "";
    } else {
      $("sportPriChips").innerHTML = S.sports.map(function (k) {
        var on = k === S.sportMain;
        var nm = window.MultiSport ? window.MultiSport.label(k) : k;
        return '<button type="button" class="chip' + (on ? " active" : "") + '" data-pri="' + k + '" role="radio" aria-checked="' + (on ? "true" : "false") + '">' + nm + '</button>';
      }).join("");
    }
    var hint = $("sportHint");
    if (hint) {
      hint.textContent = S.sports.length >= 2
        ? S.sports.length + "종목 병행 · 1순위 " + (window.MultiSport ? window.MultiSport.label(S.sportMain) : S.sportMain) + " 기준으로 주간 배분을 계산합니다. 1순위를 바꾸면 추천도 다시 계산됩니다."
        : "2개 이상 고르면 병행 장단점과 주간 최적 배분을 STEP 4·5에서 보여 드립니다.";
    }
  }

  function clearFace() {
    S.faceURL = null;
    $("facePreviewRow").hidden = true;
    $("facePreview").removeAttribute("src");
    if ($("faceFile")) $("faceFile").value = "";
  }

  function updateBmi() {
    var b = bmi();
    var word = b < 18.5 ? "낮은 편" : b < 23 ? "정상 범위" : b < 25 ? "과체중 경계" : "높은 편";
    $("bmiHint").textContent = "BMI " + b.toFixed(1) + " · " + word + " (기록용 참고값, 체지방률은 계산하지 않습니다)";
  }

  /* ================= STEP 2 ================= */
  function bindStep2() {
    $("mediaInput").addEventListener("change", function () {
      S.files = Array.prototype.slice.call(this.files || []);
      S.scan = null; S.scanRun = false; S.rec = null; S.goal = null;
      if (!S.files.length) {
        $("fileStatus").textContent = "아직 선택한 파일이 없습니다.";
        S.source = null;
      } else {
        var v = S.files.filter(function (f) { return f.type.indexOf("video") === 0; });
        var im = S.files.filter(function (f) { return f.type.indexOf("image") === 0; });
        S.source = v.length ? "video" : "photos";
        $("fileStatus").textContent = v.length
          ? "선택됨: " + v[0].name + " · " + (v[0].size / 1048576).toFixed(1) + "MB"
          : "선택됨: 사진 " + Math.min(im.length, 5) + "장" + (im.length > 5 ? " (앞 5장만 사용)" : "");
      }
      refreshCTA();
    });

    $("btnDemo").addEventListener("click", function () {
      S.files = []; S.source = "demo"; S.scanRun = false; S.rec = null; S.goal = null;
      goStep(3);
    });

    $("selfChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      S.selfState = b.dataset.val;
      qsa(".chip", this).forEach(function (x) {
        var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
      });
    });

    $("btnSkipScan").addEventListener("click", function () {
      S.source = "skip";
      S.scan = window.Analysis.selfReport(profile(), S.selfState);
      S.scanRun = true; S.rec = null; S.goal = null;
      renderShapePick($("shapePick"));
      $("shapePick").hidden = false;
      try { $("shapePick").scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { /* noop */ }
      toast("숫자보다 그림이 쉬울 수 있어요 — 지금 체형과 비슷한 그림을 골라 주세요.");
    });
  }

  function onEnterStep2() {
    var home = S.envs[0] === "home";
    $("splitHomeNote").hidden = !home;
    $("splitCard").style.borderColor = home ? "#bfe6df" : "";
    $("splitCard").style.background = home ? "linear-gradient(180deg,#f7fdfc,#fff)" : "";
    $("fileStatus").textContent = S.files.length ? $("fileStatus").textContent : "아직 선택한 파일이 없습니다.";
  }

  /* ================= STEP 3 ================= */
  function setScanProgress(pct, title, sub) {
    $("scanRing").style.setProperty("--p", Math.round(pct) + "%");
    $("scanPct").textContent = Math.round(pct) + "%";
    if (title) $("scanTitle").textContent = title;
    if (sub != null) $("scanSub").textContent = sub;
    var marks = [["load", 22], ["frames", 52], ["pose", 78], ["select", 94], ["measure", 100]];
    qsa("#scanList li").forEach(function (li) {
      var need = 0;
      marks.forEach(function (m) { if (m[0] === li.dataset.k) need = m[1]; });
      li.classList.toggle("done", pct >= need);
      li.classList.remove("active");
    });
    var next = null;
    for (var i = 0; i < marks.length; i++) { if (pct < marks[i][1]) { next = marks[i][0]; break; } }
    if (next) { var el = qsa('#scanList li[data-k="' + next + '"]')[0]; if (el) el.classList.add("active"); }
  }

  function resetScanUI() {
    S.scanBusy = true;
    $("frameGrid").innerHTML = "";
    $("frameNote").textContent = "";
    $("gateCard").innerHTML = "";
    $("engineNotice").hidden = true;
    setScanProgress(2, "준비 중", "포즈 엔진을 불러옵니다.");
    refreshCTA();
  }

  function runScan(mode) {
    S.scanRun = true;
    resetScanUI();
    var p = profile();

    if (mode === "demo") {
      var t0 = Date.now();
      var iv = setInterval(function () {
        var k = clamp((Date.now() - t0) / 1100, 0, 1);
        var pct = 8 + k * 88;
        var title = pct < 30 ? "샘플 프레임 준비" : pct < 60 ? "포즈·각도 예시 계산" : pct < 90 ? "5각도 선별" : "비율 정리";
        setScanProgress(pct, title, "샘플 데모로 화면 흐름을 재생합니다.");
      }, 90);
      setTimeout(function () {
        clearInterval(iv);
        setScanProgress(100, "분석 완료", "샘플 결과입니다.");
        finishScan(window.Analysis.demo(p));
      }, 1200);
      return;
    }

    var isVideo = mode === "video";
    var hooks = {
      onStage: function (name) { setScanProgress(12, "포즈 엔진 준비", name + " 중…"); },
      onFrame: function (frac, count) {
        var pct = 26 + frac * 58;
        setScanProgress(pct, count ? "프레임 " + count + "개 분석" : "프레임 분석",
          isVideo ? "영상에서 5각도를 찾는 중입니다." : "사진에서 각도를 찾는 중입니다.");
      }
    };

    var runner = isVideo
      ? window.Analysis.analyzeVideo(S.files[0], hooks)
      : window.Analysis.analyzeImages(S.files, hooks);

    runner.then(function (res) {
      setScanProgress(100, "5각도 선별 완료", "비율과 신뢰도를 정리했습니다.");
      finishScan(res);
    }).catch(function (err) {
      var fb = window.Analysis.fallback(p, (err && err.message) || "unknown");
      $("engineNotice").hidden = false;
      $("engineNoticeText").textContent = "엔진을 불러오지 못했습니다(" + ((err && err.message) || "unknown") + "). 화면 체험용 간이 추정으로 진행합니다.";
      setScanProgress(100, "간이 모드", "엔진 없이 화면을 이어갑니다.");
      finishScan(fb, true);
      toast("엔진을 불러오지 못해 간이 모드로 진행합니다.");
    });
  }

  function finishScan(res, failed) {
    S.scan = res;
    S.scanBusy = false;
    S.rec = null; S.goal = null;
    S.scanDone = res.engine === "mediapipe" && res.gate && res.gate.passed >= 4;
    renderFrames(res);
    renderGate(res, failed);
    refreshCTA();
  }

  function renderFrames(res) {
    var box = $("frameGrid");
    box.innerHTML = "";
    res.picks.forEach(function (pk) {
      var d = document.createElement("div");
      d.className = "frame";
      d.innerHTML =
        (pk.thumb ? '<img src="' + pk.thumb + '" alt="' + pk.label + ' 프레임">' : '<div style="display:grid;place-items:center;height:100%;font-size:11px;color:#8b98a8">' + (pk.ok ? "샘플" : "없음") + '</div>') +
        '<span class="cap">' + pk.label + '</span>' +
        (pk.thumb || pk.ok ? '<span class="q ' + (pk.ok ? "ok" : "fail") + '"></span>' : "");
      box.appendChild(d);
    });
    $("frameNote").textContent = res.mode === "demo"
      ? "샘플 프레임입니다. 실제 스캔에서는 내 영상에서 뽑은 5장이 표시됩니다."
      : "선별된 5장입니다. 초록 점은 품질 확인 통과, 주황 점은 다시 찍으면 좋은 각도입니다.";
  }

  function renderGate(res, failed) {
    var box = $("gateCard");
    var html = "";
    if (res.mode === "demo") {
      html = '<div class="notice"><span>🎬</span><span><b>샘플 데모</b>로 계산했습니다. 촬영 없이 UI·추천·아바타·퀘스트 흐름을 끝까지 보는 용도이며, 내 몸의 측정값이 아닙니다.</span></div>';
    } else if (res.mode === "skip") {
      html = '<div class="notice warn"><span>⏭</span><span><b>촬영 없이 진행 중</b> · 원할 때 언제든 스캔을 추가할 수 있습니다. 아래 비율은 입력 1문항으로 계산한 <b>예시 값</b>입니다.</span></div>';
    } else if (res.mode === "fallback") {
      html = '<div class="notice warn"><span>⚠️</span><span>포즈 엔진을 불러오지 못해 <b>간이 모드</b>로 진행합니다. 측정값이 아니며, 다시 시도하면 정상 분석으로 바뀝니다.</span></div>';
    } else if (res.gate.passed === 5) {
      html = '<div class="notice ok"><span>✅</span><span><b>5각도 확보</b> · 품질 확인 통과 (최대 각도 오차 ' + res.gate.maxErr + '°, 허용 12°) · 이번 스캔 신뢰도 <b>' + res.reliability + '</b></span></div>';
    } else {
      var miss = res.picks.filter(function (p) { return !p.ok; });
      var photoMode = res.mode === "photos";
      html = '<div class="notice warn"><span>📷</span><span><b>' + res.gate.passed + '/5 각도 확보</b> — ' +
        miss.map(function (m) { return m.label + "(" + m.why + ")"; }).join(", ") +
        (photoMode
          ? '. 사진을 더 올리면 각도가 채워집니다. 지금도 1장으로 추천·미리보기를 볼 수 있습니다.'
          : '. 회전을 더 천천히 하거나 정면·측면에서 2초 정지해 다시 찍으면 채워집니다. 이 기록으로도 계속 볼 수 있습니다.') +
        '</span></div>';
    }
    if (res.notes && res.notes.length) {
      html += '<div class="card tight"><p class="tiny" style="margin:0">' + res.notes.map(function (n) { return "· " + n; }).join("<br>") + '</p></div>';
    }
    if (res.mode === "video" || res.mode === "photos" || res.mode === "fallback") {
      html += '<div class="btn-row" style="margin-bottom:14px">' +
        '<button type="button" class="btn btn-outline btn-sm" id="btnRetake">다시 찍기</button>' +
        (res.gate.passed < 5 ? '<button type="button" class="btn btn-outline btn-sm" id="btnAddScan">스캔 추가</button>' : '') +
        '</div>';
    }
    box.innerHTML = html;

    var rt = $("btnRetake");
    if (rt) rt.addEventListener("click", function () { goStep(2); });
    var as = $("btnAddScan");
    if (as) as.addEventListener("click", function () { goStep(2); });
  }

  /* ================= 다중 종목 병행 분석 ================= */
  function multiModel() {
    if (!window.MultiSport || S.sports.length < 2) return null;
    return window.MultiSport.build({
      sports: S.sports, main: S.sportMain, sessions: S.sessions,
      level: S.level, sessionMin: S.sessionMin, envs: S.envs,
      solution: S.multiSolution || "auto"
    });
  }

  function renderMulti() {
    var m = multiModel();
    var full = $("multiCard"), comp = $("multiCard5");
    var names = S.sports.map(function (k) { return window.MultiSport ? window.MultiSport.label(k) : k; }).join(" + ");

    if (full) {
      if (!m) {
        full.innerHTML = S.sports.length === 1
          ? '<div class="card tight"><p class="tiny" style="margin:0">주종목 <b>' + esc(names) + '</b> 단일 종목입니다. 2개 이상 고르면 병행 장단점·주간 배분 카드가 여기에 생깁니다.</p></div>'
          : "";
      } else {
        full.innerHTML = '<div class="card multi-card">' +
          '<div class="row between" style="margin-bottom:2px">' +
          '<h3 class="card-title" style="margin:0">다중 종목 병행 분석</h3>' +
          '<span class="badge">' + esc(names) + '</span></div>' +
          '<p class="hint" style="margin:6px 0 12px">1순위 <b>' + esc(window.MultiSport.label(m.mainKey)) + '</b> 중심으로 주 ' + S.sessions + '회를 나눴습니다. ' + esc(m.splitLine) + '</p>' +
          (m.brake ? '<p class="notice warn" style="margin:0 0 12px"><span aria-hidden="true">🛑</span><span>' + esc(m.brake) + '</span></p>' : "") +
          m.blocks.map(function (b) {
            return '<div class="multi-block"><div class="mb-title"><span aria-hidden="true">' + b.icon + '</span>' + esc(b.title) + '</div>' +
              '<ul class="multi-list">' + b.items.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + '</ul></div>';
          }).join("") +
          '</div>';
      }
    }

    if (comp) {
      if (!m) { comp.innerHTML = ""; renderMultiSolve(); return; }
      var sol = (m.solutions || []).filter(function (s) { return s.id === m.solution; })[0];
      comp.innerHTML = '<div class="card">' +
        '<div class="row between"><h3 class="card-title" style="margin:0">종목 배분 · ' + esc(names) + '</h3>' +
        '<span class="badge">1순위 ' + esc(window.MultiSport.label(m.mainKey)) + ' ' + (m.split[0] ? m.split[0].pct : 100) + '%</span></div>' +
        '<p class="hint" style="margin:8px 0 0">' + m.split.map(function (s, i) {
          return (i === 0 ? "1순위 " : i === 1 ? "보조 " : "") + esc(s.label) + (s.sessions > 0 ? " 주 " + s.sessions + "회" : " 격주");
        }).join(" · ") + ' — 오늘 본운동도 1순위 종목이 맨 앞에 들어갑니다.</p>' +
        (sol ? '<p class="notice ok" style="margin-top:10px"><span aria-hidden="true">🧩</span><span><b>선택한 해법 · ' + esc(sol.title) + '</b> — ' + sol.weekly.map(function (w) { return esc(w); }).join(" / ") + '</span></p>' : "") +
        (sol && sol.id === "biweekly" ? '<div class="month-grid">' + sol.monthly.map(function (w) { return '<span>' + esc(w) + '</span>'; }).join("") + '</div>' : "") +
        (m.brake ? '<p class="notice warn" style="margin-top:10px"><span aria-hidden="true">🛑</span><span>' + esc(m.brake) + '</span></p>' : "") +
        '<p class="tiny" style="margin-top:10px">병행 장점·단점·안전 증량 순서는 STEP 4의 <b>다중 종목 병행 분석</b> 카드에 있습니다.</p>' +
        '</div>';
      renderMultiSolve();
    }
  }

  /* ---------- 시간 부족 해법 3종 선택 ---------- */
  function renderMultiSolve() {
    var box = $("multiSolve5");
    if (!box) return;
    if (!window.MultiSport || S.sports.length < 2) { box.innerHTML = ""; return; }
    var sols = window.MultiSport.solutions({
      sports: S.sports, main: S.sportMain, sessions: S.sessions,
      sessionMin: S.sessionMin, level: S.level
    });
    if (!sols.length) { box.innerHTML = ""; return; }
    box.innerHTML = '<div class="card"><div class="row between">' +
      '<h3 class="card-title" style="margin:0">시간이 모자랄 때 · 해법 3</h3><span class="badge">하나 선택</span></div>' +
      '<p class="hint" style="margin:6px 0 10px">"불가"로 막지 않습니다. 고르면 주간·월간 배분이 그 자리에서 다시 짜입니다.</p>' +
      sols.map(function (s) {
        var on = (S.multiSolution || "auto") === s.id;
        return '<button type="button" class="sol-card' + (on ? " on" : "") + '" data-sol="' + s.id + '">' +
          '<span class="t"><span>' + esc(s.title) + '</span><span class="badge ' + (on ? "ok" : "gray") + '">' + (on ? "선택됨" : "선택") + '</span></span>' +
          '<span class="d">' + esc(s.detail) + '</span>' +
          '<span class="w">' + s.weekly.map(function (w) { return esc(w); }).join("<br>") + '</span>' +
          '<span class="e">' + esc(s.effect) + '</span></button>';
      }).join("") + '</div>';
  }

  /* ---------- 하체 · 러닝 안전선 ---------- */
  function renderRunSafety() {
    var box = $("runSafety5");
    if (!box) return;
    var hasRun = S.sports.indexOf("run") >= 0;
    var lower = S.sports.indexOf("weight") >= 0 || (S.goal && S.goal.priority && S.goal.priority.some(function (p) {
      return p === "thigh" || p === "ham" || p === "glute" || p === "midGlute";
    }));
    if (!hasRun || !lower) { box.innerHTML = ""; return; }
    box.innerHTML = '<div class="notice warn" style="margin-bottom:14px"><span aria-hidden="true">🏃</span><span><b>하체 · 러닝 안전선</b> · ' +
      esc(window.MultiSport.RUN_SAFETY) + '</span></div>';
  }

  /* ---------- DUP: 고중량 · 저중량 교차 ---------- */
  function renderDup() {
    var card = $("dupCard");
    if (!card) return;
    var allowed = S.level === "adv" || (S.goal && S.goal.id === "B");
    card.hidden = !allowed;
    var toggle = $("dupToggle");
    if (!allowed) {
      S.dup = false;
      if (toggle) toggle.checked = false;
      return;
    }
    if (toggle) toggle.checked = !!S.dup;
    var body = $("dupBody");
    if (!body) return;
    if (!S.dup) {
      body.innerHTML = '<p class="hint" style="margin-top:8px">켜면 이번 주 루틴을 <b>고중량일 · 저중량 고반복일</b>로 번갈아 다시 짜 보여 드립니다. 주 동작은 그대로 두고 중량·반복만 바뀝니다.</p>';
      return;
    }
    var q = window.Quests.build(S, S.goal, { dup: true });
    var d = q.dup;
    if (!d) { body.innerHTML = ""; return; }
    body.innerHTML = '<div class="dup-table">' + d.rows.map(function (r) {
      return '<div class="dup-row ' + (r.heavy ? "h" : "l") + '"><span class="dd">' + r.day + '</span><span class="dl">' + r.label +
        '</span><span class="dr">' + r.rep + '</span><span class="drt">' + r.rest + '</span></div>';
    }).join("") + '</div>' +
      '<p class="tiny" style="margin-top:8px">' + d.note + '</p>' +
      '<p class="notice warn" style="margin-top:8px"><span aria-hidden="true">⚠️</span><span>' + d.caution + '</span></p>';
  }

  /* ================= 촬영 건너뛰기 — 지금 체형을 그림으로 고르기 ================= */
  var SHAPES = {
    male: [
      { id: "slim", name: "마른 슬림형", desc: "폭이 좁고 선이 곧음", swr: 1.85, shMul: 0.92, hipMul: 1.02, leg: 0.004, cva: 0 },
      { id: "standard", name: "표준 균형형", desc: "상·하체 고르게", swr: 1.62, shMul: 1.00, hipMul: 1.10, leg: 0, cva: 0 },
      { id: "waist", name: "복부·허리 중심", desc: "허리 폭이 상대적으로 큼", swr: 1.28, shMul: 0.98, hipMul: 1.06, leg: -0.002, cva: -1 },
      { id: "upper", name: "넓은 상체형", desc: "어깨·등이 발달", swr: 1.95, shMul: 1.14, hipMul: 1.00, leg: 0, cva: 1 },
      { id: "hip", name: "하체·골반 중심", desc: "골반·엉덩이가 넓음", swr: 1.55, shMul: 0.94, hipMul: 1.30, leg: 0.004, cva: 0 }
    ],
    female: [
      { id: "slim", name: "마른 슬림형", desc: "폭이 좁고 선이 곧음", swr: 1.68, shMul: 0.92, hipMul: 1.04, leg: 0.004, cva: 0 },
      { id: "standard", name: "표준 균형형", desc: "상·하체 고르게", swr: 1.48, shMul: 1.00, hipMul: 1.18, leg: 0, cva: 0 },
      { id: "waist", name: "복부·허리 중심", desc: "허리 폭이 상대적으로 큼", swr: 1.18, shMul: 0.97, hipMul: 1.10, leg: -0.002, cva: -1 },
      { id: "upper", name: "넓은 상체형", desc: "어깨·등이 발달", swr: 1.78, shMul: 1.12, hipMul: 1.02, leg: 0, cva: 1 },
      { id: "hip", name: "하체·골반 중심", desc: "골반·엉덩이가 넓음", swr: 1.36, shMul: 0.93, hipMul: 1.34, leg: 0.004, cva: 0 }
    ]
  };

  function shapeList() { return SHAPES[S.gender] || SHAPES.male; }

  function shapeById(id) {
    var l = shapeList();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  function round3(v) { return Math.round(v * 1000) / 1000; }
  function round2(v) { return Math.round(v * 100) / 100; }

  function shapeBase() {
    return window.Analysis.selfReport(profile(), S.selfState || "normal").metrics;
  }

  /* 고른 예시 체형을 비율(fraction)로 바꿉니다 — 아바타·추천·타임라인 공통 출발선. */
  function shapeMetrics(sh) {
    var m = shapeBase();
    var out = {};
    Object.keys(m).forEach(function (k) { out[k] = m[k]; });
    var shF = m.shoulderFrac * sh.shMul;
    var waF = shF / sh.swr;
    var hipF = waF * sh.hipMul;
    out.shoulderFrac = round3(shF);
    out.waistFrac = round3(waF);
    out.hipFrac = round3(hipF);
    out.swr = round2(out.shoulderFrac / out.waistFrac);
    out.shoulderHip = round2(out.shoulderFrac / out.hipFrac);
    out.legRatio = Math.round((m.legRatio + (sh.leg || 0)) * 1000) / 1000;
    out.cva = Math.round(m.cva + (sh.cva || 0));
    return out;
  }

  function shapeParams(sh) {
    var m = shapeMetrics(sh);
    return {
      shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac,
      legRatio: m.legRatio, cva: m.cva
    };
  }

  function shapeName() {
    var sh = S.shapeId ? shapeById(S.shapeId) : null;
    return sh ? sh.name : "";
  }

  function shapeCardsHTML(compact) {
    var grid = '<div class="shape-grid">' + shapeList().map(function (sh) {
      var sel = S.shapeId === sh.id ? " sel" : "";
      return '<button type="button" class="shape-card' + sel + '" data-shape="' + sh.id + '">' +
        '<span class="fig-box"><svg viewBox="0 0 100 100" data-shape-fig="' + sh.id + '"></svg></span>' +
        '<b>' + sh.name + '</b><small>' + sh.desc + '</small></button>';
    }).join("") + '</div>';
    var note = '<p class="tiny" style="margin:4px 0 0">예시 비율입니다(측정값 아님). 나중에 영상·사진을 올리면 실제 비율로 다시 계산합니다.</p>';

    if (compact) {
      var open = S.shapeId ? " hidden" : "";
      return '<div class="card">' +
        '<div class="row between">' +
        '<h3 class="card-title" style="margin:0">출발선 체형 <span class="badge ' + (S.shapeId ? "ok" : "gray") + '">' + (shapeName() || "아직 안 고름") + '</span></h3>' +
        '<button type="button" class="btn btn-outline btn-sm" data-shape-toggle>' + (S.shapeId ? "바꾸기" : "고르기") + '</button></div>' +
        '<p class="hint" style="margin:6px 0 0">지금 체형과 가장 비슷한 그림을 고르면, 그 비율에서 목표까지의 변화를 계산합니다.</p>' +
        '<div class="shape-more" data-shape-grid' + open + ' style="margin-top:10px">' + grid + note + '</div>' +
        '</div>';
    }
    return '<div class="card">' +
      '<h3 class="card-title" style="margin:0">지금 내 체형과 가장 비슷한 그림은?</h3>' +
      '<p class="hint" style="margin:6px 0 10px">숫자 대신 그림으로 출발선을 고릅니다. 고른 체형에서 목표 체형까지의 변화를 계산해 드려요.</p>' +
      grid + note + '</div>';
  }

  function paintShapeFigs(scope) {
    if (!window.Avatar) return;
    qsa("[data-shape-fig]", scope).forEach(function (svg) {
      var sh = shapeById(svg.getAttribute("data-shape-fig"));
      if (sh) window.Avatar.render(svg, shapeParams(sh), null);
    });
  }

  function bindShapePick(el) {
    if (!el || el.dataset.boundShape) return;
    el.dataset.boundShape = "1";
    el.addEventListener("click", function (e) {
      var tg = e.target.closest("[data-shape-toggle]");
      if (tg) {
        var box = el.querySelector("[data-shape-grid]");
        if (box) {
          box.hidden = !box.hidden;
          tg.textContent = box.hidden ? (S.shapeId ? "바꾸기" : "고르기") : "접기";
        }
        return;
      }
      var b = e.target.closest("[data-shape]");
      if (!b) return;
      applyShape(b.dataset.shape);
    });
  }

  function renderShapePick(el, compact) {
    if (!el) return;
    el.innerHTML = shapeCardsHTML(compact);
    paintShapeFigs(el);
    bindShapePick(el);
  }

  function applyShape(id) {
    var sh = shapeById(id);
    if (!sh) return;
    S.shapeId = id;
    if (!S.scan) S.scan = window.Analysis.selfReport(profile(), S.selfState || "normal");
    S.scan.metrics = shapeMetrics(sh);
    S.scan.mode = "skip";
    S.scan.reliability = "자기 기록";
    S.scan.notes = [
      "촬영 없이 고른 체형 예시 '" + sh.name + "'의 비율을 출발선으로 썼습니다. 측정값이 아닙니다.",
      "원할 때 언제든 촬영을 추가하면 실제 비율로 바꿔 다시 볼 수 있습니다."
    ];
    S.rec = null; S.goal = null; S.lastParams = null;
    $("shapePick").hidden = true;
    goStep(4);
    toast("출발선을 '" + sh.name + "'(으)로 잡았습니다. 아래 그림에서 목표 체형을 골라 보세요.");
  }

  /* ================= STEP 4 ================= */
  function renderStep4() {
    if (!S.scan) { S.scan = window.Analysis.demo(profile()); }
    if (!S.scan.metrics) S.scan.metrics = window.Analysis.selfReport(profile(), S.selfState || "normal").metrics;
    if (!S.rec) S.rec = window.Recommend.build(S.scan.metrics, profile());

    renderBanner();
    renderMetrics();
    prepFigures();

    var pick4 = $("shapePick4");
    if (pick4) {
      var skipMode = S.scan.mode === "skip";
      pick4.hidden = !skipMode;
      if (!pick4.hidden) renderShapePick(pick4, true);
    }

    var p = S.rec.primary;
    $("recPrimary").innerHTML =
      '<div class="rec-head">' +
      figHTML(p, "lg") +
      '<div class="rec-copy"><span class="rec-rank">1순위 추천</span>' +
      '<h3 class="rec-title">' + p.code + ". " + p.name + '</h3>' +
      '<p class="rec-sub">' + p.tag + " · " + p.desc + '</p></div>' +
      '<span class="badge">AI 제안</span></div>' +
      '<ul class="rec-why">' +
      '<li><span class="lbl">관찰</span><span>' + p.why.obs + '</span></li>' +
      '<li><span class="lbl">이유</span><span>' + p.why.why + '</span></li>' +
      '<li><span class="lbl">기간</span><span>' + p.why.period + '</span></li>' +
      '<li><span class="lbl">리스크</span><span>' + p.why.risk + '</span></li>' +
      '</ul>' +
      '<div class="scores">' + scoreBars(p) + '</div>' +
      '<button type="button" class="btn btn-dark btn-sm" data-pick="' + p.id + '" style="margin-top:14px">이 방향으로 할게요</button>';

    $("recAlts").innerHTML = S.rec.alts.map(function (a) {
      return '<button type="button" class="alt-card" data-pick="' + a.id + '">' +
        figHTML(a, "sm") +
        '<span class="alt-body"><span class="t"><span>' + a.code + ". " + a.name + '</span><span class="badge gray">' + a.tag + '</span></span>' +
        '<span class="d">' + a.why.why + '</span></span></button>';
    }).join("");

    renderCatalog();
    paintFigures($("recPrimary"));
    paintFigures($("recAlts"));
    renderMulti();

    if (!S.bound4) {
      S.bound4 = true;
      $("recPrimary").addEventListener("click", pickHandler);
      $("recAlts").addEventListener("click", pickHandler);
      $("catalog").addEventListener("click", pickHandler);
    }
  }

  function scoreBars(p) {
    var rows = [
      ["가시속도", p.axes.speed], ["골격적합", p.axes.fit],
      ["실행가능성", p.axes.feas], ["종목정합", p.axes.sport]
    ];
    return rows.map(function (r) {
      return '<div class="score"><span>' + r[0] + '</span><span class="bar"><i style="width:' + Math.round(r[1] * 100) + '%"></i></span><span class="pct">' + Math.round(r[1] * 100) + '</span></div>';
    }).join("");
  }

  function renderBanner() {
    var b = $("modeBanner"), m = S.scan.mode;
    if (m === "skip") {
      b.innerHTML = '<div class="notice warn" style="margin-bottom:14px"><span>⏭</span><span><b>촬영 없이 진행 중</b>' + (shapeName() ? " · 출발선 '" + shapeName() + "'" : "") + ' · 예시 비율입니다. 바꾸고 싶으면 위 그림에서 다시 고르고, 실제 비율을 원하면 <button type="button" class="ghost" id="bannerScan" style="padding:2px 4px;font-size:12px;font-weight:800;color:#0f766e">스캔 추가하기 →</button></span></div>';
    } else if (m === "demo") {
      b.innerHTML = '<div class="notice" style="margin-bottom:14px"><span>🎬</span><span>샘플 데모로 보고 있습니다. 실제 내 기록으로 바꾸려면 <button type="button" class="ghost" id="bannerScan" style="padding:2px 4px;font-size:12px;font-weight:800;color:#0f766e">영상·사진 올리기 →</button></span></div>';
    } else if (m === "fallback") {
      b.innerHTML = '<div class="notice warn" style="margin-bottom:14px"><span>⚠️</span><span>간이 모드로 보고 있습니다(엔진 미연결). 다시 시도하려면 <button type="button" class="ghost" id="bannerScan" style="padding:2px 4px;font-size:12px;font-weight:800;color:#0f766e">스캔 추가하기 →</button></span></div>';
    } else {
      b.innerHTML = "";
    }
    var btn = $("bannerScan");
    if (btn) btn.addEventListener("click", function () { goStep(2); });

    $("modeNote").textContent = m === "skip"
      ? "촬영 없이 진행 중 · 예시 비율 기준 · 원할 때 언제든 스캔 추가 가능"
      : "";
  }

  function renderMetrics() {
    var m = S.scan.metrics || {};
    var items = [
      ["어깨/허리 폭 (SWR)", fmt(m.swr, 2), ""],
      ["어깨/골반 폭비", fmt(m.shoulderHip, 2), ""],
      ["하체 비율", fmt(m.legRatio, 2), ""],
      ["몸통/허리 폭비", fmt(m.torsoRatio, 2), ""],
      ["어깨 기울기", fmt(m.shoulderTilt, 1), "°"],
      ["목 위치(귀–어깨)", fmt(m.cva, 0), "°"]
    ];
    $("metricGrid").innerHTML = items.map(function (it) {
      return '<div class="metric"><span class="k">' + it[0] + '</span><span class="v num">' + it[1] + (it[2] ? "<small>" + it[2] + "</small>" : "") + '</span></div>';
    }).join("");

    var rel = S.scan.reliability || "—";
    var badge = $("reliabilityBadge");
    badge.textContent = "신뢰도 " + rel;
    badge.className = "badge " + (rel === "보통" ? "gray" : rel === "자기 기록" ? "warn" : "warn");

    if (S.scan.mode === "skip") {
      $("reliabilityLine").textContent = "사진 없이 고른 체형 예시" + (shapeName() ? "('" + shapeName() + "')" : "") + " 기준입니다. 측정값이 아닙니다.";
      $("reliabilityNote").textContent = "실제 비율은 영상을 올리면 같은 화면에서 바로 다시 계산됩니다.";
    } else if (S.scan.mode === "demo") {
      $("reliabilityLine").textContent = "샘플 데모 값입니다. 내 몸의 측정값이 아닙니다.";
      $("reliabilityNote").textContent = "";
    } else {
      $("reliabilityLine").textContent = "이번 스캔 신뢰도: " + rel + " · 절대 cm는 쓰지 않고 비율·추세만 봅니다.";
      $("reliabilityNote").textContent = "같은 조건(같은 거리·조명·복장)에서 다시 찍은 값과 비교할 때 의미가 생깁니다.";
    }
  }

  /* ---------- STEP 4 · 체형을 그림으로 (현재 흐린 회색 + 12주 후 색) ---------- */
  function figBase() {
    var m = S.scan && S.scan.metrics ? S.scan.metrics : null;
    if (!m) return null;
    return {
      shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac,
      legRatio: m.legRatio, cva: m.cva
    };
  }

  function figTarget(goal) {
    var base = figBase();
    if (!base || !goal || !goal.target) return base;
    var t = goal.target;
    return {
      shoulderFrac: base.shoulderFrac * (1 + (Number(t.shoulder) || 0)),
      waistFrac: base.waistFrac * (1 + (Number(t.waist) || 0)),
      hipFrac: base.hipFrac * (1 + (Number(t.hip) || 0)),
      legRatio: base.legRatio, cva: base.cva
    };
  }

  var FIG = { now: null, goals: {} };

  function prepFigures() {
    FIG.now = figBase();
    FIG.goals = {};
    if (!S.rec) return;
    S.rec.all.forEach(function (g) { FIG.goals[g.id] = figTarget(g); });
  }

  function figHTML(goal, size) {
    var cls = "fig-box" + (size ? " " + size : "");
    if (!goal || !goal.id || !FIG.goals[goal.id]) return '<span class="' + cls + ' empty" aria-hidden="true">🔒</span>';
    return '<span class="' + cls + '" aria-hidden="true">' +
      '<svg class="fig-now" viewBox="0 0 100 100" data-fig="' + goal.id + '" data-var="now"></svg>' +
      '<svg class="fig-next" viewBox="0 0 100 100" data-fig="' + goal.id + '" data-var="next"></svg>' +
      '</span>';
  }

  function paintFigures(scope) {
    if (!window.Avatar || !scope) return;
    qsa("[data-fig]", scope).forEach(function (svg) {
      var id = svg.getAttribute("data-fig");
      var p = svg.getAttribute("data-var") === "now" ? FIG.now : FIG.goals[id];
      if (p) window.Avatar.render(svg, p, null);
    });
  }

  function renderCatalog() {
    var items = [];
    var byId = {};
    S.rec.all.forEach(function (a) { byId[a.id] = a; });

    ["A", "B", "C", "D", "E"].forEach(function (id) {
      var a = byId[id];
      if (id === "D" && !a) {
        items.push({ id: "D", name: "종목 특화 · 수영/러닝/골프·라켓/웨이트", desc: "주종목을 고르면 열립니다. STEP 1에서 주종목을 선택하세요.", disabled: true, goal: null });
        return;
      }
      if (!a) return;
      items.push({ id: a.id, code: a.code, name: a.name, desc: a.why.why, tag: a.tag, rank: a.rank, goal: a });
    });
    if (S.gender === "female" && byId.F) {
      var f = byId.F;
      items.push({ id: f.id, code: f.code, name: f.name, desc: f.why.why, tag: f.tag, rank: f.rank, goal: f });
    }

    $("catalog").innerHTML = items.map(function (it) {
      var sel = S.goal && S.goal.id === it.id;
      return '<button type="button" class="cat-item' + (sel ? " selected" : "") + '"' + (it.disabled ? " disabled" : "") + ' data-pick="' + it.id + '">' +
        figHTML(it.goal, "md") +
        '<span class="radio"></span>' +
        '<span class="cat-body"><span class="t">' + (it.code ? it.code + ". " : "") + it.name +
        (it.rank === 1 ? '<span class="tagline">추천 1순위</span>' : "") + '</span>' +
        '<span class="d">' + it.desc + '</span></span></button>';
    }).join("");
    paintFigures($("catalog"));
  }

  function pickHandler(e) {
    var b = e.target.closest("[data-pick]");
    if (!b || b.disabled) return;
    var id = b.dataset.pick;
    var found = S.rec.all.filter(function (a) { return a.id === id; })[0];
    if (!found) { toast("이 방향은 STEP 1의 주종목을 고르면 열립니다."); return; }
    S.goal = found;
    qsa(".cat-item").forEach(function (x) { x.classList.toggle("selected", x.dataset.pick === id); });
    refreshCTA();
    toast(found.code + ". " + found.name + " 방향을 골랐습니다.");
  }

  /* ================= STEP 5 ================= */
  function K() {
    var f = { 1: 0.55, 2: 0.80, 3: 1.00, 4: 1.12, 5: 1.20 }[S.effort.freq] || 1;
    var d = { "0": 0.70, "50": 0.85, "80": 1.00, "100": 1.08 }[S.effort.diet] || 1;
    var s = { hi: 1.00, mid: 0.95, lo: 0.88 }[S.effort.sleep] || 1;
    return clamp(f * d * s, 0.60, 1.25);
  }

  function deltaAt(metric, t) {
    if (!S.goal) return 0;
    var target = Math.abs(S.goal.target[metric] || 0);
    if (!target || t <= 0) return 0;
    var rate = target / 12;
    var capT = Math.min(CAPABS[metric], CAP12[metric] * (t / 12));
    return clamp(rate * K() * t, 0, capT);
  }

  function paramsAt(t) {
    var m = S.scan.metrics;
    return {
      shoulderFrac: m.shoulderFrac * (1 + deltaAt("shoulder", t)),
      waistFrac: m.waistFrac * (1 - deltaAt("waist", t)),
      hipFrac: m.hipFrac * (1 + deltaAt("hip", t)),
      legRatio: m.legRatio,
      cva: m.cva
    };
  }

  function renderStep5() {
    if (!S.scan.metrics) S.scan.metrics = window.Analysis.selfReport(profile(), S.selfState || "normal").metrics;
    if (!S.goal) {
      if (S.rec) { S.goal = S.rec.primary; } else { S.goal = null; }
    }
    if (!S.goal) { toast("먼저 목표를 선택해 주세요."); goStep(4); return; }

    $("goalName").textContent = S.goal.name;
    renderRoadmap();
    renderRunSafety();
    syncTimeUI();
    renderMulti();
    renderTimeline(true);
    renderQuests();
    renderDup();
    renderCustom();
    renderTitles();
    renderRank();
    renderAttendance();
    updateRecordUI();

    if (!S.bound5) {
      S.bound5 = true;
      $("timeSlider").addEventListener("input", function () { S.timeIdx = Number(this.value); renderTimeline(); });
      ["selFreq", "selDiet", "selSleep"].forEach(function (id) {
        $(id).addEventListener("change", function () {
          S.effort.freq = Number($("selFreq").value);
          S.effort.diet = $("selDiet").value;
          S.effort.sleep = $("selSleep").value;
          renderTimeline();
        });
      });
      $("timeQuick5").addEventListener("click", function (e) {
        var b = e.target.closest("[data-min]"); if (!b) return;
        applySessionMin(Number(b.dataset.min), "quick");
      });
      $("roadmapBanner5").addEventListener("click", function (e) {
        var b = e.target.closest("[data-rm]"); if (!b) return;
        applySessionMin(Number(b.dataset.rm), "roadmap5");
      });
      $("dupToggle").addEventListener("change", function () {
        S.dup = !!this.checked;
        renderDup();
        toast(S.dup ? "DUP 켜짐 — 고중량일과 저중량 고반복일을 번갈아 둡니다." : "DUP 꺼짐 — 기본 주간 루틴으로 돌아갑니다.");
      });
      $("multiSolve5").addEventListener("click", function (e) {
        var b = e.target.closest("[data-sol]"); if (!b) return;
        S.multiSolution = (S.multiSolution === b.dataset.sol) ? "auto" : b.dataset.sol;
        renderMulti();
        toast(S.multiSolution === "auto" ? "기본 배분으로 돌아왔습니다." : "선택한 해법으로 주간·월간 배분을 다시 짰습니다.");
      });
      [["timeRange5", "range5"], ["timeNum5", "num5"]].forEach(function (pair) {
        var id = pair[0], src = pair[1];
        $(id).addEventListener("input", function () { applySessionMin(this.value, src, false); });
        $(id).addEventListener("change", function () { applySessionMin(this.value, src, true); });
        $(id).addEventListener("blur", function () { applySessionMin(this.value, src, true); });
      });
      ["actualMin", "actualMinCustom"].forEach(function (id) {
        $(id).addEventListener("input", function () {
          var v = parseFloat(this.value);
          if (isNaN(v)) return;
          setActual(v, this);
        });
        $(id).addEventListener("change", function () {
          var v = parseFloat(this.value);
          setActual(isNaN(v) ? S.sessionMin : v, this);
        });
      });
      $("btnActualTarget").addEventListener("click", function () {
        setActual(S.sessionMin, $("actualMin"));
        toast("목표 " + S.sessionMin + "분으로 채웠습니다. 다르면 숫자를 고쳐 주세요.");
      });
      $("btnSaveRecord").addEventListener("click", saveRecord);
      $("btnBackup").addEventListener("click", downloadBackup);
      $("btnRestore").addEventListener("click", function () { $("restoreFile").click(); });
      $("restoreFile").addEventListener("change", function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var input = this;
        var reader = new FileReader();
        reader.onload = function () {
          var r = window.Progress ? window.Progress.importText(reader.result) : { ok: false, reason: "저장소를 불러오지 못했습니다." };
          if (r.ok) {
            toast("기록 " + r.days + "일을 불러왔어요" + (r.added ? " (+" + r.added + "일 추가)" : ""));
            renderAttendance();
          } else {
            toast(r.reason || "불러오지 못했습니다.");
          }
          input.value = "";
        };
        reader.onerror = function () { toast("파일을 읽지 못했습니다."); input.value = ""; };
        reader.readAsText(f);
      });
    }
    $("selFreq").value = String(S.effort.freq);
    $("selDiet").value = String(S.effort.diet);
    $("selSleep").value = S.effort.sleep;
  }

  function renderTimeline(initial) {
    var i = S.timeIdx, t = TIMES[i];
    var params = paramsAt(t);
    var svg = $("avatar");
    if (initial || !S.lastParams) window.Avatar.render(svg, params, S.faceURL);
    else if (S.lastParams) window.Avatar.morph(svg, S.lastParams, params, S.faceURL, t === 0 ? 400 : 650);
    S.lastParams = params;

    qsa("#timeTicks span").forEach(function (s, k) { s.classList.toggle("on", k === i); });

    var m = S.scan.metrics;
    var swrNow = m.swr || (m.shoulderFrac / m.waistFrac);
    var swrT = (m.shoulderFrac * (1 + deltaAt("shoulder", t))) / (m.waistFrac * (1 - deltaAt("waist", t)));
    var dW = deltaAt("waist", t) * 100, dS = deltaAt("shoulder", t) * 100, dH = deltaAt("hip", t) * 100;

    $("timeReadout").innerHTML =
      '<div><span class="k">SWR</span><span class="v num">' + swrT.toFixed(2) + '</span><span class="tiny">현재 ' + swrNow.toFixed(2) + '</span></div>' +
      '<div><span class="k">허리 폭</span><span class="v num">' + (dW > 0.05 ? "−" + dW.toFixed(1) + "%" : "0%") + '</span><span class="tiny">현재 대비</span></div>' +
      '<div><span class="k">엉덩이 폭</span><span class="v num">' + (dH > 0.05 ? "+" + dH.toFixed(1) + "%" : (dS > 0.05 ? "+" + dS.toFixed(1) + "%" : "0%")) + '</span><span class="tiny">현재 대비</span></div>';

    var note;
    if (i === 0) note = "이번 기록이 기준선입니다. 같은 조건에서 다시 찍은 값과 비교할 때 의미가 생깁니다.";
    else if (i === 1) note = (dW + dH) < 0.6
      ? "4주 변화는 측정 오차 안입니다. 눈에 잘 띄지 않는 것이 정상입니다."
      : "4주는 측정 오차의 2배 이내 — 아직 눈에 잘 띄지 않습니다.";
    else if (i === 2) note = "허리 폭 −" + dW.toFixed(1) + "% — 옷핏으로 체감되는 크기입니다. 12주 상한을 넘지 않습니다.";
    else if (i === 3) note = "SWR " + swrT.toFixed(2) + " — 6개월 지점입니다. 이후 값은 밴드(±30%)로만 봅니다.";
    else note = "1년 값은 체지방 여지에 따라 달라집니다. 단일 숫자가 아니라 밴드로만 보세요.";

    $("timeNote").textContent = note;

    var k = K();
    $("effortBadge").textContent = "K " + k.toFixed(2);
    var weeks = 12 / k;
    var arr;
    if (weeks > 52) arr = "이 조합에서는 1년 이상 걸립니다. 기간을 늘리거나 목표를 낮추는 쪽을 권합니다.";
    else if (weeks > 16) arr = "예상 도달 약 " + Math.round(weeks) + "주 — 12주 목표보다 늦습니다. 빈도나 식단을 올리면 앞당겨집니다.";
    else if (weeks < 10) arr = "예상 도달 약 " + Math.round(weeks) + "주 — 12주보다 " + Math.round(12 - weeks) + "주 빠릅니다. 이 이상은 회복·부상 위험으로 더 빨라지지 않습니다.";
    else arr = "예상 도달 약 " + Math.round(weeks) + "주 — 12주 기준과 같습니다.";
    $("arrivalText").textContent = arr + " (목표: " + S.goal.name + ")";
  }

  function renderQuests() {
    var q = window.Quests.build(S, S.goal);
    S.plan = q.plan;
    var mainGroup = q.daily.filter(function (g) { return g.key === "main"; })[0];
    S.customMain = mainGroup ? mainGroup.items.slice() : [];
    if ($("questPlanBadge")) $("questPlanBadge").textContent = q.plan.target + "분 · " + q.daily.length + "단계";
    $("questStages").innerHTML = q.stages.map(function (st) {
      var badge = st.state === "active" ? '<span class="badge ok">진행 중</span>' : '<span class="badge gray">잠김</span>';
      return '<div class="quest-stage ' + (st.state === "active" ? "active" : "locked") + '">' +
        '<div class="qs-head"><b>' + st.n + " · " + st.title + '</b>' + badge + '</div>' +
        '<p class="qs-main">' + st.main + '</p>' +
        '<div class="qs-meta"><span class="badge gray">' + st.period + '</span><span class="badge gray">' + st.volume + '</span></div>' +
        (st.locked ? '<p class="qs-lock">🔒 ' + st.locked + '</p>' : '<p class="qs-lock" style="color:#067647">해금 조건 · ' + st.unlock + '</p>') +
        '</div>';
    }).join("") + '<p class="tiny" style="margin:2px 0 0">' + q.note + ' · 환경: <b>' + q.envLabel + '</b> · 수준: <b>' + q.levelLabel + '</b></p>';

    /* 본운동은 세트 버튼으로 1세트씩 체크하고, 옆 초 버튼으로 휴식을 시작합니다. */
    S.setTotals = {};
    var planSig = q.plan.target + "|" + (S.customMain || []).map(function (it) { return it.name; }).join(",");
    if (S.setSig && S.setSig !== planSig) {
      Object.keys(S.setMap).forEach(function (k) { if (k.indexOf("main") === 0) delete S.setMap[k]; });
      if (window.Progress) window.Progress.saveSets(S.setMap);
    }
    S.setSig = planSig;
    var restSec = q.plan.micro ? [20, 30] : [60, 90];

    $("dailyList").innerHTML = q.daily.map(function (g) {
      return '<div class="phase">' +
        '<div class="phase-head"><span class="phase-n">' + g.n + '</span><span>' + g.title + '</span><span class="badge gray" style="margin-left:auto;font-weight:700">' + g.time + '</span></div>' +
        (g.tip ? '<p class="phase-tip">' + g.tip + '</p>' : '') +
        '<ul class="daily">' + g.items.map(function (d, i) {
          var key = g.key + i;
          var guide = '<button type="button" class="ex-info" data-guide="' + esc(d.name) + '" aria-label="' + esc(d.name) + ' 자세 보기" title="자세 보기">?</button>';
          if (g.key !== "main") {
            var id = "q" + key;
            return '<li class="q-item" data-item="' + key + '"><input type="checkbox" id="' + id + '" data-quest="1"><label for="' + id + '"><b>' + d.name + '</b><small>' + d.detail + '</small></label>' + guide + '</li>';
          }
          var total = setsOf(d.detail, q.plan.micro);
          S.setTotals[key] = total;
          var done = Math.min(Number(S.setMap[key] || 0), total);
          var pips = "";
          for (var si = 1; si <= total; si++) {
            pips += '<button type="button" class="set-pip' + (si <= done ? " on" : "") + '" data-item="' + key + '" data-set="' + si + '" aria-pressed="' + (si <= done ? "true" : "false") + '" aria-label="' + esc(d.name) + " " + si + '세트 완료">' + si + '</button>';
          }
          return '<li class="q-item has-sets' + (total > 0 && done >= total ? " done" : "") + '" data-item="' + key + '" data-main="1">' +
            '<div class="q-top"><b>' + d.name + '</b>' + guide + '</div>' +
            '<small>' + d.detail + '</small>' +
            '<div class="set-row">' +
            '<div class="set-pips" role="group" aria-label="' + esc(d.name) + ' 세트 완료">' + pips + '</div>' +
            '<span class="set-count">' + done + "/" + total + '</span>' +
            '<span class="set-rest"><button type="button" class="rest-mini" data-rest="' + restSec[0] + '">⏱ ' + restSec[0] + '초</button>' +
            '<button type="button" class="rest-mini" data-rest="' + restSec[1] + '">' + restSec[1] + '초</button></span>' +
            '</div></li>';
        }).join('') + '</ul></div>';
    }).join("");

    var boxes = qsa("#dailyList input[type=checkbox]");
    boxes.forEach(function (cb) {
      cb.addEventListener("change", function () {
        countDaily();
        celebrateFirstQuest();
      });
    });

    if (!S.boundSets) {
      S.boundSets = true;
      $("dailyList").addEventListener("click", function (e) {
        var pip = e.target.closest("[data-set]");
        if (pip) { e.preventDefault(); e.stopPropagation(); setPip(pip.dataset.item, Number(pip.dataset.set)); return; }
        var rb = e.target.closest("[data-rest]");
        if (rb) { e.preventDefault(); e.stopPropagation(); startRest(Number(rb.dataset.rest)); }
      });
    }
    countDaily();

    if (!S.boundGuideList) {
      S.boundGuideList = true;
      $("dailyList").addEventListener("click", function (e) {
        var b = e.target.closest("[data-guide]");
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        openGuide(b.dataset.guide);
      });
    }

    if ($("planSum")) {
      $("planSum").innerHTML = "단계 시간 합계 <b>" + q.plan.total + "분</b> · 입력하신 <b>" + q.plan.target + "분</b>에 맞춰 다시 계산했습니다." +
        (q.plan.micro
          ? " 마이크로 루틴 — " + planBreakText(q.plan) + ". 운동 이름을 누르면 자세가 열립니다."
          : q.plan.short
            ? " 초단축 모드 — 체온·가동성 2분 + 핵심 " + q.mainCount + "종목 + 쿨다운 1분. 운동 이름을 누르면 자세가 열립니다."
            : " 본운동 " + q.mainCount + "종목 · 단계 " + q.daily.length + "개. 운동 이름을 누르면 자세가 열립니다.") +
        (q.plan.micro
          ? " 본운동은 세트 번호를 누르면 완료, 옆 <b>20·30초</b> 버튼으로 짧은 휴식을 시작합니다."
          : " 본운동은 세트 번호를 누르면 완료, 옆 <b>60·90초</b> 버튼으로 휴식을 시작합니다.");
    }
    syncTimeUI();
    updateRecordUI();
  }

  /* ---------- 세트 체크 ---------- */
  function setsOf(detail, micro) {
    var s = String(detail || "");
    var m = /^(\d+)\s*[×xX]\s*/.exec(s);
    if (m) return clamp(Number(m[1]), 1, 8);
    m = /^(\d+)\s*세트/.exec(s);
    if (m) return clamp(Number(m[1]), 1, 8);
    m = /^(\d+)\s*분/.exec(s);
    if (m) return 1;            // 이어서 하는 유산소·수영 시간 블록은 1회로 봅니다.
    m = /^(\d+)\s*회/.exec(s);
    if (m) return clamp(Number(m[1]), 1, 8);
    if (micro) return 1;
    return 3;
  }

  function setPip(key, k) {
    var total = S.setTotals[key] || 0;
    if (!total) return;
    var cur = Math.min(Number(S.setMap[key] || 0), total);
    var next = (k === cur) ? k - 1 : k;
    next = Math.max(0, Math.min(next, total));
    if (next > 0) S.setMap[key] = next; else delete S.setMap[key];
    if (window.Progress) window.Progress.saveSets(S.setMap);
    var li = $("dailyList").querySelector('[data-item="' + key + '"]');
    if (li) {
      qsa(".set-pip", li).forEach(function (p) {
        var on = Number(p.dataset.set) <= next;
        p.classList.toggle("on", on);
        p.setAttribute("aria-pressed", on ? "true" : "false");
      });
      var c = li.querySelector(".set-count");
      if (c) c.textContent = next + "/" + total;
      li.classList.toggle("done", next >= total);
    }
    countDaily();
    if (next >= total) {
      toast("세트 완료 — 옆 초 버튼으로 휴식을 시작하세요.");
      celebrateFirstQuest();
    }
  }

  function countDaily() {
    var items = qsa("#dailyList .q-item");
    var n = 0;
    items.forEach(function (li) {
      if (li.dataset.main === "1") {
        var key = li.dataset.item, total = S.setTotals[key] || 0;
        if (total > 0 && Number(S.setMap[key] || 0) >= total) n++;
      } else {
        var cb = li.querySelector("input[type=checkbox]");
        if (cb && cb.checked) n++;
      }
    });
    var el = $("dailyCount");
    if (el) el.textContent = n + "/" + items.length;
    updateSetSummary();
    return n;
  }

  function celebrateFirstQuest() {
    if (S.questDone) return;
    var el = $("dailyCount");
    var n = Number(String(el ? el.textContent : "0/0").split("/")[0]) || 0;
    if (n < 1) return;
    S.questDone = true;
    toast("칭호 획득: 첫 퀘스트 클리어 🎉");
    renderTitles();
    renderRank();
  }

  /* ---------- 내 루틴 직접 수정 + 코치 검토 ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function ensureCustomRows() {
    if (S.custom.rows.length) return;
    S.custom.rows = (S.customMain || []).slice(0, 4).map(function (it) {
      return { name: it.name, sets: (it.detail.split(" · ")[0] || "3×10") };
    });
    if (!S.custom.rows.length) S.custom.rows = [{ name: "", sets: "" }];
  }

  function bindCustom() {
    S.boundCustom = true;
    $("btnCustomToggle").addEventListener("click", function () {
      S.custom.open = !S.custom.open;
      $("customPanel").hidden = !S.custom.open;
      this.textContent = S.custom.open ? "패널 접기" : "내 방식대로 루틴 직접 수정/입력하기";
      renderCustom();
      if (S.custom.open) $("customPanel").scrollIntoView({ block: "nearest" });
    });
    $("btnCustomAdd").addEventListener("click", function () {
      S.custom.rows.push({ name: "", sets: "" });
      renderCustom();
    });
    $("exSearch").addEventListener("input", function () { renderExSearch(this.value); });
    $("exSearch").addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      var first = $("exResults").querySelector("[data-ex]");
      if (first) { addExerciseToRows(first.dataset.ex); openGuide(first.dataset.ex); }
    });
    $("exResults").addEventListener("click", function (e) {
      var b = e.target.closest("[data-ex]"); if (!b) return;
      addExerciseToRows(b.dataset.ex);
      openGuide(b.dataset.ex);
      if ($("exSearch")) $("exSearch").value = "";
      this.hidden = true;
      this.innerHTML = "";
    });
    // 바깥을 누르면 자동완성 목록이 닫힙니다.
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (t && t.closest && (t.closest(".ex-search") || t.closest(".ac-wrap"))) return;
      if ($("exResults")) $("exResults").hidden = true;
      qsa("#customRows .ac-list").forEach(function (l) { l.hidden = true; });
    });
    $("customRows").addEventListener("input", function (e) {
      var t = e.target.closest("[data-ri]"); if (!t) return;
      S.custom.rows[Number(t.dataset.ri)][t.dataset.k] = t.value;
      if (t.dataset.k === "name") showRowAC(t);
    });
    $("customRows").addEventListener("focusin", function (e) {
      var t = e.target.closest("[data-k=name]"); if (!t) return;
      if (String(t.value || "").trim()) showRowAC(t);
    });
    $("customRows").addEventListener("click", function (e) {
      var g = e.target.closest("[data-guide]");
      if (g) { e.preventDefault(); openGuide(g.dataset.guide); return; }
      var item = e.target.closest(".ac-item");
      if (item) {
        e.preventDefault();
        var ri = Number(item.dataset.ri);
        S.custom.rows[ri].name = item.dataset.ex;
        renderCustom();
        openGuide(item.dataset.ex);
        return;
      }
      var b = e.target.closest("[data-del]"); if (!b) return;
      if (S.custom.rows.length <= 1) return;
      S.custom.rows.splice(Number(b.dataset.del), 1);
      renderCustom();
    });
    $("btnReview").addEventListener("click", function () {
      S.custom.review = reviewRoutine();
      renderReview();
    });
    $("btnCustomGo").addEventListener("click", function () {
      S.custom.started = true;
      $("customResult").hidden = false;
      $("customResult").scrollIntoView({ block: "nearest" });
      toast("이 루틴으로 진행합니다. 끝나면 결과만 남겨 주세요.");
    });
    ["perfChips", "condChips"].forEach(function (id) {
      $(id).addEventListener("click", function (e) {
        var b = e.target.closest("[data-val]"); if (!b) return;
        qsa(".chip", this).forEach(function (x) {
          var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
        });
        if (id === "perfChips") S.custom.perf = b.dataset.val; else S.custom.cond = b.dataset.val;
      });
    });
    $("btnSaveCustom").addEventListener("click", function () {
      S.custom.done = true;
      S.custom.note = $("customNote").value || "";
      this.textContent = "저장됨 ✓";
      saveRecord();
      $("reviewBox").insertAdjacentHTML("afterbegin",
        '<div class="notice ok" style="margin-bottom:8px"><span>✅</span><span>내 루틴과 수행 기록(실제 ' + actualMinutes() + '분)을 담았습니다. 후기 리포트에 함께 들어갑니다.</span></div>');
      toast("기록 저장 — 후기 리포트에 함께 담깁니다.");
    });
  }

  function renderCustom() {
    if (!S.boundCustom) bindCustom();
    updateRecordUI();
    var hint = $("customHint");
    if (hint) {
      hint.innerHTML = S.level === "adv"
        ? "상급은 자기 루틴이 있습니다. 추천과 달라도 <b>수정을 요구하지 않고 그대로 둡니다</b>. 부상·과부하 신호만 부드럽게 짚고, 수행 결과를 학습 데이터로 저장합니다."
        : "추천 루틴을 그대로 써도 되고, 본인 방식으로 바꿔도 됩니다. 위 <b>체온·가동성·웜업 세트</b>는 그대로 두고 <b>본운동만</b> 바꿉니다. 바꾸면 코치 관점의 보완점만 알려 드리고, 결정은 본인이 합니다.";
    }
    var rev = $("btnReview");
    if (rev) rev.textContent = S.level === "adv" ? "부상·과부하만 점검" : "코치 검토받기";
    if (!S.custom.open) return;
    ensureCustomRows();
    $("customRows").innerHTML = S.custom.rows.map(function (r, i) {
      return '<div class="custom-row">' +
        '<div class="ac-wrap"><input type="text" data-ri="' + i + '" data-k="name" value="' + esc(r.name) + '" placeholder="종목 (예: 맨몸 스쿼트)" aria-label="종목" autocomplete="off">' +
        '<div class="ac-list" data-ac="' + i + '" hidden></div></div>' +
        '<input type="text" data-ri="' + i + '" data-k="sets" value="' + esc(r.sets) + '" placeholder="3×10" aria-label="세트·반복">' +
        '<button type="button" class="ex-info" data-guide="' + esc(r.name) + '" aria-label="자세 보기" title="자세 보기">?</button>' +
        '<button type="button" class="del" data-del="' + i + '" aria-label="이 동작 삭제">✕</button></div>';
    }).join("");
    renderReview();
    $("customResult").hidden = !S.custom.started;
  }

  function renderExSearch(q) {
    var box = $("exResults");
    if (!box) return;
    var raw = String(q || "").trim();
    if (!raw) { box.hidden = true; box.innerHTML = ""; return; }
    var hits = window.Exercises ? window.Exercises.search(raw, 8) : [];
    box.innerHTML = hits.length
      ? hits.map(function (r) {
        return '<button type="button" class="ac-item" data-ex="' + esc(r.ex.name) + '">' +
          '<span class="ac-name">' + esc(r.ex.name) + '</span>' +
          '<span class="ac-meta">' + esc(r.ex.cat) + ' · ' + esc(window.Exercises.envText(r.ex)) + '</span></button>';
      }).join("")
      : '<div class="ac-empty">찾지 못했습니다. "가슴 미는", "어깨 뒤", "ㅅㅋㅌ"처럼 적어 보세요.</div>';
    box.hidden = false;
  }

  function showRowAC(input) {
    var i = Number(input.dataset.ri);
    var list = $("customRows").querySelector('[data-ac="' + i + '"]');
    if (!list) return;
    var q = input.value;
    if (!String(q || "").trim()) { list.hidden = true; list.innerHTML = ""; return; }
    var hits = window.Exercises ? window.Exercises.search(q, 5) : [];
    list.innerHTML = hits.length
      ? hits.map(function (r) {
        return '<button type="button" class="ac-item" data-ri="' + i + '" data-ex="' + esc(r.ex.name) + '">' +
          '<span class="ac-name">' + esc(r.ex.name) + '</span>' +
          '<span class="ac-meta">' + esc(r.ex.cat) + ' · ' + esc(window.Exercises.envText(r.ex)) + '</span></button>';
      }).join("")
      : '<div class="ac-empty">일치하는 운동이 없습니다.</div>';
    list.hidden = false;
  }

  function renderReview() {
    var box = $("reviewBox");
    if (!S.custom.review) { box.innerHTML = ""; return; }
    box.innerHTML = S.custom.review.map(function (r) {
      var ico = r.lv === "warn" ? "⚠️" : r.lv === "ok" ? "✅" : "💡";
      return '<div class="review-item ' + r.lv + '"><span>' + ico + '</span><span>' + r.text + '</span></div>';
    }).join("") + '<p class="tiny">최종 결정은 본인 몫입니다. 이대로 진행해도 됩니다.</p>';
  }

  function reviewRoutine() {
    var items = S.custom.rows.filter(function (r) { return (r.name || "").trim(); });
    var text = items.map(function (r) { return r.name + " " + r.sets; }).join(" ");
    var out = [];
    var has = function (re) { return re.test(text); };
    if (!items.length) return [{ lv: "warn", text: "동작을 1개 이상 입력해 주세요." }];

    // 상급 자율 루틴: 추천과 달라도 수정을 요구하지 않고, 부상·과부하 신호만 부드럽게 짚습니다.
    if (S.level === "adv") {
      var setsSum = 0, manySets = false;
      items.forEach(function (r) {
        var m1 = /(\d+)\s*[×xX*]\s*\d+/.exec(r.sets || "");
        var s1 = /(\d+)\s*세트/.exec(r.sets || "");
        var v = m1 ? Number(m1[1]) : (s1 ? Number(s1[1]) : 0);
        setsSum += v;
        if (v >= 5) manySets = true;
      });
      var soft = [];
      if (setsSum > 24) soft.push({ lv: "warn", text: "총 " + setsSum + "세트는 이번 주 다른 날 볼륨과 겹칠 수 있습니다. 다음 날 회복을 보고 세트를 나눠 보세요." });
      if (manySets) soft.push({ lv: "info", text: "한 동작 5세트 이상은 회복이 밀릴 수 있습니다. 다음 주 컨디션을 보고 조정하세요." });
      soft.push({ lv: "info", text: "루틴은 그대로 저장합니다. 추천 루틴과 달라도 수정을 요구하지 않습니다." });
      soft.push({ lv: "warn", text: "다음 신호가 있으면 그날은 볼륨을 낮추세요 — 통증, 수면 부족, 같은 부위가 이틀 이상 아픔." });
      return soft;
    }

    if (has(/스쿼트|데드|프레스|로우|풀업|힙/)) {
      out.push({ lv: "info", text: "본운동 첫 동작은 50~60% 가벼운 세트로 1세트 먼저 하세요. 위 3단계 웜업 세트와 이어집니다." });
    }
    var push = has(/푸시업|프레스|딥스|숄더|벤치/);
    var pull = has(/로우|풀업|풀다운|수건|랫풀/);
    if (push && !pull) out.push({ lv: "warn", text: "미는 동작만 있고 당기는 동작이 없습니다. 수건 로우·랫풀다운·케이블 로우 중 1개를 넣어 어깨 균형을 맞추세요." });
    if (pull && !push) out.push({ lv: "warn", text: "당기는 동작만 있습니다. 푸시업·체스트 프레스 중 1개를 넣으면 균형이 맞습니다." });
    if (!has(/스쿼트|런지|레그|힙|브리지|데드|계단|스텝/)) out.push({ lv: "warn", text: "하체 동작이 없습니다. 스쿼트·힙 브리지·스텝업 중 1개를 권합니다." });
    if (!has(/플랭크|버드독|데드버그|크런치|코어/)) out.push({ lv: "info", text: "코어 1개(플랭크·버드독)를 넣으면 허리 부담이 줄어듭니다." });

    var total = 0, high = false;
    items.forEach(function (r) {
      var m = /(\d+)\s*[×xX*]\s*\d+/.exec(r.sets || "");
      if (m) { total += Number(m[1]); if (Number(m[1]) >= 5) high = true; return; }
      var s = /(\d+)\s*세트/.exec(r.sets || "");
      if (s) { total += Number(s[1]); if (Number(s[1]) >= 5) high = true; }
    });
    if (total > 20) out.push({ lv: "warn", text: "총 " + total + "세트로 많습니다. 처음·복귀 구간은 12~16세트부터 시작하세요." });
    if (high) out.push({ lv: "info", text: "한 동작 5세트 이상은 회복이 밀릴 수 있습니다. 4세트 이하를 권합니다." });

    if (S.envs.length === 1 && S.envs[0] === "home" && has(/바벨|머신|레그프레스|케이블|랫풀/)) {
      out.push({ lv: "warn", text: "집(맨몸) 환경에 없는 기구가 있습니다. 맨몸 스쿼트·수건 로우로 바꾸면 그대로 할 수 있습니다." });
    }
    var plan = S.plan || planInfo(S.sessionMin);
    if (plan && total > Math.max(6, Math.round(plan.main / 1.2))) {
      out.push({ lv: "info", text: plan.target + "분 계획의 본운동 시간은 " + plan.main + "분입니다. 지금 " + total + "세트는 빡빡하니 " + Math.max(4, Math.floor(plan.main / 2)) + "~" + Math.max(6, Math.round(plan.main / 1.5)) + "세트로 줄이거나 시간을 늘리세요." });
    }

    if (!out.length) out.push({ lv: "ok", text: "큰 보완점은 없습니다. 웜업 → 본운동 → 쿨다운 순서와 통증 0만 지키세요." });
    out.push({ lv: "info", text: "이 루틴은 평가가 아니라 계획입니다. 통증이 있으면 그 부위는 멈추고 대체 동작으로 바꾸세요." });
    return out;
  }

  function renderTitles() {
    var q = window.Quests.build(S, S.goal || { priority: ["core"] });
    $("titleBox").innerHTML = q.titles.map(function (t) {
      return '<span class="title-chip ' + (t.earned ? "earned" : "") + '"><span class="ico">' + (t.earned ? "🏅" : "🔒") + '</span>' +
        t.name + (t.progress && !t.earned ? ' <span class="tiny">' + t.progress + '</span>' : '') + '</span>';
    }).join("");
  }

  function renderRank() {
    $("rankBadge").textContent = "잠김 · D+0/28";
    var bars = qsa(".track .bar > i");
    if (bars[0]) bars[0].style.width = (S.scanDone ? 50 : 8) + "%";
    if (bars[1]) bars[1].style.width = (S.questDone ? 12 : 4) + "%";
    var nums = qsa(".track .num");
    if (nums[0]) nums[0].textContent = (S.scanDone ? 1 : 0) + "/2회";
    if (nums[1]) nums[1].textContent = (S.questDone ? 12 : 0) + "%";
  }

  /* ================= STEP 6 ================= */
  function renderStep6() {
    updatePreview();
    if (!S.bound6) {
      S.bound6 = true;
      $("stars").addEventListener("click", function (e) {
        var b = e.target.closest("[data-v]"); if (!b) return;
        S.rating = Number(b.dataset.v);
        qsa(".star", this).forEach(function (s) { s.classList.toggle("on", Number(s.dataset.v) <= S.rating); });
        var words = ["", "많이 아쉬워요", "아쉬워요", "보통이에요", "좋아요", "아주 좋아요"];
        $("ratingText").textContent = words[S.rating];
        updatePreview();
      });
      $("useRow").addEventListener("click", function (e) {
        var b = e.target.closest("[data-val]"); if (!b) return;
        S.intent = b.dataset.val;
        qsa(".chip", this).forEach(function (x) {
          var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
        });
        updatePreview();
      });
      ["fbGood", "fbBad", "fbName", "fbContact"].forEach(function (id) {
        $(id).addEventListener("input", function () {
          S.fbGood = $("fbGood").value; S.fbBad = $("fbBad").value;
          S.fbName = $("fbName").value; S.fbContact = $("fbContact").value;
          updatePreview();
        });
      });
      $("btnRefreshPreview").addEventListener("click", updatePreview);
      $("btnCopy").addEventListener("click", function () {
        var text = window.Feedback.buildText(snapshot());
        window.Feedback.copy(text).then(function () {
          toast("복사했어요. 카톡에 붙여넣어 주세요.");
          $("fbSendState").textContent = "복사 완료 — 카톡에 붙여넣어 마스터님께 보내 주세요.";
        });
      });
      $("btnShare").addEventListener("click", function () {
        var text = window.Feedback.buildText(snapshot());
        window.Feedback.share(text).then(function (r) {
          if (r.shared) { toast("공유 창을 열었어요."); $("fbSendState").textContent = "공유 창에서 카톡을 골라 보내 주세요."; }
          else if (r.cancelled) { /* noop */ }
          else { toast("복사했어요. 카톡에 붙여넣어 주세요."); $("fbSendState").textContent = "복사 완료 — 카톡에 붙여넣어 주세요."; }
        });
      });
      if (window.Feedback.hasSink()) $("btnSend").hidden = false;
      $("btnSend").addEventListener("click", function () {
        if (!S.rating) { toast("별점을 먼저 골라 주세요 — 보내는 양식의 첫 문항입니다."); return; }
        var text = window.Feedback.buildText(snapshot());
        window.Feedback.send(snapshot(), text).then(function (r) {
          if (r.ok) toast("전송했습니다. 감사합니다!");
          else toast("보낼 곳이 설정되지 않았습니다. 복사해서 보내 주세요.");
        }).catch(function () { toast("전송에 실패했습니다. 복사해서 보내 주세요."); });
      });
    }
  }

  function snapshot() {
    return {
      rating: S.rating, intent: S.intent,
      fbGood: ($("fbGood").value || "").trim(),
      fbBad: ($("fbBad").value || "").trim(),
      fbName: ($("fbName").value || "").trim(),
      fbContact: ($("fbContact").value || "").trim(),
      gender: S.gender, height: S.height, weight: S.weight, sport: S.sport,
      sports: S.sports.slice(), sportMain: S.sportMain,
      sessions: S.sessions, level: S.level, envs: S.envs, selfState: S.selfState, shapeName: shapeName(),
      sessionMin: S.sessionMin, dup: S.dup, multiSolution: S.multiSolution,
      custom: {
        rows: S.custom.rows, review: S.custom.review, started: S.custom.started,
        done: S.custom.done, perf: S.custom.perf, cond: S.custom.cond, note: S.custom.note,
        mode: S.level === "adv" ? "autonomous" : "guided"
      },
      record: {
        targetMin: S.sessionMin,
        actualMin: actualMinutes(),
        diff: actualMinutes() - S.sessionMin,
        saved: S.record.saved
      },
      plan: S.plan || planInfo(S.sessionMin),
      scan: S.scan, rec: S.rec, goal: S.goal
    };
  }

  function updatePreview() {
    if (!$("fbPreview")) return;
    $("fbPreview").textContent = window.Feedback.buildText(snapshot());
  }

  /* ================= 초기화 ================= */
  function init() {
    bindStep1();
    bindStep2();

    $("ctaMain").addEventListener("click", function () {
      if (this.disabled) return;
      if (S.step === 1) {
        S.profileDone = true;
        goStep(2);
      } else if (S.step === 2) {
        if (!S.files.length) { toast("영상·사진을 올리거나 촬영 없이 시작해 주세요."); return; }
        S.scanRun = false;
        goStep(3);
      } else if (S.step === 3) {
        if (!S.scan) return;
        goStep(4);
      } else if (S.step === 4) {
        if (!S.goal) { toast("카탈로그에서 목표를 하나 선택해 주세요."); return; }
        goStep(5);
      } else if (S.step === 5) {
        goStep(6);
      } else if (S.step === 6) {
        resetAll();
      }
    });

    $("ctaBack").addEventListener("click", function () {
      if (S.step > 1) goStep(S.step - 1);
    });

    $("btnReset").addEventListener("click", function () {
      openSheet("처음부터 다시?", "<p class='small'>입력한 프로필·분석 결과·후기 초안이 모두 사라집니다. 이 폰에 저장한 운동 기록(출석 도장)은 지워지지 않고 남습니다 — 기기에서 지우려면 [내 기록 백업]으로 먼저 백업한 뒤 브라우저 저장 데이터를 지워 주세요.</p>", "다시 시작", resetAll);
    });

    $("sheetClose").addEventListener("click", closeSheet);
    $("sheet").addEventListener("click", function (e) { if (e.target === this) closeSheet(); });
    $("guideClose").addEventListener("click", closeGuide);
    $("guide").addEventListener("click", function (e) { if (e.target === this) closeGuide(); });
    $("guideAdd").addEventListener("click", function () {
      var name = this.dataset.add;
      if (!name) return;
      addExerciseToRows(name);
      closeGuide();
      toast(name + " — 내 루틴에 추가했습니다. 자세는 ? 버튼으로 다시 볼 수 있어요.");
    });

    $("restPause").addEventListener("click", toggleRestPause);
    $("restAdd").addEventListener("click", function () {
      if (!rest.timer && !rest.paused) return;
      rest.total += 15;
      if (rest.paused) rest.left += 15; else rest.endAt += 15000;
      paintRest();
    });
    $("restStop").addEventListener("click", function () { stopRest(false); });

    if (window.Progress) S.setMap = window.Progress.setsToday();

    refreshCTA();
  }

  function resetAll() {
    clearFace();
    window.location.reload();
  }

  var sheetAction = null;
  function openSheet(title, body, actionLabel, action) {
    $("sheetTitle").textContent = title;
    $("sheetBody").innerHTML = body;
    $("sheetClose").textContent = actionLabel || "닫기";
    sheetAction = action || null;
    $("sheet").hidden = false;
  }
  function closeSheet() {
    var s = $("sheet");
    if (sheetAction) { var a = sheetAction; sheetAction = null; s.hidden = true; a(); return; }
    s.hidden = true;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
