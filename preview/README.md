# PREVIEW — v0.5.0 검증용 화면

운영 앱(루트 `/`, `v0.3.0-beta`)은 그대로 두고, **새 버전을 먼저 여기서 시험**합니다.

- 주소: `https://kjh93125-cloud.github.io/-/preview/`
- 버전: `0.5.0-preview` · 캐시버스팅 `?v=0.5.0`
- 오프라인: `sw.js` 서비스워커가 `/preview/` 범위로 등록됩니다.

## 안전장치

| 장치 | 내용 |
|---|---|
| **저장소 분리** | `scope.js`가 이 폴더에서 실행될 때 모든 `localStorage` 키에 `preview.` 접두사를 자동으로 붙입니다. 여기서 기록을 지우거나 초기화해도 **운영 앱의 실제 기록은 손대지 않습니다.** |
| **PREVIEW 배지** | 상단에 `PREVIEW 검증용` 표시 |
| **preview 데이터만 초기화** | 기록 탭 상단 안내의 버튼 — `preview.*` 키만 삭제 |
| **온보딩 처음부터 테스트** | 기록/설정 영역 버튼 — 기록을 JSON으로 먼저 백업하고 Step 1부터 다시 밟습니다(운동 기록·무게는 유지) |

## v0.5.0에서 새로 들어온 것 (S7 마무리)

| 구역 | 내용 | 파일 |
|---|---|---|
| **성장 차트** | 외부 라이브러리 없이 SVG로 ① **주간 총 볼륨(kg)** 막대 8주 ② **주요 종목 추정 1RM** 선(종목 선택) ③ **수영 /100m · 러닝 /km 페이스** 선(종목 토글) ④ **이번 주 부위별 세트** 히트맵. 좁은 화면에서도 가로 넘침 0 | `charts.js`, `v050.css` |
| **오프라인 PWA** | `sw.js`가 화면은 **네트워크 우선**, 스크립트·스타일·3D 자산(`body-mesh.bin`·`three.js`)은 **캐시 우선 + 뒤에서 갱신**. 새 버전 설치 시 옛 캐시 자동 삭제. 승격 후에도 같은 상대 경로로 동작 | `sw.js`, `data-admin.js` |
| **데이터 관리·개인정보** | 기록 탭 **`데이터 관리 · 개인정보`** 카드: 저장 현황(기록 일수·세트·종목·수영/러닝·용량), 마지막 백업 안내(30일 초과 경고), **[모든 데이터 완전 삭제]**(① 안내+백업 권장 → ② `삭제` 입력의 2단계 확인), 개인정보 처리 요약, **앱 캐시 갱신** | `data-admin.js` |
| **측정 오차 안내** | 3D 카드와 체형 탭에 “**2D 영상·사진에서 추정한 값** — 같은 조건에서 다시 잰 값과 비교한 추세를 참고” 고지 | `data-admin.js`, `feature-ui.js` |
| **승격 누락 보완** | v0.4.0의 3D·수영/러닝·원판 카드는 `preview-ui.js`(검증 전용)가 만들고 있어 승격하면 사라졌습니다. v0.5.0에서 **`feature-ui.js`(운영 공용)** 로 옮겨 승격 후에도 그대로 보입니다. | `feature-ui.js` |

## 3D 자산 라이선스

- 메시·모프: **MakeHuman Community CC0 1.0** (`a8bc2d54…`), 경유 패키지 `@dantehemerson/react-body-shape@0.1.0`의 **자산만** 사용(코드 미사용)
- 사본: `assets/licenses/MakeHuman-CC0-1.0.md`, `assets/THIRD_PARTY_NOTICES.md`
- three.js: MIT — `vendor/three.module.js`
- 동작 마네킹은 three.js 기본 도형으로 코드에서 조립(외부 캐릭터 파일 없음)

## QA

| 장치 | 확인 |
|---|---|
| `_qa/qa_v050.py` (Playwright) | 360·390px 넘침 0, 차트 3종·히트맵, 1RM 종목·페이스 토글, 데이터 카드, **서비스워커 등록·캐시 33개**, **오프라인 재열기**, **2단계 전체 삭제**, 금지어 0, 콘솔 오류 0 — 로컬/라이브/승격본 공용 (`--prod`) |
| `qa/index.html` | 같은 항목을 브라우저에서 버튼으로 점검(360·390 iframe) |
| `qa/compat.html` | **v0.3.0 → v0.5.0 저장소 호환**: v0.3.0 데이터를 메모리 저장소에 넣고 읽기·저장·내보내기·복원 왕복이 무손실인지 |
| `qa/units.html` | 원판 계산·페이스 계산·주간 합계 + **차트 집계(주간 볼륨·1RM·페이스·부위 세트)** 단위 점검 |
| `qa/anim.html` / `qa/body.html` | 3D 동작 마네킹·3D 체형 육안 점검 |

## 빌드 / 승격

```bash
./_scripts/build_preview.sh              # 운영 파일 복사 + v0.4.0 → v0.5.0 패치 (루트는 그대로)
BUILD_STAMP=abc ./_scripts/build_preview.sh   # QA 반복 시 브라우저 캐시 우회(?v=0.5.0&b=abc)

./_scripts/promote_preview.sh --dry-run  # 승격 전 점검만
./_scripts/promote_preview.sh            # 점검 → 백업(_backup/) → 운영 승격
```

승격 스크립트가 하는 안전 치환:
- `config.js` 버전 `0.5.0-preview` → `0.5.0-beta`, preview 설정 제거
- `index.html`에서 `scope.js`·`preview-ui.js`·QA 오류 수집기 제거(운영에는 배포하지 않음)
- 캐시버스팅 `?v=0.5.0` 유지
- `sw.js`·`feature-ui.js`·`charts.js`·`data-admin.js`는 운영으로 함께 복사
- **차단 조건**: 저장소 모듈(`log.js`·`progress.js`·`weights.js` 등)이 v0.3.0과 달라졌거나, 기존 localStorage 키가 사라졌거나, preview 코드가 승격본에 남거나, 서비스워커가 상대 경로가 아니면 중단

## 저장 키

| 키 | 내용 | v0.5.0 |
|---|---|---|
| `fitplace.bodyscan.beta.v1` | v1 출석·시간 기록 | 변경 없음 |
| `fitplace.bodyscan.log.v2` | v2 세트별 기록·분할·통증 | 변경 없음 |
| `fitplace.bodyscan.loads.v1` | 종목별 무게 | 변경 없음 |
| `fitplace.bodyscan.onboard.v2` | 온보딩 프로필 | 변경 없음 |
| `fitplace.bodyscan.endurance.v1` | 수영·러닝 기록 | v0.4.0 추가 |
| `fitplace.bodyscan.swaps.v1` | 운동 교체 매핑 | v0.4.0 추가 |
| `fitplace.bodyscan.body3d.muscle` | 3D 근육 표현 슬라이더 | v0.4.0 추가 |
| `fitplace.bodyscan.bar` | 원판 계산기 빈 봉(kg) | v0.4.0 추가 |
| `fitplace.bodyscan.backup.at` | 마지막 백업 시각(백업 알림용) | **v0.5.0 추가** |

preview에서는 위 키가 모두 `preview.` 접두사로 저장됩니다.
서비스워커 캐시는 `bodyscan-0.5.0`(앱 데이터와 별개 · [앱 캐시 갱신]으로 삭제).
