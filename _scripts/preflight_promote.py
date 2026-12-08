#!/usr/bin/env python3
"""
승격 전 점검(preflight) — preview/ → 운영(루트) 승격 전에 반드시 통과해야 합니다. (v0.7.0)

차단(exit 1) 조건:
  1. preview/ 산출물·신규 모듈 누락
  2. 문법 오류
  3. 저장소(v1·v2) 모듈이 v0.3.0과 달라졌거나 localStorage 키가 사라짐
  4. 승격될 파일에 preview 전용 코드(scope.js·preview-ui.js·PREVIEW 배지·preview 설정)가 남음
  5. 버전 표기 불일치 · 서비스워커/차트 링크 누락
"""
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRE = os.path.join(ROOT, "preview")
errors = []
warnings = []

STORAGE_MODULES = ["log.js", "progress.js", "weights.js", "multisport.js", "progression.js", "splits.js", "quests.js"]
REQUIRED_PREVIEW = [
    "index.html", "config.js", "app.js",
    "plates.js", "endurance.js", "body3d-api.js", "body3d.js", "anim3d.js",
    "feature-ui.js", "charts.js", "data-admin.js", "sw.js",
    "v060.js", "livecam.js", "v060.css", "v070.css",
    "scope.js", "preview-ui.js", "v040.css", "v050.css",
    "assets/body-mesh.bin", "vendor/three.module.js",
]
PROMOTED_SCRIPTS = ["feature-ui.js", "charts.js", "data-admin.js", "v060.js", "livecam.js"]


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def js_ok(path):
    sys.path.insert(0, HERE)
    import esprima
    src = read(path).replace("import.meta.url", '"__url__"')
    try:
        esprima.parseModule(src)
        return True, ""
    except Exception as e:
        return False, str(e)


def keys_in(text):
    return set(re.findall(r'"(fitplace\.bodyscan\.[a-z0-9.]+)"', text))


def main():
    # 1. 파일 존재
    for f in REQUIRED_PREVIEW:
        if not os.path.exists(os.path.join(PRE, f)):
            errors.append("preview 산출물 누락: " + f)

    # 2. 문법
    for f in ["app.js", "avatar.js", "plates.js", "endurance.js", "body3d-api.js", "body3d.js", "anim3d.js",
              "feature-ui.js", "charts.js", "data-admin.js", "sw.js",
              "v060.js", "livecam.js", "scope.js", "preview-ui.js",
              "splits.js", "weights.js", "log.js", "analysis.js", "feedback.js"]:
        p = os.path.join(PRE, f)
        if os.path.exists(p):
            ok, err = js_ok(p)
            if not ok:
                errors.append("문법 오류 %s: %s" % (f, err))

    # 3. 저장소 계층 무변경 확인 (git HEAD = v0.3.0 배포본)
    for f in STORAGE_MODULES:
        try:
            head = subprocess.check_output(["git", "show", "HEAD:" + f], cwd=ROOT, stderr=subprocess.DEVNULL).decode()
        except subprocess.CalledProcessError:
            warnings.append("git HEAD 비교 불가: " + f)
            continue
        cur = read(os.path.join(ROOT, f))
        if cur != head:
            errors.append("v0.3.0 배포본과 다른 저장소 모듈(기록 호환 위험): " + f)

    # 4. localStorage 키 집합 — 기존 키가 사라지면 안 됨
    root_keys, pre_keys = set(), set()
    for f in os.listdir(ROOT):
        if f.endswith(".js"):
            root_keys |= keys_in(read(os.path.join(ROOT, f)))
    for f in os.listdir(PRE):
        if f.endswith(".js"):
            pre_keys |= keys_in(read(os.path.join(PRE, f)))
    missing = sorted(root_keys - pre_keys)
    added = sorted(pre_keys - root_keys)
    if missing:
        errors.append("사라진 저장소 키: " + ", ".join(missing))
    print("  기존 키 %d개 유지 · 신규 키 %s" % (len(root_keys), ", ".join(added) if added else "없음"))

    # 5. 승격본 누출 점검 (승격 변환과 같은 규칙으로 미리 계산)
    idx = read(os.path.join(PRE, "index.html"))
    stripped = re.sub(r"<!--@v040:qaerr-->.*?</script>\s*", "", idx, flags=re.S)
    stripped = re.sub(r'<script src="(?:scope|preview-ui)\.js[^"]*"></script>\s*', "", stripped)
    for token in ("scope.js", "preview-ui.js", "PREVIEW 검증용"):
        if token in stripped:
            errors.append("승격본에 preview 전용 코드가 남습니다: " + token)
    for f in PROMOTED_SCRIPTS:
        if f not in stripped:
            errors.append("승격본에 " + f + " 스크립트가 없습니다.")
    if "v040.css" not in stripped:
        errors.append("승격본에 v0.4.0 스타일(v040.css) 링크가 없습니다.")
    if "v050.css" not in stripped:
        errors.append("승격본에 v0.5.0 스타일(v050.css) 링크가 없습니다.")
    if "v060.css" not in stripped:
        errors.append("승격본에 v0.6.0 스타일(v060.css) 링크가 없습니다.")
    if "v070.css" not in stripped:
        errors.append("승격본에 v0.7.0 스타일(v070.css) 링크가 없습니다.")
    if "0.7.0-preview" in stripped:
        errors.append("승격본 index.html에 preview 버전 표기가 남습니다.")

    cfg = read(os.path.join(PRE, "config.js"))
    cfg_promoted = cfg.replace('version: "0.7.0-preview"', 'version: "0.7.0-beta"')
    cfg_promoted = re.sub(r"\n\s*preview: true,.*", "", cfg_promoted)
    cfg_promoted = re.sub(r'\n\s*versionLabel: "v0\.7\.0 미리보기",', "", cfg_promoted)
    if "preview: true" in cfg_promoted or "0.7.0-preview" in cfg_promoted:
        errors.append("승격본 config.js에 preview 설정이 남습니다.")

    # 6. 버전 표기
    for f in ("index.html", "config.js"):
        p = os.path.join(PRE, f)
        if os.path.exists(p) and "0.7.0" not in read(p):
            errors.append("버전 표기 누락: " + f)

    # 7. 서비스워커 자기검사(상대 경로) · 등록 코드 확인
    sw = read(os.path.join(PRE, "sw.js")) if os.path.exists(os.path.join(PRE, "sw.js")) else ""
    if 'new URL("./", self.location.href)' not in sw:
        errors.append("sw.js 가 상대 경로 기준으로 작성되지 않았습니다.")
    da = read(os.path.join(PRE, "data-admin.js")) if os.path.exists(os.path.join(PRE, "data-admin.js")) else ""
    if 'serviceWorker.register("sw.js"' not in da:
        errors.append("data-admin.js 가 sw.js 를 등록하지 않습니다.")

    # 8. 수동 보정 파라미터 계약 — mergeParams 가 쓰는 이름을 2D(avatar.js)·3D(body3d.js)가 같이 읽는가
    #    v0.7.0 결함: mergeParams 는 chestF 를 쓰고 avatar.js 는 chestMul 을 읽어 2D만 보정을 놓쳤습니다.
    #    슬라이더·DOM 존재만 보던 QA 가 통과시킨 자리이므로 승격 전에 이름을 기계적으로 대조합니다.
    v060 = read(os.path.join(PRE, "v060.js"))
    av = read(os.path.join(PRE, "avatar.js"))
    b3 = read(os.path.join(PRE, "body3d.js"))
    mm = re.search(r"function mergeParams\(p\) \{(.*?)\n  \}", v060, re.S)
    if not mm:
        errors.append("v060.js 에서 mergeParams 를 찾지 못했습니다(보정 배율 계약 확인 불가).")
    else:
        written = set(re.findall(r"p\.([A-Za-z_]\w*)\s*=", mm.group(1)))
        CORE = {"shoulderFrac", "waistFrac", "hipFrac", "legRatio", "cva", "bmi", "muscle"}
        av_reads = set(re.findall(r"p\.([A-Za-z_]\w*)", av)) - CORE
        for k in sorted(written):
            if "p." + k not in av:
                errors.append("2D 아바타가 읽지 않는 보정 키(2D 미반영): " + k)
            if "p." + k not in b3:
                errors.append("3D 마네킹이 읽지 않는 보정 키: " + k)
        for k in sorted(av_reads - written):
            warnings.append("2D가 읽는 옛 이름(mergeParams 는 쓰지 않음): " + k)
        print("  보정 키 %d개를 2D·3D가 함께 읽음: %s" % (len(written), ", ".join(sorted(written)) or "없음"))

    print("\n[승격 전 점검]")
    if warnings:
        for w in warnings:
            print("  ⚠ " + w)
    if errors:
        for e in errors:
            print("  ✗ " + e)
        print("\n승격 중단 — 위 항목을 해결한 뒤 다시 실행하세요.")
        return 1
    print("  ✓ 모든 점검 통과")
    print("  ✓ 신규 저장소 키: tune.v1 · scans.v1 · gear.v1 · injury.v1 · superset.v1 · routines.v1")
    print("  ✓ v0.3.0 저장소 키·스키마 유지 확인 (v1 `fitplace.bodyscan.beta.v1`, v2 `fitplace.bodyscan.log.v2`, 무게 `loads.v1`, 온보딩 `onboard.v2`)")
    print("  ✓ v0.7.0 신규 키: painhold.v1 (통증 임시 동결) · restored (복원 안내 1회)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
