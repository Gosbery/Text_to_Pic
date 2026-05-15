import json
import os
from pathlib import Path
from typing import Any, Dict, Optional, Union

from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage

from app.core.local_recorder import save_json_record
from app.schemas.slide_schema import DeckSpec, SlideSpec
from app.schemas.company_schema import CompanyAnalysis

class SlideSpecAgent:
    """
    SlideSpec 生成 Agent。

    输入：
        - DocumentIR
        - EnhancedPPTOutline
        - CompanyAnalysis / DocumentAnalysis
        - DesignSpec，可选

    输出：
        - DeckSpec

    作用：
        把“PPT 大纲”转换成“HTML Renderer 可以直接渲染的结构化页面数据”。
    """

    def __init__(
            self,
            model: Optional[str] = None,
            api_key: Optional[str] = None,
            base_url: Optional[str] = None,
            prompt_path: Optional[str] = None,
            ):

        self.model = model or os.getenv("LLM_MODEL", "qwen3.6-plus")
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

        self.structured_llm = self.llm.with_structured_output(DeckSpec)

        if prompt_path is None:
            prompt_path = str(
                Path(__file__).resolve().parent.parent
                / "prompts"
                / "slide_spec_prompt.md"
            )

        self.system_prompt = self._load_prompt(prompt_path)

    def _load_prompt(self, prompt_path: str) -> str:
        """从指定路径加载提示词文件内容。

        Args:
            prompt_path: 提示词文件路径。

        Returns:
            提示词文件的文本内容。

        Raises:
            FileNotFoundError: 当提示词文件不存在时抛出。
        """
        path = Path(prompt_path)

        if not path.exists():
            raise FileNotFoundError(f"Prompt 文件不存在：{prompt_path}")

        return path.read_text(encoding="utf-8")
    
    def generate_deck_spec(
            self,
            document_ir: Dict[str, Any],
            ppt_outline: Union[Dict[str, Any], Any],
            company_analysis: Optional[Union[CompanyAnalysis,Dict[str, Any]]] = None,
            user_requirement: Optional[str] = None,
    )-> DeckSpec:
        """生成整份 PPT 的 DeckSpec。

        Args:
            document_ir: 文档解析后的结构化内容。
            ppt_outline: EnhancedPPTOutline，大纲中已包含每页 title、summary、layout、variant 等信息。
            company_analysis: 公司类文档的分析结果，可选。
            document_analysis: 通用文档分析结果，可选。
            design_spec: 设计规范，可选。
            user_requirement: 用户原始需求，可选。

        Returns:
            DeckSpec: 整份 PPT 的可渲染结构化数据。
        """
        messages = self._build_messages(
            document_ir=document_ir,
            ppt_outline=ppt_outline,
            company_analysis=company_analysis,
            user_requirement=user_requirement
        )

        deck_spec = self.structured_llm.invoke(messages)

        self._validate_deck_spec(
            deck_spec=deck_spec,
            ppt_outline=ppt_outline
        )

        save_json_record(
            "deck_spec",
            deck_spec,
            document_ir.get("source_path") or document_ir.get("title"),
        )

        return deck_spec



    def _build_messages(
        self,
        document_ir: Dict[str, Any],
        ppt_outline: Union[Dict[str, Any], Any],
        company_analysis: Optional[Union[CompanyAnalysis,Dict[str,Any]]],
        user_requirement: Optional[str],
    ) -> list[Any]:
        """构建生成 DeckSpec 所需的模型消息。

        Args:
            document_ir: 文档解析后的结构化内容。
            ppt_outline: PPT 大纲数据，包含每页标题、摘要、布局和变体等信息。
            company_analysis: 公司类文档的分析结果，可选。
            document_analysis: 通用文档分析结果，可选。
            design_spec: 设计规范，可选。
            user_requirement: 用户原始需求，可选。

        Returns:
            list[Any]: 发送给模型的消息列表。
        """

        input_payload = {
            "user_requirement": user_requirement,
            "document_ir": self._compact_document_ir(document_ir),
            "ppt_outline": self._dump_model_or_dict(ppt_outline),
            "company_analysis": self._dump_model_or_dict(company_analysis),
        }

        return [
            SystemMessage(content=self.system_prompt),
            HumanMessage(
                content=(
                    "请根据下面输入生成 DeckSpec。\n\n"
                    "注意：\n"
                    "1. 不要重新规划 PPT 大纲。\n"
                    "2. 不要改变页数和页面顺序。\n"
                    "3. 不要随意改变每页 layout。\n"
                    "4. 你的任务是把每页大纲拆成可渲染的 blocks 内容块。\n"
                    "5. 没有材料支撑的数据必须写“材料未提供”，不要编造。\n\n"
                    f"{json.dumps(input_payload, ensure_ascii=False, indent=2)}"
                )
            ),
        ]
        


    def _compact_document_ir(self, document_ir: Dict[str, Any]) -> Dict[str, Any]:
        """
        压缩 DocumentIR。

        SlideSpecAgent 需要根据原文档抽取具体内容，
        所以这里比 CompanyAnalyzerAgent 保留更多章节和表格。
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
            max_count=40,
        )

        for section in selected_sections:
            compact["sections"].append(
                {
                    "heading": section.get("heading"),
                    "level": section.get("level"),
                    "content": self._truncate(section.get("content") or "", 1600),
                    "bullets": (section.get("bullets") or [])[:12],
                }
            )

        tables = document_ir.get("tables") or []

        for table in tables[:12]:
            compact["tables"].append(
                {
                    "title": table.get("title"),
                    "rows": (table.get("rows") or [])[:12],
                }
            )

        return compact
    
    def _select_important_sections(
            self,
            sections: list[Dict[str, Any]],
            max_count: int = 40,
    ) -> list[Dict[str, Any]]:
        """
        选择对生成 SlideSpec 有用的章节。

        这里不能简单 sections[:40]，否则可能把核心业务、风险、资金用途这些关键章节漏掉。
        """

        important_keywords = [
            "摘要", "结论", "核心",
            "公司", "概览", "基本信息",
            "行业", "市场", "趋势", "空间",
            "痛点", "问题", "挑战", "需求",
            "业务", "产品", "服务", "方案",
            "技术", "优势", "壁垒", "工艺", "创新",
            "应用", "场景", "客户", "案例",
            "团队", "研发", "投入", "专利",
            "产能", "量产", "规划", "路线图", "进展",
            "融资", "资金", "用途",
            "风险", "矩阵", "预警", "跟踪",
            "投后", "管理", "建议", "行动",
            "总结", "综合评级", "持有策略",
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

    
    def _dump_model_or_dict(self, obj: Any) -> Optional[Dict[str, Any]]:
        """将 Pydantic 模型或字典转换为普通字典。

        Args:
            obj: 待转换对象，支持 None、dict 或带 model_dump 方法的 Pydantic 模型。

        Returns:
            转换后的普通字典；当 obj 为 None 时返回 None。

        Raises:
            TypeError: 传入对象不是 None、dict 或 Pydantic 模型时抛出。
        """

        if obj is None:
            return None

        if hasattr(obj, "model_dump"):
            try:
                obj = obj.model_dump(mode="json")
            except TypeError:
                obj = obj.model_dump()

        if isinstance(obj, dict):
            return {
                str(key): self._dump_serializable_value(value)
                for key, value in obj.items()
            }

        raise TypeError(f"不支持的对象类型：{type(obj)}")

    def _dump_serializable_value(self, value: Any) -> Any:
        """递归转换消息载荷中的嵌套对象。

        Args:
            value: 待转换的任意字段值。

        Returns:
            可被 JSON 序列化的普通 Python 值。

        Raises:
            TypeError: 嵌套对象无法转换为普通值时抛出。
        """

        if hasattr(value, "model_dump"):
            try:
                value = value.model_dump(mode="json")
            except TypeError:
                value = value.model_dump()

        if isinstance(value, dict):
            return {
                str(key): self._dump_serializable_value(item)
                for key, item in value.items()
            }

        if isinstance(value, list):
            return [self._dump_serializable_value(item) for item in value]

        if isinstance(value, tuple):
            return [self._dump_serializable_value(item) for item in value]

        if value is None or isinstance(value, (str, int, float, bool)):
            return value

        raise TypeError(f"不支持的对象类型：{type(value)}")

    def _validate_deck_spec(
            self,
            deck_spec: DeckSpec,
            ppt_outline: Union[Dict[str, Any], Any],
    ) -> None:
        """
        校验 DeckSpec 是否和 PPTOutline 基本一致。
        """

        if not deck_spec.slides:
            raise ValueError("DeckSpec.slides 不能为空")

        outline_dict = self._dump_model_or_dict(ppt_outline)
        outline_slides = outline_dict.get("slides") or []

        if outline_slides and len(deck_spec.slides) != len(outline_slides):
            raise ValueError(
                f"DeckSpec 页数与 PPTOutline 不一致："
                f"{len(deck_spec.slides)} != {len(outline_slides)}"
            )

        page_numbers = [slide.page for slide in deck_spec.slides]

        if len(page_numbers) != len(set(page_numbers)):
            raise ValueError(f"DeckSpec 中存在重复页码：{page_numbers}")

        sorted_pages = sorted(page_numbers)

        if sorted_pages[0] != 1:
            raise ValueError(f"DeckSpec 页码必须从 1 开始：{page_numbers}")

        expected_pages = list(range(1, len(deck_spec.slides) + 1))

        if sorted_pages != expected_pages:
            raise ValueError(
                f"DeckSpec 页码不连续，当前页码：{page_numbers}，期望：{expected_pages}"
            )

        # 校验 layout 尽量和大纲保持一致
        if outline_slides:
            outline_layout_map = {
                int(slide.get("page")): slide.get("layout")
                for slide in outline_slides
                if slide.get("page") is not None
            }

            for slide in deck_spec.slides:
                expected_layout = outline_layout_map.get(slide.page)

                if expected_layout and slide.layout != expected_layout:
                    raise ValueError(
                        f"第 {slide.page} 页 layout 与 PPTOutline 不一致："
                        f"{slide.layout} != {expected_layout}"
                    )

        for slide in deck_spec.slides:
            if not slide.title.strip():
                raise ValueError(f"第 {slide.page} 页 title 不能为空")

            if not slide.layout.strip():
                raise ValueError(f"第 {slide.page} 页 layout 不能为空")

            if not slide.page_role.strip():
                raise ValueError(f"第 {slide.page} 页 page_role 不能为空")


    def _truncate(self, text: str, max_len: int) -> str:
        """
        截断文本，避免上下文过长。
        """

        if not text:
            return ""

        text = str(text)

        if len(text) <= max_len:
            return text

        return text[:max_len] + "..."
