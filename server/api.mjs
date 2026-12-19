// 后端接口（Web 标准 Request → Response），开发服务器、生产服务器、Serverless 函数都用它。
//   GET  /api/ai/status            模型配置与连接状态（不含密钥）
//   POST /api/ai/chat              通用对话：系统提示词 / 多轮 / 图片 / JSON；默认只允许本机调用
//   POST /api/ai/task/<名称>        业务任务（提示词写在服务端 server/tasks/*.mjs）；{ input, stream }
//   GET  /api/tts/status           语音播报配置（火山引擎 Seed-TTS 3.0，不含密钥）
//   POST /api/tts                  语音播报：{ text, lang?: "zh"|"en"|"auto", speed?: 0.5–2 } → audio/mpeg（边合成边返回）
// 流式返回用 SSE：每行 data: {"type":"delta"|"data"|"done"|"error", ...}
import { chat, stream, image, AiError, MESSAGES, parseJson, stats } from "./saig.mjs";
import { loadConfig, publicConfig, publicTts, voiceName } from "./config.mjs";
import { synthesize, TtsError, ttsStats } from "./tts.mjs";
import { tasks } from "./tasks/index.mjs";

const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: HEADERS });
const fail = (e) => {
  const err = e instanceof AiError || e instanceof TtsError ? e : new AiError("upstream", "服务端处理出错。", e?.message);
  if (!(e instanceof AiError || e instanceof TtsError)) console.error("[ai] 未预期的错误", e);
  return json(err.status, { ok: false, code: err.code, message: err.message });
};

/* 每个 IP 每分钟的请求数上限（模型和语音分开计数，朗读不占模型的额度） */
const hits = new Map();
function limited(ip, max) {
  const now = Date.now();
  const h = hits.get(ip) || { start: now, n: 0 };
  if (now - h.start > 60000) (h.start = now), (h.n = 0);
  h.n++;
  hits.set(ip, h);
  if (hits.size > 500) for (const [k, v] of hits) if (now - v.start > 60000) hits.delete(k);
  return h.n > max;
}

const isLoopback = (ip) => !ip || ip === "::1" || ip === "127.0.0.1" || ip.startsWith("::ffff:127.") || ip.startsWith("127.");

async function readBody(request, cfg) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > cfg.maxBodyBytes) throw new AiError("too_large", "请求内容太大，图片请先压缩到 4MB 以内。");
  const text = await request.text();
  if (text.length > cfg.maxBodyBytes) throw new AiError("too_large", "请求内容太大，图片请先压缩到 4MB 以内。");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError("bad_input", "请求不是合法的 JSON。");
  }
}

function log(name, status, started, extra = "") {
  if (process.env.SAIG_LOG === "off") return;
  console.log(`[ai] ${name} ${status} ${Date.now() - started}ms${extra ? " " + extra : ""}`);
}

/* SSE：把异步迭代器（字符串 = 文本片段；对象 = 结构化数据）变成事件流 */
function sse(iterable, { name, started, onError }) {
  const enc = new TextEncoder();
  const it = iterable[Symbol.asyncIterator]();
  let closed = false;
  const body = new ReadableStream({
    async start(controller) {
      const send = (obj) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode("data: " + JSON.stringify(obj) + "\n\n"));
        } catch {
          closed = true; // 客户端已断开
        }
      };
      let meta = {};
      try {
        while (!closed) {
          const { value, done } = await it.next();
          if (done) {
            if (value && typeof value === "object") meta = value;
            break;
          }
          if (typeof value === "string") send({ type: "delta", text: value });
          else if (value && typeof value === "object") send({ type: "data", data: value });
        }
        send({ type: "done", model: meta.model, ms: Date.now() - started });
        log(name, closed ? 499 : 200, started, "stream");
      } catch (e) {
        const err = e instanceof AiError ? e : new AiError("upstream", "服务端处理出错。");
        if (!(e instanceof AiError)) console.error("[ai] 流式处理出错", e);
        send({ type: "error", code: err.code, message: err.message });
        log(name, err.status, started, "stream " + err.code);
        onError?.(err);
      } finally {
        if (closed) it.return?.().catch(() => {});
        try {
          controller.close();
        } catch {}
      }
    },
    cancel() {
      closed = true;
      it.return?.().catch(() => {});
    },
  });
  return new Response(body, {
    status: 200,
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no", connection: "keep-alive" },
  });
}

/* 音频流：先开始读第一段（生成器开始执行后，页面断开时 return() 才会走到 finally 释放并发名额） */
function audioStream(r) {
  const it = r.chunks[Symbol.asyncIterator]();
  let first = it.next();
  first.catch(() => {}); // 页面在读第一段前就断开时，不留下未处理的拒绝
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await (first || it.next());
        first = null;
        if (done) controller.close();
        else controller.enqueue(new Uint8Array(value));
      } catch (e) {
        if (!(e instanceof TtsError && e.code === "aborted")) console.error("[tts] 合成中断", e?.code || e?.message);
        controller.error(e);
      }
    },
    cancel() {
      it.return?.().catch(() => {});
      r.cancel?.();
    },
  });
}

function chatOptions(body) {
  const o = {};
  if (body.system !== undefined) o.system = String(body.system).slice(0, 8000);
  if (Array.isArray(body.messages)) o.messages = body.messages.slice(-30).map((m) => ({ role: m.role, content: typeof m.content === "string" ? m.content.slice(0, 8000) : m.content }));
  if (body.user !== undefined) o.user = String(body.user).slice(0, 8000);
  if (Array.isArray(body.images)) o.images = body.images.slice(0, 4).map(String);
  if (body.json) o.json = true;
  if (body.model) o.model = String(body.model);
  if (Number.isFinite(body.temperature)) o.temperature = Math.max(0, Math.min(1.5, body.temperature));
  o.maxTokens = Math.max(16, Math.min(4000, Number(body.maxTokens) || 1500));
  if (!o.user && !o.messages?.length) throw new AiError("bad_input", "需要 user 或 messages。");
  return o;
}

/**
 * @param {Request} request
 * @param {{ ip?: string }} [info]
 * @returns {Promise<Response|null>} 不是 /api/ 的请求返回 null
 */
export async function handle(request, { ip = "" } = {}) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/")) return null;
  const cfg = loadConfig();
  const started = Date.now();
  const path = url.pathname.replace(/\/+$/, "");

  if (path === "/api/ai/status" && request.method === "GET") {
    return json(200, { ok: true, ...publicConfig(cfg), ...stats(), tasks: Object.keys(tasks) });
  }
  if (path === "/api/tts/status" && request.method === "GET") {
    return json(200, { ok: true, ...publicTts(cfg), ...ttsStats() });
  }
  if (request.method !== "POST") return json(405, { ok: false, code: "method", message: "只支持 POST。" });
  const isTts = path === "/api/tts";
  if (limited((ip || "local") + (isTts ? "#tts" : ""), isTts ? cfg.tts.rateLimitPerMin : cfg.rateLimitPerMin))
    return json(429, { ok: false, code: "rate_limited", message: "请求太频繁，请稍后再试。" });

  const signal = request.signal;
  try {
    const body = await readBody(request, cfg);

    if (path === "/api/ai/chat") {
      if (!isLoopback(ip) && process.env.SAIG_ALLOW_REMOTE_CHAT !== "1")
        return json(403, { ok: false, code: "local_only", message: "通用对话接口只对本机开放，业务功能请走 /api/ai/task。" });
      const o = chatOptions(body);
      if (body.stream || url.searchParams.get("stream") === "1") return sse(stream({ ...o, signal }), { name: "chat", started });
      const r = await chat({ ...o, signal });
      log("chat", 200, started, r.model);
      return json(200, { ok: true, text: r.text, data: r.data, toolCalls: r.toolCalls, model: r.model, ms: r.ms, usage: r.usage });
    }

    if (path === "/api/tts") {
      const r = await synthesize({ text: body.text, lang: body.lang, speed: body.speed, signal }, cfg);
      log("tts", 200, started, (r.cached ? "cache" : "first " + r.firstMs + "ms") + " " + r.voice);
      return new Response(audioStream(r), {
        status: 200,
        headers: {
          "content-type": "audio/mpeg",
          "cache-control": "no-store",
          "x-tts-provider": "volcengine",
          "x-tts-voice": r.voice,
          "x-tts-voice-name": encodeURIComponent(voiceName(r.voice)),
          "x-tts-cache": r.cached ? "hit" : "miss",
          "x-tts-first-ms": String(r.firstMs),
        },
      });
    }

    const m = /^\/api\/ai\/task\/([a-z0-9.\-_]+)$/i.exec(path);
    if (m) {
      const name = m[1];
      const task = tasks[name];
      if (!task) return json(404, { ok: false, code: "no_task", message: "没有这个任务：" + name });
      const input = body.input ?? {};
      // 任务里并行发起、后来没人等的调用（例如客户端中途断开）不能变成未处理的 Promise 拒绝而拖垮进程
      const handled = (p) => (p.catch(() => {}), p);
      const ctx = {
        signal,
        cfg,
        parseJson,
        chat: (o) => handled(chat({ ...o, signal }, cfg)),
        stream: (o) => stream({ ...o, signal }, cfg),
        image: (o) => handled(image({ ...o, signal }, cfg)),
        fail: (message) => {
          throw new AiError("bad_input", message);
        },
      };
      const wantStream = (body.stream || url.searchParams.get("stream") === "1") && typeof task.stream === "function";
      if (wantStream) return sse(task.stream(input, ctx), { name, started });
      if (typeof task.run !== "function") throw new AiError("bad_input", "这个任务只支持流式调用。");
      const out = await task.run(input, ctx);
      log(name, 200, started, out?.model || "");
      return json(200, { ok: true, ms: Date.now() - started, ...out });
    }

    return json(404, { ok: false, code: "not_found", message: "接口不存在。" });
  } catch (e) {
    const res = fail(e);
    log(path.split("/").pop(), res.status, started, e?.code || "");
    return res;
  }
}

export { MESSAGES };
