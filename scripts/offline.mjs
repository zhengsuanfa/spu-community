// 生成可独立发放的离线包（先 npm run build）：
//   数命SPU社区-PC.html  所有图片内联的单文件网站
//   导航页.html + guide-data.js + docs/ + shots/ + art/  导师演示导航（右侧画面打开单文件网站）
//   生成素材/、复用素材/  原始插图
import { cpSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const folder = path.resolve(process.env.DELIVERY || "../output/saig-1218/T06-SPU社区-PC");
const generated = new Set(["market", "guest", "capsule", "diagnosis", "coffee", "wuhan", "letter", "cup", "vase"]);
for (const item of ["复用素材", "生成素材"]) mkdirSync(path.join(folder, item), { recursive: true });

const images = {};
for (const file of readdirSync("dist/art").filter((f) => f.endsWith(".png"))) {
  const key = file.slice(0, -4);
  copyFileSync("dist/art/" + file, path.join(folder, generated.has(key) ? "生成素材" : "复用素材", file));
  images[key] = "data:image/png;base64," + readFileSync("dist/art/" + file).toString("base64");
}

let html = readFileSync("dist/index.html", "utf8")
  // 组件里的 pic(name) / path(name)
  .replace(/(\w+)=>"\.\/art\/"\+\1\+"\.png"/, (_, k) => k + "=>(" + JSON.stringify(images) + ")[" + k + "]")
  // CSS、favicon 等处直接写死的图片路径
  .replace(/\.\/art\/([\w-]+)\.png/g, (m, k) => images[k] || m);
if (html.includes("./art/")) throw Error("离线包里还有未内联的图片：" + html.match(/\.\/art\/[^"')\s]+/)[0]);
writeFileSync(path.join(folder, "数命SPU社区-PC.html"), html);

// 导航页：右侧画面改为打开单文件网站
const guide = readFileSync("dist/guide.html", "utf8").replace('<html lang="zh-CN">', '<html lang="zh-CN" data-app="数命SPU社区-PC.html">');
writeFileSync(path.join(folder, "导航页.html"), guide);
copyFileSync("dist/guide-data.js", path.join(folder, "guide-data.js"));
for (const dir of ["docs", "shots", "art"]) if (existsSync("dist/" + dir)) cpSync("dist/" + dir, path.join(folder, dir), { recursive: true });
console.log("离线包已生成：" + folder);
