"""文生图端到端流程测试。"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent / ".env", encoding="utf-8-sig")

from app.schemas.sign_schema import SignRequest
from app.services.sign_service import generate_sign


def test_entrance_stand() -> None:
    """测试生成入场立牌。"""
    req = SignRequest(
        prompt="帮我做一个科技公司年会入场立牌",
        width_mm=210,
        height_mm=297,
    )
    resp = generate_sign(req)
    assert resp.success, f"生成失败: {resp.error}"
    assert resp.png_path, "png_path 不应为空"
    assert Path(resp.png_path).exists(), f"PNG 文件不存在: {resp.png_path}"
    assert resp.html, "html 不应为空"
    assert resp.render_data, "render_data 不应为空"
    assert resp.render_data.sign_type == "entrance_stand"
    assert resp.beautify_status in ("applied", "degraded", "skipped")
    print(f"PASS: 入场立牌 -> {resp.png_path}")


def test_banner() -> None:
    """测试生成横幅。"""
    req = SignRequest(
        prompt="帮我做一个开业庆典横幅",
        width_mm=600,
        height_mm=200,
    )
    resp = generate_sign(req)
    assert resp.success, f"生成失败: {resp.error}"
    assert resp.png_path, "png_path 不应为空"
    assert Path(resp.png_path).exists(), f"PNG 文件不存在: {resp.png_path}"
    assert resp.render_data, "render_data 不应为空"
    assert resp.render_data.sign_type == "banner"
    assert resp.beautify_status in ("applied", "degraded", "skipped")
    print(f"PASS: 横幅 -> {resp.png_path}")


if __name__ == "__main__":
    test_entrance_stand()
    test_banner()
    print("全部测试通过！")
