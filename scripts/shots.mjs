// 按 public/docs/<题号>/guide.json 里的 shots 导出关键截图：
//   previews/<名称>.png       2880×1856 高清交付图
//   public/shots/<题号>/<名称>.png  1440×928，导航页「关键截图 / 备用画面」使用
// 需要开发服务器在运行（npm run dev），或用 BASE 指定地址。ONLY=30,32 只导出部分题。
import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const BASE = process.env.BASE || "http://127.0.0.1:5180/";
const ids = (process.env.ONLY || "home,30,31,32,33,34").split(",");
const list = [];
if (ids.includes("home"))
  list.push({ id: "home", hash: "home", name: "00-1 社区首页 · 服务大厅" });
for (const id of ids.filter((x) => x !== "home")) {
  const file = `public/docs/${id}/guide.json`;
  if (!existsSync(file)) {
    console.warn("缺少", file);
    continue;
  }
  for (const s of JSON.parse(readFileSync(file, "utf8")).shots || [])
    list.push({ id, ...s });
}

const browser = await chromium.launch({
  channel: process.env.CHROME || "chrome",
  headless: true,
});
let failed = 0;
try {
  for (const s of list) {
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 928 },
      deviceScaleFactor: 2,
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    try {
      await page.goto(BASE + "?reset&capture=1#" + s.hash);
      await page.locator("h1").first().waitFor({ state: "attached", timeout: 6000 });
      // 顶栏的模型状态（SAIG · qwen4-max）连上后再截图
      await page.locator(".ai-pill.on").first().waitFor({ timeout: 8000 }).catch(() => {});
      for (const c of [].concat(s.click || [])) {
        await page.getByRole("button", { name: c, exact: true }).first().click();
        await page.waitForTimeout(250);
      }
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
      });
      await page.waitForTimeout(s.wait || 400);
      mkdirSync("previews", { recursive: true });
      await page.screenshot({ path: path.join("previews", s.name + ".png"), animations: "disabled" });
      if (s.id !== "home") {
        mkdirSync(`public/shots/${s.id}`, { recursive: true });
        await page.screenshot({
          path: `public/shots/${s.id}/${s.name}.png`,
          animations: "disabled",
          scale: "css",
        });
      }
      if (errors.length) throw new Error(errors.join("; "));
      console.log("✓", s.name);
    } catch (e) {
      failed++;
      console.error("✗", s.name, "·", e.message.split("\n")[0]);
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
