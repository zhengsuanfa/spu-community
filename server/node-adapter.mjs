// 把 Node 的 req/res 接到 Web 标准的 handle(Request) 上：开发服务器（Vite 中间件）和生产服务器共用。
import { loadConfig } from "./config.mjs";

export async function toRequest(req) {
  const cfg = loadConfig();
  const host = req.headers.host || "127.0.0.1";
  const url = new URL(req.url, "http://" + host);
  const ac = new AbortController();
  const init = { method: req.method, headers: new Headers(), signal: ac.signal };
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") init.headers.set(k, v);
  if (req.method !== "GET" && req.method !== "HEAD") {
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > cfg.maxBodyBytes) {
        const e = new Error("too large");
        e.tooLarge = true;
        throw e;
      }
      chunks.push(c);
    }
    init.body = Buffer.concat(chunks);
  }
  return { request: new Request(url, init), abort: () => ac.abort() };
}

export async function send(res, response) {
  const headers = {};
  response.headers.forEach((v, k) => (headers[k] = v));
  res.writeHead(response.status, headers);
  if (!response.body) return res.end();
  res.flushHeaders?.();
  try {
    for await (const chunk of response.body) {
      if (res.destroyed) break;
      res.write(chunk);
    }
  } finally {
    res.end();
  }
}

/** Connect 风格中间件；getHandle 每次请求取一次，开发时可热更新 */
export function apiMiddleware(getHandle) {
  return async (req, res, next) => {
    if (!req.url || !req.url.startsWith("/api/")) return next();
    let abort = () => {};
    res.on("close", () => {
      if (!res.writableFinished) abort();
    });
    try {
      const r = await toRequest(req);
      abort = r.abort;
      const handle = await getHandle();
      const response = await handle(r.request, { ip: req.socket.remoteAddress || "" });
      if (!response) return next();
      await send(res, response);
    } catch (e) {
      if (res.headersSent) return res.end();
      const tooLarge = e?.tooLarge;
      if (!tooLarge) console.error("[ai] 接口异常", e);
      res.writeHead(tooLarge ? 413 : 500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, code: tooLarge ? "too_large" : "server", message: tooLarge ? "请求内容太大，图片请先压缩。" : "服务端出错。" }));
    }
  };
}

/** 兜底：任务代码里漏掉的 Promise 拒绝只记日志，不让整个服务退出（每个进程只装一次） */
export function guardProcess() {
  if (globalThis.__spuGuarded) return;
  globalThis.__spuGuarded = true;
  process.on("unhandledRejection", (reason) => {
    if (reason && typeof reason === "object" && "code" in reason && "status" in reason) {
      console.warn(`[ai] 未被等待的模型调用结束：${reason.code}`);
    } else console.error("[ai] 未处理的 Promise 拒绝", reason);
  });
}
