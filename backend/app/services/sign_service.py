"""文生图服务 —— 串联 Agent + Jinja2 渲染 + Render Service 截图。"""

import json
import os
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

from jinja2 import Environment, FileSystemLoader

from app.agents.sign_agent import SignAgent
from app.schemas.sign_schema import SignRequest, SignRenderData, SignResponse
from app.services.beautify_service import beautify_png

_TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "signs"
_jinja_env = Environment(loader=FileSystemLoader(str(_TEMPLATE_DIR)))


def _mm_to_px(mm: float, dpi: int = 96) -> int:
    """毫米转像素（96 DPI 标准屏幕）。"""
    return int(mm / 25.4 * dpi)


def _get_render_service_url() -> str:
    """获取 render-service 基础地址。"""
    return os.getenv("RENDER_SERVICE_URL", "http://localhost:8002").rstrip("/")


def _render_html(data: SignRenderData, width_px: int, height_px: int) -> str:
    """用 Jinja2 渲染 HTML。

    Args:
        data: SignRenderData
        width_px: 画布宽度(px)
        height_px: 画布高度(px)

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
        RuntimeError: render-service 不可用或截图失败。
    """
    payload = json.dumps({
        "html": html,
        "width": width_px,
        "height": height_px,
    }, ensure_ascii=False).encode("utf-8")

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


def generate_sign(request_data: SignRequest) -> SignResponse:
    """完整的文生图流程。

    Args:
        request_data: SignRequest（prompt + 可选尺寸）。

    Returns:
        SignResponse（含 PNG 本地路径、HTML、render_data）。
    """
    # Step 1: AI 生成结构化数据
    agent = SignAgent()
    render_data = agent.generate(request_data.prompt)

    # Step 2: 计算像素尺寸
    width_px = _mm_to_px(request_data.width_mm)
    height_px = _mm_to_px(request_data.height_mm)

    # Step 3: Jinja2 渲染 HTML
    html = _render_html(render_data, width_px, height_px)

    # Step 4: 调用 render-service 截图
    png_bytes = _screenshot_html(html, width_px, height_px)

    # Step 5: 保存 PNG 到本地
    output_dir = Path(__file__).resolve().parents[2] / "local_outputs" / "signs"
    output_dir.mkdir(parents=True, exist_ok=True)
    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in render_data.title[:20])
    png_path = output_dir / f"{safe_name}.png"
    png_path.write_bytes(png_bytes)

    # Step 6: 图生图美化
    beautified_path = None
    try:
        beautified_bytes = beautify_png(png_bytes, render_data.sign_type)
        beautified_path = output_dir / f"{safe_name}_beautified.png"
        beautified_path.write_bytes(beautified_bytes)
    except Exception:
        pass

    return SignResponse(
        success=True,
        png_path=str(png_path),
        beautified_png_path=str(beautified_path) if beautified_path else None,
        html=html,
        render_data=render_data,
    )
