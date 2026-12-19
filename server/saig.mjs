// 统一的模型调用服务（OpenAI 兼容协议）。整个项目只通过这里调用大模型：
// - chat()：一次性返回，支持自定义系统提示词、多轮对话、图片理解、JSON 结构化输出、工具调用
// - stream()：流式返回文本片段
// 带超时、并发限制、错误分类；只对 429 / 5xx / 网络错误重试 1 次，其他错误不重试。
import { loadConfig } from "./config.mjs";

export const MESSAGES = {
  not_configured: "服务端未配置 SAIG_API_KEY，已改用规则版本。",
  disabled: "模型已被关闭（SAIG_DISABLED=1），已改用规则版本。",
  bad_input: "请求内容不符合要求。",
  bad_request: "模型不接受这次请求的格式（400）。",
  auth: "模型密钥无效或已过期（401），请检查 SAIG_API_KEY。",
  forbidden: "没有权限使用该模型或额度已用完（403）。",
  not_found: "模型或接口地址不存在（404），请检查 SAIG_MODEL 和 SAIG_BASE_URL。",
  too_large: "请求内容太大（413），图片请先压缩。",
  rate_limited: "模型调用太频繁（429），请稍后再试。",
  busy: "同时进行的模型请求太多，请稍后再试。",
  upstream: "模型服务暂时不可用（5xx），请稍后再试。",
  timeout: "模型响应超时，已停止等待。",
  network: "连不上模型服务，请检查网络。",
  bad_json: "模型返回的结构化结果无法解析。",
  aborted: "请求已取消。",
  empty: "模型没有返回内容。",
};

// 对外的 HTTP 状态码（前端据此分类提示）
const HTTP = { not_configured: 503, disabled: 503, bad_input: 400, bad_request: 502, auth: 502, forbidden: 502, not_found: 502, too_large: 413, rate_limited: 429, busy: 429, upstream: 502, timeout: 504, network: 502, bad_json: 502, aborted: 499, empty: 502 };
// 只有这些错误重试一次：限流、上游 5xx、网络抖动、偶发的空回复或残缺 JSON；鉴权、额度、参数错误、超时都不重试
const RETRYABLE = new Set(["rate_limited", "upstream", "network", "empty", "bad_json"]);

export class AiError extends Error {
  constructor(code, message = MESSAGES[code] || code, detail) {
    super(message);
    this.code = code;
    this.status = HTTP[code] || 500;
    this.detail = detail;
  }
}

function classify(status) {
  if (status === 400 || status === 422) return "bad_request";
  if (status === 401) return "auth";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 408) return "timeout";
  if (status === 413) return "too_large";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "upstream";
  return "bad_request";
}

/* ---------- 并发限制：同时最多 maxConcurrency 个，排队最多 maxQueue 个 ---------- */
let active = 0;
const waiting = [];
function acquire(cfg, signal) {
  if (active < cfg.maxConcurrency) {
    active++;
    return Promise.resolve();
  }
  if (waiting.length >= cfg.maxQueue) return Promise.reject(new AiError("busy"));
  return new Promise((resolve, reject) => {
    const item = { resolve, reject };
    waiting.push(item);
    signal?.addEventListener(
      "abort",
      () => {
        const i = waiting.indexOf(item);
        if (i >= 0) waiting.splice(i, 1), reject(new AiError("aborted"));
      },
      { once: true },
    );
  });
}
function release() {
  const next = waiting.shift();
  if (next) next.resolve(); // 名额直接交给排队的请求
  else active--;
}
export const stats = () => ({ active, waiting: waiting.length });

/* ---------- 组装请求 ---------- */
export function buildMessages({ system, messages = [], user, images = [] } = {}) {
  const list = [];
  if (system) list.push({ role: "system", content: system });
  for (const m of messages) if (m && m.content) list.push({ role: m.role === "assistant" ? "assistant" : m.role === "system" ? "system" : "user", content: m.content });
  if (user) list.push({ role: "user", content: user });
  if (images.length) {
    const last = [...list].reverse().find((m) => m.role === "user");
    if (!last) throw new AiError("bad_input", "图片需要配一条用户消息。");
    last.content = [
      { type: "text", text: typeof last.content === "string" ? last.content : "" },
      ...images.map((url) => ({ type: "image_url", image_url: { url } })),
    ];
  }
  return list;
}

function pickModel(cfg, which) {
  if (which === "vision") return cfg.visionModel;
  if (which === "fast") return cfg.fastModel;
  return which && which !== "default" ? which : cfg.model;
}

function ensureReady(cfg) {
  if (cfg.disabled) throw new AiError("disabled");
  if (!cfg.apiKey) throw new AiError("not_configured");
}

async function post(cfg, body, { signal, timeoutMs, endpoint = "/chat/completions" }) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let res;
  try {
    res = await fetch(cfg.baseUrl + endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer " + cfg.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: combined,
    });
  } catch (e) {
    if (signal?.aborted) throw new AiError("aborted");
    if (timeout.aborted) throw new AiError("timeout");
    throw new AiError("network", MESSAGES.network, e.message);
  }
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 300);
    } catch {}
    const err = new AiError(classify(res.status), undefined, detail);
    err.retryAfter = Math.min(5, Number(res.headers.get("retry-after")) || 0);
    throw err;
  }
  return { res, timeout };
}

// 推理模型的隐藏推理也占 max_tokens：因长度截断而空回复或 JSON 残缺时，重试时把上限翻倍
const bigger = (n) => Math.min(4000, Math.max(n * 2, n + 800));

async function withRetry(fn, signal, onRetry) {
  try {
    return await fn();
  } catch (e) {
    if (!(e instanceof AiError) || !RETRYABLE.has(e.code) || signal?.aborted) throw e;
    onRetry?.(e);
    // 429 退避更久并加抖动，避免多个请求同时重试再撞限流
    const wait = e.retryAfter ? e.retryAfter * 1000 : e.code === "rate_limited" ? 1500 + Math.random() * 1500 : 500 + Math.random() * 500;
    await new Promise((r) => setTimeout(r, wait));
    if (signal?.aborted) throw new AiError("aborted");
    return fn(); // 只重试一次
  }
}

/** 解析模型返回的 JSON：允许 ```json 代码块或前后多余文字 */
export function parseJson(text) {
  const t = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch {}
  const start = t.search(/[[{]/);
  if (start >= 0) {
    const open = t[start], close = open === "{" ? "}" : "]";
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < t.length; i++) {
      const c = t[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) {
        try {
          return JSON.parse(t.slice(start, i + 1));
        } catch {
          break;
        }
      }
    }
  }
  throw new AiError("bad_json");
}

// qwen4-max 等推理模型会先消耗不可见的推理 token（实测 50–400），max_tokens 太小会只推理不出字，默认给足 1500。
/**
 * 一次性调用。
 * @param {object} o
 * @param {string} [o.system] 系统提示词
 * @param {{role:string,content:any}[]} [o.messages] 多轮对话历史
 * @param {string} [o.user] 本轮用户输入
 * @param {string[]} [o.images] 图片 data URL 或 https 地址（图片理解）
 * @param {boolean} [o.json] 要求返回 JSON 对象（response_format: json_object）
 * @param {object[]} [o.tools] OpenAI 格式的工具定义（工具调用）
 * @param {"default"|"fast"|"vision"|string} [o.model]
 */
export async function chat(o = {}, cfg = loadConfig()) {
  ensureReady(cfg);
  const started = Date.now();
  const vision = Boolean(o.images?.length);
  const model = pickModel(cfg, o.model || (vision ? "vision" : "default"));
  const body = {
    model,
    messages: buildMessages(o),
    temperature: o.temperature ?? 0.3,
    max_tokens: o.maxTokens ?? 1500,
    // 带图片时上游的 json_object 模式会返回空或残缺 JSON：只在纯文本请求里开启，图片请求靠提示词 + parseJson
    ...(o.json && !vision ? { response_format: { type: "json_object" } } : {}),
    ...(o.tools ? { tools: o.tools, tool_choice: o.toolChoice || "auto" } : {}),
  };
  await acquire(cfg, o.signal);
  try {
    let budget = body.max_tokens;
    const r = await withRetry(
      async () => {
        const { res } = await post(cfg, { ...body, max_tokens: budget }, { signal: o.signal, timeoutMs: o.timeoutMs || (vision ? cfg.visionTimeoutMs : cfg.timeoutMs) });
        let out;
        try {
          out = await res.json();
        } catch {
          throw new AiError("upstream", "模型服务返回了无法识别的内容。");
        }
        const choice = out.choices?.[0] || {};
        const msg = choice.message || {};
        const text = typeof msg.content === "string" ? msg.content : "";
        const truncated = choice.finish_reason === "length";
        if (!text.trim() && !msg.tool_calls) throw Object.assign(new AiError("empty"), { truncated });
        let data;
        if (o.json) {
          try {
            data = parseJson(text);
          } catch {
            throw Object.assign(new AiError("bad_json"), { truncated });
          }
        }
        return { out, msg, text, data };
      },
      o.signal,
      (e) => {
        if (e.truncated) budget = bigger(budget);
      },
    );
    return {
      text: r.text,
      data: r.data,
      toolCalls: r.msg.tool_calls,
      model: r.out.model || model,
      usage: r.out.usage,
      ms: Date.now() - started,
    };
  } finally {
    release();
  }
}

/** 流式调用：逐段 yield 文本，最后 return { model, ms }。一个字都没返回的空流会重试一次。 */
export async function* stream(o = {}, cfg = loadConfig()) {
  try {
    return yield* streamOnce(o, cfg);
  } catch (e) {
    if (!(e instanceof AiError) || e.code !== "empty" || o.signal?.aborted) throw e;
    const max = o.maxTokens ?? 1500;
    return yield* streamOnce(e.truncated ? { ...o, maxTokens: bigger(max) } : o, cfg);
  }
}

async function* streamOnce(o, cfg) {
  ensureReady(cfg);
  const started = Date.now();
  const vision = Boolean(o.images?.length);
  const model = pickModel(cfg, o.model || (vision ? "vision" : "default"));
  const body = { model, messages: buildMessages(o), temperature: o.temperature ?? 0.3, max_tokens: o.maxTokens ?? 1500, stream: true };
  await acquire(cfg, o.signal);
  try {
    const { res } = await withRetry(() => post(cfg, body, { signal: o.signal, timeoutMs: o.timeoutMs || (vision ? cfg.visionTimeoutMs : cfg.streamTimeoutMs) }), o.signal);
    const decoder = new TextDecoder();
    let buffer = "", ended = false, any = false, finish = "";
    try {
      for await (const chunk of res.body) {
        buffer += decoder.decode(chunk, { stream: true });
        let end;
        while ((end = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, end).trim();
          buffer = buffer.slice(end + 1);
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") {
            ended = true;
            continue;
          }
          let ev;
          try {
            ev = JSON.parse(data);
          } catch {
            continue;
          }
          if (ev.error) throw new AiError("upstream", "模型生成中断，请稍后再试。");
          const delta = ev.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta) {
            any = true;
            yield delta;
          }
          if (ev.choices?.[0]?.finish_reason) {
            ended = true;
            finish = ev.choices[0].finish_reason;
          }
        }
      }
    } catch (e) {
      if (e instanceof AiError) throw e;
      if (o.signal?.aborted) throw new AiError("aborted");
      throw new AiError("timeout", "模型响应中断或超时，内容可能不完整。");
    }
    if (!any) throw Object.assign(new AiError("empty"), { truncated: finish === "length" });
    if (!ended) throw new AiError("upstream", "模型响应意外结束，内容可能不完整。");
    return { model, ms: Date.now() - started };
  } finally {
    release();
  }
}

/**
 * 文生图（OpenAI images 接口）。返回 data URL，前端可以直接显示或再压缩保存。
 * @param {{prompt:string, size?:string, model?:string, signal?:AbortSignal}} o
 */
export async function image(o = {}, cfg = loadConfig()) {
  ensureReady(cfg);
  const started = Date.now();
  const prompt = String(o.prompt || "").slice(0, 800);
  if (!prompt) throw new AiError("bad_input", "需要配图描述。");
  const model = o.model || cfg.imageModel;
  await acquire(cfg, o.signal);
  try {
    const j = await withRetry(async () => {
      const { res } = await post(cfg, { model, prompt, size: o.size || "512x512", n: 1 }, { signal: o.signal, timeoutMs: o.timeoutMs || cfg.imageTimeoutMs, endpoint: "/images/generations" });
      return res.json();
    }, o.signal);
    const d = j.data?.[0];
    if (!d) throw new AiError("empty");
    if (d.b64_json) return { dataUrl: "data:image/png;base64," + d.b64_json, model, ms: Date.now() - started };
    if (!d.url) throw new AiError("empty");
    let r;
    try {
      r = await fetch(d.url, { signal: o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000) });
    } catch {
      throw new AiError("network", "配图已生成，但下载失败。");
    }
    if (!r.ok) throw new AiError("upstream", "配图已生成，但下载失败。");
    const type = (r.headers.get("content-type") || "image/png").split(";")[0];
    const buf = Buffer.from(await r.arrayBuffer());
    return { dataUrl: `data:${type};base64,${buf.toString("base64")}`, model, ms: Date.now() - started, revisedPrompt: d.revised_prompt };
  } finally {
    release();
  }
}
