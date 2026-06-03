"""工业异形入口立牌测试。"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.schemas.sign_schema import ColorScheme, SignRenderData
from app.services import sign_service


def _make_factory_sign_data() -> SignRenderData:
    """构造工厂入口立牌渲染数据。

    Args:
        无。

    Returns:
        工业异形入口立牌的结构化数据。
    """

    return SignRenderData(
        sign_type="entrance_stand",
        style="business",
        title="入场须知",
        subtitle="安全生产 规范入厂",
        body_items=[
            "车辆减速慢行",
            "进入厂区请登记",
            "请佩戴安全帽",
            "严禁烟火",
            "非工作人员禁止入内",
        ],
        footer="安全生产",
        org_name="某机加工有限公司",
        color_scheme=ColorScheme(
            primary="#006bb6",
            accent="#ffffff",
            bg="#f2f4f5",
            text="#ffffff",
        ),
        decorations=["numbered_circles"],
    )


def test_factory_gate_prompt_selects_industrial_totem() -> None:
    """工厂门口场景应自动选择工业异形立牌。

    Args:
        无。

    Returns:
        无。
    """

    render_data = _make_factory_sign_data()

    sign_service._apply_context_defaults(
        render_data,
        "给新建机加工工厂大门口设计一个入场须知牌",
    )

    assert render_data.design_variant == "industrial_totem"


def test_large_factory_sign_render_size_is_capped() -> None:
    """大型实体立牌渲染时应保留比例并限制长边像素。

    Args:
        无。

    Returns:
        无。
    """

    assert sign_service._fit_render_dimensions(800, 2500) == (640, 2000)


def test_industrial_totem_body_item_is_shortened_for_single_line() -> None:
    """工业立牌长正文应缩短为适合单行展示的短句。

    Args:
        无。

    Returns:
        无。
    """

    render_data = _make_factory_sign_data()
    render_data.design_variant = "industrial_totem"
    render_data.body_items = ["进入厂区请主动登记并严格遵守门卫安排"]

    sign_service._optimize_text_for_no_wrap(render_data)

    assert render_data.body_items == ["进入厂区请主动登记并严…"]


def test_industrial_totem_template_has_premium_factory_structure() -> None:
    """工业异形模板应包含蓝白侧翼、斜切顶和厚底座。

    Args:
        无。

    Returns:
        无。
    """

    render_data = _make_factory_sign_data()
    render_data.design_variant = "industrial_totem"

    html = sign_service._render_html(render_data, width_px=640, height_px=2000)

    assert 'class="industrial-totem"' in html
    assert 'class="totem-wing"' in html
    assert 'class="totem-crown"' in html
    assert 'class="totem-base"' in html
    assert '<span class="totem-rule-text no-wrap">车辆减速慢行</span>' in html


def test_industrial_totem_mask_preserves_full_shell() -> None:
    """工业立牌掩码应保留完整主壳，避免模型文字残影和拼接框。

    Args:
        无。

    Returns:
        无。
    """

    render_data = _make_factory_sign_data()
    render_data.design_variant = "industrial_totem"
    html = sign_service._render_html(render_data, width_px=640, height_px=2000)

    mask_html = sign_service._build_text_mask_html(html, sign_type="entrance_stand")

    assert ".totem-shell, .totem-shell::after, .totem-crown," in mask_html
    assert ".totem-wing, .totem-wing::before, .totem-wing::after" in mask_html
