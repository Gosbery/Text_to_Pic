"""快速测试美化流程 v2 —— 测试新 prompt 的文字保持效果。"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parent.parent / ".env", encoding="utf-8-sig")

from app.services.beautify_service import beautify_png

input_dir = Path(__file__).resolve().parents[1] / "local_outputs" / "signs"
png_files = list(input_dir.glob("*.png"))

# 过滤掉之前的美化输出
png_files = [f for f in png_files if "_beautified" not in f.stem]

if not png_files:
    print("没有找到原始 PNG 文件。")
    sys.exit(1)

for input_path in png_files:
    print(f"\n{'='*60}")
    print(f"输入: {input_path.name} ({input_path.stat().st_size:,} bytes)")
    png_bytes = input_path.read_bytes()
    sign_type = "banner" if "开业" in input_path.name or "横幅" in input_path.name else "entrance_stand"
    print(f"类型: {sign_type}")

    print("调用 Seedream 5.0...")
    result = beautify_png(png_bytes, sign_type)

    output_path = input_dir / f"{input_path.stem}_beautified_v2.png"
    output_path.write_bytes(result)

    changed = result != png_bytes
    print(f"美化: {'成功' if changed else '降级(原图)'} → {output_path.name} ({output_path.stat().st_size:,} bytes)")
