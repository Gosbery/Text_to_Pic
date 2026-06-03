"""sign_service 状态返回测试。"""

from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.schemas.sign_schema import ColorScheme, SignRenderData, SignRequest
from app.services import sign_service


def _dummy_render_data() -> SignRenderData:
    """构造固定渲染数据。"""
    return SignRenderData(
        sign_type="entrance_stand",
        style="business",
        title="入场须知",
        subtitle="2026 年度盛典",
        body_items=["测试文案"],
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


def test_generate_sign_returns_degraded_status() -> None:
    """当美化阶段降级时，接口应返回最终文件和 degraded 状态。"""
    request = SignRequest(prompt="测试", width_mm=210, height_mm=297)
    fake_png = b"\x89PNG\r\n\x1a\nFAKE"

    class _FakeAgent:
        """替代真实 Agent，避免外部 LLM 依赖。"""

        def generate(self, _prompt: str) -> SignRenderData:
            """返回固定渲染数据。"""
            return _dummy_render_data()

    with patch.object(sign_service, "SignAgent", return_value=_FakeAgent()):
        with patch.object(sign_service, "_render_html", return_value="<html><head></head><body>demo</body></html>"):
            with patch.object(sign_service, "_screenshot_html", return_value=fake_png):
                with patch.object(sign_service, "_apply_beautify_pipeline", return_value=(fake_png, "degraded")):
                    resp = sign_service.generate_sign(request)

    assert resp.success is True
    assert resp.beautify_status == "degraded"
    assert resp.png_path
    assert Path(resp.png_path).exists()


if __name__ == "__main__":
    test_generate_sign_returns_degraded_status()
    print("全部测试通过！")
