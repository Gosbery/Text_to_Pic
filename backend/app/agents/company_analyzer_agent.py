import json
import os
from pathlib import Path
from typing import Any, Dict, Optional

from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage
from app.core.local_recorder import save_json_record
from app.schemas.company_schema import CompanyAnalysis

class CompanyAnalyzerAgent:
    """
    公司/行业分析Agent

    输入：
        - DocumentIR
        - 用户输入
        - 文档摘要
    
    输出:
        - CompanyAnalysis
    
    
    作用：
        后续 outline_agent / deck_planner_agent 会根据这个结果决定：
        - 这份 PPT 适合讲什么
        - 不适合讲什么
        - 应该采用哪些页面角色 
    """
    def __init__(
            self,
            model: Optional[str] = None,
            api_key: Optional[str] = None,
            base_url: Optional[str] = None,
            prompt_path: Optional[str] = None,
    ):
        self.model = model or os.getenv("LLM_MODEL", "qwen3.6-plus")
        self.api_key = api_key or os.getenv("LLM_API_KEY") or os.getenv("DASHSCOPE_API_KEY")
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
            api_key = self.api_key,
            base_url=self.base_url,
             temperature=0.2,
            )
        
        self.structured_llm = self.llm.with_structured_output(CompanyAnalysis)

        # 获取system prompt
        if prompt_path is None:
            prompt_path = str(
                Path(__file__).resolve().parent.parent
                / "prompts"
                / "company_analyzer_prompt.md"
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
    
    def _build_messages(
        self,
        document_ir: Dict[str, Any],
        user_requirement:Optional[str],
    )-> list[dict[str, str]]:
         input_payload = {
              "user_requirement": user_requirement,
              "document_ir": self._compact_document_ir(document_ir),
         }

         return [
              {"role": "system", "content": self.system_prompt},
              {
                   "role": "user",
                   "content": json.dumps(input_payload, ensure_ascii=False),
              },
         ]

    def _compact_document_ir(self, document_ir: Dict[str, Any]) -> Dict[str, Any]:
        """
        压缩 DocumentIR，避免整个 Word 文档太长导致模型上下文爆掉。

        这里第一版只取：
        - title
        - source_type
        - sections 的 heading/content/bullets
        - tables 的前8行
        """
        compact = {
             "title": document_ir.get("title"),
             "source_type": document_ir.get("source_type"),
             "summary":document_ir.get("summary"),
             "sections": [],
             "tables": [],
        }

        sections = document_ir.get("sections") or []

        for section in sections[:20]:
             compact["sections"].append(
                  {
                    "heading": section.get("heading"),
                    "level": section.get("level"),
                    "content": self._truncate(section.get("content") or "", 1200),
                    "bullets": (section.get("bullets") or [])[:8],
                  }
             )

        tables = document_ir.get("tables") or []
        
        for table in tables[:5]:
             compact["tables"].append(
                  {
                    "title": table.get("title"),
                    "rows": (table.get("rows") or [])[:8],
                  }
             )

        return compact

    def _truncate(self, text: str, max_len: int) -> str:
        """截断文本到指定长度。

        Args:
            text: 需要截断的文本。
            max_len: 最大保留字符数。

        Returns:
            截断后的文本；如果输入为空，则返回空字符串。
        """
        if not text:
            return ""

        text = str(text)
        if len(text) <= max_len:
            return text

        return text[:max_len] + "..."

    def analyze(
            self,
            document_ir: Dict[str, Any],
            user_requirement: Optional[str] = None,
    )-> CompanyAnalysis:
        """
        分析公司行业和业务类型。

        Args:
            document_ir:
                统一文档结构，例如 md/docx 解析后的 DocumentIR。

            user_requirement:
                用户原始需求，例如：
                “帮我根据这个 Word 做一份企业介绍 PPT”。
        Returns:
            CompanyAnalysis
        """
        compact_doc = self._compact_document_ir(document_ir)

        input_payload = {
            "user_requirement": user_requirement,
            "document_ir": compact_doc,
        }

        messages = [
            SystemMessage(content=self.system_prompt),
            HumanMessage(
                content=(
                    "请根据下面的文档信息分析公司行业、公司类型和适合 PPT 展示的重点。\n\n"
                    f"{json.dumps(input_payload, ensure_ascii=False, indent=2)}"
                )
            ),
            
        ]

        analysis = self.structured_llm.invoke(messages)
        save_json_record("company_analysis", analysis, document_ir.get("title"))
        return analysis
