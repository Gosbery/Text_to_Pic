from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, model_validator

class ContentBlock(BaseModel):
    """
    通用内容块。
    不同 block type 使用不同字段。
    title / content 不是每种 block 都必填。
    """

    type: Literal[
        "text",
        "bullet_list",
        "metric",
        "card",
        "table",
        "timeline",
        "risk",
        "budget",
        "scenario",
        "quote",
        "image",
        "chart",
        "conclusion",
        "action"
    ] = Field(description="内容块类型")

    title: Optional[str] = Field(default=None, description="内容块标题")
    content: Optional[str] = Field(default=None, description="正文内容")

    bullets: List[str] = Field(default_factory=list, description="要点列表")

    value: Optional[str] = Field(default=None, description="指标值，例如 214%、6000万")
    description: Optional[str] = Field(default=None, description="指标说明")

    headers: List[str] = Field(default_factory=list, description="表格表头")
    rows: List[List[str]] = Field(default_factory=list, description="表格行")

    items: List[Dict[str, Any]] = Field(
        default_factory=list,
        description=(
            "复杂内容项，例如卡片、风险、时间线、预算、场景。"
            "risk 类型可使用 name、level、probability、impact、mitigation 等字段。"
        )
    )

    source: Optional[str] = Field(default=None, description="来源章节或表格")
    meta: Dict[str, Any] = Field(default_factory=dict, description="额外信息")

    @model_validator(mode="before")
    @classmethod
    def normalize_items(cls, data: Any) -> Any:
        """兼容模型把 items 返回为字符串数组的情况。

        Args:
            data: ContentBlock 的原始输入数据。

        Returns:
            规范化后的 ContentBlock 输入数据；当 items 中出现字符串时，
            会转为包含 title 和 content 的字典，避免 Pydantic 校验失败。
        """
        if not isinstance(data, dict):
            return data

        items = data.get("items")
        if not isinstance(items, list):
            return data

        normalized_items = []
        for index, item in enumerate(items, start=1):
            if isinstance(item, dict):
                normalized_items.append(item)
                continue

            normalized_items.append(
                {
                    "title": f"要点 {index}",
                    "content": str(item),
                }
            )

        data["items"] = normalized_items
        return data

    @model_validator(mode="after")
    def validate_by_type(self):
        """
        根据不同 block type 做轻量校验。
        不要所有字段都强制要求。
        """

        if self.type == "text":
            if not self.content:
                raise ValueError("text block 必须有 content")

        if self.type == "bullet_list":
            if not self.bullets:
                raise ValueError("bullet_list block 必须有 bullets")

        if self.type == "metric":
            if not self.value:
                raise ValueError("metric block 必须有 value")

        if self.type == "table":
            if not self.headers or not self.rows:
                raise ValueError("table block 必须有 headers 和 rows")

        if self.type in ["card", "timeline", "risk", "budget", "scenario"]:
            if not self.items:
                raise ValueError(f"{self.type} block 必须有 items")

        return self
    
class SlideSpec(BaseModel):
    """
    单页 PPT 的结构化规格。
    用于描述一页幻灯片的角色、版式、内容块和来源引用。
    """

    id: str = Field(description="slide ID，例如 slide_001")
    page: int = Field(description="页码，从 1 开始")

    page_role: Optional[str] = Field(default=None, description="页面角色，可选")
    layout: str = Field(description="页面版式")
    variant: Optional[str] = Field(
        default=None,
        description="页面版式变体，例如 investment_cover、tech_metric_cards、three_risk_cards",
    )
    content_type: Optional[str] = Field(
        default=None,
        description="页面内容类型，例如 company_overview、market_analysis、risk_analysis",
    )
    visual_priority: Optional[str] = Field(
        default=None,
        description="页面视觉重点，例如 highlight_metrics、show_timeline、show_matrix",
    )

    title: str = Field(description="页面标题")
    subtitle: Optional[str] = Field(default=None, description="页面副标题")
    key_message: Optional[str] = Field(default=None, description="当前页核心信息")

    blocks: List[ContentBlock] = Field(
        default_factory=list,
        description="当前页的内容块"
    )

    source_refs: List[str] = Field(
        default_factory=list,
        description="当前页引用的 DocumentIR 章节、表格或其他来源",
    )
    speaker_note: Optional[str] = Field(default=None, description="当前页演讲备注")

    @model_validator(mode="after")
    def validate_slide(self):
        """校验单页规格的基础必填项。

        Returns:
            校验通过后的当前 SlideSpec 实例。

        Raises:
            ValueError: 标题、版式或非封面页内容块缺失时抛出。
        """
        if not self.title.strip():
            raise ValueError("Slide title 不能为空")

        if not self.layout.strip():
            raise ValueError("Slide layout 不能为空")

        # 封面页可以没有 blocks
        if self.layout != "cover" and not self.blocks:
            raise ValueError(f"第 {self.page} 页不是 cover，但 blocks 为空")

        return self

class DeckSpec(BaseModel):
    """整份 PPT 的可渲染结构化数据。"""

    @model_validator(mode="before")
    @classmethod
    def wrap_slides_list(cls, data: Any) -> Any:
        """兼容模型只返回 slides 数组的情况。

        Args:
            data: 模型返回的原始 DeckSpec 数据。

        Returns:
            DeckSpec 可校验的数据结构。
        """
        if isinstance(data, list):
            return {
                "ppt_title": "未命名 PPT",
                "ppt_type": "presentation",
                "slides": data,
            }

        return data

    ppt_title: str = Field(description="PPT 标题。")

    ppt_type: str = Field(description="PPT 类型，例如路演、尽调报告或产品介绍。")

    target_audience: Optional[str] = Field(default=None, description="目标受众，可选。")

    narrative: Optional[str] = Field(default=None, description="整份 PPT 的叙事主线，可选。")

    slides: List[SlideSpec] = Field(default_factory=list, description="按页顺序排列的幻灯片结构。")

    global_avoid: List[str] = Field(default_factory=list, description="全局需要避免的表达、内容或设计约束。")
    
    metadata: Dict[str, Any] = Field(default_factory=dict, description="额外元数据。")
