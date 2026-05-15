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
 * 生成可用于 CSS class 的 layout 名称。
 *
 * Args:
 *   value: 原始 layout 名称。
 *
 * Returns:
 *   只包含安全字符的 CSS class 片段。
 */
function safeClass(value: unknown): string {
  return String(value || "generic").replace(/[^a-zA-Z0-9_-]/g, "-");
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
 * 查找指定类型的内容块。
 *
 * Args:
 *   slide: 当前幻灯片。
 *   types: 需要匹配的 block 类型列表。
 *
 * Returns:
 *   匹配到的内容块列表。
 */
function findBlocks(slide: SlideSpec, types: string[]): ContentBlock[] {
  return (slide.blocks ?? []).filter((block) => types.includes(block.type));
}

/**
 * 汇总指定类型内容块里的 items。
 *
 * Args:
 *   slide: 当前幻灯片。
 *   types: 需要匹配的 block 类型列表。
 *
 * Returns:
 *   汇总后的 items 数组。
 */
function collectItems(slide: SlideSpec, types: string[]): Record<string, unknown>[] {
  return findBlocks(slide, types).flatMap((block) => block.items ?? []) as Record<string, unknown>[];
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
      return `<section class="block block-risk">${title}<div class="risk-grid">${renderRiskCards(items as Record<string, unknown>[])}</div></section>`;
    case "timeline":
    case "card":
    case "budget":
    case "scenario":
      return `<section class="block block-cards">${title}<div class="card-grid">${renderInfoCards(items as Record<string, unknown>[])}</div></section>`;
    case "image":
    case "chart":
      return `<section class="block block-placeholder">${title}<p>${escapeHtml(block.description ?? block.content ?? "可视化内容占位")}</p></section>`;
    default:
      return `<section class="block">${title}<p>${escapeHtml(block.content)}</p></section>`;
  }
}

/**
 * 渲染信息卡片列表。
 *
 * Args:
 *   items: 内容项数组。
 *
 * Returns:
 *   信息卡片 HTML。
 */
function renderInfoCards(items: Record<string, unknown>[]): string {
  return items
    .map((item) => `<article class="info-card"><h4>${escapeHtml(pickItemText(item, ["title", "name", "phase", "time", "usage"]))}</h4><p>${escapeHtml(pickItemText(item, ["content", "description", "summary", "value", "amount"]))}</p></article>`)
    .join("");
}

/**
 * 渲染风险卡片列表。
 *
 * Args:
 *   items: 风险项数组。
 *
 * Returns:
 *   风险卡片 HTML。
 */
function renderRiskCards(items: Record<string, unknown>[]): string {
  return items
    .map((item, index) => {
      const level = pickItemText(item, ["level"]);
      const probability = pickItemText(item, ["probability"]);
      const impact = pickItemText(item, ["impact"]);
      const detail = pickItemText(item, ["mitigation", "content", "description"]);
      const tone = level.includes("高") || index === 0 ? "high" : level.includes("中") || index === 1 ? "medium" : "low";
      const meta = [
        probability ? `<span>概率 ${escapeHtml(probability)}</span>` : "",
        impact ? `<span>影响 ${escapeHtml(impact)}</span>` : "",
      ].join("");
      return `<article class="risk-card risk-${tone}"><div class="risk-level">${escapeHtml(level || `风险 ${index + 1}`)}</div><h4>${escapeHtml(pickItemText(item, ["name", "title"]))}</h4>${meta ? `<div class="risk-meta">${meta}</div>` : ""}<p>${escapeHtml(detail)}</p></article>`;
    })
    .join("");
}

/**
 * 渲染一组紧凑信息行，避免卡片内再套卡片。
 *
 * Args:
 *   items: 内容项数组。
 *
 * Returns:
 *   信息行 HTML。
 */
function renderItemRows(items: Record<string, unknown>[]): string {
  return items
    .map((item) => `<div class="item-row"><h4>${escapeHtml(pickItemText(item, ["title", "name", "phase", "time", "usage"]))}</h4><p>${escapeHtml(pickItemText(item, ["content", "description", "summary", "value", "amount"]))}</p></div>`)
    .join("");
}

/**
 * 渲染 block 的标题和 items 行。
 *
 * Args:
 *   block: 当前内容块。
 *
 * Returns:
 *   面板 HTML。
 */
function renderPanelBlock(block: ContentBlock): string {
  const title = block.title ? `<h3>${escapeHtml(block.title)}</h3>` : "";
  const rows = block.items?.length ? renderItemRows(block.items as Record<string, unknown>[]) : `<p>${escapeHtml(block.content)}</p>`;
  return `<section class="panel-block">${title}${rows}</section>`;
}

/**
 * 把单个 item 渲染成独立面板。
 *
 * Args:
 *   item: 内容项。
 *
 * Returns:
 *   独立面板 HTML。
 */
function renderItemPanel(item: Record<string, unknown>): string {
  return `<section class="panel-block"><h3>${escapeHtml(pickItemText(item, ["title", "name", "phase", "time", "usage"]))}</h3><p>${escapeHtml(pickItemText(item, ["content", "description", "summary", "value", "amount"]))}</p></section>`;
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
 * 渲染目录页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   目录页 HTML。
 */
function renderAgendaSlide(slide: SlideSpec): string {
  const bullets = (slide.blocks ?? []).flatMap((block) => block.bullets ?? []);
  const agenda = bullets.length
    ? bullets.map((bullet, index) => `<li><span>${String(index + 1).padStart(2, "0")}</span><p>${escapeHtml(bullet)}</p></li>`).join("")
    : (slide.blocks ?? []).map(renderBlock).join("");
  return `<section class="slide layout-agenda">${renderSlideHeader(slide)}<main class="agenda-layout"><ol>${agenda}</ol></main></section>`;
}

/**
 * 渲染左右双栏页，使用行式要点避免卡片套卡片。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   双栏页 HTML。
 */
function renderTwoColumnSlide(slide: SlideSpec): string {
  const blocks = slide.blocks ?? [];
  const panels = blocks.length === 1 && (blocks[0].items ?? []).length > 1
    ? ((blocks[0].items ?? []) as Record<string, unknown>[]).slice(0, 2).map(renderItemPanel).join("")
    : blocks.slice(0, 2).map(renderPanelBlock).join("");
  return `<section class="slide layout-two_column">${renderSlideHeader(slide)}<main class="two-column-layout">${panels}</main></section>`;
}

/**
 * 渲染三主题卡片页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   三卡页 HTML。
 */
function renderThreeCardsSlide(slide: SlideSpec): string {
  const blocks = slide.blocks ?? [];
  const panels = blocks.length === 1 && (blocks[0].items ?? []).length > 1
    ? ((blocks[0].items ?? []) as Record<string, unknown>[]).slice(0, 3).map(renderItemPanel).join("")
    : blocks.slice(0, 3).map(renderPanelBlock).join("");
  return `<section class="slide layout-three_cards">${renderSlideHeader(slide)}<main class="three-card-layout">${panels}</main></section>`;
}

/**
 * 渲染四卡片页，将单个 block 内的四个 items 展开为 2x2 主体布局。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   四卡片页 HTML。
 */
function renderFourCardsSlide(slide: SlideSpec): string {
  const blocks = slide.blocks ?? [];
  const panels = blocks.length === 1 && (blocks[0].items ?? []).length > 1
    ? ((blocks[0].items ?? []) as Record<string, unknown>[]).slice(0, 4).map(renderItemPanel).join("")
    : blocks.slice(0, 4).map(renderPanelBlock).join("");
  return `<section class="slide layout-four_cards">${renderSlideHeader(slide)}<main class="four-card-layout">${panels}</main></section>`;
}

/**
 * 渲染业务矩阵页，左侧表格右侧洞察面板。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   产品矩阵页 HTML。
 */
function renderProductMatrixSlide(slide: SlideSpec): string {
  const table = findBlocks(slide, ["table"])[0];
  const cards = findBlocks(slide, ["card", "scenario"])[0];
  return `<section class="slide layout-product_matrix">${renderSlideHeader(slide)}<main class="product-matrix-layout"><section class="matrix-table">${table ? renderBlock(table) : ""}</section><aside class="matrix-insights">${cards ? renderPanelBlock(cards) : ""}</aside></main></section>`;
}

/**
 * 渲染数据洞察页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   数据洞察页 HTML。
 */
function renderDataInsightSlide(slide: SlideSpec): string {
  const metrics = findBlocks(slide, ["metric"]);
  const primary = metrics[0];
  const table = findBlocks(slide, ["table"])[0];
  const notes = findBlocks(slide, ["text", "bullet_list", "quote", "conclusion"]);
  const sideBlocks = [...metrics.slice(1, 4), ...(table ? [table] : notes)].map(renderBlock).join("");

  return `<section class="slide layout-data_insight">${renderSlideHeader(slide)}<main class="data-insight"><aside class="insight-hero"><p>${escapeHtml(primary?.title ?? "核心数据")}</p><strong>${escapeHtml(primary?.value ?? slide.key_message ?? slide.title)}</strong><span>${escapeHtml(primary?.description ?? slide.key_message ?? "")}</span></aside><section class="insight-side">${sideBlocks}</section></main></section>`;
}

/**
 * 渲染风险矩阵页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   风险矩阵页 HTML。
 */
function renderRiskMatrixSlide(slide: SlideSpec): string {
  const riskBlocks = findBlocks(slide, ["risk"]);
  const supportBlocks = (slide.blocks ?? []).filter((block) => block.type !== "risk");
  if (!riskBlocks.length) {
    return renderGenericSlide(slide);
  }

  const singleRiskItems = (riskBlocks[0].items ?? []) as Record<string, unknown>[];
  if (riskBlocks.length === 1 && !supportBlocks.length && singleRiskItems.length > 1) {
    const cards = renderRiskCards(singleRiskItems.slice(0, 3));
    return `<section class="slide layout-risk_matrix">${renderSlideHeader(slide)}<main class="risk-layout"><section class="risk-main item-cards"><h3 class="risk-section-title">${escapeHtml(riskBlocks[0].title)}</h3><div class="risk-card-grid">${cards}</div></section></main></section>`;
  }

  const riskGroups = riskBlocks
    .slice(0, 2)
    .map((block, index) => {
      const rows = renderItemRows((block.items ?? []) as Record<string, unknown>[]);
      return `<article class="risk-group risk-group-${index}"><h3>${escapeHtml(block.title)}</h3>${rows}</article>`;
    })
    .join("");
  const supportHtml = supportBlocks.length ? `<aside class="risk-support">${supportBlocks.map(renderBlock).join("")}</aside>` : "";
  return `<section class="slide layout-risk_matrix">${renderSlideHeader(slide)}<main class="risk-layout ${supportBlocks.length ? "with-support" : ""}"><section class="risk-main grouped">${riskGroups}</section>${supportHtml}</main></section>`;
}

/**
 * 渲染资金用途页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   资金用途页 HTML。
 */
function renderFundingAllocationSlide(slide: SlideSpec): string {
  const metric = findBlocks(slide, ["metric"])[0];
  const items = collectItems(slide, ["budget", "scenario", "card"]).slice(0, 5);
  if (!items.length) {
    return renderGenericSlide(slide);
  }
  const segments = items
    .map((item, index) => `<div class="fund-segment fund-${index}"><strong>${escapeHtml(pickItemText(item, ["value", "ratio", "amount"]) || `${Math.round(100 / items.length)}%`)}</strong></div>`)
    .join("");
  const metricHtml = metric ? `<aside class="funding-total"><p>${escapeHtml(metric.title ?? "计划融资总额")}</p><strong>${escapeHtml(metric.value)}</strong><span>${escapeHtml(metric.description)}</span></aside>` : "";
  return `<section class="slide layout-funding_allocation">${renderSlideHeader(slide)}<main class="funding-layout">${metricHtml}<section class="funding-detail"><div class="fund-bar">${segments}</div><div class="fund-cards">${renderInfoCards(items.slice(0, 3))}</div></section></main></section>`;
}

/**
 * 渲染横向时间线页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   时间线页 HTML。
 */
function renderTimelineSlide(slide: SlideSpec): string {
  const items = collectItems(slide, ["timeline", "card"]).slice(0, 6);
  if (!items.length) {
    return renderGenericSlide(slide);
  }
  const nodes = items
    .map((item, index) => `<article class="timeline-node ${index % 2 === 0 ? "top" : "bottom"}"><span></span><h4>${escapeHtml(pickItemText(item, ["time", "phase", "title", "name"]))}</h4><p>${escapeHtml(pickItemText(item, ["content", "description", "summary", "value"]))}</p></article>`)
    .join("");
  return `<section class="slide layout-timeline">${renderSlideHeader(slide)}<main class="timeline-layout"><div class="timeline-line"></div>${nodes}</main></section>`;
}

/**
 * 渲染应用场景网格页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   应用场景页 HTML。
 */
function renderApplicationGridSlide(slide: SlideSpec): string {
  const items = collectItems(slide, ["scenario", "card"]).slice(0, 6);
  const blocks = items.length ? renderInfoCards(items) : (slide.blocks ?? []).map(renderBlock).join("");
  return `<section class="slide layout-application_grid">${renderSlideHeader(slide)}<main class="application-grid">${blocks}</main></section>`;
}

/**
 * 渲染投资结论页，强化评级和关键理由。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   投资结论页 HTML。
 */
function renderTitleContentSlide(slide: SlideSpec): string {
  const bulletBlock = findBlocks(slide, ["bullet_list"])[0];
  const bullets = bulletBlock?.bullets ?? [];
  const primary = bullets[0] ?? slide.key_message ?? slide.title;
  const reasons = bullets.slice(1);
  return `<section class="slide layout-title_content">${renderSlideHeader(slide)}<main class="decision-layout"><aside class="decision-rating"><p>投资评级</p><strong>${escapeHtml(primary)}</strong></aside><section class="decision-reasons"><h3>${escapeHtml(bulletBlock?.title ?? "核心理由")}</h3><ul>${reasons.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul></section></main></section>`;
}

/**
 * 渲染总结页。
 *
 * Args:
 *   slide: 当前幻灯片。
 *
 * Returns:
 *   总结页 HTML。
 */
function renderSummarySlide(slide: SlideSpec): string {
  const conclusion = findBlocks(slide, ["conclusion", "text", "quote"])[0];
  const actions = findBlocks(slide, ["action", "bullet_list", "card"]);
  const actionHtml = actions.length
    ? actions.slice(0, 3).map(renderBlock).join("")
    : `<section class="block block-conclusion"><h3>${escapeHtml(conclusion?.title ?? "结论说明")}</h3><p>${escapeHtml(conclusion?.content ?? "")}</p></section>`;
  return `<section class="slide layout-summary">${renderSlideHeader(slide)}<main class="summary-layout"><aside><h3>最终结论</h3><p>${escapeHtml(slide.key_message ?? conclusion?.title ?? slide.title)}</p></aside><section>${actionHtml}</section></main></section>`;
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
  const blocks = slide.blocks ?? [];
  return `<section class="slide layout-${safeClass(slide.layout)}">${renderSlideHeader(slide)}<main class="content-grid blocks-${Math.min(blocks.length || 1, 4)}">${blocks.map(renderBlock).join("")}</main></section>`;
}

const slideRenderers: Record<string, SlideHtmlRenderer> = {
  cover: renderCoverSlide,
  agenda: renderAgendaSlide,
  two_column: renderTwoColumnSlide,
  three_cards: renderThreeCardsSlide,
  four_cards: renderFourCardsSlide,
  product_matrix: renderProductMatrixSlide,
  data_insight: renderDataInsightSlide,
  risk_matrix: renderRiskMatrixSlide,
  funding_allocation: renderFundingAllocationSlide,
  timeline: renderTimelineSlide,
  application_grid: renderApplicationGridSlide,
  summary: renderSummarySlide,
  title_content: renderTitleContentSlide,
  comparison: renderGenericSlide,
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
    .cover { display: flex; align-items: center; background: linear-gradient(135deg, #10233f 0%, #234c75 56%, #e8a94d 56%, #e8a94d 100%); color: #fff; }
    .cover h1 { width: 760px; margin: 18px 0; font-size: 58px; line-height: 1.12; }
    .deck-type { font-size: 18px; letter-spacing: 0; color: #f7d28d; }
    .cover-subtitle { width: 660px; font-size: 24px; line-height: 1.45; color: #dce8f6; }
    header { position: relative; min-height: 86px; padding-bottom: 16px; border-bottom: 2px solid #d9e2ec; }
    header h2 { width: 960px; margin: 0; font-size: 34px; line-height: 1.18; color: #10233f; }
    .page-index { position: absolute; right: 0; top: 2px; font-size: 28px; color: #97a6b8; }
    .subtitle, .key-message { margin: 10px 0 0; font-size: 17px; line-height: 1.45; color: #4a5b70; }
    .content-grid { display: grid; gap: 20px; padding-top: 24px; height: 520px; }
    .content-grid.blocks-1 { grid-template-columns: 1fr; }
    .content-grid.blocks-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .content-grid.blocks-3, .content-grid.blocks-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .block { min-width: 0; padding: 18px; border: 1px solid #dce4ee; border-radius: 8px; background: #fff; overflow: hidden; }
    .block h3 { margin: 0 0 12px; font-size: 21px; color: #10233f; }
    .block p, .block li, .block td, .block th { font-size: 16px; line-height: 1.45; }
    .block ul { margin: 0; padding-left: 22px; }
    .agenda-layout { padding-top: 30px; }
    .agenda-layout ol { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px; margin: 0; padding: 0; list-style: none; }
    .agenda-layout li { display: grid; grid-template-columns: 72px 1fr; align-items: center; min-height: 86px; padding: 18px 22px; border-radius: 8px; background: #fff; border: 1px solid #dce4ee; }
    .agenda-layout span { font-size: 24px; font-weight: 700; color: #c56a2a; }
    .agenda-layout p { margin: 0; font-size: 19px; line-height: 1.38; color: #10233f; font-weight: 700; }
    .two-column-layout { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 28px; padding-top: 28px; }
    .three-card-layout { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; padding-top: 28px; }
    .panel-block { padding: 24px; border-radius: 10px; background: #fff; border: 1px solid #dce4ee; min-height: 410px; overflow: hidden; }
    .three-card-layout .panel-block { min-height: 430px; }
    .panel-block h3 { margin: 0 0 18px; padding-bottom: 14px; border-bottom: 3px solid #e8a94d; color: #10233f; font-size: 22px; }
    .panel-block > p { margin: 0; color: #4a5b70; font-size: 19px; line-height: 1.48; }
    .four-card-layout { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 18px; height: 500px; padding-top: 24px; }
    .four-card-layout .panel-block { min-height: 0; padding: 20px 22px; }
    .four-card-layout .panel-block h3 { margin-bottom: 12px; font-size: 19px; }
    .four-card-layout .panel-block > p { font-size: 15px; line-height: 1.42; }
    .item-row { padding: 13px 0; border-bottom: 1px solid #e5ebf2; }
    .item-row:last-child { border-bottom: none; }
    .item-row h4 { margin: 0 0 6px; color: #10233f; font-size: 17px; }
    .item-row p { margin: 0; color: #4a5b70; font-size: 14px; line-height: 1.38; }
    .product-matrix-layout { display: grid; grid-template-columns: 7.5fr 4.5fr; gap: 26px; padding-top: 26px; }
    .matrix-table .block { height: 100%; }
    .matrix-insights .panel-block { min-height: 450px; background: #10233f; color: #fff; }
    .matrix-insights .panel-block h3 { color: #f3c778; border-bottom-color: rgba(243, 199, 120, 0.55); }
    .matrix-insights .item-row { border-bottom-color: rgba(255, 255, 255, 0.18); }
    .matrix-insights .item-row h4 { color: #fff; }
    .matrix-insights .item-row p { color: #dce8f6; }
    .metric-value { font-size: 42px; font-weight: 700; color: #bb5b24; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d9e2ec; padding: 8px 10px; text-align: left; }
    th { background: #edf3f9; color: #26384f; }
    .card-grid, .risk-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .risk-card, .info-card { padding: 16px; border-radius: 8px; background: #fff; border: 1px solid #dce4ee; }
    .risk-card h4, .info-card h4 { margin: 0 0 10px; font-size: 17px; color: #10233f; }
    .risk-level { display: inline-block; margin-bottom: 12px; font-size: 13px; font-weight: 700; }
    .risk-high { border-top: 5px solid #c0392b; }
    .risk-medium { border-top: 5px solid #d98b2b; }
    .risk-low { border-top: 5px solid #4b7f52; }
    .risk-meta { display: flex; gap: 10px; margin-bottom: 10px; color: #66788f; font-size: 13px; }
    .data-insight { display: grid; grid-template-columns: 4.2fr 7.8fr; gap: 28px; padding-top: 24px; }
    .insight-hero { padding: 34px; border-radius: 10px; background: #10233f; color: #fff; }
    .insight-hero p { margin: 0 0 28px; color: #dce8f6; font-size: 18px; }
    .insight-hero strong { display: block; font-size: 54px; line-height: 1.05; color: #f3c778; }
    .insight-hero span { display: block; margin-top: 28px; font-size: 19px; line-height: 1.45; }
    .insight-side { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    .insight-side .block:not(.block-metric) { grid-column: 1 / -1; }
    .insight-side .block-metric { min-height: 122px; padding: 14px 16px; }
    .insight-side .block-metric h3 { margin-bottom: 6px; font-size: 17px; line-height: 1.2; }
    .insight-side .block-metric .metric-value { margin: 0 0 7px; font-size: 25px; line-height: 1.08; overflow-wrap: anywhere; }
    .insight-side .block-metric p { margin: 0; font-size: 12px; line-height: 1.28; }
    .insight-side .block-table { grid-column: 1 / -1; }
    .risk-layout { display: grid; grid-template-columns: 1fr; gap: 18px; padding-top: 26px; }
    .risk-layout.with-support { grid-template-columns: 7.2fr 4.6fr; }
    .risk-main { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
    .risk-main.grouped { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .risk-main.item-cards { display: block; }
    .risk-section-title { margin: 0 0 18px; color: #10233f; font-size: 22px; }
    .risk-card-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; }
    .risk-card-grid .risk-card { min-height: 300px; padding: 22px; }
    .risk-card-grid .risk-card h4 { font-size: 19px; line-height: 1.3; }
    .risk-card-grid .risk-card p { font-size: 15px; line-height: 1.48; }
    .risk-group { padding: 22px; border-radius: 10px; background: #fff; border-top: 6px solid #c0392b; box-shadow: inset 0 0 0 1px #dce4ee; }
    .risk-group h3 { margin: 0 0 16px; color: #10233f; font-size: 21px; }
    .risk-group-1 { border-top-color: #d98b2b; }
    .risk-support { display: grid; gap: 16px; }
    .risk-support .card-grid { grid-template-columns: 1fr; }
    .funding-layout { display: grid; grid-template-columns: 3.8fr 8fr; gap: 28px; padding-top: 30px; }
    .funding-total { padding: 30px; border-radius: 10px; background: #10233f; color: #fff; }
    .funding-total p { margin: 0 0 24px; font-size: 18px; color: #dce8f6; }
    .funding-total strong { display: block; font-size: 48px; line-height: 1.05; color: #f3c778; }
    .funding-total span { display: block; margin-top: 24px; font-size: 18px; line-height: 1.45; }
    .funding-detail { min-width: 0; }
    .fund-bar { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; height: 68px; border-radius: 8px; overflow: hidden; }
    .fund-segment { display: flex; align-items: center; justify-content: center; color: #fff; }
    .fund-0 { background: #244c75; } .fund-1 { background: #c56a2a; } .fund-2 { background: #4b7f52; } .fund-3 { background: #7a5c9d; } .fund-4 { background: #6b7c90; }
    .fund-cards { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; margin-top: 34px; }
    .timeline-layout { position: relative; height: 500px; margin-top: 24px; }
    .timeline-line { position: absolute; left: 60px; right: 60px; top: 240px; height: 4px; background: #244c75; border-radius: 2px; }
    .timeline-node { position: relative; display: inline-block; width: 170px; margin-right: 18px; padding: 14px; border: 1px solid #dce4ee; border-radius: 8px; background: #fff; vertical-align: top; }
    .timeline-node.top { margin-top: 40px; }
    .timeline-node.bottom { margin-top: 285px; }
    .timeline-node span { position: absolute; left: 72px; width: 18px; height: 18px; border-radius: 50%; background: #e8a94d; border: 3px solid #244c75; }
    .timeline-node.top span { bottom: -83px; }
    .timeline-node.bottom span { top: -63px; }
    .timeline-node h4 { margin: 0 0 8px; font-size: 16px; color: #10233f; }
    .timeline-node p { margin: 0; font-size: 13px; line-height: 1.38; color: #4a5b70; }
    .application-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; padding-top: 28px; }
    .decision-layout { display: grid; grid-template-columns: 4.6fr 7.2fr; gap: 28px; padding-top: 30px; }
    .decision-rating { padding: 34px; border-radius: 10px; background: #7a1f1f; color: #fff; }
    .decision-rating p { margin: 0 0 26px; font-size: 18px; color: #f2c4a8; }
    .decision-rating strong { display: block; font-size: 31px; line-height: 1.28; }
    .decision-reasons { padding: 28px; border-radius: 10px; background: #fff; border: 1px solid #dce4ee; }
    .decision-reasons h3 { margin: 0 0 18px; font-size: 22px; color: #10233f; }
    .decision-reasons ul { margin: 0; padding-left: 22px; }
    .decision-reasons li { margin-bottom: 12px; font-size: 17px; line-height: 1.42; color: #26384f; }
    .summary-layout { display: grid; grid-template-columns: 5fr 6.8fr; gap: 28px; padding-top: 24px; }
    .summary-layout aside { padding: 34px; border-radius: 10px; background: #10233f; color: #fff; }
    .summary-layout aside h3 { margin: 0 0 24px; color: #f3c778; font-size: 22px; }
    .summary-layout aside p { margin: 0; font-size: 26px; line-height: 1.35; font-weight: 700; }
    .summary-layout section { display: grid; gap: 16px; }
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
