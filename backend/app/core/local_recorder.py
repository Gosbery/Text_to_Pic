import json
import shutil
from datetime import datetime
from pathlib import Path
from typing import Any, Optional


LOCAL_OUTPUT_DIR = Path(__file__).resolve().parents[2] / "local_outputs"
_RUN_DIRS: dict[str, Path] = {}


def _safe_stem(value: str) -> str:
    """生成可用于本地目录和文件名的安全名称。

    Args:
        value: 原始路径或名称。

    Returns:
        清理后的文件名主体，最长保留 80 个字符。
    """
    stem = Path(value).stem
    safe = "".join(char if char.isalnum() or char in ("-", "_", ".") else "_" for char in stem)
    return safe[:80] or "record"


def start_output_run(source_path: str) -> Path:
    """为一次执行创建本地输出 run 目录。

    Args:
        source_path: 原始上传文件路径。

    Returns:
        本次执行对应的 run 目录路径。
    """
    source_stem = _safe_stem(source_path)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
    run_dir = LOCAL_OUTPUT_DIR / f"{source_stem}_{timestamp}"
    run_dir.mkdir(parents=True, exist_ok=True)
    _RUN_DIRS[source_stem] = run_dir
    return run_dir


def _get_output_run(source_path: Optional[str]) -> Path:
    """获取当前源文件对应的 run 目录。

    Args:
        source_path: 原始上传文件路径。

    Returns:
        已创建或按需创建的 run 目录路径。
    """
    source_stem = _safe_stem(source_path) if source_path else "records"
    if source_stem not in _RUN_DIRS:
        start_output_run(source_path or source_stem)
    return _RUN_DIRS[source_stem]


def save_json_record(category: str, payload: Any, source_path: Optional[str] = None) -> Path:
    """把 JSON 可序列化结果保存到本次执行的本地输出目录。

    Args:
        category: 输出类别目录名，例如 document_ir 或 company_analysis。
        payload: 需要保存的对象，支持普通字典和 Pydantic 模型。
        source_path: 原始上传文件路径，用于按文件名归档输出。

    Returns:
        实际写入的 JSON 文件路径。
    """
    output_dir = _get_output_run(source_path) / category
    output_dir.mkdir(parents=True, exist_ok=True)

    output_path = output_dir / f"{category}.json"

    if hasattr(payload, "model_dump"):
        payload = payload.model_dump(mode="json")
    elif hasattr(payload, "dict"):
        payload = payload.dict()

    output_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2, default=str),
        encoding="utf-8",
    )
    return output_path


def save_text_record(
    category: str,
    content: str,
    source_path: Optional[str] = None,
    file_name: Optional[str] = None,
) -> Path:
    """把文本内容保存到本次执行的本地输出目录。

    Args:
        category: 输出类别目录名，例如 html。
        content: 需要写入文件的文本内容。
        source_path: 原始上传文件路径，用于复用同一次 run 目录。
        file_name: 输出文件名，默认使用 category.html。

    Returns:
        实际写入的文本文件路径。
    """
    output_dir = _get_output_run(source_path) / category
    output_dir.mkdir(parents=True, exist_ok=True)

    output_path = output_dir / (file_name or f"{category}.html")
    output_path.write_text(content, encoding="utf-8")
    return output_path


def save_binary_record(
    category: str,
    content: bytes,
    source_path: Optional[str] = None,
    file_name: Optional[str] = None,
) -> Path:
    """把二进制内容保存到本次执行的本地输出目录。

    Args:
        category: 输出类别目录名，例如 pptx。
        content: 需要写入文件的二进制内容。
        source_path: 原始上传文件路径，用于复用同一次 run 目录。
        file_name: 输出文件名，默认使用 category.bin。

    Returns:
        实际写入的二进制文件路径。
    """
    output_dir = _get_output_run(source_path) / category
    output_dir.mkdir(parents=True, exist_ok=True)

    output_path = output_dir / (file_name or f"{category}.bin")
    output_path.write_bytes(content)
    return output_path


def save_uploaded_file(source_path: str) -> Path:
    """把上传源文件复制到本次执行的本地输出归档目录。

    Args:
        source_path: 上传源文件路径。

    Returns:
        复制后的本地归档文件路径。
    """
    source = Path(source_path)
    output_dir = _get_output_run(source_path) / "uploads"
    output_dir.mkdir(parents=True, exist_ok=True)

    output_path = output_dir / source.name
    if source.resolve() != output_path.resolve():
        shutil.copy2(source, output_path)
    return output_path
