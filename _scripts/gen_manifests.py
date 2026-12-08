#!/usr/bin/env python3
"""
목록 자동 생성기 — preview/ 실제 파일에서 서비스워커 ASSETS · 승격 복사 목록 ·
문법 검사 목록 · 캐시버스팅(?v=) 을 만듭니다. (v0.7.1 · W2 빌드 단일 원천)

    python3 _scripts/gen_manifests.py            # 생성(파일 반영)
    python3 _scripts/gen_manifests.py --check    # 커밋본과 다르면 exit 1 (preflight 게이트)
    python3 _scripts/gen_manifests.py --quiet

손으로 적은 파일 목록을 없애는 것이 목적입니다.
  · preview/sw.js        : /*@gen:version*/ ~ end, /*@gen:assets*/ ~ end 사이를 다시 씀
  · preview/index.html   : 모든 로컬 ?v= 쿼리를 constants.js 의 버전으로 맞춤
  · _scripts/manifests.json : 승격·문법검사·preflight 가 함께 읽는 목록

preview/ 밖(운영 루트)은 읽지도 쓰지도 않습니다.
"""
import argparse
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)          # beta-web
PRE = os.path.join(ROOT, "preview")
MANIFEST = os.path.join(HERE, "manifests.json")

# preview/ 에만 있고 운영에는 배포하지 않는 파일(승격 시 index.html·sw.js 에서 제거)
PREVIEW_ONLY = ["scope.js", "preview-ui.js"]
# 캐시에 넣지 않는 것(문서·QA 페이지 등)
SKIP_DIRS = {"qa", "__pycache__", "_libs"}


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(p, s):
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)


def const_version():
    """constants.js 의 VERSION·CHANNEL → (version, full)"""
    src = read(os.path.join(PRE, "constants.js"))
    m = re.search(r'var\s+VERSION\s*=\s*"([^"]+)"', src)
    c = re.search(r'var\s+CHANNEL\s*=\s*"([^"]+)"', src)
    if not m or not c:
        raise SystemExit("constants.js 에서 VERSION/CHANNEL 을 찾지 못했습니다")
    version, channel = m.group(1), c.group(1)
    return version, channel, "%s-%s" % (version, channel)


def loaded_assets():
    """index.html 이 실제로 불러오는 css/js (순서 유지)"""
    idx = read(os.path.join(PRE, "index.html"))
    css = re.findall(r'<link[^>]+rel="stylesheet"[^>]+href="([^"?]+)(?:\?[^"]*)?"', idx)
    js = re.findall(r'<script[^>]+src="([^"?]+)(?:\?[^"]*)?"', idx)
    return [x for x in css if not x.startswith(("http://", "https://", "//"))], \
           [x for x in js if not x.startswith(("http://", "https://", "//"))]


def walk_files():
    """preview/ 아래 캐시·배포 대상 파일(상대 경로)"""
    out = []
    for base, dirs, files in os.walk(PRE):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for f in files:
            rel = os.path.relpath(os.path.join(base, f), PRE).replace(os.sep, "/")
            if rel.startswith("__pycache__"):
                continue
            out.append(rel)
    return sorted(out)


def build():
    version, channel, full = const_version()
    css, js = loaded_assets()

    missing = [f for f in css + js if not os.path.exists(os.path.join(PRE, f))]
    if missing:
        raise SystemExit("index.html 이 부르는 파일이 없습니다: " + ", ".join(missing))

    all_files = walk_files()
    # ① 화면·워커 ② index.html 이 실제로 부르는 css/js(순서대로) ③ 정적 자산
    assets = ["./", "./index.html", "./sw.js"]
    assets += ["./" + f for f in css + js]
    for rel in all_files:
        if rel in css or rel in js or rel == "sw.js":
            continue
        if rel.endswith((".md", ".py", ".html")):
            continue          # 문서·QA 페이지는 캐시하지 않음
        if "/" not in rel and rel.endswith((".css", ".js")):
            continue          # 화면이 부르지 않는 최상위 스크립트는 캐시 제외
        assets.append("./" + rel)

    # 중복 제거(순서 유지)
    seen, uniq = set(), []
    for a in assets:
        if a in seen:
            continue
        seen.add(a)
        uniq.append(a)

    preview_only = [f for f in PREVIEW_ONLY if f in js]
    copy = [f for f in all_files
            if f.split("/")[0] not in ("qa",) and f not in PREVIEW_ONLY
            and not ("/" not in f and f.endswith((".md", ".py")))   # 최상위 문서·스크립트는 제외
            and f not in ("index.html", "config.js")]          # 이 둘은 승격 때 변환해서 씀
    # 문법 검사: preview/ 바로 아래의 모든 .js (vendor/three.module.js 같은 벤들은 제외)
    syntax = sorted([f for f in all_files if f.endswith(".js") and "/" not in f])

    manifest = {
        "version": full,
        "version_number": version,
        "channel": channel,
        "loaded_css": css,
        "loaded_js": js,
        "assets": uniq,
        "preview_only": preview_only,
        "copy": copy,
        "syntax_check": syntax,
        "generated_by": "_scripts/gen_manifests.py",
    }
    return manifest, uniq


def sw_text(assets, full):
    sw_path = os.path.join(PRE, "sw.js")
    sw = read(sw_path)
    lines = []
    for a in assets:
        name = a[2:] if a.startswith("./") else a
        mark = "  // preview-only" if name in PREVIEW_ONLY else ""
        lines.append('  "%s",%s' % (a, mark))
    block = "var ASSETS = [\n" + "\n".join(lines).rstrip(",") + "\n];"
    sw2 = re.sub(r"/\*@gen:assets\*/.*?/\*@gen:assets:end\*/",
                 "/*@gen:assets*/\n" + block + "\n/*@gen:assets:end*/", sw, flags=re.S)
    vblock = 'var VERSION = "%s";' % full
    sw2 = re.sub(r"/\*@gen:version\*/.*?/\*@gen:version:end\*/",
                 "/*@gen:version*/\n" + vblock + "\n/*@gen:version:end*/", sw2, flags=re.S)
    if "/*@gen:assets*/" not in sw or "/*@gen:version*/" not in sw:
        raise SystemExit("sw.js 에 gen 마커가 없습니다(/*@gen:assets*/ …)")
    return sw, sw2


def index_text(full):
    p = os.path.join(PRE, "index.html")
    idx = read(p)
    # 로컬 자산에 붙은 ?v= 만 맞춤(외부 URL 은 그대로)
    out = re.sub(r'(href="|src=")([^"?:]+)\?v=[^"&]*(")', lambda m: m.group(1) + m.group(2) + "?v=" + full + m.group(3), idx)
    return idx, out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="커밋본과 다르면 exit 1")
    ap.add_argument("--quiet", action="store_true")
    args = ap.parse_args()

    manifest, assets = build()
    sw_old, sw_new = sw_text(assets, manifest["version"])
    idx_old, idx_new = index_text(manifest["version"])
    man_old = read(MANIFEST) if os.path.exists(MANIFEST) else ""
    man_new = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"

    diffs = []
    if sw_old != sw_new:
        diffs.append("preview/sw.js")
    if idx_old != idx_new:
        diffs.append("preview/index.html")
    if man_old != man_new:
        diffs.append("_scripts/manifests.json")

    if args.check:
        if diffs:
            print("✗ 목록 드리프트:", ", ".join(diffs))
            for name, old, new in (("sw.js", sw_old, sw_new), ("index.html", idx_old, idx_new)):
                if old != new:
                    import difflib
                    for line in list(difflib.unified_diff(old.splitlines(), new.splitlines(), name, name, lineterm=""))[:40]:
                        print("   " + line)
            print("   → python3 _scripts/gen_manifests.py 로 다시 생성하세요.")
            return 1
        print("✓ 목록 최신 (자산 %d개 · 문법검사 %d개)" % (len(assets), len(manifest["syntax_check"])))
        return 0

    if sw_old != sw_new:
        write(os.path.join(PRE, "sw.js"), sw_new)
    if idx_old != idx_new:
        write(os.path.join(PRE, "index.html"), idx_new)
    write(MANIFEST, man_new)
    if not args.quiet:
        print("▸ 버전 %s · 캐시 자산 %d개 · 승격 복사 %d개 · 문법검사 %d개"
              % (manifest["version"], len(assets), len(manifest["copy"]), len(manifest["syntax_check"])))
        print("▸ 반영:", ", ".join(diffs) if diffs else "변경 없음")
    return 0


if __name__ == "__main__":
    sys.exit(main())
