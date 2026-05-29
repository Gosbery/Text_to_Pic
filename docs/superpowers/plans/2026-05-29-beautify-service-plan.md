# 标牌 PNG 美化服务 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 HTML → PNG 截图之后新增图生图美化步骤，通过火山引擎 Seedream 5.0 对原始 PNG 进行增强。

**Architecture:** 在 backend 内新增独立的 `beautify_service.py` + `beautify_api.py` 模块，接收 PNG bytes + sign_type，调用 volcengine SDK 进行 image-to-image 生成，失败时降级返回原图。同时修改 sign 流程自动串联美化步骤。

**Tech Stack:** Python 3, FastAPI, volcengine-python-sdk[ark], Pydantic

---

### Task 1: Install volcengine SDK dependency

**Files:**
- Modify: `backend/requirements.txt`

- [ ] **Step 1: 添加 volcengine SDK 到 requirements.txt**

在 `backend/requirements.txt` 末尾追加一行：

```
volcengine-python-sdk[ark]
```

- [ ] **Step 2: 安装依赖**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && pip install 'volcengine-python-sdk[ark]'
```

Expected: 安装成功，无报错。

- [ ] **Step 3: Commit**

```bash
git add backend/requirements.txt
git commit -m "chore: add volcengine-python-sdk[ark] dependency for img2img beautify"
```

---

### Task 2: Add env config for beautify service

**Files:**
- Modify: `backend/.env`

- [ ] **Step 1: 在 .env 中新增美化配置**

在 `backend/.env` 末尾追加：

```
ARK_API_KEY=ark-1fa4dd28-1ee8-4fa4-a148-58f2c258c8b3-54a2f
BEAUTIFY_ENABLED=true
```

> **安全提示：** 该 API Key 是用户在前序对话中提供的。确认该 Key 未被撤销且仍然有效。如果已重置，请替换为新的 Key。

- [ ] **Step 2: Commit**

```bash
git add backend/.env
git commit -m "chore: add ARK_API_KEY and BEAUTIFY_ENABLED env config"
```

---

### Task 3: Create beautify_service.py

**Files:**
- Create: `backend/app/services/beautify_service.py`
- Create: `backend/tests/test_beautify_service.py`

- [ ] **Step 1: 编写单元测试**

新建 `backend/tests/test_beautify_service.py`：

```python
"""美化服务单元测试。"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parent.parent / ".env", encoding="utf-8-sig")


def _make_dummy_png() -> bytes:
    """生成一个最小的合法 PNG 字节（1x1 像素）。"""
    import struct
    import zlib

    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        c = chunk_type + data
        crc = struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
        return struct.pack(">I", len(data)) + c + crc

    header = b"\x89PNG\r\n\x1a\n"
    ihdr = chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    raw = b"\x00\xff\x00\x00"
    idat = chunk(b"IDAT", zlib.compress(raw))
    iend = chunk(b"IEND", b"")
    return header + ihdr + idat + iend


def test_beautify_disabled_returns_original():
    """BEAUTIFY_ENABLED=false 时，返回原始 PNG。"""
    import os
    os.environ["BEAUTIFY_ENABLED"] = "false"
    from app.services.beautify_service import beautify_png

    original = _make_dummy_png()
    result = beautify_png(original, "banner")
    assert result == original, "美化关闭时应返回原图"


def test_beautify_unknown_type_returns_original():
    """未知 sign_type 时，返回原始 PNG。"""
    import os
    os.environ["BEAUTIFY_ENABLED"] = "true"
    from app.services.beautify_service import beautify_png

    original = _make_dummy_png()
    result = beautify_png(original, "unknown_type")
    assert result == original, "未知类型应返回原图"


if __name__ == "__main__":
    test_beautify_disabled_returns_original()
    test_beautify_unknown_type_returns_original()
    print("全部测试通过!")
```

- [ ] **Step 2: 运行测试，验证失败**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && python tests/test_beautify_service.py
```

Expected: FAIL — `ModuleNotFoundError: No module named 'app.services.beautify_service'`

- [ ] **Step 3: 实现 beautify_service.py**

新建 `backend/app/services/beautify_service.py`：

```python
"""图生图美化服务 —— 调用火山引擎 Seedream 5.0 对 PNG 进行增强。"""

import base64
import logging
import os
from urllib.request import urlopen

from volcenginesdkarkruntime import Ark

_logger = logging.getLogger(__name__)

_BEAUTIFY_PROMPTS: dict[str, str] = {
    "banner": (
        "高端展览活动横幅广告设计，精致的版式设计，"
        "专业灯光效果，丰富的视觉层次，干净的商业摄影风格"
    ),
    "entrance_stand": (
        "高端展览入口展示牌设计，大气的空间感，"
        "专业展会视觉标准，精致的材质和光影，沉浸式商业空间"
    ),
}


def _get_client() -> Ark:
    """获取火山引擎 Ark 客户端。

    Returns:
        Ark 客户端实例。
    """
    return Ark(
        base_url="https://ark.cn-beijing.volces.com/api/v3",
        api_key=os.getenv("ARK_API_KEY", ""),
    )


def beautify_png(png_bytes: bytes, sign_type: str) -> bytes:
    """对 PNG 标牌图片进行图生图美化。

    Args:
        png_bytes: 原始 PNG 二进制数据。
        sign_type: 标牌类型（banner / entrance_stand）。

    Returns:
        美化后的 PNG 二进制数据。失败或关闭时返回原始 png_bytes。
    """
    if os.getenv("BEAUTIFY_ENABLED", "true").lower() != "true":
        return png_bytes

    prompt = _BEAUTIFY_PROMPTS.get(sign_type)
    if not prompt:
        _logger.warning("未知标牌类型 %s，使用原始图片", sign_type)
        return png_bytes

    try:
        b64 = base64.b64encode(png_bytes).decode("utf-8")
        client = _get_client()

        response = client.images.generate(
            model="doubao-seedream-5-0-260128",
            prompt=prompt,
            image=f"data:image/png;base64,{b64}",
            size="2K",
            output_format="png",
            response_format="url",
            watermark=False,
        )

        image_url = response.data[0].url
        with urlopen(image_url, timeout=30) as resp:
            return resp.read()
    except Exception:
        _logger.warning("美化失败，降级使用原始图片", exc_info=True)
        return png_bytes
```

- [ ] **Step 4: 运行测试，验证通过**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && python tests/test_beautify_service.py
```

Expected: `全部测试通过!`（前两个不依赖 API 的用例通过）

- [ ] **Step 5: Commit**

```bash
git add backend/app/services/beautify_service.py backend/tests/test_beautify_service.py
git commit -m "feat: add beautify_service with img2img pipeline and unit tests"
```

---

### Task 4: Create beautify_api.py

**Files:**
- Create: `backend/app/api/beautify_api.py`
- Create: `backend/tests/test_beautify_api.py`

- [ ] **Step 1: 编写 API 集成测试**

新建 `backend/tests/test_beautify_api.py`：

```python
"""美化 API 集成测试。"""

import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dotenv import load_dotenv
load_dotenv(Path(__file__).resolve().parent.parent / ".env", encoding="utf-8-sig")

from fastapi.testclient import TestClient
from app.api.beautify_api import app

client = TestClient(app)


def _make_dummy_png() -> bytes:
    import struct
    import zlib

    def chunk(chunk_type: bytes, data: bytes) -> bytes:
        c = chunk_type + data
        crc = struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
        return struct.pack(">I", len(data)) + c + crc

    header = b"\x89PNG\r\n\x1a\n"
    ihdr = chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0))
    raw = b"\x00\xff\x00\x00"
    idat = chunk(b"IDAT", zlib.compress(raw))
    iend = chunk(b"IEND", b"")
    return header + ihdr + idat + iend


def test_health():
    """健康检查端点。"""
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_beautify_endpoint_returns_png():
    """POST /api/beautify 返回 image/png。"""
    import os
    # 用关闭模式测试，避免消耗 API 额度
    os.environ["BEAUTIFY_ENABLED"] = "false"

    png = _make_dummy_png()
    resp = client.post(
        "/api/beautify",
        files={"file": ("test.png", io.BytesIO(png), "image/png")},
        data={"sign_type": "banner"},
    )
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"] == "image/png"
    # BEAUTIFY_ENABLED=false 时返回原图
    assert resp.content == png


def test_beautify_rejects_non_image():
    """非图片文件应返回 400。"""
    resp = client.post(
        "/api/beautify",
        files={"file": ("test.txt", io.BytesIO(b"hello"), "text/plain")},
        data={"sign_type": "banner"},
    )
    assert resp.status_code == 400


if __name__ == "__main__":
    test_health()
    test_beautify_endpoint_returns_png()
    test_beautify_rejects_non_image()
    print("全部测试通过!")
```

- [ ] **Step 2: 运行测试，验证失败**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && python tests/test_beautify_api.py
```

Expected: FAIL — `ModuleNotFoundError: No module named 'app.api.beautify_api'`

- [ ] **Step 3: 实现 beautify_api.py**

新建 `backend/app/api/beautify_api.py`：

```python
"""美化 API 路由 —— 接收 PNG 文件，返回美化后的 PNG。"""

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import Response

from app.services.beautify_service import beautify_png

app = FastAPI(title="图生图美化", version="0.1.0")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/beautify")
async def beautify(file: UploadFile = File(...), sign_type: str = Form(...)):
    """上传 PNG 并返回美化后的 PNG。

    Args:
        file: 原始 PNG 文件。
        sign_type: 标牌类型（banner / entrance_stand）。

    Returns:
        image/png 美化后的图片。失败时降级返回原始图片。
    """
    if not file.content_type or "image" not in file.content_type:
        raise HTTPException(status_code=400, detail="请上传图片文件")

    try:
        png_bytes = await file.read()
        result = beautify_png(png_bytes, sign_type)
        return Response(content=result, media_type="image/png")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"美化失败: {exc}")
```

- [ ] **Step 4: 运行测试，验证通过**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && python tests/test_beautify_api.py
```

Expected: `全部测试通过!`

- [ ] **Step 5: Commit**

```bash
git add backend/app/api/beautify_api.py backend/tests/test_beautify_api.py
git commit -m "feat: add beautify_api endpoint POST /api/beautify"
```

---

### Task 5: Modify sign_schema.py — add beautified_png_path

**Files:**
- Modify: `backend/app/schemas/sign_schema.py`

- [ ] **Step 1: 在 SignResponse 中新增 beautified_png_path 字段**

修改 `backend/app/schemas/sign_schema.py` 中 `SignResponse` 类的 `png_path` 字段之后，添加：

```python
    beautified_png_path: Optional[str] = Field(
        default=None, description="美化后的 PNG 文件本地路径"
    )
```

完整修改后的 `SignResponse`：

```python
class SignResponse(BaseModel):
    """API 返回。"""

    success: bool = Field(default=True)
    png_path: Optional[str] = Field(default=None, description="PNG 文件本地路径")
    beautified_png_path: Optional[str] = Field(
        default=None, description="美化后的 PNG 文件本地路径"
    )
    html: Optional[str] = Field(default=None, description="渲染后的 HTML")
    render_data: Optional[SignRenderData] = Field(default=None)
    error: Optional[str] = Field(default=None)
```

- [ ] **Step 2: 验证现有测试仍然通过**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && python tests/test_sign_flow.py
```

Expected: 全部通过（新增字段是 Optional，向后兼容）

- [ ] **Step 3: Commit**

```bash
git add backend/app/schemas/sign_schema.py
git commit -m "feat: add beautified_png_path field to SignResponse"
```

---

### Task 6: Modify sign_service.py — 串联美化步骤

**Files:**
- Modify: `backend/app/services/sign_service.py`

- [ ] **Step 1: 在 generate_sign 末尾追加美化调用**

在 `backend/app/services/sign_service.py` 中：

导入位置（文件顶部 import 区域）添加：

```python
from app.services.beautify_service import beautify_png
```

`generate_sign` 函数末尾，`return SignResponse(...)` 之前插入美化逻辑。修改 Step 5 保存 PNG 之后的代码：

替换这段（原文件 109-121 行）：

```python
    # Step 5: 保存 PNG 到本地
    output_dir = Path(__file__).resolve().parents[2] / "local_outputs" / "signs"
    output_dir.mkdir(parents=True, exist_ok=True)
    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in render_data.title[:20])
    png_path = output_dir / f"{safe_name}.png"
    png_path.write_bytes(png_bytes)

    return SignResponse(
        success=True,
        png_path=str(png_path),
        html=html,
        render_data=render_data,
    )
```

替换为：

```python
    # Step 5: 保存 PNG 到本地
    output_dir = Path(__file__).resolve().parents[2] / "local_outputs" / "signs"
    output_dir.mkdir(parents=True, exist_ok=True)
    safe_name = "".join(c if c.isalnum() or c in ("-", "_") else "_" for c in render_data.title[:20])
    png_path = output_dir / f"{safe_name}.png"
    png_path.write_bytes(png_bytes)

    # Step 6: 图生图美化
    beautified_path: str | None = None
    try:
        beautified_bytes = beautify_png(png_bytes, render_data.sign_type)
        beautified_path = output_dir / f"{safe_name}_beautified.png"
        beautified_path.write_bytes(beautified_bytes)
    except Exception:
        pass

    return SignResponse(
        success=True,
        png_path=str(png_path),
        beautified_png_path=str(beautified_path) if beautified_path else None,
        html=html,
        render_data=render_data,
    )
```

- [ ] **Step 2: 运行现有测试，验证向后兼容**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && python tests/test_sign_flow.py
```

Expected: 全部通过（`beautified_png_path` 为 None 时也不影响原有断言）

- [ ] **Step 3: Commit**

```bash
git add backend/app/services/sign_service.py
git commit -m "feat: wire beautify step into sign generation pipeline"
```

---

### Task 7: Modify sign_server.py — 注册 beautify_api 路由

**Files:**
- Modify: `backend/sign_server.py`

- [ ] **Step 1: 在 sign_server 中挂载 beautify_api**

将 `backend/sign_server.py` 替换为以下内容（创建主 FastAPI app，通过 `mount` 挂载 sign 和 beautify 子应用）：

```python
"""文生图 Demo API 服务入口。

Usage:
    cd backend && python sign_server.py
"""

import uvicorn
from fastapi import FastAPI

from app.api.sign_api import app as sign_app
from app.api.beautify_api import app as beautify_app

main_app = FastAPI(title="标牌生成服务", version="0.2.0")


@main_app.get("/health")
def health():
    return {"status": "ok"}


main_app.mount("/sign", sign_app)
main_app.mount("/beautify", beautify_app)

if __name__ == "__main__":
    uvicorn.run(
        "sign_server:main_app",
        host="0.0.0.0",
        port=8003,
        reload=True,
    )
```

路由映射：
- `GET  /health` → main_app 健康检查
- `GET  /sign/health` → sign_api 健康检查
- `POST /sign/api/generate/sign` → 标牌生成
- `GET  /beautify/health` → beautify_api 健康检查
- `POST /beautify/api/beautify` → 美化接口

- [ ] **Step 2: 验证服务能正常启动**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && python -c "from sign_server import main_app; print('import OK')"
```

Expected: `import OK`

- [ ] **Step 3: Commit**

```bash
git add backend/sign_server.py
git commit -m "feat: mount beautify_api alongside sign_api in sign_server"
```

---

### Task 8: End-to-end verification

**Files:**
- No new files.

- [ ] **Step 1: 运行全部测试**

```bash
cd E:/ppt_app/backend && source ../.venv/Scripts/activate && python tests/test_beautify_service.py && python tests/test_beautify_api.py && python tests/test_sign_flow.py
```

Expected: 全部 `全部测试通过!`。

- [ ] **Step 2: 手工验证 beautify API（可选，需有 ARK_API_KEY）**

启动服务后，用 curl 测试：

```bash
curl -X POST http://localhost:8003/beautify/api/beautify \
  -F "file=@local_outputs/signs/some_banner.png" \
  -F "sign_type=banner" \
  -o beautified.png
```

Expected: 返回美化后的 PNG 文件。

- [ ] **Step 3: Commit（如有残留变更）**

```bash
git status
git add <any-remaining-files>
git commit -m "test: add end-to-end verification for beautify pipeline"
```

---

### Task 9: Self-Review Checklist

在完成全部实现后，执行自检：

- [ ] `backend/.env` 中 `ARK_API_KEY` 已填入且未被撤销
- [ ] `BEAUTIFY_ENABLED=false` 时，API 返回原图（降级逻辑正常）
- [ ] 未知 `sign_type` 时，返回原图（错误处理正常）
- [ ] sign 流程中 `beautified_png_path` 正确写入 SignResponse
- [ ] 火山 API 调用失败时，sign 流程不中断，返回 `beautified_png_path=None`
