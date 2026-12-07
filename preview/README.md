# PREVIEW — v0.4.0 검증용 화면

운영 앱(루트 `/`, `v0.3.0-beta`)은 그대로 두고, **새 버전을 먼저 여기서 시험**합니다.

- 주소: `https://kjh93125-cloud.github.io/-/preview/`
- 버전: `0.4.0-preview` · 캐시버스팅 `?v=0.4.0`

## 안전장치

| 장치 | 내용 |
|---|---|
| **저장소 분리** | `scope.js`가 이 폴더에서 실행될 때 모든 `localStorage` 키에 `preview.` 접두사를 자동으로 붙입니다. 여기서 기록을 지우거나 초기화해도 **운영 앱의 실제 기록은 손대지 않습니다.** |
| **PREVIEW 배지** | 상단에 `PREVIEW 검증용` 표시 |
| **preview 데이터만 초기화** | 기록 탭 상단 안내의 버튼 — `preview.*` 키만 삭제 |
| **온보딩 처음부터 테스트** | 기록/설정 영역 버튼 — 기록을 JSON으로 먼저 백업하고 Step 1부터 다시 밟습니다(운동 기록·무게는 유지) |

## v0.4.0에서 새로 들어온 것

| 구역 | 내용 | 파일 |
|---|---|---|
| S4 3D 체형 | MakeHuman **CC0** 인체 메시(13,572정점·부위별 모프)를 three.js로 렌더. 정면/측면/후면/360° 프리셋, 드래그 360°, 핀치·버튼 줌, **Before 반투명 + After 솔리드** 겹쳐보기, 시점(4주~1년)에 따라 실시간 모프. WebGL 실패 시 기존 2D SVG 유지 | `body3d.js`, `body3d-api.js`, `assets/body-mesh.bin`, `vendor/three.module.js` |
| S4 3D 동작 가이드 | 12개 동작 패턴(스쿼트·힌지·런지·브리지·밀기·당기기·어깨·코어·유산소·수영·가동성·중둔근) 관절 키프레임 2초 루프 + 자극 근육 emissive 하이라이트, 드래그 회전·일시정지. WebGL 실패 시 기존 2컷 SVG | `anim3d.js` |
| S5 수영·러닝 | 영법·풀 길이·거리(m)·시간 → **/100m 페이스**, 거리(km)·시간 → **/km 페이스**, 이번 주 누적 거리·평균 페이스, 최근 기록·삭제 | `endurance.js` |
| S6 원판 계산기 | 빈 봉 20/15/10kg 선택, 총 무게 → **한쪽 원판 조합**(25·20·15·10·5·2.5·1.25) 한 줄. 바벨 운동 줄에도 자동 표시 | `plates.js` |
| S6 운동 교체 | `교체` → 같은 동작 패턴/같은 부위·같은 환경의 대체 운동(덤벨·머신·맨몸)을 무게와 함께 제안, 한 번 누르면 그 자리에서 계속 유지 | `app.js`(패치) |

## 3D 자산 라이선스

- 메시·모프: **MakeHuman Community CC0 1.0** (`a8bc2d54…`), 경유 패키지 `@dantehemerson/react-body-shape@0.1.0`의 **자산만** 사용(코드 미사용)
- 사본: `assets/licenses/MakeHuman-CC0-1.0.md`, `assets/THIRD_PARTY_NOTICES.md`
- three.js: MIT — `vendor/three.module.js`
- 동작 마네킹은 three.js 기본 도형으로 코드에서 조립(외부 캐릭터 파일 없음)

## QA (자동)

| 페이지 | 확인 |
|---|---|
| `qa/index.html` | 360·390px 두 화면에서 가로 넘침 0, 3D 뷰어 ready·캔버스 렌더, 교체 시트, 자세 가이드 3D, 수영·러닝 목록, 콘솔 오류 0 |
| `qa/compat.html` | **v0.3.0 → v0.4.0 저장소 호환**: v0.3.0 데이터를 메모리 저장소에 넣고 읽기·저장·내보내기·복원 왕복이 무손실인지 |
| `qa/units.html` | 원판 계산·페이스 계산·주간 합계·삭제·백업 단위 점검 |
| `qa/anim.html` | 3D 동작 마네킹 12패턴 육안 점검 |

## 빌드 / 승격

```bash
./_scripts/build_preview.sh              # 운영 파일 복사 + 패치 → preview/ 생성 (루트는 그대로)
BUILD_STAMP=abc ./_scripts/build_preview.sh   # QA 반복 시 브라우저 캐시 우회(?v=0.4.0&b=abc)

./_scripts/promote_preview.sh --dry-run  # 승격 전 점검만
./_scripts/promote_preview.sh            # 점검 → 백업(_backup/) → 운영 승격
```

승격 스크립트가 하는 안전 치환:
- `config.js` 버전 `0.4.0-preview` → `0.4.0-beta`, preview 설정 제거
- `index.html`에서 `scope.js`·`preview-ui.js`·QA 오류 수집기 제거(운영에는 배포하지 않음)
- 캐시버스팅 `?v=0.4.0` 유지
- **차단 조건**: 저장소 모듈(`log.js`·`progress.js`·`weights.js` 등)이 v0.3.0과 달라졌거나, 기존 localStorage 키가 사라졌거나, preview 코드가 승격본에 남으면 중단

## 저장 키

| 키 | 내용 | v0.4.0 |
|---|---|---|
| `fitplace.bodyscan.beta.v1` | v1 출석·시간 기록 | 변경 없음 |
| `fitplace.bodyscan.log.v2` | v2 세트별 기록·분할·통증 | 변경 없음 |
| `fitplace.bodyscan.loads.v1` | 종목별 무게 | 변경 없음 |
| `fitplace.bodyscan.onboard.v2` | 온보딩 프로필 | 변경 없음 |
| `fitplace.bodyscan.endurance.v1` | **신규** 수영·러닝 기록 | 추가 |
| `fitplace.bodyscan.swaps.v1` | **신규** 운동 교체 매핑 | 추가 |
| `fitplace.bodyscan.body3d.muscle` | **신규** 3D 근육 표현 슬라이더 값 | 추가 |
| `fitplace.bodyscan.bar` | **신규** 원판 계산기 빈 봉(kg) | 추가 |

preview에서는 위 키가 모두 `preview.` 접두사로 저장됩니다.
