#!/usr/bin/env python3
"""
승격 전 점검(preflight) — preview/ → 운영(루트) 승격 전에 반드시 통과해야 합니다. (v0.7.1)

차단(exit 1) 조건
  1. 목록 드리프트: gen_manifests.py --check 실패 (sw.js ASSETS · ?v= · manifests.json)
  2. preview/ 산출물·신규 모듈 누락
  3. 문법 오류 (목록은 manifests.json 에서 자동)
  4. 저장소 계층 규칙 위반: state.js 밖의 직접 localStorage.setItem, 빈 catch {}
  5. 승격될 파일에 preview 전용 코드(scope.js·preview-ui.js·PREVIEW 배지·preview 설정)가 남음
  6. 버전 표기 불일치 · 서비스워커/스타일 링크 누락
  7. 보정 파라미터 계약(mergeParams 가 쓰는 이름을 2D·3D가 함께 읽는가)
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRE = os.path.join(ROOT, "preview")
MANIFEST = os.path.join(HERE, "manifests.json")
errors = []
warnings = []

STORAGE_MODULES = ["log.js", "progress.js", "weights.js", "multisport.js", "progression.js", "splits.js", "quests.js"]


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


def load_manifest():
    if not os.path.exists(MANIFEST):
        errors.append("_scripts/manifests.json 이 없습니다 — gen_manifests.py 를 먼저 실행하세요.")
        return None
    return json.load(open(MANIFEST, encoding="utf-8"))


def main():
    # 0. 목록 드리프트 (W2 — 파일 목록을 손으로 적지 않았는가)
    rc = subprocess.call([sys.executable, os.path.join(HERE, "gen_manifests.py"), "--check"])
    if rc != 0:
        errors.append("목록 드리프트 — gen_manifests.py --check 실패(위 출력 참고)")

    # Store 계약(// @ts-check JSDoc · 키 이름) — node/tsc 없는 환경의 타입 계약 검사
    rc2 = subprocess.call([sys.executable, os.path.join(HERE, "check_store_contract.py")])
    if rc2 != 0:
        errors.append("Store 계약 위반 — check_store_contract.py 실패(위 출력 참고)")

    man = load_manifest()
    if not man:
        return fail()

    # 1. 파일 존재
    required = set(man["loaded_js"]) | set(man["loaded_css"]) | {"index.html", "config.js", "sw.js", "constants.js", "state.js"}
    for f in sorted(required):
        if not os.path.exists(os.path.join(PRE, f)):
            errors.append("preview 산출물 누락: " + f)
    for f in ("assets/body-mesh.bin", "vendor/three.module.js"):
        if not os.path.exists(os.path.join(PRE, f)):
            errors.append("preview 산출물 누락: " + f)

    # 2. 문법 (목록 자동)
    checked = 0
    for f in man["syntax_check"]:
        p = os.path.join(PRE, f)
        if os.path.exists(p):
            ok, err = js_ok(p)
            checked += 1
            if not ok:
                errors.append("문법 오류 %s: %s" % (f, err))

    # 3. 저장소 계층 규칙 (W1·W5)
    direct = []
    emptycatch = []
    for f in man["syntax_check"]:
        p = os.path.join(PRE, f)
        if not os.path.exists(p):
            continue
        src = read(p)
        if f not in ("state.js", "scope.js"):
            for m in re.finditer(r"localStorage\.setItem|window\.localStorage\.setItem", src):
                direct.append("%s:%d" % (f, src[:m.start()].count("\n") + 1))
        for m in re.finditer(r"catch\s*\([^)]*\)\s*\{\s*\}", src):
            emptycatch.append("%s:%d" % (f, src[:m.start()].count("\n") + 1))
        for m in re.finditer(r"\.catch\(\s*function\s*\([^)]*\)\s*\{\s*\}\s*\)", src):
            emptycatch.append("%s:%d" % (f, src[:m.start()].count("\n") + 1))
    if direct:
        errors.append("state.js 밖에서 직접 localStorage.setItem: " + ", ".join(direct))
    if emptycatch:
        errors.append("빈 catch {}: " + ", ".join(emptycatch))

    # 4. 저장소 계층 무변경 확인 (git HEAD = 이전 배포본)
    for f in STORAGE_MODULES:
        try:
            head = subprocess.check_output(["git", "show", "HEAD:" + f], cwd=ROOT, stderr=subprocess.DEVNULL).decode()
        except subprocess.CalledProcessError:
            warnings.append("git HEAD 비교 불가: " + f)
            continue
        cur = read(os.path.join(ROOT, f))
        if cur != head:
            errors.append("이전 배포본과 다른 저장소 모듈(기록 호환 위험): " + f)

    # 5. 키 집합 — 기존 키가 사라지면 안 됨 · 모든 키는 constants/state 에 등록
    root_keys, pre_keys = set(), set()
    for f in os.listdir(ROOT):
        if f.endswith(".js") and f != "sw.js":
            root_keys |= keys_in(read(os.path.join(ROOT, f)))
    for f in man["syntax_check"]:
        pre_keys |= keys_in(read(os.path.join(PRE, f)))
    missing = sorted(root_keys - pre_keys)
    if missing:
        errors.append("사라진 저장소 키: " + ", ".join(missing))
    const_src = read(os.path.join(PRE, "constants.js"))
    const_keys = keys_in(const_src)
    if pre_keys - const_keys:
        errors.append("constants.js 에 등록되지 않은 키: " + ", ".join(sorted(pre_keys - const_keys)))
    print("  키 %d개 · 기존 키 %d개 유지" % (len(const_keys), len(root_keys)))

    # 6. 승격본 누출 점검 (승격 변환과 같은 규칙으로 미리 계산)
    idx = read(os.path.join(PRE, "index.html"))
    stripped = re.sub(r"<!--@v040:qaerr-->.*?</script>\s*", "", idx, flags=re.S)
    stripped = re.sub(r'<script src="(?:scope|preview-ui)\.js[^"]*"></script>\s*', "", stripped)
    for token in ("scope.js", "preview-ui.js", "PREVIEW 검증용"):
        if token in stripped:
            errors.append("승격본에 preview 전용 코드가 남습니다: " + token)
    for f in man["loaded_js"]:
        if f in man["preview_only"]:
            continue
        if f not in stripped:
            errors.append("승격본에 " + f + " 스크립트가 없습니다.")
    for f in man["loaded_css"]:
        if f not in stripped:
            errors.append("승격본에 " + f + " 스타일 링크가 없습니다.")
    if "?v=" + man["version"] not in stripped:
        errors.append("index.html 의 ?v= 가 현재 버전(%s)과 다릅니다." % man["version"])
    stripped_nover = re.sub(r"\?v=[0-9A-Za-z.\-]+", "", stripped)
    if "preview" in stripped_nover.lower() and "v" + man["version_number"] + " 미리보기" in stripped_nover:
        errors.append("승격본 index.html 에 preview 버전 표기가 남습니다.")

    cfg = read(os.path.join(PRE, "config.js"))
    cfg_promoted = re.sub(r"\n\s*preview: true,.*", "", cfg)
    if "preview: true" in cfg_promoted:
        errors.append("승격본 config.js에 preview 설정이 남습니다.")
    if "BS_CONST" not in cfg:
        errors.append("config.js 가 constants.js 버전을 쓰지 않습니다(버전 이중 정의).")

    # 7. 버전 표기 · constants 채널
    if 'CHANNEL = "preview"' not in const_src:
        errors.append("constants.js 의 CHANNEL 이 preview 가 아닙니다(승격 전제 위반).")
    if man["version_number"] not in const_src or man["channel"] not in const_src:
        errors.append("constants.js 의 버전·채널과 manifests.json 이 다릅니다.")

    # 8. 서비스워커 자기검사(상대 경로) · 등록 코드 · 새 버전 알림
    sw = read(os.path.join(PRE, "sw.js"))
    if 'new URL("./", self.location.href)' not in sw:
        errors.append("sw.js 가 상대 경로 기준으로 작성되지 않았습니다.")
    if "NEW_VERSION" not in sw:
        errors.append("sw.js 가 새 버전 알림(NEW_VERSION)을 보내지 않습니다.")
    da = read(os.path.join(PRE, "data-admin.js"))
    if 'serviceWorker.register("sw.js"' not in da:
        errors.append("data-admin.js 가 sw.js 를 등록하지 않습니다.")
    if "SWUpdater" not in da:
        errors.append("data-admin.js 에 새 버전 배너(SWUpdater)가 없습니다.")

    # 9. 보정 파라미터 계약 — mergeParams 가 쓰는 이름을 2D·3D가 같이 읽는가
    v060 = read(os.path.join(PRE, "v060.js"))
    av = read(os.path.join(PRE, "avatar.js"))
    b3 = read(os.path.join(PRE, "body3d.js"))
    mm = re.search(r"function mergeParams\(p\) \{(.*?)\n  \}", v060, re.S)
    if not mm:
        errors.append("v060.js 에서 mergeParams 를 찾지 못했습니다(보정 배율 계약 확인 불가).")
    else:
        written = set(re.findall(r"p\.([A-Za-z_]\w*)\s*=", mm.group(1)))
        mcore = re.search(r'CORE:\s*\[([^\]]*)\]', const_src)
        CORE = set(re.findall(r'"([^"]+)"', mcore.group(1))) if mcore else set()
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
    print("  문법 검사 %d개 · 캐시 자산 %d개 · 승격 복사 %d개" % (checked, len(man["assets"]), len(man["copy"])))
    if warnings:
        for w in warnings:
            print("  ⚠ " + w)
    if errors:
        for e in errors:
            print("  ✗ " + e)
        print("\n승격 중단 — 위 항목을 해결한 뒤 다시 실행하세요.")
        return 1
    print("  ✓ 모든 점검 통과")
    print("  ✓ 저장 규칙: state.js 밖 직접 setItem 0 · 빈 catch 0 · 등록 키 %d개" % len(const_keys))
    return 0


def fail():
    for e in errors:
        print("  ✗ " + e)
    print("\n승격 중단.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
