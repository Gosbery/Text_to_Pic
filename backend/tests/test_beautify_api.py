"""美化 API 集成测试。"""

import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parent.parent / ".env", encoding="utf-8-sig")

from fastapi.testclient import TestClient
from app.api.beautify_api import app

client = TestClient(app)


def _make_dummy_png() -> bytes:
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


def test_health():
    """健康检查端点。"""
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_beautify_endpoint_returns_png():
    """POST /api/beautify 返回 image/png。"""
    import os
    os.environ["BEAUTIFY_ENABLED"] = "false"

    png = _make_dummy_png()
    resp = client.post(
        "/api/beautify",
        files={"file": ("test.png", io.BytesIO(png), "image/png")},
        data={"sign_type": "banner"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"] == "image/png"
    assert resp.content == png


def test_beautify_rejects_non_image():
    """非图片文件应返回 400。"""
    resp = client.post(
        "/api/beautify",
        files={"file": ("test.txt", io.BytesIO(b"hello"), "text/plain")},
        data={"sign_type": "banner"},
    )
    assert resp.status_code == 400


if __name__ == "__main__":
    test_health()
    test_beautify_endpoint_returns_png()
    test_beautify_rejects_non_image()
    print("全部测试通过!")
