# backend/app/parsers/material_parser.py

from pathlib import Path
from typing import Any, Dict

from app.parsers.md_parser import parse_markdown
from app.parsers.docx_parser import parse_docx
from app.core.local_recorder import save_json_record


def parse_material(file_path: str) -> Dict[str, Any]:
    path = Path(file_path)
    suffix = path.suffix.lower()

    if suffix == ".md":
        document_ir = parse_markdown(file_path)
        save_json_record("document_ir", document_ir, file_path)
        return document_ir

    if suffix == ".docx":
        document_ir = parse_docx(file_path)
        save_json_record("document_ir", document_ir, file_path)
        return document_ir

    if suffix == ".txt":
        document_ir = parse_txt(file_path)
        save_json_record("document_ir", document_ir, file_path)
        return document_ir

    raise ValueError(f"暂不支持的文件类型：{suffix}")


def parse_txt(file_path: str) -> Dict[str, Any]:
    path = Path(file_path)
    text = path.read_text(encoding="utf-8")

    return {
        "title": path.stem,
        "source_type": "txt",
        "summary": None,
        "sections": [
            {
                "level": 1,
                "heading": path.stem,
                "content": text,
                "bullets": [],
            }
        ],
        "tables": [],
        "images": [],
    }
