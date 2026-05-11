# backend/app/parsers/docx_parser.py

from pathlib import Path
from typing import Any, Dict, List

from docx import Document


def parse_docx(file_path: str) -> Dict[str, Any]:
    path = Path(file_path)
    doc = Document(file_path)

    sections: List[Dict[str, Any]] = []
    tables: List[Dict[str, Any]] = []

    current_section = None

    for paragraph in doc.paragraphs:
        text = paragraph.text.strip()

        if not text:
            continue

        style_name = paragraph.style.name if paragraph.style else ""

        if style_name.startswith("Heading"):
            level = _parse_heading_level(style_name)

            current_section = {
                "level": level,
                "heading": text,
                "content": "",
                "bullets": [],
            }

            sections.append(current_section)

        else:
            if current_section is None:
                current_section = {
                    "level": 1,
                    "heading": "正文",
                    "content": "",
                    "bullets": [],
                }
                sections.append(current_section)

            # 简单判断项目符号
            if text.startswith("•") or text.startswith("-"):
                current_section["bullets"].append(
                    text.lstrip("•").lstrip("-").strip()
                )
            else:
                if current_section["content"]:
                    current_section["content"] += "\n" + text
                else:
                    current_section["content"] = text

    for index, table in enumerate(doc.tables):
        rows = []

        for row in table.rows:
            rows.append([cell.text.strip() for cell in row.cells])

        tables.append(
            {
                "title": f"table_{index + 1}",
                "rows": rows,
            }
        )

    title = sections[0]["heading"] if sections else path.stem

    return {
        "title": title,
        "source_type": "docx",
        "summary": None,
        "sections": sections,
        "tables": tables,
        "images": [],
    }


def _parse_heading_level(style_name: str) -> int:
    """
    Heading 1 -> 1
    Heading 2 -> 2
    标题 1 -> 1 这种中文样式后面可以再增强
    """
    parts = style_name.split()

    for part in parts:
        if part.isdigit():
            return int(part)

    return 1