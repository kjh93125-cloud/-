#!/usr/bin/env bash
# ============================================================
#  preview/ → 운영(루트) 승격 스크립트 — v0.7.0
#
#  하는 일
#   1) 승격 전 점검(_scripts/preflight_promote.py) — 실패하면 아무것도 바꾸지 않습니다.
#   2) 지금 운영 파일을 _backup/YYYYMMDD-HHMMSS/ 로 백업
#   3) preview/ 산출물을 루트로 복사하며 안전 치환
#        · config.js 버전: 0.7.0-preview → 0.7.0-beta
#        · index.html: preview 전용 스크립트(scope.js·preview-ui.js)·QA 수집기 제거
#        · 캐시버스팅 ?v=0.7.0 유지
#        · sw.js(서비스워커)는 루트로 복사 — 상대 경로라 / 와 /preview/ 모두에서 동작
#   4) 승격 후 재점검 + 결과 보고서(_qa/promote_*.md) 작성
#
#  사용법
#   ./_scripts/promote_preview.sh            # 점검 → 확인 질문 → 승격
#   ./_scripts/promote_preview.sh --dry-run  # 점검만
#   ./_scripts/promote_preview.sh --yes      # 질문 없이 승격
#
#  되돌리기: _backup/<시각>/ 안의 파일을 루트로 복사(스크립트가 명령을 출력합니다)
# ============================================================
set -euo pipefail
cd "$(dirname "$0")/.."
ROOT="$(pwd)"
PRE="$ROOT/preview"
DRY=0
ASSUME=0
for a in "$@"; do
  case "$a" in
    --dry-run) DRY=1 ;;
    --yes|-y) ASSUME=1 ;;
  esac
done

echo "══════════════════════════════════════════════"
echo " v0.7.0 운영 승격 (preview → root)"
echo "══════════════════════════════════════════════"

python3 _scripts/preflight_promote.py

if [ "$DRY" = "1" ]; then
  echo ""
  echo "(--dry-run) 점검만 하고 종료합니다. 파일은 바뀌지 않았습니다."
  exit 0
fi

echo ""
echo "승격 대상"
echo "  · index.html · app.js · config.js · avatar.js · splits.js · weights.js · log.js · analysis.js · feedback.js  (v0.7.0 로 교체)"
echo "  · 신규: plates.js · endurance.js · body3d-api.js · body3d.js · anim3d.js · v060.js · livecam.js"
echo "          feature-ui.js · charts.js · data-admin.js · sw.js · v040.css · v050.css · v060.css · v070.css"
echo "  · 자산: assets/body-mesh.bin (+라이선스) · vendor/three.module.js"
echo "  · preview 전용(scope.js · preview-ui.js)은 운영에 배포하지 않습니다."
if [ "$ASSUME" != "1" ]; then
  printf "계속할까요? (yes 입력): "
  read -r ans
  [ "$ans" = "yes" ] || { echo "취소했습니다."; exit 1; }
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BK="$ROOT/_backup/$STAMP"
mkdir -p "$BK"
echo "▸ 백업: _backup/$STAMP"
for f in index.html app.js config.js styles.css; do
  [ -f "$ROOT/$f" ] && cp -p "$ROOT/$f" "$BK/"
done

# ---------- 변환 복사 ----------
python3 - "$ROOT" "$PRE" <<'PY'
import os, re, sys, shutil
root, pre = sys.argv[1], sys.argv[2]

def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()

def write(p, s):
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)

# index.html: preview 전용 코드 제거
idx = read(os.path.join(pre, "index.html"))
idx = re.sub(r"<!--@v040:qaerr-->.*?</script>\s*", "", idx, flags=re.S)
idx = re.sub(r'<script src="(?:scope|preview-ui)\.js[^"]*"></script>\s*', "", idx)
if "scope.js" in idx or "preview-ui.js" in idx:
    sys.exit("index.html 정리 실패 — preview 스크립트가 남아 있습니다")
write(os.path.join(root, "index.html"), idx)

# config.js: 버전 표기만 운영값으로
cfg = read(os.path.join(pre, "config.js"))
cfg = cfg.replace('version: "0.7.0-preview"', 'version: "0.7.0-beta"')
cfg = re.sub(r"\n\s*preview: true,.*", "", cfg)
cfg = re.sub(r'\n\s*versionLabel: "v0\.7\.0 미리보기",', "", cfg)
write(os.path.join(root, "config.js"), cfg)

# 코드·스타일
for f in ["app.js", "avatar.js", "plates.js", "endurance.js", "body3d.js", "anim3d.js", "body3d-api.js",
          "feature-ui.js", "charts.js", "data-admin.js", "sw.js", "v040.css", "v050.css",
          "v060.js", "livecam.js", "v060.css", "v070.css",
          "splits.js", "weights.js", "log.js", "analysis.js", "feedback.js"]:
    shutil.copyfile(os.path.join(pre, f), os.path.join(root, f))

# 자산(모듈의 상대 경로 ./assets, ./vendor 기준 = 루트)
os.makedirs(os.path.join(root, "assets"), exist_ok=True)
shutil.copyfile(os.path.join(pre, "assets", "body-mesh.bin"), os.path.join(root, "assets", "body-mesh.bin"))
for extra in ["THIRD_PARTY_NOTICES.md"]:
    src = os.path.join(pre, "assets", extra)
    if os.path.exists(src):
        shutil.copyfile(src, os.path.join(root, "assets", extra))
lic_src = os.path.join(pre, "assets", "licenses")
lic_dst = os.path.join(root, "assets", "licenses")
os.makedirs(lic_dst, exist_ok=True)
for f in os.listdir(lic_src):
    shutil.copyfile(os.path.join(lic_src, f), os.path.join(lic_dst, f))

os.makedirs(os.path.join(root, "vendor"), exist_ok=True)
shutil.copyfile(os.path.join(pre, "vendor", "three.module.js"), os.path.join(root, "vendor", "three.module.js"))
print("▸ 파일 복사·치환 완료")
PY

# ---------- 승격 후 점검 ----------
echo "▸ 승격 후 점검"
python3 - "$ROOT" <<'PY'
import os, re, sys
root = sys.argv[1]
bad = []
idx = open(os.path.join(root, "index.html"), encoding="utf-8").read()
cfg = open(os.path.join(root, "config.js"), encoding="utf-8").read()
for token in ("scope.js", "preview-ui.js", "PREVIEW 검증용", "__QA_ERRORS__", "0.7.0-preview"):
    if token in idx:
        bad.append("index.html 에 남음: " + token)
if 'version: "0.7.0-beta"' not in cfg:
    bad.append("config.js 버전이 0.7.0-beta 가 아님")
if "preview: true" in cfg:
    bad.append("config.js 에 preview 설정이 남음")
for f in ("avatar.js", "plates.js", "endurance.js", "body3d.js", "anim3d.js", "body3d-api.js",
          "feature-ui.js", "charts.js", "data-admin.js", "sw.js", "v040.css", "v050.css",
          "v060.js", "livecam.js", "v060.css", "v070.css",
          "splits.js", "weights.js", "log.js", "analysis.js", "feedback.js", "assets/body-mesh.bin", "vendor/three.module.js"):
    if not os.path.exists(os.path.join(root, f)):
        bad.append("누락: " + f)
for f in ("feature-ui.js", "charts.js", "data-admin.js", "v060.js", "livecam.js"):
    if f not in idx:
        bad.append("index.html 에 " + f + " 스크립트 없음")
if bad:
    for b in bad:
        print("  ✗ " + b)
    sys.exit(1)
print("  ✓ preview 코드 미배포 · 버전 0.7.0-beta · 모듈·스타일·자산 존재")
PY

python3 _scripts/check_js.py app.js plates.js endurance.js body3d.js anim3d.js body3d-api.js feature-ui.js charts.js data-admin.js v060.js livecam.js sw.js splits.js weights.js log.js analysis.js feedback.js

# ---------- 보고서 ----------
REPORT="$ROOT/_qa/promote_${STAMP}.md"
mkdir -p "$ROOT/_qa"
{
  echo "# 운영 승격 기록 — v0.7.0"
  echo ""
  echo "- 시각: $(date '+%Y-%m-%d %H:%M:%S')"
  echo "- 백업 폴더: _backup/${STAMP}/"
  echo "- 버전: preview 0.7.0-preview → 운영 0.7.0-beta"
  echo "- 저장소 호환: v1 fitplace.bodyscan.beta.v1 · v2 fitplace.bodyscan.log.v2 · 무게 loads.v1 · 온보딩 onboard.v2 — **키·스키마 변경 없음**(신규 키 painhold.v1 · restored 는 선택 저장)"
  echo "- 신규 키: endurance.v1 · swaps.v1 · body3d.muscle · bar · backup.at · tune.v1 · scans.v1 · gear.v1 · injury.v1 · superset.v1 · routines.v1 (모두 기존 기록과 무관)"
  echo "- preview 전용(scope.js · preview-ui.js · QA 오류 수집기)은 운영에 배포하지 않음"
  echo "- 서비스워커(sw.js)는 상대 경로 기준이라 / 와 /preview/ 양쪽에서 각자의 범위로 동작합니다."
  echo ""
  echo "## 되돌리기"
  echo ""
  echo "    cp -p _backup/${STAMP}/index.html _backup/${STAMP}/app.js _backup/${STAMP}/config.js ."
  echo ""
  echo "## 승격 후 확인"
  echo ""
  echo "- 운영: https://kjh93125-cloud.github.io/-/"
  echo "- 검증: https://kjh93125-cloud.github.io/-/preview/ (그대로 유지)"
  echo "- 저장소 호환 점검 페이지: https://kjh93125-cloud.github.io/-/preview/qa/compat.html"
} > "$REPORT"
echo "▸ 보고서: _qa/promote_${STAMP}.md"

echo ""
echo "══════════════════════════════════════════════"
echo " 승격 완료 — 아직 커밋/푸시하지 않았습니다."
echo "  git add -A && git commit -m 'v0.7.0: Top 10 치명버그 수정 — 맨몸 세트 기록·스케줄 분할·후기 동의·백업 완전복원' && git push"
echo " 되돌리기: cp -p _backup/${STAMP}/* .   (루트에서)"
echo "══════════════════════════════════════════════"
