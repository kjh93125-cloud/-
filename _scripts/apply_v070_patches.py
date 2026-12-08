#!/usr/bin/env python3
"""
v0.7.0 패치 적용기 — preview/ 를 v0.7.0-preview 로 올립니다.

· apply_v060_patches.py 가 만든 preview/ 위에 덧붙입니다(같은 패치를 두 번 적용하지 않음).
· 루트(운영) 파일은 읽기만 하며 절대 수정하지 않습니다.
· 새 파일 v070.css 는 preview/ 안에 원본이 있어야 하며, 없으면 즉시 실패합니다.

바뀌는 것 (20261207_v070_2차_100가지_문제점_감사.md 의 시급한 Top 10)
  #011 app.js·log.js : 홈(맨몸) 세트도 Log.setSet 에 횟수·추가무게·체중 볼륨을 저장
  #047 app.js·splits.js : Splits.today 가 사용자 스케줄(운동 요일)과 dayIndex 로 Day 순환
  #124 app.js·feedback.js·index.html : 후기 전송에 개인정보 동의 체크(기본 해제)
  #012 app.js : 시간·컨디션 변경 시 체크한 세트를 '종목 이름' 기준으로 보존, 입력 중 재렌더 제거
  #015 app.js : 0분·0세트 저장을 출석으로 집계하지 않음
  #093·#094 app.js : 백업/복원에 온보딩·목표·체형·무게 override·교체·바·기구 설정 포함
  #017 app.js : 통증 감량은 임시 동결 → 해제 시 원래 무게 복구
  #042·#043 weights.js : 기구 8종 오분류(펙덱·T바 로우·케이블 플라이 등) 수정
  #073 app.js·analysis.js : 분석 정지 감지·전체 상한·[분석 취소]
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PRE = os.path.join(ROOT, "preview")
ERRORS = []
NEW_FILES = ["v070.css"]


def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def write(p, s):
    with open(p, "w", encoding="utf-8") as f:
        f.write(s)


def sub_once(text, old, new, label):
    if old not in text:
        ERRORS.append("앵커 없음: " + label)
        return text
    if text.count(old) != 1:
        ERRORS.append("앵커 중복(%d): %s" % (text.count(old), label))
        return text
    return text.replace(old, new)


def sub_all(text, old, new, label, expect):
    n = text.count(old)
    if n != expect:
        ERRORS.append("앵커 개수 불일치(%d, 기대 %d): %s" % (n, expect, label))
        return text
    return text.replace(old, new)


def replace_between(text, start, end, new, label):
    """start~end 사이(둘 다 포함하지 않음: start 뒤 ~ end 앞)를 통째로 바꿉니다."""
    if text.count(start) != 1 or text.count(end) < 1:
        ERRORS.append("구간 앵커 문제: " + label)
        return text
    i = text.index(start) + len(start)
    j = text.index(end, i)
    return text[:i] + new + text[j:]


# ============================================================
#  index.html
# ============================================================
def patch_index(html):
    if "@v070:link" not in html:
        html = sub_once(
            html,
            '<!--@v060:link--><link rel="stylesheet" href="v060.css?v=0.6.0">',
            '<!--@v060:link--><link rel="stylesheet" href="v060.css?v=0.6.0">\n'
            '<!--@v070:link--><link rel="stylesheet" href="v070.css?v=0.7.0">',
            "index/v070-css")
    html = html.replace("?v=0.6.0", "?v=0.7.0")

    # #073 — 분석 취소 버튼 + 정지 안내
    if "btnScanCancel" not in html:
        html = sub_once(
            html,
            """            </ul>
          </div>
          <div class="frames" id="frameGrid" aria-label="선별된 프레임"></div>""",
            """            </ul>
          </div>
          <!--@v070:cancel-->
          <button type="button" class="btn btn-outline btn-sm" id="btnScanCancel" hidden>분석 취소</button>
          <div class="notice warn" id="scanStall" hidden>
            <span aria-hidden="true">⏳</span><span id="scanStallText">응답이 없습니다.</span>
          </div>
          <div class="frames" id="frameGrid" aria-label="선별된 프레임"></div>""",
            "index/scan-cancel")

    # #124 — 후기 전송 개인정보 동의(기본 해제)
    if "fbMetaConsent" not in html:
        html = sub_once(
            html,
            """        <div class="card">
          <div class="btn-row">
            <button type="button" class="btn btn-primary" id="btnShare">카톡으로 보내기</button>""",
            """        <!--@v070:consent-->
        <div class="card" id="fbConsentCard">
          <h3 class="card-title" style="margin:0 0 6px">[바로 보내기] 전송 항목</h3>
          <p class="small" style="margin:0 0 8px">[바로 보내기]는 마스터님 후기함(<b>Google Forms · Google LLC(미국) 수탁</b>)으로 보냅니다. 아래에 동의하지 않으면 <b>후기 글만</b> 전송되고 키·체중·체형 비율·운동 기록은 보내지 않습니다.</p>
          <label class="fb-consent" for="fbMetaConsent">
            <input type="checkbox" id="fbMetaConsent">
            <span>키·체중·체형 비율·운동 기록 요약도 함께 보내는 데 동의합니다. (선택 · 기본 해제)</span>
          </label>
          <details class="fb-meta">
            <summary>함께 보내는 항목 보기</summary>
            <pre id="fbMetaPreview"></pre>
          </details>
          <p class="tiny" style="margin:8px 0 0">보관: 후기 검토 목적 · 최대 90일 · 동의하지 않아도 후기 텍스트 전송·복사·카톡 공유는 그대로 됩니다.</p>
        </div>

        <div class="card">
          <div class="btn-row">
            <button type="button" class="btn btn-primary" id="btnShare">카톡으로 보내기</button>""",
            "index/fb-consent")
    if "btnRestoreOnb" not in html:
        html = sub_once(
            html,
            """          <p class="tiny" style="margin-top:10px">결과는 기록·비교용이며 의료 목적이 아닙니다. 통증이 계속되면 의료기관 상담을 권합니다.</p>
        </div>""",
            """          <p class="tiny" style="margin-top:10px">결과는 기록·비교용이며 의료 목적이 아닙니다. 통증이 계속되면 의료기관 상담을 권합니다.</p>
        </div>

        <!--@v070:restore-->
        <div class="card">
          <div class="row between">
            <div>
              <h3 class="card-title" style="margin:0">기기를 바꾸셨나요?</h3>
              <p class="hint" style="margin:6px 0 0">이전 기기에서 내려받은 백업 JSON을 넣으면 프로필·체형·무게·교체 설정까지 그대로 복원됩니다.</p>
            </div>
          </div>
          <button type="button" class="btn btn-outline btn-sm" id="btnRestoreOnb" style="margin-top:10px">백업 파일로 복원</button>
        </div>""",
            "index/restore-onb")
    return html


# ============================================================
#  config.js
# ============================================================
def patch_config(cfg):
    if "0.7.0-preview" in cfg:
        return cfg
    cfg = cfg.replace('versionLabel: "v0.6.0 미리보기"', 'versionLabel: "v0.7.0 미리보기"')
    cfg = cfg.replace('version: "0.6.0-preview"', 'version: "0.7.0-preview"')
    cfg = sub_once(
        cfg,
        "    maxVideoSeconds: 60,",
        "    maxVideoSeconds: 60,\n"
        "    stallMs: 20000,         // 진행 표시가 이 시간 동안 멈추면 '응답 없음' 안내 + 취소\n"
        "    timeoutMs: 120000,      // 분석 전체 상한 — 넘으면 자동 취소",
        "config/timeout")
    return cfg


# ============================================================
#  sw.js
# ============================================================
def patch_sw(sw):
    if "@v070" in sw:
        return sw
    sw = sw.replace('/*@v060*/ var VERSION = "0.6.0";', '/*@v060*/ /*@v070*/ var VERSION = "0.7.0";')
    sw = sub_once(
        sw,
        '  "./v060.css",',
        '  "./v060.css",\n  "./v070.css",',
        "sw/assets-v070")
    sw = sw.replace("체형스캔 서비스워커 — v0.6.0", "체형스캔 서비스워커 — v0.7.0")
    sw = sw.replace("버전 쿼리(?v=0.6.0)", "버전 쿼리(?v=0.7.0)")
    return sw


# ============================================================
#  log.js — 맨몸 세트의 체중 볼륨(#011)
# ============================================================
def patch_log(js):
    if "@v070:bw" in js:
        return js
    js = sub_once(
        js,
        """  function volumeOf(sets) {
    var v = 0;
    (sets || []).forEach(function (s) {
      if (!s) return;
      if (s.done === false) return;
      v += (Number(s.kg) || 0) * (Number(s.reps) || 0);
    });
    return Math.round(v);
  }""",
        """  function volumeOf(sets) {
    var v = 0;
    (sets || []).forEach(function (s) {
      if (!s) return;
      if (s.done === false) return;
      /*@v070:bw*/ /* 맨몸 세트는 (추가 무게 + 체중) × 횟수로 셉니다(홈 루틴 볼륨 0 방지). */
      var kg = (Number(s.kg) || 0) + (s.bodyweight ? (Number(s.bw) || 0) : 0);
      v += kg * (Number(s.reps) || 0);
    });
    return Math.round(v);
  }""",
        "log/volumeOf")
    js = sub_once(
        js,
        """    if (val.safe) e.safe = val.safe;""",
        """    if (val.safe) e.safe = val.safe;
    /*@v070:bwset*/ if (val.bodyweight != null) s.bodyweight = !!val.bodyweight;
    if (val.bw != null && isFinite(Number(val.bw))) s.bw = Math.max(0, Number(val.bw));""",
        "log/setSet-bw")
    return js


# ============================================================
#  weights.js — 기구 분류(#042·#043)
# ============================================================
def patch_weights(js):
    if "@v070:equip" in js:
        return js

    js = sub_once(
        js,
        """      pullthru: [0.10, 0.14, 0.20, 0.27],
      pushdown: [0.12, 0.16, 0.22, 0.28]
    },
    female: {""",
        """      pullthru: [0.10, 0.14, 0.20, 0.27],
      pushdown: [0.12, 0.16, 0.22, 0.28],
      /*@v070:equip 기구·케이블 전용 그룹 — 맨몸으로 새지 않게 별도 비율을 둡니다. */
      pecDeck: [0.10, 0.15, 0.22, 0.30],
      upright: [0.10, 0.15, 0.20, 0.26],
      backExt: [0.08, 0.12, 0.18, 0.25],
      legRaise: [0.02, 0.035, 0.05, 0.08]
    },
    female: {""",
        "weights/tbl-male")

    js = sub_once(
        js,
        """      pullthru: [0.08, 0.12, 0.16, 0.22],
      pushdown: [0.10, 0.13, 0.17, 0.22]
    }
  };""",
        """      pullthru: [0.08, 0.12, 0.16, 0.22],
      pushdown: [0.10, 0.13, 0.17, 0.22],
      pecDeck: [0.07, 0.10, 0.15, 0.21],
      upright: [0.07, 0.10, 0.14, 0.19],
      backExt: [0.06, 0.09, 0.13, 0.18],
      legRaise: [0.015, 0.025, 0.04, 0.06]
    }
  };""",
        "weights/tbl-female")

    js = sub_once(
        js,
        """  /* 이름 → 기구·운동 패턴. 위에서부터 먼저 맞는 규칙이 이깁니다. */
  var RULES = [""",
        """  /*@v070:equip*/
  /* 이름만으로는 규칙이 잘못 잡히는 기구 — 정확한 이름표를 규칙보다 먼저 봅니다.
     (펙덱·T바 로우·업라이트 로우·케이블 챱·백 익스텐션·행잉 레그 레이즈·케이블/펙덱 플라이) */
  var EQUIP = {
    "펙덱": { kind: "machine", group: "pecDeck", f: 1.0 },
    "케이블 플라이": { kind: "machine", group: "pecDeck", f: 0.7 },
    "펙덱 플라이": { kind: "machine", group: "pecDeck", f: 0.8 },
    "T바 로우": { kind: "machine", group: "mRow", f: 1.0 },
    "업라이트 로우": { kind: "machine", group: "upright", f: 1.0 },
    "케이블 챱": { kind: "machine", group: "chop", f: 1.0 },
    "백 익스텐션": { kind: "machine", group: "backExt", f: 1.0 },
    "행잉 레그 레이즈": { kind: "machine", group: "legRaise", f: 1.0 },
    "인버티드 로우": { kind: "machine", group: "mRow", f: 0.5 },
    "스미스 머신 스쿼트": { kind: "machine", group: "squat", f: 1.0 }
  };

  /* 이름 → 기구·운동 패턴. 위에서부터 먼저 맞는 규칙이 이깁니다. */
  var RULES = [""",
        "weights/equip-table")

    js = sub_once(
        js,
        """  function classify(name, env) {
    var s = String(name || "");
    for (var i = 0; i < RULES.length; i++) {""",
        """  function classify(name, env) {
    var s = String(name || "").trim();
    /*@v070:equipfirst 이름표가 있는 기구는 정규식 추측보다 먼저 확정합니다. */
    if (EQUIP[s]) return EQUIP[s];
    for (var i = 0; i < RULES.length; i++) {""",
        "weights/classify")

    js = sub_once(
        js,
        "{ re: /케이블 로우|시티드 로우/, kind: \"machine\", group: \"mRow\", f: 1.0 },",
        "{ re: /케이블 로우|시티드 로우|T바 로우|인버티드 로우/, kind: \"machine\", group: \"mRow\", f: 1.0 },\n"
        "    { re: /케이블 플라이|펙덱 플라이|펙덱/, kind: \"machine\", group: \"pecDeck\", f: 1.0 },\n"
        "    { re: /업라이트 로우/, kind: \"machine\", group: \"upright\", f: 1.0 },\n"
        "    { re: /백 익스텐션/, kind: \"machine\", group: \"backExt\", f: 1.0 },\n"
        "    { re: /행잉 레그 레이즈/, kind: \"machine\", group: \"legRaise\", f: 1.0 },",
        "weights/machine-rules")

    # 케이블 챱 오타 규칙(챕 → 챱)
    js = js.replace('/케이블 챕|챕/', '/케이블 챕|케이블 챱|챕|챱/')
    return js


# ============================================================
#  splits.js — 사용자 스케줄·dayIndex 기반 Day(#047)
# ============================================================
def patch_splits(js):
    if "@v070:sched" in js:
        return js

    js = sub_once(
        js,
        """  /* 7일 순환 맵 — 각 칸에 Day 번호·라벨·오늘 표시 */
  function weekMap(key, sessions, date) {""",
        """  /*@v070:sched*/
  /* 7일 순환 맵 — 각 칸에 Day 번호·라벨·오늘 표시 */
  function weekMap(key, sessions, date, schedDays, curIdx) {""",
        "splits/weekMap-sign")

    js = replace_between(
        js,
        "  function weekMap(key, sessions, date, schedDays, curIdx) {",
        "\n  /* 오늘의 Day */",
        """
    var seq = seqFor(key, sessions);
    var today = dowIndex(date);
    var days = (schedDays && schedDays.length ? schedDays : (SLOTS[clampSessions(sessions)] || SLOTS[3])).slice(0);
    days.sort(function (a, b) { return a - b; });
    var idx = Math.max(0, Math.round(Number(curIdx) || 0)) % seq.length;
    var DOW = ["월", "화", "수", "목", "금", "토", "일"];
    var map = [];
    for (var i = 0; i < 7; i++) {
      map.push({ dow: DOW[i], key: "rest", label: "쉼", rest: true, dayNo: 0, today: i === today });
    }
    var paint = function (d, k) {
      map[d].rest = false;
      map[d].key = seq[k];
      map[d].label = LABEL[seq[k]];
      map[d].dayNo = k + 1;
    };
    /* 오늘 = 진행 중인 Day. 오늘부터 앞으로 이어 세고, 지난 날은 거꾸로 셉니다. */
    var k = idx;
    for (var f = 0; f < 7; f++) {
      var d = (today + f) % 7;
      if (days.indexOf(d) < 0) continue;
      if (f > 0) k = (k + 1) % seq.length;
      paint(d, k);
    }
    k = idx;
    for (var b = 1; b < 7; b++) {
      var db = (today - b + 7) % 7;
      if (days.indexOf(db) < 0) continue;
      k = (k - 1 + seq.length) % seq.length;
      paint(db, k);
    }
    return map;
  }
""",
        "splits/weekMap-body")

    js = sub_once(
        js,
        """  /* 오늘의 Day */
  function today(st, date) {
    st = st || {};
    var key = DEFS[st.key] ? st.key : "full";
    var sessions = clampSessions(st.sessions || 3);
    var seq = seqFor(key, sessions);
    var week = cycle(key, sessions);
    var dow = dowIndex(date);""",
        """  /* 사용자의 운동 요일 — 없으면 주 N회 기본 슬롯을 씁니다. */
  function schedDaysOf(sched, sessions) {
    var src = sched && Array.isArray(sched.days) ? sched.days : [];
    var out = [];
    src.forEach(function (v) {
      var n = Number(v);
      if (isFinite(n) && n >= 0 && n <= 6 && out.indexOf(n) < 0) out.push(n);
    });
    if (!out.length) out = (SLOTS[clampSessions(sessions)] || SLOTS[3]).slice();
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /* 오늘의 Day */
  function today(st, date, sched) {
    st = st || {};
    var key = DEFS[st.key] ? st.key : "full";
    var sessions = clampSessions(st.sessions || 3);
    var seq = seqFor(key, sessions);
    var dow = dowIndex(date);
    /*@v070:sched*/ /* 고정 SLOTS 대신 사용자가 실제로 운동하는 요일을 봅니다. */
    var schedDays = schedDaysOf(sched, sessions);
    var force = !!(sched && sched.force);""",
        "splits/today-sign")

    js = sub_once(
        js,
        """    var idx0 = Math.max(0, Math.round(Number(st.dayIndex) || 0)) % seq.length;
    var nextInfo = function (i) {
      var j = (i + 1) % seq.length;
      return { key: seq[j], label: LABEL[seq[j]], dayNo: dayNoOf(j) };
    };
    var map = weekMap(key, sessions, date);""",
        """    var idx0 = Math.max(0, Math.round(Number(st.dayIndex) || 0)) % seq.length;
    var nextInfo = function (i) {
      var j = (i + 1) % seq.length;
      return { key: seq[j], label: LABEL[seq[j]], dayNo: dayNoOf(j) };
    };
    var map = weekMap(key, sessions, date, schedDays, idx0);""",
        "splits/today-map")

    js = sub_once(
        js,
        """    if (week[dow] === "rest") {
      return {
        rest: true, key: "", label: "회복일", dayNo: 0,
        next: nextInfo(idx0), recovery: false,
        note: "오늘은 쉼 — 10분 걷기·가동성으로 회복합니다. 다음 훈련일은 같은 순서로 이어집니다.",
        week: map, split: key, splitName: DEFS[key].name
      };
    }""",
        """    if (schedDays.indexOf(dow) < 0 && !force) {
      var nextDow = dow;
      for (var q = 1; q <= 7; q++) {
        var dd = (dow + q) % 7;
        if (schedDays.indexOf(dd) >= 0) { nextDow = dd; break; }
      }
      var DOWL = ["월", "화", "수", "목", "금", "토", "일"];
      return {
        rest: true, key: "", label: "회복일", dayNo: 0, pullable: true,
        next: nextInfo(idx0), recovery: false,
        note: "오늘은 계획상 쉼 — 10분 걷기·가동성으로 회복합니다. 다음 훈련일(" + DOWL[nextDow] + "요일)은 Day " +
          (idx0 + 1) + " · " + LABEL[seq[idx0]] + "입니다. 오늘 하고 싶으면 [오늘 당기기]를 누르세요.",
        week: map, split: key, splitName: DEFS[key].name
      };
    }""",
        "splits/today-rest")

    # 완료 처리도 같은 스케줄을 봅니다(#047)
    js = sub_once(
        js,
        """  function complete(st, date) {
    st = st || {};
    var t = today(st, date);""",
        """  /*@v070:sched 완료 처리도 오늘과 같은 스케줄을 봐야 Day가 어긋나지 않습니다. */
  function complete(st, date, sched) {
    st = st || {};
    var t = today(st, date, sched);""",
        "splits/complete-sign")
    return js


# ============================================================
#  analysis.js — 취소 훅(#073)
# ============================================================
def patch_analysis(js):
    if "@v070:abort" in js:
        return js
    js = sub_once(
        js,
        """          var frames = [];
          var i = 0;
          function nextFrame() {
            if (i >= times.length) return resolve(frames);""",
        """          var frames = [];
          var i = 0;
          function nextFrame() {
            /*@v070:abort*/ if (hooksS.cancelled && hooksS.cancelled()) return reject(new Error("aborted"));
            if (i >= times.length) return resolve(frames);""",
        "analysis/video-abort")
    js = sub_once(
        js,
        """      list.forEach(function (file, i) {
        chain = chain.then(function () {
          return loadImage(file).then(function (o) {""",
        """      list.forEach(function (file, i) {
        chain = chain.then(function () {
          /*@v070:abort*/ if (hooksS.cancelled && hooksS.cancelled()) return Promise.reject(new Error("aborted"));
          return loadImage(file).then(function (o) {""",
        "analysis/images-abort")
    return js


# ============================================================
#  feedback.js — 개인정보 동의(#124)
# ============================================================
def patch_feedback(js):
    if "@v070:consent" in js:
        return js

    js = sub_once(
        js,
        """  function buildText(s) {
    var scan = s.scan || {};
    var rec = s.rec || {};
    var lines = [];""",
        """  /*@v070:consent*/
  /* core=true 면 후기 글만 — 키·체중·체형 비율·운동 기록은 넣지 않습니다. */
  function buildText(s, opts) {
    var core = !!(opts && opts.core);
    var scan = s.scan || {};
    var rec = s.rec || {};
    var lines = [];""",
        "feedback/build-sign")

    # 개인정보 블록 시작
    js = sub_once(
        js,
        """    if (s.fbContact) lines.push("· 연락처: " + s.fbContact);
    lines.push("");
    lines.push("· 프로필: \"""",
        """    if (s.fbContact) lines.push("· 연락처: " + s.fbContact);
    if (core) {
      /* 후기 글만 전송 — 개인정보 미동의 */
      var dc = new Date();
      lines.push("");
      lines.push("· 앱 버전 " + CFG.version + " · " + dc.getFullYear() + "-" + pad(dc.getMonth() + 1) + "-" + pad(dc.getDate()));
      return lines.join("\\n");
    }
    lines.push("");
    lines.push("· 프로필: \"""",
        "feedback/core-early-return")

    # send(): 동의 인자
    js = sub_once(
        js,
        """  function send(s, text) {
    var hook = CFG.feedback.webhookUrl;
    var fields = formFields(s, text);""",
        """  function send(s, text, consent) {
    var hook = CFG.feedback.webhookUrl;
    /*@v070:consent 동의 없으면 순수 후기 텍스트만 보냅니다. */
    var allowMeta = consent === true;
    if (!allowMeta) text = buildText(s, { core: true });
    var fields = formFields(s, text);
    var sent = { consent: allowMeta, core: !allowMeta, text: text };
    window.Feedback.lastSend = sent;""",
        "feedback/send-sign")

    js = sub_once(
        js,
        """  window.Feedback = {
    buildText: buildText,""",
        """  /* 전송 항목 미리보기(프로필·체형·운동 기록 부분만) */
  function metaText(s) {
    var full = buildText(s).split("\\n");
    var core = buildText(s, { core: true }).split("\\n");
    return full.filter(function (l) { return core.indexOf(l) < 0; }).join("\\n");
  }

  window.Feedback = {
    buildText: buildText,
    metaText: metaText,""",
        "feedback/export")
    return js


# ============================================================
#  app.js
# ============================================================
def patch_app(js):
    if "@v070:app" in js:
        return js

    # ---- 공통 상수 ----
    js = sub_once(
        js,
        """  var DAYS = ["월", "화", "수", "목", "금", "토", "일"];""",
        """  var DAYS = ["월", "화", "수", "목", "금", "토", "일"];

  /*@v070:app*/
  /* 통증 감량 '임시 동결' 저장소 — 해제하면 원래 무게로 돌아갑니다(#017). */
  var PAIN_HOLD_KEY = "fitplace.bodyscan.painhold.v1";
  var RESTORE_KEY = "fitplace.bodyscan.restored";
  /* 백업에 담는 기기 설정 키 — 새 기기 복원 시 프로필·체형·무게·교체까지 되살립니다(#093·#094). */
  var BACKUP_KEYS = [
    "fitplace.bodyscan.onboard.v2",
    "fitplace.bodyscan.loads.v1",
    "fitplace.bodyscan.swaps.v1",
    "fitplace.bodyscan.bar",
    "fitplace.bodyscan.body3d.muscle",
    "fitplace.bodyscan.tune.v1",
    "fitplace.bodyscan.gear.v1",
    "fitplace.bodyscan.injury.v1",
    "fitplace.bodyscan.superset.v1",
    "fitplace.bodyscan.routines.v1",
    "fitplace.bodyscan.endurance.v1",
    "fitplace.bodyscan.scans.v1",
    "fitplace.bodyscan.painhold.v1"
  ];""",
        "app/constants")

    # ---- 통증 동결 복원(부팅) ----
    js = sub_once(
        js,
        """  /* 저장된 사용자 무게(종목별) — 온보딩보다 오래 살아남습니다. */
  if (window.Weights && window.Weights.loadAll) S.loads = window.Weights.loadAll();""",
        """  /* 저장된 사용자 무게(종목별) — 온보딩보다 오래 살아남습니다. */
  if (window.Weights && window.Weights.loadAll) S.loads = window.Weights.loadAll();
  /*@v070:painboot 어제 통증으로 동결한 무게도 화면에 그대로 보이게 복원합니다. */
  try {
    var _ph = loadPainHold();
    Object.keys(_ph).forEach(function (n) {
      var h = _ph[n];
      if (!h) return;
      S.painBrake[n] = { site: h.site, kg: h.kg, prev: h.prev, base: h.base };
    });
  } catch (e) { /* 저장소가 없어도 화면은 동작 */ }""",
        "app/painboot")

    # ---- 시간 입력: 입력 중에는 다시 그리지 않음(#012·#013) ----
    js = sub_once(
        js,
        """  function applySessionMin(v, src, commit) {""",
        """  function applySessionMin(v, src, commit, light) {""",
        "app/applyMin-sign")
    js = sub_once(
        js,
        """    if (changed) S.record.saved = false;
    if (S.appRendered && S.goal) {
      renderQuests();
      renderToday();
      renderTitles();
      saveOnboarding();
    }""",
        """    if (changed) S.record.saved = false;
    /*@v070:light*/ /* 타이핑 중(light)에는 목록을 다시 만들지 않아 체크·포커스가 살아 있습니다. */
    if (S.appRendered && S.goal && !light) {
      renderQuests();
      renderToday();
      renderTitles();
      saveOnboarding();
    }""",
        "app/applyMin-light")
    js = sub_all(
        js,
        """function () { applySessionMin(this.value, src, false); });""",
        """function () { applySessionMin(this.value, src, false, true); });""",
        "app/time-input", 2)

    # ---- #015 0분 저장 방어 ----
    js = sub_once(
        js,
        """    var btn = $("btnSaveRecord");
    if (btn) btn.textContent = S.record.saved ? "저장됨 ✓ 다시 저장" : "오늘 기록 저장";""",
        """    var btn = $("btnSaveRecord");
    /*@v070:zero 0분·0세트는 출석이 아닙니다 — 버튼을 잠그고 이유를 보여 줍니다. */
    var zeroBlock = !(a > 0) && !setsSummary().done && !(window.Log ? Number(window.Log.summary().todaySets || 0) : 0);
    if (btn) {
      btn.textContent = S.record.saved ? "저장됨 ✓ 다시 저장" : "오늘 기록 저장";
      btn.disabled = zeroBlock;
      btn.title = zeroBlock ? "실제 0분·세트 0개는 출석으로 기록되지 않습니다" : "";
    }
    if (zeroBlock && box) {
      box.className = "notice warn";
      box.innerHTML = '<span aria-hidden="true">🛑</span><span>실제 <b>0분</b>·세트 0개는 출석으로 기록되지 않습니다 — 실제 시간을 넣거나 세트를 1개 이상 체크해 주세요.</span>';
    }""",
        "app/recordUI-zero")

    js = sub_once(
        js,
        """  function saveRecord() {
    S.record.actualMin = actualMinutes();""",
        """  function saveRecord() {
    /*@v070:zero*/
    var zeroMin = actualMinutes();
    var zeroSets = setsSummary().done + (window.Log ? Number(window.Log.summary().todaySets || 0) : 0);
    if (!(zeroMin > 0) && zeroSets <= 0) {
      updateRecordUI();
      toast("0분은 출석으로 기록하지 않습니다 — 실제 운동 시간이나 세트를 먼저 남겨 주세요.");
      return false;
    }
    S.record.actualMin = actualMinutes();""",
        "app/saveRecord-zero")

    # ---- #093·#094 백업 ----
    js = sub_once(
        js,
        """          if (window.V060) { try { o.scans = window.V060.scans.exportData(); } catch (e2) { /* 무시 */ } }
          txt = JSON.stringify(o, null, 2);""",
        """          if (window.V060) { try { o.scans = window.V060.scans.exportData(); } catch (e2) { /* 무시 */ } }
          /*@v070:backup 프로필·목표·체형 비율·무게 override·교체·바·기구 설정까지 담습니다. */
          o.schema = 3;
          o.appVersion = CFG.version;
          o.exportedAt = new Date().toISOString();
          o.settings = collectSettings();
          o.settingKeys = BACKUP_KEYS.slice();
          txt = JSON.stringify(o, null, 2);""",
        "app/backup")

    js = sub_once(
        js,
        """  function downloadBackup() {""",
        """  /*@v070:backup*/
  /*@v070:restore 복원 입력은 온보딩(새 기기)과 기록 탭에서 같은 함수를 씁니다. */
  function bindRestoreInput(input) {
    if (!input || input.dataset.v070bound === "1") return;
    input.dataset.v070bound = "1";
    input.addEventListener("change", function () { restoreFromFile(this.files && this.files[0], this); });
  }

  function restoreFromFile(f, input) {
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var r = window.Progress ? window.Progress.importText(reader.result) : { ok: false, reason: "저장소를 불러오지 못했습니다." };
      var lr = null;
      if (window.Log) {
        try { var o = JSON.parse(reader.result); if (o && o.log) lr = window.Log.importData(o.log); } catch (e) { lr = null; }
      }
      if (!r.ok) { toast(r.reason || "불러오지 못했습니다."); if (input) input.value = ""; return; }
      /*@v070:restore 프로필·체형·무게·교체 설정까지 되살리고 새 기기와 같은 상태로 다시 엽니다. */
      var os = null;
      try { os = JSON.parse(reader.result); } catch (e) { os = null; }
      var sr = restoreSettings(os);
      if (os && os.scans && window.V060) { try { window.V060.scans.importData(JSON.stringify(os.scans)); } catch (e2) { /* 무시 */ } }
      var msg = "기록 " + r.days + "일" + (r.added ? " (+" + r.added + "일)" : "");
      if (lr && lr.ok) msg += " · 세트 기록";
      if (sr.restored) msg += " · 프로필·설정 " + sr.restored + "항목";
      try { localStorage.setItem(RESTORE_KEY, JSON.stringify({ msg: msg })); } catch (e) { /* 무시 */ }
      toast(msg + " — 화면을 새로 고칩니다.");
      if (input) input.value = "";
      setTimeout(function () { try { window.location.reload(); } catch (e) { /* 무시 */ } }, 800);
    };
    reader.onerror = function () { toast("파일을 읽지 못했습니다."); if (input) input.value = ""; };
    reader.readAsText(f);
  }

  function collectSettings() {
    var out = {};
    BACKUP_KEYS.forEach(function (k) {
      try { var v = localStorage.getItem(k); if (v != null) out[k] = v; } catch (e) { /* 무시 */ }
    });
    return out;
  }

  /* 새 기기 복원 — 비어 있는 설정 키만 채우고, 이미 있는 값은 덮어쓰지 않습니다. */
  function restoreSettings(o) {
    var src = (o && o.settings && typeof o.settings === "object") ? o.settings : null;
    if (!src) {
      src = {};
      if (o && o.onboard) src["fitplace.bodyscan.onboard.v2"] = JSON.stringify(o.onboard);
    }
    var restored = 0, kept = 0;
    Object.keys(src).forEach(function (k) {
      if (BACKUP_KEYS.indexOf(k) < 0) return;
      try {
        if (localStorage.getItem(k) != null) { kept++; return; }
        localStorage.setItem(k, String(src[k]));
        restored++;
      } catch (e) { /* 무시 */ }
    });
    return { restored: restored, kept: kept };
  }

  function downloadBackup() {""",
        "app/backup-helpers")

    # ---- 복원 핸들러 → 공용 함수(#093·#094·새 기기) ----
    js = sub_once(
        js,
        """      $("restoreFile").addEventListener("change", function () {
        var f = this.files && this.files[0];
        if (!f) return;
        var input = this;
        var reader = new FileReader();
        reader.onload = function () {
          var r = window.Progress ? window.Progress.importText(reader.result) : { ok: false, reason: "저장소를 불러오지 못했습니다." };
          var lr = null;
          if (window.Log) {
            try {
              var o = JSON.parse(reader.result);
              if (o && o.log) lr = window.Log.importData(o.log);
              /*@v060:import*/
              if (o && o.scans && window.V060) { try { window.V060.scans.importData(JSON.stringify(o.scans)); } catch (e2) { /* 무시 */ } }
            } catch (e) { lr = null; }
          }
          if (r.ok) {
            var msg = "기록 " + r.days + "일을 불러왔어요" + (r.added ? " (+" + r.added + "일 추가)" : "");
            if (lr && lr.ok && !r.days) msg = "세트 기록을 복원했어요";
            else if (lr && lr.ok) msg += " · 세트 기록도 복원";
            toast(msg);
            renderAttendance();
            renderVolumeCard();
            renderVolumeLine();
            renderSplitCard();
            renderQuests(true);
            renderTitles();
            /*@v060:scanrender*/ if (window.V060) { try { window.V060.scans.render(); } catch (e2) { /* 무시 */ } }
          } else {
            toast(r.reason || "불러오지 못했습니다.");
          }
          input.value = "";
        };
        reader.onerror = function () { toast("파일을 읽지 못했습니다."); input.value = ""; };
        reader.readAsText(f);
      });""",
        """      $("restoreFile").addEventListener("change", function () { restoreFromFile(this.files && this.files[0], this); });""",
        "app/restore-handler")

    # ---- 분할: 사용자 스케줄 전달 ----
    js = sub_once(
        js,
        """  function syncSplit(date) {
    var c = splitConfig();""",
        """  /*@v070:sched 사용자가 실제로 운동하는 요일(분>0) — 고정/유동 모두 같은 저장 구조입니다. */
  function splitSchedule() {
    var days = [];
    DAYS.forEach(function (d, i) { if (Number(S.schedule[d] || 0) > 0) days.push(i); });
    return { days: days, mode: S.scheduleMode, force: !!S.pullToday };
  }

  function syncSplit(date) {
    var c = splitConfig();""",
        "app/splitSchedule")
    js = sub_once(
        js,
        """    S.splitToday = window.Splits.today(st, date || new Date());
    S.splitState = st;""",
        """    S.splitToday = window.Splits.today(st, date || new Date(), splitSchedule());
    S.splitState = st;""",
        "app/syncSplit")
    js = sub_once(
        js,
        """        var next = window.Splits.complete(st, new Date());""",
        """        var next = window.Splits.complete(st, new Date(), splitSchedule());""",
        "app/complete")
    js = sub_once(
        js,
        """        S.splitToday = window.Splits.today(next, new Date());""",
        """        S.splitToday = window.Splits.today(next, new Date(), splitSchedule());""",
        "app/today-after-complete")

    # ---- 분할 카드: 오늘 당기기 ----
    js = sub_once(
        js,
        """    if ($("splitRecovery")) {
      $("splitRecovery").hidden = !t.note || !!t.doneToday;
      $("splitRecovery").textContent = t.note || "";
    }""",
        """    if ($("splitRecovery")) {
      $("splitRecovery").hidden = !t.note || !!t.doneToday;
      /*@v070:pull 계획상 쉼인 날에도 원하면 오늘 Day를 당겨서 할 수 있습니다. */
      $("splitRecovery").innerHTML = esc(t.note || "") +
        (t.rest && t.pullable ? ' <button type="button" class="pr-apply" data-split-pull="1">오늘 당기기</button>' : "");
    }""",
        "app/splitCard-pull")

    # ---- #011 + #012 renderQuests ----
    js = sub_once(
        js,
        """    if (S.setSig && S.setSig !== planSig) {
      Object.keys(S.setMap).forEach(function (k) { if (k.indexOf("main") === 0) delete S.setMap[k]; });
      if (window.Progress) window.Progress.saveSets(S.setMap);
    }
    S.setSig = planSig;""",
        """    /*@v070:keep*/ /* 계획이 바뀌어도 체크한 세트는 '종목 이름' 기준으로 옮겨 살립니다(#012). */
    var keyNames = {};
    (S.customMain || []).forEach(function (it, i) { keyNames["main" + i] = it.name; });
    S.prevKeyNames = S.keyNames || {};
    S.keyNames = keyNames;
    if (S.setSig && S.setSig !== planSig) {
      var keepByName = {};
      Object.keys(S.setMap).forEach(function (k) {
        if (k.indexOf("main") !== 0) return;
        var nm = S.prevKeyNames[k];
        if (nm && keepByName[nm] == null) keepByName[nm] = S.setMap[k];
        delete S.setMap[k];
      });
      S.keepByName = keepByName;
      if (window.Progress) window.Progress.saveSets(S.setMap);
    }
    S.setSig = planSig;""",
        "app/keep-sig")

    js = sub_once(
        js,
        """          var prev = (window.Log && load) ? window.Log.prevExercise(d.name) : null;
          var logged = (window.Log && load) ? loggedFor(d.name) : [];
          var doneSets = logged.filter(function (x) { return x && x.done && Number(x.reps) > 0; });
          if (load) done = Math.max(done, Math.min(doneSets.length, total));
          S.setMap[key] = done;
          var pips = "";""",
        """          var prev = (window.Log && load) ? window.Log.prevExercise(d.name) : null;
          var logged = window.Log ? loggedFor(d.name) : [];
          var doneSets = logged.filter(function (x) { return x && x.done && Number(x.reps) > 0; });
          if (!done && S.keepByName && S.keepByName[d.name]) done = Math.min(S.keepByName[d.name], total);
          if (doneSets.length) done = Math.max(done, Math.min(doneSets.length, total));
          S.setMap[key] = done;
          var bwReps = (doneSets[0] && Number(doneSets[0].reps) > 0) ? Number(doneSets[0].reps) : (repTarget(d.detail) || 10);
          var bwKg = doneSets.length ? Number(doneSets[0].kg || 0) : (Number(S.bwExtra && S.bwExtra[d.name]) || 0);
          var bwVol = (doneSets.length && window.Log) ? "볼륨 " + fmtNum(window.Log.volume(doneSets)) + "kg (체중 포함)" : "세트 번호를 누르면 기록됩니다";
          var pips = "";""",
        "app/item-logged")

    js = sub_once(
        js,
        """          /*@v060:site*/ return '<li class="' + liCls + '" data-item="' + key + '" data-main="1" data-site="' + esc(d.site || "") + '" data-ex="' + esc(d.name) + '"' + wtAttrs + '>' +
            '<div class="q-top"><b>' + d.name + safeTag + '</b>' + guide + swapBtn + '</div>' +
            '<small>' + d.detail + '</small>' +
            weightRow(d, load) +
            '<div class="set-row">' +
            '<div class="set-pips" role="group" aria-label="' + esc(d.name) + ' 세트 완료">' + pips + '</div>' +
            '<span class="set-count">' + done + "/" + total + '</span>' + restBtns +
            '</div>' + painRowHTML(d) + '</li>';""",
        """          /*@v070:bwitem 맨몸도 횟수·추가 무게를 남겨 볼륨·차트·증량 제안이 0이 되지 않게 합니다(#011). */
          if (!load) return '<li class="' + liCls + '" data-item="' + key + '" data-main="1" data-site="' + esc(d.site || "") + '" data-ex="' + esc(d.name) + '" data-bw="1" data-sets="' + total + '" data-reps="' + bwReps + '">' +
            '<div class="q-top"><b>' + d.name + safeTag + '</b>' + guide + swapBtn + '</div>' +
            '<small>' + d.detail + '</small>' +
            '<div class="set-row">' +
            '<div class="set-pips" role="group" aria-label="' + esc(d.name) + ' 세트 완료">' + pips + '</div>' +
            '<span class="set-count">' + done + "/" + total + '</span>' + restBtns +
            '</div>' +
            '<div class="bw-row">' +
            '<label class="bw-cell">횟수 <input type="number" inputmode="numeric" min="1" max="99" step="1" value="' + bwReps + '" data-bw-reps="1" aria-label="' + esc(d.name) + ' 세트당 횟수"></label>' +
            '<label class="bw-cell">추가 무게 <input type="number" inputmode="decimal" min="0" max="60" step="0.5" value="' + kgNum(bwKg) + '" data-bw-kg="1" aria-label="' + esc(d.name) + ' 추가 무게(kg)"><span>kg</span></label>' +
            '</div>' +
            '<div class="set-meta"><span data-vol="1">' + bwVol + '</span></div>' +
            painRowHTML(d) + '</li>';
          /*@v060:site*/ return '<li class="' + liCls + '" data-item="' + key + '" data-main="1" data-site="' + esc(d.site || "") + '" data-ex="' + esc(d.name) + '"' + wtAttrs + '>' +
            '<div class="q-top"><b>' + d.name + safeTag + '</b>' + guide + swapBtn + '</div>' +
            '<small>' + d.detail + '</small>' +
            weightRow(d, load) +
            '<div class="set-row">' +
            '<div class="set-pips" role="group" aria-label="' + esc(d.name) + ' 세트 완료">' + pips + '</div>' +
            '<span class="set-count">' + done + "/" + total + '</span>' + restBtns +
            '</div>' + painRowHTML(d) + '</li>';""",
        "app/bw-item")

    js = sub_once(
        js,
        """    }).join("");

    var boxes = qsa("#dailyList input[type=checkbox]");""",
        """    }).join("");

    /*@v070:keep 한 번 옮겨 담은 값은 화면에 반영됐으니 비웁니다(해제한 체크가 되살아나지 않게). */
    S.keepByName = null;

    var boxes = qsa("#dailyList input[type=checkbox]");""",
        "app/keep-clear")

    # ---- #011 setPip: 맨몸 세트 저장 ----
    js = sub_once(
        js,
        """  function setPip(key, k) {
    var total = S.setTotals[key] || 0;
    if (!total) return;
    var cur = Math.min(Number(S.setMap[key] || 0), total);
    var next = (k === cur) ? k - 1 : k;
    next = Math.max(0, Math.min(next, total));
    if (next > 0) S.setMap[key] = next; else delete S.setMap[key];
    if (window.Progress) window.Progress.saveSets(S.setMap);
    var li = $("dailyList").querySelector('[data-item="' + key + '"]');
    if (li) {""",
        """  /*@v070:bw*/
  /* 맨몸 항목의 횟수·추가 무게를 읽습니다. */
  function bwInputs(li) {
    var r = li ? li.querySelector("[data-bw-reps]") : null;
    var k = li ? li.querySelector("[data-bw-kg]") : null;
    return {
      reps: r ? clamp(Math.round(Number(r.value) || 0), 1, 99) : 10,
      kg: k ? Math.max(0, Number(k.value) || 0) : 0
    };
  }

  /* 맨몸 세트 1개를 Log에 남깁니다 — 볼륨은 (체중 + 추가 무게) × 횟수. */
  function logBwSet(li, idx, done) {
    if (!window.Log || !li || !li.dataset.ex) return;
    var v = bwInputs(li);
    window.Log.setSet(li.dataset.ex, idx, {
      kg: v.kg, reps: v.reps, bodyweight: true, bw: Number(S.weight) || 0,
      done: done !== false,
      targetReps: Number(li.dataset.reps || v.reps) || v.reps,
      plannedSets: Number(li.dataset.sets || S.setTotals[li.dataset.item] || 0)
    });
    if (v.kg > 0) {
      if (!S.bwExtra) S.bwExtra = {};
      S.bwExtra[li.dataset.ex] = v.kg;
    }
  }

  function setPip(key, k) {
    var total = S.setTotals[key] || 0;
    if (!total) return;
    var cur = Math.min(Number(S.setMap[key] || 0), total);
    var next = (k === cur) ? k - 1 : k;
    next = Math.max(0, Math.min(next, total));
    if (next > 0) S.setMap[key] = next; else delete S.setMap[key];
    if (window.Progress) window.Progress.saveSets(S.setMap);
    var li = $("dailyList").querySelector('[data-item="' + key + '"]');
    /*@v070:bwlog 맨몸 세트도 누른 만큼 Log에 저장합니다(성장 차트·히트맵·증량 제안). */
    if (li && li.dataset.bw === "1") {
      var b;
      if (next > cur) { for (b = cur; b < next; b++) logBwSet(li, b, true); }
      else if (next < cur) { for (b = next; b < cur; b++) logBwSet(li, b, false); }
      var vol = li.querySelector("[data-vol]");
      var ds = window.Log ? window.Log.setsFor(li.dataset.ex).filter(function (x) { return x && x.done && Number(x.reps) > 0; }) : [];
      if (vol) vol.textContent = ds.length ? "볼륨 " + fmtNum(window.Log.volume(ds)) + "kg (체중 포함)" : "세트 번호를 누르면 기록됩니다";
      if (ds.length) {
        if (li.querySelector("[data-bw-reps]")) li.querySelector("[data-bw-reps]").value = ds[0].reps;
        if (li.querySelector("[data-bw-kg]")) li.querySelector("[data-bw-kg]").value = kgNum(ds[0].kg || 0);
      }
    }
    if (li) {""",
        "app/setPip")

    # ---- #011 맨몸 입력 변경 반영 ----
    js = sub_once(
        js,
        """    list.addEventListener("change", function (e) {
      var inp = e.target.closest("[data-sl-kgin], [data-sl-reps], [data-sl-rir]");
      if (!inp) return;
      var li = inp.closest("[data-item]");
      var row = inp.closest(".sl-row");
      saveSetLog(li, row ? Number(row.dataset.sl) : 0, null);
      updateSetPreview(li);
    });
  }""",
        """    list.addEventListener("change", function (e) {
      var inp = e.target.closest("[data-sl-kgin], [data-sl-reps], [data-sl-rir]");
      if (!inp) return;
      var li = inp.closest("[data-item]");
      var row = inp.closest(".sl-row");
      saveSetLog(li, row ? Number(row.dataset.sl) : 0, null);
      updateSetPreview(li);
    });
    /*@v070:bwinput 맨몸 항목의 횟수·추가 무게를 바꾸면 이미 기록한 세트에도 반영합니다. */
    list.addEventListener("change", function (e) {
      var inp = e.target.closest("[data-bw-reps], [data-bw-kg]");
      if (!inp) return;
      var li = inp.closest("[data-item]");
      if (!li || li.dataset.bw !== "1") return;
      var n = Math.min(Number(S.setMap[li.dataset.item] || 0), Number(S.setTotals[li.dataset.item] || 0));
      for (var i = 0; i < n; i++) logBwSet(li, i, true);
      var ds = (window.Log ? window.Log.setsFor(li.dataset.ex) : []).filter(function (x) { return x && x.done && Number(x.reps) > 0; });
      var vol = li.querySelector("[data-vol]");
      if (vol) vol.textContent = ds.length ? "볼륨 " + fmtNum(window.Log.volume(ds)) + "kg (체중 포함)" : "세트 번호를 누르면 기록됩니다";
      renderVolumeLine();
      updateRecordUI();
    });
  }""",
        "app/bw-input")

    # ---- #017 통증 임시 동결 ----
    js = sub_once(
        js,
        """  function applyPainBrake(li, site) {
    if (!li || !li.dataset.ex) return;
    var name = li.dataset.ex;
    var base = Number(li.dataset.wtKg) || 0;
    var kind = li.dataset.wtKind || "machine";
    var alt = RECOVERY[site] || RECOVERY.shoulder;
    var newKg = base > 0 ? Math.max(window.Weights.minOf(kind), Math.round(base * 0.75 * 2) / 2) : 0;
    if (base > 0) {
      window.Weights.setOverride(name, newKg);
      S.loads = window.Weights.loadAll();
    }
    S.painBrake[name] = { site: site, kg: newKg, alt: alt };""",
        """  /*@v070:pain 통증 동결 저장소 — 영구 무게 변경과 분리합니다. */
  function loadPainHold() {
    try {
      var d = JSON.parse(localStorage.getItem(PAIN_HOLD_KEY) || "{}");
      return (d && typeof d === "object") ? d : {};
    } catch (e) { return {}; }
  }

  function savePainHold(map) {
    try { localStorage.setItem(PAIN_HOLD_KEY, JSON.stringify(map || {})); } catch (e) { /* 무시 */ }
  }

  function applyPainBrake(li, site) {
    if (!li || !li.dataset.ex) return;
    var name = li.dataset.ex;
    var base = Number(li.dataset.wtKg) || 0;
    var kind = li.dataset.wtKind || "machine";
    var alt = RECOVERY[site] || RECOVERY.shoulder;
    var newKg = base > 0 ? Math.max(window.Weights.minOf(kind), Math.round(base * 0.75 * 2) / 2) : 0;
    /*@v070:pain 감량 전 무게를 남겨 두었다가 해제할 때 그대로 되돌립니다. */
    var hold = loadPainHold();
    var prevKg = (hold[name] && hold[name].prev !== undefined) ? hold[name].prev : ((S.loads && S.loads[name] != null) ? S.loads[name] : null);
    if (base > 0) {
      window.Weights.setOverride(name, newKg);
      S.loads = window.Weights.loadAll();
    }
    hold[name] = { site: site, kg: newKg, prev: prevKg, base: base, at: new Date().toISOString() };
    savePainHold(hold);
    S.painBrake[name] = { site: site, kg: newKg, alt: alt, prev: prevKg, base: base };""",
        "app/pain-apply")

    js = sub_once(
        js,
        """      var pc = e.target.closest("[data-pain-clear]");
      if (pc) {
        e.preventDefault(); e.stopPropagation();
        var li3 = pc.closest("[data-item]");
        if (li3 && li3.dataset.ex) delete S.painBrake[li3.dataset.ex];
        if (window.Log && li3) window.Log.clearPain(li3.dataset.ex);
        renderQuests(true);
        renderToday();
        toast("통증 표시를 해제했습니다. 통증이 계속되면 그 부위 운동은 멈추고 의료기관 상담을 권합니다.");
        return;
      }""",
        """      var pc = e.target.closest("[data-pain-clear]");
      if (pc) {
        e.preventDefault(); e.stopPropagation();
        var li3 = pc.closest("[data-item]");
        var h3 = clearPainBrake(li3);
        renderQuests(true);
        renderToday();
        renderFbEffect();
        toast(h3 && h3.prev != null
          ? "통증 표시를 해제하고 무게를 원래 " + window.Weights.fmtNum(h3.prev) + "kg로 되돌렸습니다."
          : "통증 표시를 해제했습니다. 통증이 계속되면 그 부위 운동은 멈추고 의료기관 상담을 권합니다.");
        return;
      }""",
        "app/pain-clear")

    js = sub_once(
        js,
        """  function bindSetLogUI() {""",
        """  /*@v070:painrestore 통증 해제 — 동결 전 무게로 복구합니다(#017). */
  function clearPainBrake(li) {
    if (!li || !li.dataset.ex) return null;
    var name = li.dataset.ex;
    var hold = loadPainHold();
    var h = hold[name] || S.painBrake[name] || null;
    if (h && window.Weights) {
      if (h.prev == null || !isFinite(Number(h.prev))) window.Weights.clearOverride(name);
      else window.Weights.setOverride(name, Number(h.prev));
      S.loads = window.Weights.loadAll();
    }
    if (hold[name]) { delete hold[name]; savePainHold(hold); }
    delete S.painBrake[name];
    if (window.Log) window.Log.clearPain(name);
    return h;
  }

  function bindSetLogUI() {""",
        "app/pain-clearfn")

    # ---- #073 분석 취소·정지 감지 ----
    js = sub_once(
        js,
        """  function runScan(mode) {
    S.scanRun = true;
    resetScanUI();
    var p = profile();""",
        """  /*@v070:scan*/
  /* 진행 표시가 stallMs 동안 멈추면 안내하고, timeoutMs를 넘으면 자동으로 멈춥니다. */
  function scanTouch() { S.scanTouchedAt = Date.now(); }

  function stopScanWatch() {
    if (S.scanWatch) { clearInterval(S.scanWatch); S.scanWatch = null; }
  }

  function startScanWatch(token) {
    stopScanWatch();
    scanTouch();
    S.scanStartedAt = Date.now();
    var stallMs = Number(CFG.analysis && CFG.analysis.stallMs) || 20000;
    var limitMs = Number(CFG.analysis && CFG.analysis.timeoutMs) || 120000;
    S.scanWatch = setInterval(function () {
      if (token !== S.scanToken || !S.scanBusy) { stopScanWatch(); return; }
      var now = Date.now();
      if (!S.scanStalled && now - (S.scanTouchedAt || now) >= stallMs) {
        S.scanStalled = true;
        if ($("scanStall")) $("scanStall").hidden = false;
        if ($("scanStallText")) $("scanStallText").textContent = "응답이 " + Math.round(stallMs / 1000) + "초 넘게 없습니다. 분석이 멈춘 상태일 수 있습니다 — [분석 취소]로 멈추고 다시 시도해 주세요.";
      }
      if (now - S.scanStartedAt >= limitMs) cancelScan("분석이 " + Math.round(limitMs / 1000) + "초를 넘어 자동으로 멈췄습니다. 다시 시도해 주세요.");
    }, 800);
  }

  function cancelScan(reason) {
    S.scanCancelled = true;
    S.scanToken = (S.scanToken || 0) + 1;
    S.scanBusy = false;
    S.scanRun = false;
    S.scanStalled = false;
    stopScanWatch();
    if ($("btnScanCancel")) $("btnScanCancel").hidden = true;
    if ($("scanStall")) $("scanStall").hidden = true;
    setScanProgress(0, "분석을 취소했습니다", "다시 시도하거나 '지금 내 체형' 그림으로 진행할 수 있습니다.");
    goOnb(2);
    toast(reason || "분석을 취소했습니다. 다시 시작할 수 있습니다.");
  }

  function runScan(mode) {
    S.scanRun = true;
    S.scanCancelled = false;
    S.scanStalled = false;
    S.scanToken = (S.scanToken || 0) + 1;
    var token = S.scanToken;
    resetScanUI();
    if ($("btnScanCancel")) $("btnScanCancel").hidden = false;
    if ($("scanStall")) $("scanStall").hidden = true;
    startScanWatch(token);
    var p = profile();""",
        "app/runScan-head")

    js = sub_once(
        js,
        """      var t0 = Date.now();
      var iv = setInterval(function () {
        var k = clamp((Date.now() - t0) / 1100, 0, 1);""",
        """      var t0 = Date.now();
      var iv = setInterval(function () {
        if (token !== S.scanToken) { clearInterval(iv); return; }
        scanTouch();
        var k = clamp((Date.now() - t0) / 1100, 0, 1);""",
        "app/demo-tick")
    js = sub_once(
        js,
        """      setTimeout(function () {
        clearInterval(iv);
        setScanProgress(100, "분석 완료", "샘플 결과입니다.");
        finishScan(window.Analysis.demo(p));
      }, 1200);""",
        """      setTimeout(function () {
        clearInterval(iv);
        if (token !== S.scanToken) return;
        setScanProgress(100, "분석 완료", "샘플 결과입니다.");
        finishScan(window.Analysis.demo(p));
      }, 1200);""",
        "app/demo-done")

    js = sub_once(
        js,
        """    var isVideo = mode === "video";
    var hooks = {
      onStage: function (name) { setScanProgress(12, "포즈 엔진 준비", name + " 중…"); },
      onFrame: function (frac, count) {
        var pct = 26 + frac * 58;""",
        """    var isVideo = mode === "video";
    var hooks = {
      onStage: function (name) { scanTouch(); setScanProgress(12, "포즈 엔진 준비", name + " 중…"); },
      onFrame: function (frac, count) {
        scanTouch();
        var pct = 26 + frac * 58;""",
        "app/hooks")
    js = sub_once(
        js,
        """          isVideo ? "영상에서 5각도를 찾는 중입니다." : "사진에서 각도를 찾는 중입니다.");
      }
    };""",
        """          isVideo ? "영상에서 5각도를 찾는 중입니다." : "사진에서 각도를 찾는 중입니다.");
      },
      /*@v070:abort 취소를 누르면 분석 루프가 다음 프레임에서 멈춥니다. */
      cancelled: function () { return !!S.scanCancelled || token !== S.scanToken; }
    };""",
        "app/hooks-cancel")

    js = sub_once(
        js,
        """    runner.then(function (res) {
      setScanProgress(100, "5각도 선별 완료", "비율과 신뢰도를 정리했습니다.");
      finishScan(res);
    }).catch(function (err) {
      var fb = window.Analysis.fallback(p, (err && err.message) || "unknown");""",
        """    runner.then(function (res) {
      if (token !== S.scanToken) return;
      setScanProgress(100, "5각도 선별 완료", "비율과 신뢰도를 정리했습니다.");
      finishScan(res);
    }).catch(function (err) {
      if (token !== S.scanToken || (err && err.message === "aborted")) return;
      var fb = window.Analysis.fallback(p, (err && err.message) || "unknown");""",
        "app/runner")

    js = sub_once(
        js,
        """  function finishScan(res, failed) {
    S.scan = res;""",
        """  function finishScan(res, failed) {
    if (S.scanCancelled) return;
    stopScanWatch();
    if ($("btnScanCancel")) $("btnScanCancel").hidden = true;
    if ($("scanStall")) $("scanStall").hidden = true;
    S.scan = res;""",
        "app/finishScan")

    js = sub_once(
        js,
        """      toast("먼저 지금 내 모습과 비슷한 그림을 하나 골라 주세요.");
    });
  }

  function onEnterStep2() {""",
        """      toast("먼저 지금 내 모습과 비슷한 그림을 하나 골라 주세요.");
    });

    /*@v070:cancel 분석 중 언제든 취소할 수 있게 합니다(무한 대기 방지). */
    if ($("btnScanCancel")) $("btnScanCancel").addEventListener("click", function () { cancelScan(""); });
  }

  function onEnterStep2() {""",
        "app/cancel-bind")

    # ---- #124 후기 동의 ----
    js = sub_once(
        js,
        """      if (window.Feedback.hasSink()) $("btnSend").hidden = false;
      $("btnSend").addEventListener("click", function () {
        if (!S.rating) { toast("별점을 먼저 골라 주세요 — 보내는 양식의 첫 문항입니다."); return; }
        var text = window.Feedback.buildText(snapshot());
        window.Feedback.send(snapshot(), text).then(function (r) {
          if (r.ok) toast("전송했습니다. 감사합니다!");
          else toast("보낼 곳이 설정되지 않았습니다. 복사해서 보내 주세요.");
        }).catch(function () { toast("전송에 실패했습니다. 복사해서 보내 주세요."); });
      });""",
        """      if (window.Feedback.hasSink()) $("btnSend").hidden = false;
      /*@v070:consent 개인정보(키·체중·체형·운동 기록)는 동의 체크(기본 해제) 때만 함께 보냅니다. */
      if ($("fbMetaConsent")) $("fbMetaConsent").addEventListener("change", renderFbMeta);
      $("btnSend").addEventListener("click", function () {
        if (!S.rating) { toast("별점을 먼저 골라 주세요 — 보내는 양식의 첫 문항입니다."); return; }
        var consent = !!($("fbMetaConsent") && $("fbMetaConsent").checked);
        var text = window.Feedback.buildText(snapshot(), { core: !consent });
        window.Feedback.send(snapshot(), text, consent).then(function (r) {
          if (r && r.ok) toast(consent ? "전송했습니다 — 후기와 동의한 항목을 보냈습니다. 감사합니다!" : "전송했습니다 — 후기 글만 보냈습니다(개인정보 미동의). 감사합니다!");
          else toast("보낼 곳이 설정되지 않았습니다. 복사해서 보내 주세요.");
        }).catch(function () { toast("전송에 실패했습니다. 복사해서 보내 주세요."); });
      });""",
        "app/send-consent")

    js = sub_once(
        js,
        """  function updatePreview() {
    if (!$("fbPreview")) return;
    $("fbPreview").textContent = window.Feedback.buildText(snapshot());
  }""",
        """  function renderFbMeta() {
    if ($("fbMetaPreview") && window.Feedback && window.Feedback.metaText) {
      $("fbMetaPreview").textContent = window.Feedback.metaText(snapshot());
    }
  }

  function updatePreview() {
    if (!$("fbPreview")) return;
    $("fbPreview").textContent = window.Feedback.buildText(snapshot());
    /*@v070:meta*/ renderFbMeta();
  }""",
        "app/preview")

    # ---- 분할 '오늘 당기기' + 복원 안내 ----
    js = sub_once(
        js,
        """      $("btnBackup").addEventListener("click", downloadBackup);""",
        """      /*@v070:pull 계획상 쉼인 날 '오늘 당기기' */
      if ($("splitCardToday")) $("splitCardToday").addEventListener("click", function (e) {
        if (!e.target.closest("[data-split-pull]")) return;
        e.preventDefault();
        e.stopPropagation();
        S.pullToday = true;
        S.splitToday = null;
        syncSplit();
        renderSplitCard();
        renderQuests();
        renderToday();
        toast("오늘 " + (S.splitToday && !S.splitToday.rest ? "Day " + S.splitToday.dayNo + " · " + S.splitToday.label : "훈련") + "을 당겨서 시작합니다.");
      });
      $("btnBackup").addEventListener("click", downloadBackup);""",
        "app/pull-bind")

    js = sub_once(
        js,
        """    if (window.Progress) S.setMap = window.Progress.setsToday();""",
        """    if (window.Progress) S.setMap = window.Progress.setsToday();
    /*@v070:restore 복원 직후 새로고침했으면 결과를 한 번 알려 줍니다. */
    try {
      var _rst = JSON.parse(localStorage.getItem(RESTORE_KEY) || "null");
      if (_rst && _rst.msg) {
        localStorage.removeItem(RESTORE_KEY);
        toast("복원 완료 — " + _rst.msg);
      }
    } catch (e) { /* 무시 */ }""",
        "app/restore-toast")

    # 새 기기 복원 입력(온보딩·기록 탭 공용)
    js = sub_once(
        js,
        """  function init() {
    /*@v040:initswap*/
    bindSwapUI();""",
        """  function init() {
    /*@v040:initswap*/
    bindSwapUI();
    /*@v070:restore 새 기기에서도 온보딩에서 바로 복원할 수 있게 연결합니다. */
    bindRestoreInput($("restoreFile"));
    if ($("btnRestoreOnb")) $("btnRestoreOnb").addEventListener("click", function () { $("restoreFile").click(); });""",
        "app/restore-bind")
    return js



def _preview_version():
    """preview/constants.js 의 앱 버전 — 이미 새 버전이면 구 패치를 덮어쓰지 않기 위한 가드."""
    p = os.path.join(ROOT, "preview", "constants.js")
    if not os.path.exists(p):
        return (0,)
    with open(p, encoding="utf-8") as f:
        m = re.search(r'var\s+VERSION\s*=\s*"([0-9.]+)"', f.read())
    return tuple(int(x) for x in m.group(1).split(".")) if m else (0,)

def main():
    # v0.7.1 부터는 preview/ 가 정본입니다 — 구 버전 패치를 다시 덮어쓰지 않습니다.
    if _preview_version() >= (0, 7, 1):
        print("· preview/ 는 이미 v%s — 이 패치는 구 버전용이라 건너뜁니다." % ".".join(str(x) for x in _preview_version()))
        return 0
    for f in NEW_FILES:
        if not os.path.exists(os.path.join(PRE, f)):
            ERRORS.append("preview/ 에 새 파일이 없습니다: " + f)
    if ERRORS:
        for e in ERRORS:
            print("  ✗ " + e)
        return 1

    jobs = [
        ("index.html", patch_index),
        ("config.js", patch_config),
        ("sw.js", patch_sw),
        ("log.js", patch_log),
        ("weights.js", patch_weights),
        ("splits.js", patch_splits),
        ("analysis.js", patch_analysis),
        ("feedback.js", patch_feedback),
        ("app.js", patch_app),
    ]
    for name, fn in jobs:
        p = os.path.join(PRE, name)
        src = read(p)
        out = fn(src)
        if out != src:
            write(p, out)
            print("  ✓ 패치 " + name)
        else:
            print("  · 그대로 " + name)

    if ERRORS:
        for e in ERRORS:
            print("  ✗ " + e)
        return 1
    print("v0.7.0 패치 적용 완료")
    return 0


if __name__ == "__main__":
    sys.exit(main())
