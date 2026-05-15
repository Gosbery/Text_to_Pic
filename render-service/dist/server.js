import express from "express";
import { renderDeckHtml } from "./html_renderer.js";
import { exportDeckToPptx } from "./pptx_exporter.js";
const app = express();
const port = Number(process.env.PORT ?? 3001);
app.use(express.json({ limit: "20mb" }));
/**
 * 基础校验 DeckSpec 请求体。
 *
 * Args:
 *   payload: HTTP 请求体。
 *
 * Returns:
 *   校验后的 DeckSpec。
 *
 * Raises:
 *   Error: 请求体缺少 slides 数组时抛出。
 */
function parseDeckSpec(payload) {
    const deck = payload;
    if (!deck || !Array.isArray(deck.slides)) {
        throw new Error("请求体必须是 DeckSpec JSON，并包含 slides 数组");
    }
    return {
        ppt_title: deck.ppt_title ?? "未命名 PPT",
        ppt_type: deck.ppt_type ?? "presentation",
        target_audience: deck.target_audience ?? null,
        narrative: deck.narrative ?? null,
        slides: deck.slides,
        global_avoid: deck.global_avoid ?? [],
        metadata: deck.metadata ?? {},
    };
}
app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
});
app.post("/render/html", (req, res) => {
    try {
        const deck = parseDeckSpec(req.body);
        res.type("html").send(renderDeckHtml(deck));
    }
    catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : "渲染 HTML 失败" });
    }
});
app.post("/export/pptx", async (req, res) => {
    try {
        const deck = parseDeckSpec(req.body);
        const buffer = await exportDeckToPptx(deck);
        const filename = encodeURIComponent(`${deck.ppt_title || "deck"}.pptx`);
        res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.presentationml.presentation");
        res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${filename}`);
        res.send(buffer);
    }
    catch (error) {
        res.status(400).json({ error: error instanceof Error ? error.message : "导出 PPTX 失败" });
    }
});
app.listen(port, () => {
    console.log(`render-service listening on http://localhost:${port}`);
});
