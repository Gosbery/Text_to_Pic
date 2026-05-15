from pathlib import Path

from dotenv import load_dotenv

from app.agents.company_analyzer_agent import CompanyAnalyzerAgent
from app.agents.outline_agent import OutlineAgent
from app.agents.slide_spec_agent import SlideSpecAgent
from app.core.local_recorder import save_text_record, start_output_run
from app.parsers.material_parser import parse_material


load_dotenv(Path(__file__).resolve().parent / ".env", encoding="utf-8-sig")


def _escape_html(value):
    """转义 HTML 文本，避免 DeckSpec 内容破坏页面结构。

    Args:
        value: 需要写入 HTML 的任意值。

    Returns:
        可安全写入 HTML 文本节点的字符串。
    """
    return (
        str(value or "")
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def _pick_item_text(item, keys):
    """从复杂内容项中按优先级读取文本字段。

    Args:
        item: block.items 中的单个字典。
        keys: 候选字段名列表，按优先级排列。

    Returns:
        命中的字段文本，未命中时返回空字符串。
    """
    for key in keys:
        value = item.get(key)
        if value is not None and str(value).strip():
            return str(value)
    return ""


def _render_block_html(block):
    """把单个内容块渲染为 HTML 片段。

    Args:
        block: DeckSpec 中的 ContentBlock 字典。

    Returns:
        当前内容块对应的 HTML 字符串。
    """
    block_type = block.get("type", "text")
    title = f"<h3>{_escape_html(block.get('title'))}</h3>" if block.get("title") else ""

    if block_type == "action" and block.get("items"):
        cards = []
        for item in block.get("items", []):
            cards.append(
                "<article class='info-card'>"
                f"<h4>{_escape_html(_pick_item_text(item, ['title', 'name', 'action', 'task']))}</h4>"
                f"<p>{_escape_html(_pick_item_text(item, ['content', 'description', 'owner', 'deadline', 'value']))}</p>"
                "</article>"
            )
        return f"<section class='block block-action'>{title}<div class='card-grid'>{''.join(cards)}</div></section>"

    if block_type in {"text", "quote", "conclusion", "action"}:
        return f"<section class='block block-{block_type}'>{title}<p>{_escape_html(block.get('content'))}</p></section>"

    if block_type == "bullet_list":
        bullets = "".join(f"<li>{_escape_html(item)}</li>" for item in block.get("bullets", []))
        return f"<section class='block block-bullets'>{title}<ul>{bullets}</ul></section>"

    if block_type == "metric":
        return (
            f"<section class='block block-metric'>{title}"
            f"<div class='metric-value'>{_escape_html(block.get('value'))}</div>"
            f"<p>{_escape_html(block.get('description'))}</p></section>"
        )

    if block_type == "table":
        headers = "".join(f"<th>{_escape_html(item)}</th>" for item in block.get("headers", []))
        rows = "".join(
            "<tr>" + "".join(f"<td>{_escape_html(cell)}</td>" for cell in row) + "</tr>"
            for row in block.get("rows", [])
        )
        return f"<section class='block block-table'>{title}<table><thead><tr>{headers}</tr></thead><tbody>{rows}</tbody></table></section>"

    if block_type == "risk":
        cards = []
        for item in block.get("items", []):
            level = _pick_item_text(item, ["level"])
            probability = _pick_item_text(item, ["probability"])
            impact = _pick_item_text(item, ["impact"])
            detail = _pick_item_text(item, ["mitigation", "content", "description"])
            cards.append(
                "<article class='risk-card'>"
                f"<h4>{_escape_html(_pick_item_text(item, ['name', 'title']))}</h4>"
                f"{f'<p><strong>等级：</strong>{_escape_html(level)}</p>' if level else ''}"
                f"{f'<p><strong>概率：</strong>{_escape_html(probability)}</p>' if probability else ''}"
                f"{f'<p><strong>影响：</strong>{_escape_html(impact)}</p>' if impact else ''}"
                f"<p>{_escape_html(detail)}</p>"
                "</article>"
            )
        return f"<section class='block block-risk'>{title}<div class='card-grid'>{''.join(cards)}</div></section>"

    if block_type in {"card", "timeline", "budget", "scenario"}:
        cards = []
        for item in block.get("items", []):
            cards.append(
                "<article class='info-card'>"
                f"<h4>{_escape_html(_pick_item_text(item, ['title', 'name', 'phase', 'time']))}</h4>"
                f"<p>{_escape_html(_pick_item_text(item, ['content', 'description', 'summary', 'value']))}</p>"
                "</article>"
            )
        return f"<section class='block block-cards'>{title}<div class='card-grid'>{''.join(cards)}</div></section>"

    return (
        f"<section class='block block-placeholder'>{title}"
        f"<p>{_escape_html(block.get('description') or block.get('content') or '可视化内容占位')}</p></section>"
    )


def _render_deck_html(deck_spec):
    """把 DeckSpec 渲染成完整 HTML 页面。

    Args:
        deck_spec: SlideSpecAgent 生成的 DeckSpec 对象。

    Returns:
        可直接打开预览的完整 HTML 字符串。
    """
    deck = deck_spec.model_dump(mode="json") if hasattr(deck_spec, "model_dump") else dict(deck_spec)
    slides_html = []

    for slide in deck.get("slides", []):
        if slide.get("layout") == "cover":
            slides_html.append(
                "<section class='slide cover'>"
                f"<p class='deck-type'>{_escape_html(deck.get('ppt_type'))}</p>"
                f"<h1>{_escape_html(slide.get('title') or deck.get('ppt_title'))}</h1>"
                f"<p class='cover-subtitle'>{_escape_html(slide.get('subtitle') or deck.get('narrative') or deck.get('target_audience'))}</p>"
                "</section>"
            )
            continue

        blocks_html = "".join(_render_block_html(block) for block in slide.get("blocks", []))
        slides_html.append(
            "<section class='slide'>"
            f"<header><span>{slide.get('page', ''):0>2}</span><h2>{_escape_html(slide.get('title'))}</h2>"
            f"<p>{_escape_html(slide.get('subtitle') or slide.get('key_message'))}</p></header>"
            f"<main>{blocks_html}</main></section>"
        )

    return f"""<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>{_escape_html(deck.get("ppt_title"))}</title>
  <style>
    * {{ box-sizing: border-box; }}
    body {{ margin: 0; background: #e8edf3; font-family: "Microsoft YaHei", Arial, sans-serif; color: #172033; }}
    .deck {{ display: grid; gap: 28px; padding: 28px; }}
    .slide {{ width: 1280px; height: 720px; margin: 0 auto; padding: 54px 64px; background: #f8fafc; border: 1px solid #d8e0ea; box-shadow: 0 18px 45px rgba(23, 32, 51, 0.16); overflow: hidden; }}
    .cover {{ display: flex; flex-direction: column; justify-content: center; background: linear-gradient(135deg, #10233f 0%, #234c75 58%, #e8a94d 58%, #e8a94d 100%); color: #fff; }}
    .cover h1 {{ width: 760px; margin: 18px 0; font-size: 58px; line-height: 1.12; }}
    .deck-type {{ font-size: 18px; color: #f3c778; }}
    .cover-subtitle {{ width: 660px; font-size: 24px; line-height: 1.45; color: #dce8f6; }}
    header {{ position: relative; padding-bottom: 18px; border-bottom: 2px solid #d9e2ec; }}
    header span {{ position: absolute; right: 0; top: 0; font-size: 28px; color: #97a6b8; }}
    header h2 {{ width: 920px; margin: 0; font-size: 34px; line-height: 1.18; color: #10233f; }}
    header p {{ margin: 10px 0 0; font-size: 17px; color: #4a5b70; }}
    main {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; padding-top: 24px; }}
    .block {{ min-width: 0; padding: 18px; border: 1px solid #dce4ee; border-radius: 8px; background: #fff; }}
    .block h3 {{ margin: 0 0 12px; font-size: 21px; color: #10233f; }}
    .block p, .block li, .block td, .block th {{ font-size: 16px; line-height: 1.45; }}
    .metric-value {{ font-size: 42px; font-weight: 700; color: #bb5b24; }}
    table {{ width: 100%; border-collapse: collapse; }}
    th, td {{ border: 1px solid #d9e2ec; padding: 8px 10px; text-align: left; }}
    th {{ background: #edf3f9; }}
    .card-grid {{ display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }}
    .risk-card, .info-card {{ padding: 14px; border-radius: 8px; background: #f5f8fb; border: 1px solid #dce4ee; }}
    .risk-card h4, .info-card h4 {{ margin: 0 0 10px; font-size: 17px; color: #10233f; }}
  </style>
</head>
<body>
  <div class="deck">
    {"".join(slides_html)}
  </div>
</body>
</html>"""


def main():
    """执行本地 PPT 生成调试流程。

    Args:
        无。

    Returns:
        无。
    """
    # 1. 先解析用户上传的文件
    file_path = Path(__file__).resolve().parent.parent / "uploads" / "投后报告_93_MONTHLY_v29_d9819ba7.docx"
    user_requirement = "根据这个投后管理报告生成一份 10 页 PPT"
    start_output_run(str(file_path))
    document_ir = parse_material(str(file_path))

    company_agent = CompanyAnalyzerAgent()
    outline_agent = OutlineAgent()
    slide_spec_agent = SlideSpecAgent()

    company_analysis = company_agent.analyze(
        document_ir=document_ir,
        user_requirement=user_requirement,
    )

    ppt_outline = outline_agent.generate_outline(
        document_ir=document_ir,
        company_analysis=company_analysis,
        user_requirement=user_requirement,
        target_slide_count=10,
    )

    deck_spec = slide_spec_agent.generate_deck_spec(
        document_ir=document_ir,
        ppt_outline=ppt_outline,
        company_analysis=company_analysis,
        user_requirement=user_requirement,
    )

    html_content = _render_deck_html(deck_spec)
    html_path = save_text_record(
        category="html",
        content=html_content,
        source_path=str(file_path),
        file_name="deck.html",
    )

    print(f"HTML 已保存：{html_path}")
    print(deck_spec.model_dump_json(indent=2))


if __name__ == "__main__":
    main()
