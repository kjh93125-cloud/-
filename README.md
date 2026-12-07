# 체형스캔 BETA — 지인 테스트용 모바일 웹앱

영상·사진을 **폰 브라우저 안에서만** 분석해 비율을 기록하고, 어울리는 방향을 추천하고,
아바타·타임라인·퀘스트로 12주 계획을 미리 보는 **정적 웹앱**입니다.
서버가 없습니다(분석·렌더 모두 온디바이스). GitHub Pages에 그대로 올릴 수 있습니다.

- 설계 정본: 상위 폴더의 분석엔진 설계(v1.2) · 촬영규격 문서(2026-12-06)
- 버전: `0.2.2-beta` (2026-12-07)

---

## 화면 흐름 (v0.2.0 — 온보딩 3단계 + 앱 탭 5개)

> **v0.2.2** — 오늘 운동의 중량 종목마다 **본 세트 무게(kg)**를 성별·체중·수준으로 계산해 보여 주고,
> 웜업 세트도 `20kg × 8회 → 30kg × 5회 → 본 세트 40kg`처럼 실제 kg으로 표시합니다.
> 무게는 카드에서 `−2.5/−0.5/[직접 입력]/+0.5/+2.5`(덤벨 `−2/−0.5/+0.5/+2`)로 바꾸면 웜업이 즉시 다시 계산되고,
> 종목별로 이 기기에 저장(`localStorage: fitplace.bodyscan.loads.v1`)됩니다.

**최초 1회 온보딩** (완료하면 이 기기에 저장되어 다음 방문부터 바로 앱으로 들어갑니다)

| 단계 | 내용 |
|---|---|
| Setup 1 · 내 정보/스케줄 | 성별·키·체중 + 주종목 복수 선택(**모두 동일(균등)** / **1·2·3순위 순서 지정**) + 수준 + 환경 + **고정 주 N회 / 스케줄 유동(요일별 시간)** + 1회 시간(1~90분) + 입문 로드맵 + 동의. 상단에 완료 예시 미니 프리뷰(전·후 아바타+스탯) |
| Setup 2 · 촬영 또는 지금 내 체형 | **움직이는 4컷 SVG 가이드**(폰 세우기→전신 여백→한 바퀴→완료) + **❌ 나쁜 예/✅ 좋은 예** 2컷 + 프라이버시 뱃지. 촬영이 어려우면 **[지금 내 모습 고르기]** 그림 5종 |
| Setup 3 · 되고 싶은 목표 | **[되고 싶은 목표 고르기]** — 출발선에서 12주 후 모습(회색=지금, 색=목표)과 변화 수치. 추천 목표 표시 |

**메인 앱 — 하단 고정 탭 5개** (한 화면 한 가지 목적)

| 탭 | 내용 |
|---|---|
| 🏠 오늘 | 오늘 자극 부위 미니 실루엣 + 컨디션(😀/😐/😫)·시간·장소(집 맨몸)·부위 조심(어깨·무릎·허리)·1종목 필터 + 오늘 할 일 체크리스트(세트 버튼·휴식 타이머) + 오늘 완료 저장 |
| 🎯 퀘스트 | Stage 1~3 진행도 + 달성 업적·칭호 + 랭크/일반 트랙 |
| 👤 체형 | Before↔After(겹쳐보기/나란히 기본) + 변화 배지(감소=민트·증가=주황·목표달성=초록) + 캐릭터 스탯 + 4주~1년 타임라인 + 추천 근거·비율 기록(접기) + 설문 재설정 |
| 📊 기록 | 이번 주 7칸 출석 도장(종목 색·아이콘 🏊🏃🏋️⛳) + 직전 비교 + 운동 사전 검색/자세 가이드 + 내 루틴 수정 + JSON 백업/복원 |
| 💬 후기 | 별점·코멘트 + Google Form 바로 보내기 / 카톡 / 복사 |

---

## 파일 구성

```
index.html            화면 구조(온보딩 3단계 + 탭 5개)
styles.css            모바일 퍼스트(390px) · 900px 이상 2단 데스크톱
config.js             ★ 피드백 수집처·엔진 CDN·12주 상한 설정
analysis.js           MediaPipe 로더 · 영상 프레임 샘플링 · 각도 판별 · 5각도 선별 · 비율 계측 · 데모/자기기록
recommend.js          4축 점수 · 6종 카탈로그(A~F, F는 여성 전용, D는 주종목 필요) · 5요소 문장
multisport.js         다중 종목 병행 — 시너지·주의점·주간 최적 배분(65:35 등)·안전 증량·과부하 브레이크
avatar.js             SVG 실루엣(비율 보간·얼굴 원형 매핑 선택)
exercises.js          운동 사전 148종 — 이름·동의어(자연어)·초성 검색 · 자세 3포인트·호흡·주의
quests.js             환경×수준×시간 맞춤 5단계 세션 + 1~5분 마이크로 · Stage 1~3 · 칭호 · DUP · 입문 로드맵
feedback.js           후기 텍스트 생성 · 복사 · Web Share · Google Form 자동 접수 · 웹훅 전송
progress.js           운동 기록 저장소(localStorage) — 출석 도장·연속 일수·세트 진행·지난번 비교·JSON 백업/복원
icon.svg, manifest.webmanifest
```

---

## 로컬에서 확인

ES 모듈은 아니지만 MediaPipe CDN을 동적으로 불러오므로 **HTTP로 여는 것을 권장**합니다.

```bash
cd beta-web
python3 -m http.server 8080
# 브라우저에서 http://localhost:8080/index.html
```

휴대폰에서 보려면 같은 Wi-Fi에서 `http://<PC IP>:8080/index.html`.

---

## 피드백 받는 곳 연결 (`config.js`)

```js
feedback: {
  webhookUrl: "",   // POST JSON 을 받는 URL (Google Apps Script 웹앱·Zapier·Make·Formspree 등)
  googleForm: { actionUrl: "", fields: { rating: "entry.123", liked: "entry.456", ... } }
}
```

- 둘 다 비어 있으면 **복사 / 카톡 공유**만 동작합니다(기본값).
- `webhookUrl`을 넣으면 Step 6에 `[설정된 곳으로 보내기]` 버튼이 나타납니다.
- 전송 데이터: 별점·의향·좋았던 점·불편한 점·이름/연락처(선택)·진행 방식·고른 목표·후기 전문·전송 시각.
  **영상·사진·얼굴은 전송하지 않습니다.**
- Google Form은 `entry.` ID를 넣으면 미리 채운 링크로 열립니다.

### Google Sheets로 바로 받기 (예시)

1. Google 스프레드시트 → 확장 프로그램 → Apps Script
2. `doPost(e)`에서 `JSON.parse(e.postData.contents)`를 시트에 append
3. 배포 → 웹앱 → 액세스: 모든 사용자 → URL을 `webhookUrl`에 붙여넣기

---

## 현재 배포 상태

- 저장소: `github.com/kjh93125-cloud/-` (public, main)
- 서비스 URL: **https://kjh93125-cloud.github.io/-/**
- 배포: Settings → Pages → Deploy from a branch → `main` / `/ (root)`
- 저장소 이름을 `fitplace-bodyscan-beta`로 바꾸면 URL도 `https://kjh93125-cloud.github.io/fitplace-bodyscan-beta/`로 따라옵니다.

## GitHub Pages 배포 (새로 올릴 때)

```bash
# 이 폴더만 저장소 루트로 올립니다(상위 설계문서·_qa 제외).
git init
git add index.html styles.css config.js analysis.js recommend.js multisport.js avatar.js exercises.js quests.js feedback.js icon.svg manifest.webmanifest .nojekyll README.md
git commit -m "feat: 체형스캔 베타 웹앱 v0.1.0"
git branch -M main
git remote add origin https://github.com/<계정>/<저장소>.git
git push -u origin main
```

저장소 → Settings → Pages → Source: **Deploy from a branch** → `main` / `/ (root)` → Save.
1~2분 뒤 `https://<계정>.github.io/<저장소>/` 에서 열립니다.

> `.nojekyll` 파일이 있어 Jekyll 처리를 건너뜁니다(정적 파일 그대로 서빙).

---

## 개인정보·한계 (베타 고지)

- 영상·사진·얼굴은 **기기 밖으로 나가지 않습니다.** 원본 저장 없음, 페이지를 닫으면 사라집니다.
- `localStorage`를 쓰지 않습니다(프로필·결과·후기 모두 메모리에만).
- 절대 cm·체지방률·근육량은 **계산·표시하지 않습니다.** 같은 조건의 비율과 추세만 봅니다.
- 아바타는 **목표의 모양**을 보여주는 미리보기이며 결과를 보장하지 않습니다.
- 사진 1장이면 1각도만 확보됩니다. 5각도는 정면·좌45°·좌90°·후면·우45°(또는 회전 영상)가 필요합니다.
- 포즈 엔진을 못 불러오면(오프라인 등) **간이 모드**로 화면을 이어갑니다. 측정값이 아닙니다.
- 통증이 있으면 해당 부위 퀘스트를 멈추고 의료기관 상담을 권합니다. 이 앱은 의료 목적이 아닙니다.

---

## 베타 체크 포인트 (마스터님용)

1. 지인이 **링크만 받아** 끝까지 도달하는가(막히는 단계 번호).
2. 촬영 없이 시작해도 결과가 납득되는가.
3. 추천 1순위가 자기 생각과 맞는가(다르면 이유 한 줄).
4. 12주 타임라인·아바타가 과장돼 보이지 않는가.
5. 퀘스트가 **실제로 할 수 있는 동작**인가(집·기구 없음 포함).
6. 후기 리포트가 카톡으로 잘 붙는가.
