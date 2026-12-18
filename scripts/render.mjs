import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
const screens = JSON.parse(readFileSync("scripts/routes.json", "utf8"));
const dir = path.resolve(
  process.env.OUT || "../output/saig-1218/T06-SPU社区-PC/预览图",
);
const width = +(process.env.WIDTH || 1440),
  height = +(process.env.HEIGHT || 928),
  scale = +(process.env.SCALE || 2);
const url = pathToFileURL(
  path.resolve(process.env.HTML || "dist/index.html"),
).href;
const browser = await chromium.launch({
  channel: process.env.CHROME || "chrome",
  headless: true,
});
mkdirSync(dir, { recursive: true });
const page = await browser.newPage({
  viewport: { width, height },
  deviceScaleFactor: scale,
});
page.on("pageerror", (e) => {
  console.error(e.message);
  process.exitCode = 1;
});
page.on("console", (x) => {
  if (x.type() === "error") console.error(x.text());
});
try {
  for (const [i, f] of screens.entries()) {
    if (process.env.ONLY && !process.env.ONLY.split(",").includes("" + i))
      continue;
    await page.goto(url + "?capture=" + i + "#" + f.hash);
    await page.locator("h1").waitFor({ state: "attached", timeout: 4500 });
    if (f.click) {
      await page.getByRole("button", { name: f.click, exact: true }).click();
    }
    if (f.hash === "market/4")
      await page.waitForSelector('dialog img[src^="data:image"]');
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => i.decode()));
    });
    await page.waitForTimeout(90);
    const stats = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      document.documentElement.scrollHeight,
      Array.from(
        document.querySelectorAll(
          "section,button,nav,article,h1,.row,.tail,dialog,.stripe,.bubble,.op,.reporttable,small,.card,.paper",
        ),
      )
        .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 3)
        .map((e) => e.className + " " + e.textContent.slice(0, 15)),
      document.querySelector("dialog")?.getBoundingClientRect().height || 0,
    ]);
    console.log(i, f.hash, JSON.stringify(stats));
    if (!process.env.QA)
      await page.screenshot({
        path: path.join(dir, f.name + ".png"),
        animations: "disabled",
        fullPage: true,
      });
  }
} finally {
  await browser.close();
}
