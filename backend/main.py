from pathlib import Path

from dotenv import load_dotenv

from app.agents.company_analyzer_agent import CompanyAnalyzerAgent
from app.agents.outline_agent import OutlineAgent
from app.agents.slide_spec_agent import SlideSpecAgent
from app.core.local_recorder import start_output_run
from app.parsers.material_parser import parse_material


load_dotenv(Path(__file__).resolve().parent / ".env", encoding="utf-8-sig")


def main():
    """执行本地 PPT 生成调试流程。

    Args:
        无。

    Returns:
        无。
    """
    # 1. 先解析用户上传的文件
    file_path = Path(__file__).resolve().parent.parent / "uploads" / "投后报告_93_MONTHLY_v29_d9819ba7.docx"
    user_requirement = "根据这个投后管理报告生成一份 10 页 PPT"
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

    print(deck_spec.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
