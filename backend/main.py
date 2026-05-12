from pathlib import Path

from app.agents.company_analyzer_agent import CompanyAnalyzerAgent
from app.parsers.material_parser import parse_material


def main():
    # 1. 先解析用户上传的文件
    file_path = Path(__file__).resolve().parent.parent / "uploads" / "投后报告_93_MONTHLY_v29_d9819ba7.docx"
    document_ir = parse_material(str(file_path))

    # 2. 再把解析后的 DocumentIR 交给 Agent
    agent = CompanyAnalyzerAgent()

    result = agent.analyze(
        document_ir=document_ir,
        user_requirement="根据这个 Word 文档生成一份企业介绍 PPT",
    )

    print(result.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
