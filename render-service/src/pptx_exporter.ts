import PptxGenJS from "pptxgenjs";
import type { ContentBlock, DeckSpec, SlideSpec } from "./types.js";

type PptxDocument = any;
type PptxSlide = any;

const PPT_W = 13.333;
const PPT_H = 7.5;
const MARGIN_X = 0.55;
const TITLE_COLOR = "10233F";
const TEXT_COLOR = "26384F";
const MUTED_COLOR = "66788F";
const BORDER_COLOR = "D9E2EC";
const PANEL_COLOR = "F8FAFC";
const ACCENT_COLOR = "C56A2A";

/**
 * 将未知值转换为 PPT 文本。
 *
 * Args:
 *   value: DeckSpec 中的任意字段值。
 *
 * Returns:
 *   可写入 PPTX 的字符串。
 */
function text(value: unknown): string {
  return String(value ?? "");
}

/**
 * 从复杂 item 中读取第一个存在的字段。
 *
 * Args:
 *   item: block.items 中的单个对象。
 *   keys: 候选字段名。
 *
 * Returns:
 *   字段文本，不存在时返回空字符串。
 */
function pick(item: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = item[key];
    if (value !== undefined && value !== null && String(value).trim()) {
      return String(value);
    }
  }
  return "";
}

/**
 * 添加页面标题。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   标题区域底部的 y 坐标。
 */
function addSlideHeader(slide: PptxSlide, spec: SlideSpec): number {
  slide.addText(spec.title, {
    x: MARGIN_X,
    y: 0.38,
    w: 10.2,
    h: 0.42,
    fontFace: "Microsoft YaHei",
    fontSize: 23,
    bold: true,
    color: TITLE_COLOR,
    margin: 0,
    breakLine: false,
    fit: "shrink",
  });
  slide.addText(String(spec.page).padStart(2, "0"), {
    x: 11.7,
    y: 0.42,
    w: 0.9,
    h: 0.32,
    fontFace: "Microsoft YaHei",
    fontSize: 16,
    bold: true,
    color: "9AA8B8",
    align: "right",
    margin: 0,
  });
  slide.addShape("line", {
    x: MARGIN_X,
    y: 0.98,
    w: 12.2,
    h: 0,
    line: { color: BORDER_COLOR, width: 1.2 },
  });

  let y = 1.08;
  if (spec.subtitle) {
    slide.addText(spec.subtitle, {
      x: MARGIN_X,
      y,
      w: 11.8,
      h: 0.28,
      fontFace: "Microsoft YaHei",
      fontSize: 10.5,
      color: MUTED_COLOR,
      margin: 0,
      fit: "shrink",
    });
    y += 0.34;
  }
  if (spec.key_message) {
    slide.addText(spec.key_message, {
      x: MARGIN_X,
      y,
      w: 11.8,
      h: 0.32,
      fontFace: "Microsoft YaHei",
      fontSize: 11,
      color: TEXT_COLOR,
      bold: true,
      margin: 0,
      fit: "shrink",
    });
    y += 0.38;
  }
  return y + 0.08;
}

/**
 * 绘制内容块容器。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   x: 容器左侧坐标。
 *   y: 容器顶部坐标。
 *   w: 容器宽度。
 *   h: 容器高度。
 *   title: 容器标题。
 *
 * Returns:
 *   内容正文可开始绘制的 y 坐标。
 */
function addPanel(slide: PptxSlide, x: number, y: number, w: number, h: number, title?: string | null): number {
  slide.addShape("roundRect", {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: "FFFFFF" },
    line: { color: BORDER_COLOR, width: 1 },
  });

  if (title) {
    slide.addText(title, {
      x: x + 0.16,
      y: y + 0.12,
      w: w - 0.32,
      h: 0.28,
      fontFace: "Microsoft YaHei",
      fontSize: 12.5,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    return y + 0.52;
  }
  return y + 0.18;
}

/**
 * 绘制单个 ContentBlock。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   block: 当前内容块。
 *   x: 容器左侧坐标。
 *   y: 容器顶部坐标。
 *   w: 容器宽度。
 *   h: 容器高度。
 *
 * Returns:
 *   无返回值。
 */
function addBlock(slide: PptxSlide, block: ContentBlock, x: number, y: number, w: number, h: number): void {
  const bodyY = addPanel(slide, x, y, w, h, block.title);
  const bodyX = x + 0.16;
  const bodyW = w - 0.32;
  const bodyH = Math.max(0.24, y + h - bodyY - 0.14);
  const common = {
    fontFace: "Microsoft YaHei",
    color: TEXT_COLOR,
    margin: 0.03,
    fit: "shrink" as const,
    breakLine: false,
  };

  if (block.type === "action" && (block.items ?? []).length > 0) {
    addItems(slide, block, bodyX, bodyY, bodyW, bodyH);
    return;
  }

  if (["text", "quote", "conclusion", "action"].includes(block.type)) {
    slide.addText(text(block.content), { x: bodyX, y: bodyY, w: bodyW, h: bodyH, fontSize: 10.5, ...common });
    return;
  }

  if (block.type === "bullet_list") {
    const lines = (block.bullets ?? []).map((item) => `• ${item}`).join("\n");
    slide.addText(lines, { x: bodyX, y: bodyY, w: bodyW, h: bodyH, fontSize: 10.2, breakLine: true, ...common });
    return;
  }

  if (block.type === "metric") {
    slide.addText(text(block.value), {
      x: bodyX,
      y: bodyY,
      w: bodyW,
      h: 0.52,
      fontFace: "Microsoft YaHei",
      fontSize: 24,
      bold: true,
      color: ACCENT_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addText(text(block.description), { x: bodyX, y: bodyY + 0.62, w: bodyW, h: bodyH - 0.62, fontSize: 9.8, ...common });
    return;
  }

  if (block.type === "table") {
    addTable(slide, block, bodyX, bodyY, bodyW, bodyH);
    return;
  }

  if (["risk", "card", "timeline", "budget", "scenario"].includes(block.type)) {
    addItems(slide, block, bodyX, bodyY, bodyW, bodyH);
    return;
  }

  slide.addText(text(block.description ?? block.content ?? "可视化内容占位"), {
    x: bodyX,
    y: bodyY,
    w: bodyW,
    h: bodyH,
    fontSize: 10,
    italic: true,
    color: MUTED_COLOR,
    margin: 0,
    fit: "shrink",
  });
}

/**
 * 绘制表格内容块。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   block: 表格内容块。
 *   x: 表格左侧坐标。
 *   y: 表格顶部坐标。
 *   w: 表格宽度。
 *   h: 表格高度。
 *
 * Returns:
 *   无返回值。
 */
function addTable(slide: PptxSlide, block: ContentBlock, x: number, y: number, w: number, h: number): void {
  const headers = block.headers ?? [];
  const rows = block.rows ?? [];
  const colCount = Math.max(1, headers.length, ...rows.map((row) => row.length));
  const rowCount = Math.max(1, rows.length + (headers.length ? 1 : 0));
  const cellW = w / colCount;
  const cellH = Math.min(0.42, h / rowCount);
  const allRows = headers.length ? [headers, ...rows] : rows;

  allRows.forEach((row, rowIndex) => {
    row.forEach((cell, colIndex) => {
      slide.addShape("rect", {
        x: x + colIndex * cellW,
        y: y + rowIndex * cellH,
        w: cellW,
        h: cellH,
        fill: { color: rowIndex === 0 && headers.length ? "EDF3F9" : "FFFFFF" },
        line: { color: BORDER_COLOR, width: 0.6 },
      });
      slide.addText(text(cell), {
        x: x + colIndex * cellW + 0.04,
        y: y + rowIndex * cellH + 0.05,
        w: cellW - 0.08,
        h: cellH - 0.08,
        fontFace: "Microsoft YaHei",
        fontSize: rowIndex === 0 && headers.length ? 8.5 : 8,
        bold: rowIndex === 0 && headers.length,
        color: TEXT_COLOR,
        margin: 0,
        fit: "shrink",
      });
    });
  });
}

/**
 * 绘制 items 类型内容块。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   block: 包含 items 的内容块。
 *   x: 区域左侧坐标。
 *   y: 区域顶部坐标。
 *   w: 区域宽度。
 *   h: 区域高度。
 *
 * Returns:
 *   无返回值。
 */
function addItems(slide: PptxSlide, block: ContentBlock, x: number, y: number, w: number, h: number): void {
  const items = (block.items ?? []).slice(0, 6);
  const cols = items.length > 2 ? 3 : Math.max(1, items.length);
  const rows = Math.ceil(items.length / cols) || 1;
  const gap = 0.12;
  const cardW = (w - gap * (cols - 1)) / cols;
  const cardH = Math.min((h - gap * (rows - 1)) / rows, 1.18);

  items.forEach((item, index) => {
    const row = Math.floor(index / cols);
    const col = index % cols;
    const cardX = x + col * (cardW + gap);
    const cardY = y + row * (cardH + gap);
    const data = item as Record<string, unknown>;
    const title = pick(data, ["name", "title", "phase", "time"]);
    const level = pick(data, ["level"]);
    const probability = pick(data, ["probability"]);
    const impact = pick(data, ["impact"]);
    const riskDetail = pick(data, ["mitigation", "content", "description"]);
    const detail =
      block.type === "risk"
        ? [
            level ? `等级：${level}` : "",
            probability ? `概率：${probability}` : "",
            impact ? `影响：${impact}` : "",
            riskDetail,
          ].filter(Boolean).join("\n")
        : pick(data, ["content", "description", "summary", "value"]);

    slide.addShape("roundRect", {
      x: cardX,
      y: cardY,
      w: cardW,
      h: cardH,
      rectRadius: 0.06,
      fill: { color: PANEL_COLOR },
      line: { color: BORDER_COLOR, width: 0.7 },
    });
    slide.addText(title, {
      x: cardX + 0.1,
      y: cardY + 0.1,
      w: cardW - 0.2,
      h: 0.22,
      fontFace: "Microsoft YaHei",
      fontSize: 8.5,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addText(detail, {
      x: cardX + 0.1,
      y: cardY + 0.36,
      w: cardW - 0.2,
      h: cardH - 0.44,
      fontFace: "Microsoft YaHei",
      fontSize: 7.6,
      color: TEXT_COLOR,
      margin: 0,
      fit: "shrink",
      breakLine: true,
    });
  });
}

/**
 * 绘制封面页。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前封面 SlideSpec。
 *   deck: 整份 DeckSpec。
 *
 * Returns:
 *   无返回值。
 */
function addCoverSlide(pptx: PptxDocument, spec: SlideSpec, deck: DeckSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "10233F" };
  slide.addShape("rect", { x: 8.7, y: 0, w: 4.7, h: PPT_H, fill: { color: "E8A94D" }, line: { color: "E8A94D" } });
  slide.addText(deck.ppt_type, {
    x: 0.72,
    y: 1.35,
    w: 6.2,
    h: 0.26,
    fontFace: "Microsoft YaHei",
    fontSize: 12,
    color: "F3C778",
    margin: 0,
    fit: "shrink",
  });
  slide.addText(spec.title || deck.ppt_title, {
    x: 0.72,
    y: 1.78,
    w: 7.3,
    h: 1.55,
    fontFace: "Microsoft YaHei",
    fontSize: 34,
    bold: true,
    color: "FFFFFF",
    margin: 0,
    fit: "shrink",
  });
  slide.addText(text(spec.subtitle ?? deck.narrative ?? deck.target_audience), {
    x: 0.72,
    y: 3.55,
    w: 6.7,
    h: 0.72,
    fontFace: "Microsoft YaHei",
    fontSize: 14,
    color: "DCE8F6",
    margin: 0,
    fit: "shrink",
  });
}

/**
 * 绘制通用内容页。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addGenericSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const blocks = spec.blocks ?? [];
  const cols = blocks.length <= 1 ? 1 : 2;
  const rows = Math.ceil(blocks.length / cols) || 1;
  const gap = 0.22;
  const blockW = (12.2 - gap * (cols - 1)) / cols;
  const availableH = PPT_H - top - 0.45;
  const blockH = Math.max(0.9, (availableH - gap * (rows - 1)) / rows);

  blocks.forEach((block, index) => {
    const row = Math.floor(index / cols);
    const col = index % cols;
    addBlock(slide, block, MARGIN_X + col * (blockW + gap), top + row * (blockH + gap), blockW, blockH);
  });
}

/**
 * 将 DeckSpec 导出为可编辑 PPTX Buffer。
 *
 * Args:
 *   deck: 后端生成的整份 PPT 结构化数据。
 *
 * Returns:
 *   PPTX 文件的二进制 Buffer。
 */
export async function exportDeckToPptx(deck: DeckSpec): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.author = "ppt_app";
  pptx.subject = deck.ppt_type;
  pptx.title = deck.ppt_title;
  pptx.company = "ppt_app";
  pptx.lang = "zh-CN";
  pptx.theme = {
    headFontFace: "Microsoft YaHei",
    bodyFontFace: "Microsoft YaHei",
    lang: "zh-CN",
  };
  pptx.defineLayout({ name: "PPT_APP_WIDE", width: PPT_W, height: PPT_H });
  pptx.layout = "PPT_APP_WIDE";

  for (const spec of deck.slides ?? []) {
    if (spec.layout === "cover") {
      addCoverSlide(pptx, spec, deck);
    } else {
      addGenericSlide(pptx, spec);
    }
  }

  const output = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(output) ? output : Buffer.from(output as ArrayBuffer);
}
