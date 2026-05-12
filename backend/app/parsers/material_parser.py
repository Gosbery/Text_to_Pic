# backend/app/parsers/material_parser.py

from pathlib import Path
from typing import Any, Dict

from app.parsers.md_parser import parse_markdown
from app.parsers.docx_parser import parse_docx
from app.core.local_recorder import save_json_record, save_uploaded_file


def parse_material(file_path: str) -> Dict[str, Any]:
    """解析用户上传材料并保存解析结果。

    Args:
        file_path: 待解析的材料文件路径，支持 md、docx 和 txt。

    Returns:
        统一后的 DocumentIR 字典。

    Raises:
        ValueError: 文件类型不在当前支持范围内。
    """
    path = Path(file_path)
    suffix = path.suffix.lower()
    save_uploaded_file(file_path)

    if suffix == ".md":
        document_ir = parse_markdown(file_path)
        document_ir["source_path"] = str(path)
        save_json_record("document_ir", document_ir, file_path)
        return document_ir

    if suffix == ".docx":
        document_ir = parse_docx(file_path)
        document_ir["source_path"] = str(path)
        save_json_record("document_ir", document_ir, file_path)
        return document_ir

    if suffix == ".txt":
        document_ir = parse_txt(file_path)
        document_ir["source_path"] = str(path)
        save_json_record("document_ir", document_ir, file_path)
        return document_ir

    raise ValueError(f"暂不支持的文件类型：{suffix}")


def parse_txt(file_path: str) -> Dict[str, Any]:
    """把纯文本文件解析成基础 DocumentIR 结构。

    Args:
        file_path: 待解析的 txt 文件路径。

    Returns:
        包含标题、章节、表格和图片字段的 DocumentIR 字典。
    """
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
