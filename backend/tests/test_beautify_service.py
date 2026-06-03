"""美化服务单元测试。"""

from __future__ import annotations

import struct
import sys
import zlib
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv
from PIL import Image

load_dotenv(Path(__file__).resolve().parent.parent / ".env", encoding="utf-8-sig")


def _make_dummy_png() -> bytes:
    """生成一个最小合法 PNG（1x1 像素）。"""

    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        content = chunk_type + data
        crc = struct.pack(">I", zlib.crc32(content) & 0xFFFFFFFF)
        return struct.pack(">I", len(data)) + content + crc

    header = b"\x89PNG\r\n\x1a\n"
    ihdr = chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    raw = b"\x00\xff\x00\x00"
    idat = chunk(b"IDAT", zlib.compress(raw))
    iend = chunk(b"IEND", b"")
    return header + ihdr + idat + iend


def _build_png(color: tuple[int, int, int], size: tuple[int, int] = (6, 6)) -> bytes:
    """生成纯色 PNG。

    Args:
        color: RGB 颜色。
        size: 图片尺寸。

    Returns:
        PNG 二进制。
    """

    image = Image.new("RGB", size, color)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def test_config_fallback_and_override() -> None:
    """配置读取应支持默认值和环境变量覆盖。"""
    from app.services.beautify_service import get_beautify_config

    with patch.dict(
        "os.environ",
        {"BEAUTIFY_ENABLED": "true", "ARK_API_KEY": "x"},
        clear=True,
    ):
        cfg = get_beautify_config()
        assert cfg.enabled is True
        assert cfg.model == "doubao-seedream-5-0-260128"
        assert cfg.base_url == "https://ark.cn-beijing.volces.com/api/v3"

    with patch.dict(
        "os.environ",
        {
            "BEAUTIFY_ENABLED": "false",
            "ARK_API_KEY": "x",
            "BEAUTIFY_MODEL": "custom-model",
            "BEAUTIFY_BASE_URL": "https://example.com/api/",
        },
        clear=True,
    ):
        cfg = get_beautify_config()
        assert cfg.enabled is False
        assert cfg.model == "custom-model"
        assert cfg.base_url == "https://example.com/api"


def test_beautify_failure_returns_degraded() -> None:
    """模型调用失败时应降级返回原图并带 degraded 状态。"""
    from app.services.beautify_service import beautify_with_status

    original = _make_dummy_png()
    with patch.dict(
        "os.environ",
        {"BEAUTIFY_ENABLED": "true", "ARK_API_KEY": "dummy"},
        clear=True,
    ):
        with patch("app.services.beautify_service._call_image_generation_api", side_effect=RuntimeError("boom")):
            result = beautify_with_status(original, "banner")
    assert result.image_bytes == original
    assert result.status == "degraded"


def test_text_preserve_composition() -> None:
    """保字合成应只替换掩码区域像素。"""
    from app.services.beautify_service import compose_text_preserved_png

    original = Image.new("RGB", (6, 6), (255, 0, 0))
    beautified = Image.new("RGB", (6, 6), (0, 255, 0))
    mask = Image.new("L", (6, 6), 0)
    for y in range(2, 4):
        for x in range(1, 5):
            mask.putpixel((x, y), 255)

    def to_png_bytes(image: Image.Image) -> bytes:
        buffer = BytesIO()
        image.save(buffer, format="PNG")
        return buffer.getvalue()

    with patch.dict("os.environ", {"TEXT_MASK_THRESHOLD": "18", "TEXT_MASK_DILATE_SIZE": "3"}, clear=False):
        merged_bytes = compose_text_preserved_png(
            original_png=to_png_bytes(original),
            beautified_png=to_png_bytes(beautified),
            text_mask_png=to_png_bytes(mask.convert("RGB")),
        )
    merged = Image.open(BytesIO(merged_bytes)).convert("RGB")

    assert merged.getpixel((2, 2)) == (255, 0, 0)
    assert merged.getpixel((0, 0)) == (0, 255, 0)


def test_text_mask_preprocess_reduces_edge_ghost() -> None:
    """灰边掩码应被强化为完整覆盖，减少文字边缘重影。"""
    from app.services.beautify_service import _prepare_text_mask

    mask = Image.new("L", (7, 7), 0)
    # 仅给中心点一个较低灰度值，模拟抗锯齿边缘。
    mask.putpixel((3, 3), 32)

    with patch.dict("os.environ", {"TEXT_MASK_THRESHOLD": "18", "TEXT_MASK_DILATE_SIZE": "5"}, clear=False):
        processed = _prepare_text_mask(mask)

    # 中心应被提亮为白，并且向周边膨胀。
    assert processed.getpixel((3, 3)) == 255
    assert processed.getpixel((2, 3)) == 255
    assert processed.getpixel((3, 2)) == 255
    assert processed.getpixel((0, 0)) == 0


if __name__ == "__main__":
    test_config_fallback_and_override()
    test_beautify_failure_returns_degraded()
    test_text_preserve_composition()
    test_text_mask_preprocess_reduces_edge_ghost()
    print("全部测试通过！")
