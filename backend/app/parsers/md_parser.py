# backend/app/parsers/md_parser.py

from pathlib import Path
from typing import Any, Dict, List


def parse_markdown(file_path: str) -> Dict[str, Any]:
    """解析 Markdown 文件为统一的文档结构。

    Args:
        file_path: Markdown 文件路径。

    Returns:
        包含标题、来源类型、章节、表格和图片信息的文档结构字典。
    """
    path = Path(file_path)
    text = path.read_text(encoding="utf-8")

    sections: List[Dict[str, Any]] = []
    current_section = None

    for line in text.splitlines():
        line = line.strip()

        if not line:
            continue

        if line.startswith("#"):
            level = len(line) - len(line.lstrip("#"))
            heading = line.lstrip("#").strip()

            current_section = {
                "level": level,
                "heading": heading,
                "content": "",
                "bullets": [],
            }

            sections.append(current_section)

        elif line.startswith("- ") or line.startswith("* "):
            if current_section is None:
                current_section = {
                    "level": 1,
                    "heading": "未命名章节",
                    "content": "",
                    "bullets": [],
                }
                sections.append(current_section)

            current_section["bullets"].append(line[2:].strip())

        else:
            if current_section is None:
                current_section = {
                    "level": 1,
                    "heading": "正文",
                    "content": "",
                    "bullets": [],
                }
                sections.append(current_section)

            if current_section["content"]:
                current_section["content"] += "\n" + line
            else:
                current_section["content"] = line

    title = sections[0]["heading"] if sections else path.stem

    return {
        "title": title,
        "source_type": "md",
        "summary": None,
        "sections": sections,
        "tables": [],
        "images": [],
    }
