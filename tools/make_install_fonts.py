#!/usr/bin/env python3
"""키트 글꼴(src/kit/fonts/full-*.woff2)에서 PC에 설치할 TTF를 만든다(1.8.0). fontTools·brotli가 있는 파이썬으로 실행한다.
  python tools/make_install_fonts.py
- 이름을 'DocKit Sans KR'로 바꿔 사용자 PC의 다른 Noto 글꼴과 겹치지 않게 한다(글꼴 사용 허가 문구는 남긴다)
- 이 TTF는 설치 때 PC 글꼴 폴더에 들어가고, 명령(build·ensure)이 문서에 쓴 글자만 잘라 담을 때 원본으로도 쓴다
결과(.ttf.br)는 커밋한다. 키트를 쓰는 사람에게는 이 도구가 필요 없다."""
from pathlib import Path

import io

import brotli
from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parents[1] / "src/kit/fonts"
FAMILY = "DocKit Sans KR"
for weight, style in ((400, "Regular"), (700, "Bold")):
    font = TTFont(FONTS / f"full-{weight}.woff2")
    font.flavor = None
    name = font["name"]
    for rec in list(name.names):
        if rec.nameID in (16, 17, 21, 22):
            name.removeNames(nameID=rec.nameID)
    for nid, value in ((1, FAMILY), (2, style), (3, f"{FAMILY} {style} (html-doc-kit)"), (4, f"{FAMILY} {style}"), (6, f"DocKitSansKR-{style}")):
        name.setName(value, nid, 3, 1, 0x409)
        name.setName(value, nid, 1, 0, 0)
    font["OS/2"].usWeightClass = weight
    buf = io.BytesIO()
    font.save(buf)
    # 저장소와 실행 파일에는 brotli로 줄인 것만 둔다(3MB → 약 0.9MB). 설치·자르기 때 풀어 쓴다
    out = FONTS / f"DocKitSansKR-{style}.ttf.br"
    out.write_bytes(brotli.compress(buf.getvalue(), quality=11))
    print(out.name, len(buf.getvalue()), out.stat().st_size)
