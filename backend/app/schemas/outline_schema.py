from typing import List, Optional
from pydantic import BaseModel, Field

class Outline(BaseModel):
    """
    PPT 大纲中的单页规划。
    这里只决定“这一页讲什么”，不决定具体布局和样式。
    """

    page: int = Field(description="页码， 从1开始")

    page_role: str = Field(
        description=(
            "页面角色，例如 cover、company_overview、industry_background、pain_points、"
            "technology_advantage、product_matrix、application_scenarios、team_intro、"
            "capacity_planning、roadmap、summary"
        )
    )

    title: str = Field(description="这一页标题")

    summary: str = Field(
        description="这一页要讲的内容摘要，给后续 slide_planner_agent 和 slide_spec_agent 使用"
    )

    key_message: Optional[str] = Field(
        default=None,
        description="这一页最想让观众记住的话"
    )

    source_sections: List[str] = Field(
        default_factory=list,
        description="这一页主要参考了 DocumentIR 里的哪些章节标题"
    )
