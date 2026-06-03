# 文生图 Demo 设计文档

日期：2026-05-28

## 目标

一句话生成广告物料图片（入场立牌、横幅等），流程：用户输入自然语言 → AI 生成结构化数据 → HTML 模板渲染 → PNG 截图。

本次为 Demo，聚焦图片生成质量，PPT 插入为后续工作。

## 架构

沿用现有两服务架构，不修改现有系统代码。

```
用户输入一句话
     │
     ▼
 Backend (Python)
 ┌─────────────────────────────┐
 │ sign_agent.py               │
 │   LLM → 结构化渲染数据       │
 │ sign_service.py             │
 │   Jinja2 渲染 HTML           │
 └─────────────┬───────────────┘
               │ HTML
               ▼
 Render Service (Node)
 ┌─────────────────────────────┐
 │ POST /render/png            │
 │   Puppeteer → PNG           │
 └─────────────────────────────┘
```

## 数据模型

### SignRequest

| 字段 | 类型 | 说明 |
|---|---|---|
| prompt | str | 用户输入的一句话描述 |
| width_mm | float | 宽度 mm（可选，默认 210） |
| height_mm | float | 高度 mm（可选，默认 297） |

### SignRenderData（AI 输出）

| 字段 | 类型 | 说明 |
|---|---|---|
| sign_type | enum | entrance_stand / banner |
| style | enum | business / tech / festive / minimal |
| title | str | 主标题 |
| subtitle | str | 副标题（可选） |
| body_items | list[str] | 要点列表 |
| footer | str | 底部信息（可选） |
| color_scheme | dict | primary, accent, bg |
| decorations | list[str] | 装饰元素标识 |

## AI Agent 设计

### sign_agent.py

职责：接收一句话 prompt，调用 LLM 生成 SignRenderData。

Prompt 策略（sign_prompt.md）：
- 先推测场景（什么场合、什么风格）
- 再生成文案内容（标题、列表项）
- 根据场景选择装饰元素（渐变条、几何圆圈、细线分隔等）
- 限制字数，避免排版溢出

### 输入输出示例

```
输入: "帮我做一个科技公司年会入场立牌"

输出:
{
  "sign_type": "entrance_stand",
  "style": "tech",
  "title": "入 场 须 知",
  "subtitle": "2026 年会盛典",
  "body_items": [
    "请凭入场券有序入场，配合安保人员检查",
    "场内禁止吸烟、禁止携带易燃易爆物品",
    "请将手机调至静音，保持会场安静",
    "活动期间请勿随意走动，听从工作人员指引"
  ],
  "footer": "某某科技有限公司 · 2026年会盛典",
  "color_scheme": {
    "primary": "#1a73e8",
    "accent": "#ffd54f",
    "bg": "#ffffff"
  },
  "decorations": ["gradient_top_bar", "numbered_circles"]
}
```

## 模板设计

Jinja2 模板，对应两种物料类型：

- `entrance_stand.html` — 竖版立牌（~3:4）
- `banner.html` — 横版横幅（~3:1）

每种模板支持多套配色，通过 SignRenderData 中的 color_scheme 和 decorations 字段控制。

品质要求：
- 图标、多层级排版、装饰元素丰富
- 参考真实广告立牌的设计水准
- 留得住客户

## API

### POST /api/generate/sign

- 输入：`{ "prompt": "...", "width_mm": 210, "height_mm": 297 }`
- 输出：`{ "png_url": "/outputs/xxx.png", "html": "...", "render_data": {...} }`
- 流程：sign_service.py → sign_agent.py → Jinja2 → render-service → 返回 PNG

### POST /render/png（render-service 新增）

- 输入：`{ "html": "...", "width": 794, "height": 1123 }`
- 输出：PNG 二进制流

## 文件结构

```
backend/app/
├── agents/sign_agent.py           # 新增
├── prompts/sign_prompt.md         # 新增
├── templates/signs/
│   ├── entrance_stand.html        # 新增
│   └── banner.html                # 新增
├── schemas/sign_schema.py         # 新增
├── api/sign_api.py                # 新增
└── services/sign_service.py       # 新增

render-service/prompt-to-png-demo/
├── src/
│   ├── server.ts                  # 新增
│   └── screenshot.ts              # 新增
└── output/                        # 新增
```

总计新增约 10 个文件，不修改任何现有文件。

## 错误处理

| 场景 | 处理 |
|---|---|
| AI 返回格式异常 | Pydantic 校验 + 重试一次 |
| 内容过长导致溢出 | CSS overflow 处理 + prompt 限制字数 |
| Puppeteer 截图失败 | 500 错误 + 日志 |
| 用户输入意图不清 | AI 反问澄清（返回 clarification_needed） |

## 依赖

- Backend：graphiti-core（已添加）、jinja2（新增）
- Render Service：puppeteer（新增）
