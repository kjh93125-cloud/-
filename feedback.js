/* ============================================================
   베타 후기 — 정형화된 텍스트 생성 · 복사 · 카톡 공유 · 웹훅 전송
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.APP_CONFIG;

  var INTENT = { yes: "쓸 것 같아요", maybe: "모르겠어요", no: "안 쓸 것 같아요" };
  var MODE = {
    video: "영상 분석",
    photos: "사진 분석",
    demo: "샘플 데모",
    skip: "촬영 없이(자기 기록)",
    fallback: "간이 모드"
  };
  var SELF = { lean: "마른 편", normal: "보통", fat: "체지방 감량이 먼저", muscle: "근육·볼륨을 키우고 싶음" };
  var PERF = { up: "늘었음", same: "그대로", down: "줄었음" };
  var COND = { good: "좋음", ok: "보통", bad: "무거움" };

  function stars(n) {
    var s = "";
    for (var i = 1; i <= 5; i++) s += i <= n ? "★" : "☆";
    return s + " (" + n + "/5)";
  }

  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  function sportText(s) {
    var list = s.sports && s.sports.length ? s.sports : (s.sport && s.sport !== "none" ? [s.sport] : []);
    if (!list.length) return "없음";
    var nm = function (k) { return window.MultiSport ? window.MultiSport.label(k) : (window.Recommend ? Recommend.SPORT_NAME[k] : k); };
    if (list.length === 1) return nm(list[0]);
    var main = s.sportMain || list[0];
    return "1순위 " + nm(main) + " + " + list.filter(function (k) { return k !== main; }).map(nm).join("·");
  }

  function buildText(s) {
    var scan = s.scan || {};
    var rec = s.rec || {};
    var lines = [];
    lines.push("[체형스캔 BETA 후기]");
    lines.push("· 만족도: " + (s.rating ? stars(s.rating) : "미입력"));
    lines.push("· 쓸 의향: " + (INTENT[s.intent] || "미입력"));
    lines.push("· 좋았던 점: " + (s.fbGood || "—"));
    lines.push("· 불편한 점: " + (s.fbBad || "—"));
    if (s.fbName) lines.push("· 이름: " + s.fbName);
    if (s.fbContact) lines.push("· 연락처: " + s.fbContact);
    lines.push("");
    lines.push("· 프로필: " + (s.gender === "female" ? "여성" : "남성") + " · " + s.height + "cm · " + s.weight + "kg"
      + " · 주종목 " + sportText(s)
      + " · 주 " + s.sessions + "회 · 1회 " + (s.sessionMin || 40) + "분"
      + " · " + (window.Quests ? Quests.LEVEL_LABEL[s.level] : s.level)
      + " · " + (window.Quests ? s.envs.map(function (e) { return Quests.ENV_LABEL[e]; }).join("+") : s.envs.join("+")));
    if (s.sports && s.sports.length > 1 && window.MultiSport) {
      var sp = s.sports.slice();
      if (sp.indexOf(s.sportMain) > 0) { sp.splice(sp.indexOf(s.sportMain), 1); sp.unshift(s.sportMain); }
      if (s.multiSolution === "focus2") sp = sp.slice(0, 2);
      lines.push("· 병행 종목: " + window.MultiSport.splitLine(s.sessions, sp, s.sportMain));
    }
    if (scan.mode === "skip") lines.push("· 자기 상태: " + (SELF[s.selfState] || s.selfState));
    lines.push("· 진행 방식: " + (MODE[scan.mode] || scan.mode || "—")
      + (scan.gate ? " (5각도 " + scan.gate.passed + "/5)" : "")
      + (scan.reliability ? " · 신뢰도 " + scan.reliability : ""));
    if (scan.metrics) {
      var m = scan.metrics;
      lines.push("· 기록: SWR " + (m.swr || 0).toFixed(2)
        + " · 어깨/골반 " + (m.shoulderHip || 0).toFixed(2)
        + " · 하체 비율 " + (m.legRatio || 0).toFixed(2));
    }
    if (rec.primary) lines.push("· 추천 1순위: " + rec.primary.code + ". " + rec.primary.name);
    if (s.goal) lines.push("· 내가 고른 목표: " + s.goal.code + ". " + s.goal.name);

    if (s.plan) {
      var pb = (window.Quests && Quests.planBreak) ? Quests.planBreak(s.plan) : "";
      if (!pb) {
        var pp = ["체온 " + s.plan.warm, "가동성 " + s.plan.mob];
        if (s.plan.warmSet > 0) pp.push("웜업 " + s.plan.warmSet);
        pp.push("본운동 " + s.plan.main, "쿨다운 " + s.plan.cool);
        pb = pp.join(" + ") + " = " + s.plan.total + "분";
      }
      lines.push("· 오늘 루틴 시간: " + (s.plan.micro ? "마이크로 " : "") + pb + " (입력 " + s.plan.target + "분)");
    }
    if (s.dup) lines.push("· DUP: 고중량일 · 저중량 고반복일 교차");
    if (s.multiSolution && s.multiSolution !== "auto") {
      var solName = { biweekly: "격주 순환(1·3주/2·4주)", focus2: "2종목 집중", time: "하루 +10분" }[s.multiSolution] || s.multiSolution;
      lines.push("· 다중 종목 해법: " + solName);
    }
    if (s.record && s.record.actualMin != null) {
      var dd = s.record.actualMin - s.record.targetMin;
      lines.push("· 실제 운동 시간: " + s.record.actualMin + "분 (계획 " + s.record.targetMin + "분 · " +
        (dd === 0 ? "계획대로" : dd > 0 ? "+" + dd + "분 더 함" : Math.abs(dd) + "분 짧게 함") + ")" +
        (s.record.saved ? " · 저장됨" : ""));
    }

    if (s.custom && s.custom.rows && s.custom.rows.length) {
      var rs = s.custom.rows.filter(function (r) { return (r.name || "").trim(); })
        .map(function (r) { return r.name + " " + (r.sets || ""); }).filter(function (x) { return x.trim(); });
      if (rs.length) lines.push("· 내 루틴: " + rs.join(" / "));
      if (s.custom.mode === "autonomous") lines.push("· 루틴 존중 모드(상급): 추천과 달라도 수정 없이 수행 결과만 저장");
      if (s.custom.review) {
        var warns = s.custom.review.filter(function (r) { return r.lv !== "ok"; });
        lines.push((s.custom.mode === "autonomous" ? "· 코치 점검(부상·과부하): " : "· 코치 검토 보완점: ") + warns.length + "건" + (warns.length ? " — " + warns.slice(0, 3).map(function (r) { return r.text; }).join(" / ") : ""));
      }
      if (s.custom.done) {
        lines.push("· 내 루틴 수행 기록: 수행능력 " + (PERF[s.custom.perf] || "—") + " · 컨디션 " + (COND[s.custom.cond] || "—")
          + (s.custom.note ? " · " + s.custom.note : ""));
      }
    }
    var d = new Date();
    lines.push("");
    lines.push("· 앱 버전 " + CFG.version + " · " + d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate())
      + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()));
    return lines.join("\n");
  }

  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch (e) { /* ignore */ }
    document.body.removeChild(ta);
  }

  function share(text) {
    if (navigator.share) {
      return navigator.share({ title: "체형스캔 BETA 후기", text: text })
        .then(function () { return { shared: true }; })
        .catch(function (e) {
          if (e && e.name === "AbortError") return { shared: false, cancelled: true };
          return copy(text).then(function () { return { shared: false, copied: true }; });
        });
    }
    return copy(text).then(function () { return { shared: false, copied: true }; });
  }

  function formUrl(s, text) {
    var f = CFG.feedback.googleForm;
    if (!f || !f.actionUrl) return "";
    var q = [];
    function add(k, v) { if (f.fields[k] && v) q.push(encodeURIComponent(f.fields[k]) + "=" + encodeURIComponent(v)); }
    add("rating", String(s.rating || ""));
    add("liked", s.fbGood || "");
    add("pain", s.fbBad || "");
    add("wouldUse", INTENT[s.intent] || "");
    add("name", s.fbName || "");
    add("contact", s.fbContact || "");
    add("meta", text);
    return f.actionUrl + (f.actionUrl.indexOf("?") >= 0 ? "&" : "?") + q.join("&");
  }

  function send(s, text) {
    var hook = CFG.feedback.webhookUrl;
    var url = formUrl(s, text);
    if (hook) {
      return fetch(hook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          app: CFG.appName,
          version: CFG.version,
          rating: s.rating,
          intent: s.intent,
          liked: s.fbGood,
          pain: s.fbBad,
          name: s.fbName,
          contact: s.fbContact,
          mode: s.scan && s.scan.mode,
          goal: s.goal && s.goal.name,
          text: text,
          sentAt: new Date().toISOString()
        })
      }).then(function (r) {
        if (!r.ok) throw new Error("http_" + r.status);
        return { ok: true };
      });
    }
    if (url) { window.open(url, "_blank"); return Promise.resolve({ ok: true, form: true }); }
    return Promise.resolve({ ok: false });
  }

  window.Feedback = {
    buildText: buildText,
    copy: copy,
    share: share,
    send: send,
    hasSink: function () { return !!(CFG.feedback.webhookUrl || (CFG.feedback.googleForm && CFG.feedback.googleForm.actionUrl)); },
    INTENT: INTENT
  };
})();
