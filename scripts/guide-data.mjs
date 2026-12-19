// 把 public/docs/<题号>/guide.json 合并成 public/guide-data.js，
// 让导航页在直接双击打开（file://）时也能拿到演示步骤。
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const data = {};
for (const id of ["30", "31", "32", "33", "34"]) {
  const file = `public/docs/${id}/guide.json`;
  if (!existsSync(file)) {
    console.warn("缺少", file);
    continue;
  }
  data[id] = JSON.parse(readFileSync(file, "utf8"));
}
writeFileSync(
  "public/guide-data.js",
  "// 由 scripts/guide-data.mjs 生成，请勿手改\nwindow.GUIDE_DATA = " +
    JSON.stringify(data, null, 1) +
    ";\n",
);
console.log("guide-data.js ·", Object.keys(data).join(" ") || "（暂无数据）");
