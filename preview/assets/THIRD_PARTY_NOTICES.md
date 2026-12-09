# 서드파티 자산 고지 — 3D 체형 메시

| 항목 | 값 |
|---|---|
| 파일 | `body-mesh.bin` |
| 정점 | 13,572 (쿼드 13,378 + 눈 140) |
| 원본 자산 | MakeHuman Community hm08 베이스 메시·형태 타깃 (`a8bc2d54ff0ac92e78ff71431b1023eda42bf482`) |
| 자산 라이선스 | **CC0 1.0 Universal (퍼블릭 도메인 공헌)** — 상업적 이용·수정·재배포 가능, 출처 표시 의무 없음 |
| 경유 패키지 | `@dantehemerson/react-body-shape@0.1.0` — 코드 MIT, 자산 CC0 (패키지 코드는 사용하지 않음) |
| 변경 내용 | CC0 원본의 정점·희소 모프 델타·쿼드 면을 로컬 바이너리(`BSB1`)로 재포장. 형상은 변형하지 않음 |
| 원본 대조 | 정점 수·쿼드 수·모프 항목 이름을 패키지 `src/assets/human.provenance.json` 및 배포 코드와 대조 |
| SHA-256 | `17702b366c153aa48077b406229595e27b56543303b8bf1863fb65086747192f` |

## 라이선스 전문
- `licenses/MakeHuman-CC0-1.0.md` — MakeHuman Community CC0 1.0 (자산)
- `licenses/react-body-shape-MIT.txt` — 패키지 코드 MIT (참고용 사본, 코드 미사용)

MakeHuman은 애플리케이션 코드(AGPL)와 자산(CC0)을 분리해 배포합니다. 이 앱은 **자산 데이터만** 사용합니다.
CC0는 MakeHuman 상표권이나 보증을 의미하지 않습니다.

## 모캡 동작 클립

| 항목 | 값 |
|---|---|
| 파일 | `mocap/pushup.json` (34,438B · 99키 · 30Hz · 2.6초) |
| 원본 영상 | Pexels — "Man Doing Push-ups" (id 4964650), https://www.pexels.com/video/man-doing-push-ups-4964650/ |
| 라이선스 | **Pexels License** — https://www.pexels.com/license/ (무료 이용·수정 허용, 출처 표기 불필요, 원본 그대로 재판매·타사 배포 금지) |
| 가공 | 영상(25fps)→MediaPipe BlazePose(로컬 실행, Apache 2.0)→시상면 관절각 시계열→30Hz 키 99개. 영상·개인정보는 앱에 포함되지 않음(각도 숫자만) |
| 확인일 | 2026-12-09 (원문 문구 직접 확인) |

출처·후보 탈락 사유·검증 수치는 `_mocap/SOURCES.md`·`_mocap/VALIDATION.md`(워크스페이스 전용, 앱 미포함)에 있습니다.

