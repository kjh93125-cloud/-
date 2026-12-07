/* ============================================================
   PREVIEW 저장소 격리 (v0.4.0 검증용)
   · 이 폴더(preview/)에서 실행될 때만 로드됩니다.
   · 모든 localStorage 키에 "preview." 접두사를 자동으로 붙여,
     운영 루트(/)가 쓰는 실제 기록을 절대 건드리지 않습니다.
   · [처음부터]·[전체 삭제]도 preview.* 키만 지웁니다.
   ============================================================ */
(function () {
  "use strict";
  var PREFIX = "preview.";
  var ls;
  try { ls = window.localStorage; } catch (e) { return; }
  if (!ls) return;

  window.__PREVIEW_MODE__ = true;
  window.__PREVIEW_PREFIX__ = PREFIX;

  if (window.__PREVIEW_SCOPED__) return;

  function scoped(key) {
    key = String(key == null ? "" : key);
    return key.indexOf(PREFIX) === 0 ? key : PREFIX + key;
  }

  var proto = Object.getPrototypeOf(ls);
  var get = proto.getItem;
  var set = proto.setItem;
  var del = proto.removeItem;
  var clr = proto.clear;
  var keyAt = proto.key;

  proto.getItem = function (k) { return get.call(this, this === ls ? scoped(k) : k); };
  proto.setItem = function (k, v) { return set.call(this, this === ls ? scoped(k) : k, v); };
  proto.removeItem = function (k) { return del.call(this, this === ls ? scoped(k) : k); };
  proto.clear = function () {
    if (this !== ls) return clr.call(this);
    var drop = [];
    for (var i = 0; i < ls.length; i++) {
      var k = keyAt.call(ls, i);
      if (k && k.indexOf(PREFIX) === 0) drop.push(k);
    }
    for (var j = 0; j < drop.length; j++) del.call(ls, drop[j], true);
  };
  window.__PREVIEW_SCOPED__ = true;
})();
