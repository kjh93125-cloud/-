#!/usr/bin/env python3
"""JS 문법 검사 (esprima) — import.meta 등 최신 문법은 치환 후 검사합니다."""
import sys, os, esprima
ok = True
for path in sys.argv[1:]:
    src = open(path, encoding="utf-8").read()
    src = src.replace("import.meta.url", '"__url__"')
    try:
        esprima.parseModule(src)
        print("OK  ", path)
    except Exception as e:
        ok = False
        print("FAIL", path, "->", e)
sys.exit(0 if ok else 1)
