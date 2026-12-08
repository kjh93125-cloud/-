#!/usr/bin/env python3
"""
Store 계약 검사 — state.js 가 공개한 멤버·키 이름만 쓰는지 기계적으로 확인합니다.
(node/tsc 가 없는 환경에서 `// @ts-check` JSDoc 계약을 대신 지키는 장치)

    python3 _scripts/check_store_contract.py      # 위반 있으면 exit 1

검사 항목
  1. constants.js · state.js 에 `// @ts-check` 가 있는가
  2. 다른 모듈이 쓰는 Store.<멤버> 가 모두 state.js 에 정의돼 있는가
  3. Store.key/get/set/update/remove("NAME") 의 NAME 이 KEYS 에 있는가
  4. state.js 키 개수 = constants.js 키 개수
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRE = os.path.join(ROOT, "preview")


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def main():
    bad = []
    const_src = read(os.path.join(PRE, "constants.js"))
    state_src = read(os.path.join(PRE, "state.js"))

    for name, src in (("constants.js", const_src), ("state.js", state_src)):
        if not src.lstrip().startswith("// @ts-check"):
            bad.append("%s 에 // @ts-check 가 없습니다" % name)

    keys = re.findall(r'"(fitplace\.bodyscan\.[a-z0-9.]+)"', const_src)
    names = re.findall(r"^\s{4}([A-Z_]+):", re.search(r"var KEYS = \{(.*?)\};", const_src, re.S).group(1), re.M)
    names = re.findall(r"^\s+([A-Z][A-Z_]*):", re.search(r"var KEYS = \{(.*?)\n  \};", const_src, re.S).group(1), re.M)
    state_keys = re.findall(r"^\s{4}([A-Z][A-Z_]*): \{", re.search(r"var SPEC = \{(.*?)\n  \};", state_src, re.S).group(1), re.M)
    if len(keys) != len(names):
        bad.append("constants KEYS 항목 %d개 vs 키 문자열 %d개" % (len(names), len(keys)))
    if set(names) != set(state_keys):
        bad.append("constants KEYS 와 state SPEC 불일치: %s" % sorted(set(names) ^ set(state_keys)))

    api_block = re.search(r"window\.Store = \{(.*?)\n  \};", state_src, re.S)
    if not api_block:
        bad.append("state.js 에 window.Store 정의를 찾지 못했습니다")
        api = set()
    else:
        api = set(re.findall(r"^\s{4}([A-Za-z_]+):", api_block.group(1), re.M))

    used = {}
    for fn in sorted(os.listdir(PRE)):
        if not fn.endswith(".js") or fn in ("state.js", "scope.js"):
            continue
        src = read(os.path.join(PRE, fn))
        for m in re.finditer(r"\bStore\.([A-Za-z_]+)", src):
            used.setdefault(m.group(1), set()).add(fn)
    for member, files in sorted(used.items()):
        if member not in api:
            bad.append("state.js 에 없는 Store.%s 사용: %s" % (member, ", ".join(sorted(files))))

    bad_names = []
    for fn in sorted(os.listdir(PRE)):
        if not fn.endswith(".js") or fn in ("state.js", "scope.js"):
            continue
        src = read(os.path.join(PRE, fn))
        for m in re.finditer(r'Store\.(?:key|get|set|update|remove|getRaw|spec)\(\s*"([A-Za-z_]+)"', src):
            if m.group(1) not in names:
                bad_names.append("%s → %s" % (fn, m.group(1)))
    if bad_names:
        bad.append("등록되지 않은 키 이름 사용: " + ", ".join(bad_names))

    print("  Store 멤버 %d개 · 사용처 %d종 · 키 %d개" % (len(api), len(used), len(keys)))
    if bad:
        for b in bad:
            print("  ✗ " + b)
        return 1
    print("  ✓ 계약 위반 0")
    return 0


if __name__ == "__main__":
    sys.exit(main())
