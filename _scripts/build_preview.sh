#!/usr/bin/env bash
# ============================================================
#  v0.7.0 preview/ 빌드 — 운영 루트는 건드리지 않습니다.
#
#  1) 운영 파일을 preview/ 로 복사 + v0.4.0 → v0.5.0 → v0.6.0 → v0.7.0 패치(앵커 검증 포함)
#  2) three.js 로컬 벤들 확인
#  3) 3D 메시 자산은 이미 생성되어 있으면 그대로 사용(필요 시 _scripts/body_asset_build.py)
#  4) 문법 검사 → 실패하면 배포하지 않도록 0이 아닌 값으로 종료
# ============================================================
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
echo "▸ 작업 폴더: $ROOT"

python3 _scripts/apply_v040_patches.py
python3 _scripts/apply_v050_patches.py
python3 _scripts/apply_v060_patches.py
python3 _scripts/apply_v070_patches.py

# three.js 벤들 (없을 때만 내려받습니다 · MIT)
mkdir -p preview/vendor
if [ ! -s preview/vendor/three.module.js ]; then
  echo "▸ three.js 내려받는 중…"
  curl -fsSL -m 120 -o preview/vendor/three.module.js \
    https://unpkg.com/three@0.160.1/build/three.module.min.js
fi
echo "▸ three.js: $(du -h preview/vendor/three.module.js | cut -f1)"

# 메시 자산
if [ ! -s preview/assets/body-mesh.bin ]; then
  echo "▸ 3D 메시 자산 생성…"
  python3 _scripts/body_asset_build.py
fi
echo "▸ 3D 메시: $(du -h preview/assets/body-mesh.bin | cut -f1)"

# 목록은 손으로 적지 않습니다 — gen_manifests.py 가 preview/ 실제 파일에서 만들고,
# 그 목록(manifests.json)으로 문법 검사·SW ASSETS·승격 복사 목록을 맞춥니다(W2).
echo "▸ 목록 생성 (sw.js ASSETS · ?v= · manifests.json)"
python3 _scripts/gen_manifests.py

echo "▸ JS 문법 검사 (목록 자동)"
python3 - <<'PY2'
import json, subprocess, sys
m = json.load(open("_scripts/manifests.json", encoding="utf-8"))
files = ["preview/" + f for f in m["syntax_check"]]
sys.exit(subprocess.call([sys.executable, "_scripts/check_js.py"] + files))
PY2

echo "▸ 목록 드리프트 점검"
python3 _scripts/gen_manifests.py --check

echo "▸ 완료 — 배포: preview/ 폴더를 그대로 커밋·푸시하면 https://kjh93125-cloud.github.io/-/preview/ 에 반영됩니다."
