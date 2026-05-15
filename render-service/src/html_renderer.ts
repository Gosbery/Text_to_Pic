import type { ContentBlock, DeckSpec, SlideSpec } from "./types.js";

type SlideHtmlRenderer = (slide: SlideSpec, deck: DeckSpec) => string;

/**
 * 转义 HTML 文本，避免 DeckSpec 内容破坏页面结构。
 *
 * Args:
 *   value: 需要输出到 HTML 的任意值。
 *
 * Returns:
 *   可安全插入 HTML 文本节点的字符串。
 */
function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * 从复杂 item 中读取第一个存在的字段。
 *
 * Args:
 *   item: DeckSpec block.items 中的单个对象。
 *   keys: 候选字段名，按优先级排列。
 *
 * Returns:
 *   字段存在时返回字符串，否则返回空字符串。
 */
function pickItemText(item: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = item[key];
    if (value !== undefined && value !== null && String(value).trim()) {
      return String(value);
    }
  }
  return "";
}

/**
 * 渲染通用内容块。
 *
 * Args:
 *   block: 单个 ContentBlock。
 *
 * Returns:
 *   当前内容块对应的 HTML 片段。
 */
function renderBlock(block: ContentBlock): string {
  const title = block.title ? `<h3>${escapeHtml(block.title)}</h3>` : "";
  const items = block.items ?? [];

  switch (block.type) {
    case "action":
      if (items.length > 0) {
        return `<section class="block block-action">${title}<div class="card-grid">${items
          .map((item) => {
            const row = item as Record<string, unknown>;
            return `<article class="info-card"><h4>${escapeHtml(pickItemText(row, ["title", "name", "action", "task"]))}</h4><p>${escapeHtml(pickItemText(row, ["content", "description", "owner", "deadline", "value"]))}</p></article>`;
          })
          .join("")}</div></section>`;
      }
      return `<section class="block block-${block.type}">${title}<p>${escapeHtml(block.content)}</p></section>`;
    case "text":
    case "quote":
    case "conclusion":
      return `<section class="block block-${block.type}">${title}<p>${escapeHtml(block.content)}</p></section>`;
    case "bullet_list":
      return `<section class="block block-bullets">${title}<ul>${(block.bullets ?? [])
        .map((bullet) => `<li>${escapeHtml(bullet)}</li>`)
        .join("")}</ul></section>`;
    case "metric":
      return `<section class="block block-metric">${title}<div class="metric-value">${escapeHtml(block.value)}</div><p>${escapeHtml(block.description)}</p></section>`;
    case "table":
      return `<section class="block block-table">${title}<table><thead><tr>${(block.headers ?? [])
        .map((header) => `<th>${escapeHtml(header)}</th>`)
        .join("")}</tr></thead><tbody>${(block.rows ?? [])
        .map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></section>`;
    case "risk":
      return `<section class="block block-risk">${title}<div class="risk-grid">${items
        .map((item) => {
          const row = item as Record<string, unknown>;
          const level = pickItemText(row, ["level"]);
          const probability = pickItemText(row, ["probability"]);
          const impact = pickItemText(row, ["impact"]);
          const detail = pickItemText(row, ["mitigation", "content", "description"]);
          const metadata = [
            level ? `<dt>Level</dt><dd>${escapeHtml(level)}</dd>` : "",
            probability ? `<dt>Probability</dt><dd>${escapeHtml(probability)}</dd>` : "",
            impact ? `<dt>Impact</dt><dd>${escapeHtml(impact)}</dd>` : "",
          ].join("");
          return `<article class="risk-card"><h4>${escapeHtml(pickItemText(row, ["name", "title"]))}</h4>${metadata ? `<dl>${metadata}</dl>` : ""}<p>${escapeHtml(detail)}</p></article>`;
        })
        .join("")}</div></section>`;
    case "timeline":
    case "card":
    case "budget":
    case "scenario":
      return `<section class="block block-cards">${title}<div class="card-grid">${items
        .map((item) => {
          const row = item as Record<string, unknown>;
          return `<article class="info-card"><h4>${escapeHtml(pickItemText(row, ["title", "name", "phase", "time"]))}</h4><p>${escapeHtml(pickItemText(row, ["content", "description", "summary", "value"]))}</p></article>`;
        })
        .join("")}</div></section>`;
    case "image":
    case "chart":
      return `<section class="block block-placeholder">${title}<p>${escapeHtml(block.description ?? block.content ?? "可视化内容占位")}</p></section>`;
    default:
      return `<section class="block">${title}<p>${escapeHtml(block.content)}</p></section>`;
  }
}

/**
 * 渲染页面标题区域。
 *
 * Args:
 *   slide: 当前幻灯片结构。
 *
 * Returns:
 *   页面标题 HTML。
 */
function renderSlideHeader(slide: SlideSpec): string {
  const subtitle = slide.subtitle ? `<p class="subtitle">${escapeHtml(slide.subtitle)}</p>` : "";
  const keyMessage = slide.key_message ? `<p class="key-message">${escapeHtml(slide.key_message)}</p>` : "";
  return `<header><span class="page-index">${String(slide.page).padStart(2, "0")}</span><h2>${escapeHtml(slide.title)}</h2>${subtitle}${keyMessage}</header>`;
}

/**
 * 渲染封面页。
 *
 * Args:
 *   slide: 当前封面页。
 *   deck: 整份 DeckSpec。
 *
 * Returns:
 *   封面页 HTML。
 */
function renderCoverSlide(slide: SlideSpec, deck: DeckSpec): string {
  const subtitle = slide.subtitle ?? deck.narrative ?? deck.target_audience ?? "";
  return `<section class="slide cover"><div><p class="deck-type">${escapeHtml(deck.ppt_type)}</p><h1>${escapeHtml(slide.title || deck.ppt_title)}</h1><p class="cover-subtitle">${escapeHtml(subtitle)}</p></div></section>`;
}

/**
 * 渲染风险矩阵页。
 *
 * Args:
 *   slide: 当前风险矩阵页。
 *
 * Returns:
 *   风险矩阵页 HTML。
 */
function renderRiskMatrixSlide(slide: SlideSpec): string {
  return `<section class="slide risk-matrix">${renderSlideHeader(slide)}<main>${(slide.blocks ?? [])
    .map(renderBlock)
    .join("")}</main></section>`;
}

/**
 * 渲染通用内容页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   通用内容页 HTML。
 */
function renderGenericSlide(slide: SlideSpec): string {
  return `<section class="slide layout-${escapeHtml(slide.layout || "generic")}">${renderSlideHeader(slide)}<main>${(slide.blocks ?? [])
    .map(renderBlock)
    .join("")}</main></section>`;
}

const slideRenderers: Record<string, SlideHtmlRenderer> = {
  cover: renderCoverSlide,
  risk_matrix: renderRiskMatrixSlide,
  title_content: renderGenericSlide,
  two_column: renderGenericSlide,
  three_cards: renderGenericSlide,
  timeline: renderGenericSlide,
  comparison: renderGenericSlide,
  summary: renderGenericSlide,
  section: renderGenericSlide,
  chart_slide: renderGenericSlide,
};

/**
 * 将 DeckSpec 渲染成完整 HTML 页面。
 *
 * Args:
 *   deck: 后端生成的整份 PPT 结构化数据。
 *
 * Returns:
 *   可直接在浏览器中预览的完整 HTML 字符串。
 */
export function renderDeckHtml(deck: DeckSpec): string {
  const slides = (deck.slides ?? [])
    .map((slide) => {
      const renderer = slideRenderers[slide.layout] ?? renderGenericSlide;
      return renderer(slide, deck);
    })
    .join("\n");

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(deck.ppt_title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #e8edf3; color: #172033; font-family: "Microsoft YaHei", "PingFang SC", Arial, sans-serif; }
    .deck { display: grid; gap: 28px; padding: 28px; }
    .slide { width: 1280px; height: 720px; margin: 0 auto; padding: 54px 64px; background: #f8fafc; border: 1px solid #d8e0ea; box-shadow: 0 18px 45px rgba(23, 32, 51, 0.16); overflow: hidden; }
    .cover { display: flex; align-items: center; background: linear-gradient(135deg, #10233f 0%, #234c75 56%, #f0b85a 56%, #f0b85a 100%); color: #fff; }
    .cover h1 { width: 760px; margin: 18px 0; font-size: 58px; line-height: 1.12; }
    .deck-type { font-size: 18px; text-transform: uppercase; letter-spacing: 0; color: #f7d28d; }
    .cover-subtitle { width: 660px; font-size: 24px; line-height: 1.45; color: #dce8f6; }
    header { position: relative; padding-bottom: 18px; border-bottom: 2px solid #d9e2ec; }
    header h2 { width: 920px; margin: 0; font-size: 34px; line-height: 1.18; color: #10233f; }
    .page-index { position: absolute; right: 0; top: 2px; font-size: 28px; color: #97a6b8; }
    .subtitle, .key-message { margin: 10px 0 0; font-size: 17px; line-height: 1.45; color: #4a5b70; }
    main { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; padding-top: 24px; }
    .block { min-width: 0; padding: 18px; border: 1px solid #dce4ee; border-radius: 8px; background: #fff; }
    .block h3 { margin: 0 0 12px; font-size: 21px; color: #10233f; }
    .block p, .block li, .block td, .block th { font-size: 16px; line-height: 1.45; }
    .block ul { margin: 0; padding-left: 22px; }
    .metric-value { font-size: 42px; font-weight: 700; color: #bb5b24; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d9e2ec; padding: 8px 10px; text-align: left; }
    th { background: #edf3f9; color: #26384f; }
    .risk-grid, .card-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .risk-card, .info-card { padding: 14px; border-radius: 8px; background: #f5f8fb; border: 1px solid #dce4ee; }
    .risk-card h4, .info-card h4 { margin: 0 0 10px; font-size: 17px; color: #10233f; }
    dl { display: grid; grid-template-columns: 92px 1fr; gap: 4px 8px; margin: 0 0 10px; font-size: 13px; }
    dt { color: #6b7c90; }
    dd { margin: 0; color: #26384f; font-weight: 600; }
    @media print { body { background: #fff; } .deck { padding: 0; gap: 0; } .slide { box-shadow: none; page-break-after: always; } }
  </style>
</head>
<body>
  <div class="deck">
${slides}
  </div>
</body>
</html>`;
}
