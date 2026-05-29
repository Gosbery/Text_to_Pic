# 标牌 PNG 美化服务设计

## 概述

在现有 HTML → PNG 截图流程之后，新增一个独立的图生图美化步骤。将 Puppeteer 截出的原始 PNG 作为参考图，联合豆包 Seedream 5.0 模型进行图生图增强，产出更有设计感、展览级视觉品质的标牌图片。

## 背景

第一阶段完成了 HTML 转 PNG 的标牌生成管线（Prompt → SignAgent → Jinja2 HTML → Puppeteer 截图 → PNG）。产出的 PNG 由 HTML/CSS 拼接而成，视觉上偏向几何图形拼接，缺乏设计感和质感。本服务利用火山引擎 Seedream 5.0 的图生图能力，对原始 PNG 进行美化增强。

## 模型

- 模型：`doubao-seedream-5-0-260128`（豆包 Seedream 5.0）
- SDK：`volcengine-python-sdk[ark]`
- 能力：支持参考图像（image-to-image）+ 文字提示联合输入
- 参考图作用：锁定构图、角色、风格、布局
- Prompt 作用：细节修改、风格强化、场景补充

## API 设计

### POST /api/beautify

独立的图生图美化端点。

**请求**（`multipart/form-data`）：

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `file` | file | 是 | 原始 PNG 文件 |
| `sign_type` | string | 是 | 标牌类型：`banner` / `entrance_stand` |
| `style` | string | 否 | 自定义 prompt 覆盖（demo 阶段不加） |

**响应**（`image/png`）：直接返回美化后的 PNG 二进制。

**错误时**：回退返回原始 PNG（降级策略，不阻断主流程）。

### SignResponse 扩展

在 `POST /api/generate/sign` 返回的 `SignResponse` 中新增可选字段 `beautified_png_path`，sign 流程完成后自动调用美化，调用方可对比原始和美化后的效果。

## Service 层

### beautify_service.py

```
beautify_png(png_bytes: bytes, sign_type: str) -> bytes
```

流程：

1. 将 PNG bytes 编码为 base64
2. 按 `sign_type` 查预设 prompt 模板表
3. 调用 `client.images.generate()`，传入参考图（base64）+ prompt
4. 从返回 URL 下载美化后的 PNG
5. 返回 PNG bytes

### 预设 Prompt 模板

按标牌类型硬编码在代码中，demo 阶段不引入额外配置文件：

| sign_type | 美化 prompt |
|-----------|------------|
| `banner` | 高端展览活动横幅广告设计，精致的版式设计，专业灯光效果，丰富的视觉层次，干净的商业摄影风格 |
| `entrance_stand` | 高端展览入口展示牌设计，大气的空间感，专业展会视觉标准，精致的材质和光影，沉浸式商业空间 |

## 配置

在 `backend/.env` 中：

- `ARK_API_KEY`：火山引擎 API Key（已有，复用）
- `BEAUTIFY_ENABLED=true`：美化开关，默认开启；设为 `false` 则跳过美化直接返回原图

## 错误处理

- 火山 API 调用失败 → 降级返回原始 PNG，log warning
- 图片下载超时 30s
- 所有异常统一 catch，原图兜底，不阻断主流程

## 文件变更清单

| 文件 | 变更类型 | 说明 |
|------|----------|------|
| `backend/app/services/beautify_service.py` | 新增 | 美化服务核心逻辑 |
| `backend/app/api/beautify_api.py` | 新增 | 美化 API 路由 |
| `backend/app/schemas/beautify_schema.py` | 新增 | 请求/响应 schema |
| `backend/app/schemas/sign_schema.py` | 修改 | SignResponse 新增 `beautified_png_path` 字段 |
| `backend/app/services/sign_service.py` | 修改 | generate_sign 末尾调用 beautify |
| `backend/sign_server.py` | 修改 | 注册 beautify_api 路由 |
| `backend/requirements.txt` | 修改 | 新增 `volcengine-python-sdk[ark]` 依赖 |

## 测试

- 单元测试：`beautify_png` 的 prompt 选择、错误降级逻辑
- 集成测试：`POST /api/beautify` 端到端，上传 PNG 验证返回
- 降级测试：API Key 无效时验证原图兜底
