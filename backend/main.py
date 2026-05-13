from pathlib import Path

from dotenv import load_dotenv

from app.agents.company_analyzer_agent import CompanyAnalyzerAgent
from app.agents.outline_agent import OutlineAgent
from app.core.local_recorder import start_output_run
from app.parsers.material_parser import parse_material


load_dotenv(Path(__file__).resolve().parent / ".env", encoding="utf-8-sig")


def main():
    # 1. 先解析用户上传的文件
    file_path = Path(__file__).resolve().parent.parent / "uploads" / "投后报告_93_MONTHLY_v29_d9819ba7.docx"
    start_output_run(str(file_path))
    document_ir = parse_material(str(file_path))

    company_agent = CompanyAnalyzerAgent()
    outline_agent = OutlineAgent()

    company_analysis = company_agent.analyze(
        document_ir=document_ir,
        user_requirement="根据这个投后管理报告生成一份 10 页 PPT",
    )

    ppt_outline = outline_agent.generate_outline(
        document_ir=document_ir,
        company_analysis=company_analysis,
        user_requirement="根据这个投后管理报告生成一份 10 页 PPT",
        target_slide_count=10,
    )

    print(ppt_outline.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
