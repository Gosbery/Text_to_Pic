"""文生图 Agent —— 一句话 → 结构化渲染数据。"""

import json
import os
import re
from pathlib import Path
from typing import Optional

from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage

from app.core.local_recorder import save_json_record
from app.schemas.sign_schema import SignRenderData


class SignAgent:
    """文生图内容生成 Agent。

    输入：用户一句话需求
    输出：SignRenderData（结构化渲染数据）
    """

    def __init__(
        self,
        model: Optional[str] = None,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        prompt_path: Optional[str] = None,
    ):
        self.model = model or os.getenv("LLM_MODEL", "qwen3.6_plus")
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
            temperature=0.7,
        )

        if prompt_path is None:
            prompt_path = str(
                Path(__file__).resolve().parent.parent
                / "prompts"
                / "sign_prompt.md"
            )

        self.system_prompt = self._load_prompt(prompt_path)

    def _load_prompt(self, prompt_path: str) -> str:
        """加载 prompt 文件。"""
        path = Path(prompt_path)
        if not path.exists():
            raise FileNotFoundError(f"Prompt 文件不存在：{prompt_path}")
        return path.read_text(encoding="utf-8")

    def _extract_json(self, text: str) -> str:
        """从 LLM 返回的文本中提取 JSON 块。"""
        # 尝试提取 markdown ```json ... ``` 块
        match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text)
        if match:
            return match.group(1)
        # 尝试直接找 { ... }
        match = re.search(r"\{[\s\S]*\}", text)
        if match:
            return match.group(0)
        return text

    def generate(self, prompt: str) -> SignRenderData:
        """根据用户一句话生成结构化渲染数据。

        Args:
            prompt: 用户输入的一句话描述。

        Returns:
            SignRenderData
        """
        messages = [
            SystemMessage(content=self.system_prompt),
            HumanMessage(content=prompt),
        ]

        response = self.llm.invoke(messages)
        raw_text = response.content if hasattr(response, "content") else str(response)

        json_str = self._extract_json(raw_text)
        data = json.loads(json_str)

        render_data = SignRenderData.model_validate(data)

        self._validate(render_data)

        save_json_record(
            "sign_render_data",
            render_data,
            prompt[:30],
        )

        return render_data

    def _validate(self, data: SignRenderData) -> None:
        """基础校验：确保必填字段不为空。"""
        if not data.title.strip():
            raise ValueError("SignRenderData.title 不能为空")
        if len(data.body_items) < 1:
            raise ValueError("SignRenderData.body_items 至少需要 1 条")
        for i, item in enumerate(data.body_items):
            if len(item) > 40:
                data.body_items[i] = item[:40]
