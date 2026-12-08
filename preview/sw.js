/* ============================================================
   체형스캔 서비스워커 — v0.7.0 (오프라인 PWA)
   · 같은 폴더 기준 상대 경로만 사용합니다.
     preview/sw.js  → /preview/ 범위
     루트 sw.js     → / 범위 (승격 후)
   · 화면(HTML)은 네트워크 우선 → 실패하면 캐시된 화면
   · 스크립트·스타일·3D 자산은 캐시 우선 + 뒤에서 갱신(stale-while-revalidate)
   · 새 버전이 설치되면 기다리지 않고 활성화하고, 옛 캐시는 지웁니다.
   ============================================================ */
"use strict";

/*@v060*/ /*@v070*/ /* v0.7.0+2D보정핫픽스 — 앱 버전은 0.7.0 그대로, 캐시 키만 올려 이미 preview를 열어 본 기기도
   새 v060.js·avatar.js를 받게 합니다(옛 bodyscan-0.7.0 캐시는 활성화 때 삭제). */
var VERSION = "0.7.0.1";
var CACHE = "bodyscan-" + VERSION;
var ASSETS = [
  "./",
  "./index.html",
  "./sw.js",
  "./styles.css",
  "./v040.css",
  "./v050.css",
  "./v060.css",
  "./v070.css",
  "./v060.js",
  "./livecam.js",
  "./config.js",
  "./exercises.js",
  "./exercise-figs.js",
  "./analysis.js",
  "./recommend.js",
  "./multisport.js",
  "./avatar.js",
  "./weights.js",
  "./log.js",
  "./progression.js",
  "./splits.js",
  "./quests.js",
  "./progress.js",
  "./feedback.js",
  "./plates.js",
  "./endurance.js",
  "./body3d-api.js",
  "./body3d.js",
  "./anim3d.js",
  "./feature-ui.js",
  "./charts.js",
  "./data-admin.js",
  "./app.js",
  "./icon.svg",
  "./manifest.webmanifest",
  "./vendor/three.module.js",
  "./assets/body-mesh.bin"
];

function base() {
  return new URL("./", self.location.href).href;
}
function abs(p) {
  try { return new URL(p, base()).href; } catch (e) { return p; }
}
/* 버전 쿼리(?v=0.7.0)는 캐시 키에서 떼어 같은 파일로 봅니다. */
function keyFor(url) {
  try {
    var u = new URL(url, base());
    u.search = "";
    u.hash = "";
    return u.href;
  } catch (e) { return url; }
}
function sameOrigin(url) {
  try { return new URL(url).origin === self.location.origin; } catch (e) { return false; }
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* 한 파일이 없어도 전체 설치가 깨지지 않게 개별로 담습니다. */
      return Promise.all(ASSETS.map(function (p) {
        var url = abs(p);
        return fetch(new Request(url, { cache: "reload" })).then(function (res) {
          if (res && (res.ok || res.type === "opaque")) return cache.put(url, res);
          return null;
        }).catch(function () { return null; });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf("bodyscan-") === 0 && k !== CACHE) return caches.delete(k);
        return null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("message", function (event) {
  var data = event.data || {};
  if (data.type === "SKIP_WAITING") self.skipWaiting();
  if (data.type === "VERSION" && event.source) {
    event.source.postMessage({ type: "VERSION", version: VERSION });
  }
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  if (!sameOrigin(req.url)) return;
  if (req.headers.get("range")) return;

  /* 화면 이동: 네트워크 우선, 오프라인이면 캐시된 index */
  if (req.mode === "navigate") {
    var pageNet = fetch(req);
    var pageSave = pageNet.then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        var copy2 = res.clone();
        return caches.open(CACHE).then(function (c) {
          return Promise.all([
            c.put(abs("./index.html"), copy).catch(function () {}),
            c.put(keyFor(req.url), copy2).catch(function () {})
          ]);
        });
      }
      return null;
    }).catch(function () { return null; });
    event.waitUntil(pageSave);
    event.respondWith(
      pageNet.catch(function () {
        return caches.match(abs("./index.html")).then(function (hit) {
          return hit || caches.match(abs("./")) || new Response(
            "<!doctype html><meta charset='utf-8'><title>오프라인</title>" +
            "<p style='font:15px system-ui;padding:24px'>저장된 화면이 없습니다. 인터넷에 연결한 뒤 한 번 열어 주세요.</p>",
            { headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        });
      })
    );
    return;
  }

  /* 정적 파일: 캐시 우선 + 백그라운드 갱신 */
  var key = keyFor(req.url);
  var net = fetch(req).then(function (res) {
    if (res && res.ok) {
      var copy = res.clone();
      caches.open(CACHE).then(function (c) { c.put(key, copy).catch(function () {}); });
    }
    return res;
  }).catch(function () { return null; });
  event.waitUntil(net);
  event.respondWith(
    caches.open(CACHE).then(function (cache) {
      return cache.match(key).then(function (hit) {
        if (hit) return hit;
        return net.then(function (res) {
          return res || new Response("", { status: 504, statusText: "offline" });
        });
      });
    })
  );
});
