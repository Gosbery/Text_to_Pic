from typing import List,Optional
from pydantic import BaseModel, Field

class CompanyAnalysis(BaseModel):
    """
    公司/行业分析结果。
    后续 DeckPlannerAgent 会根据这个结果决定 PPT 应该讲什么。
    """

    company_name: Optional[str] = Field(
        default=None,
        description="公司名称，如果文档中没有明确出现，可以为空"
    )

    industry: str = Field(
        description="行业分类，例如 化工， 计算机"
    )

    company_type: str = Field(
        description="公司类型，例如 it_service_provider、materials_manufacturer、platform_company、solution_provider、manufacturer、unknown"
    )

    bussiness_model: Optional[str] = Field(
        default=None,
         description="商业模式，例如 ToB服务、产品销售、项目制交付、SaaS订阅、制造销售等"
    )

    core_businesses: List[str] = Field(
        default_factory=list,
        description="核心业务列表"
    )

    products_or_services: List[str] = Field(
        default_factory=list,
        description="产品或服务列表"
    )

    business_keywords: List[str] = Field(
        default_factory=list,
        description="业务关键词、行业关键词"
    )

    suggested_focus: List[str] = Field(
        default_factory=list,
        description="生成 PPT 时建议重点讲的内容"
    )

    suggested_slide_roles: List[str] = Field(
        default_factory=list,
        description="建议出现的页面角色，例如 company_overview、core_services、solution_architecture"
    )

    unsuitable_topics: List[str] = Field(
        default_factory=list,
        description="不适合这家公司 PPT 继续讲的主题，用于避免跑偏"
    )

    confidence: float = Field(
        default=0.0,
        ge=0.0,
        le=1.0,
        description="分析置信度，0-1"
    )

    reasoning_summary: str = Field(
        default="",
        description="简短解释为什么这么判断"
    )