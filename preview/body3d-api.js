/* ============================================================
   3D 모듈 로더 — v0.4.0
   · app.js는 일반 스크립트라 ES 모듈을 직접 import할 수 없습니다.
     이 파일이 window.Body3D / window.Anim3D 를 만들어 주고,
     실제 모듈(body3d.js · anim3d.js)은 처음 필요할 때만 동적 import 합니다(지연 로드).
   · WebGL 미지원·로드 실패 시 status가 'failed'가 되고, 호출측은 기존 SVG를 유지합니다.
   ============================================================ */
(function () {
  "use strict";

  var viewer = null, mounting = null, status = "idle", lastCompare = null, lastGender = null;
  var anim = null, animMounting = null;
  var solo = null, soloMounting = null, soloFailed = false;   // 플레이어 전용(세션당 1개)
  var lostOnce = false;   // WebGL 컨텍스트를 잃으면 다시 시도하지 않고 2D로 남깁니다

  /* 모듈도 앱과 같은 캐시버스팅 쿼리를 붙여 불러옵니다(?v=0.4.0 등).
     이렇게 해야 새 버전을 올렸을 때 브라우저가 옛 모듈을 쓰지 않습니다. */
  var SELF = (document.currentScript && document.currentScript.src) || location.href;
  var QS = SELF.indexOf("?") >= 0 ? SELF.slice(SELF.indexOf("?")) : "";
  function modUrl(name) {
    try { return new URL(name + QS, SELF).href; } catch (e) { return name + QS; }
  }

  function note(el, msg, cls) {
    if (!el) return;
    var box = el.querySelector(".b3d-note");
    if (!box) {
      box = document.createElement("p");
      box.className = "b3d-note tiny";
      el.appendChild(box);
    }
    box.textContent = msg;
    box.hidden = !msg;
    if (cls) box.classList.add(cls);
  }

  /* 키 이름은 constants.js/state.js 한 곳에서만 정합니다(W1). */
  var MUSCLE_KEY = (window.Store ? window.Store.key("MUSCLE") : "fitplace.bodyscan.body3d.muscle");

  function savedMuscle() {
    var v = parseFloat(window.Store ? window.Store.get("MUSCLE") : "0.35");
    return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.35;
  }
  function saveMuscle(v) {
    if (window.Store) window.Store.set("MUSCLE", String(v));
  }

  window.Body3D = {
    status: function () { return status; },
    mount: function (el, opts) {
      if (!el) return Promise.resolve(null);
      if (lostOnce) return Promise.resolve(null);   // 손실 뒤에는 2D 그림만 씁니다
      if (viewer) { if (lastCompare) viewer.setCompare(lastCompare.now, lastCompare.goal); return Promise.resolve(viewer); }
      if (mounting) return mounting;
      status = "loading";
      note(el, "3D 체형을 불러오는 중…");
      mounting = import(modUrl("body3d.js")).then(function (mod) {
        return mod.createViewer(el, Object.assign({
          gender: lastGender || "male",
          params: lastCompare && lastCompare.now,
          goal: lastCompare && lastCompare.goal,
          onMuscle: saveMuscle,
          /* 실행 중 WebGL 컨텍스트를 잃으면(아이폰 메모리 회수) 크래시 없이 2D로 대체합니다. */
          onLost: function () {
            lostOnce = true;
            status = "failed";
            try { if (viewer && viewer.dispose) viewer.dispose(); } catch (e) { console.warn("[body3d-api] 3D 정리 실패", e && e.message); }
            viewer = null; mounting = null;
            note(el, "이 기기에서는 3D를 표시할 수 없어 2D 그림으로 보여 드립니다. (그래픽 메모리 부족)");
            if (window.Store && window.Store.notice) {
              window.Store.notice("3D 화면을 유지하지 못해 2D 그림으로 바꿨습니다. 기록은 그대로입니다.", { kind: "warn", autoHide: 6000 });
            }
          }
        }, opts || {})).then(function (v) {
          viewer = v;
          status = "ready";
          note(el, "");
          try { v.setMuscle(savedMuscle()); } catch (e) { console.warn("[body3d-api] 근육 표현 적용 실패", e && e.message); }
          if (lastCompare) v.setCompare(lastCompare.now, lastCompare.goal);
          return v;
        });
      }).catch(function (err) {
        status = "failed";
        note(el, "이 기기에서는 3D를 표시할 수 없어 2D 그림으로 보여 드립니다. (" +
          (err && err.message ? err.message : "WebGL 없음") + ")");
        return null;
      });
      return mounting;
    },
    setCompare: function (now, goal) {
      lastCompare = { now: now, goal: goal };
      if (viewer) viewer.setCompare(now, goal);
    },
    setGender: function (g) {
      lastGender = g;
      if (viewer) viewer.setGender(g);
    },
    setVisible: function (v) { if (viewer) viewer.setVisible(v); },
    setView: function (v) { if (viewer) viewer.setView(v); }
  };

  window.Anim3D = {
    mount: function (el, pattern) {
      if (!el) return Promise.resolve(null);
      if (anim) {
        try { anim.setPattern(pattern); } catch (e) { console.warn("[body3d] 선택 기능 실패", e && e.message); }
        if (anim.el.parentNode !== el) el.appendChild(anim.el);
        return Promise.resolve(anim);
      }
      if (animMounting) {
        return animMounting.then(function (a) {
          if (a) { try { a.setPattern(pattern); } catch (e) { console.warn("[body3d] 선택 기능 실패", e && e.message); } }
          return a;
        });
      }
      animMounting = import(modUrl("anim3d.js")).then(function (mod) {
        return mod.createAnim(el, { pattern: pattern });
      }).then(function (a) {
        anim = a;
        return a;
      }).catch(function (err) {
        animMounting = null;
        if (el) el.innerHTML = '<p class="tiny" style="margin:6px 0 0">3D 가이드를 표시할 수 없어 위의 2컷 그림을 사용합니다.</p>';
        return null;
      });
      return animMounting;
    },
    setPattern: function (p) { if (anim) { try { anim.setPattern(p); } catch (e) { console.warn("[body3d] 선택 기능 실패", e && e.message); } } },
    dispose: function () {
      if (anim) { try { anim.dispose(); } catch (e) { console.warn("[body3d] 선택 기능 실패", e && e.message); } anim = null; }
      animMounting = null;
    },

    /* ---- 플레이어 전용 단일 인뱅턴스 (v0.8.1) ----------------------------------
       iOS Safari 는 WebGL 컨텍스처를 여러 개 유지하면 메모리·발열로 화면을 잃습니다.
       플레이어 세션당 **1개만** 만들고 종목이 바뀌면 포즈만 교쳴하며,
       종료할 때 disposeSolo() 로 즉시 해제합니다. 가이드 화면의 anim 과는 별개입니다. */
    hasSolo: function () { return !!solo; },
    mountSolo: function (el, pattern, opts) {
      if (!el) return Promise.resolve(null);
      if (solo) {
        try {
          solo.setPattern(pattern);
          if (opts && opts.hit) solo.setHit(opts.hit);
          solo.setVisible(true);
        } catch (e) { console.warn("[body3d] 3D 포즈 교체 실패", e && e.message); }
        if (solo.el.parentNode !== el) el.appendChild(solo.el);
        return Promise.resolve(solo);
      }
      if (soloFailed) return Promise.resolve(null);
      if (soloMounting) {
        return soloMounting.then(function (a) {
          if (!a) return null;
          try {
            a.setPattern(pattern);
            if (opts && opts.hit) a.setHit(opts.hit);
          } catch (e) { console.warn("[body3d] 3D 포즈 교체 실패", e && e.message); }
          if (a.el.parentNode !== el) el.appendChild(a.el);
          return a;
        });
      }
      soloMounting = import(modUrl("anim3d.js")).then(function (mod) {
        return mod.createAnim(el, Object.assign({}, opts || {}, { pattern: pattern }));
      }).then(function (a) {
        solo = a;
        soloMounting = null;
        return a;
      }).catch(function (err) {
        soloMounting = null;
        soloFailed = true;
        console.warn("[body3d] 3D 동작 뷰어를 열지 못해 2컷 그림으로 대체합니다", err && err.message);
        return null;
      });
      return soloMounting;
    },
    soloFailed: function () { return soloFailed; },
    disposeSolo: function () {
      if (solo) {
        try { solo.dispose(); } catch (e) { console.warn("[body3d] 3D 뷰어 정리 실패", e && e.message); }
        solo = null;
      }
      soloMounting = null;
    }
  };
})();
