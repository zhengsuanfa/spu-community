import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { apiMiddleware, guardProcess } from "./server/node-adapter.mjs";
import { lanOrigin as lanOf, injectLan } from "./server/lan.mjs";

// 用变量拼路径，esbuild 不会把 server/api.mjs 及各题任务打进配置包；否则改任务文件会整台服务器重启。
const API_URL = new URL("./server/api.mjs", import.meta.url).href;

// 模型接口：页面通过 /api/ai/* 调用自己的后端，后端再带着 SAIG_API_KEY 调用模型。
// 开发时用 ssrLoadModule 加载，改了 server/ 下的文件不用重启。
function saigApi() {
  return {
    name: "spu-saig-api",
    configureServer(server) {
      guardProcess();
      server.middlewares.use(
        apiMiddleware(async () => (await server.ssrLoadModule("/server/api.mjs")).handle),
      );
    },
    // server/ 下的文件只属于后端：让后端模块失效、下次请求重新加载即可，不要让浏览器整页刷新
    hotUpdate({ file, modules }) {
      if (!file.replaceAll("\\", "/").includes("/server/")) return;
      if (this.environment.name === "ssr") {
        for (const m of modules) this.environment.moduleGraph.invalidateModule(m);
      }
      return [];
    },
    configurePreviewServer(server) {
      guardProcess();
      server.middlewares.use(
        apiMiddleware(async () => (await import(/* @vite-ignore */ API_URL)).handle),
      );
    },
  };
}

// 开发服务器默认监听局域网（0.0.0.0:5180）。把电脑的局域网地址写进页面，
// 店铺二维码、时间胶囊卡片链接就会指向同一 Wi-Fi 下手机能打开的地址。每次打开页面都重新取，换了 Wi-Fi 不用重启。
function lanOrigin() {
  let srv;
  const origin = () => {
    const a = srv?.httpServer?.address();
    const host = srv?.config.server.host;
    if (!a || typeof a !== "object" || !(host === true || host === "0.0.0.0" || host === "::")) return "";
    return lanOf(a.port);
  };
  return {
    name: "spu-lan-origin",
    apply: "serve",
    configureServer(server) {
      srv = server;
      server.httpServer?.once("listening", () => {
        const o = origin();
        if (o) console.log(`\n  手机扫码地址: ${o}/   导航页: ${o}/guide.html   （手机和电脑连同一个 Wi-Fi）\n`);
        else console.log("\n  没有找到局域网地址：电脑连上 Wi-Fi 或网线后刷新页面即可，不用重启\n");
      });
    },
    transformIndexHtml: (html) => injectLan(html, origin()),
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), viteSingleFile(), lanOrigin(), saigApi()],
  server: { host: "0.0.0.0", port: 5180, watch: { ignored: ["**/.env"] } },
  build: { sourcemap: false },
});
