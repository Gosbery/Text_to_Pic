"""图生图美化服务 —— 调用火山引擎 Seedream 5.0 对 PNG 进行增强。"""

import base64
import json
import logging
import os
from urllib.request import Request, urlopen
from urllib.error import URLError

_logger = logging.getLogger(__name__)

_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3"

_BEAUTIFY_PROMPTS: dict[str, str] = {
    "banner": (
        "高端展览活动横幅广告设计，精致的版式设计，"
        "专业灯光效果，丰富的视觉层次，干净的商业摄影风格"
    ),
    "entrance_stand": (
        "高端展览入口展示牌设计，大气的空间感，"
        "专业展会视觉标准，精致的材质和光影，沉浸式商业空间"
    ),
}


def beautify_png(png_bytes: bytes, sign_type: str) -> bytes:
    """对 PNG 标牌图片进行图生图美化。

    Args:
        png_bytes: 原始 PNG 二进制数据。
        sign_type: 标牌类型（banner / entrance_stand）。

    Returns:
        美化后的 PNG 二进制数据。失败或关闭时返回原始 png_bytes。
    """
    if os.getenv("BEAUTIFY_ENABLED", "true").lower() != "true":
        return png_bytes

    prompt = _BEAUTIFY_PROMPTS.get(sign_type)
    if not prompt:
        _logger.warning("未知标牌类型 %s，使用原始图片", sign_type)
        return png_bytes

    try:
        api_key = os.getenv("ARK_API_KEY", "")
        b64 = base64.b64encode(png_bytes).decode("utf-8")

        body = json.dumps({
            "model": "doubao-seedream-5-0-260128",
            "prompt": prompt,
            "image": f"data:image/png;base64,{b64}",
            "size": "2K",
            "output_format": "png",
            "response_format": "url",
            "watermark": False,
        }, ensure_ascii=False).encode("utf-8")

        request = Request(
            f"{_BASE_URL}/images/generations",
            data=body,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            method="POST",
        )

        with urlopen(request, timeout=60) as response:
            result = json.loads(response.read().decode("utf-8"))

        image_url = result["data"][0]["url"]
        with urlopen(image_url, timeout=30) as img_response:
            return img_response.read()
    except Exception:
        _logger.warning("美化失败，降级使用原始图片", exc_info=True)
        return png_bytes
