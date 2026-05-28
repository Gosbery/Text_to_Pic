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
    await page.setContent(opts.html, { timeout: 15000 });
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
