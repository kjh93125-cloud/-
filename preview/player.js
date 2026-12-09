// @ts-check
/* ============================================================
   풀코스 가이드 주행 플레이어 — v0.8.0 player.js
   ------------------------------------------------------------
   · 온보딩 없이도 '오늘의 세션'을 처음부터 끝까지 자동 주행합니다.
   · 타이머는 틱을 세지 않고 Date.now() 마감시각을 씁니다(백그라운드 스로틀 대응).
   · iPhone 웹에서 실제로 되는 것만 씁니다: 비프(Web Audio) · 한국어 TTS · 화면 플래시.
     navigator.vibrate 는 iOS 에서 구현된 적이 없으므로 **호출하지 않습니다**(기능 감지 후 분기).
   · 완주는 이진 판정이 아니라 full / partial / aborted / recovery 4분류입니다.
   · 저장은 전부 Store 경유(직접 localStorage 없음). 새로고침 복구는 sessionStorage(temp).
   ============================================================ */
(function () {
  "use strict";

  var C = window.BS_CONST || {};
  var TRACK_LABEL = { fatloss: "감량·체력", hypertrophy: "근비대", run: "러닝", tabata: "타바타(HIIT)" };
  var MODE_LABEL = { gym: "헬스장 기구", home: "집 맨몸", tabata: "타바타", run: "러닝" };
  var PHASE_KO = { warm: "웜업", main: "본운동", cool: "쿨다운" };
  var LEVEL_KO = { starter: "입문", novice: "초보", inter: "중급", adv: "상급" };

  /* ------------------------------------------------------------
     작은 도구
     ------------------------------------------------------------ */
  function $(id) { return document.getElementById(id); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function fmtClock(sec) {
    var s = Math.max(0, Math.round(sec));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }
  function todayKey(d) {
    var t = d instanceof Date ? d : new Date();
    function p(n) { return n < 10 ? "0" + n : "" + n; }
    return t.getFullYear() + "-" + p(t.getMonth() + 1) + "-" + p(t.getDate());
  }
  function store() { return window.Store || null; }

  /* ------------------------------------------------------------
     오디오 — iOS 는 사용자 제스처 안에서만 울립니다.
     ------------------------------------------------------------ */
  var A = { ctx: null, unlocked: false, voice: null, voiceTried: false };

  function pickVoice() {
    try {
      var list = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      for (var i = 0; i < list.length; i++) {
        if (String(list[i].lang || "").toLowerCase().indexOf("ko") === 0) return list[i];
      }
    } catch (e) { console.warn("[player] 음성 목록을 읽지 못했습니다", e && e.message); }
    return null;
  }

  function unlockAudio() {
    if (A.unlocked) return true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        if (!A.ctx) A.ctx = new AC();
        if (A.ctx.resume) A.ctx.resume();
        var o = A.ctx.createOscillator(), g = A.ctx.createGain();
        g.gain.value = 0.0001;
        o.connect(g); g.connect(A.ctx.destination);
        o.start(); o.stop(A.ctx.currentTime + 0.02);
      }
    } catch (e) { console.warn("[player] 오디오 잠금 해제 실패", e && e.message); }
    try {
      if (window.speechSynthesis) {
        var u = new SpeechSynthesisUtterance("");
        u.lang = "ko-KR";
        u.volume = 0.0001;
        window.speechSynthesis.speak(u);
        A.voice = pickVoice();
      }
    } catch (e) { console.warn("[player] 음성 잠금 해제 실패", e && e.message); }
    A.unlocked = true;
    return true;
  }

  function beep(times, freq) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!A.ctx) A.ctx = new AC();
      if (A.ctx.state === "suspended" && A.ctx.resume) A.ctx.resume();
      var ctx = A.ctx;
      var n = Math.max(1, Math.min(4, num(times, 1)));
      for (var i = 0; i < n; i++) {
        (function (i) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = "sine";
          o.frequency.value = freq || (i ? 1046 : 880);
          g.gain.value = 0.06;
          o.connect(g); g.connect(ctx.destination);
          var t0 = ctx.currentTime + i * 0.24;
          o.start(t0); o.stop(t0 + 0.16);
        })(i);
      }
    } catch (e) { console.warn("[player] 비프 실패", e && e.message); }
  }

  function say(text) {
    if (!text) return;
    try {
      if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
      var u = new SpeechSynthesisUtterance(String(text).slice(0, 40));
      u.lang = "ko-KR";
      u.rate = 1.02;
      u.volume = 1;
      if (!A.voice && !A.voiceTried) { A.voice = pickVoice(); A.voiceTried = true; }
      if (A.voice) u.voice = A.voice;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) { console.warn("[player] 음성 안내 실패", e && e.message); }
  }

  function flash(kind) {
    var w = $("playerWrap");
    if (!w) return;
    w.classList.remove("pv-flash", "pv-flash-ok");
    void w.offsetWidth;
    w.classList.add(kind === "ok" ? "pv-flash-ok" : "pv-flash");
    setTimeout(function () { if (w) w.classList.remove("pv-flash", "pv-flash-ok"); }, 620);
  }

  /* ------------------------------------------------------------
     화면 유지(Wake Lock) — 실패를 전제로 폴백합니다.
     ------------------------------------------------------------ */
  function keepAwake() {
    if (!navigator.wakeLock || !navigator.wakeLock.request) return Promise.resolve(false);
    return navigator.wakeLock.request("screen").then(function (lock) {
      P.wake = lock;
      try { lock.addEventListener("release", function () { P.wake = null; }); }
      catch (e) { console.warn("[player] wake lock release 리스너 실패", e && e.message); }
      paintWake(true);
      return true;
    }).then(null, function (e) {
      console.warn("[player] 화면 유지 실패 — 복귀 보정으로 대체", e && e.message);
      paintWake(false);
      return false;
    });
  }

  function releaseAwake() {
    if (P.wake && P.wake.release) {
      try { P.wake.release(); } catch (e) { console.warn("[player] 화면 유지 해제 실패", e && e.message); }
    }
    P.wake = null;
  }

  function paintWake(ok) {
    var b = $("pvWake");
    if (!b) return;
    b.hidden = false;
    b.textContent = ok ? "화면 유지 중" : "화면이 꺼질 수 있어요";
    b.className = "pv-wake " + (ok ? "ok" : "warn");
  }

  /* ------------------------------------------------------------
     상태
     ------------------------------------------------------------ */
  var P = {
    state: "idle",            // idle | intro | running | rest | paused | done | test
    kind: "workout",          // workout | recovery | test
    session: null,
    log: null,
    idx: 0,
    blockEndsAt: 0,
    blockLeftMs: 0,
    paused: false,
    dwellFrom: 0,
    raf: 0,
    timer: 0,
    wake: null,
    startedAt: 0,
    activeMs: 0,
    lastTick: 0,
    resumeAt: 0,
    test: null,
    onDone: null,
    mounted: false,
    /* v0.8.1 — 3D 동작 뷰어(세션당 1개) */
    fig3d: null,
    figFailed: false,
    figToken: 0
  };

  /* ------------------------------------------------------------
     세션 빌더 — 오늘의 세션(개인화)을 블록으로 바꿉니다.
     ------------------------------------------------------------ */
  function todayQ() {
    if (!window.BS || !window.BS.S) return null;
    var S = window.BS.S;
    if (!S.todayQ && window.BS.renderQuests) {
      try { window.BS.renderQuests(); } catch (e) { console.warn("[player] 오늘 계획 생성 실패", e && e.message); }
    }
    return S.todayQ || null;
  }

  /** 모드 → 운동 환경. 선택한 방식의 동작만 나오게 합니다. */
  function envOf(mode) {
    if (mode === "gym") return "gym";
    if (mode === "run") return "outdoor";
    return "home";
  }

  /** v0.8 오늘의 세션 동작 — 분할·회복일 축소 루틴이 아니라 선택한 방식 기준. */
  function planSource(track, mode) {
    var S = (window.BS && window.BS.S) || {};
    var env = envOf(mode || "home");
    if (window.Quests && window.Quests.playerPlan) {
      try {
        return window.Quests.playerPlan({
          envs: [env], level: S.level, sports: env === "outdoor" ? ["run"] : ["weight"],
          sessionMin: S.sessionMin, gender: S.gender, weight: S.weight, loads: S.loads
        }, { env: env, level: S.level, minutes: S.sessionMin });
      } catch (e) { console.warn("[player] 동작 목록 생성 실패", e && e.message); }
    }
    var q = todayQ();
    return q ? { groups: q.daily } : null;
  }

  function profileInfo() {
    var S = (window.BS && window.BS.S) || {};
    return { level: S.level || "novice", envs: S.envs || ["home"], weight: num(S.weight, 72), gender: S.gender || "male" };
  }

  function spread(totalSec, weights) {
    var sum = 0;
    weights.forEach(function (w) { sum += Math.max(0.0001, num(w, 1)); });
    var out = [], used = 0;
    weights.forEach(function (w, i) {
      var v = i === weights.length - 1 ? totalSec - used : Math.round(totalSec * Math.max(0.0001, num(w, 1)) / sum);
      v = Math.max(0, v);
      out.push(v); used += v;
    });
    return out;
  }

  function parseSets(detail) {
    var s = String(detail || "");
    var m = s.match(/(\d+)\s*[×xX]\s*(\d+)\s*(초)?/);
    if (m) return { sets: clamp(num(m[1], 3), 1, 6), reps: clamp(num(m[2], 10), 1, 60), hold: !!m[3] };
    var r = s.match(/^(\d+)\s*회/);
    if (r) return { sets: 3, reps: clamp(num(r[1], 10), 1, 60), hold: false };
    return { sets: 3, reps: 10, hold: false };
  }

  function cueFor(name) {
    var map = {
      "스쿼트": "바닥을 밀어 일어나세요",
      "맨몸 스쿼트": "무릎이 발끝 방향",
      "푸시업": "바닥을 멀리 밀어내세요",
      "벤치프레스": "바를 천장으로 미세요",
      "플랭크": "갈비뼈를 아래로, 엉덩이 조이기",
      "런지": "앞발로 바닥을 밀어 돌아오세요",
      "랫풀다운": "팔꿈치를 옆구리로",
      "데드리프트": "발로 바닥을 밀어 올리세요"
    };
    var keys = Object.keys(map);
    for (var i = 0; i < keys.length; i++) {
      if (String(name || "").indexOf(keys[i]) >= 0) return map[keys[i]];
    }
    return "자세가 무너지면 그 세트는 멈추세요";
  }

  function pickQGroup(q, key) {
    if (!q || !q.groups) return [];
    var g = q.groups.filter(function (x) { return x.key === key; })[0];
    return g && g.items ? g.items.slice() : [];
  }

  /**
   * @param {string} track fatloss|hypertrophy|run|tabata
   * @param {number} minutes 15|25|40|60
   * @param {{level?:string, mode?:string}} opts
   */
  function buildWorkout(track, minutes, opts) {
    opts = opts || {};
    var plan = window.Quests ? window.Quests.plan(minutes, track) : { warm: 4, main: 18, strength: 10, cardio: 8, cool: 3, total: 25, target: 25 };
    var p = profileInfo();
    var level = opts.level || p.level;
    var q = planSource(track, opts.mode || (track === "run" ? "run" : track === "tabata" ? "tabata" : (p.envs.indexOf("gym") >= 0 && track === "hypertrophy" ? "gym" : "home")));
    var blocks = [];
    var n = 0;
    function add(b) { b.id = "b" + (++n); blocks.push(b); return b; }

    /* ---- 웜업: 체온 + 동적 가동성 ---- */
    var warmNames = pickQGroup(q, "warmup").map(function (x) { return x.name; });
    var mobNames = pickQGroup(q, "mobility").map(function (x) { return x.name; });
    if (track === "run" || track === "tabata") {
      warmNames = [track === "run" ? "빠른 걷기" : "제자리 걷기", track === "run" ? "가벼운 조깅" : "팔 벌려 뛰기"];
      mobNames = mobNames.length ? mobNames : ["고관절 힌지", "어깨 회전"];
    }
    if (!warmNames.length) warmNames = ["제자리 걷기"];
    if (!mobNames.length) mobNames = ["동적 가동성"];
    var wSplit = spread(plan.warm * 60, [0.6, 0.4]);
    add({
      phase: "warm", kind: "time", name: warmNames[0], sec: Math.max(30, wSplit[0]),
      restSec: 15, cue: { start: "대화가 가능한 속도로 몸을 데웁니다" }, minDwellSec: 8
    });
    add({
      phase: "warm", kind: "time", name: mobNames[0], sec: Math.max(30, wSplit[1]),
      restSec: 10, cue: { start: "어깨·고관절을 크게 돌려 주세요" }, minDwellSec: 8
    });

    /* ---- 본운동 ---- */
    if (track === "run") {
      var runMain = plan.cardio * 60;
      if (level === "inter" || level === "adv") {
        var rounds = Math.max(3, Math.floor(runMain / 180));
        var per = Math.floor(runMain / rounds / 30) * 30;
        for (var r = 0; r < rounds; r++) {
          add({
            phase: "main", kind: "time", name: "빠르게 " + Math.round(per * 0.33) + "초",
            sec: Math.round(per * 0.33), restSec: Math.round(per * 0.67),
            cue: { start: "숨이 차지만 말은 되는 속도" }, minDwellSec: 6
          });
        }
      } else {
        add({
          phase: "main", kind: "time", name: "존2 러닝", sec: runMain, restSec: 0,
          cue: { start: "옆 사람과 대화가 되는 속도" }, minDwellSec: Math.round(runMain * 0.25)
        });
      }
    } else if (track === "tabata") {
      var cardioSec = plan.cardio * 60;
      var totalRounds = Math.max(4, Math.floor(cardioSec / 30));
      var exs = ["버피(가볍게)", "마운틴클라이머", "스쿼트", "하이 니"];
      for (var i = 0; i < totalRounds; i++) {
        var ex = exs[i % exs.length];
        add({
          phase: "main", kind: "interval", name: ex, sec: 20, restSec: 10,
          target: { reps: 0, rir: null, kg: 0 },
          cue: { start: "20초 전력 · 10초 쉼" }, minDwellSec: 8, round: i + 1, rounds: totalRounds
        });
      }
    } else {
      var mainItems = pickQGroup(q, "main");
      if (!mainItems.length) mainItems = [{ name: "맨몸 스쿼트", reps: "3×10", load: null }, { name: "푸시업(무릎)", reps: "3×8", load: null }];
      var strengthSec = plan.strength * 60;
      var shares = mainItems.map(function (it) {
        var s = parseSets(it.reps || it.detail);
        return s.sets * (s.hold ? s.reps : s.reps * 3 + 25);
      });
      var itemSecs = spread(strengthSec, shares);
      mainItems.forEach(function (it, idx) {
        var s = parseSets(it.reps || it.detail);
        var work = Math.max(15, Math.round(itemSecs[idx] / s.sets * 0.55));
        var rest = Math.max(10, Math.round(itemSecs[idx] / s.sets) - work);
        if (track === "hypertrophy") rest = Math.max(rest, level === "adv" ? 120 : 90);
        else rest = clamp(rest, 30, 90);
        var kg = it.load && num(it.load.kg, 0) > 0 ? num(it.load.kg, 0) : 0;
        for (var k = 0; k < s.sets; k++) {
          add({
            phase: "main", kind: "reps", name: it.name,
            sec: work, restSec: rest,
            target: { reps: s.reps, rir: track === "hypertrophy" ? 2 : 3, kg: kg, hold: s.hold },
            cue: { start: cueFor(it.name) },
            minDwellSec: Math.max(6, s.hold ? Math.min(s.reps, 45) : s.reps),
            setNo: k + 1, sets: s.sets
          });
        }
      });
      if (plan.cardio > 0) {
        add({
          phase: "main", kind: "time", name: "마무리 유산소", sec: plan.cardio * 60, restSec: 0,
          cue: { start: "대화가 가능한 존2로" }, minDwellSec: Math.round(plan.cardio * 60 * 0.25)
        });
      }
    }

    /* ---- 쿨다운 ---- */
    var coolNames = pickQGroup(q, "cooldown").map(function (x) { return x.name; });
    if (!coolNames.length) coolNames = ["호흡 정리", "정적 스트레칭"];
    var cSplit = spread(plan.cool * 60, coolNames.length > 1 ? [0.45, 0.55] : [1]);
    coolNames.slice(0, 2).forEach(function (nm, i) {
      add({
        phase: "cool", kind: "time", name: nm, sec: Math.max(20, cSplit[i] || Math.round(plan.cool * 60 / Math.max(1, coolNames.length))),
        restSec: 0, cue: { start: "호흡을 길게, 통증 없는 범위에서" }, minDwellSec: 6
      });
    });

    var session = {
      id: "S" + Date.now(),
      kind: "workout", track: track, mode: opts.mode || (track === "run" ? "run" : track === "tabata" ? "tabata" : (p.envs.indexOf("gym") >= 0 && track === "hypertrophy" ? "gym" : "home")),
      level: level, plannedSec: plan.total * 60, blocks: blocks
    };
    return fitSeconds(session);
  }

  function buildRecovery(minutes) {
    var m = num(minutes, 8);
    var blocks = [];
    var n = 0;
    function add(b) { b.id = "b" + (++n); blocks.push(b); }
    add({ phase: "warm", kind: "time", name: "가벼운 걷기", sec: Math.round(m * 60 * 0.3), restSec: 10, cue: { start: "숨이 편한 속도로" }, minDwellSec: 8 });
    add({ phase: "main", kind: "time", name: "가동성 5종", sec: Math.round(m * 60 * 0.5), restSec: 10, cue: { start: "어깨·고관절·흉추를 천천히" }, minDwellSec: 10 });
    add({ phase: "cool", kind: "time", name: "호흡 정리", sec: Math.round(m * 60 * 0.2), restSec: 0, cue: { start: "4초 들이쉬고 6초 내쉬기" }, minDwellSec: 6 });
    return fitSeconds({ id: "R" + Date.now(), kind: "recovery", track: "recovery", level: "starter", plannedSec: m * 60, blocks: blocks, mode: "home" });
  }

  /** 계획 합계를 입력 분과 정확히 일치시킵니다(레스트 포함). */
  function fitSeconds(session) {
    var blocks = session.blocks;
    if (!blocks.length) return session;
    function total() {
      var t = 0;
      blocks.forEach(function (b, i) { t += Math.max(1, b.sec) + (i < blocks.length - 1 ? Math.max(0, b.restSec || 0) : 0); });
      return t;
    }
    var target = Math.max(60, session.plannedSec);
    var have = total();
    if (have === target) return session;
    var f = target / Math.max(1, have);
    blocks.forEach(function (b) { b.sec = Math.max(5, Math.round(b.sec * f)); b.restSec = Math.round((b.restSec || 0) * f); });
    var diff = target - total();
    var guard = 0;
    while (diff !== 0 && guard++ < 100) {
      for (var i = blocks.length - 1; i >= 0 && diff !== 0; i--) {
        var step = diff > 0 ? Math.min(diff, 30) : Math.max(diff, -Math.min(30, blocks[i].sec - 5));
        if (step === 0) break;
        blocks[i].sec = Math.max(5, blocks[i].sec + step);
        diff -= step;
      }
    }
    return session;
  }

  /* ------------------------------------------------------------
     오늘의 세션 → 미리보기 값
     ------------------------------------------------------------ */
  function summaryOf(session) {
    var sec = { warm: 0, main: 0, cool: 0 };
    session.blocks.forEach(function (b, i) {
      sec[b.phase] = (sec[b.phase] || 0) + Math.max(1, b.sec) + (i < session.blocks.length - 1 ? Math.max(0, b.restSec || 0) : 0);
    });
    return {
      track: session.track, trackLabel: TRACK_LABEL[session.track] || session.track,
      modeLabel: MODE_LABEL[session.mode] || session.mode,
      levelLabel: LEVEL_KO[session.level] || session.level,
      minutes: Math.round(session.plannedSec / 60),
      warm: Math.round(sec.warm / 60), main: Math.round(sec.main / 60), cool: Math.round(sec.cool / 60),
      mainNames: session.blocks.filter(function (b) { return b.phase === "main"; }).map(function (b) { return b.name; })
        .filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 4)
    };
  }

  /* ------------------------------------------------------------
     판정 — full / partial / aborted / recovery
     ------------------------------------------------------------ */
  function judge(session, log) {
    if (!session || !log) return { result: "aborted", ratio: 0 };
    if (session.kind === "recovery") {
      var all = log.blocks.every(function (b) { return b.status === "done" && !b.fastPass; });
      var any = log.blocks.some(function (b) { return b.status === "done"; });
      return { result: all ? "recovery" : any ? "partial" : "aborted", ratio: all ? 1 : 0.5 };
    }
    var main = session.blocks.filter(function (b) { return b.phase === "main"; });
    var planned = 0, done = 0;
    main.forEach(function (b) { planned += Math.max(1, b.sec); });
    main.forEach(function (b) {
      var lb = log.blocks.filter(function (x) { return x.id === b.id; })[0];
      if (!lb || lb.status !== "done" || lb.fastPass) return;
      if (b.kind === "reps" && b.target && b.target.reps > 0) {
        var reps = num(lb.reps, 0) > 0 ? num(lb.reps, 0) : b.target.reps;
        done += b.sec * clamp(reps / b.target.reps, 0, 1);
      } else done += b.sec;
    });
    var ratio = planned ? done / planned : 0;
    var skipped = log.blocks.filter(function (b) {
      var sb = session.blocks.filter(function (x) { return x.id === b.id; })[0];
      return sb && sb.phase === "main" && b.status === "skipped";
    }).length;
    var warmDone = log.blocks.some(function (b) {
      var sb = session.blocks.filter(function (x) { return x.id === b.id; })[0];
      return sb && sb.phase === "warm" && b.status === "done" && !b.fastPass;
    });
    var coolDone = log.blocks.some(function (b) {
      var sb = session.blocks.filter(function (x) { return x.id === b.id; })[0];
      return sb && sb.phase === "cool" && b.status === "done";
    });
    var fast = log.blocks.some(function (b) {
      var sb = session.blocks.filter(function (x) { return x.id === b.id; })[0];
      return sb && sb.phase === "main" && b.fastPass;
    });
    if (!(num(log.mainSetsDone, 0) > 0) || ratio < 0.30) return { result: "aborted", ratio: ratio };
    if (ratio >= 0.95 && skipped === 0 && warmDone && coolDone && !fast) return { result: "full", ratio: ratio };
    return { result: "partial", ratio: ratio };
  }

  /* ------------------------------------------------------------
     주행 시작/종료
     ------------------------------------------------------------ */
  function mount() {
    if (P.mounted && $("playerWrap")) return;
    var w = $("playerWrap");
    if (!w) {
      w = document.createElement("div");
      w.id = "playerWrap";
      w.className = "player-wrap";
      w.hidden = true;
      w.innerHTML =
        '<div class="pv-shell" role="dialog" aria-modal="true" aria-labelledby="pvName">' +
        '  <div class="pv-top">' +
        '    <span class="pv-phase" id="pvPhase">본운동 1/6</span>' +
        '    <span class="pv-wake" id="pvWake" hidden>화면 유지 중</span>' +
        '    <span class="pv-total" id="pvTotal">0:00 / 0:00</span>' +
        '  </div>' +
        '  <div class="pv-body" id="pvBody"></div>' +
        '  <div class="pv-next" id="pvNext"></div>' +
        '  <div class="pv-actions" id="pvActions"></div>' +
        '</div>';
      document.body.appendChild(w);
    }
    P.mounted = true;
  }

  function start(session, onDone) {
    mount();
    unlockAudio();
    P.session = session;
    P.kind = session.kind || "workout";
    P.onDone = onDone || null;
    P.log = {
      startedAt: new Date().toISOString(), endedAt: null,
      activeSec: 0, wallSec: 0, blocks: session.blocks.map(function (b) {
        return { id: b.id, status: "pending", dwellSec: 0, reps: 0, kg: 0, fastPass: false };
      }),
      mainSetsDone: 0, painSites: []
    };
    P.idx = 0;
    P.state = "running";
    P.paused = false;
    figDispose();
    P.figFailed = false;
    P.startedAt = Date.now();
    P.lastTick = Date.now();
    P.activeMs = 0;
    P.pausedTotal = 0;
    P.pausedAt = 0;
    var w = $("playerWrap");
    if (w) w.hidden = false;
    document.body.classList.add("pv-open");
    if (P.timer) clearInterval(P.timer);
    P.timer = setInterval(tick, 200);
    keepAwake();
    beep(1);
    enterBlock(0);
  }

  function current() { return P.session && P.session.blocks[P.idx] ? P.session.blocks[P.idx] : null; }
  function logOf(id) { return P.log.blocks.filter(function (b) { return b.id === id; })[0]; }

  function leftMs() {
    if (!current()) return 0;
    if (P.paused) return Math.max(0, P.blockLeftMs);
    return Math.max(0, P.blockEndsAt - Date.now());
  }

  function elapsedActive() {
    return P.activeMs + (P.state === "running" && !P.paused ? Math.max(0, Date.now() - P.lastTick) : 0);
  }

  function enterBlock(i) {
    P.idx = i;
    var b = current();
    if (!b) { completeSession("done"); return; }
    P.state = "running";
    P.paused = false;
    P.blockEndsAt = Date.now() + b.sec * 1000;
    P.blockLeftMs = b.sec * 1000;
    P.dwellFrom = Date.now();
    P.lastTick = Date.now();
    renderBlock();
    say(b.phase === "main" ? b.name : (b.phase === "warm" ? "웜업 " : "쿨다운 ") + b.name);
    saveTemp();
  }

  function tick() {
    if (!P.session || P.state === "idle" || P.state === "done") return;
    var now = Date.now();
    if (P.state === "running" && !P.paused) {
      if (now - P.lastTick > 0) { P.activeMs += Math.min(2000, now - P.lastTick); P.lastTick = now; }
      if (now - P.startedAt > 4000) { P.startedAt = now; saveTemp(); }
      var b = current();
      if (b && b.kind !== "reps" && leftMs() <= 0) { markDone(); return; }
      if (b && b.kind === "reps" && leftMs() <= 0 && !P.autoDone) {
        P.autoDone = true;
        beep(1, 660);
        var t = $("pvTimer");
        if (t) t.classList.add("over");
      }
    }
    paintTimer();
  }

  function markDone(force) {
    var b = current();
    if (!b) return;
    P.autoDone = false;
    var dwell = Math.round((Date.now() - P.dwellFrom) / 1000);
    var lb = logOf(b.id);
    var fast = !force && dwell < num(b.minDwellSec, 6);
    if (lb) {
      lb.dwellSec = dwell;
      lb.status = fast ? "skipped" : "done";
      lb.fastPass = fast;
      if (!lb.reps && b.target && b.target.reps) lb.reps = b.target.reps;
      if (!lb.kg && b.target && b.target.kg) lb.kg = b.target.kg;
      if (b.kind === "reps" && b.phase === "main" && lb.status === "done") P.log.mainSetsDone++;
      if (b.kind === "interval" && b.phase === "main" && lb.status === "done") P.log.mainSetsDone++;
    }
    if (fast) {
      flash();
      say("너무 빨라요");
    } else {
      beep(b.phase === "main" ? 2 : 1);
    }
    if (b.restSec > 0 && P.idx < P.session.blocks.length - 1) {
      enterRest(b.restSec);
    } else {
      enterBlock(P.idx + 1);
    }
  }

  function enterRest(sec) {
    P.state = "rest";
    var b = current();
    P.restEndsAt = Date.now() + sec * 1000;
    P.restTotal = sec;
    renderRest(sec, b);
    beep(1);
    say("휴식 " + Math.round(sec) + "초");
  }

  function skipBlock() {
    var b = current();
    if (!b) return;
    var lb = logOf(b.id);
    if (lb) { lb.status = "skipped"; lb.dwellSec = Math.round((Date.now() - P.dwellFrom) / 1000); }
    say("건너뜁니다");
    enterBlock(P.idx + 1);
  }

  function pause() {
    if (P.state !== "running" && P.state !== "rest") return;
    if (P.state === "running") { P.blockLeftMs = leftMs(); P.paused = true; }
    if (P.state === "rest") { P.restLeftMs = Math.max(0, P.restEndsAt - Date.now()); P.pausedRest = true; }
    P.state = "paused";
    P.pausedAt = Date.now();
    P.prevState = P.pausedRest ? "rest" : "running";
    renderPause();
    say("일시정지");
  }

  function resume() {
    if (P.state !== "paused") return;
    if (P.pausedAt) { P.pausedTotal = num(P.pausedTotal, 0) + (Date.now() - P.pausedAt); P.pausedAt = 0; }
    if (P.prevState === "rest") {
      P.restEndsAt = Date.now() + num(P.restLeftMs, 0);
      P.pausedRest = false;
      P.state = "rest";
      renderRestRef();
    } else {
      P.blockEndsAt = Date.now() + Math.max(0, P.blockLeftMs);
      P.paused = false;
      P.state = "running";
      P.lastTick = Date.now();
      renderBlock();
    }
  }

  function pain(site) {
    if (!site || !P.log) return;
    if (P.log.painSites.indexOf(site) < 0) P.log.painSites.push(site);
    var b = current();
    if (b && b.target && b.target.kg > 0) {
      b.target.kg = Math.round(b.target.kg * 0.75 * 2) / 2;
      var lb = logOf(b.id);
      if (lb) lb.kg = b.target.kg;
    }
    renderBlock();
    var ko = { knee: "무릎", waist: "허리", shoulder: "어깨", wrist: "손목", ankle: "발목" }[site] || site;
    if (window.BS && window.BS.toast) window.BS.toast(ko + " 통증 기록 — 이 동작 무게를 25% 낮췄습니다. 계속 아프면 [중단]하세요.");
  }

  function completeSession(reason) {
    if (P.state === "done") return;
    P.state = "done";
    if (P.timer) clearInterval(P.timer);
    P.timer = 0;
    releaseAwake();
    figDispose();
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) { console.warn("[player] 음성 정지 실패", e && e.message); }
    P.log.endedAt = new Date().toISOString();
    /* 실제 경과(벽시계 − 일시정지) — 백그라운드에서 틱이 줄어도 시간이 정확합니다. */
    var wall = Math.round((Date.now() - Date.parse(P.log.startedAt) - num(P.pausedTotal, 0)) / 1000);
    P.log.activeSec = Math.max(Math.round(elapsedActive() / 1000), wall);
    P.log.wallSec = Math.round((Date.now() - Date.parse(P.log.startedAt)) / 1000);
    var verdict = judge(P.session, P.log);
    verdict.reason = reason || "done";
    if (store()) store().tempRemove("player");
    var res = { session: P.session, log: savingLog(), verdict: verdict };
    var w = $("playerWrap");
    if (w) w.hidden = true;
    document.body.classList.remove("pv-open");
    if (P.onDone) {
      try { P.onDone(res); } catch (e) { console.warn("[player] 완료 처리 실패", e && e.message); }
      return;
    }
    if (window.V080) window.V080.afterSession(res);
  }

  function savingLog() {
    var l = JSON.parse(JSON.stringify(P.log));
    /* 화면에 보여 줄 요약값(저장은 V080 이 Store 로 합니다) */
    var reps = 0, volume = 0, sets = 0;
    P.session.blocks.forEach(function (b) {
      var lb = logOf(b.id);
      if (!lb || lb.status !== "done") return;
      if (b.target && b.target.reps) { reps += num(lb.reps, b.target.reps); sets++; }
      if (b.target && num(b.target.kg, 0) > 0 && b.target.reps) volume += num(b.target.kg, 0) * num(lb.reps, b.target.reps);
    });
    l.reps = reps; l.volume = Math.round(volume); l.sets = sets;
    return l;
  }

  /** 중단 — 지금까지 기록은 남기고 partial/aborted 로 저장합니다. */
  function abort() {
    var ok = window.confirm("지금 그만둘까요? 지금까지 한 세트는 기록으로 남습니다.");
    if (!ok) return;
    completeSession("abort");
  }

  function quit() {
    if (P.state !== "idle") {
      var ok = window.confirm("주행을 닫을까요? 지금까지 한 기록은 남습니다.");
      if (!ok) return;
    }
    if (P.timer) clearInterval(P.timer);
    P.timer = 0;
    releaseAwake();
    figDispose();
    if (store()) store().tempRemove("player");
    P.state = "idle";
    var w = $("playerWrap");
    if (w) w.hidden = true;
    document.body.classList.remove("pv-open");
  }

  /* ------------------------------------------------------------
     임시 저장/복구
     ------------------------------------------------------------ */
  function saveTemp() {
    if (!store() || !P.session) return;
    store().tempSet("player", {
      sessionId: P.session.id, kind: P.session.kind, idx: P.idx,
      blockEndsAt: P.blockEndsAt, activeMs: P.activeMs, at: Date.now()
    });
  }

  function pending() {
    if (!store()) return null;
    var t = store().tempGet("player");
    if (!t || !t.at) return null;
    if (Date.now() - num(t.at, 0) > 6 * 3600 * 1000) { store().tempRemove("player"); return null; }
    return t;
  }

  function dropTemp() { if (store()) store().tempRemove("player"); }

  /* ------------------------------------------------------------
     3D 동작 뷰어 · 타격 부위 — v0.8.1
     ------------------------------------------------------------
     · 세션당 WebGL 캔버스 1개만 만들고 재사용합니다(iOS 메모리·발열).
       종목이 바뀌면 포즈·강조 부위만 교체하고, 플레이어가 끝나면 즉시 해제합니다.
     · 3D를 못 쓰면 exercise-figs.js 2컷이 번갈아 나옵니다(자동 폴백).
     · 동작 → 포즈·부위 표는 exercise-figs.js 의 HIT 한 곳에만 있습니다.
     ------------------------------------------------------------ */
  function figInfo(name) {
    var F = window.ExerciseFigs;
    if (F && F.hit) {
      try { return F.hit(name); } catch (e) { console.warn("[player] 타격 부위 매핑 실패", e && e.message); }
    }
    return { pose: "squat", hit: [], label: "전신" };
  }

  /** 동작 뷰어 + 타격 부위 배지 + 흔한 실수 한 줄. lead 는 "다음 동작 미리보기" 같은 앞말. */
  function figBlock(name, lead) {
    var h = figInfo(name);
    return '<div class="pv-figbox">' +
      '<div class="pv-fig" id="pvFig" data-pose="' + esc(h.pose || "") + '" data-hit="' + esc((h.hit || []).join(",")) + '"></div>' +
      '<p class="pv-hit" id="pvHit">' + (lead ? '<i class="pv-lead">' + esc(lead) + '</i>' : "") +
      (h.pose ? '🎯 타격 부위 <b>' + esc(h.label) + '</b>' : '🧭 자세 설명으로 안내') + '</p>' +
      (h.risk ? '<p class="pv-risk" id="pvRisk">⚠ 흔한 실수 · ' + esc(h.risk) + '</p>' : '') +
      '</div>';
  }

  /** 3D 대신 2컷 그림(시작↔끝)이 1.5초마다 번갈아 나옵니다. */
  function drawFigFallback(el, h) {
    if (!el) return;
    var F = window.ExerciseFigs;
    var svg = (F && F.animSvg && h.pose) ? F.animSvg(h.pose) : "";
    el.innerHTML = '<div class="pv-figflow">' + (svg || '<span class="pv-fignote">이 동작은 그림 대신 자세 설명으로 안내합니다.</span>') + '</div>' +
      (svg && P.figFailed ? '<span class="pv-fignote">2컷 애니메이션</span>' : "");
  }

  function mountFig(h) {
    var el = $("pvFig");
    if (!el || !h) return;
    el.setAttribute("data-pose", h.pose || "");
    el.setAttribute("data-hit", (h.hit || []).join(","));
    /* 원형이 없는 동작(골프·설명용 항목)은 3D를 만들지 않고 설명만 — 틀린 그림 금지 */
    if (!h.pose) {
      if (P.fig3d) figDispose();
      drawFigFallback(el, h);
      return;
    }
    /* ① 이미 만든 3D가 있으면 — 포즈·부위만 교체하고 그대로 옮겨 붙입니다. */
    if (P.fig3d) {
      try {
        P.fig3d.setPattern(h.pose);
        P.fig3d.setHit(h.hit);
        P.fig3d.setVisible(true);
      } catch (e) { console.warn("[player] 3D 포즈 교체 실패", e && e.message); }
      if (P.fig3d.el.parentNode !== el) el.appendChild(P.fig3d.el);
      return;
    }
    /* ② 먼저 2컷을 그려 두고(즉시 보임) 3D가 준비되면 바꿔 끼웁니다. */
    drawFigFallback(el, h);
    if (P.figFailed || !window.Anim3D || !window.Anim3D.mountSolo) {
      if (!window.Anim3D) P.figFailed = true;
      return;
    }
    var token = ++P.figToken;
    window.Anim3D.mountSolo(el, h.pose, {
      hit: h.hit, accent: 0xff6b35, tone: 0x9ec7d4, tone2: 0x8bb2c1,
      compact: true, height: 184, lowPower: true
    }).then(function (a) {
      if (!a) { P.figFailed = true; return; }
      if (token !== P.figToken || P.state === "idle" || P.state === "done") return;
      P.fig3d = a;
      /* 0.5배속에서만 — 동작의 힘 쓰는 지점에서 짧게 알려 줍니다( 배속에 따라 간격도 늘어남). */
      if (a.onBeat) {
        try { a.onBeat(function () { if (a.getSpeed && a.getSpeed() === 0.5) beep(1, 520); }); } catch (e) { console.warn("[player] 큐 연결 실패", e && e.message); }
      }
      var cur = $("pvFig");
      if (!cur) return;
      var flow = cur.querySelector(".pv-figflow");
      if (flow) flow.remove();
      var note = cur.querySelector(".pv-fignote");
      if (note) note.remove();
      if (a.el.parentNode !== cur) cur.appendChild(a.el);
      try { a.setPattern(h.pose); a.setHit(h.hit); } catch (e) { console.warn("[player] 3D 포즈 적용 실패", e && e.message); }
    }, function (e) {
      P.figFailed = true;
      console.warn("[player] 3D 뷰어를 열지 못했습니다 — 2컷으로 대체", e && e.message);
    });
  }

  /** 세션이 끝나면 WebGL 을 바로 반납합니다(iOS 메모리). */
  function figDispose() {
    P.figToken++;
    P.fig3d = null;
    if (window.Anim3D && window.Anim3D.disposeSolo) {
      try { window.Anim3D.disposeSolo(); } catch (e) { console.warn("[player] 3D 정리 실패", e && e.message); }
    }
  }

  /* ------------------------------------------------------------
     화면 그리기
     ------------------------------------------------------------ */
  function paintTimer() {
    var b = current();
    var t = $("pvTimer");
    if (!b || !t) return;
    if (P.state === "rest") return;
    var left = Math.ceil(leftMs() / 1000);
    t.textContent = fmtClock(left);
    var ring = $("pvRingFill");
    if (ring) {
      var total = Math.max(1, b.sec);
      var pct = clamp(1 - left / total, 0, 1);
      ring.style.strokeDashoffset = String(Math.round(283 * (1 - pct)));
    }
    var tot = $("pvTotal");
    if (tot) {
      var remain = remainingSec();
      tot.textContent = fmtClock(elapsedActive() / 1000) + " / " + fmtClock(P.session.plannedSec);
      var bar = $("pvBar");
      if (bar) bar.style.width = clamp(elapsedActive() / 1000 / Math.max(1, P.session.plannedSec) * 100, 0, 100) + "%";
      void remain;
    }
  }

  function remainingSec() {
    var t = 0;
    for (var i = P.idx; i < P.session.blocks.length; i++) {
      var b = P.session.blocks[i];
      t += i === P.idx ? leftMs() / 1000 : b.sec + (b.restSec || 0);
    }
    return t;
  }

  function phaseLabel() {
    var b = current();
    if (!b) return "";
    var mains = P.session.blocks.filter(function (x) { return x.phase === "main"; });
    var pos = mains.indexOf(b);
    var extra = b.phase === "main" && b.setNo ? " · 세트 " + b.setNo + "/" + b.sets : "";
    return PHASE_KO[b.phase] + (b.phase === "main" ? " " + (pos >= 0 ? pos + 1 : mains.length) + "/" + mains.length : "") + extra;
  }

  function nextName() {
    var nb = P.session.blocks[P.idx + 1];
    if (!nb) return "마지막 동작입니다";
    if (nb.kind === "reps" && nb.target && nb.target.reps) return "다음: " + nb.name + " " + nb.target.reps + "회" + (nb.setNo ? " (" + nb.setNo + "/" + nb.sets + "세트)" : "");
    return "다음: " + nb.name + " " + Math.round(nb.sec) + "초";
  }

  function renderBlock() {
    var b = current();
    if (!b) return;
    var body = $("pvBody");
    if (!body) return;
    var phase = $("pvPhase");
    if (phase) phase.textContent = phaseLabel();
    var target = "";
    if (b.kind === "reps" && b.target) {
      target = b.target.reps + "회" + (b.target.rir != null ? " · RIR " + b.target.rir : "") + (b.target.kg > 0 ? " · " + b.target.kg + "kg" : "");
    } else if (b.kind === "interval") {
      target = "라운드 " + b.round + "/" + b.rounds + " · 20초 전력 / 10초 휴식";
    } else {
      target = Math.round(b.sec) + "초";
    }
    body.innerHTML =
      figBlock(b.name, "") +
      '<p class="pv-cue">' + esc((b.cue && b.cue.start) || "자세가 무너지면 멈추세요") + '</p>' +
      '<p class="pv-safe">통증이 있으면 즉시 중단 · 표준 자세 기준이니 내 가동성에 맞춰 범위를 줄이세요</p>' +
      '<div class="pv-hud">' +
      '  <div class="pv-ringwrap pv-ring-sm">' +
      '    <svg viewBox="0 0 100 100" class="pv-ring" aria-hidden="true">' +
      '      <circle cx="50" cy="50" r="45" class="pv-ring-bg"></circle>' +
      '      <circle cx="50" cy="50" r="45" class="pv-ring-fill" id="pvRingFill"></circle>' +
      '    </svg>' +
      '    <div class="pv-center">' +
      '      <div class="pv-timer num" id="pvTimer">' + fmtClock(b.sec) + '</div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="pv-hudinfo">' +
      '    <div class="pv-name" id="pvName">' + esc(b.name) + '</div>' +
      '    <div class="pv-target" id="pvTarget">' + esc(target) + '</div>' +
      '  </div>' +
      '</div>' +
      '<div class="pv-bar"><i id="pvBar"></i></div>' +
      '<p class="pv-total-line" id="pvTotal">0:00 / ' + fmtClock(P.session.plannedSec) + '</p>';
    mountFig(figInfo(b.name));
    var next = $("pvNext");
    if (next) next.textContent = nextName();
    var act = $("pvActions");
    if (act) {
      act.innerHTML =
        (b.kind === "reps"
          ? '<button type="button" class="btn btn-primary pv-main" id="pvDone">세트 완료</button>'
          : '<button type="button" class="btn btn-primary pv-main" id="pvDone">다음</button>') +
        '<button type="button" class="btn btn-outline pv-sm" id="pvPause">일시정지</button>' +
        '<button type="button" class="btn btn-outline pv-sm" id="pvSkip">건너뛰기</button>' +
        '<button type="button" class="btn btn-outline pv-sm pv-pain" id="pvPain">통증</button>' +
        '<button type="button" class="ghost pv-quit" id="pvQuit">그만두기</button>';
      bindActions();
    }
    paintTimer();
  }

  function bindActions() {
    var d = $("pvDone"); if (d) d.onclick = function () { markDone(false); };
    var p = $("pvPause"); if (p) p.onclick = function () { pause(); };
    var s = $("pvSkip"); if (s) s.onclick = function () { skipBlock(); };
    var q = $("pvQuit"); if (q) q.onclick = function () { abort(); };
    var pa = $("pvPain"); if (pa) pa.onclick = function () { painSheet(); };
  }

  function painSheet() {
    var body = $("pvBody");
    if (!body) return;
    body.innerHTML =
      '<div class="pv-painbox"><h3>어디가 아픈가요?</h3>' +
      '<div class="pv-paingrid">' +
      ["knee", "waist", "shoulder", "wrist", "ankle"].map(function (k) {
        var ko = { knee: "무릎", waist: "허리", shoulder: "어깨", wrist: "손목", ankle: "발목" }[k];
        return '<button type="button" class="btn btn-outline" data-pvpain="' + k + '">' + ko + '</button>';
      }).join("") +
      '</div><p class="tiny">통증이 심하거나 가슴·어지럼이 있으면 즉시 [그만두기]로 멈추세요.</p>' +
      '<button type="button" class="btn btn-dark" id="pvPainBack">돌아가기</button></div>';
    Array.prototype.slice.call(body.querySelectorAll("[data-pvpain]")).forEach(function (x) {
      x.onclick = function () { pain(x.getAttribute("data-pvpain")); };
    });
    var back = $("pvPainBack"); if (back) back.onclick = function () { renderBlock(); };
  }

  function renderRest(sec, prev) {
    var body = $("pvBody");
    if (!body) return;
    var phase = $("pvPhase");
    if (phase) phase.textContent = "휴식";
    var nb = P.session.blocks[P.idx + 1];
    var nextNm = nb ? nb.name : "";
    body.innerHTML =
      figBlock(nextNm, "다음 동작 미리보기") +
      '<div class="pv-center pv-rest">' +
      '  <div class="pv-rest-k">휴식</div>' +
      '  <div class="pv-timer num" id="pvRestTimer">' + fmtClock(sec) + '</div>' +
      '  <div class="pv-rest-next">' + esc(nextName()) + '</div>' +
      '</div>' +
      '<button type="button" class="btn btn-outline pv-sm" id="pvRestSkip">휴식 끝내기 (+15초)</button>';
    mountFig(figInfo(nextNm));
    var act = $("pvActions");
    if (act) act.innerHTML = '<button type="button" class="btn btn-primary pv-main" id="pvRestGo">바로 시작</button>' +
      '<button type="button" class="btn btn-outline pv-sm" id="pvPause">일시정지</button>' +
      '<button type="button" class="ghost pv-quit" id="pvQuit">그만두기</button>';
    var go = $("pvRestGo"); if (go) go.onclick = function () { enterBlock(P.idx + 1); };
    var sk = $("pvRestSkip"); if (sk) sk.onclick = function () { P.restEndsAt += 15000; };
    var pa = $("pvPause"); if (pa) pa.onclick = function () { pause(); };
    var q = $("pvQuit"); if (q) q.onclick = function () { abort(); };
    /* 본문에도 '다음: …'이 있어 상단 줄은 비웁니다(같은 말 두 번 방지). */
    var next = $("pvNext"); if (next) next.textContent = "";
    var t = $("pvTotal"); if (t) t.textContent = fmtClock(elapsedActive() / 1000) + " / " + fmtClock(P.session.plannedSec);
    P.restPaint = setInterval(function () {
      if (P.state !== "rest") { clearInterval(P.restPaint); return; }
      var left = Math.max(0, P.restEndsAt - Date.now());
      var el = $("pvRestTimer");
      if (el) el.textContent = fmtClock(Math.ceil(left / 1000));
      if (left <= 10000 && left > 9000) beep(1, 660);
      if (left <= 0) {
        clearInterval(P.restPaint);
        beep(2);
        flash("ok");
        enterBlock(P.idx + 1);
      }
    }, 200);
    void prev;
  }

  function renderRestRef() {
    var b = current();
    if (b) renderRest(num(P.restLeftMs, 0) / 1000, b);
  }

  function renderPause() {
    var body = $("pvBody");
    if (!body) return;
    var b = current();
    body.innerHTML = (b ? figBlock(b.name, "") : "") +
      '<div class="pv-center pv-rest"><div class="pv-rest-k">일시정지</div><div class="pv-timer num" id="pvTimer">' +
      fmtClock((P.prevState === "rest" ? num(P.restLeftMs, 0) : Math.max(0, P.blockLeftMs)) / 1000) +
      '</div><p class="pv-cue">자리로 돌아오면 [계속]을 누르세요.</p></div>';
    if (b) mountFig(figInfo(b.name));
    var act = $("pvActions");
    if (act) act.innerHTML = '<button type="button" class="btn btn-primary pv-main" id="pvResume">계속</button>' +
      '<button type="button" class="ghost pv-quit" id="pvQuit">그만두기</button>';
    var r = $("pvResume"); if (r) r.onclick = function () { resume(); };
    var q = $("pvQuit"); if (q) q.onclick = function () { abort(); };
  }

  /* ------------------------------------------------------------
     화면 복귀 — 30초 이상 비웠으면 확인합니다.
     ------------------------------------------------------------ */
  document.addEventListener("visibilitychange", function () {
    /* 화면이 가려지면 3D 렌더링을 멈춥니다(발열·배터리) — rAF 는 계속 돌지만 그리지 않습니다. */
    if (P.fig3d) { try { P.fig3d.setVisible(document.visibilityState === "visible"); } catch (e) { console.warn("[player] 3D 일시 숨김 실패", e && e.message); } }
    if (document.visibilityState !== "visible") return;
    if (P.state === "running" || P.state === "rest") {
      var b = current();
      if (b) paintTimer();
      keepAwake();
    }
    if (P.state === "running" || P.state === "rest") {
      var t = store() ? store().tempGet("player") : null;
      var gap = t ? (Date.now() - num(t.at, 0)) / 1000 : 0;
      if (gap > 30 && !P.gapAsked) {
        P.gapAsked = true;
        var ok = window.confirm("잠시 자리를 비웠어요(" + Math.round(gap) + "초). 이어서 할까요?");
        if (!ok) abort();
        P.gapAsked = false;
      }
    }
  });

  /* ------------------------------------------------------------
     기초체력 검사 — 약 6분(동작 3분 + 휴식)
     ------------------------------------------------------------ */
  function openTest() {
    mount();
    unlockAudio();
    figDispose();
    P.figFailed = false;
    P.kind = "test";
    P.test = { step: 0, variant: null, pushup: 0, sts: 0, plank: 0, talk: null, hr: null, aborted: [] };
    P.state = "test";
    var w = $("playerWrap");
    if (w) w.hidden = false;
    document.body.classList.add("pv-open");
    testIntro();
  }

  function testIntro() {
    var body = $("pvBody");
    if (!body) return;
    var ph = $("pvPhase"); if (ph) ph.textContent = "기초체력 검사 · 약 6분";
    var tot = $("pvTotal"); if (tot) tot.textContent = "";
    var nx = $("pvNext"); if (nx) nx.textContent = "푸시업 → 앉았다 일어나기 → 플랭크 → 대화 강도";
    var S = (window.BS && window.BS.S) || {};
    var needAge = !(Number(S.age) > 0);
    body.innerHTML =
      '<div class="pv-testintro">' +
      '  <h2>기초체력 검사</h2>' +
      '  <p>3종목 · 동작 3분 · 휴식 포함 약 6분. 같은 조건(같은 시간대·같은 의자)으로 재면 4주 뒤 비교가 됩니다.</p>' +
      '  <ul class="pv-testlist">' +
      '    <li><b>푸시업 60초</b> — 정석이 어려우면 무릎·벽으로 바꿉니다.</li>' +
      '    <li><b>의자 앉았다 일어나기 60초</b> — 등받이 없는 의자, 팔 사용 금지.</li>' +
      '    <li><b>플랭크</b> — 자세가 무너지면 종료(최대 180초).</li>' +
      '    <li><b>대화 강도 1탭</b> — 심폐는 규준 대신 시작 강도를 정합니다.</li>' +
      '  </ul>' +
      (needAge ? '  <label class="pv-hr pv-birth">출생연도(연령 규준에만 씁니다) <input type="number" id="pvTestBirth" inputmode="numeric" min="1930" max="2015" placeholder="예: 1993"></label>' : '') +
      '  <p class="pv-warnline">가슴 통증·어지럼·심한 숨참이 있으면 즉시 [중단]하세요. 이 앱은 의료기기가 아닙니다.</p>' +
      '</div>';
    var act = $("pvActions");
    if (act) act.innerHTML = '<button type="button" class="btn btn-primary pv-main" id="pvTestStart">검사 시작</button>' +
      '<button type="button" class="ghost pv-quit" id="pvQuit">닫기</button>';
    var s = $("pvTestStart"); if (s) s.onclick = function () {
      var bi = $("pvTestBirth");
      if (bi) {
        var y = Number(bi.value);
        var age = window.V080 && window.V080.setAge ? window.V080.setAge(y) : null;
        if (!age) {
          if (window.BS && window.BS.toast) window.BS.toast("출생연도를 넣어 주세요 — 연령 규준에만 씁니다.");
          bi.focus();
          return;
        }
      }
      testVariant();
    };
    var q = $("pvQuit"); if (q) q.onclick = function () { quit(); };
  }

  function testVariant() {
    var body = $("pvBody");
    if (!body) return;
    var ph = $("pvPhase"); if (ph) ph.textContent = "푸시업 · 동작 선택";
    body.innerHTML =
      '<div class="pv-testintro">' +
      '  <h2>정석 푸시업 5개가 가능한가요?</h2>' +
      '  <p>가능하면 표준, 어렵다면 무릎이나 벽으로 바꿉니다. 어떤 동작을 골랐는지가 등급표를 결정합니다.</p>' +
      '</div>';
    var act = $("pvActions");
    if (act) act.innerHTML =
      '<button type="button" class="btn btn-primary pv-main" data-variant="standard">가능 · 표준</button>' +
      '<button type="button" class="btn btn-outline pv-sm" data-variant="knee">무릎 푸시업</button>' +
      '<button type="button" class="btn btn-outline pv-sm" data-variant="wall">벽 푸시업</button>' +
      '<button type="button" class="ghost pv-quit" id="pvQuit">닫기</button>';
    Array.prototype.slice.call(act.querySelectorAll("[data-variant]")).forEach(function (x) {
      x.onclick = function () {
        P.test.variant = x.getAttribute("data-variant");
        testCount("pushup");
      };
    });
    var q = $("pvQuit"); if (q) q.onclick = function () { quit(); };
  }

  function testCount(id) {
    var body = $("pvBody");
    if (!body) return;
    var isPush = id === "pushup";
    var exName = isPush ? "푸시업" : "의자 앉았다 일어나기";
    var ph = $("pvPhase"); if (ph) ph.textContent = isPush ? "푸시업 60초" : "앉았다 일어나기 60초";
    P.test.endAt = Date.now() + 60000;
    P.test.count = 0;
    body.innerHTML =
      figBlock(exName, "") +
      '<div class="pv-testcount">' +
      '  <div class="pv-timer num" id="pvTestTimer">1:00</div>' +
      '  <div class="pv-count num" id="pvCount">0</div>' +
      '  <p class="pv-cue">' + (isPush ? "가슴이 바닥에 닿게 내려가고 팔을 완전히 펴면 1회" : "완전히 일어나 무릎을 펴고, 엉덩이가 닿으면 1회") + '</p>' +
      '  <button type="button" class="btn btn-primary pv-tap" id="pvTap">+1</button>' +
      '  <p class="tiny">' + (isPush ? "정확한 동작만 세세요. 자세가 2회 무너지면 종료." : "팔 사용 금지. 불완전 동작은 세지 않습니다.") + '</p>' +
      '</div>';
    mountFig(figInfo(exName));
    var act = $("pvActions");
    if (act) act.innerHTML = '<button type="button" class="btn btn-outline pv-sm" id="pvCountEnd">종료</button>' +
      '<button type="button" class="btn btn-outline pv-sm" id="pvStop">안전 중단</button>';
    var tap = $("pvTap");
    if (tap) tap.onclick = function () {
      P.test.count++;
      var c = $("pvCount"); if (c) c.textContent = P.test.count;
      beep(1, 1200);
    };
    var end = $("pvCountEnd"); if (end) end.onclick = function () { finishCount(id); };
    var st = $("pvStop"); if (st) st.onclick = function () { abortTest(id); };
    if (P.testTimer) clearInterval(P.testTimer);
    P.testTimer = setInterval(function () {
      var left = Math.max(0, P.test.endAt - Date.now());
      var t = $("pvTestTimer");
      if (t) t.textContent = fmtClock(Math.ceil(left / 1000));
      if (left <= 5000 && left > 0 && !P.test.beeped) { P.test.beeped = true; beep(1, 660); }
      if (left <= 0) { clearInterval(P.testTimer); beep(2); finishCount(id); }
    }, 200);
  }

  function finishCount(id) {
    if (P.testTimer) { clearInterval(P.testTimer); P.testTimer = 0; }
    P.test.beeped = false;
    if (id === "pushup") { P.test.pushup = P.test.count; testRest(45, "sts"); }
    else { P.test.sts = P.test.count; testRest(60, "plank"); }
  }

  function testRest(sec, nextId) {
    var body = $("pvBody");
    if (!body) return;
    var ph = $("pvPhase"); if (ph) ph.textContent = "휴식 " + sec + "초";
    P.test.endAt = Date.now() + sec * 1000;
    body.innerHTML = figBlock(nextId === "plank" ? "플랭크" : "의자 앉았다 일어나기", "다음 동작 미리보기") +
      '<div class="pv-center pv-rest"><div class="pv-rest-k">휴식 ' + sec + '초</div>' +
      '<div class="pv-timer num" id="pvRestTimer">' + fmtClock(sec) + '</div>' +
      '<div class="pv-rest-next">다음: ' + (nextId === "plank" ? "플랭크 최대" : "앉았다 일어나기 60초") + '</div></div>';
    mountFig(figInfo(nextId === "plank" ? "플랭크" : "의자 앉았다 일어나기"));
    var act = $("pvActions");
    if (act) act.innerHTML = '<button type="button" class="btn btn-primary pv-main" id="pvRestGo">바로 시작</button>' +
      '<button type="button" class="btn btn-outline pv-sm" id="pvStop">안전 중단</button>';
    var go = $("pvRestGo"); if (go) go.onclick = function () { if (P.testTimer) clearInterval(P.testTimer); if (nextId === "plank") testPlank(); else testCount("sts"); };
    var st = $("pvStop"); if (st) st.onclick = function () { abortTest(nextId); };
    if (P.testTimer) clearInterval(P.testTimer);
    P.testTimer = setInterval(function () {
      var left = Math.max(0, P.test.endAt - Date.now());
      var t = $("pvRestTimer");
      if (t) t.textContent = fmtClock(Math.ceil(left / 1000));
      if (left <= 0) { clearInterval(P.testTimer); beep(2); if (nextId === "plank") testPlank(); else testCount("sts"); }
    }, 200);
  }

  function testPlank() {
    var body = $("pvBody");
    if (!body) return;
    var ph = $("pvPhase"); if (ph) ph.textContent = "플랭크 최대";
    P.test.plankStart = Date.now();
    P.test.plank = 0;
    body.innerHTML =
      figBlock("플랭크", "") +
      '<div class="pv-testcount">' +
      '  <div class="pv-rest-k">유지 시간</div>' +
      '  <div class="pv-timer num" id="pvPlankTimer">0:00</div>' +
      '  <p class="pv-cue">전완·발끝. 머리–골반–발꿈치가 일직선. 자세가 무너지면 [종료].</p>' +
      '</div>';
    mountFig(figInfo("플랭크"));
    var act = $("pvActions");
    if (act) act.innerHTML = '<button type="button" class="btn btn-primary pv-main" id="pvPlankEnd">종료</button>' +
      '<button type="button" class="btn btn-outline pv-sm" id="pvStop">안전 중단</button>';
    var e = $("pvPlankEnd"); if (e) e.onclick = function () { finishPlank(); };
    var st = $("pvStop"); if (st) st.onclick = function () { abortTest("plank"); };
    if (P.testTimer) clearInterval(P.testTimer);
    P.testTimer = setInterval(function () {
      var sec = Math.min(180, Math.round((Date.now() - P.test.plankStart) / 1000));
      P.test.plank = sec;
      var t = $("pvPlankTimer"); if (t) t.textContent = fmtClock(sec);
      if (sec >= 180) { clearInterval(P.testTimer); beep(2); finishPlank(); }
    }, 200);
  }

  function finishPlank() {
    if (P.testTimer) { clearInterval(P.testTimer); P.testTimer = 0; }
    if (!P.test.plank) P.test.plank = Math.min(180, Math.round((Date.now() - P.test.plankStart) / 1000));
    testTalk();
  }

  function testTalk() {
    var body = $("pvBody");
    if (!body) return;
    var ph = $("pvPhase"); if (ph) ph.textContent = "대화 강도 (심폐)";
    body.innerHTML =
      '<div class="pv-testintro">' +
      '  <h2>마지막 1분, 대화가 어땠나요?</h2>' +
      '  <p>방금 한 호흡 상태에서 소리 내어 문장을 말해 보세요. 심폐는 공인 백분위가 없어 <b>시작 강도</b>만 정합니다.</p>' +
      '  <label class="pv-hr">워치 평균 심박(선택) <input type="number" id="pvTestHr" inputmode="numeric" min="40" max="220" placeholder="예: 142"></label>' +
      '</div>';
    var act = $("pvActions");
    if (act) act.innerHTML =
      '<button type="button" class="btn btn-primary pv-main" data-talk="sentence">문장으로 대화 가능</button>' +
      '<button type="button" class="btn btn-outline pv-sm" data-talk="phrase">짧은 구절만 가능</button>' +
      '<button type="button" class="btn btn-outline pv-sm" data-talk="word">단어만 나옴</button>';
    Array.prototype.slice.call(act.querySelectorAll("[data-talk]")).forEach(function (x) {
      x.onclick = function () {
        P.test.talk = x.getAttribute("data-talk");
        var hr = $("pvTestHr");
        P.test.hr = hr && hr.value ? num(hr.value, null) : null;
        testResult();
      };
    });
  }

  function abortTest(id) {
    if (P.testTimer) { clearInterval(P.testTimer); P.testTimer = 0; }
    P.test.aborted.push(id);
    if (P.test.aborted.length >= 3) { testResult(); return; }
    var ok = window.confirm("안전 중단했습니다. 이 검사는 등급 없이 '중단'으로 저장됩니다. 결과 보기로 갈까요?");
    if (ok) testResult();
    else { testVariant(); }
  }

  function testResult() {
    if (P.testTimer) { clearInterval(P.testTimer); P.testTimer = 0; }
    figDispose();
    var t = P.test;
    var S = (window.BS && window.BS.S) || {};
    var age = S.age || 30;
    var sex = S.gender === "female" ? "female" : "male";
    var parts = {
      upper: t.aborted.indexOf("pushup") >= 0 ? { pct: null, level: null, levelKo: "중단" } : window.Baseline.grade("upper", { sex: sex, age: age, value: t.pushup, variant: t.variant }),
      lower: t.aborted.indexOf("sts") >= 0 ? { pct: null, level: null, levelKo: "중단" } : window.Baseline.grade("lower", { sex: sex, age: age, value: t.sts }),
      core: t.aborted.indexOf("plank") >= 0 ? { pct: null, level: null, levelKo: "중단" } : window.Baseline.grade("core", { sex: sex, age: age, value: t.plank }),
      cardio: t.aborted.indexOf("talk") >= 0 ? { pct: null, level: null, levelKo: "중단" } : window.Baseline.grade("cardio", { age: age, talk: t.talk, hr: t.hr })
    };
    var overall = window.Baseline.overall(parts);
    var test = {
      at: new Date().toISOString(),
      age: age, sex: sex,
      items: { pushup: t.pushup, pushupVariant: t.variant, sts: t.sts, plank: t.plank, talk: t.talk, hr: t.hr },
      aborted: t.aborted.slice(),
      grades: parts, overall: overall
    };
    P.testResult = test;
    /* 결과 저장 + 안내는 V080 이 맡습니다(훈련점수·튜토리얼·4주 비교). */
    var w = $("playerWrap");
    if (w) w.hidden = true;
    document.body.classList.remove("pv-open");
    P.state = "idle";
    if (window.V080) window.V080.afterTest(test);
  }

  window.Player = {
    TRACK_LABEL: TRACK_LABEL,
    MODE_LABEL: MODE_LABEL,
    LEVEL_KO: LEVEL_KO,
    buildWorkout: buildWorkout,
    buildRecovery: buildRecovery,
    summaryOf: summaryOf,
    judge: judge,
    start: start,
    openTest: openTest,
    openRecovery: function (minutes) {
      var s = buildRecovery(minutes || 8);
      start(s);
    },
    pause: pause,
    resume: resume,
    isOpen: function () { return !!P.session && P.state !== "idle" && P.state !== "done"; },
    state: function () { return P.state; },
    pending: pending,
    dropTemp: dropTemp,
    unlockAudio: unlockAudio,
    beep: beep
  };
})();
