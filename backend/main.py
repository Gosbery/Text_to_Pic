import json
import os
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

from dotenv import load_dotenv

from app.agents.company_analyzer_agent import CompanyAnalyzerAgent
from app.agents.outline_agent import OutlineAgent
from app.agents.slide_spec_agent import SlideSpecAgent
from app.core.local_recorder import save_binary_record, save_text_record, start_output_run
from app.parsers.material_parser import parse_material


load_dotenv(Path(__file__).resolve().parent / ".env", encoding="utf-8-sig")


def _get_render_service_url() -> str:
    """获取 render-service 的基础访问地址。

    Args:
        无。

    Returns:
        render-service 基础 URL，末尾不包含斜杠。
    """
    return os.getenv("RENDER_SERVICE_URL", "http://localhost:3001").rstrip("/")


def _check_render_service():
    """检查 render-service 是否已经启动。

    Args:
        无。

    Returns:
        无。

    Raises:
        RuntimeError: render-service 未启动或健康检查失败时抛出。
    """
    request = Request(f"{_get_render_service_url()}/health", method="GET")
    try:
        with urlopen(request, timeout=5) as response:
            if response.status != 200:
                raise RuntimeError("render-service 健康检查失败，请先在 render-service 目录运行 npm run dev")
    except URLError as exc:
        raise RuntimeError("render-service 未启动，请先在 render-service 目录运行 npm run dev") from exc


def _render_deck_html(deck_spec):
    """调用 render-service 把 DeckSpec 渲染成完整 HTML 页面。

    Args:
        deck_spec: SlideSpecAgent 生成的 DeckSpec 对象。

    Returns:
        render-service 返回的完整 HTML 字符串。

    Raises:
        RuntimeError: render-service 未启动或返回异常时抛出。
    """
    deck = deck_spec.model_dump(mode="json") if hasattr(deck_spec, "model_dump") else dict(deck_spec)
    payload = json.dumps(deck, ensure_ascii=False).encode("utf-8")
    request = Request(
        f"{_get_render_service_url()}/render/html",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=30) as response:
            return response.read().decode("utf-8")
    except URLError as exc:
        raise RuntimeError("render-service 未启动，请先在 render-service 目录运行 npm run dev") from exc


def _export_deck_pptx(deck_spec) -> bytes:
    """调用 render-service 将 DeckSpec 导出为 PPTX 文件内容。

    Args:
        deck_spec: SlideSpecAgent 生成的 DeckSpec 对象。

    Returns:
        PPTX 文件的二进制内容。

    Raises:
        RuntimeError: render-service 未启动或导出失败时抛出。
    """
    deck = deck_spec.model_dump(mode="json") if hasattr(deck_spec, "model_dump") else dict(deck_spec)
    payload = json.dumps(deck, ensure_ascii=False).encode("utf-8")
    request = Request(
        f"{_get_render_service_url()}/export/pptx",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=60) as response:
            return response.read()
    except URLError as exc:
        raise RuntimeError("render-service PPTX 导出失败，请确认 render-service 已启动且 DeckSpec 可渲染") from exc


def main():
    """执行本地 PPT 生成调试流程。

    Args:
        无。

    Returns:
        无。
    """
    # 1. 先解析用户上传的文件
    file_path = Path(__file__).resolve().parent.parent / "uploads" / "investment_report_昆山市大金盾保安服务有限公司尽职调查报告_due_diligence_ec742d6e.docx"
    user_requirement = "根据这个投后管理报告生成一份 10 页 PPT"
    _check_render_service()
    start_output_run(str(file_path))
    document_ir = parse_material(str(file_path))

    company_agent = CompanyAnalyzerAgent()
    outline_agent = OutlineAgent()
    slide_spec_agent = SlideSpecAgent()

    company_analysis = company_agent.analyze(
        document_ir=document_ir,
        user_requirement=user_requirement,
    )

    ppt_outline = outline_agent.generate_outline(
        document_ir=document_ir,
        company_analysis=company_analysis,
        user_requirement=user_requirement,
        target_slide_count=10,
    )

    deck_spec = slide_spec_agent.generate_deck_spec(
        document_ir=document_ir,
        ppt_outline=ppt_outline,
        company_analysis=company_analysis,
        user_requirement=user_requirement,
    )

    html_content = _render_deck_html(deck_spec)
    html_path = save_text_record(
        category="html",
        content=html_content,
        source_path=str(file_path),
        file_name="deck.html",
    )

    pptx_content = _export_deck_pptx(deck_spec)
    pptx_path = save_binary_record(
        category="pptx",
        content=pptx_content,
        source_path=str(file_path),
        file_name="deck.pptx",
    )

    print(f"HTML 已保存：{html_path}")
    print(f"PPTX 已保存：{pptx_path}")
    print(deck_spec.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
