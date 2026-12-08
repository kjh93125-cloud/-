#!/usr/bin/env bash
# ============================================================
#  preview/ → 운영(루트) 승격 스크립트 — v0.7.1
#
#  하는 일
#   1) 승격 전 점검(_scripts/preflight_promote.py) — 실패하면 아무것도 바꾸지 않습니다.
#      · gen_manifests.py --check (목록 드리프트) 포함
#   2) 지금 운영 파일을 _backup/YYYYMMDD-HHMMSS/ 로 백업
#   3) _scripts/manifests.json 의 복사 목록대로 옮기며 안전 치환
#        · constants.js: CHANNEL preview → beta (버전 단일 원천)
#        · index.html: preview 전용 스크립트(scope.js·preview-ui.js)·QA 수집기 제거
#        · sw.js: preview 전용 자산 줄(preview-only) 제거
#        · config.js: preview 설정 제거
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
VER="$(python3 -c "import json;print(json.load(open('_scripts/manifests.json'))['version'])")"
echo " v${VER} 운영 승격 (preview → root)"
echo "══════════════════════════════════════════════"

python3 _scripts/preflight_promote.py

if [ "$DRY" = "1" ]; then
  echo ""
  echo "(--dry-run) 점검만 하고 종료합니다. 파일은 바뀌지 않았습니다."
  exit 0
fi

echo ""
echo "승격 대상 (manifests.json 자동 목록)"
python3 - <<'PY'
import json
m = json.load(open("_scripts/manifests.json", encoding="utf-8"))
print("  · index.html · config.js (변환해서 복사)")
print("  · 코드·스타일·자산 %d개: %s" % (len(m["copy"]), ", ".join(m["copy"])))
print("  · preview 전용(배포 제외): %s" % ", ".join(m["preview_only"]))
PY
if [ "$ASSUME" != "1" ]; then
  printf "계속할까요? (yes 입력): "
  read -r ans
  [ "$ans" = "yes" ] || { echo "취소했습니다."; exit 1; }
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BK="$ROOT/_backup/$STAMP"
mkdir -p "$BK"
echo "▸ 백업: _backup/$STAMP"
python3 - "$ROOT" "$BK" <<'PY'
import json, os, shutil, sys
root, bk = sys.argv[1], sys.argv[2]
m = json.load(open(os.path.join(root, "_scripts/manifests.json"), encoding="utf-8"))
for f in ["index.html", "config.js", "constants.js", "sw.js", "styles.css"] + m["copy"]:
    src = os.path.join(root, f)
    if not os.path.exists(src):
        continue
    dst = os.path.join(bk, f)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copy2(src, dst)
PY

# ---------- 변환 복사 ----------
python3 - "$ROOT" "$PRE" <<'PY'
import json, os, re, shutil, sys
root, pre = sys.argv[1], sys.argv[2]
m = json.load(open(os.path.join(root, "_scripts/manifests.json"), encoding="utf-8"))

def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()

def write(p, s):
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)

# 승격 채널 표기: preview 목록의 버전 문자열을 운영 표기(beta)로 바꿔 씁니다.
PRE_FULL = m["version"]                    # 예: 0.7.1-preview
BETA_FULL = m["version_number"] + "-beta"  # 예: 0.7.1-beta

# index.html: preview 전용 코드 제거 + 자산 버전 쿼리를 운영 표기로
idx = read(os.path.join(pre, "index.html"))
idx = re.sub(r"<!--@v040:qaerr-->.*?</script>\s*", "", idx, flags=re.S)
idx = re.sub(r'<script src="(?:scope|preview-ui)\.js[^"]*"></script>\s*', "", idx)
if "scope.js" in idx or "preview-ui.js" in idx:
    sys.exit("index.html 정리 실패 — preview 스크립트가 남아 있습니다")
if PRE_FULL != BETA_FULL:
    idx = idx.replace("?v=" + PRE_FULL, "?v=" + BETA_FULL)
write(os.path.join(root, "index.html"), idx)

# config.js: preview 전용 설정만 제거(버전은 constants.js 가 정본) + 버전 fallback 표기도 채널에 맞춤
cfg = read(os.path.join(pre, "config.js"))
cfg = re.sub(r"\n\s*preview: true,.*", "", cfg)
cfg = cfg.replace('"%s"' % PRE_FULL, '"%s"' % BETA_FULL)
write(os.path.join(root, "config.js"), cfg)

# constants.js: 채널만 beta 로
con = read(os.path.join(pre, "constants.js"))
if 'var CHANNEL = "preview";' not in con:
    sys.exit("constants.js 의 CHANNEL 이 preview 가 아닙니다 — 승격 중단")
con = con.replace('var CHANNEL = "preview";', 'var CHANNEL = "beta";')
write(os.path.join(root, "constants.js"), con)

# sw.js: preview 전용 자산 줄 제거 + 캐시 버전을 운영 표기로(캐시 이름이 채널별로 갈리게)
sw = read(os.path.join(pre, "sw.js"))
sw = "\n".join(l for l in sw.split("\n") if "// preview-only" not in l)
sw = sw.replace('var VERSION = "%s";' % PRE_FULL, 'var VERSION = "%s";' % BETA_FULL)
write(os.path.join(root, "sw.js"), sw)

# 나머지 코드·스타일·자산 (목록 자동)
for f in m["copy"]:
    if f in ("sw.js", "constants.js"):
        continue
    src = os.path.join(pre, f)
    dst = os.path.join(root, f)
    os.makedirs(os.path.dirname(dst) or root, exist_ok=True)
    shutil.copyfile(src, dst)
print("▸ 파일 %d개 복사·치환 완료" % (len(m["copy"]) + 3))
PY

# ---------- 승격 후 점검 ----------
echo "▸ 승격 후 점검"
python3 - "$ROOT" "$PRE" <<'PY'
import json, os, re, sys
root, pre = sys.argv[1], sys.argv[2]
m = json.load(open(os.path.join(root, "_scripts/manifests.json"), encoding="utf-8"))
bad = []
idx = open(os.path.join(root, "index.html"), encoding="utf-8").read()
cfg = open(os.path.join(root, "config.js"), encoding="utf-8").read()
con = open(os.path.join(root, "constants.js"), encoding="utf-8").read()
for token in ("scope.js", "preview-ui.js", "PREVIEW 검증용", "__QA_ERRORS__"):
    if token in idx:
        bad.append("index.html 에 남음: " + token)
if 'var CHANNEL = "beta";' not in con:
    bad.append("constants.js 채널이 beta 가 아님")
if ("?v=" + m["version"]) in idx:
    bad.append("index.html 자산 버전 쿼리에 preview 표기가 남음")
if "preview: true" in cfg:
    bad.append("config.js 에 preview 설정이 남음")
if m["version"] in cfg:
    bad.append("config.js 에 preview 표기(버전 fallback)가 남음")
for f in m["copy"]:
    if not os.path.exists(os.path.join(root, f)):
        bad.append("누락: " + f)
for f in m["loaded_js"]:
    if f in m["preview_only"]:
        continue
    if f not in idx:
        bad.append("index.html 에 " + f + " 스크립트 없음")
sw = open(os.path.join(root, "sw.js"), encoding="utf-8").read()
if ('var VERSION = "%s";' % (m["version_number"] + "-beta")) not in sw:
    bad.append("sw.js 캐시 버전이 운영 표기가 아님")
for f in m["preview_only"]:
    if ('"./' + f + '"') in sw:
        bad.append("sw.js ASSETS 에 preview 전용 파일이 남음: " + f)
if bad:
    for b in bad:
        print("  ✗ " + b)
    sys.exit(1)
print("  ✓ preview 코드 미배포 · 채널 beta · 모듈·스타일·자산 존재")
PY

python3 - <<'PY'
import json, subprocess, sys
m = json.load(open("_scripts/manifests.json", encoding="utf-8"))
files = [f for f in m["syntax_check"] if f not in m["preview_only"]]
sys.exit(subprocess.call([sys.executable, "_scripts/check_js.py"] + files))
PY

# ---------- 보고서 ----------
REPORT="$ROOT/_qa/promote_${STAMP}.md"
mkdir -p "$ROOT/_qa"
{
  echo "# 운영 승격 기록 — v$(python3 -c "import json;print(json.load(open('_scripts/manifests.json',encoding='utf-8'))['version_number'])")"
  echo ""
  echo "- 시각: $(date '+%Y-%m-%d %H:%M:%S')"
  echo "- 백업 폴더: _backup/${STAMP}/"
  echo "- 버전: preview $(python3 -c "import json;print(json.load(open('_scripts/manifests.json',encoding='utf-8'))['version'])") → 운영 beta"
  echo "- 저장 계층: state.js 단일 Store — 키 목록은 constants.js/state.js 한 곳"
  echo "- preview 전용(scope.js · preview-ui.js · QA 오류 수집기)은 운영에 배포하지 않음"
  echo "- 서비스워커(sw.js)는 상대 경로 기준이라 / 와 /preview/ 양쪽에서 각자의 범위로 동작합니다."
  echo ""
  echo "## 되돌리기"
  echo ""
  echo "    cp -a _backup/${STAMP}/. ."
  echo ""
  echo "## 승격 후 확인"
  echo ""
  echo "- 운영: https://kjh93125-cloud.github.io/-/"
  echo "- 검증: https://kjh93125-cloud.github.io/-/preview/ (그대로 유지)"
} > "$REPORT"
echo "▸ 보고서: _qa/promote_${STAMP}.md"

echo ""
echo "══════════════════════════════════════════════"
echo " 승격 완료 — 아직 커밋/푸시하지 않았습니다."
echo "  git add -A && git commit -m 'v0.7.1 운영 승격' && git push"
echo " 되돌리기: 루트에서 cp -a _backup/${STAMP}/. ."
echo "══════════════════════════════════════════════"
