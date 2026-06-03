import fs from "node:fs";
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
 * 从图片 block 中读取本地图片路径。
 *
 * Args:
 *   block: 当前内容块，期望为 `image` 类型。
 *
 * Returns:
 *   可用的本地图片绝对路径；不存在或文件缺失时返回空字符串。
 */
function getImageAssetPath(block: ContentBlock): string {
  const assetPath = block.meta?.assetPath;
  if (typeof assetPath !== "string" || !assetPath.trim()) {
    return "";
  }
  return fs.existsSync(assetPath) ? assetPath : "";
}

/**
 * 解析图片 block 的原始宽高信息。
 *
 * Args:
 *   block: 当前图片内容块。
 *
 * Returns:
 *   图片宽高；无法解析时返回 `null`。
 */
function getImageSourceSize(block: ContentBlock): { width: number; height: number } | null {
  const width = Number(block.meta?.outputWidth);
  const height = Number(block.meta?.outputHeight);
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
    return { width, height };
  }

  const ratio = typeof block.meta?.targetAspectRatio === "string" ? block.meta.targetAspectRatio : "";
  const matched = ratio.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/);
  if (!matched) {
    return null;
  }

  const ratioWidth = Number(matched[1]);
  const ratioHeight = Number(matched[2]);
  if (!Number.isFinite(ratioWidth) || !Number.isFinite(ratioHeight) || ratioWidth <= 0 || ratioHeight <= 0) {
    return null;
  }
  return { width: ratioWidth, height: ratioHeight };
}

/**
 * 按原始比例将图片限制在指定区域内。
 *
 * Args:
 *   sourceWidth: 图片原始宽度。
 *   sourceHeight: 图片原始高度。
 *   boxX: 容器左上角 X 坐标。
 *   boxY: 容器左上角 Y 坐标。
 *   boxWidth: 容器宽度。
 *   boxHeight: 容器高度。
 *
 * Returns:
 *   适合放置图片的目标坐标与尺寸。
 */
function fitImageToBox(
  sourceWidth: number,
  sourceHeight: number,
  boxX: number,
  boxY: number,
  boxWidth: number,
  boxHeight: number,
): { x: number; y: number; w: number; h: number } {
  const scale = Math.min(boxWidth / sourceWidth, boxHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return {
    x: boxX + (boxWidth - width) / 2,
    y: boxY + (boxHeight - height) / 2,
    w: width,
    h: height,
  };
}

/**
 * 在指定区域中绘制图片或占位说明。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   block: 当前图片内容块。
 *   x: 内容区左上角 X 坐标。
 *   y: 内容区左上角 Y 坐标。
 *   w: 内容区宽度。
 *   h: 内容区高度。
 *   showCaption: 是否在底部补充图片标题。
 *
 * Returns:
 *   无返回值。
 */
function addImageContent(
  slide: PptxSlide,
  block: ContentBlock,
  x: number,
  y: number,
  w: number,
  h: number,
  showCaption = true,
): void {
  const caption = text(block.meta?.caption ?? block.title ?? block.description);
  const assetPath = getImageAssetPath(block);
  const captionHeight = showCaption && caption ? 0.28 : 0;
  const imageBoxHeight = Math.max(0.24, h - captionHeight);

  slide.addShape("roundRect", {
    x,
    y,
    w,
    h: imageBoxHeight,
    rectRadius: 0.05,
    fill: { color: "F8FAFC" },
    line: { color: "E5EBF2", width: 0.8 },
  });

  if (!assetPath) {
    slide.addText(text(block.description ?? block.content ?? "图片待补充"), {
      x: x + 0.18,
      y: y + imageBoxHeight / 2 - 0.18,
      w: w - 0.36,
      h: 0.36,
      fontFace: "Microsoft YaHei",
      fontSize: 10,
      color: MUTED_COLOR,
      align: "center",
      valign: "mid",
      italic: true,
      margin: 0,
      fit: "shrink",
    });
  } else {
    const sourceSize = getImageSourceSize(block) ?? { width: 1, height: 1 };
    const placed = fitImageToBox(sourceSize.width, sourceSize.height, x + 0.08, y + 0.08, w - 0.16, imageBoxHeight - 0.16);
    slide.addImage({
      path: assetPath,
      ...placed,
    });
  }

  if (captionHeight > 0) {
    slide.addText(caption, {
      x,
      y: y + imageBoxHeight + 0.04,
      w,
      h: captionHeight,
      fontFace: "Microsoft YaHei",
      fontSize: 9,
      color: MUTED_COLOR,
      align: "center",
      margin: 0,
      fit: "shrink",
    });
  }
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
/**
 * 将单个内容块渲染为 PPT 元素。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   block: 当前内容块。
 *   x: 容器左上角 X 坐标。
 *   y: 容器左上角 Y 坐标。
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
    slide.addText(lines, { x: bodyX, y: bodyY, w: bodyW, h: bodyH, fontSize: 10.2, ...common, breakLine: true });
    return;
  }

  if (block.type === "metric") {
    const valueH = Math.min(0.52, Math.max(0.3, bodyH * 0.45));
    const descY = bodyY + valueH + 0.08;
    const descH = Math.max(0.18, y + h - descY - 0.14);
    slide.addText(text(block.value), {
      x: bodyX,
      y: bodyY,
      w: bodyW,
      h: valueH,
      fontFace: "Microsoft YaHei",
      fontSize: bodyH < 0.75 ? 18 : 24,
      bold: true,
      color: ACCENT_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addText(text(block.description), { x: bodyX, y: descY, w: bodyW, h: descH, fontSize: bodyH < 0.75 ? 7.8 : 9.8, ...common });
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

  if (block.type === "image") {
    addImageContent(slide, block, bodyX, bodyY, bodyW, bodyH);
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
 * 绘制四卡片页，将四个主题控制在 2x2 区域内避免横向拥挤。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addFourCardsSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const blocks = spec.blocks ?? [];
  const itemPanels = blocks.length === 1 && (blocks[0].items ?? []).length > 1
    ? (blocks[0].items ?? []) as Record<string, unknown>[]
    : [];
  const panels = itemPanels.length
    ? itemPanels.slice(0, 4)
    : blocks.slice(0, 4).map((block) => ({
      title: block.title,
      content: block.content,
      description: block.description,
      items: block.items,
    }));
  const colors = ["244C75", "C56A2A", "4B7F52", "7A5C9D"];

  panels.forEach((panel, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    addItemPanel(slide, panel as Record<string, unknown>, MARGIN_X + col * 6.05, top + row * 2.82, 5.75, 2.55, colors[index % colors.length]);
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
 * 绘制益管物料展示页，左侧展示规格信息，右侧展示图片样机。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addYiguanShowcaseSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const metricBlock = findBlocks(spec, ["metric"])[0];
  const textBlock = findBlocks(spec, ["text", "quote", "conclusion"])[0];
  const cardBlock = findBlocks(spec, ["card", "scenario", "budget"])[0];
  const imageBlocks = findBlocks(spec, ["image"]);
  const renderableImages = imageBlocks.filter((block) => getImageAssetPath(block));
  const displayImages = (renderableImages.length ? renderableImages : imageBlocks).slice(0, 2);

  const leftX = MARGIN_X;
  const leftW = 3.15;
  const rightX = leftX + leftW + 0.28;
  const rightW = 12.2 - leftW - 0.28;

  slide.addShape("roundRect", {
    x: leftX,
    y: top,
    w: leftW,
    h: 1.34,
    rectRadius: 0.08,
    fill: { color: "183B6B" },
    line: { color: "183B6B" },
  });
  slide.addText(text(metricBlock?.value ?? String(spec.page).padStart(2, "0")), {
    x: leftX + 0.22,
    y: top + 0.18,
    w: 1.15,
    h: 0.46,
    fontFace: "Microsoft YaHei",
    fontSize: 28,
    bold: true,
    color: "FFFFFF",
    margin: 0,
    fit: "shrink",
  });
  slide.addText(text(metricBlock?.description ?? spec.subtitle ?? spec.title), {
    x: leftX + 0.22,
    y: top + 0.72,
    w: leftW - 0.44,
    h: 0.34,
    fontFace: "Microsoft YaHei",
    fontSize: 13,
    bold: true,
    color: "FFFFFF",
    margin: 0,
    fit: "shrink",
  });

  const introY = top + 1.55;
  addBlock(slide, {
    type: "text",
    title: textBlock?.title ?? "适用说明",
    content: text(textBlock?.content ?? spec.key_message ?? ""),
  }, leftX, introY, leftW, 1.42);

  const specY = introY + 1.64;
  slide.addShape("roundRect", {
    x: leftX,
    y: specY,
    w: leftW,
    h: 2.36,
    rectRadius: 0.08,
    fill: { color: "FFFFFF" },
    line: { color: BORDER_COLOR, width: 1 },
  });
  slide.addText(cardBlock?.title ?? "规格参数", {
    x: leftX + 0.18,
    y: specY + 0.16,
    w: leftW - 0.36,
    h: 0.24,
    fontFace: "Microsoft YaHei",
    fontSize: 12.5,
    bold: true,
    color: TITLE_COLOR,
    margin: 0,
    fit: "shrink",
  });
  addItemRows(slide, (cardBlock?.items ?? []) as Record<string, unknown>[], leftX + 0.18, specY + 0.5, leftW - 0.36, 0.45);

  if (displayImages.length <= 1) {
    slide.addShape("roundRect", {
      x: rightX,
      y: top,
      w: rightW,
      h: 5.35,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    const imageBlock = displayImages[0];
    if (imageBlock) {
      addImageContent(slide, imageBlock, rightX + 0.22, top + 0.22, rightW - 0.44, 4.95);
    } else {
      slide.addText("当前页暂无可用图片", {
        x: rightX + 0.3,
        y: top + 2.42,
        w: rightW - 0.6,
        h: 0.3,
        fontFace: "Microsoft YaHei",
        fontSize: 11,
        color: MUTED_COLOR,
        italic: true,
        align: "center",
        margin: 0,
      });
    }
    return;
  }

  const imageGap = 0.22;
  const imageW = (rightW - imageGap) / 2;
  displayImages.forEach((block, index) => {
    const x = rightX + index * (imageW + imageGap);
    slide.addShape("roundRect", {
      x,
      y: top,
      w: imageW,
      h: 5.35,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    addImageContent(slide, block, x + 0.18, top + 0.18, imageW - 0.36, 4.98);
  });
}
/**
 * 根据类型查找当前页的内容块。
 *
 * Args:
 *   spec: 当前 SlideSpec。
 *   types: 需要匹配的 block 类型列表。
 *
 * Returns:
 *   匹配到的内容块列表。
 */
function findBlocks(spec: SlideSpec, types: string[]): ContentBlock[] {
  return (spec.blocks ?? []).filter((block) => types.includes(block.type));
}

/**
 * 添加一组紧凑的信息行。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   items: 内容项数组。
 *   x: 区域左侧坐标。
 *   y: 区域顶部坐标。
 *   w: 区域宽度。
 *   rowH: 单行高度。
 *
 * Returns:
 *   无返回值。
 */
function addItemRows(slide: PptxSlide, items: Record<string, unknown>[], x: number, y: number, w: number, rowH: number): void {
  items.slice(0, 4).forEach((item, index) => {
    const rowY = y + index * rowH;
    slide.addShape("line", { x, y: rowY + rowH - 0.08, w, h: 0, line: { color: "E5EBF2", width: 0.6 } });
    slide.addText(pick(item, ["title", "name", "phase", "time", "usage"]), {
      x,
      y: rowY,
      w,
      h: 0.24,
      fontFace: "Microsoft YaHei",
      fontSize: 10.5,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addText(pick(item, ["content", "description", "summary", "value", "amount"]), {
      x,
      y: rowY + 0.3,
      w,
      h: rowH - 0.42,
      fontFace: "Microsoft YaHei",
      fontSize: 8.4,
      color: TEXT_COLOR,
      margin: 0,
      fit: "shrink",
      breakLine: true,
    });
  });
}

/**
 * 添加单个 item 独立面板。
 *
 * Args:
 *   slide: pptxgenjs 的页面对象。
 *   item: 内容项。
 *   x: 面板左侧坐标。
 *   y: 面板顶部坐标。
 *   w: 面板宽度。
 *   h: 面板高度。
 *   accent: 顶部强调色。
 *
 * Returns:
 *   无返回值。
 */
function addItemPanel(slide: PptxSlide, item: Record<string, unknown>, x: number, y: number, w: number, h: number, accent: string): void {
  slide.addShape("roundRect", {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: "FFFFFF" },
    line: { color: BORDER_COLOR, width: 1 },
  });
  slide.addShape("rect", { x, y, w, h: 0.12, fill: { color: accent }, line: { color: accent } });
  slide.addText(pick(item, ["title", "name", "phase", "time", "usage"]), {
    x: x + 0.25,
    y: y + 0.35,
    w: w - 0.5,
    h: 0.45,
    fontFace: "Microsoft YaHei",
    fontSize: 14,
    bold: true,
    color: TITLE_COLOR,
    margin: 0,
    fit: "shrink",
  });
  slide.addText(pick(item, ["content", "description", "summary", "value", "amount"]), {
    x: x + 0.25,
    y: y + 1.05,
    w: w - 0.5,
    h: h - 1.3,
    fontFace: "Microsoft YaHei",
    fontSize: 11,
    color: TEXT_COLOR,
    margin: 0,
    fit: "shrink",
    breakLine: true,
  });
}

/**
 * 绘制目录页。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addAgendaSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const bullets = (spec.blocks ?? []).flatMap((block) => block.bullets ?? []);
  const cols = 2;
  const rows = Math.ceil(bullets.length / cols) || 1;
  const gapY = 0.14;
  const availableH = PPT_H - top - 0.42;
  const cardH = Math.max(0.68, Math.min(1.05, (availableH - gapY * (rows - 1)) / rows));
  const fontSize = bullets.length > 8 ? 8.8 : bullets.length > 6 ? 9.6 : 11.2;

  bullets.forEach((bullet, index) => {
    const col = index % cols;
    const row = Math.floor(index / cols);
    const x = MARGIN_X + col * 6.18;
    const y = top + row * (cardH + gapY);
    slide.addShape("roundRect", {
      x,
      y,
      w: 5.85,
      h: cardH,
      rectRadius: 0.06,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addText(String(index + 1).padStart(2, "0"), {
      x: x + 0.22,
      y: y + Math.max(0.12, (cardH - 0.28) / 2),
      w: 0.6,
      h: 0.28,
      fontFace: "Microsoft YaHei",
      fontSize: bullets.length > 8 ? 11.5 : 14,
      bold: true,
      color: ACCENT_COLOR,
      margin: 0,
    });
    slide.addText(bullet, {
      x: x + 0.98,
      y: y + 0.14,
      w: 4.55,
      h: Math.max(0.34, cardH - 0.22),
      fontFace: "Microsoft YaHei",
      fontSize,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
  });
}

/**
 * 绘制双栏页，避免卡片内再套小卡片。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addTwoColumnSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const blocks = spec.blocks ?? [];
  const itemPanels = blocks.length === 1 && (blocks[0].items ?? []).length > 1
    ? (blocks[0].items ?? []) as Record<string, unknown>[]
    : [];

  if (itemPanels.length) {
    itemPanels.slice(0, 2).forEach((item, index) => {
      addItemPanel(slide, item, MARGIN_X + index * 6.18, top, 5.88, 5.25, index === 0 ? "244C75" : "C56A2A");
    });
    return;
  }

  blocks.slice(0, 2).forEach((block, index) => {
    const x = MARGIN_X + index * 6.18;
    slide.addShape("roundRect", {
      x,
      y: top,
      w: 5.88,
      h: 5.25,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addText(block.title ?? "", {
      x: x + 0.25,
      y: top + 0.22,
      w: 5.35,
      h: 0.34,
      fontFace: "Microsoft YaHei",
      fontSize: 14,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addShape("line", { x: x + 0.25, y: top + 0.72, w: 5.35, h: 0, line: { color: "E8A94D", width: 1.8 } });
    addItemRows(slide, (block.items ?? []) as Record<string, unknown>[], x + 0.25, top + 0.95, 5.35, 1.22);
  });
}

/**
 * 绘制三主题卡片页。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addThreeCardsSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const blocks = spec.blocks ?? [];
  const itemPanels = blocks.length === 1 && (blocks[0].items ?? []).length > 1
    ? (blocks[0].items ?? []) as Record<string, unknown>[]
    : [];

  if (itemPanels.length) {
    itemPanels.slice(0, 3).forEach((item, index) => {
      addItemPanel(slide, item, MARGIN_X + index * 4.12, top, 3.82, 5.25, index === 0 ? "244C75" : index === 1 ? "C56A2A" : "4B7F52");
    });
    return;
  }

  blocks.slice(0, 3).forEach((block, index) => {
    const x = MARGIN_X + index * 4.12;
    slide.addShape("roundRect", {
      x,
      y: top,
      w: 3.82,
      h: 5.25,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addShape("rect", { x, y: top, w: 3.82, h: 0.12, fill: { color: index === 0 ? "244C75" : index === 1 ? "C56A2A" : "4B7F52" }, line: { color: index === 0 ? "244C75" : index === 1 ? "C56A2A" : "4B7F52" } });
    slide.addText(block.title ?? "", {
      x: x + 0.22,
      y: top + 0.34,
      w: 3.38,
      h: 0.42,
      fontFace: "Microsoft YaHei",
      fontSize: 13,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    addItemRows(slide, (block.items ?? []) as Record<string, unknown>[], x + 0.22, top + 1.02, 3.38, 1.18);
  });
}

/**
 * 绘制业务矩阵页。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addProductMatrixSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const table = findBlocks(spec, ["table"])[0];
  const card = findBlocks(spec, ["card", "scenario"])[0];
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);

  if (table) {
    addBlock(slide, table, MARGIN_X, top, 7.3, 5.25);
  }
  if (card) {
    slide.addShape("roundRect", {
      x: 8.15,
      y: top,
      w: 4.55,
      h: 5.25,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addText(card.title ?? "", {
      x: 8.45,
      y: top + 0.35,
      w: 3.95,
      h: 0.38,
      fontFace: "Microsoft YaHei",
      fontSize: 14,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addShape("line", { x: 8.45, y: top + 0.84, w: 3.95, h: 0, line: { color: "E8A94D", width: 1.8 } });
    addItemRows(slide, (card.items ?? []) as Record<string, unknown>[], 8.45, top + 0.95, 3.95, 1.25);
  }
}

/**
 * 绘制数据洞察页，左侧突出关键数字，右侧承载表格或解释内容。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addDataInsightSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const metricBlocks = findBlocks(spec, ["metric"]);
  const tableBlock = findBlocks(spec, ["table"])[0];
  const textBlocks = findBlocks(spec, ["text", "bullet_list", "quote", "conclusion"]);
  const primaryMetric = metricBlocks[0];

  slide.addShape("roundRect", {
    x: MARGIN_X,
    y: top,
    w: 4.2,
    h: 5.35,
    rectRadius: 0.1,
    fill: { color: "10233F" },
    line: { color: "10233F" },
  });
  slide.addText(primaryMetric?.title ?? "核心数据", {
    x: 0.82,
    y: top + 0.48,
    w: 3.6,
    h: 0.3,
    fontFace: "Microsoft YaHei",
    fontSize: 13,
    color: "DCE8F6",
    margin: 0,
    fit: "shrink",
  });
  slide.addText(text(primaryMetric?.value ?? spec.key_message ?? spec.title), {
    x: 0.82,
    y: top + 1.12,
    w: 3.55,
    h: 0.86,
    fontFace: "Microsoft YaHei",
    fontSize: 34,
    bold: true,
    color: "F3C778",
    margin: 0,
    fit: "shrink",
  });
  slide.addText(text(primaryMetric?.description ?? spec.key_message), {
    x: 0.82,
    y: top + 2.18,
    w: 3.45,
    h: 1.15,
    fontFace: "Microsoft YaHei",
    fontSize: 12,
    color: "FFFFFF",
    margin: 0,
    fit: "shrink",
  });

  metricBlocks.slice(1, 4).forEach((block, index) => {
    addBlock(slide, block, 5.0 + index * 2.55, top, 2.35, 1.22);
  });

  if (tableBlock) {
    addBlock(slide, tableBlock, 5.0, top + 1.52, 7.75, 3.83);
    return;
  }

  textBlocks.slice(0, 2).forEach((block, index) => {
    addBlock(slide, block, 5.0, top + 1.52 + index * 1.95, 7.75, 1.75);
  });
}

/**
 * 绘制风险矩阵页，按风险等级使用不同颜色区分。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
/**
 * 绘制单 block 风险页，将风险 items 展开为横向三张卡片。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *   block: 包含风险 items 的内容块。
 *
 * Returns:
 *   无返回值。
 */
function addRiskItemCardsSlide(pptx: PptxDocument, spec: SlideSpec, block: ContentBlock): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const items = ((block.items ?? []) as Record<string, unknown>[]).slice(0, 3);
  const colors = ["C0392B", "D98B2B", "4B7F52"];

  slide.addText(block.title ?? "核心风险", {
    x: MARGIN_X,
    y: top,
    w: 11.9,
    h: 0.34,
    fontFace: "Microsoft YaHei",
    fontSize: 14,
    bold: true,
    color: TITLE_COLOR,
    margin: 0,
    fit: "shrink",
  });

  items.forEach((item, index) => {
    const x = MARGIN_X + index * 4.12;
    const color = colors[index % colors.length];
    const title = pick(item, ["title", "name"]) || `风险 ${index + 1}`;
    const detail = pick(item, ["content", "description", "summary", "mitigation"]);
    const level = pick(item, ["level", "risk_level"]) || `风险 ${index + 1}`;

    slide.addShape("roundRect", {
      x,
      y: top + 0.68,
      w: 3.82,
      h: 4.58,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addShape("rect", { x, y: top + 0.68, w: 3.82, h: 0.14, fill: { color }, line: { color } });
    slide.addText(level, {
      x: x + 0.24,
      y: top + 1.02,
      w: 1.4,
      h: 0.24,
      fontFace: "Microsoft YaHei",
      fontSize: 9.5,
      bold: true,
      color,
      margin: 0,
      fit: "shrink",
    });
    slide.addText(title, {
      x: x + 0.24,
      y: top + 1.42,
      w: 3.34,
      h: 0.66,
      fontFace: "Microsoft YaHei",
      fontSize: 14,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
      breakLine: false,
    });
    slide.addText(detail, {
      x: x + 0.24,
      y: top + 2.3,
      w: 3.32,
      h: 2.25,
      fontFace: "Microsoft YaHei",
      fontSize: 11,
      color: TEXT_COLOR,
      valign: "top",
      margin: 0,
      fit: "shrink",
      breakLine: false,
    });
  });
}

function addRiskMatrixSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const riskBlocks = findBlocks(spec, ["risk"]);
  const supportBlocks = (spec.blocks ?? []).filter((block) => block.type !== "risk");
  const riskColors = ["C0392B", "D98B2B", "4B7F52"];

  if (!riskBlocks.length) {
    addGenericSlide(pptx, spec);
    return;
  }

  if (riskBlocks.length === 1 && !supportBlocks.length && (riskBlocks[0].items ?? []).length > 1) {
    addRiskItemCardsSlide(pptx, spec, riskBlocks[0]);
    return;
  }

  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);

  riskBlocks.slice(0, 2).forEach((block, index) => {
    const x = MARGIN_X + index * 3.68;
    const color = riskColors[index % riskColors.length];
    slide.addShape("roundRect", {
      x,
      y: top,
      w: 3.42,
      h: 5.25,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color, width: 1.4 },
    });
    slide.addShape("rect", { x, y: top, w: 3.42, h: 0.12, fill: { color }, line: { color } });
    slide.addText(block.title ?? `风险 ${index + 1}`, {
      x: x + 0.22,
      y: top + 0.28,
      w: 2.98,
      h: 0.48,
      fontFace: "Microsoft YaHei",
      fontSize: 12,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    addItemRows(slide, (block.items ?? []) as Record<string, unknown>[], x + 0.22, top + 0.98, 2.98, 1.18);
  });

  supportBlocks.slice(0, 3).forEach((block, index) => {
    addBlock(slide, block, 8.05, top + index * 1.72, 4.65, 1.48);
  });
}

/**
 * 绘制资金用途页，使用横向比例条和三栏说明呈现。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addFundingAllocationSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const metric = findBlocks(spec, ["metric"])[0];
  const items = findBlocks(spec, ["budget", "scenario", "card"])
    .flatMap((block) => block.items ?? [])
    .slice(0, 5);
  const colors = ["244C75", "C56A2A", "4B7F52", "7A5C9D", "6B7C90"];

  if (!items.length) {
    addGenericSlide(pptx, spec);
    return;
  }

  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  if (metric) {
    slide.addShape("roundRect", {
      x: MARGIN_X,
      y: top,
      w: 3.75,
      h: 5.35,
      rectRadius: 0.1,
      fill: { color: "10233F" },
      line: { color: "10233F" },
    });
    slide.addText(metric.title ?? "计划融资总额", {
      x: 0.86,
      y: top + 0.5,
      w: 3.1,
      h: 0.3,
      fontFace: "Microsoft YaHei",
      fontSize: 13,
      color: "DCE8F6",
      margin: 0,
      fit: "shrink",
    });
    slide.addText(text(metric.value), {
      x: 0.86,
      y: top + 1.18,
      w: 3.1,
      h: 0.78,
      fontFace: "Microsoft YaHei",
      fontSize: 31,
      bold: true,
      color: "F3C778",
      margin: 0,
      fit: "shrink",
    });
    slide.addText(text(metric.description), {
      x: 0.86,
      y: top + 2.22,
      w: 3.0,
      h: 1.05,
      fontFace: "Microsoft YaHei",
      fontSize: 11,
      color: "FFFFFF",
      margin: 0,
      fit: "shrink",
    });
  }

  const barX = metric ? 4.75 : 1.05;
  const barY = top + 0.35;
  const barW = metric ? 7.85 : 11.25;
  const barH = 0.58;
  const segmentW = barW / items.length;

  items.forEach((item, index) => {
    const data = item as Record<string, unknown>;
    const color = colors[index % colors.length];
    slide.addShape("rect", {
      x: barX + index * segmentW,
      y: barY,
      w: segmentW,
      h: barH,
      fill: { color },
      line: { color },
    });
    slide.addText(pick(data, ["value", "ratio", "amount"]) || `${Math.round(100 / items.length)}%`, {
      x: barX + index * segmentW + 0.08,
      y: barY + 0.13,
      w: segmentW - 0.16,
      h: 0.22,
      fontFace: "Microsoft YaHei",
      fontSize: 10,
      bold: true,
      color: "FFFFFF",
      align: "center",
      margin: 0,
      fit: "shrink",
    });
  });

  items.slice(0, 3).forEach((item, index) => {
    const data = item as Record<string, unknown>;
    const x = (metric ? 4.75 : MARGIN_X) + index * (metric ? 2.75 : 4.12);
    const color = colors[index % colors.length];
    slide.addShape("roundRect", {
      x,
      y: top + 1.35,
      w: metric ? 2.55 : 3.82,
      h: 3.9,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addShape("rect", { x, y: top + 1.35, w: metric ? 2.55 : 3.82, h: 0.14, fill: { color }, line: { color } });
    slide.addText(pick(data, ["title", "name", "usage", "phase"]), {
      x: x + 0.22,
      y: top + 1.72,
      w: metric ? 2.1 : 3.35,
      h: 0.4,
      fontFace: "Microsoft YaHei",
      fontSize: 13,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addText(pick(data, ["content", "description", "summary", "value", "amount"]), {
      x: x + 0.22,
      y: top + 2.35,
      w: metric ? 2.1 : 3.35,
      h: 2.28,
      fontFace: "Microsoft YaHei",
      fontSize: 10,
      color: TEXT_COLOR,
      margin: 0,
      fit: "shrink",
      breakLine: true,
    });
  });
}

/**
 * 绘制横向时间线页，避免时间节点退化为普通卡片网格。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addTimelineSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const items = findBlocks(spec, ["timeline", "card"])
    .flatMap((block) => block.items ?? [])
    .slice(0, 6);

  if (!items.length) {
    addGenericSlide(pptx, spec);
    return;
  }

  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const lineY = top + 2.25;
  slide.addShape("line", { x: 1.05, y: lineY, w: 11.15, h: 0, line: { color: "244C75", width: 2.4 } });

  items.forEach((item, index) => {
    const data = item as Record<string, unknown>;
    const x = 1.0 + index * (11.1 / Math.max(1, items.length - 1));
    const cardY = index % 2 === 0 ? top + 0.65 : top + 2.7;
    slide.addShape("ellipse", {
      x: x - 0.11,
      y: lineY - 0.11,
      w: 0.22,
      h: 0.22,
      fill: { color: "E8A94D" },
      line: { color: "244C75", width: 1 },
    });
    slide.addShape("line", {
      x,
      y: index % 2 === 0 ? cardY + 1.05 : lineY + 0.14,
      w: 0,
      h: index % 2 === 0 ? lineY - cardY - 1.05 : cardY - lineY - 0.14,
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addShape("roundRect", {
      x: x - 0.86,
      y: cardY,
      w: 1.72,
      h: 1.05,
      rectRadius: 0.06,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 0.8 },
    });
    slide.addText(pick(data, ["time", "phase", "title", "name"]), {
      x: x - 0.72,
      y: cardY + 0.12,
      w: 1.44,
      h: 0.24,
      fontFace: "Microsoft YaHei",
      fontSize: 8.5,
      bold: true,
      color: TITLE_COLOR,
      align: "center",
      margin: 0,
      fit: "shrink",
    });
    slide.addText(pick(data, ["content", "description", "summary", "value"]), {
      x: x - 0.72,
      y: cardY + 0.42,
      w: 1.44,
      h: 0.42,
      fontFace: "Microsoft YaHei",
      fontSize: 6.8,
      color: TEXT_COLOR,
      align: "center",
      margin: 0,
      fit: "shrink",
    });
  });
}

/**
 * 绘制应用场景网格页。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addApplicationGridSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const items = findBlocks(spec, ["scenario", "card"])
    .flatMap((block) => block.items ?? [])
    .slice(0, 6);

  if (!items.length) {
    addGenericSlide(pptx, spec);
    return;
  }

  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const colors = ["244C75", "C56A2A", "4B7F52", "7A5C9D", "6B7C90", "B25D4A"];

  items.forEach((item, index) => {
    const data = item as Record<string, unknown>;
    const row = Math.floor(index / 3);
    const col = index % 3;
    const x = MARGIN_X + col * 4.12;
    const y = top + row * 2.45;
    const color = colors[index % colors.length];

    slide.addShape("roundRect", {
      x,
      y,
      w: 3.82,
      h: 2.12,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addShape("ellipse", {
      x: x + 0.22,
      y: y + 0.2,
      w: 0.42,
      h: 0.42,
      fill: { color },
      line: { color },
    });
    slide.addText(pick(data, ["title", "name", "scenario", "phase"]), {
      x: x + 0.78,
      y: y + 0.2,
      w: 2.75,
      h: 0.34,
      fontFace: "Microsoft YaHei",
      fontSize: 12.5,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addText(pick(data, ["content", "description", "summary", "value"]), {
      x: x + 0.22,
      y: y + 0.82,
      w: 3.35,
      h: 0.92,
      fontFace: "Microsoft YaHei",
      fontSize: 9.4,
      color: TEXT_COLOR,
      margin: 0,
      fit: "shrink",
      breakLine: true,
    });
  });
}

/**
 * 绘制投资结论页。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addTitleContentSlide(pptx: PptxDocument, spec: SlideSpec): void {
  const bulletBlock = findBlocks(spec, ["bullet_list"])[0];
  const bullets = (bulletBlock?.bullets ?? []).slice(0, 6);
  const primary = bullets[0] ?? spec.key_message ?? spec.title;
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);

  slide.addShape("roundRect", {
    x: MARGIN_X,
    y: top,
    w: 4.6,
    h: 5.25,
    rectRadius: 0.1,
    fill: { color: "7A1F1F" },
    line: { color: "7A1F1F" },
  });
  slide.addText("投资评级", {
    x: 0.9,
    y: top + 0.55,
    w: 3.8,
    h: 0.3,
    fontFace: "Microsoft YaHei",
    fontSize: 14,
    color: "F2C4A8",
    margin: 0,
  });
  slide.addText(primary, {
    x: 0.9,
    y: top + 1.22,
    w: 3.85,
    h: 1.5,
    fontFace: "Microsoft YaHei",
    fontSize: 22,
    bold: true,
    color: "FFFFFF",
    margin: 0,
    fit: "shrink",
  });

  slide.addShape("roundRect", {
    x: 5.55,
    y: top,
    w: 7.15,
    h: 5.25,
    rectRadius: 0.08,
    fill: { color: "FFFFFF" },
    line: { color: BORDER_COLOR, width: 1 },
  });
  slide.addText(bulletBlock?.title ?? "核心理由", {
    x: 5.9,
    y: top + 0.32,
    w: 6.35,
    h: 0.32,
    fontFace: "Microsoft YaHei",
    fontSize: 14,
    bold: true,
    color: TITLE_COLOR,
    margin: 0,
  });
  slide.addText(bullets.slice(1).map((item, index) => `${index + 1}. ${item}`).join("\n"), {
    x: 5.9,
    y: top + 0.9,
    w: 6.35,
    h: 3.9,
    fontFace: "Microsoft YaHei",
    fontSize: 11.2,
    color: TEXT_COLOR,
    margin: 0,
    fit: "shrink",
    breakLine: true,
  });
}

/**
 * 绘制总结页，左侧放核心结论，右侧放行动清单。
 *
 * Args:
 *   pptx: pptxgenjs 文档对象。
 *   spec: 当前 SlideSpec。
 *
 * Returns:
 *   无返回值。
 */
function addSummarySlide(pptx: PptxDocument, spec: SlideSpec): void {
  const slide = pptx.addSlide();
  slide.background = { color: "F8FAFC" };
  const top = addSlideHeader(slide, spec);
  const conclusion = findBlocks(spec, ["conclusion", "text", "quote"])[0];
  const actions = findBlocks(spec, ["action", "bullet_list", "card"]);

  slide.addShape("roundRect", {
    x: MARGIN_X,
    y: top,
    w: 5.2,
    h: 5.35,
    rectRadius: 0.1,
    fill: { color: "10233F" },
    line: { color: "10233F" },
  });
  slide.addText("最终结论", {
    x: 0.9,
    y: top + 0.55,
    w: 4.3,
    h: 0.36,
    fontFace: "Microsoft YaHei",
    fontSize: 15,
    bold: true,
    color: "F3C778",
    margin: 0,
    fit: "shrink",
  });
  slide.addText(text(spec.key_message ?? conclusion?.title ?? spec.title), {
    x: 0.9,
    y: top + 1.22,
    w: 4.25,
    h: 2.15,
    fontFace: "Microsoft YaHei",
    fontSize: 18,
    bold: true,
    color: "FFFFFF",
    margin: 0,
    fit: "shrink",
  });

  if (actions.length) {
    actions.slice(0, 3).forEach((block, index) => {
      addBlock(slide, block, 6.15, top + index * 1.78, 6.55, 1.52);
    });
  } else {
    slide.addShape("roundRect", {
      x: 6.15,
      y: top,
      w: 6.55,
      h: 5.35,
      rectRadius: 0.08,
      fill: { color: "FFFFFF" },
      line: { color: BORDER_COLOR, width: 1 },
    });
    slide.addText(conclusion?.title ?? "结论说明", {
      x: 6.45,
      y: top + 0.35,
      w: 5.95,
      h: 0.35,
      fontFace: "Microsoft YaHei",
      fontSize: 14,
      bold: true,
      color: TITLE_COLOR,
      margin: 0,
      fit: "shrink",
    });
    slide.addText(text(conclusion?.content ?? ""), {
      x: 6.45,
      y: top + 0.95,
      w: 5.95,
      h: 3.8,
      fontFace: "Microsoft YaHei",
      fontSize: 12,
      color: TEXT_COLOR,
      margin: 0,
      fit: "shrink",
      breakLine: true,
    });
  }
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
/**
 * 将 DeckSpec 导出为可编辑的 PPTX Buffer。
 *
 * Args:
 *   deck: 后端生成的整份 PPT 结构化数据。
 *
 * Returns:
 *   PPTX 文件的二进制 Buffer。
 */
export async function exportDeckToPptx(deck: DeckSpec): Promise<Buffer> {
  const PptxGenCtor = (PptxGenJS as any).default ?? PptxGenJS;
  const pptx = new PptxGenCtor();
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
    switch (spec.layout) {
      case "cover":
        addCoverSlide(pptx, spec, deck);
        break;
      case "agenda":
        addAgendaSlide(pptx, spec);
        break;
      case "two_column":
        addTwoColumnSlide(pptx, spec);
        break;
      case "three_cards":
        addThreeCardsSlide(pptx, spec);
        break;
      case "four_cards":
        addFourCardsSlide(pptx, spec);
        break;
      case "product_matrix":
        addProductMatrixSlide(pptx, spec);
        break;
      case "data_insight":
        addDataInsightSlide(pptx, spec);
        break;
      case "risk_matrix":
        addRiskMatrixSlide(pptx, spec);
        break;
      case "funding_allocation":
        addFundingAllocationSlide(pptx, spec);
        break;
      case "timeline":
        addTimelineSlide(pptx, spec);
        break;
      case "application_grid":
        addApplicationGridSlide(pptx, spec);
        break;
      case "summary":
        addSummarySlide(pptx, spec);
        break;
      case "title_content":
        addTitleContentSlide(pptx, spec);
        break;
      case "yiguan_showcase":
        addYiguanShowcaseSlide(pptx, spec);
        break;
      default:
        addGenericSlide(pptx, spec);
    }
  }

  const output = await pptx.write({ outputType: "nodebuffer" });
  return Buffer.isBuffer(output) ? output : Buffer.from(output as ArrayBuffer);
}
