#!/usr/bin/env python3
"""
v0.6.0 패치 적용기 — preview/ 를 v0.6.0-preview 로 올립니다.

· apply_v050_patches.py 가 만든 preview/ 위에 덧붙입니다(같은 패치를 두 번 적용하지 않음).
· 루트(운영) 파일은 읽기만 하며 절대 수정하지 않습니다.
· 새 모듈(v060.js · livecam.js · v060.css)은 preview/ 안에 원본이 있어야 하며, 없으면 즉시 실패합니다.

바뀌는 것
  index.html  : v060.css 링크 · livecam.js/v060.js 스크립트 · 캐시버스팅 ?v=0.6.0
  config.js   : 0.6.0-preview · v0.6.0 미리보기
  sw.js       : 캐시 bodyscan-0.6.0 · 새 모듈 3종 추가
  app.js      : 스캔 결과 훅 · 기구 필터 훅 · 보정값 병합 · 백업/복원 · window.BS 훅
  avatar.js   : 가슴·허벅지·종아리 배율 반영(3D와 같은 이름 chestF·thighF·calfF — v0.7.0-fix)
  body3d.js   : 수동 보정 모프 + 700ms 이징(시점 전환 부드럽게)
  data-admin.js: 스캔 건수 통계 한 칸
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRE = os.path.join(ROOT, "preview")
ERRORS = []
NEW_MODULES = ["v060.js", "livecam.js", "v060.css"]


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(p, s):
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)


def sub_once(text, old, new, label):
    if old not in text:
        ERRORS.append("앵커 없음: " + label)
        return text
    if text.count(old) != 1:
        ERRORS.append("앵커 중복(%d): %s" % (text.count(old), label))
        return text
    return text.replace(old, new)


def patch_index(html):
    if "@v060:scripts" not in html:
        if "@v050:scripts" not in html:
            ERRORS.append("index.html 이 v0.5.0 산출물이 아닙니다.")
        else:
            html = sub_once(
                html,
                '<link rel="stylesheet" href="v050.css?v=0.5.0">',
                '<link rel="stylesheet" href="v050.css?v=0.5.0">\n'
                '<!--@v060:link--><link rel="stylesheet" href="v060.css?v=0.6.0">',
                "index/v060-css")
            html = sub_once(
                html,
                '<script src="data-admin.js?v=0.5.0"></script>',
                '<script src="data-admin.js?v=0.5.0"></script>\n'
                '<!--@v060:scripts-->\n'
                '<script src="livecam.js?v=0.5.0"></script>\n'
                '<script src="v060.js?v=0.5.0"></script>',
                "index/v060-scripts")
    html = html.replace("?v=0.5.0", "?v=0.6.0")
    return html


def patch_config(cfg):
    cfg = cfg.replace('version: "0.5.0-preview"', 'version: "0.6.0-preview"')
    cfg = cfg.replace('versionLabel: "v0.5.0 미리보기"', 'versionLabel: "v0.6.0 미리보기"')
    cfg = cfg.replace('builtAt: "2026-12-07"', 'builtAt: "2026-12-07"')
    return cfg


def patch_sw(sw):
    if "@v060" not in sw:
        sw = sw.replace('var VERSION = "0.5.0";', '/*@v060*/ var VERSION = "0.6.0";')
        sw = sub_once(
            sw,
            '  "./v050.css",',
            '  "./v050.css",\n  "./v060.css",\n  "./v060.js",\n  "./livecam.js",',
            "sw/assets")
        sw = sw.replace("체형스캔 서비스워커 — v0.5.0", "체형스캔 서비스워커 — v0.6.0")
        sw = sw.replace("버전 쿼리(?v=0.5.0)", "버전 쿼리(?v=0.6.0)")
    return sw


def patch_app(js):
    if "@v060:site" not in js:
        js = sub_once(
            js,
            """'" data-main="1" data-ex="' + esc(d.name) + '" data-sets="'""",
            """'" data-main="1" data-site="' + esc(d.site || "") + '" data-ex="' + esc(d.name) + '" data-sets="'""",
            "app/site1")
        js = sub_once(
            js,
            """return '<li class="' + liCls + '" data-item="' + key + '" data-main="1"' + wtAttrs + '>'""",
            """/*@v060:site*/ return '<li class="' + liCls + '" data-item="' + key + '" data-main="1" data-site="' + esc(d.site || "") + '" data-ex="' + esc(d.name) + '"' + wtAttrs + '>'""",
            "app/site2")
    if "renderCustom: renderCustom" not in js and "renderStep5: renderStep5," in js:
        js = js.replace("renderQuests: renderQuests, renderToday: renderToday, renderStep5: renderStep5,",
                        "renderQuests: renderQuests, renderToday: renderToday, renderStep5: renderStep5, renderCustom: renderCustom,")
    if "@v060:scan" in js:
        return js

    js = sub_once(
        js,
        """    renderFrames(res);
    renderGate(res, failed);
    refreshCTA();
  }""",
        """    renderFrames(res);
    renderGate(res, failed);
    refreshCTA();
    /*@v060:scan*/ if (window.V060 && window.V060.onScan) { try { window.V060.onScan(S.scan, failed); } catch (e) { /* 안내 카드는 없어도 화면은 동작 */ } }
  }""",
        "app/finishScan")

    js = sub_once(
        js,
        """    /*@v040:swapapply*/
    q = applySwaps(q);
    S.plan = q.plan;""",
        """    /*@v040:swapapply*/
    q = applySwaps(q);
    /*@v060:gear*/ if (window.V060 && window.V060.filterGear) { try { q = window.V060.filterGear(q); } catch (e) { /* 기구 필터 실패는 무시 */ } }
    S.plan = q.plan;""",
        "app/gear")

    js = sub_once(
        js,
        """    var now = { shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac, legRatio: m.legRatio, cva: m.cva };
    var goal = paramsAt(weeks);""",
        """    var now = { shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac, legRatio: m.legRatio, cva: m.cva };
    var goal = paramsAt(weeks);
    /*@v060:tune*/ if (window.V060 && window.V060.mergeParams) {
      try { window.V060.mergeParams(now); window.V060.mergeParams(goal); } catch (e) { /* 보정값이 없어도 동작 */ }
    }
    now.bmi = bmi(); goal.bmi = bmi();""",
        "app/tune")

    js = sub_once(
        js,
        """        window.Body3D.setGender(S.gender);
        window.Body3D.setCompare(
          { shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac, legRatio: m.legRatio, bmi: bmi() },
          { shoulderFrac: goal.shoulderFrac, waistFrac: goal.waistFrac, hipFrac: goal.hipFrac, legRatio: goal.legRatio, bmi: bmi() }
        );""",
        """        window.Body3D.setGender(S.gender);
        /*@v060:body3d*/ window.Body3D.setCompare(now, goal);""",
        "app/body3d")

    js = sub_once(
        js,
        """          o.log = window.Log.exportData();
          txt = JSON.stringify(o, null, 2);""",
        """          o.log = window.Log.exportData();
          /*@v060:backup*/
          if (window.Endurance) { try { o.endurance = window.Endurance.exportData(); } catch (e2) { /* 무시 */ } }
          if (window.V060) { try { o.scans = window.V060.scans.exportData(); } catch (e2) { /* 무시 */ } }
          txt = JSON.stringify(o, null, 2);""",
        "app/backup")

    js = sub_once(
        js,
        """              if (o && o.log) lr = window.Log.importData(o.log);""",
        """              if (o && o.log) lr = window.Log.importData(o.log);
              /*@v060:import*/
              if (o && o.scans && window.V060) { try { window.V060.scans.importData(JSON.stringify(o.scans)); } catch (e2) { /* 무시 */ } }""",
        "app/import")

    js = sub_once(
        js,
        """            renderSplitCard();
            renderQuests(true);
            renderTitles();""",
        """            renderSplitCard();
            renderQuests(true);
            renderTitles();
            /*@v060:scanrender*/ if (window.V060) { try { window.V060.scans.render(); } catch (e2) { /* 무시 */ } }""",
        "app/scanrender")

    js = sub_once(
        js,
        """    goTab(tab || (S.onbEdit ? "body" : "today"));
    S.onbEdit = false;""",
        """    goTab(tab || (S.onbEdit ? "body" : "today"));
    S.onbEdit = false;
    /*@v060:enter*/ if (window.V060 && window.V060.onEnterMain) { try { window.V060.onEnterMain(); } catch (e) { /* 무시 */ } }""",
        "app/enterMain")

    js = sub_once(
        js,
        """  /* ================= 초기화 ================= */
  function init() {""",
        """  /* ================= v0.6.0 모듈 훅 =================
     v060.js(수동 보정 · 스캔 이력 · 기구 · 슈퍼세트 · 히스토리)가
     앱 상태와 렌더 함수를 쓸 수 있도록 넘깁니다. 외부로 나가지 않습니다. */
  /*@v060:api*/
  window.BS = {
    S: S, toast: toast, goOnb: goOnb, goTab: goTab, startRest: startRest,
    renderBA: renderBA, renderTimeline: renderTimeline, renderBodyStats: renderBodyStats,
    renderQuests: renderQuests, renderToday: renderToday, renderStep5: renderStep5, renderCustom: renderCustom,
    saveOnboarding: saveOnboarding, profile: profile, bmi: bmi, paramsAt: paramsAt,
    TIMES: TIMES, TIME_LABEL: TIME_LABEL
  };

  /* ================= 초기화 ================= */
  function init() {""",
        "app/api")

    return js


def patch_avatar(js):
    js = avatar_alias(js)
    js = avatar_mix(js)
    return js


AVATAR_HELPER = ("    /*@v060:alias 수동 보정 배율 — 3D(body3d.js)와 같은 이름(chestF·thighF·calfF)을 읽습니다.\n"
                 "       옛 이름(*Mul)도 계속 인식합니다: 예전 저장본·구버전 모듈과 섞여도 그림이 틀어지지 않게. */\n"
                 "    function mul(f, legacy) { var v = Number(f); if (!(v > 0)) v = Number(legacy); return v > 0 ? v : 1; }\n")

AVATAR_BODY = [
    (r"[ \t]*(?:/\*@v060\*/\s*)?var chest = sh \* 0\.93[^;]*;[ \t]*(?://[^\n]*)?",
     "    var chest = sh * 0.93 * mul(p.chestF, p.chestMul);"),
    (r"[ \t]*(?:/\*@v060\*/\s*)?var thighTop = Math\.max\(2\.9, hip \* 0\.82\)[^;]*;[ \t]*(?://[^\n]*)?",
     "    var thighTop = Math.max(2.9, hip * 0.82) * mul(p.thighF, p.thighMul);   // 허벅지 윗폭 — 골반 반폭의 82%"),
    (r"[ \t]*(?:/\*@v060\*/\s*)?var calfW = kneeW \* 1\.15[^;]*;[ \t]*(?://[^\n]*)?",
     "    var calfW = kneeW * 1.15 * mul(p.calfF, p.calfMul);   // 종아리 근육 — 무릎보다 볼록"),
]


def avatar_alias(js):
    """2D 아바타가 3D와 같은 보정 이름(chestF·thighF·calfF)을 읽게 합니다.

    v0.6.0 패치는 2D에만 있던 이름(*Mul)을 그대로 썼고, mergeParams 는 3D 이름(*F)을 썼습니다.
    그래서 2D 그림만 가슴·허벅지·종아리 보정을 놓쳤습니다(v0.7.0 발견).
    운영 루트에서 다시 빌드해도 같은 결함이 돌아오지 않도록 이 변환을 빌드 단계에 둡니다.
    """
    if "@v060:alias" in js:
        return js
    for pat, rep in AVATAR_BODY:
        if not re.search(pat, js):
            ERRORS.append("앵커 없음: avatar/alias(" + rep[4:24] + ")")
            continue
        js = re.sub(pat, rep.replace("\\", "\\\\"), js, count=1)
    js = sub_once(js, "    var chest = sh * 0.93 * mul(p.chestF", AVATAR_HELPER + "    var chest = sh * 0.93 * mul(p.chestF", "avatar/alias-helper")
    return js


def avatar_mix(js):
    """morph 보간(mix)에서도 보정 배율이 1.0으로 돌아가지 않게 합니다."""
    if "@v060:mix" in js:
        return js
    js = sub_once(
        js,
        """      legRatio: lerp(from.legRatio || 0.5, to.legRatio || 0.5, t),
      cva: lerp(from.cva || 48, to.cva || 48, t)
    };""",
        """      legRatio: lerp(from.legRatio || 0.5, to.legRatio || 0.5, t),
      cva: lerp(from.cva || 48, to.cva || 48, t),
      /*@v060:mix 수동 보정 배율도 보간합니다 — morph 중에 가슴·허벅지·종아리가 1.0으로 돌아가지 않게. */
      chestF: m(from.chestF, to.chestF),
      thighF: m(from.thighF, to.thighF),
      calfF: m(from.calfF, to.calfF)
    };""",
        "avatar/mix")
    # 위에서 쓰는 m() 은 mix 첫 줄에서 정의합니다.
    return sub_once(
        js,
        """  function mix(from, to, t) {
    return {""",
        """  function mix(from, to, t) {
    function m(a, b) { var x = Number(a), y = Number(b); return lerp(x > 0 ? x : 1, y > 0 ? y : 1, t); }
    return {""",
        "avatar/mix-helper")


def patch_body3d(js):
    if "@v060:weights" in js:
        return js

    js = sub_once(
        js,
        """  add("chest", wSh * 0.5);
  add("thigh", wHip * 0.45);
  add("upperArm", wSh * 0.3);""",
        """  add("chest", wSh * 0.5);
  add("thigh", wHip * 0.45);
  add("upperArm", wSh * 0.3);

  /*@v060:weights 수동 보정(가슴·허벅지·종아리) 배율 — 1.0이 기준 */
  const addF = (name, f, sens) => {
    if (!isFinite(f)) return;
    if (Math.abs(f - 1) < 0.004) return;
    out.push([name, clamp((f - 1) / sens, -1, 1)]);
  };
  addF("chest", Number(p.chestF), 0.10);
  addF("thigh", Number(p.thighF), 0.12);
  addF("calf", Number(p.calfF), 0.14);""",
        "body3d/weights")

    js = sub_once(
        js,
        """function morphList(asset, gender) {""",
        """/*@v060:blend 두 시점의 비율을 부드럽게 잇습니다(4주~1년 모프 보간). */
function blendParams(a, b, t) {
  const A = a || {}, B = b || {};
  const out = {};
  Object.keys(Object.assign({}, A, B)).forEach((k) => {
    const x = Number(A[k]), y = Number(B[k]);
    if (isFinite(x) && isFinite(y)) out[k] = x + (y - x) * t;
    else if (isFinite(y)) out[k] = y;
    else if (isFinite(x)) out[k] = x;
  });
  return out;
}

function morphList(asset, gender) {""",
        "body3d/blend")

    js = sub_once(
        js,
        """    autoRotate: false,
    dirty: true,
    ready: false
  };""",
        """    autoRotate: false,
    dirty: true,
    ready: false,
    anim: null
  };""",
        "body3d/state")

    js = sub_once(
        js,
        """  function updateMeshes() {
    const sw = morphWeights(Object.assign({}, state.now, { muscle: state.muscle }), state.gender);
    applyWeights(geoSolid, info.base, sw, asset, state.gender);
    if (state.ghost && state.goal) {
      const gw = morphWeights(Object.assign({}, state.goal, { muscle: state.muscle }), state.gender);
      applyWeights(geoGhost, info.base, gw, asset, state.gender);
    } else if (state.ghost) {
      applyWeights(geoGhost, info.base, sw, asset, state.gender);
    }
    applyRing(rings[0], 0.54);
    applyRing(rings[1], 0.31);
    applyRing(rings[2], 0.10);
    state.dirty = true;
  }""",
        """  /*@v060:paint */
  function paintMeshes(nowP, goalP) {
    const sw = morphWeights(Object.assign({}, nowP, { muscle: state.muscle }), state.gender);
    applyWeights(geoSolid, info.base, sw, asset, state.gender);
    if (state.ghost && goalP) {
      const gw = morphWeights(Object.assign({}, goalP, { muscle: state.muscle }), state.gender);
      applyWeights(geoGhost, info.base, gw, asset, state.gender);
    } else if (state.ghost) {
      applyWeights(geoGhost, info.base, sw, asset, state.gender);
    }
    applyRing(rings[0], 0.54);
    applyRing(rings[1], 0.31);
    applyRing(rings[2], 0.10);
    state.dirty = true;
  }

  function updateMeshes() { paintMeshes(state.now, state.goal); }""",
        "body3d/paint")

    js = sub_once(
        js,
        """    if (state.autoRotate) { state.az += 0.35; placeCamera(); }
    if (!state.dirty) return;""",
        """    if (state.autoRotate) { state.az += 0.35; placeCamera(); }
    if (state.anim) {
      const k = clamp((t - state.anim.t0) / state.anim.dur, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      paintMeshes(
        blendParams(state.anim.from, state.now, e),
        state.goal ? blendParams(state.anim.fromGoal, state.goal, e) : null
      );
      if (k >= 1) state.anim = null;
    }
    if (!state.dirty) return;""",
        "body3d/frame")

    js = sub_once(
        js,
        """    setParams(params) { state.now = params || {}; updateMeshes(); },
    setCompare(now, goal) { state.now = now || {}; state.goal = goal || null; updateMeshes(); },""",
        """    setParams(params) { state.now = params || {}; state.anim = null; updateMeshes(); },
    /*@v060:ease 시점·보정 변경은 700ms 동안 부드럽게 이어집니다. */
    setCompare(now, goal) {
      const from = state.now || {}, fromGoal = state.goal || null;
      state.now = now || {};
      state.goal = goal || null;
      if (o.ease === false) { state.anim = null; updateMeshes(); return; }
      state.anim = { t0: performance.now(), from: from, fromGoal: fromGoal, dur: 700 };
      state.dirty = true;
    },""",
        "body3d/compare")

    js = sub_once(
        js,
        """    setMuscle(v) { state.muscle = clamp(Number(v) || 0, 0, 1); updateMeshes(); },""",
        """    setMuscle(v) { state.muscle = clamp(Number(v) || 0, 0, 1); state.anim = null; updateMeshes(); },""",
        "body3d/muscle")

    return js


def patch_data_admin(js):
    if "@v060" in js:
        return js
    js = sub_once(
        js,
        """      [\"수영·러닝\", s.endurance + \"건\"],
      [\"저장 용량\", (s.bytes / 1024).toFixed(1) + \"KB\"]""",
        """      [\"수영·러닝\", s.endurance + \"건\"],
      /*@v060*/[\"스캔\", (window.V060 ? window.V060.scans.count() : 0) + \"건\"],
      [\"저장 용량\", (s.bytes / 1024).toFixed(1) + \"KB\"]""",
        "data-admin/stat")
    return js



def _preview_version():
    """preview/constants.js 의 앱 버전 — 이미 새 버전이면 구 패치를 덮어쓰지 않기 위한 가드."""
    p = os.path.join(ROOT, "preview", "constants.js")
    if not os.path.exists(p):
        return (0,)
    with open(p, encoding="utf-8") as f:
        m = re.search(r'var\s+VERSION\s*=\s*"([0-9.]+)"', f.read())
    return tuple(int(x) for x in m.group(1).split(".")) if m else (0,)

def main():
    # v0.7.1 부터는 preview/ 가 정본입니다 — 구 버전 패치를 다시 덮어쓰지 않습니다.
    if _preview_version() >= (0, 7, 1):
        print("· preview/ 는 이미 v%s — 이 패치는 구 버전용이라 건너뜁니다." % ".".join(str(x) for x in _preview_version()))
        return 0
    for f in NEW_MODULES:
        if not os.path.exists(os.path.join(PRE, f)):
            ERRORS.append("preview/ 에 새 모듈이 없습니다: " + f)
    if ERRORS:
        for e in ERRORS:
            print("  ✗ " + e)
        return 1

    jobs = [
        ("index.html", patch_index),
        ("config.js", patch_config),
        ("sw.js", patch_sw),
        ("app.js", patch_app),
        ("avatar.js", patch_avatar),
        ("body3d.js", patch_body3d),
        ("data-admin.js", patch_data_admin),
    ]
    for name, fn in jobs:
        p = os.path.join(PRE, name)
        src = read(p)
        out = fn(src)
        if out != src:
            write(p, out)
            print("  ✓ 패치 " + name)
        else:
            print("  · 그대로 " + name)

    if ERRORS:
        for e in ERRORS:
            print("  ✗ " + e)
        return 1
    print("v0.6.0 패치 적용 완료")
    return 0


if __name__ == "__main__":
    sys.exit(main())
