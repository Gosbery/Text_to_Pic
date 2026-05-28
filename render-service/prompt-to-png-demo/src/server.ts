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
