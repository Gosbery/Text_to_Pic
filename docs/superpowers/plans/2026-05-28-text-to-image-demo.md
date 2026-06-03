# 文生图 Demo 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 一句话生成广告物料 PNG 图片（入场立牌、横幅），流程：用户输入 → LLM 生成结构化数据 → Jinja2 渲染 HTML → Puppeteer 截图 PNG。

**Architecture:** Python Backend 负责 LLM 调用 + HTML 模板渲染，Node Render Service 负责 HTML→PNG 截图。全部新增文件，不修改现有代码。

**Tech Stack:** Python (langchain-openai, pydantic, jinja2, fastapi, uvicorn), Node.js (express, puppeteer)

---

### Task 1: 数据模型 — sign_schema.py

**Files:**
- Create: `backend/app/schemas/sign_schema.py`

- [ ] **Step 1: 写入 schema 定义**

```python
"""文生图 Demo 数据模型。"""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class SignRequest(BaseModel):
    """用户请求 —— 一句话描述 + 可选尺寸。"""

    prompt: str = Field(
        description="用户输入的一句话描述，如'帮我做一个科技公司年会入场立牌'"
    )
    width_mm: float = Field(
        default=210.0,
        description="物料宽度(mm)，默认 A4 竖版宽度",
    )
    height_mm: float = Field(
        default=297.0,
        description="物料高度(mm)，默认 A4 竖版高度",
    )


class ColorScheme(BaseModel):
    """配色方案。"""

    primary: str = Field(default="#1a73e8", description="主色")
    accent: str = Field(default="#ffd54f", description="强调色")
    bg: str = Field(default="#ffffff", description="背景色")
    text: str = Field(default="#333333", description="正文色")


class SignRenderData(BaseModel):
    """LLM 生成的结构化渲染数据，直接灌入 Jinja2 模板。"""

    sign_type: Literal["entrance_stand", "banner"] = Field(
        description="物料类型"
    )
    style: Literal["business", "tech", "festive", "minimal"] = Field(
        default="business",
        description="设计风格",
    )
    title: str = Field(description="主标题")
    subtitle: Optional[str] = Field(default=None, description="副标题")
    body_items: List[str] = Field(
        default_factory=list,
        description="要点列表，每条 ≤ 30 字",
    )
    footer: Optional[str] = Field(default=None, description="底部信息")
    org_name: Optional[str] = Field(default=None, description="机构/公司名称")
    event_name: Optional[str] = Field(default=None, description="活动名称")
    color_scheme: ColorScheme = Field(
        default_factory=ColorScheme,
        description="配色方案",
    )
    decorations: List[str] = Field(
        default_factory=list,
        description="装饰元素: gradient_top_bar / numbered_circles / left_border / geometric_rings",
    )


class SignResponse(BaseModel):
    """API 返回。"""

    success: bool = Field(default=True)
    png_path: Optional[str] = Field(default=None, description="PNG 文件本地路径")
    html: Optional[str] = Field(default=None, description="渲染后的 HTML")
    render_data: Optional[SignRenderData] = Field(default=None)
    error: Optional[str] = Field(default=None)
```

- [ ] **Step 2: 验证 Pydantic 模型可导入**

Run: `cd backend && python -c "from app.schemas.sign_schema import SignRequest, SignRenderData, SignResponse; print('OK')"`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add backend/app/schemas/sign_schema.py
git commit -m "feat(sign): add SignRequest / SignRenderData pydantic models"
```

---

### Task 2: LLM Prompt — sign_prompt.md

**Files:**
- Create: `backend/app/prompts/sign_prompt.md`

- [ ] **Step 1: 写入 prompt 文件**

```markdown
你是一个专业的广告物料设计师。用户会给你一句话需求，你需要生成立牌或横幅的结构化数据。

## 你的任务

1. 先推测：这是什么场合？（年会/展览/婚庆/商务会议/店铺开业...）应该用什么风格？
2. 再创作：生成合适的文案内容（标题、列表要点、底部信息）
3. 最后选装饰：选择合适的装饰元素

## 输出字段说明

- sign_type: "entrance_stand"（立牌，竖版）或 "banner"（横幅，横版）
- style: "business" / "tech" / "festive" / "minimal"
- title: 主标题，8字以内，简洁有力
- subtitle: 副标题，15字以内
- body_items: 要点列表，3-6条，每条不超过25个字。入场须知类要写具体规则，活动宣传类写亮点
- footer: 底部文案，20字以内
- org_name: 从用户输入中提取的组织名称，无法判断时用"某某公司"
- event_name: 从用户输入中提取的活动名称，无法判断时合理推测
- color_scheme:
  - primary: 主色（标题、编号背景等用）
  - accent: 强调色（装饰元素用）
  - bg: 背景色
  - text: 正文色
- decorations: 从以下列表中选择 1-3 个
  - "gradient_top_bar": 顶部渐变条
  - "numbered_circles": 编号圆圈
  - "left_border": 左边框列表
  - "geometric_rings": 几何装饰圆环
  - "gold_line": 金色细线分隔

## 配色建议

- business: 深蓝 primary，白色 bg，稳重专业
- tech: 科技蓝 primary + 亮色 accent，现代感
- festive: 红色/金色系，喜庆氛围
- minimal: 深灰 primary + 白色 bg，极简高级

## 示例

用户: "帮我做一个科技公司年会入场立牌"
输出:
```json
{
  "sign_type": "entrance_stand",
  "style": "tech",
  "title": "入 场 须 知",
  "subtitle": "2026 年会盛典",
  "body_items": [
    "请凭入场券或工作证有序入场",
    "场内禁止吸烟和携带危险物品",
    "请将手机调至静音保持安静",
    "听从工作人员指引勿随意走动"
  ],
  "footer": "期待您的到来，共度美好时光",
  "org_name": "某科技有限公司",
  "event_name": "2026年会盛典",
  "color_scheme": {
    "primary": "#1565c0",
    "accent": "#ffd54f",
    "bg": "#ffffff",
    "text": "#333333"
  },
  "decorations": ["gradient_top_bar", "numbered_circles"]
}
```

请严格以 JSON 格式输出，不要包含任何其他文字。
```

- [ ] **Step 2: Verify file exists and is valid UTF-8**

Run: `python -c "print(open('backend/app/prompts/sign_prompt.md', encoding='utf-8').read()[:50])"`
Expected: prints first 50 chars of the prompt

- [ ] **Step 3: Commit**

```bash
git add backend/app/prompts/sign_prompt.md
git commit -m "feat(sign): add sign agent LLM prompt"
```

---

### Task 3: Sign Agent — sign_agent.py

**Files:**
- Create: `backend/app/agents/sign_agent.py`

- [ ] **Step 1: 写入 agent 代码**

```python
"""文生图 Agent —— 一句话 → 结构化渲染数据。"""

import json
import os
from pathlib import Path
from typing import Optional

from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage

from app.core.local_recorder import save_json_record
from app.schemas.sign_schema import SignRenderData


class SignAgent:
    """文生图内容生成 Agent。

    输入：用户一句话需求
    输出：SignRenderData（结构化渲染数据）
    """

    def __init__(
        self,
        model: Optional[str] = None,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        prompt_path: Optional[str] = None,
    ):
        self.model = model or os.getenv("LLM_MODEL", "qwen3.6_plus")
        self.api_key = (
            api_key
            or os.getenv("LLM_API_KEY")
            or os.getenv("DASHSCOPE_API_KEY")
        )

        self.base_url = base_url or os.getenv(
            "LLM_BASE_URL",
            "https://dashscope.aliyuncs.com/compatible-mode/v1",
        )

        if not self.api_key:
            raise ValueError(
                "缺少 LLM API Key，请设置环境变量 LLM_API_KEY 或 DASHSCOPE_API_KEY"
            )

        self.llm = ChatOpenAI(
            model=self.model,
            api_key=self.api_key,
            base_url=self.base_url,
            temperature=0.7,
        )

        self.structured_llm = self.llm.with_structured_output(SignRenderData)

        if prompt_path is None:
            prompt_path = str(
                Path(__file__).resolve().parent.parent
                / "prompts"
                / "sign_prompt.md"
            )

        self.system_prompt = self._load_prompt(prompt_path)

    def _load_prompt(self, prompt_path: str) -> str:
        """加载 prompt 文件。"""
        path = Path(prompt_path)
        if not path.exists():
            raise FileNotFoundError(f"Prompt 文件不存在：{prompt_path}")
        return path.read_text(encoding="utf-8")

    def generate(self, prompt: str) -> SignRenderData:
        """根据用户一句话生成结构化渲染数据。

        Args:
            prompt: 用户输入的一句话描述。

        Returns:
            SignRenderData
        """
        messages = [
            SystemMessage(content=self.system_prompt),
            HumanMessage(content=prompt),
        ]

        render_data = self.structured_llm.invoke(messages)

        self._validate(render_data)

        save_json_record(
            "sign_render_data",
            render_data,
            prompt[:30],
        )

        return render_data

    def _validate(self, data: SignRenderData) -> None:
        """基础校验：确保必填字段不为空。"""
        if not data.title.strip():
            raise ValueError("SignRenderData.title 不能为空")
        if len(data.body_items) < 1:
            raise ValueError("SignRenderData.body_items 至少需要 1 条")
        for i, item in enumerate(data.body_items):
            if len(item) > 40:
                data.body_items[i] = item[:40]
```

- [ ] **Step 2: 验证导入**

Run: `cd backend && python -c "from app.agents.sign_agent import SignAgent; print('OK')"`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add backend/app/agents/sign_agent.py
git commit -m "feat(sign): add SignAgent for text-to-render-data generation"
```

---

### Task 4: Jinja2 HTML 模板 — entrance_stand.html

**Files:**
- Create: `backend/app/templates/signs/entrance_stand.html`

- [ ] **Step 1: 写入竖版立牌模板**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: {{ width_px }}px; height: {{ height_px }}px;
    font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
    background: {{ color_scheme.bg }};
    display: flex; flex-direction: column;
    overflow: hidden; position: relative;
  }
  /* 顶部渐变条 */
  {% if "gradient_top_bar" in decorations %}
  .top-bar {
    background: linear-gradient(135deg, {{ color_scheme.primary }}, {{ color_scheme.accent }});
    padding: 24px 20px 18px; text-align: center; color: #fff;
  }
  .top-bar .title { font-size: 22px; font-weight: 700; letter-spacing: 3px; }
  .top-bar .subtitle { font-size: 13px; margin-top: 6px; opacity: 0.9; }
  .top-bar .divider { width: 48px; height: 2px; background: #fff; margin: 10px auto 0; opacity: 0.6; }
  {% endif %}

  /* 无渐变条时的备选头部 */
  {% if "gradient_top_bar" not in decorations %}
  .header-plain {
    padding: 24px 20px 10px; text-align: center;
    border-bottom: 1px solid #e0e0e0;
  }
  .header-plain .title { font-size: 22px; font-weight: 700; color: {{ color_scheme.primary }}; letter-spacing: 3px; }
  .header-plain .subtitle { font-size: 13px; color: #888; margin-top: 6px; }
  {% if "gold_line" in decorations %}
  .header-plain .gold-line { width: 60px; height: 1px; background: {{ color_scheme.accent }}; margin: 10px auto 0; }
  {% endif %}
  {% endif %}

  /* 内容区 */
  .body-area {
    flex: 1; padding: 20px 24px;
    display: flex; flex-direction: column; gap: 14px;
    overflow: hidden;
  }

  /* 编号圆圈样式 */
  {% if "numbered_circles" in decorations %}
  .item-row {
    display: flex; align-items: flex-start; gap: 10px;
  }
  .item-num {
    width: 22px; height: 22px; border-radius: 50%;
    background: {{ color_scheme.primary }}; color: #fff;
    text-align: center; line-height: 22px; font-size: 12px;
    flex-shrink: 0; font-weight: 600;
  }
  .item-text { font-size: 13px; color: {{ color_scheme.text }}; line-height: 1.8; padding-top: 1px; }
  {% endif %}

  /* 左边框样式 */
  {% if "left_border" in decorations %}
  .item-left-border {
    padding-left: 12px; border-left: 3px solid {{ color_scheme.primary }};
    font-size: 13px; color: {{ color_scheme.text }}; line-height: 1.8;
  }
  {% endif %}

  /* 底部 */
  .footer-bar {
    padding: 12px 20px; text-align: center;
    font-size: 11px; color: #999;
    border-top: 1px solid #eee;
  }

  /* 几何装饰 */
  {% if "geometric_rings" in decorations %}
  .geo-ring-1 {
    position: absolute; top: -30px; right: -30px;
    width: 100px; height: 100px; border-radius: 50%;
    border: 2px solid {{ color_scheme.primary }}; opacity: 0.08;
  }
  .geo-ring-2 {
    position: absolute; bottom: -40px; left: -40px;
    width: 120px; height: 120px; border-radius: 50%;
    border: 2px solid {{ color_scheme.primary }}; opacity: 0.06;
  }
  {% endif %}
</style>
</head>
<body>
  {% if "geometric_rings" in decorations %}
  <div class="geo-ring-1"></div>
  <div class="geo-ring-2"></div>
  {% endif %}

  {% if "gradient_top_bar" in decorations %}
  <div class="top-bar">
    <div class="title">{{ title }}</div>
    {% if subtitle %}<div class="subtitle">{{ subtitle }}</div>{% endif %}
    <div class="divider"></div>
  </div>
  {% else %}
  <div class="header-plain">
    <div class="title">{{ title }}</div>
    {% if subtitle %}<div class="subtitle">{{ subtitle }}</div>{% endif %}
    {% if "gold_line" in decorations %}<div class="gold-line"></div>{% endif %}
  </div>
  {% endif %}

  <div class="body-area">
    {% for item in body_items %}
    {% if "numbered_circles" in decorations %}
    <div class="item-row">
      <div class="item-num">{{ loop.index }}</div>
      <div class="item-text">{{ item }}</div>
    </div>
    {% elif "left_border" in decorations %}
    <div class="item-left-border">{{ item }}</div>
    {% else %}
    <div class="item-text" style="font-size:13px;color:{{ color_scheme.text }};line-height:1.8;">{{ item }}</div>
    {% endif %}
    {% endfor %}
  </div>

  <div class="footer-bar">
    {% if org_name and event_name %}
    {{ org_name }} · {{ event_name }}
    {% elif footer %}
    {{ footer }}
    {% endif %}
  </div>
</body>
</html>
```

- [ ] **Step 2: 验证模板语法可解析**

Run: `python -c "from jinja2 import Environment; env=Environment(); env.parse(open('backend/app/templates/signs/entrance_stand.html', encoding='utf-8').read()); print('OK')"`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add backend/app/templates/signs/entrance_stand.html
git commit -m "feat(sign): add entrance stand Jinja2 template"
```

---

### Task 5: Jinja2 HTML 模板 — banner.html

**Files:**
- Create: `backend/app/templates/signs/banner.html`

- [ ] **Step 1: 写入横版横幅模板**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: {{ width_px }}px; height: {{ height_px }}px;
    font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
    display: flex; align-items: center; justify-content: center;
    position: relative; overflow: hidden;
  }
  {% if style == "festive" %}
  body { background: linear-gradient(135deg, #c62828, #b71c1c); }
  .main-title { color: #ffd54f; }
  .sub-text { color: rgba(255,255,255,0.85); }
  {% elif style == "tech" %}
  body { background: linear-gradient(135deg, #0d47a1, #1565c0); }
  .main-title { color: #ffffff; }
  .sub-text { color: rgba(255,255,255,0.8); }
  {% else %}
  body { background: {{ color_scheme.bg }}; }
  .main-title { color: {{ color_scheme.primary }}; }
  .sub-text { color: #666; }
  {% endif %}

  .content-box { text-align: center; padding: 20px 30px; position: relative; z-index: 1; }
  .main-title { font-size: 30px; font-weight: 700; letter-spacing: 4px; line-height: 1.4; }
  .sub-text { font-size: 14px; margin-top: 8px; letter-spacing: 2px; }

  {% if style != "festive" and style != "tech" %}
  .left-stripe {
    position: absolute; left: 0; top: 0; bottom: 0; width: 8px;
    background: linear-gradient(180deg, {{ color_scheme.primary }}, {{ color_scheme.accent }});
  }
  {% endif %}

  {% if "geometric_rings" in decorations %}
  .geo-r1 {
    position: absolute; top: -20px; left: -20px;
    width: 80px; height: 80px; border-radius: 50%;
    border: 2px solid rgba(255,255,255,0.15);
  }
  .geo-r2 {
    position: absolute; bottom: -30px; right: -30px;
    width: 100px; height: 100px; border-radius: 50%;
    border: 2px solid rgba(255,255,255,0.1);
  }
  {% endif %}

  .body-items-row {
    display: flex; justify-content: center; gap: 20px;
    margin-top: 16px; flex-wrap: wrap;
  }
  .body-item-tag {
    padding: 4px 14px; border-radius: 16px;
    font-size: 12px; letter-spacing: 1px;
    border: 1px solid currentColor; opacity: 0.8;
  }
</style>
</head>
<body>
  {% if style != "festive" and style != "tech" %}
  <div class="left-stripe"></div>
  {% endif %}

  {% if "geometric_rings" in decorations %}
  <div class="geo-r1"></div>
  <div class="geo-r2"></div>
  {% endif %}

  <div class="content-box">
    {% if subtitle %}
    <div class="sub-text" style="font-size:11px;text-transform:uppercase;letter-spacing:4px;margin-bottom:6px;">{{ subtitle }}</div>
    {% endif %}
    <div class="main-title">{{ title }}</div>
    {% if body_items %}
    <div class="body-items-row">
      {% for item in body_items[:4] %}
      <span class="body-item-tag">{{ item }}</span>
      {% endfor %}
    </div>
    {% endif %}
    <div class="sub-text" style="margin-top:12px;font-size:12px;">
      {% if org_name and event_name %}
      {{ org_name }} · {{ event_name }}
      {% elif footer %}
      {{ footer }}
      {% endif %}
    </div>
  </div>
</body>
</html>
```

- [ ] **Step 2: 验证模板语法**

Run: `python -c "from jinja2 import Environment; env=Environment(); env.parse(open('backend/app/templates/signs/banner.html', encoding='utf-8').read()); print('OK')"`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add backend/app/templates/signs/banner.html
git commit -m "feat(sign): add banner Jinja2 template"
```

---

### Task 6: Sign Service — sign_service.py

**Files:**
- Create: `backend/app/services/sign_service.py`

- [ ] **Step 1: 写入服务代码**

```python
"""文生图服务 —— 串联 Agent + Jinja2 渲染 + Render Service 截图。"""

import json
import os
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen

from jinja2 import Environment, FileSystemLoader

from app.agents.sign_agent import SignAgent
from app.schemas.sign_schema import SignRequest, SignRenderData, SignResponse

_TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "signs"
_jinja_env = Environment(loader=FileSystemLoader(str(_TEMPLATE_DIR)))


def _mm_to_px(mm: float, dpi: int = 96) -> int:
    """毫米转像素（96 DPI 标准屏幕）。"""
    return int(mm / 25.4 * dpi)


def _get_render_service_url() -> str:
    """获取 render-service 基础地址。"""
    return os.getenv("RENDER_SERVICE_URL", "http://localhost:8002").rstrip("/")


def _render_html(data: SignRenderData, width_px: int, height_px: int) -> str:
    """用 Jinja2 渲染 HTML。

    Args:
        data: SignRenderData
        width_px: 画布宽度(px)
        height_px: 画布高度(px)

    Returns:
        完整 HTML 字符串。
    """
    template_name = f"{data.sign_type}.html"
    template = _jinja_env.get_template(template_name)
    return template.render(
        **data.model_dump(),
        width_px=width_px,
        height_px=height_px,
    )


def _screenshot_html(html: str, width_px: int, height_px: int) -> bytes:
    """调用 render-service 把 HTML 截图为 PNG。

    Args:
        html: 完整 HTML 字符串。
        width_px: 视口宽度。
        height_px: 视口高度。

    Returns:
        PNG 二进制数据。

    Raises:
        RuntimeError: render-service 不可用或截图失败。
    """
    payload = json.dumps({
        "html": html,
        "width": width_px,
        "height": height_px,
    }, ensure_ascii=False).encode("utf-8")

    request = Request(
        f"{_get_render_service_url()}/render/png",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urlopen(request, timeout=30) as response:
            if response.status != 200:
                raise RuntimeError(f"render-service 返回 {response.status}")
            return response.read()
    except URLError as exc:
        raise RuntimeError(
            "render-service 未启动，请先在 render-service/prompt-to-png-demo 目录运行 npm run dev"
        ) from exc


def generate_sign(request_data: SignRequest) -> SignResponse:
    """完整的文生图流程。

    Args:
        request_data: SignRequest（prompt + 可选尺寸）。

    Returns:
        SignResponse（含 PNG 本地路径、HTML、render_data）。
    """
    # Step 1: AI 生成结构化数据
    agent = SignAgent()
    render_data = agent.generate(request_data.prompt)

    # Step 2: 计算像素尺寸
    width_px = _mm_to_px(request_data.width_mm)
    height_px = _mm_to_px(request_data.height_mm)

    # Step 3: Jinja2 渲染 HTML
    html = _render_html(render_data, width_px, height_px)

    # Step 4: 调用 render-service 截图
    png_bytes = _screenshot_html(html, width_px, height_px)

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

- [ ] **Step 2: 验证导入**

Run: `cd backend && python -c "from app.services.sign_service import generate_sign; print('OK')"`
Expected: `OK`

- [ ] **Step 3: Commit**

```bash
git add backend/app/services/sign_service.py
git commit -m "feat(sign): add sign_service orchestrating agent + template + screenshot"
```

---

### Task 7: API 端点 — sign_api.py + 启动入口

**Files:**
- Create: `backend/app/api/sign_api.py`
- Create: `backend/sign_server.py`

- [ ] **Step 1: 写入 FastAPI 应用和路由**

```python
"""文生图 API 路由。"""

from fastapi import FastAPI, HTTPException

from app.schemas.sign_schema import SignRequest, SignResponse
from app.services.sign_service import generate_sign

app = FastAPI(title="文生图 Demo", version="0.1.0")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/api/generate/sign", response_model=SignResponse)
def create_sign(request_data: SignRequest) -> SignResponse:
    """一句话生成广告物料图片。

    Args:
        request_data: SignRequest（prompt + 可选尺寸）。

    Returns:
        SignResponse（含 PNG 路径、HTML、render_data）。
    """
    try:
        return generate_sign(request_data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"生成失败: {exc}")
```

- [ ] **Step 2: 写入启动入口**

```python
"""文生图 Demo API 服务入口。

Usage:
    cd backend && python sign_server.py
"""

import uvicorn

if __name__ == "__main__":
    uvicorn.run(
        "app.api.sign_api:app",
        host="0.0.0.0",
        port=8003,
        reload=True,
    )
```

- [ ] **Step 3: 安装依赖**

Run: `pip install fastapi uvicorn jinja2`
Expected: 成功安装

- [ ] **Step 4: 验证导入**

Run: `cd backend && python -c "from app.api.sign_api import router; print('OK')"`
Expected: `OK`

- [ ] **Step 5: Commit**

```bash
git add backend/app/api/sign_api.py backend/sign_server.py
git commit -m "feat(sign): add FastAPI endpoint and server entry point"
```

---

### Task 8: Render Service — screenshot.ts + server.ts

**Files:**
- Create: `render-service/prompt-to-png-demo/src/screenshot.ts`
- Create: `render-service/prompt-to-png-demo/src/server.ts`
- Modify: `render-service/prompt-to-png-demo/package.json`

- [ ] **Step 1: 写入 screenshot.ts**

```typescript
/** Puppeteer HTML → PNG 截图。 */

import puppeteer, { Browser, Page } from "puppeteer";

let _browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (!_browser || !_browser.isConnected()) {
    _browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
  }
  return _browser;
}

export interface ScreenshotOptions {
  html: string;
  width: number;
  height: number;
}

export async function screenshotHtml(opts: ScreenshotOptions): Promise<Buffer> {
  const browser = await getBrowser();
  const page: Page = await browser.newPage();
  try {
    await page.setViewport({
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: 2,
    });
    await page.setContent(opts.html, {
      waitUntil: "networkidle0",
      timeout: 15000,
    });
    const buf = await page.screenshot({
      type: "png",
      fullPage: false,
      clip: { x: 0, y: 0, width: opts.width, height: opts.height },
    });
    return Buffer.from(buf);
  } finally {
    await page.close().catch(() => {});
  }
}
```

- [ ] **Step 2: 写入 server.ts**

```typescript
/** prompt-to-png-demo Express server。 */

import express from "express";
import { screenshotHtml } from "./screenshot.js";

const app = express();
const port = Number(process.env.PORT ?? 8002);

app.use(express.json({ limit: "50mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/render/png", async (req, res) => {
  try {
    const { html, width, height } = req.body;
    if (!html) {
      res.status(400).json({ error: "缺少 html 字段" });
      return;
    }
    const png = await screenshotHtml({
      html,
      width: width ?? 794,
      height: height ?? 1123,
    });
    res.setHeader("Content-Type", "image/png");
    res.send(png);
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "截图失败",
    });
  }
});

app.listen(port, () => {
  console.log(`prompt-to-png-demo listening on http://localhost:${port}`);
});
```

- [ ] **Step 3: 更新 package.json 添加依赖和脚本**

```json
{
  "name": "prompt-to-png-demo",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx src/server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js"
  },
  "dependencies": {
    "express": "^4.18.3",
    "puppeteer": "^24.0.0"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "@types/node": "^20.11.30",
    "tsx": "^4.7.1",
    "typescript": "^5.4.2"
  }
}
```

- [ ] **Step 4: 创建 tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "node",
    "esModuleInterop": true,
    "strict": true,
    "outDir": "./dist",
    "rootDir": "./src",
    "skipLibCheck": true
  },
  "include": ["src/**/*"]
}
```

- [ ] **Step 5: 安装依赖并验证编译**

Run: `cd render-service/prompt-to-png-demo && npm install`
Expected: 成功安装 puppeteer 等依赖

Run: `cd render-service/prompt-to-png-demo && npx tsc --noEmit`
Expected: 无类型错误

- [ ] **Step 6: Commit**

```bash
git add render-service/prompt-to-png-demo/
git commit -m "feat(sign): add puppeteer HTML-to-PNG screenshot service"
```

---

### Task 9: 端到端验证

**Files:**
- Create: `backend/tests/test_sign_flow.py`

- [ ] **Step 1: 写入测试脚本**

```python
"""文生图端到端流程测试。"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.schemas.sign_schema import SignRequest
from app.services.sign_service import generate_sign


def test_entrance_stand():
    """测试：生成入场立牌。"""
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
    print(f"PASS: 入场立牌 → {resp.png_path}")


def test_banner():
    """测试：生成横幅。"""
    req = SignRequest(
        prompt="帮我做一个开业庆典横幅",
        width_mm=600,
        height_mm=200,
    )
    resp = generate_sign(req)
    assert resp.success, f"生成失败: {resp.error}"
    assert Path(resp.png_path).exists(), f"PNG 文件不存在: {resp.png_path}"
    assert resp.render_data.sign_type == "banner"
    print(f"PASS: 横幅 → {resp.png_path}")


if __name__ == "__main__":
    test_entrance_stand()
    test_banner()
    print("全部测试通过!")
```

- [ ] **Step 2: 确保 render-service 已启动**

Run: `cd render-service/prompt-to-png-demo && npm run dev`
Expected: 服务在 localhost:8002 启动

- [ ] **Step 3: 运行端到端测试**

Run: `cd backend && python tests/test_sign_flow.py`
Expected: 全部测试通过，`local_outputs/signs/` 下生成 PNG 文件

- [ ] **Step 4: 目视检查生成的 PNG**

打开 `backend/local_outputs/signs/` 下的 PNG 文件，确认排版、配色、内容正确

- [ ] **Step 5: Commit**

```bash
git add backend/tests/test_sign_flow.py
git commit -m "test(sign): add end-to-end sign generation test"
```

---

### Task 10: 更新 requirements.txt

**Files:**
- Modify: `backend/requirements.txt`

- [ ] **Step 1: 添加新依赖**

```
langchain-core
langchain-openai
openai
pydantic
python-docx
python-dotenv
graphiti-core
jinja2
fastapi
uvicorn
```

- [ ] **Step 2: 安装并验证**

Run: `cd backend && pip install -r requirements.txt`
Expected: 所有依赖安装成功

- [ ] **Step 3: Commit**

```bash
git add backend/requirements.txt
git commit -m "chore(sign): add jinja2, fastapi, uvicorn to requirements"
```
