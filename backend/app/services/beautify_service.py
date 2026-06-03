"""图生图美化服务：调用模型增强材质，并支持文字保真合成。"""

from __future__ import annotations

import base64
import json
import logging
import os
from dataclasses import dataclass
from io import BytesIO
from urllib.error import URLError
from urllib.request import Request, urlopen

from PIL import Image
from PIL import ImageFilter

_logger = logging.getLogger(__name__)

_DEFAULT_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3"
_DEFAULT_MODEL = "doubao-seedream-5-0-260128"

_BEAUTIFY_PROMPTS: dict[str, str] = {
    "banner": (
        "Enhance this exhibition banner image. Keep composition and camera angle unchanged. "
        "Do NOT add, redraw, duplicate, or alter any letters, numbers, symbols, logos, or text-like marks. "
        "Do NOT add scene background elements. "
        "Only improve material realism and premium quality of the stand itself: realistic print surface, "
        "acrylic/metal finish, subtle depth, accurate shadows, clean highlights, and professional color grading."
    ),
    "entrance_stand": (
        "Enhance this isolated blue-and-white industrial factory gate wayfinding totem. "
        "Keep the existing asymmetric silhouette, layout, proportions, and camera angle unchanged. "
        "Do NOT add, redraw, duplicate, or alter any letters, numbers, symbols, logos, or text-like marks. "
        "Do NOT add scene background elements, maps, QR codes, arrows, signage, or decorative text. "
        "Only improve the product realism and premium manufacturing quality of the sign itself: matte blue baked-paint "
        "metal panels, crisp white side structure, refined edge finishing, subtle panel thickness, restrained highlights, "
        "physically plausible soft shadows, a substantial dark metal base, and professional industrial product rendering."
    ),
}


@dataclass(frozen=True)
class BeautifyConfig:
    """美化模型运行配置。

    Args:
        enabled: 是否启用美化流程。
        api_key: 模型服务 API Key。
        base_url: 模型服务基础地址。
        model: 模型名称。
    """

    enabled: bool
    api_key: str
    base_url: str
    model: str


@dataclass(frozen=True)
class BeautifyResult:
    """美化结果对象。

    Args:
        image_bytes: 输出 PNG 二进制。
        status: 美化状态，取值为 applied / degraded / skipped。
    """

    image_bytes: bytes
    status: str


def get_beautify_config() -> BeautifyConfig:
    """读取美化配置，支持环境变量覆盖。

    Args:
        无。

    Returns:
        当前运行时使用的 BeautifyConfig。
    """

    enabled = os.getenv("BEAUTIFY_ENABLED", "true").lower() == "true"
    api_key = os.getenv("ARK_API_KEY", "").strip()
    base_url = os.getenv("BEAUTIFY_BASE_URL", _DEFAULT_BASE_URL).rstrip("/")
    model = os.getenv("BEAUTIFY_MODEL", _DEFAULT_MODEL).strip() or _DEFAULT_MODEL
    return BeautifyConfig(
        enabled=enabled,
        api_key=api_key,
        base_url=base_url,
        model=model,
    )


def beautify_with_status(png_bytes: bytes, sign_type: str) -> BeautifyResult:
    """执行图生图美化并返回状态。

    Args:
        png_bytes: 原始 PNG 二进制数据。
        sign_type: 标牌类型，支持 banner / entrance_stand。

    Returns:
        BeautifyResult：包含美化后图像及状态。
    """

    config = get_beautify_config()
    if not config.enabled:
        return BeautifyResult(image_bytes=png_bytes, status="skipped")

    prompt = _BEAUTIFY_PROMPTS.get(sign_type)
    if not prompt:
        _logger.warning("未知标牌类型 %s，跳过美化。", sign_type)
        return BeautifyResult(image_bytes=png_bytes, status="skipped")

    if not config.api_key:
        _logger.warning("未配置 ARK_API_KEY，跳过美化。")
        return BeautifyResult(image_bytes=png_bytes, status="skipped")

    try:
        image_bytes = _call_image_generation_api(
            png_bytes=png_bytes,
            prompt=prompt,
            config=config,
        )
        return BeautifyResult(image_bytes=image_bytes, status="applied")
    except Exception:
        _logger.warning("美化失败，降级返回原图。", exc_info=True)
        return BeautifyResult(image_bytes=png_bytes, status="degraded")


def beautify_png(png_bytes: bytes, sign_type: str) -> bytes:
    """兼容旧接口：返回美化后的 PNG 二进制。

    Args:
        png_bytes: 原始 PNG 二进制数据。
        sign_type: 标牌类型，支持 banner / entrance_stand。

    Returns:
        美化后的 PNG 二进制。失败或跳过时返回原图。
    """

    return beautify_with_status(png_bytes=png_bytes, sign_type=sign_type).image_bytes


def compose_text_preserved_png(
    original_png: bytes,
    beautified_png: bytes,
    text_mask_png: bytes,
) -> bytes:
    """把原图文字区域叠回美化图，避免乱码和错字。

    Args:
        original_png: 第一阶段 HTML 截图原图。
        beautified_png: 第二阶段模型输出图。
        text_mask_png: 文字掩码图（白色为文字区域，黑色为非文字区域）。

    Returns:
        合成后的 PNG 二进制。
    """

    with Image.open(BytesIO(original_png)) as original_img:
        original_rgba = original_img.convert("RGBA")

    with Image.open(BytesIO(beautified_png)) as beautified_img:
        beautified_rgba = beautified_img.convert("RGBA")

    with Image.open(BytesIO(text_mask_png)) as mask_img:
        # 掩码使用亮度通道；白色区域表示“保留原图文字像素”。
        mask_l = _prepare_text_mask(mask_img.convert("L"))

    if beautified_rgba.size != original_rgba.size:
        beautified_rgba = beautified_rgba.resize(original_rgba.size, Image.Resampling.LANCZOS)
    if mask_l.size != original_rgba.size:
        mask_l = mask_l.resize(original_rgba.size, Image.Resampling.LANCZOS)

    output = beautified_rgba.copy()
    output.paste(original_rgba, (0, 0), mask_l)

    buffer = BytesIO()
    output.save(buffer, format="PNG")
    return buffer.getvalue()


def _prepare_text_mask(mask_l: Image.Image) -> Image.Image:
    """预处理文字掩码，减少重影和漏边。

    Args:
        mask_l: 原始灰度掩码（0-255）。

    Returns:
        二值并适度膨胀后的掩码图。
    """

    threshold = int(os.getenv("TEXT_MASK_THRESHOLD", "18"))
    dilate_size = int(os.getenv("TEXT_MASK_DILATE_SIZE", "9"))
    if dilate_size % 2 == 0:
        dilate_size += 1
    if dilate_size < 3:
        dilate_size = 3

    binary = mask_l.point(lambda value: 255 if value >= threshold else 0, mode="L")
    return binary.filter(ImageFilter.MaxFilter(size=dilate_size))


def _call_image_generation_api(png_bytes: bytes, prompt: str, config: BeautifyConfig) -> bytes:
    """调用图像模型生成接口并下载输出图片。

    Args:
        png_bytes: 输入 PNG 数据。
        prompt: 图像增强提示词。
        config: 运行配置。

    Returns:
        模型输出图片二进制。

    Raises:
        RuntimeError: 服务响应不合法或下载失败。
    """

    b64 = base64.b64encode(png_bytes).decode("utf-8")
    body = json.dumps(
        {
            "model": config.model,
            "prompt": prompt,
            "image": f"data:image/png;base64,{b64}",
            "size": "2K",
            "output_format": "png",
            "response_format": "url",
            "watermark": False,
        },
        ensure_ascii=False,
    ).encode("utf-8")

    request = Request(
        f"{config.base_url}/images/generations",
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {config.api_key}",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=60) as response:
            result = json.loads(response.read().decode("utf-8"))
    except URLError as exc:
        raise RuntimeError(f"调用图像模型失败: {exc}") from exc

    image_url = result.get("data", [{}])[0].get("url")
    if not image_url:
        raise RuntimeError(f"图像模型返回异常: {result}")

    with urlopen(image_url, timeout=30) as image_response:
        return image_response.read()
