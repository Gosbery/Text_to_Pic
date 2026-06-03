"""入口立牌模板回归测试。"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.schemas.sign_schema import ColorScheme, SignRenderData
from app.services.sign_service import _render_html


def _make_entrance_stand_data() -> SignRenderData:
    """构造入口立牌模板测试数据。

    Args:
        无。

    Returns:
        用于渲染入口立牌 HTML 的 SignRenderData。
    """
    return SignRenderData(
        sign_type="entrance_stand",
        style="business",
        title="入场须知",
        subtitle="2026 年度盛典",
        body_items=[
            "请凭电子入场券或工牌有序入场",
            "场内禁止吸烟，请勿携带危险物品",
            "请将手机调至静音，保持会场安静",
        ],
        org_name="某科技有限公司",
        event_name="2026年度盛典",
        color_scheme=ColorScheme(
            primary="#0d6fd1",
            accent="#1ec6f3",
            bg="#ffffff",
            text="#3d4652",
        ),
        decorations=["gradient_top_bar", "numbered_circles"],
    )


def test_entrance_stand_title_and_footer_keep_single_line() -> None:
    """入口立牌标题和页脚品牌文案应避免被随意断行。

    Args:
        无。

    Returns:
        无。
    """
    html = _render_html(_make_entrance_stand_data(), width_px=794, height_px=1123)

    assert ".no-wrap {" in html
    assert "white-space: nowrap;" in html
    assert "word-break: keep-all;" in html
    assert '<div class="main-title no-wrap">入场须知</div>' in html
    assert '<div class="sub no-wrap">2026 年度盛典</div>' in html
    assert '<span class="no-wrap">某科技有限公司 · 2026年度盛典</span>' in html
