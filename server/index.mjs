// 生产服务器：一个 Node 进程同时提供构建好的页面（dist/）和模型接口（/api/）。
//   npm run build && npm start              → 本机 http://127.0.0.1:5180 ，同一 Wi-Fi 的手机用局域网地址打开（启动时打印）
//   HOST=127.0.0.1 npm start                → 只在本机访问（线上放在反向代理后面时用）
// 环境变量见 .env.example；线上请用进程管理器（systemd 等）的环境变量注入 SAIG_API_KEY。
import http from "node:http";
import path from "node:path";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { ROOT, loadConfig, publicConfig } from "./config.mjs";
import { handle } from "./api.mjs";
import { apiMiddleware, guardProcess } from "./node-adapter.mjs";
import { lanOrigin as lanOf, injectLan } from "./lan.mjs";

const DIST = path.resolve(process.env.STATIC_DIR || path.join(ROOT, "dist"));
const HOST = process.env.HOST || "0.0.0.0"; // 默认监听局域网：手机扫码直接能打开
const PORT = Number(process.env.PORT || 5180);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff2": "font/woff2",
};

if (!existsSync(path.join(DIST, "index.html"))) {
  console.error(`没有找到 ${DIST}/index.html，请先运行 npm run build。`);
  process.exit(1);
}

guardProcess();
const LAN = HOST === "0.0.0.0" || HOST === "::";
const api = apiMiddleware(async () => handle);

function serveStatic(req, res) {
  let rel;
  try {
    rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (rel.endsWith("/")) rel += "index.html";
  const file = path.resolve(DIST, "." + rel);
  if (!file.startsWith(DIST + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("Not found");
    return;
  }
  const ext = path.extname(file).toLowerCase();
  const headers = { "content-type": TYPES[ext] || "application/octet-stream", "x-content-type-options": "nosniff" };
  if (ext === ".html") headers["cache-control"] = "no-cache";
  if (path.basename(file) === "index.html" && LAN) {
    // 每次都重新取局域网地址：换了 Wi-Fi 也不用重启
    const html = injectLan(readFileSync(file, "utf8"), lanOf(PORT));
    res.writeHead(200, headers).end(html);
    return;
  }
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD" && !req.url.startsWith("/api/")) {
    res.writeHead(405).end();
    return;
  }
  api(req, res, () => serveStatic(req, res));
});

server.listen(PORT, HOST, () => {
  const ai = publicConfig(loadConfig());
  const local = `http://${LAN ? "127.0.0.1" : HOST}:${PORT}`;
  const lan = LAN ? lanOf(PORT) : "";
  console.log(`\n  数命 SPU 社区  ${local}/   导航页 ${local}/guide.html`);
  if (lan) console.log(`  手机扫码地址  ${lan}/   （手机和电脑连同一个 Wi-Fi）`);
  else if (LAN) console.log("  手机扫码地址  没有找到局域网地址：电脑连上 Wi-Fi 或网线后刷新页面即可，不用重启");
  console.log(`  模型  ${ai.configured ? `${ai.provider} · ${ai.model} @ ${ai.baseHost}（密钥来源：${ai.keySource}）` : "未配置 SAIG_API_KEY，页面会使用规则版本"}`);
  console.log(`  语音  ${ai.tts.configured ? `火山引擎 ${ai.tts.model} · ${ai.tts.voiceName} / ${ai.tts.voiceEnName} @ ${ai.tts.baseHost}（密钥来源：${ai.tts.keySource}）` : "未配置 VOLC_TTS_API_KEY，朗读不可用（不会改用电脑自带语音）"}\n`);
});
