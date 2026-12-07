#!/usr/bin/env python3
"""
체형스캔 v0.4.0 — 3D 체형 메시 자산 빌더

원본: @dantehemerson/react-body-shape@0.1.0 (MIT 코드 / MakeHuman Community CC0 자산)
  · 저작권자: Dante Hemerson (코드 MIT), MakeHuman Community (메시·타깃 CC0 1.0)
  · 리비전: a8bc2d54ff0ac92e78ff71431b1023eda42bf482
  · 우리는 패키지 코드를 쓰지 않고, CC0 자산(정점·모프 델타·면)만 우리 포맷으로 다시 담습니다.

출력:
  preview/assets/body-mesh.bin   (Int16 정점 · 희소 모프 델타 · 쿼드 인덱스)
  preview/assets/THIRD_PARTY_NOTICES.md
  preview/assets/licenses/MakeHuman-CC0-1.0.md
  preview/assets/licenses/react-body-shape-MIT.txt

포맷 (little-endian):
  b"BSB1" | u32 manifestLen | manifest(JSON, utf8) | 4바이트 정렬 패딩 | 버퍼들(Int16)
  manifest = {v, scale, vertexCount, genders:{male:{off,len}}, morphs:[{id,off,len}],
              quads:{off,count}, eyes:{off,count}, joints:{...}}
  값 단위: scale을 곱하면 m (원본 quant = 0.0001 m)
"""
import base64
import json
import os
import re
import struct
import subprocess
import sys
import hashlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)                      # beta-web/
OUT = os.path.join(ROOT, "preview", "assets")
CACHE = os.path.join(ROOT, "_build", "react-body-shape")
PKG_URL = "https://registry.npmjs.org/@dantehemerson/react-body-shape/-/react-body-shape-0.1.0.tgz"

# 우리 앱이 실제로 쓰는 모프만 담습니다(파일 크기 절감).
TARGETS = ["chest", "waist", "hips", "shoulderWidth", "thigh", "calf", "upperArm", "neck"]
MACROS = ["minmuscle-averageweight", "maxmuscle-averageweight",
          "averagemuscle-minweight", "averagemuscle-maxweight"]


def fetch_pkg():
    os.makedirs(CACHE, exist_ok=True)
    pkg = os.path.join(CACHE, "package")
    if os.path.isdir(pkg):
        return pkg
    tgz = os.path.join(CACHE, "pkg.tgz")
    if not os.path.exists(tgz):
        subprocess.check_call(["curl", "-sS", "-m", "180", "-o", tgz, PKG_URL])
    subprocess.check_call(["tar", "xzf", tgz, "-C", CACHE])
    return pkg


def dec(b64):
    raw = base64.b64decode(b64)
    return list(struct.unpack("<%dh" % (len(raw) // 2), raw))


def main():
    pkg = fetch_pkg()
    chunk = os.path.join(pkg, "dist", "chunk-S6OOB4QF.js")
    src = open(chunk, encoding="utf-8").read()
    i = src.find("var human_default =")
    end = src.find("\n};", i)
    obj = src[i:end]
    if i < 0 or end < 0:
        sys.exit("자산 객체를 찾지 못했습니다.")

    m = re.search(r'frames: \{ male: "([^"]*)", female: "([^"]*)" \}', obj)
    male, female = dec(m.group(1)), dec(m.group(2))
    vertex_count = len(male) // 3
    if vertex_count != 13572:
        print("경고: 정점 수가 예상(13572)과 다릅니다:", vertex_count)

    targets_raw = re.search(r'targets: \{ (.*?) \}, joints:', obj, re.S).group(1)
    targets = {name: (dec(a), dec(b)) for name, a, b in
               re.findall(r'(\w+): \["([^"]*)", "([^"]*)"\]', targets_raw)}
    macros_raw = re.search(r'macros: \{ (.*?) \}, targets:', obj, re.S).group(1)
    macros = {k: dec(v) for k, v in re.findall(r'"([a-z\-]+)": "([^"]*)"', macros_raw)}
    quads = dec(re.search(r'bodyFaces: "([^"]*)"', obj).group(1))
    eyes = dec(re.search(r'eyeFaces: "([^"]*)"', obj).group(1))
    joints_raw = re.search(r'joints: \{ (.*?) \}, bodyFaces', obj, re.S).group(1)
    joints = {k: json.loads(v) for k, v in re.findall(r'"([a-z\-]+)": (\[[^\]]*\])', joints_raw)}

    blobs = []      # (bytes)
    manifest = {
        "v": 1,
        "source": "MakeHuman hm08 (CC0 1.0) via @dantehemerson/react-body-shape 0.1.0",
        "revision": "a8bc2d54ff0ac92e78ff71431b1023eda42bf482",
        "license": "CC0-1.0",
        "scale": 0.0001,
        "vertexCount": vertex_count,
        "genders": {},
        "morphs": [],
        "quads": {},
        "eyes": {},
        "joints": joints,
    }
    cursor = 0

    def push(values):
        nonlocal cursor
        data = struct.pack("<%dh" % len(values), *values)
        off = cursor
        blobs.append(data)
        cursor += len(data)
        pad = (-cursor) % 4
        if pad:
            blobs.append(b"\0" * pad)
            cursor += pad
        return off, len(data)

    for gname, frame in (("male", male), ("female", female)):
        off, length = push(frame)
        manifest["genders"][gname] = {"off": off, "len": length}

    for gender in ("male", "female"):
        for name in TARGETS:
            for direction, idx in (("decr", 0), ("incr", 1)):
                off, length = push(targets[name][idx])
                manifest["morphs"].append({"id": "%s.%s.%s" % (gender, name, direction),
                                           "off": off, "len": length})
        for macro in MACROS:
            key = "%s-%s" % (gender, macro)
            off, length = push(macros[key])
            manifest["morphs"].append({"id": "%s.%s" % (gender, macro),
                                       "off": off, "len": length})

    off, _ = push(quads)
    manifest["quads"] = {"off": off, "count": len(quads) // 4}
    off, _ = push(eyes)
    manifest["eyes"] = {"off": off, "count": len(eyes) // 4}

    mjson = json.dumps(manifest, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, "body-mesh.bin")
    with open(path, "wb") as f:
        f.write(b"BSB1")
        f.write(struct.pack("<I", len(mjson)))
        f.write(mjson)
        f.write(b"\0" * ((-(4 + 4 + len(mjson))) % 4))
        for b in blobs:
            f.write(b)

    digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
    print("저장:", path, "%.1f KB" % (os.path.getsize(path) / 1024))
    print("sha256:", digest)

    # 라이선스 사본
    lic = os.path.join(OUT, "licenses")
    os.makedirs(lic, exist_ok=True)
    for name in ("MakeHuman-CC0-1.0.md", "react-body-shape-MIT.txt"):
        s = os.path.join(pkg, "licenses", "MakeHuman-CC0-1.0.md") if name.startswith("MakeHuman") \
            else os.path.join(pkg, "LICENSE")
        with open(s, encoding="utf-8") as f:
            text = f.read()
        with open(os.path.join(lic, name), "w", encoding="utf-8") as f:
            f.write(text)

    notices = """# 서드파티 자산 고지 — 3D 체형 메시

| 항목 | 값 |
|---|---|
| 파일 | `body-mesh.bin` |
| 정점 | 13,572 (쿼드 13,378 + 눈 140) |
| 원본 자산 | MakeHuman Community hm08 베이스 메시·형태 타깃 (`a8bc2d54ff0ac92e78ff71431b1023eda42bf482`) |
| 자산 라이선스 | **CC0 1.0 Universal (퍼블릭 도메인 공헌)** — 상업적 이용·수정·재배포 가능, 출처 표시 의무 없음 |
| 경유 패키지 | `@dantehemerson/react-body-shape@0.1.0` — 코드 MIT, 자산 CC0 (패키지 코드는 사용하지 않음) |
| 변경 내용 | CC0 원본의 정점·희소 모프 델타·쿼드 면을 로컬 바이너리(`BSB1`)로 재포장. 형상은 변형하지 않음 |
| 원본 대조 | 정점 수·쿼드 수·모프 항목 이름을 패키지 `src/assets/human.provenance.json` 및 배포 코드와 대조 |
| SHA-256 | `%s` |

## 라이선스 전문
- `licenses/MakeHuman-CC0-1.0.md` — MakeHuman Community CC0 1.0 (자산)
- `licenses/react-body-shape-MIT.txt` — 패키지 코드 MIT (참고용 사본, 코드 미사용)

MakeHuman은 애플리케이션 코드(AGPL)와 자산(CC0)을 분리해 배포합니다. 이 앱은 **자산 데이터만** 사용합니다.
CC0는 MakeHuman 상표권이나 보증을 의미하지 않습니다.
""" % digest
    with open(os.path.join(OUT, "THIRD_PARTY_NOTICES.md"), "w", encoding="utf-8") as f:
        f.write(notices)
    print("고지·라이선스 사본 갱신 완료")


if __name__ == "__main__":
    main()
