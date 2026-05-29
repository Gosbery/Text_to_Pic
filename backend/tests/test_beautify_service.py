"""美化服务单元测试。"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parent.parent / ".env", encoding="utf-8-sig")


def _make_dummy_png() -> bytes:
    """生成一个最小的合法 PNG 字节（1x1 像素）。"""
    import struct
    import zlib

    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        c = chunk_type + data
        crc = struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
        return struct.pack(">I", len(data)) + c + crc

    header = b"\x89PNG\r\n\x1a\n"
    ihdr = chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    raw = b"\x00\xff\x00\x00"
    idat = chunk(b"IDAT", zlib.compress(raw))
    iend = chunk(b"IEND", b"")
    return header + ihdr + idat + iend


def test_beautify_disabled_returns_original():
    """BEAUTIFY_ENABLED=false 时，返回原始 PNG。"""
    import os
    os.environ["BEAUTIFY_ENABLED"] = "false"
    from app.services.beautify_service import beautify_png

    original = _make_dummy_png()
    result = beautify_png(original, "banner")
    assert result == original, "美化关闭时应返回原图"


def test_beautify_unknown_type_returns_original():
    """未知 sign_type 时，返回原始 PNG。"""
    import os
    os.environ["BEAUTIFY_ENABLED"] = "true"
    from app.services.beautify_service import beautify_png

    original = _make_dummy_png()
    result = beautify_png(original, "unknown_type")
    assert result == original, "未知类型应返回原图"


if __name__ == "__main__":
    test_beautify_disabled_returns_original()
    test_beautify_unknown_type_returns_original()
    print("全部测试通过!")
