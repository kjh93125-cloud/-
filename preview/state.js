// @ts-check
/* ============================================================
   체형스캔 저장 계층 — state.js (v0.7.1 · W1 단일 상태 저장소)
   ------------------------------------------------------------
   규칙
   1. 앱의 모든 영속 상태는 이 파일의 KEYS·SPEC 에서만 정의합니다.
      다른 모듈은 Store.get/set/update 만 씁니다(직접 localStorage 금지).
   2. 읽기는 항상 parse → migrate → validate 를 거칩니다.
      검증에 실패하면 ① 원본을 `<키>.corrupt.<ISO>` 로 보존 ② 기본값으로 열고
      ③ "일부 기록을 읽지 못했습니다 · 원본 보관됨" 배너를 1회 띄웁니다.
   3. 쓰기 실패(용량 초과·프라이빗 모드)는 조용히 넘기지 않습니다.
      상단 배지 + [다시 시도] 를 띄우고 false 를 돌려줍니다.
   4. 백업/복원은 KEYS 순회로만 만듭니다(손으로 적은 목록 없음).
   ============================================================ */
(function () {
  "use strict";

  var C = window.BS_CONST || {};
  var KEYS = C.KEYS || {
    ONBOARD: "fitplace.bodyscan.onboard.v2",
    PROGRESS: "fitplace.bodyscan.beta.v1",
    LOG: "fitplace.bodyscan.log.v2",
    LOADS: "fitplace.bodyscan.loads.v1",
    ENDURANCE: "fitplace.bodyscan.endurance.v1",
    BAR: "fitplace.bodyscan.bar",
    TUNE: "fitplace.bodyscan.tune.v1",
    SCANS: "fitplace.bodyscan.scans.v1",
    GEAR: "fitplace.bodyscan.gear.v1",
    INJURY: "fitplace.bodyscan.injury.v1",
    SUPERSET: "fitplace.bodyscan.superset.v1",
    ROUTINES: "fitplace.bodyscan.routines.v1",
    SWAPS: "fitplace.bodyscan.swaps.v1",
    PAINHOLD: "fitplace.bodyscan.painhold.v1",
    MUSCLE: "fitplace.bodyscan.body3d.muscle",
    RESTORED: "fitplace.bodyscan.restored",
    BACKUP_AT: "fitplace.bodyscan.backup.at",
    QUICK: "fitplace.bodyscan.quick.v1",
    PLAYER: "fitplace.bodyscan.player.v1",
    BASELINE: "fitplace.bodyscan.baseline.v1",
    UI: "fitplace.bodyscan.ui.v1"
  };

  /**
   * @typedef {Object} KeySpec
   * @property {"json"|"string"} kind
   * @property {*} def            읽을 값이 없을 때 돌려주는 기본값
   * @property {number=} version  스키마 버전(json 전용)
   * @property {(v:*) => *} validate  검증·정규화. 형식이 틀리면 throw
   * @property {(v:*, from:number) => *} migrate 버전 올리기
   */

  function isObj(v) { return !!v && typeof v === "object" && !Array.isArray(v); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }

  /** @param {*} v @returns {*} */
  function objOrThrow(v) {
    if (!isObj(v)) throw new Error("object_expected");
    return v;
  }

  /** @type {Object<string, KeySpec>} */
  var SPEC = {
    ONBOARD: {
      kind: "json", def: null, version: C.ONBOARD_VERSION || 2,
      validate: function (v) {
        var o = objOrThrow(v);
        if (o.height != null) o.height = num(o.height, 175);
        if (o.weight != null) o.weight = num(o.weight, 72);
        if (!Array.isArray(o.sports)) o.sports = [];
        if (!isObj(o.schedule)) o.schedule = { "월": 0, "화": 0, "수": 0, "목": 0, "금": 0, "토": 0, "일": 0 };
        return o;
      },
      migrate: function (v) {
        var o = /** @type {*} */ (v);
        if (o.scanMode == null) o.scanMode = "skip";
        if (o.split == null) o.split = "auto";
        if (o.metrics === undefined) o.metrics = null;
        if (o.scheduleMode == null) o.scheduleMode = "fixed";
        o.v = 2;
        return o;
      }
    },
    PROGRESS: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (o.history != null && !Array.isArray(o.history)) throw new Error("history_array");
        if (!Array.isArray(o.history)) o.history = [];
        if (!isObj(o.sets)) o.sets = {};
        return o;
      }
    },
    LOG: {
      kind: "json", def: null, version: C.LOG_VERSION || 2,
      validate: function (v) {
        var o = objOrThrow(v);
        /* 값이 '있는데' 형식이 틀리면 손상으로 봅니다(조용히 고쳐 쓰지 않음). */
        if (o.sessions != null && !isObj(o.sessions)) throw new Error("sessions_object");
        if (o.ex != null && !isObj(o.ex)) throw new Error("ex_object");
        if (o.pain != null && !isObj(o.pain)) throw new Error("pain_object");
        if (!isObj(o.sessions)) o.sessions = {};
        if (!isObj(o.ex)) o.ex = {};
        if (!isObj(o.feedback)) o.feedback = {};
        if (!isObj(o.pain)) o.pain = { shoulder: [], knee: [], waist: [] };
        return o;
      },
      migrate: function (v) {
        var o = /** @type {*} */ (v);
        if (!isObj(o.sessions)) o.sessions = {};
        if (!isObj(o.ex)) o.ex = {};
        if (!isObj(o.feedback)) o.feedback = {};
        if (!isObj(o.pain)) o.pain = { shoulder: [], knee: [], waist: [] };
        if (!isObj(o.split)) o.split = { key: "full", choice: "auto", dayIndex: 0, lastTrained: {} };
        if (!isObj(o.stats)) o.stats = { increases: 0, painEvents: 0 };
        o.v = 2;
        return o;
      }
    },
    LOADS: {
      kind: "json", def: {},
      validate: function (v) {
        var o = objOrThrow(v);
        Object.keys(o).forEach(function (k) { var n = Number(o[k]); if (!isFinite(n)) delete o[k]; else o[k] = n; });
        return o;
      }
    },
    ENDURANCE: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!Array.isArray(o.items)) o.items = [];
        return o;
      }
    },
    BAR: {
      kind: "string", def: "20",
      validate: function (v) {
        var n = Number(v);
        if (!isFinite(n) || n < 0 || n > 200) throw new Error("bar_range");
        return String(n);
      }
    },
    TUNE: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!isObj(o.pct)) o.pct = {};
        return o;
      }
    },
    SCANS: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!Array.isArray(o.items)) o.items = [];
        o.items = o.items.filter(function (it) { return isObj(it); }).map(function (it) {
          if (!it.date && it.at) it.date = String(it.at).slice(0, 10);
          if (it.label == null) it.label = "스캔";
          return it;
        });
        return o;
      }
    },
    GEAR: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!Array.isArray(o.items)) o.items = [];
        return o;
      }
    },
    INJURY: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!isObj(o.active)) o.active = {};
        if (!Array.isArray(o.items)) o.items = [];
        return o;
      }
    },
    SUPERSET: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        return o;
      }
    },
    ROUTINES: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!Array.isArray(o.items)) o.items = [];
        return o;
      }
    },
    SWAPS: {
      kind: "json", def: {},
      validate: function (v) { return objOrThrow(v); }
    },
    PAINHOLD: {
      kind: "json", def: {},
      validate: function (v) { return objOrThrow(v); }
    },
    MUSCLE: {
      kind: "string", def: "0.35",
      /* 값 범위(0~1)는 읽는 쪽(body3d-api.js)에서 맞춥니다.
         저장 단계에서 값을 바꾸면 백업 왕복이 어긋나므로 숫자 여부만 검사합니다. */
      validate: function (v) {
        var n = Number(v);
        if (!isFinite(n)) throw new Error("muscle_number");
        return String(n);
      }
    },
    RESTORED: {
      kind: "json", def: null,
      validate: function (v) {
        if (v == null) return null;
        var o = objOrThrow(v);
        if (o.msg != null) o.msg = String(o.msg);
        return o;
      }
    },
    BACKUP_AT: {
      kind: "string", def: "",
      validate: function (v) {
        var s = String(v == null ? "" : v);
        if (s && isNaN(new Date(s).getTime())) throw new Error("date_expected");
        return s;
      }
    },
    /* v0.8.0 — 30초 온보딩 결과(방식·시간·수준·출생연도). 프로필 저장 전에 쓰는 임시 정본입니다. */
    QUICK: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        o.minutes = num(o.minutes, 25);
        if (o.birthYear != null) {
          var y = num(o.birthYear, 0);
          o.birthYear = y > 1900 && y < 2100 ? Math.round(y) : null;
        }
        return o;
      }
    },
    /* v0.8.0 — 가이드 주행 세션 기록. XP·연속·카드는 저장하지 않고 여기서 파생합니다(W1-3). */
    PLAYER: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!Array.isArray(o.sessions)) o.sessions = [];
        o.sessions = o.sessions.filter(function (s) { return isObj(s) && s.date; });
        if (!Array.isArray(o.protected)) o.protected = [];
        if (!isObj(o.cards)) o.cards = { week: "", used: 0 };
        return o;
      }
    },
    /* v0.8.0 — 기초체력 검사 이력(4주 비교). */
    BASELINE: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!Array.isArray(o.tests)) o.tests = [];
        o.tests = o.tests.filter(function (t) { return isObj(t) && t.at; });
        return o;
      }
    },
    /* v0.8.0 — 화면 설정(데이터 모드·튜토리얼 노출). */
    UI: {
      kind: "json", def: null, version: 1,
      validate: function (v) {
        var o = objOrThrow(v);
        if (!isObj(o.seenTutorial)) o.seenTutorial = {};
        o.dataMode = !!o.dataMode;
        return o;
      }
    }
  };

  var NAMES = Object.keys(KEYS);
  var PREFIX = "fitplace.bodyscan.";

  /* ------------------------------------------------------------
     이벤트 · 알림
     ------------------------------------------------------------ */
  /** @type {Object<string, Function[]>} */
  var listeners = {};
  function emit(evt, payload) {
    (listeners[evt] || []).forEach(function (fn) {
      try { fn(payload); } catch (e) { console.warn("[store] listener error", evt, e && e.message); }
    });
  }

  var noticedKeys = {};

  function getNoticeEl() { return document.getElementById("bsTopNotice"); }

  /**
   * 화면 상단 공통 배너. 같은 문구가 떠 있으면 새로 만들지 않습니다.
   * @param {string} text
   * @param {{kind?: string, action?: string, onAction?: Function, autoHide?: number, id?: string}} [opts]
   */
  function notice(text, opts) {
    opts = opts || {};
    if (!document.body) {
      /* 아직 body 가 없으면 그려진 뒤로 미룹니다(경계 안에서 경계가 깨지지 않게). */
      document.addEventListener("DOMContentLoaded", function () { notice(text, opts); }, { once: true });
      return null;
    }
    var el = getNoticeEl();
    if (!el) {
      el = document.createElement("div");
      el.id = "bsTopNotice";
      el.className = "bs-top-notice";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.className = "bs-top-notice" + (opts.kind ? " " + opts.kind : "");
    el.innerHTML = "";
    var span = document.createElement("span");
    span.className = "bs-top-notice-text";
    span.textContent = text;
    el.appendChild(span);
    if (opts.action) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "bs-top-notice-btn";
      b.textContent = opts.action;
      b.addEventListener("click", function () {
        try { if (opts.onAction) opts.onAction(); else hideNotice(); } catch (e) { console.warn("[store] notice action failed", e && e.message); }
      });
      el.appendChild(b);
    }
    var x = document.createElement("button");
    x.type = "button";
    x.className = "bs-top-notice-x";
    x.setAttribute("aria-label", "닫기");
    x.textContent = "×";
    x.addEventListener("click", hideNotice);
    el.appendChild(x);
    el.hidden = false;
    if (opts.autoHide) setTimeout(hideNotice, opts.autoHide);
    return el;
  }

  function hideNotice() {
    var el = getNoticeEl();
    if (el) el.hidden = true;
  }

  /* ------------------------------------------------------------
     저수준 읽기/쓰기
     ------------------------------------------------------------ */
  /** @returns {Storage|null} */
  function store() {
    try { return window.localStorage; } catch (e) { console.warn("[store] localStorage 접근 불가", e && e.message); return null; }
  }

  /** @param {string} baseKey */
  function rawGet(baseKey) {
    var ls = store();
    if (!ls) return null;
    try { return ls.getItem(baseKey); } catch (e) { console.warn("[store] 읽기 실패", baseKey, e && e.message); return null; }
  }

  /** @param {string} baseKey @param {string} raw */
  function rawSet(baseKey, raw) {
    var ls = store();
    if (!ls) return false;
    try { ls.setItem(baseKey, raw); return true; }
    catch (e) { console.warn("[store] 쓰기 실패", baseKey, e && e.name); return false; }
  }

  /** @param {string} baseKey */
  function rawRemove(baseKey) {
    var ls = store();
    if (!ls) return false;
    try { ls.removeItem(baseKey); return true; } catch (e) { console.warn("[store] 삭제 실패", baseKey, e && e.message); return false; }
  }

  /* ------------------------------------------------------------
     세션 임시 저장(sessionStorage) — 주행 중 새로고침 복구 전용.
     영속 기록이 아니므로 KEYS 에 넣지 않고, 저장소 접근도 이 파일 안에서만 합니다.
     ------------------------------------------------------------ */
  /** @returns {Storage|null} */
  function sessionStore() {
    try { return window.sessionStorage; } catch (e) { console.warn("[store] sessionStorage 접근 불가", e && e.message); return null; }
  }

  var TMP_BASE = "fitplace.bodyscan.";
  var TMP_PREFIX = TMP_BASE + "tmp.";

  /** @param {string} name @returns {*} */
  function tempGet(name) {
    var ss = sessionStore();
    if (!ss) return null;
    try {
      var raw = ss.getItem(TMP_PREFIX + name);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { console.warn("[store] 임시값 읽기 실패", name, e && e.message); return null; }
  }

  /** @param {string} name @param {*} value */
  function tempSet(name, value) {
    var ss = sessionStore();
    if (!ss) return false;
    try { ss.setItem(TMP_PREFIX + name, JSON.stringify(value)); return true; }
    catch (e) { console.warn("[store] 임시값 쓰기 실패", name, e && e.name); return false; }
  }

  /** @param {string} name */
  function tempRemove(name) {
    var ss = sessionStore();
    if (!ss) return false;
    try { ss.removeItem(TMP_PREFIX + name); return true; }
    catch (e) { console.warn("[store] 임시값 삭제 실패", name, e && e.message); return false; }
  }

  /**
   * @param {string} name
   * @returns {KeySpec}
   */
  function specOf(name) {
    var s = SPEC[name];
    if (!s) throw new Error("unknown_key:" + name);
    return s;
  }

  /** @param {string} name @returns {string} */
  function keyOf(name) {
    if (!KEYS[name]) throw new Error("unknown_key:" + name);
    return KEYS[name];
  }

  function serialize(spec, value) {
    return spec.kind === "string" ? String(value) : JSON.stringify(value);
  }

  function clone(v) {
    if (v == null) return v;
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { console.warn("[store] 값 복제 실패", e && e.message); return v; }
  }

  /**
   * parse → migrate → validate
   * @param {string} name
   * @param {string|null} raw
   * @returns {{ok: boolean, value: *, corrupt?: string, error?: string}}
   */
  function decode(name, raw) {
    var spec = specOf(name);
    if (raw == null || raw === "") return { ok: true, value: clone(spec.def) };
    if (spec.kind === "string") {
      try { return { ok: true, value: spec.validate(raw) }; }
      catch (e) { return { ok: false, value: clone(spec.def), corrupt: raw, error: String(e && e.message) }; }
    }
    var val;
    try { val = JSON.parse(raw); }
    catch (e) { return { ok: false, value: clone(spec.def), corrupt: raw, error: "json_parse" }; }
    /* 기본값(null)을 써 둔 키를 다시 읽을 때 손상으로 오판하지 않습니다. */
    if (val === null) return { ok: true, value: clone(spec.def) };
    try { val = migrate(name, val); } catch (e) { return { ok: false, value: clone(spec.def), corrupt: raw, error: "migrate" }; }
    try { return { ok: true, value: spec.validate(val) }; }
    catch (e) { return { ok: false, value: clone(spec.def), corrupt: raw, error: String(e && e.message) }; }
  }

  /**
   * 오래된 값은 버전에 맞춰 올립니다. 모르는 미래 버전은 손대지 않습니다.
   * @param {string} name
   * @param {*} val
   * @returns {*}
   */
  function migrate(name, val) {
    var spec = specOf(name);
    if (!spec.version || !spec.migrate || !isObj(val)) return val;
    var v = isObj(val) && typeof (/** @type {*} */(val).v) === "number" ? (/** @type {*} */(val).v) : spec.version;
    if (v > spec.version) return val;              // 앞선 버전 앱이 남긴 값 — 그대로 둠
    if (v < spec.version) return spec.migrate(val, v);
    return val;
  }

  /**
   * 손상된 원본을 `<키>.corrupt.<ISO>` 로 보존하고 기본값으로 복구합니다.
   * @param {string} name
   * @param {string} raw
   */
  function preserveCorrupt(name, raw) {
    var stamp = new Date().toISOString().replace(/[:.]/g, "-");
    var kept = keyOf(name) + ".corrupt." + stamp;
    if (rawSet(kept, raw)) {
      console.warn("[store] 손상된 기록 보존", kept);
    } else {
      console.warn("[store] 손상된 기록을 보존하지 못했습니다", name);
    }
    return kept;
  }

  /* ------------------------------------------------------------
     실패 배지 (+1회 재시도)
     ------------------------------------------------------------ */
  var lastFail = null;   // { name, value }

  /** @param {string} name @param {*} value */
  function notifySaveFailure(name, value) {
    lastFail = { name: name, value: value };
    notice("저장하지 못했어요 — 저장 공간이 부족하거나 브라우저가 저장을 막았습니다. 기록은 화면에 남아 있어요.", {
      kind: "error",
      action: "다시 시도",
      onAction: function () {
        if (!lastFail) return;
        var ok = set(lastFail.name, lastFail.value);
        if (ok) { lastFail = null; notice("다시 저장했습니다.", { kind: "ok", autoHide: 3000 }); }
        else notice("다시 시도했지만 저장하지 못했습니다. 브라우저 저장 공간을 비운 뒤 새로고침해 주세요.", { kind: "error" });
      }
    });
    emit("save-failed", { name: name });
  }

  /* ------------------------------------------------------------
     공개 API
     ------------------------------------------------------------ */
  /**
   * 저장 값을 읽습니다. 없거나 손상됐으면 기본값(안전 복구)을 돌려줍니다.
   * @param {string} name
   * @returns {*}
   */
  function get(name) {
    var raw = rawGet(keyOf(name));
    var res = decode(name, raw);
    if (!res.ok) {
      preserveCorrupt(name, String(raw));
      // 손상 값은 기본값으로 바꿔 두어, 다음 읽기에서 같은 배너가 반복되지 않게 합니다.
      rawSet(keyOf(name), serialize(specOf(name), res.value));
      if (!noticedKeys[name]) {
        noticedKeys[name] = true;
        notice("일부 기록을 읽지 못해 기본값으로 열었습니다 · 원본은 기기에 보관해 두었어요.", { kind: "warn", autoHide: 8000 });
      }
      emit("corrupt", { name: name, raw: raw, error: res.error });
    }
    return res.value;
  }

  /**
   * 저장 값을 정규화해 씁니다. 실패하면 false + 상단 배지.
   * @param {string} name
   * @param {*} value
   * @returns {boolean}
   */
  function set(name, value) {
    var spec = specOf(name);
    var normalized;
    try { normalized = spec.validate(clone(value)); }
    catch (e) {
      console.warn("[store] 잘못된 값을 쓰지 않습니다", name, e && e.message);
      return false;
    }
    var ok = rawSet(keyOf(name), serialize(spec, normalized));
    if (!ok) notifySaveFailure(name, value);
    else emit("saved", { name: name });
    return ok;
  }

  /**
   * 읽고 → 고치고 → 쓰기. 콜백이 값을 반환하면 저장합니다.
   * @param {string} name
   * @param {(cur:*) => *} fn
   * @returns {*}
   */
  function update(name, fn) {
    var next = fn(get(name));
    if (next === undefined) return get(name);
    set(name, next);
    return next;
  }

  /** @param {string} name */
  function remove(name) {
    return rawRemove(keyOf(name));
  }

  /**
   * 등록된 키 17개를 그대로 문자열로 내보냅니다(손으로 적은 목록 없음).
   * @returns {Object<string, string>}
   */
  function exportAll() {
    /** @type {Object<string,string>} */
    var out = {};
    NAMES.forEach(function (n) {
      var raw = rawGet(KEYS[n]);
      if (raw != null) out[KEYS[n]] = raw;
    });
    return out;
  }

  /**
   * 백업 파일의 settings 를 한 번에 복원합니다(전부 성공 또는 원상 복구).
   * @param {Object<string,string>} settings  { 실제키: 원본 문자열 }
   * @param {{onlyEmpty?: boolean}} [opts]
   * @returns {{ok: boolean, restored: number, kept: number, failed: number, error?: string}}
   */
  function importAll(settings, opts) {
    opts = opts || {};
    var baseByKey = {};
    NAMES.forEach(function (n) { baseByKey[KEYS[n]] = n; });

    /** @type {{name:string, raw:string}[]} */
    var plan = [];
    /** @type {Object<string,string|null>} */
    var before = {};
    var kept = 0, failed = 0;

    var keys = Object.keys(settings || {});
    for (var i = 0; i < keys.length; i++) {
      var full = keys[i];
      var name = baseByKey[full];
      if (!name) continue;                       // 모르는 키는 건너뜀
      var incoming = settings[full];
      if (incoming == null) continue;
      if (opts.onlyEmpty && rawGet(full) != null) { kept++; continue; }
      var res = decode(name, String(incoming));
      if (!res.ok) { failed++; console.warn("[store] 복원 값이 형식에 맞지 않아 건너뜁니다", name, res.error); continue; }
      plan.push({ name: name, raw: serialize(specOf(name), res.value) });
      before[full] = rawGet(full);
    }
    if (!plan.length) return { ok: failed === 0, restored: 0, kept: kept, failed: failed, error: failed ? "invalid_values" : "" };

    var written = [];
    for (var j = 0; j < plan.length; j++) {
      var p = plan[j];
      if (!rawSet(KEYS[p.name], p.raw)) {
        // 하나라도 실패하면 이미 쓴 값을 되돌립니다(전부 성공 또는 전부 롤백).
        written.forEach(function (n) {
          var prev = before[KEYS[n]];
          if (prev == null) rawRemove(KEYS[n]); else rawSet(KEYS[n], prev);
        });
        return { ok: false, restored: 0, kept: kept, failed: failed + 1, error: "write_failed" };
      }
      written.push(p.name);
    }
    emit("imported", { restored: written.length });
    return { ok: true, restored: written.length, kept: kept, failed: failed };
  }

  /** @returns {{removed:number, keys:number, left:string[]}} */
  function resetAll() {
    var stored = listStored();
    var failed = [];
    stored.forEach(function (k) { if (!rawRemove(k)) failed.push(k); });
    var left = listStored();
    emit("reset", { removed: stored.length - left.length });
    return { removed: stored.length - left.length, keys: stored.length, left: left };
  }

  /** 저장소에 실제로 있는 앱 키(preview 접두사 포함) */
  /** @returns {string[]} */
  function listStored() {
    var ls = store();
    if (!ls) return [];
    var out = [];
    var pre = window.__PREVIEW_PREFIX__ || "";
    try {
      for (var i = 0; i < ls.length; i++) {
        var k = ls.key(i);
        if (!k) continue;
        var bare = pre && k.indexOf(pre) === 0 ? k.slice(pre.length) : k;
        if (bare.indexOf(PREFIX) === 0) out.push(k);
      }
    } catch (e) { console.warn("[store] 키 목록을 읽지 못했습니다", e && e.message); }
    return out;
  }

  /** @returns {{registered:number, stored:string[], unknown:string[]}} */
  function audit() {
    var known = {};
    NAMES.forEach(function (n) { known[KEYS[n]] = 1; });
    var stored = listStored();
    var pre = window.__PREVIEW_PREFIX__ || "";
    var unknown = stored.filter(function (k) {
      var bare = pre && k.indexOf(pre) === 0 ? k.slice(pre.length) : k;
      if (known[bare]) return false;
      return bare.indexOf(PREFIX) === 0 && bare.indexOf(".corrupt.") < 0;
    });
    return { registered: NAMES.length, stored: stored, unknown: unknown };
  }

  /* ------------------------------------------------------------
     전역 오류 경계 (W5) — 빈 화면 대신 안내 + 새로고침
     ------------------------------------------------------------ */
  var errSeen = {};
  function installErrorBoundary() {
    if (window.__BS_ERROR_BOUNDARY__) return;
    window.__BS_ERROR_BOUNDARY__ = true;

    function report(what, sig) {
      if (errSeen[sig]) return;              // 같은 오류는 한 번만
      errSeen[sig] = true;
      console.warn("[error-boundary]", what);
      notice("문제가 생겼지만 기록은 그대로 있습니다. 새로고침하면 이어서 쓸 수 있어요.", {
        kind: "error",
        action: "새로고침",
        onAction: function () { location.reload(); }
      });
      emit("crash", { what: what });
    }

    window.addEventListener("error", function (e) {
      try {
        var msg = (e && e.message) || "error";
        report(msg + " @" + ((e && e.filename) || "") + ":" + ((e && e.lineno) || 0), "err:" + msg + ":" + ((e && e.lineno) || 0));
      } catch (x) { console.warn("[error-boundary] 처리 실패", x && x.message); }
    });
    window.addEventListener("unhandledrejection", function (e) {
      try {
        var r = e && e.reason;
        var msg = (r && (r.message || r)) || "promise";
        report("promise: " + msg, "rej:" + msg);
      } catch (x) { console.warn("[error-boundary] 처리 실패", x && x.message); }
    });
  }

  window.Store = {
    KEYS: KEYS,
    key: keyOf,
    keys: function () { return NAMES.slice(); },
    get: get,
    getRaw: function (name) { return rawGet(keyOf(name)); },
    set: set,
    update: update,
    remove: remove,
    exportAll: exportAll,
    importAll: importAll,
    resetAll: resetAll,
    listStored: listStored,
    audit: audit,
    spec: function (name) { return specOf(name); },
    decode: decode,
    notice: notice,
    hideNotice: hideNotice,
    tempGet: tempGet,
    tempSet: tempSet,
    tempRemove: tempRemove,
    installErrorBoundary: installErrorBoundary,
    on: function (evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); },
    lastFail: function () { return lastFail; }
  };

  /* 이 파일이 가장 먼저 실행되는 앱 스크립트이므로, 여기서 바로 경계를 세웁니다.
     (app.js 부트에서 한 번 더 호출해도 설치 여부를 확인하고 넘어갑니다.) */
  installErrorBoundary();
})();
