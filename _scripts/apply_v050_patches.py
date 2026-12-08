#!/usr/bin/env python3
"""
v0.5.0 패치 적용기 — preview/ 를 v0.5.0-preview 로 올립니다.

· apply_v040_patches.py 가 만든 preview/ 위에 덧붙입니다(같은 패치를 두 번 적용하지 않음).
· 루트(운영) 파일은 읽기만 하며 절대 수정하지 않습니다.
· 새 모듈(charts.js · data-admin.js · feature-ui.js · sw.js · v050.css)은
  preview/ 안에 원본이 있어야 하며, 없으면 즉시 실패합니다.
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRE = os.path.join(ROOT, "preview")
ERRORS = []
NEW_MODULES = ["charts.js", "data-admin.js", "feature-ui.js", "sw.js", "v050.css"]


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
    if "@v050:link" in html:
        return html, "이미 적용됨"
    if "@v040:scripts" not in html:
        ERRORS.append("v0.4.0 산출물이 아닙니다(index.html). 먼저 apply_v040_patches.py 를 실행하세요.")
        return html, "중단"

    html = sub_once(
        html,
        '<link rel="stylesheet" href="v040.css?v=0.4.0">',
        '<link rel="stylesheet" href="v040.css?v=0.4.0">\n'
        '<!--@v050:link--><link rel="stylesheet" href="v050.css?v=0.5.0">',
        "index/v050-css")

    html = sub_once(
        html,
        '<script src="app.js?v=0.4.0"></script>',
        '<script src="app.js?v=0.4.0"></script>\n'
        '<!--@v050:scripts-->\n'
        '<script src="feature-ui.js?v=0.4.0"></script>\n'
        '<script src="charts.js?v=0.4.0"></script>\n'
        '<script src="data-admin.js?v=0.4.0"></script>',
        "index/v050-scripts")
    return html, "적용"


def patch_app(js):
    if "@v050:charts" in js:
        return js, "이미 적용됨"
    js = sub_once(
        js,
        """    if (name === "record") {
      renderAttendance(); renderVolumeCard();
      /*@v040:endurance*/
      if (window.Endurance) { try { window.Endurance.render(); } catch (e) { /* 무시 */ } }
    }""",
        """    if (name === "record") {
      renderAttendance(); renderVolumeCard();
      /*@v040:endurance*/
      if (window.Endurance) { try { window.Endurance.render(); } catch (e) { /* 무시 */ } }
      /*@v050:charts*/
      if (window.Charts) { try { window.Charts.render(); } catch (e) { /* 무시 */ } }
      if (window.DataAdmin) { try { window.DataAdmin.refresh(); } catch (e) { /* 무시 */ } }
    }""",
        "app/record-charts")
    return js, "적용"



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
    os.makedirs(PRE, exist_ok=True)
    missing = [f for f in NEW_MODULES if not os.path.exists(os.path.join(PRE, f))]
    if missing:
        print("신규 모듈 누락: " + ", ".join(missing))
        sys.exit(1)

    report = []

    p = os.path.join(PRE, "index.html")
    s, msg = patch_index(read(p))
    write(p, s)
    report.append("index.html: " + msg)

    p = os.path.join(PRE, "app.js")
    s, msg = patch_app(read(p))
    write(p, s)
    report.append("app.js: " + msg)

    p = os.path.join(PRE, "config.js")
    cfg = read(p)
    cfg = re.sub(r'version: "[^"]*"', 'version: "0.5.0-preview"', cfg)
    cfg = re.sub(r'builtAt: "[^"]*"', 'builtAt: "2026-12-07"', cfg)
    cfg = re.sub(r'versionLabel: "[^"]*"', 'versionLabel: "v0.5.0 미리보기"', cfg)
    if "versionLabel" not in cfg:
        cfg = cfg.replace("preview: true,",
                          'preview: true,\n  versionLabel: "v0.5.0 미리보기",', 1)
    write(p, cfg)
    report.append("config.js: 0.5.0-preview")

    # 캐시버스팅: index 의 모든 ?v=0.4.0 → ?v=0.5.0 (BUILD_STAMP가 있으면 덧붙임)
    stamp = os.environ.get("BUILD_STAMP", "").strip()
    suffix = "&b=" + stamp if stamp else ""
    p = os.path.join(PRE, "index.html")
    html = read(p).replace("?v=0.4.0", "?v=0.5.0" + suffix)
    write(p, html)
    report.append("캐시버스팅 ?v=0.5.0" + suffix + " 치환")

    print("\n".join(" · " + r for r in report))
    if ERRORS:
        print("\n실패:")
        for e in ERRORS:
            print(" ✗ " + e)
        sys.exit(1)
    print("\npreview/ v0.5.0 패치 완료")


if __name__ == "__main__":
    main()
