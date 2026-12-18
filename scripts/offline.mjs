import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
const folder = path.resolve(
  process.env.DELIVERY || "../output/saig-1218/T06-SPU社区-PC",
);
const assets = [
  "market",
  "guest",
  "capsule",
  "diagnosis",
  "coffee",
  "wuhan",
  "letter",
  "cup",
  "vase",
];
const reused = ["tt-chat", "tt-avatar", "tt-bubble", "av-lin"];
for (const item of ["复用素材", "生成素材"])
  mkdirSync(path.join(folder, item), { recursive: true });
const images = {};
for (const key of [...assets, ...reused]) {
  const file = "dist/art/" + key + ".png";
  copyFileSync(
    file,
    path.join(
      folder,
      assets.includes(key) ? "生成素材" : "复用素材",
      key + ".png",
    ),
  );
  images[key] =
    "data:image/png;base64," + readFileSync(file).toString("base64");
}
const html = readFileSync("dist/index.html", "utf8")
  .replace("./art/wuhan.png", () => images.wuhan)
  .replace("./art/tt-chat.png", () => images["tt-chat"])
  .replace(
    /(\w+)=>"\.\/art\/"\+\1\+"\.png"/,
    (_, k) => k + "=>(" + JSON.stringify(images) + ")[" + k + "]",
  );
if (html.includes("./art/")) throw Error("Missing asset in offline bundle");
writeFileSync(path.join(folder, "数命SPU社区-PC.html"), html);
