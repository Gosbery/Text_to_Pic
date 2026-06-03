"""文生图 Demo 数据模型。"""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class SignRequest(BaseModel):
    """用户请求 —— 一句话描述 + 可选尺寸。"""

    prompt: str = Field(
        description="用户输入的一句话描述，如'帮我做一个科技公司年会入场立牌'"
    )
    width_mm: float = Field(
        default=210.0,
        description="物料宽度(mm)，默认 A4 竖版宽度",
    )
    height_mm: float = Field(
        default=297.0,
        description="物料高度(mm)，默认 A4 竖版高度",
    )


class ColorScheme(BaseModel):
    """配色方案。"""

    primary: str = Field(default="#1a73e8", description="主色")
    accent: str = Field(default="#ffd54f", description="强调色")
    bg: str = Field(default="#ffffff", description="背景色")
    text: str = Field(default="#333333", description="正文色")


class SignRenderData(BaseModel):
    """LLM 生成的结构化渲染数据，直接灌入 Jinja2 模板。"""

    sign_type: Literal["entrance_stand", "banner"] = Field(
        description="物料类型"
    )
    design_variant: Literal["standard", "industrial_totem"] = Field(
        default="standard",
        description="立牌结构：standard 常规展架 / industrial_totem 工业异形导视牌",
    )
    style: Literal["business", "tech", "festive", "minimal"] = Field(
        default="business",
        description="设计风格",
    )
    title: str = Field(description="主标题")
    subtitle: Optional[str] = Field(default=None, description="副标题")
    body_items: List[str] = Field(
        default_factory=list,
        description="要点列表，每条 ≤ 30 字",
    )
    footer: Optional[str] = Field(default=None, description="底部信息")
    org_name: Optional[str] = Field(default=None, description="机构/公司名称")
    event_name: Optional[str] = Field(default=None, description="活动名称")
    color_scheme: ColorScheme = Field(
        default_factory=ColorScheme,
        description="配色方案",
    )
    decorations: List[str] = Field(
        default_factory=list,
        description="装饰元素: gradient_top_bar / numbered_circles / left_border / geometric_rings",
    )


class SignResponse(BaseModel):
    """API 返回。"""

    success: bool = Field(default=True)
    png_path: Optional[str] = Field(default=None, description="最终交付 PNG 文件本地路径")
    beautify_status: Optional[Literal["applied", "degraded", "skipped"]] = Field(
        default=None,
        description="美化状态：applied / degraded / skipped",
    )
    html: Optional[str] = Field(default=None, description="渲染后的 HTML")
    render_data: Optional[SignRenderData] = Field(default=None)
    error: Optional[str] = Field(default=None)
