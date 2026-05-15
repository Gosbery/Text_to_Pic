import json
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

from dotenv import load_dotenv

from app.agents.company_analyzer_agent import CompanyAnalyzerAgent
from app.agents.outline_agent import OutlineAgent
from app.agents.slide_spec_agent import SlideSpecAgent
from app.core.local_recorder import save_text_record, start_output_run
from app.parsers.material_parser import parse_material


load_dotenv(Path(__file__).resolve().parent / ".env", encoding="utf-8-sig")


def _check_render_service():
    """检查 render-service 是否已经启动。

    Args:
        无。

    Returns:
        无。

    Raises:
        RuntimeError: render-service 未启动或健康检查失败时抛出。
    """
    request = Request("http://localhost:3001/health", method="GET")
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
        "http://localhost:3001/render/html",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=30) as response:
            return response.read().decode("utf-8")
    except URLError as exc:
        raise RuntimeError("render-service 未启动，请先在 render-service 目录运行 npm run dev") from exc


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

    print(f"HTML 已保存：{html_path}")
    print(deck_spec.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
