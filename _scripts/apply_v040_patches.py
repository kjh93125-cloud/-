#!/usr/bin/env python3
"""
v0.4.0 패치 적용기 — preview/ 산출물을 만듭니다.

동작:
  1) 운영(beta-web 루트)의 앱 파일을 preview/로 복사
  2) index.html · app.js 에 v0.4.0 코드를 "고정된 앵커"에 삽입 (앵커가 없으면 즉시 실패)
  3) 버전 문자열·캐시버스팅 쿼리를 preview 값으로 치환

· 같은 패치를 두 번 적용하지 않습니다(마커 확인). 적용 여부를 파일별로 보고합니다.
· 루트(운영) 파일은 읽기만 하며 절대 수정하지 않습니다.
"""
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "preview")

APP_FILES = [
    "index.html", "styles.css", "config.js", "exercises.js", "exercise-figs.js",
    "analysis.js", "recommend.js", "multisport.js", "avatar.js", "weights.js",
    "log.js", "progression.js", "splits.js", "quests.js", "progress.js",
    "feedback.js", "app.js", "icon.svg", "manifest.webmanifest",
]
NEW_MODULES = ["plates.js", "endurance.js", "body3d-api.js"]

ERRORS = []


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(p, s):
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)


def sub_all(text, old, new, label, expect=None):
    n = text.count(old)
    if n == 0:
        ERRORS.append("앵커 없음: " + label)
        return text
    if expect is not None and n != expect:
        ERRORS.append("앵커 개수 불일치(%d, 기대 %d): %s" % (n, expect, label))
        return text
    return text.replace(old, new)


def sub_once(text, old, new, label):
    if old not in text:
        ERRORS.append("앵커 없음: " + label)
        return text
    if text.count(old) != 1:
        ERRORS.append("앵커 중복(%d): %s" % (text.count(old), label))
        return text
    return text.replace(old, new)


# ---------------------------------------------------------------- index.html
HEAD_LINK = '<!--@v040:link-->'
SCRIPT_MARK = "<!--@v040:scripts-->"


def patch_index(html):
    if "<!--@v040:link-->" in html:
        return html, "이미 적용됨"
    html = sub_once(
        html,
        '<link rel="stylesheet" href="styles.css?v=__VER__">',
        '<link rel="stylesheet" href="styles.css?v=__VER__">\n' + HEAD_LINK +
        '<link rel="stylesheet" href="v040.css?v=0.4.0">',
        "index/head-css")

    # preview 전용: 로드 초기 오류 수집기(QA용, 승격 시 제거)
    html = sub_once(
        html,
        '<link rel="stylesheet" href="styles.css?v=__VER__">',
        '<!--@v040:qaerr--><script>window.__QA_ERRORS__=[];'
        '(function(){var push=function(m){try{window.__QA_ERRORS__.push(String(m))}catch(e){}};'
        'window.addEventListener("error",function(e){push((e.message||"error")+" @"+(e.filename||"")+":"+(e.lineno||0))});'
        'window.addEventListener("unhandledrejection",function(e){push("promise: "+((e.reason&&e.reason.message)||e.reason))});'
        'var ce=console.error;console.error=function(){push("console: "+Array.prototype.join.call(arguments," "));ce.apply(console,arguments)};'
        '})();</script>\n<link rel="stylesheet" href="styles.css?v=0.4.0">',
        "index/qa-errors")

    scripts = (
        SCRIPT_MARK + "\n"
        '<script src="scope.js?v=__VER__"></script>\n'
        '<script src="plates.js?v=__VER__"></script>\n'
        '<script src="endurance.js?v=__VER__"></script>\n'
        '<script src="body3d-api.js?v=__VER__"></script>\n'
        '<script src="preview-ui.js?v=__VER__"></script>\n'
    )
    # scope.js는 다른 스크립트보다 먼저 실행되어야 하므로 첫 script 앞에 둡니다.
    html = sub_once(html, '<script src="config.js?v=__VER__"></script>',
                    scripts + '<script src="config.js?v=__VER__"></script>', "index/scripts")
    return html, "적용"


# ---------------------------------------------------------------- app.js
def patch_app(js):
    if "/*@v040:swap*/" in js:
        return js, "이미 적용됨"

    # 1) 교체 버튼 (본운동 줄)
    js = sub_once(
        js,
        """          var guide = '<button type="button" class="ex-info" data-guide="' + esc(d.name) + '" aria-label="' + esc(d.name) + ' 자세 보기" title="자세 보기">?</button>';""",
        """          var guide = '<button type="button" class="ex-info" data-guide="' + esc(d.name) + '" aria-label="' + esc(d.name) + ' 자세 보기" title="자세 보기">?</button>';
          /*@v040:swapbtn*/
          var swapBtn = '<button type="button" class="ex-swap" data-swap="' + esc(d.name) + '" aria-label="' + esc(d.name) + ' 다른 운동으로 교체">교체</button>';""",
        "app/swap-btn")

    js = sub_all(
        js,
        """'<div class="q-top"><b>' + d.name + safeTag + '</b>' + guide + '</div>'""",
        """'<div class="q-top"><b>' + d.name + safeTag + '</b>' + guide + swapBtn + '</div>'""",
        "app/q-top-swap", 2)

    # 1-b) v0.3.0 문구 오타 수정(통증 버튼) — v0.4.0에서 바로잡습니다.
    if "통증이 왼어요" in js:
        js = js.replace("통증이 왼어요", "통증이 왔어요")

    # 2) 교체 적용 (퀘스트 생성 직후)
    js = sub_once(
        js,
        """    S.plan = q.plan;
    S.todayQ = q;""",
        """    /*@v040:swapapply*/
    q = applySwaps(q);
    S.plan = q.plan;
    S.todayQ = q;""",
        "app/apply-swaps")

    # 3) 3D 체형 비교 갱신 (체형 탭 렌더 끝)
    js = sub_once(
        js,
        """        : "왼쪽이 지금, 오른쪽이 " + label + " 후입니다.") +
        ' <span class="ba-key"><i class="k-down"></i>감소 <i class="k-up"></i>증가 <i class="k-done"></i>목표 도달</span>';
    }
  }""",
        """        : "왼쪽이 지금, 오른쪽이 " + label + " 후입니다.") +
        ' <span class="ba-key"><i class="k-down"></i>감소 <i class="k-up"></i>증가 <i class="k-done"></i>목표 도달</span>';
    }

    /*@v040:body3d*/
    if (window.Body3D && S.tab === "body") {
      try {
        window.Body3D.setGender(S.gender);
        window.Body3D.setCompare(
          { shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac, legRatio: m.legRatio, bmi: bmi() },
          { shoulderFrac: goal.shoulderFrac, waistFrac: goal.waistFrac, hipFrac: goal.hipFrac, legRatio: goal.legRatio, bmi: bmi() }
        );
      } catch (e) { /* 3D가 없어도 2D는 동작 */ }
    }
  }""",
        "app/body3d-hook")

    # 4) 체형 탭 진입 시 3D 마운트(지연 로드)
    js = sub_once(
        js,
        """    if (name === "body") { renderBA(); renderBodyStats(); renderTimeline(false); }""",
        """    if (name === "body") {
      renderBA(); renderBodyStats(); renderTimeline(false);
      /*@v040:mount*/
      if (window.Body3D) { try { window.Body3D.mount($("body3dStage")); } catch (e) { /* 무시 */ } }
    }""",
        "app/body3d-mount")

    # 5) 자세 가이드에 3D 동작 삽입
    js = sub_once(
        js,
        """    $("guideTitle").textContent = ex ? ex.name : String(name || "자세");
    var html = "";""",
        """    $("guideTitle").textContent = ex ? ex.name : String(name || "자세");
    /*@v040:guide3d*/
    var pat = "squat";
    var html = "";""",
        "app/guide-pat")

    js = sub_once(
        js,
        """      var fig = (window.ExerciseFigs) ? window.ExerciseFigs.forExercise(ex) : "";
      html = (fig ? '<div class="guide-fig">' + fig + '</div>' : "") +""",
        """      var fig = (window.ExerciseFigs) ? window.ExerciseFigs.forExercise(ex) : "";
      pat = (window.ExerciseFigs && window.ExerciseFigs.patternOf) ? window.ExerciseFigs.patternOf(ex) : "squat";
      html = '<div class="guide-3d" id="guide3d"></div>' + (fig ? '<div class="guide-fig">' + fig + '</div>' : "") +""",
        "app/guide-3d-html")

    js = sub_once(
        js,
        """    $("guideBody").innerHTML = html;
    var add = $("guideAdd");""",
        """    $("guideBody").innerHTML = html;
    /*@v040:guide3d-mount*/
    if (window.Anim3D) { try { window.Anim3D.mount($("guide3d"), pat); } catch (e) { /* 2컷 그림 유지 */ } }
    var add = $("guideAdd");""",
        "app/guide-3d-mount")

    # 6) 기록 탭에 수영·러닝 카드 렌더
    js = sub_once(
        js,
        """    if (name === "record") { renderAttendance(); renderVolumeCard(); }""",
        """    if (name === "record") {
      renderAttendance(); renderVolumeCard();
      /*@v040:endurance*/
      if (window.Endurance) { try { window.Endurance.render(); } catch (e) { /* 무시 */ } }
    }""",
        "app/endurance")

    # 7) 교체 함수 본체 + 이벤트
    block = r"""
  /* ================= v0.4.0 · 운동 교체(기구 점유 대응) ================= */
  /*@v040:swap*/
  var SWAP_KEY = "fitplace.bodyscan.swaps.v1";
  var swapSource = null;

  function loadSwaps() {
    try {
      var d = JSON.parse(localStorage.getItem(SWAP_KEY) || "{}");
      return (d && typeof d === "object") ? d : {};
    } catch (e) { return {}; }
  }
  function saveSwaps(map) {
    try { localStorage.setItem(SWAP_KEY, JSON.stringify(map || {})); } catch (e) { /* 저장 실패 무시 */ }
  }

  /* 같은 동작 패턴 → 같은 부위 → 같은 환경 순으로 대체 후보를 고릅니다.
     (기구 점유 시 "지금 자리에서 바로 할 수 있는" 운동을 우선) */
  function swapAlternatives(name, env) {
    var E = window.Exercises;
    if (!E) return [];
    var F = window.ExerciseFigs;
    var ex = E.find(name);
    var pat = (F && ex) ? F.patternOf(ex) : "";
    var pool = E.list().filter(function (x) {
      if (!x || x.name === name) return false;
      if (/웜업|쿨다운|정리|메인 리프트/.test(x.name)) return false;
      if (env && x.env && x.env.length && x.env.indexOf(env) < 0) return false;
      return true;
    });
    var byPat = (F && pat) ? pool.filter(function (x) { return F.patternOf(x) === pat; }) : [];
    var byCat = ex ? pool.filter(function (x) { return x.cat === ex.cat; }) : [];
    var out = byPat.length >= 2 ? byPat : (byCat.length >= 2 ? byCat : pool);
    var rank = { dumbbell: 0, machine: 1, bodyweight: 2, barbell: 3 };
    out.sort(function (a, b) {
      var ka = window.Weights ? window.Weights.classify(a.name, env).kind : "";
      var kb = window.Weights ? window.Weights.classify(b.name, env).kind : "";
      return (rank[ka] == null ? 4 : rank[ka]) - (rank[kb] == null ? 4 : rank[kb]);
    });
    return out.slice(0, 8);
  }

  /* 퀘스트 생성 결과에 저장된 교체를 적용 — 오늘·이후 같은 자리에서 유지 */
  function applySwaps(q) {
    var map = loadSwaps();
    if (!map || !q || !q.daily) return q;
    var used = false;
    q.daily.forEach(function (g) {
      (g.items || []).forEach(function (d) {
        var alt = map[d.name];
        if (!alt || alt === d.name) return;
        d.swappedFrom = d.name;
        d.name = alt;
        used = true;
        if (window.Weights) {
          try {
            var ld = window.Weights.plan(alt, d.env || "gym", profile(), S.level, (S.loads || {})[alt]);
            d.load = (ld && ld.kind && ld.kind !== "bodyweight") ? ld : null;
          } catch (e) { /* 무게 계산 실패해도 교체는 유지 */ }
        }
      });
    });
    return used ? q : q;
  }

  function openSwap(name) {
    swapSource = name;
    var li = null;
    qsa("#dailyList [data-item]").forEach(function (x) { if (!li && x.dataset.wtName === name) li = x; });
    var env = li ? (li.dataset.wtEnv || "gym") : "gym";
    var alts = swapAlternatives(name, env);
    var map = loadSwaps();
    if (!alts.length) { toast("같은 부위에서 바꿀 운동을 찾지 못했어요. 운동 사전에서 다른 부위로 골라 보세요."); return; }
    var KIND = { barbell: "바벨", dumbbell: "덤벨", machine: "머신·케이블", bodyweight: "맨몸" };
    var html = '<p class="small">기구가 사용 중이거나 자리가 불편할 때 같은 부위를 자극하는 운동으로 바꿉니다. 오늘부터 이 자리에서 계속 이 운동으로 기록됩니다.</p>' +
      '<div class="swap-list">' + alts.map(function (x) {
        var ld = null;
        try { ld = window.Weights.plan(x.name, env, profile(), S.level, (S.loads || {})[x.name]); } catch (e) { ld = null; }
        var kind = (ld && ld.kind) ? ld.kind : "bodyweight";
        return '<button type="button" class="swap-item" data-swap-to="' + esc(x.name) + '">' +
          '<b>' + esc(x.name) + '</b>' +
          '<span class="swap-meta"><span>' + esc(x.cat) + '</span><span>' + (KIND[kind] || "맨몸") + '</span>' +
          ((ld && ld.kg) ? '<span>' + esc(window.Weights.kgText(ld, ld.kg)) + '</span>' : '') + '</span>' +
          '<small>' + esc((x.cues || []).slice(0, 2).join(" · ")) + '</small></button>';
      }).join("") + '</div>';
    if (map[name]) {
      html += '<button type="button" class="btn btn-outline btn-sm" data-swap-reset="' + esc(name) + '" style="margin-top:12px">원래 운동으로 되돌리기 (지금: ' + esc(map[name]) + ')</button>';
    }
    openSheet("다른 운동으로 교체", html);
  }

  function bindSwapUI() {
    if (S.boundSwap) return;
    S.boundSwap = true;
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-swap]");
      if (b) { e.preventDefault(); e.stopPropagation(); openSwap(b.dataset.swap); return; }
      var to = e.target.closest("[data-swap-to]");
      if (to) {
        var map = loadSwaps();
        map[swapSource] = to.dataset.swapTo;
        saveSwaps(map);
        closeSheet();
        renderQuests(true);
        if (S.tab === "today") renderToday();
        toast(swapSource + " → " + to.dataset.swapTo + " 로 교체했습니다.");
        return;
      }
      var rs = e.target.closest("[data-swap-reset]");
      if (rs) {
        var m2 = loadSwaps();
        delete m2[rs.dataset.swapReset];
        saveSwaps(m2);
        closeSheet();
        renderQuests(true);
        if (S.tab === "today") renderToday();
        toast("원래 운동으로 되돌렸습니다.");
      }
    });
  }
"""
    js = sub_once(
        js,
        """  /* ---------- 휴식 타이머 ---------- */""",
        block + """
  /* ---------- 휴식 타이머 ---------- */""",
        "app/swap-body")

    js = sub_once(
        js,
        """  function init() {
    bindStep1();""",
        """  function init() {
    /*@v040:initswap*/
    bindSwapUI();
    bindStep1();""",
        "app/swap-init")

    return js, "적용"


# ---------------------------------------------------------------- config.js
def make_config(cfg):
    cfg = re.sub(r'version: "[^"]*"', 'version: "0.4.0-preview"', cfg)
    cfg = re.sub(r'builtAt: "[^"]*"', 'builtAt: "2026-12-07"', cfg)
    if "preview: true" not in cfg:
        cfg = cfg.replace("window.APP_CONFIG = {",
                          "window.APP_CONFIG = {\n  preview: true,          // preview/ 검증용 — 운영 루트와 저장소 분리\n  versionLabel: \"v0.4.0 미리보기\",", 1)
    return cfg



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
    os.makedirs(OUT, exist_ok=True)
    report = []

    for name in APP_FILES:
        src = os.path.join(ROOT, name)
        dst = os.path.join(OUT, name)
        shutil.copyfile(src, dst)
    report.append("운영 파일 %d개 복사" % len(APP_FILES))

    for name in NEW_MODULES:
        if not os.path.exists(os.path.join(OUT, name)):
            ERRORS.append("신규 모듈 누락: preview/" + name)

    # 1차: 버전 문자열을 자리표시자로 (패치 앵커가 버전에 흔들리지 않게)
    for name in ("index.html", "app.js", "styles.css"):
        p = os.path.join(OUT, name)
        write(p, read(p).replace("?v=0.3.0", "?v=__VER__"))

    p = os.path.join(OUT, "index.html")
    s, msg = patch_index(read(p))
    write(p, s)
    report.append("index.html: " + msg)

    p = os.path.join(OUT, "app.js")
    s, msg = patch_app(read(p))
    write(p, s)
    report.append("app.js: " + msg)

    p = os.path.join(OUT, "config.js")
    write(p, make_config(read(os.path.join(ROOT, "config.js"))))
    report.append("config.js: 0.4.0-preview")

    # 2차: 캐시버스팅 최종값 (QA 반복 시 BUILD_STAMP로 브라우저 캐시 우회)
    stamp = os.environ.get("BUILD_STAMP", "").strip()
    suffix = "&b=" + stamp if stamp else ""
    for name in ("index.html", "app.js", "styles.css"):
        p = os.path.join(OUT, name)
        write(p, read(p).replace("__VER__", "0.4.0" + suffix))
    report.append("캐시버스팅 ?v=0.4.0" + suffix + " 치환")

    print("\n".join(" · " + r for r in report))
    if ERRORS:
        print("\n실패:")
        for e in ERRORS:
            print(" ✗ " + e)
        sys.exit(1)
    print("\npreview/ 생성 완료")


if __name__ == "__main__":
    main()
