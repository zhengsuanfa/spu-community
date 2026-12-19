// 前端模型客户端：只调用自己的后端 /api/ai/*，密钥永远不进浏览器。
// 后端不可用（离线单文件、file://、未配置密钥）时抛出 AiClientError，页面据此回到规则版本。

const base = () => {
  if (window.__AI_BASE__) return String(window.__AI_BASE__).replace(/\/?$/, "/");
  if (location.protocol === "file:") return "";
  return new URL("./api/ai/", document.baseURI).href;
};

export const AI_MESSAGES = {
  offline: "当前是离线文件，没有连接模型服务",
  unreachable: "连不上本机后端",
  not_configured: "后端没有配置模型密钥",
  disabled: "模型已被关闭",
  auth: "模型密钥无效（401）",
  forbidden: "模型无权限或额度不足（403）",
  rate_limited: "调用太频繁，请稍后再试（429）",
  busy: "模型繁忙，请稍后再试",
  upstream: "模型服务暂时不可用",
  timeout: "模型响应超时",
  network: "后端连不上模型服务",
  bad_json: "模型返回格式有误",
  too_large: "内容太大，请压缩图片",
  bad_input: "输入不符合要求",
  aborted: "已取消",
  local_only: "该接口只对本机开放",
};

export class AiClientError extends Error {
  constructor(code, message, status = 0) {
    super(message || AI_MESSAGES[code] || code);
    this.code = code;
    this.status = status;
  }
  /** 适合直接显示给用户的一句话 */
  get friendly() {
    return AI_MESSAGES[this.code] || this.message;
  }
}

/* ---------- 连接状态（缓存 20 秒，失败 5 秒后可重试） ---------- */
let statusCache = null, statusAt = 0;
const listeners = new Set();
export async function aiStatus(force = false) {
  const now = Date.now();
  if (!force && statusCache && now - statusAt < (statusCache.configured ? 20000 : 5000)) return statusCache;
  let next;
  if (!base()) next = { configured: false, reason: "offline" };
  else {
    try {
      const r = await fetch(base() + "status", { cache: "no-store", signal: AbortSignal.timeout(4000) });
      const j = await r.json();
      next = j.ok ? { ...j, reason: j.configured ? "" : "not_configured" } : { configured: false, reason: j.code || "unreachable" };
    } catch {
      next = { configured: false, reason: "unreachable" };
    }
  }
  statusCache = next;
  statusAt = Date.now();
  listeners.forEach((f) => f(next));
  return next;
}
export const onAiStatus = (f) => (listeners.add(f), () => listeners.delete(f));
export const lastAiStatus = () => statusCache;

/**
 * 调任务前先看连接状态：已知「没配置 / 连不上」就直接按同样的错误返回，页面立即走规则版本，
 * 不先闪一下「SAIG 正在生成…」再等接口报错（线上没配密钥时尤其明显）。
 * 已连接时不等待：过期的状态在后台刷新。
 */
async function ensureModel() {
  let st = statusCache;
  const age = Date.now() - statusAt;
  if (!st) st = await aiStatus();
  else if (st.configured) {
    if (age > 20000) aiStatus().catch(() => {});
  } else if (age > 5000) st = await aiStatus();
  if (!st.configured) throw new AiClientError(st.reason || "not_configured");
}

async function call(path, payload, { signal, timeoutMs = 60000 } = {}) {
  if (!base()) throw new AiClientError("offline");
  await ensureModel();
  const sigs = [AbortSignal.timeout(timeoutMs)];
  if (signal) sigs.push(signal);
  let r;
  try {
    r = await fetch(base() + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.any(sigs),
    });
  } catch (e) {
    if (signal?.aborted) throw new AiClientError("aborted");
    if (e?.name === "TimeoutError") throw new AiClientError("timeout");
    throw new AiClientError("unreachable");
  }
  return r;
}

async function errorFrom(r) {
  let j = {};
  try {
    j = await r.json();
  } catch {}
  if (r.status === 404 && !j.code) return new AiClientError("unreachable", "", 404);
  return new AiClientError(j.code || "upstream", j.message, r.status);
}

/**
 * 调用业务任务，返回后端结果对象（含 model、ms）。
 * @example const r = await runTask("market.answer", { shop, question })
 */
export async function runTask(name, input, opts = {}) {
  const r = await call("task/" + name, { input }, opts);
  if (!r.ok) throw await errorFrom(r);
  const j = await r.json();
  if (!j.ok) throw new AiClientError(j.code || "upstream", j.message);
  return j;
}

/** 解析 SSE，逐个产出 {type:"delta",text} | {type:"data",data} | {type:"done",model,ms} */
async function* events(r) {
  const reader = r.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const line = block.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      let ev;
      try {
        ev = JSON.parse(line.slice(5).trim());
      } catch {
        continue;
      }
      if (ev.type === "error") throw new AiClientError(ev.code || "upstream", ev.message);
      yield ev;
    }
  }
}

/**
 * 流式调用业务任务。
 * @example for await (const ev of streamTask("guest.answer", input)) if (ev.type === "delta") text += ev.text;
 */
export async function* streamTask(name, input, opts = {}) {
  const r = await call("task/" + name, { input, stream: true }, { timeoutMs: 120000, ...opts });
  if (!r.ok) throw await errorFrom(r);
  yield* events(r);
}

/** 通用对话（只对本机开放）：{ system, messages, user, images, json, model } */
export async function chat(payload, opts = {}) {
  const r = await call("chat", payload, opts);
  if (!r.ok) throw await errorFrom(r);
  return r.json();
}

/**
 * 先用模型，失败时回到规则版本，并把来源告诉页面。
 * @returns {Promise<{ value, source: "ai"|"rule", model?, ms?, error? }>}
 */
export async function withFallback(aiFn, ruleFn) {
  const t = performance.now();
  try {
    const r = await aiFn();
    return { value: r, source: "ai", model: r?.model, ms: r?.ms ?? Math.round(performance.now() - t) };
  } catch (error) {
    if (error?.code === "aborted") throw error;
    const value = await ruleFn(error);
    return { value, source: "rule", error: error instanceof AiClientError ? error : new AiClientError("upstream", String(error?.message || error)) };
  }
}

/**
 * 图片先在浏览器里缩小再上传（图片理解时 512–768px 足够，速度快很多）。
 * @returns {Promise<string>} JPEG data URL
 */
export function shrinkImage(fileOrUrl, max = 768, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = typeof fileOrUrl === "string" ? fileOrUrl : URL.createObjectURL(fileOrUrl);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k);
      c.height = Math.round(img.naturalHeight * k);
      const g = c.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      if (typeof fileOrUrl !== "string") URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => reject(new Error("图片读取失败"));
    img.src = url;
  });
}
