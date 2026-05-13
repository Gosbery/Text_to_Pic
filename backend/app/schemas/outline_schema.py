from typing import Any, List, Literal, Optional

from pydantic import BaseModel, Field, model_validator


class OutlineSlide(BaseModel):
    """
    PPT 大纲中的单页规划。
    这里只决定“这一页讲什么”，不决定具体布局和视觉样式。
    """

    page: int = Field(description="页码，从 1 开始")

    page_role: str = Field(
        description=(
            "页面角色，例如 cover、company_overview、industry_background、pain_points、"
            "technology_advantage、product_matrix、application_scenarios、team_intro、"
            "capacity_planning、roadmap、risk_analysis、summary"
        )
    )

    title: str = Field(description="这一页的标题")

    summary: str = Field(
        description="这一页要讲的内容摘要，供后续 slide_planner_agent 和 slide_spec_agent 使用"
    )

    key_message: Optional[str] = Field(
        default=None,
        description="这一页最想让观众记住的一句话",
    )

    source_sections: List[str] = Field(
        default_factory=list,
        description="这一页主要参考 DocumentIR 中的哪些章节标题",
    )

    must_include: List[str] = Field(
        default_factory=list,
        description="这一页必须包含的关键信息点",
    )

    avoid: List[str] = Field(
        default_factory=list,
        description="这一页需要避免讲的内容",
    )

    layout: Literal[
        "cover",
        "agenda",
        "section",
        "title_content",
        "two_column",
        "three_cards",
        "four_cards",
        "data_insight",
        "product_matrix",
        "application_grid",
        "funding_allocation",
        "risk_matrix",
        "timeline",
        "roadmap",
        "summary",
    ] = Field(
        description=(
            "当前页采用的页面版式：cover=封面，agenda=目录，section=章节分隔页，"
            "title_content=标题加正文，two_column=左右双栏，three_cards=三卡片，"
            "four_cards=四卡片，data_insight=数据洞察页，product_matrix=产品矩阵，"
            "application_grid=应用场景网格，funding_allocation=资金用途分配，"
            "risk_matrix=风险矩阵，timeline=时间线，roadmap=路线图，summary=总结页"
        )
    )

    variant: Optional[str] = Field(
        default=None,
        description="当前页的版式变体，例如 tech_metric_cards、big_number_with_trend、three_risk_cards",
    )

    content_type: Optional[str] = Field(
        default=None,
        description="当前页内容类型，例如 market_analysis、technology_advantage、risk_analysis",
    )

    visual_priority: Optional[str] = Field(
        default=None,
        description="当前页视觉重点，例如 highlight_metrics、show_timeline、show_matrix、show_comparison",
    )


class Outline(BaseModel):
    """
    整份 PPT 的大纲规划。
    包含全局叙事信息和每一页的单页规划。
    """

    ppt_title: str = Field(description="整份 PPT 的标题")

    ppt_type: Optional[str] = Field(
        default=None,
        description="PPT 类型，例如投后管理报告、企业介绍或融资路演",
    )

    target_audience: Optional[str] = Field(
        default=None,
        description="目标受众，例如投资人、管理层或客户",
    )

    narrative: Optional[str] = Field(
        default=None,
        description="整份 PPT 的叙事主线",
    )

    total_slides: int = Field(description="PPT 总页数")

    slides: List[OutlineSlide] = Field(
        default_factory=list,
        description="每一页的 PPT 大纲规划",
    )

    @model_validator(mode="before")
    @classmethod
    def _fill_missing_counts_and_pages(cls, data: Any) -> Any:
        """补齐模型返回中缺失的总页数和页码。

        Args:
            data: Pydantic 解析前收到的原始数据。

        Returns:
            补齐 total_slides 和 slide.page 后的数据。
        """
        if not isinstance(data, dict):
            return data

        slides = data.get("slides") or []
        if "total_slides" not in data:
            data["total_slides"] = len(slides)

        for index, slide in enumerate(slides, start=1):
            if isinstance(slide, dict) and "page" not in slide:
                slide["page"] = index

        return data
