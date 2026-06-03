"""文生图服务：串联 Agent、HTML 渲染、截图与美化。"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

from jinja2 import Environment, FileSystemLoader

from app.agents.sign_agent import SignAgent
from app.schemas.sign_schema import SignRenderData, SignRequest, SignResponse
from app.services.beautify_service import (
    beautify_with_status,
    compose_text_preserved_png,
)

_TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "signs"
_jinja_env = Environment(loader=FileSystemLoader(str(_TEMPLATE_DIR)))
_FACTORY_GATE_KEYWORDS = ("工厂", "厂区", "机加工", "车间", "工业园", "大门")


def _mm_to_px(mm: float, dpi: int = 96) -> int:
    """毫米转像素（按 96 DPI）。

    Args:
        mm: 毫米尺寸。
        dpi: 每英寸像素数，默认 96。

    Returns:
        像素值（整数）。
    """

    return int(mm / 25.4 * dpi)


def _fit_render_dimensions(
    width_mm: float,
    height_mm: float,
    max_long_edge_px: int = 2000,
) -> tuple[int, int]:
    """计算适合屏幕效果图的渲染尺寸，并限制超大实体物料的像素长边。

    Args:
        width_mm: 实体物料宽度，单位为毫米。
        height_mm: 实体物料高度，单位为毫米。
        max_long_edge_px: 截图长边最大像素数。

    Returns:
        保持实体物料比例的 (width_px, height_px)。
    """

    width_px = _mm_to_px(width_mm)
    height_px = _mm_to_px(height_mm)
    longest_edge = max(width_px, height_px)
    if longest_edge <= max_long_edge_px:
        return width_px, height_px

    scale = max_long_edge_px / longest_edge
    return max(1, round(width_px * scale)), max(1, round(height_px * scale))


def _get_render_service_url() -> str:
    """读取截图服务地址。

    Args:
        无。

    Returns:
        截图服务 URL（不含末尾斜杠）。
    """

    return os.getenv("RENDER_SERVICE_URL", "http://localhost:8002").rstrip("/")


def _render_html(data: SignRenderData, width_px: int, height_px: int) -> str:
    """用 Jinja2 渲染标牌 HTML。

    Args:
        data: 模板渲染数据。
        width_px: 画布宽度。
        height_px: 画布高度。

    Returns:
        完整 HTML 字符串。
    """

    template_name = f"{data.sign_type}.html"
    template = _jinja_env.get_template(template_name)
    return template.render(
        **data.model_dump(),
        width_px=width_px,
        height_px=height_px,
    )


def _screenshot_html(html: str, width_px: int, height_px: int) -> bytes:
    """调用 render-service 把 HTML 截图为 PNG。

    Args:
        html: 完整 HTML 字符串。
        width_px: 视口宽度。
        height_px: 视口高度。

    Returns:
        PNG 二进制数据。

    Raises:
        RuntimeError: render-service 不可用或返回错误。
    """

    payload = json.dumps(
        {
            "html": html,
            "width": width_px,
            "height": height_px,
        },
        ensure_ascii=False,
    ).encode("utf-8")

    request = Request(
        f"{_get_render_service_url()}/render/png",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=30) as response:
            if response.status != 200:
                raise RuntimeError(f"render-service 返回 {response.status}")
            return response.read()
    except URLError as exc:
        raise RuntimeError(
            "render-service 未启动，请先在 render-service/prompt-to-png-demo 目录运行 npm run dev"
        ) from exc


def _build_text_mask_html(html: str, sign_type: str) -> str:
    """基于原 HTML 构建保真掩码页（黑底白保留区）。

    Args:
        html: 原始渲染 HTML。
        sign_type: 标牌类型。

    Returns:
        注入掩码样式后的 HTML。
    """
    if sign_type == "entrance_stand":
        preserve_selector = (
            ".sign-board, .sign-board::before, .sign-board *, "
            ".totem-shell, .totem-shell::after, .totem-crown, "
            ".totem-wing, .totem-wing::before, .totem-wing::after"
        )
    else:
        preserve_selector = ".content-box, .content-box *"

    mask_style = """
<style id="text-mask-style">
  html, body { background: #000 !important; }
  * {
    color: #000 !important;
    -webkit-text-fill-color: #000 !important;
    background: transparent !important;
    background-image: none !important;
    border-color: transparent !important;
    box-shadow: none !important;
    text-shadow: none !important;
    outline: none !important;
    filter: none !important;
  }
  body, div, span, p, li, td, th, h1, h2, h3, h4, h5, h6 {
    color: #fff !important;
    -webkit-text-fill-color: #fff !important;
  }
  img, svg, canvas, video, iframe {
    visibility: hidden !important;
  }
  __PRESERVE_SELECTOR__ {
    color: #fff !important;
    -webkit-text-fill-color: #fff !important;
    background: #fff !important;
    border-color: #fff !important;
    outline-color: #fff !important;
  }
</style>
"""
    mask_style = mask_style.replace("__PRESERVE_SELECTOR__", preserve_selector)
    if "</head>" in html:
        return html.replace("</head>", f"{mask_style}\n</head>", 1)
    return f"{mask_style}\n{html}"


def _apply_beautify_pipeline(
    original_png: bytes,
    html: str,
    sign_type: str,
    width_px: int,
    height_px: int,
) -> tuple[bytes, str]:
    """执行第二阶段美化与保字合成。

    Args:
        original_png: 第一阶段 HTML 截图原图。
        html: 第一阶段渲染 HTML。
        sign_type: 标牌类型。
        width_px: 画布宽度。
        height_px: 画布高度。

    Returns:
        (final_png, beautify_status)。
    """

    model_result = beautify_with_status(original_png, sign_type)
    if model_result.status != "applied":
        return original_png, model_result.status

    try:
        text_mask_html = _build_text_mask_html(html, sign_type=sign_type)
        text_mask_png = _screenshot_html(text_mask_html, width_px, height_px)
        merged = compose_text_preserved_png(
            original_png=original_png,
            beautified_png=model_result.image_bytes,
            text_mask_png=text_mask_png,
        )
        return merged, "applied"
    except Exception:
        return original_png, "degraded"


def generate_sign(request_data: SignRequest) -> SignResponse:
    """执行完整标牌生成流程。

    Args:
        request_data: 生成请求（prompt 与尺寸信息）。

    Returns:
        SignResponse：返回最终交付图路径、美化状态、HTML 与结构化数据。
    """

    agent = SignAgent()
    render_data = agent.generate(request_data.prompt)
    _apply_context_defaults(render_data, request_data.prompt)
    _optimize_text_for_no_wrap(render_data)

    width_px, height_px = _fit_render_dimensions(
        request_data.width_mm,
        request_data.height_mm,
    )

    html = _render_html(render_data, width_px, height_px)
    original_png = _screenshot_html(html, width_px, height_px)

    final_png, beautify_status = _apply_beautify_pipeline(
        original_png=original_png,
        html=html,
        sign_type=render_data.sign_type,
        width_px=width_px,
        height_px=height_px,
    )

    output_dir = Path(__file__).resolve().parents[2] / "local_outputs" / "signs"
    output_dir.mkdir(parents=True, exist_ok=True)
    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in render_data.title[:20])

    # 内部保留原始底稿，便于定位模型误差与调试保字合成。
    raw_png_path = output_dir / f"{safe_name}_raw.png"
    raw_png_path.write_bytes(original_png)

    final_png_path = output_dir / f"{safe_name}.png"
    final_png_path.write_bytes(final_png)

    return SignResponse(
        success=True,
        png_path=str(final_png_path),
        beautify_status=beautify_status,
        html=html,
        render_data=render_data,
    )


def _apply_context_defaults(render_data: SignRenderData, prompt: str) -> None:
    """根据用户场景补充稳定的模板默认值，减少模型随机选型。

    Args:
        render_data: 结构化渲染数据，会被原地更新。
        prompt: 用户输入的自然语言需求。

    Returns:
        无。
    """

    is_factory_gate = any(keyword in prompt for keyword in _FACTORY_GATE_KEYWORDS)
    if render_data.sign_type != "entrance_stand" or not is_factory_gate:
        return

    render_data.design_variant = "industrial_totem"
    render_data.style = "business"
    render_data.color_scheme.primary = "#006bb6"
    render_data.color_scheme.accent = "#ffffff"
    render_data.color_scheme.bg = "#f2f4f5"
    render_data.color_scheme.text = "#ffffff"
    if not render_data.footer:
        render_data.footer = "安全生产"


def _optimize_text_for_no_wrap(render_data: SignRenderData) -> None:
    """优化立牌文案长度，减少不必要换行。

    Args:
        render_data: 结构化渲染数据，会被原地更新。

    Returns:
        无。
    """

    if render_data.sign_type != "entrance_stand":
        return

    optimized_items: list[str] = []
    for item in render_data.body_items:
        text = item.strip()
        # 优先按标点截取主语义短句，减少自然段式长文本换行。
        parts = [segment.strip() for segment in re.split(r"[，。；、]", text) if segment.strip()]
        if parts:
            text = parts[0]
        max_length = 12 if render_data.design_variant == "industrial_totem" else 14
        if len(text) > max_length:
            text = f"{text[:max_length - 1]}…"
        optimized_items.append(text)
    render_data.body_items = optimized_items
