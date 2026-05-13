import json
import os
from pathlib import Path
from typing import Any, Dict, Optional, Union

from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage

from app.core.local_recorder import save_json_record
from app.schemas.company_schema import CompanyAnalysis
from app.schemas.outline_schema import Outline


class OutlineAgent:
    """
    PPT 大纲规划 Agent。

    输入：
        - DocumentIR：从 md / docx 解析出来的文档结构
        - CompanyAnalysis：公司/行业分析结果
        - user_requirement：用户原始需求

    输出：
        - PPTOutline：真正的 PPT 大纲

    作用：
        把“文档结构 + 公司分析结果”转成“这份 PPT 应该有几页、每页讲什么”。
    """

    def __init__(
        self,
        model: Optional[str] = None,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        prompt_path: Optional[str] = None,
    ):
        self.model = model or os.getenv("LLM_MODEL","qwen3.6_plus")
        self.api_key = (
            api_key
            or os.getenv("LLM_API_KEY")
            or os.getenv("DASHSCOPE_API_KEY")
        )
        
        self.base_url = base_url or os.getenv(
            "LLM_BASE_URL",
            "https://dashscope.aliyuncs.com/compatible-mode/v1",
        )

        if not self.api_key:
            raise ValueError(
                "缺少 LLM API Key，请设置环境变量 LLM_API_KEY 或 DASHSCOPE_API_KEY"
        )

        self.llm = ChatOpenAI(
            model=self.model,
            api_key=self.api_key,
            base_url=self.base_url,
            temperature=0.2,
        )

        # 结构化输出：让模型直接返回 PPTOutline 对象
        self.structured_llm = self.llm.with_structured_output(Outline)

        if prompt_path is None:
            prompt_path = str(
                Path(__file__).resolve().parent.parent
                / "prompts"
                / "outline_agent_prompt.md"
            )

        self.system_prompt = self._load_prompt(prompt_path)


    def _load_prompt(self, prompt_path: str) -> str:
        """加载 prompt 文件。"""
        path = Path(prompt_path)

        if not path.exists():
            raise FileNotFoundError(f"Prompt 文件不存在：{prompt_path}")

        return path.read_text(encoding="utf-8")
    
    def generate_outline(
            self,
            document_ir: Dict[str, Any],
            company_analysis: Union[CompanyAnalysis,Dict[str, Any]],
            user_requirement: Optional[str] = None,
            target_slide_count: Optional[int] = None,
    ) -> Outline:
        """
        生成 PPT 大纲。

        Args:
            document_ir:
                解析后的统一文档结构。

            company_analysis:
                CompanyAnalyzerAgent 输出的公司/行业分析结果。

            user_requirement:
                用户需求，例如：
                “根据这个 Word 文档生成一份项目月度投后管理报告 PPT”。

            target_slide_count:
                用户期望页数，例如 8、10、12。没有指定时由模型根据材料决定。

        Returns:
            Outline
        """ 
        messages = self._build_messages(
            document_ir=document_ir,
            company_analysis=company_analysis,
            user_requirement=user_requirement,
            target_slide_count=target_slide_count,
        )

        outline = self.structured_llm.invoke(messages)


        self._validate_outline(outline)

        save_json_record(
            "ppt_outline",
            outline,
            document_ir.get("source_path") or document_ir.get("title"),
        )

        return outline
    

    def _build_messages(
        self,
        document_ir: Dict[str, Any],
        company_analysis: Union[CompanyAnalysis, Dict[str, Any]],
        user_requirement: Optional[str],
        target_slide_count: Optional[int],
    ) -> list[Any]:
        """
        构造发送给 LLM 的 LangChain messages。
        """

        input_payload = {
            "user_requirement": user_requirement,
            "target_slide_count": target_slide_count,
            "document_ir": self._compact_document_ir(document_ir),
            "company_analysis": self._dump_company_analysis(company_analysis),
        }

        return [
            SystemMessage(content=self.system_prompt),
            HumanMessage(
                content=(
                    "请根据下面的用户需求、DocumentIR 和 CompanyAnalysis 生成 PPT大纲，并以 json 格式返回。\n\n"
                    f"{json.dumps(input_payload, ensure_ascii=False, indent=2)}"
                )
            ),
        ]
    def _dump_company_analysis(
        self,
        company_analysis: Union[CompanyAnalysis, Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        把 CompanyAnalysis 统一转成 dict。

        支持：
            - CompanyAnalysis Pydantic 对象
            - 普通 dict
        """

        if isinstance(company_analysis, CompanyAnalysis):
            return company_analysis.model_dump()

        if isinstance(company_analysis, dict):
            return company_analysis

        if hasattr(company_analysis, "model_dump"):
            return company_analysis.model_dump()

        raise TypeError(
            f"company_analysis 类型不支持：{type(company_analysis)}"
        )
    
    def _compact_document_ir(self, document_ir: Dict[str, Any]) -> Dict[str, Any]:
        """
        压缩 DocumentIR，避免文档过长。

        OutlineAgent 比 CompanyAnalyzerAgent 更依赖文档结构，
        所以这里保留更多章节，并且优先保留重要章节。
        """

        compact = {
            "title": document_ir.get("title"),
            "source_type": document_ir.get("source_type"),
            "summary": document_ir.get("summary"),
            "sections": [],
            "tables": [],
        }

        sections = document_ir.get("sections") or []
        selected_sections = self._select_important_sections(
            sections=sections,
            max_count=30,
        )

        for section in selected_sections:
            compact["sections"].append(
                {
                    "heading": section.get("heading"),
                    "level": section.get("level"),
                    "content": self._truncate(section.get("content") or "", 1200),
                    "bullets": (section.get("bullets") or [])[:10],
                }
            )

        tables = document_ir.get("tables") or []

        for table in tables[:8]:
            compact["tables"].append(
                {
                    "title": table.get("title"),
                    "rows": (table.get("rows") or [])[:10],
                }
            )

        return compact


    def _validate_outline(self, outline: Outline) -> None:
        """
        对 PPTOutline 做基础校验。
        """

        if not outline.slides:
            raise ValueError("PPTOutline.slides 不能为空")

        # 修正 total_slides
        if outline.total_slides != len(outline.slides):
            outline.total_slides = len(outline.slides)

        page_numbers = [slide.page for slide in outline.slides]

        if len(page_numbers) != len(set(page_numbers)):
            raise ValueError(f"PPTOutline 中存在重复页码：{page_numbers}")

        sorted_pages = sorted(page_numbers)

        if sorted_pages[0] != 1:
            raise ValueError(f"PPTOutline 页码必须从 1 开始：{page_numbers}")

        expected_pages = list(range(1, len(outline.slides) + 1))

        if sorted_pages != expected_pages:
            raise ValueError(
                f"PPTOutline 页码不连续，当前页码：{page_numbers}，期望：{expected_pages}"
            )

        for slide in outline.slides:
            if not slide.title.strip():
                raise ValueError(f"第 {slide.page} 页 title 不能为空")

            if not slide.page_role.strip():
                raise ValueError(f"第 {slide.page} 页 page_role 不能为空")

            if not slide.summary.strip():
                raise ValueError(f"第 {slide.page} 页 summary 不能为空")
            
    def _select_important_sections(
        self,
        sections: list[Dict[str, Any]],
        max_count: int = 30,
    ) -> list[Dict[str, Any]]:
        """
        优先选择对 PPT 大纲有帮助的章节。

        不直接使用 sections[:30]，避免真正重要的业务章节被前面的目录、说明、声明挤掉。
        """

        important_keywords = [
            "公司", "概览", "简介", "背景",
            "行业", "市场", "趋势", "空间",
            "痛点", "问题", "挑战", "需求",
            "业务", "产品", "服务", "方案",
            "技术", "优势", "壁垒", "创新", "工艺",
            "应用", "场景", "客户", "案例",
            "团队", "研发", "投入", "专利",
            "产能", "量产", "规划", "路线图", "进展",
            "融资", "资金", "用途",
            "风险", "问题", "总结", "结论",
            "投后", "月度", "管理", "跟踪",
        ]

        important_sections = []
        normal_sections = []

        for section in sections:
            heading = str(section.get("heading") or "")

            if any(keyword in heading for keyword in important_keywords):
                important_sections.append(section)
            else:
                normal_sections.append(section)

        selected = []

        for section in important_sections:
            if section not in selected:
                selected.append(section)

            if len(selected) >= max_count:
                return selected

        for section in normal_sections:
            if section not in selected:
                selected.append(section)

            if len(selected) >= max_count:
                return selected

        return selected

    def _truncate(self, text: str, max_len: int) -> str:
        """截断文本到指定长度。"""
        if not text:
            return ""

        text = str(text)

        if len(text) <= max_len:
            return text

        return text[:max_len] + "..."

    
