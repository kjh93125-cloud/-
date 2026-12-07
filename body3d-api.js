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

  var MUSCLE_KEY = "fitplace.bodyscan.body3d.muscle";

  function savedMuscle() {
    try {
      var v = parseFloat(localStorage.getItem(MUSCLE_KEY));
      return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.35;
    } catch (e) { return 0.35; }
  }
  function saveMuscle(v) {
    try { localStorage.setItem(MUSCLE_KEY, String(v)); } catch (e) { /* 저장 실패 무시 */ }
  }

  window.Body3D = {
    status: function () { return status; },
    mount: function (el, opts) {
      if (!el) return Promise.resolve(null);
      if (viewer) { if (lastCompare) viewer.setCompare(lastCompare.now, lastCompare.goal); return Promise.resolve(viewer); }
      if (mounting) return mounting;
      status = "loading";
      note(el, "3D 체형을 불러오는 중…");
      mounting = import(modUrl("body3d.js")).then(function (mod) {
        return mod.createViewer(el, Object.assign({
          gender: lastGender || "male",
          params: lastCompare && lastCompare.now,
          goal: lastCompare && lastCompare.goal,
          onMuscle: saveMuscle
        }, opts || {})).then(function (v) {
          viewer = v;
          status = "ready";
          note(el, "");
          try { v.setMuscle(savedMuscle()); } catch (e) { /* 무시 */ }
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
        try { anim.setPattern(pattern); } catch (e) { /* 무시 */ }
        if (anim.el.parentNode !== el) el.appendChild(anim.el);
        return Promise.resolve(anim);
      }
      if (animMounting) {
        return animMounting.then(function (a) {
          if (a) { try { a.setPattern(pattern); } catch (e) { /* 무시 */ } }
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
    setPattern: function (p) { if (anim) { try { anim.setPattern(p); } catch (e) { /* 무시 */ } } },
    dispose: function () {
      if (anim) { try { anim.dispose(); } catch (e) { /* 무시 */ } anim = null; }
      animMounting = null;
    }
  };
})();
